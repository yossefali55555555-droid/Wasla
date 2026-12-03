import { badRequest } from '../utils/AppError.js';

/**
 * Validates req[source] against a Zod schema and replaces it with the parsed
 * (trimmed, coerced) value. Errors become a 400 with per-field Arabic messages.
 */
export function validate(schema, source = 'body') {
  return (req, res, next) => {
    const result = schema.safeParse(req[source] ?? {});
    if (!result.success) {
      const fields = {};
      for (const issue of result.error.issues) {
        const key = issue.path.join('.') || '_';
        if (!fields[key]) fields[key] = issue.message;
      }
      const first = Object.values(fields)[0] || 'البيانات اللي اتبعتت مش مظبوطة.';
      return next(badRequest(first, { fields }));
    }
    if (source === 'query') {
      req.validatedQuery = result.data;
    } else {
      req[source] = result.data;
    }
    next();
  };
}
