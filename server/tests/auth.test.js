import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { app, request, models, setupDatabase, teardown, loginAs, PASSWORDS } from './helpers.js';

describe('Authentication & session security', () => {
  let fx;
  before(async () => { fx = await setupDatabase(); });
  after(teardown);

  it('logs in with username and with email, sets an httpOnly cookie, never returns the hash', async () => {
    const res = await request(app).post('/api/auth/login').send({ identifier: 'admin', password: PASSWORDS.admin });
    assert.equal(res.status, 200);
    assert.ok(res.body.data.token);
    assert.equal(res.body.data.user.passwordHash, undefined);
    assert.match(res.headers['set-cookie'][0], /gg_token=.*HttpOnly.*SameSite=Strict/i);
    const byEmail = await request(app).post('/api/auth/login').send({ identifier: 'ADMIN@test.local', password: PASSWORDS.admin });
    assert.equal(byEmail.status, 200);
  });

  it('stores passwords as bcrypt hashes only', async () => {
    const u = await models.User.findOne({ username: 'admin' }).select('+passwordHash').lean();
    assert.match(u.passwordHash, /^\$2[aby]\$12\$/);
    assert.notEqual(u.passwordHash, PASSWORDS.admin);
  });

  it('rejects wrong passwords with a remaining-attempts message and logs the failure', async () => {
    const res = await request(app).post('/api/auth/login').send({ identifier: 'viewer', password: 'wrong-password' });
    assert.equal(res.status, 401);
    assert.match(res.body.message, /4 attempt\(s\) remaining/);
    const log = await models.UserActivityLog.findOne({ action: 'LOGIN_FAILED', user: fx.users.viewer._id });
    assert.ok(log);
    assert.equal(log.status, 'failure');
  });

  it('locks the account after five consecutive failed attempts, even with the right password', async () => {
    for (let i = 0; i < 3; i += 1) await request(app).post('/api/auth/login').send({ identifier: 'viewer', password: 'nope' });
    const fifth = await request(app).post('/api/auth/login').send({ identifier: 'viewer', password: 'nope' });
    assert.equal(fifth.status, 423);
    const right = await request(app).post('/api/auth/login').send({ identifier: 'viewer', password: PASSWORDS.viewer });
    assert.equal(right.status, 423);
    assert.ok(await models.UserActivityLog.exists({ action: 'ACCOUNT_LOCKED', user: fx.users.viewer._id }));
  });

  it('lets an administrator unlock a locked account', async () => {
    const { agent } = await loginAs('admin', PASSWORDS.admin);
    const res = await agent.post(`/api/users/${fx.users.viewer._id}/unlock`);
    assert.equal(res.status, 200);
    const ok = await request(app).post('/api/auth/login').send({ identifier: 'viewer', password: PASSWORDS.viewer });
    assert.equal(ok.status, 200);
  });

  it('uses a generic message for unknown accounts and records the attempt', async () => {
    const res = await request(app).post('/api/auth/login').send({ identifier: 'ghost', password: 'whatever' });
    assert.equal(res.status, 401);
    assert.equal(res.body.message, 'Invalid email/username or password');
    assert.ok(await models.UserActivityLog.exists({ action: 'LOGIN_FAILED', userName: 'ghost' }));
  });

  it('blocks NoSQL operator injection in the login body', async () => {
    const res = await request(app).post('/api/auth/login').send({ identifier: { $ne: null }, password: { $ne: null } });
    assert.equal(res.status, 400);
  });

  it('validates required login fields', async () => {
    const res = await request(app).post('/api/auth/login').send({});
    assert.equal(res.status, 400);
    assert.ok(res.body.details.length >= 1);
  });

  it('has no public self-registration endpoint', async () => {
    const res = await request(app).post('/api/auth/register').send({ username: 'x', password: 'y' });
    assert.equal(res.status, 401); // everything outside /auth/login requires a session
    const res2 = await request(app).post('/api/users').send({});
    assert.equal(res2.status, 401);
  });

  it('accepts the bearer token for API clients such as Postman / Thunder Client', async () => {
    const { token } = await loginAs('staff', PASSWORDS.staff);
    const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
    assert.equal(res.status, 200);
    assert.equal(res.body.data.user.username, 'staff');
  });

  it('rejects tampered tokens', async () => {
    const { token } = await loginAs('staff', PASSWORDS.staff);
    const bad = `${token.slice(0, -3)}abc`;
    const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${bad}`);
    assert.equal(res.status, 401);
  });

  it('ends the session after the inactivity timeout (server-side)', async () => {
    const { agent } = await loginAs('staff', PASSWORDS.staff);
    const session = await models.Session.findOne({ user: fx.users.staff._id }).sort({ createdAt: -1 });
    await models.Session.updateOne({ _id: session._id }, { $set: { lastActivityAt: new Date(Date.now() - 16 * 60000) } });
    const res = await agent.get('/api/dashboard');
    assert.equal(res.status, 401);
    assert.equal(res.body.code, 'SESSION_TIMEOUT');
    const again = await agent.get('/api/auth/me');
    assert.equal(again.status, 401);
  });

  it('logout revokes the session so the token cannot be reused', async () => {
    const { agent, token } = await loginAs('staff', PASSWORDS.staff);
    assert.equal((await agent.post('/api/auth/logout')).status, 200);
    const res = await request(app).get('/api/auth/me').set('Authorization', `Bearer ${token}`);
    assert.equal(res.status, 401);
    assert.ok(await models.UserActivityLog.exists({ action: 'LOGOUT', user: fx.users.staff._id }));
  });

  it('forces users with a temporary password to change it before using the system', async () => {
    const { agent } = await loginAs('admin', PASSWORDS.admin);
    const created = await agent.post('/api/users').send({ fullName: 'New Clerk', email: 'clerk@test.local', username: 'clerk', password: 'Temp@Pass2026', confirmPassword: 'Temp@Pass2026', role: 'staff' });
    assert.equal(created.status, 201);
    const clerk = await loginAs('clerk', 'Temp@Pass2026');
    const blocked = await clerk.agent.get('/api/medicines');
    assert.equal(blocked.status, 403);
    assert.equal(blocked.body.code, 'PASSWORD_CHANGE_REQUIRED');
    const weak = await clerk.agent.put('/api/auth/password').send({ currentPassword: 'Temp@Pass2026', newPassword: 'short', confirmPassword: 'short' });
    assert.equal(weak.status, 400);
    const changed = await clerk.agent.put('/api/auth/password').send({ currentPassword: 'Temp@Pass2026', newPassword: 'Mine@Secure2026', confirmPassword: 'Mine@Secure2026' });
    assert.equal(changed.status, 200);
    assert.equal((await clerk.agent.get('/api/medicines')).status, 200);
    assert.ok(await models.UserActivityLog.exists({ action: 'PASSWORD_CHANGED' }));
  });

  it('prevents deactivated accounts from signing in and kills their sessions', async () => {
    const admin = await loginAs('admin', PASSWORDS.admin);
    const victim = await loginAs('admin2', PASSWORDS.admin2);
    const res = await admin.agent.patch(`/api/users/${fx.users.admin2._id}/status`).send({ isActive: false });
    assert.equal(res.status, 200);
    assert.equal((await victim.agent.get('/api/dashboard')).status, 401);
    const login = await request(app).post('/api/auth/login').send({ identifier: 'admin2', password: PASSWORDS.admin2 });
    assert.equal(login.status, 403);
    await admin.agent.patch(`/api/users/${fx.users.admin2._id}/status`).send({ isActive: true });
  });
});
