const ApiError = require('../utils/ApiError');

// Validates req.body / req.query / req.params against zod schemas.
// On success the parsed (typed, trimmed, defaulted) values replace the raw input.
// Usage: router.post('/', validate({ body: createSchema }), handler)
const validate = (schemas) => (req, _res, next) => {
  const issues = [];

  for (const part of ['params', 'query', 'body']) {
    const schema = schemas[part];
    if (!schema) continue;

    const result = schema.safeParse(req[part] ?? {});
    if (result.success) {
      req[part] = result.data;
    } else {
      issues.push(
        ...result.error.issues.map((i) => ({
          field: [part, ...i.path].join('.'),
          message: i.message,
        })),
      );
    }
  }

  if (issues.length) {
    return next(ApiError.badRequest('VALIDATION_ERROR', 'Some fields need attention', issues));
  }
  return next();
};

module.exports = validate;
