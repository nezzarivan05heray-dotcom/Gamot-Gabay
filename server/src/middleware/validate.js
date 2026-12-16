import { ApiError } from '../utils/ApiError.js';

/** Validates req[source] against a zod schema and replaces it with the parsed (typed, stripped) value. */
export const validate = (schema, source = 'body') => (req, _res, next) => {
  const result = schema.safeParse(req[source] ?? {});
  if (!result.success) {
    const details = result.error.issues.map((i) => ({ field: i.path.join('.') || source, message: i.message }));
    throw ApiError.badRequest(details[0]?.message || 'Invalid input', details);
  }
  if (source === 'query') {
    // req.query is a getter in Express 5 - expose parsed values separately.
    req.validatedQuery = result.data;
  } else {
    req[source] = result.data;
  }
  next();
};
