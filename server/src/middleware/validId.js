import { ApiError } from '../utils/ApiError.js';

/** Rejects malformed MongoDB ObjectIds in :id params before they reach the database. */
export function ensureValidId(req, _res, next) {
  if (!/^[a-f\d]{24}$/i.test(req.params.id)) throw ApiError.notFound('Record not found');
  next();
}
