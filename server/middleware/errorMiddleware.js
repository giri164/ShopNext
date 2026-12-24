/**
 * Last two middlewares of the app: a 404 for unknown routes and one error handler
 * that turns every thrown error into a JSON answer { message }.
 * Server errors (500) hide their details unless the error is marked safe to show
 * (err.expose), so internals never leak to visitors.
 */
const notFound = (req, res, next) => {
  res.status(404);
  next(new Error(`Not found - ${req.originalUrl}`));
};

// Map errors to status codes: bad JSON -> 400, malformed ids -> 404, validation errors -> 400, duplicate values -> 409. Errors with their own status keep it; any other 500 shows a generic message (the stack trace is only included outside production).
const errorHandler = (err, req, res, next) => {
  let statusCode = res.statusCode === 200 ? 500 : res.statusCode;
  let message = err.message;
  if (err.statusCode && ![400, 401, 403, 404, 409, 429].includes(statusCode)) {
    statusCode = err.statusCode;
  }

  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    statusCode = 400;
    message = 'Invalid JSON request body';
  }

  if (err.name === 'CastError') {
    statusCode = 404;
    message = 'Resource not found';
  }
  if (err.name === 'ValidationError') {
    statusCode = 400;
  }
  if (err.code === 11000) {
    statusCode = 409;
    message = 'An account or value already exists';
  }
  if (statusCode >= 500 && !err.expose) {
    message = 'Something went wrong on the server';
  }

  res.status(statusCode).json({
    message,
    ...(err.details || {}),
    stack: process.env.NODE_ENV === 'production' ? undefined : err.stack,
  });
};

module.exports = { notFound, errorHandler };
