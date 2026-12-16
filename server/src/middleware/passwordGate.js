import { ApiError } from '../utils/ApiError.js';

/** Accounts created or reset by an administrator must set their own password before using the system. */
export function requirePasswordCurrent(req, _res, next) {
  if (req.user?.mustChangePassword) {
    const err = ApiError.forbidden('You must change your temporary password before continuing.');
    err.code = 'PASSWORD_CHANGE_REQUIRED';
    throw err;
  }
  next();
}
