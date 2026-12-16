import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env.js';

const handler = (_req, res, _next, options) =>
  res.status(options.statusCode).json({ success: false, message: options.message });

export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.isTest ? 1000 : 10,
  // Only failed attempts count, so a busy shared terminal is not locked out
  // by legitimate sign-ins while brute-force guessing is still throttled.
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: 'Too many login attempts from this device. Please wait 15 minutes and try again.',
  handler,
});

export const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: env.isTest ? 10000 : 300,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: 'Too many requests. Please slow down.',
  handler,
});
