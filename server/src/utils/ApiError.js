// A known, expected error with an HTTP status and a machine-readable code.
// The error middleware turns it into: { error: { code, message, details } }
class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }

  static badRequest(code, message, details) {
    return new ApiError(400, code, message, details);
  }

  static unauthenticated(message = 'Authentication required') {
    return new ApiError(401, 'UNAUTHENTICATED', message);
  }

  static forbidden(code = 'FORBIDDEN_ROLE', message = 'You are not allowed to do this') {
    return new ApiError(403, code, message);
  }

  // Also used for records outside the caller's scope, so the API never confirms they exist.
  static notFound(message = 'Resource not found') {
    return new ApiError(404, 'NOT_FOUND', message);
  }

  static conflict(code, message, details) {
    return new ApiError(409, code, message, details);
  }

  static notImplemented(feature) {
    return new ApiError(501, 'NOT_IMPLEMENTED', `Not implemented yet: ${feature}`);
  }
}

module.exports = ApiError;
