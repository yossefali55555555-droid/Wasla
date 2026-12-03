// Errors thrown on purpose by the application. Their message is safe to show
// to users (Arabic) and their status code is respected by the error handler.
export class AppError extends Error {
  constructor(status, message, code = 'APP_ERROR', details = undefined) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.expose = true;
  }
}

export const badRequest = (message, details) => new AppError(400, message, 'BAD_REQUEST', details);
export const unauthorized = (message = 'لازم تسجل دخول الأول.') => new AppError(401, message, 'UNAUTHORIZED');
export const forbidden = (message = 'مش مسموحلك تعمل الحركة دي.') => new AppError(403, message, 'FORBIDDEN');
export const notFound = (message = 'مش لاقيين اللي بتدور عليه.') => new AppError(404, message, 'NOT_FOUND');
export const conflict = (message) => new AppError(409, message, 'CONFLICT');
