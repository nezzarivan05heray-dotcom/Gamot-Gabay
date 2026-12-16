/**
 * NoSQL-injection guard: removes any key beginning with "$" or containing "." from
 * request bodies, params and query strings (e.g. {"username": {"$ne": null}}).
 */
function clean(value, depth = 0) {
  if (depth > 10 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((v) => clean(v, depth + 1));
  for (const key of Object.keys(value)) {
    if (key.startsWith('$') || key.includes('.') || key === '__proto__' || key === 'constructor' || key === 'prototype') {
      delete value[key];
    } else {
      value[key] = clean(value[key], depth + 1);
    }
  }
  return value;
}

export function sanitizeRequest(req, _res, next) {
  if (req.body) clean(req.body);
  if (req.params) clean(req.params);
  if (req.query) {
    // Express 5: mutate the parsed query object in place.
    const q = req.query;
    for (const key of Object.keys(q)) {
      if (key.startsWith('$') || key.includes('.')) delete q[key];
      else if (q[key] && typeof q[key] === 'object') q[key] = String(Array.isArray(q[key]) ? q[key][0] : '');
    }
  }
  next();
}
