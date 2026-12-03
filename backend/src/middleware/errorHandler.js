import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { env } from '../config/env.js';

export function notFoundHandler(req, res) {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: 'المسار ده مش موجود.' } });
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  const requestId = crypto.randomBytes(6).toString('hex');

  let status = 500;
  let code = 'SERVER_ERROR';
  let message = 'حصلت مشكلة عندنا، جرّب تاني بعد شوية.';
  let details;

  if (err && err.expose && err.status) {
    status = err.status;
    code = err.code || 'APP_ERROR';
    message = err.message;
    details = err.details;
  } else if (err instanceof mongoose.Error.ValidationError) {
    status = 400;
    code = 'VALIDATION_ERROR';
    message = 'البيانات اللي اتبعتت مش مظبوطة.';
  } else if (err instanceof mongoose.Error.CastError) {
    status = 400;
    code = 'INVALID_ID';
    message = 'المعرّف مش صحيح.';
  } else if (err && err.code === 11000) {
    status = 409;
    code = 'DUPLICATE';
    message = 'البيانات دي موجودة قبل كده.';
  } else if (err && err.type === 'entity.too.large') {
    status = 413;
    code = 'PAYLOAD_TOO_LARGE';
    message = 'حجم الطلب كبير.';
  } else if (err && err.type === 'entity.parse.failed') {
    status = 400;
    code = 'INVALID_JSON';
    message = 'صيغة البيانات مش صحيحة.';
  }

  if (status >= 500) {
    // Full details stay in the server logs only.
    console.error(`[error ${requestId}] ${req.method} ${req.originalUrl}`, err);
  } else if (!env.isTest) {
    console.warn(`[warn ${requestId}] ${req.method} ${req.originalUrl} → ${status} ${code}`);
  }

  if (res.headersSent) return;
  res.status(status).json({
    error: {
      code,
      message,
      requestId,
      ...(details ? { details } : {})
    }
  });
}
