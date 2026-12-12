import multer from 'multer';
import { AppError } from '../utils/AppError.js';

export const ALLOWED_UPLOAD_MIME = new Set(['image/png', 'image/jpeg', 'image/webp']);
// Vercel rejects request bodies over 4.5 MB, so each file must stay below 4 MB raw.
// The browser compresses photos before upload; the server re-validates and resizes.
export const MAX_RAW_UPLOAD_BYTES = 4 * 1024 * 1024;

// Memory storage only — nothing is ever written to the (ephemeral) disk.
const parser = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_RAW_UPLOAD_BYTES,
    files: 2,
    fields: 10,
    fieldSize: 2000,
    parts: 14
  },
  fileFilter: (req, file, cb) => {
    if (!['signature', 'photo', 'image', 'license', 'vehicle'].includes(file.fieldname)) {
      return cb(new AppError(400, 'ملف مش متوقع في الطلب.', 'UNEXPECTED_FILE'));
    }
    if (!ALLOWED_UPLOAD_MIME.has(file.mimetype)) {
      return cb(new AppError(400, 'مسموح بس بصور PNG أو JPG أو WebP.', 'INVALID_FILE_TYPE'));
    }
    cb(null, true);
  }
});

const deliveryFields = parser.fields([
  { name: 'signature', maxCount: 1 },
  { name: 'photo', maxCount: 1 }
]);

export function parseDeliveryUpload(req, res, next) {
  if (!req.is('multipart/form-data')) {
    return next(new AppError(400, 'لازم البيانات تتبعت كـ multipart/form-data.', 'INVALID_CONTENT_TYPE'));
  }
  deliveryFields(req, res, (error) => {
    if (!error) return next();
    if (error instanceof AppError) return next(error);
    if (error instanceof multer.MulterError) {
      const messages = {
        LIMIT_FILE_SIZE: 'حجم الصورة كبير، الحد الأقصى 4 ميجا قبل الضغط.',
        LIMIT_FILE_COUNT: 'عدد الملفات أكتر من المسموح.',
        LIMIT_UNEXPECTED_FILE: 'ملف مش متوقع في الطلب.',
        LIMIT_FIELD_COUNT: 'عدد الحقول أكتر من المسموح.',
        LIMIT_PART_COUNT: 'الطلب فيه أجزاء كتير.'
      };
      return next(new AppError(400, messages[error.code] || 'مشكلة في رفع الملف.', error.code));
    }
    next(error);
  });
}

const messageFields = parser.fields([{ name: 'image', maxCount: 1 }]);

/** Order messages: JSON (text only) or multipart with an optional image. */
export function parseMessageUpload(req, res, next) {
  if (!req.is('multipart/form-data')) return next();
  messageFields(req, res, (error) => {
    if (!error) return next();
    if (error instanceof AppError) return next(error);
    if (error instanceof multer.MulterError) {
      const messages = {
        LIMIT_FILE_SIZE: 'حجم الصورة كبير، الحد الأقصى 4 ميجا قبل الضغط.',
        LIMIT_FILE_COUNT: 'صورة واحدة بس في الرسالة.',
        LIMIT_UNEXPECTED_FILE: 'صورة واحدة بس في الرسالة.'
      };
      return next(new AppError(400, messages[error.code] || 'مشكلة في رفع الصورة.', error.code));
    }
    next(error);
  });
}

const catalogField = parser.fields([{ name: 'image', maxCount: 1 }]);

/** Admin: one product photo (multipart field "image"). */
export function parseCatalogImage(req, res, next) {
  if (!req.is('multipart/form-data')) {
    return next(new AppError(400, 'لازم الصورة تتبعت كـ multipart/form-data.', 'INVALID_CONTENT_TYPE'));
  }
  catalogField(req, res, (error) => {
    if (!error) return next();
    if (error instanceof AppError) return next(error);
    if (error instanceof multer.MulterError) {
      const msg = error.code === 'LIMIT_FILE_SIZE' ? 'حجم الصورة كبير، الحد الأقصى 4 ميجا.' : 'صورة واحدة بس للمنتج.';
      return next(new AppError(400, msg, error.code));
    }
    next(error);
  });
}

const licenseFields = parser.fields([
  { name: 'license', maxCount: 1 },
  { name: 'vehicle', maxCount: 1 }
]);

/** Driver: driving license and (optional) vehicle license photos. */
export function parseLicenseImages(req, res, next) {
  if (!req.is('multipart/form-data')) {
    return next(new AppError(400, 'لازم الصور تتبعت كـ multipart/form-data.', 'INVALID_CONTENT_TYPE'));
  }
  licenseFields(req, res, (error) => {
    if (!error) return next();
    if (error instanceof AppError) return next(error);
    if (error instanceof multer.MulterError) {
      const msg = error.code === 'LIMIT_FILE_SIZE' ? 'حجم الصورة كبير، الحد الأقصى 4 ميجا.' : 'صورة واحدة لكل رخصة.';
      return next(new AppError(400, msg, error.code));
    }
    next(error);
  });
}
