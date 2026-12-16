/**
 * Securely creates the FIRST administrator account (or an extra one) from the command line.
 * The password is typed interactively (not echoed) and never stored in plaintext or in shell history.
 *
 *   npm run create-admin
 *
 * Non-interactive (CI) alternative: set ADMIN_FULLNAME, ADMIN_EMAIL, ADMIN_USERNAME, ADMIN_PASSWORD.
 */
import readline from 'node:readline';
import mongoose from 'mongoose';
import { connectDB } from '../src/config/db.js';
import { User } from '../src/models/index.js';
import { strongPassword } from '../src/validators/schemas.js';
import { logActivity } from '../src/services/activityService.js';

function ask(question, { hidden = false } = {}) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
      rl._writeToOutput = (s) => { if (s.includes(question)) rl.output.write(s); else rl.output.write('*'); };
    }
    rl.question(question, (answer) => { rl.close(); if (hidden) process.stdout.write('\n'); resolve(answer.trim()); });
  });
}

await connectDB();
const fullName = process.env.ADMIN_FULLNAME || await ask('Full name: ');
const email = (process.env.ADMIN_EMAIL || await ask('Email: ')).toLowerCase();
const username = (process.env.ADMIN_USERNAME || await ask('Username: ')).toLowerCase();
const password = process.env.ADMIN_PASSWORD || await ask('Password (min 10 chars, upper, lower, number, symbol): ', { hidden: true });
if (!process.env.ADMIN_PASSWORD) {
  const confirm = await ask('Confirm password: ', { hidden: true });
  if (confirm !== password) { console.error('Passwords do not match.'); process.exit(1); }
}
const check = strongPassword.safeParse(password);
if (!check.success) { console.error(check.error.issues[0].message); process.exit(1); }
if (await User.exists({ $or: [{ email }, { username }] })) { console.error('A user with that email or username already exists.'); process.exit(1); }

const user = new User({ fullName, email, username, role: 'admin' });
await user.setPassword(password);
await user.save();
await logActivity({ user, action: 'USER_CREATED', module: 'Users', description: `Administrator @${username} created from the command line (bootstrap)`, targetId: user._id, targetModel: 'User' });
console.log(`Administrator @${username} created.`);
await mongoose.disconnect();
