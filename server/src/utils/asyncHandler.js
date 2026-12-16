// Express 5 forwards rejected promises automatically; this wrapper keeps intent explicit.
export const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
