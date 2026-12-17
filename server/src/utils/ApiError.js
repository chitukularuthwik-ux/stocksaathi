// An error we throw on purpose, with the HTTP status code to send back.
// Example: throw new ApiError(404, 'Product not found');
export class ApiError extends Error {
  constructor(status, message, errors) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.errors = errors; // optional list of { field, message }
  }
}
