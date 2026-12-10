import sharp from 'sharp';
import { AppError } from '../utils/AppError.js';

export const MAX_STORED_IMAGE_BYTES = 2 * 1024 * 1024;

// Do not let a decompression bomb exhaust serverless memory.
const SHARP_INPUT_OPTIONS = { limitInputPixels: 40_000_000, failOn: 'error' };

/**
 * Identifies the real image type from its first bytes ("magic numbers").
 * The browser-provided MIME type and file name are never trusted on their own.
 */
export function detectImageType(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 12) return null;
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'image/jpeg';
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

/**
 * Validates and normalises a delivery photo: magic bytes, declared MIME,
 * EXIF rotation, max 1600px, re-encoded as JPEG and guaranteed ≤ 2 MB.
 * Re-encoding also strips any metadata or payload hidden in the original file.
 */
export async function processDeliveryPhoto(file) {
  const detected = detectImageType(file.buffer);
  if (!detected) {
    throw new AppError(400, 'ملف الصورة مش صورة حقيقية.', 'INVALID_IMAGE');
  }
  if (detected !== file.mimetype) {
    throw new AppError(400, 'نوع الصورة مش مطابق لمحتواها.', 'IMAGE_MIME_MISMATCH');
  }

  let pipelineInput;
  try {
    const metadata = await sharp(file.buffer, SHARP_INPUT_OPTIONS).metadata();
    if (!metadata.width || !metadata.height) throw new Error('no dimensions');
    pipelineInput = file.buffer;
  } catch {
    throw new AppError(400, 'الصورة تالفة أو مش مدعومة.', 'INVALID_IMAGE');
  }

  let maxSide = 1600;
  let quality = 82;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const { data, info } = await sharp(pipelineInput, SHARP_INPUT_OPTIONS)
      .rotate()
      .resize({ width: maxSide, height: maxSide, fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality, mozjpeg: true })
      .toBuffer({ resolveWithObject: true });
    if (data.length <= MAX_STORED_IMAGE_BYTES) {
      return { data, contentType: 'image/jpeg', size: data.length, width: info.width, height: info.height };
    }
    quality = Math.max(40, quality - 10);
    maxSide = Math.round(maxSide * 0.85);
  }
  throw new AppError(400, 'الصورة كبيرة جدًا حتى بعد الضغط.', 'IMAGE_TOO_LARGE');
}

/**
 * Validates the driver's signature: must be a real PNG, flattened on white,
 * resized to ≤ 1000px wide, and must actually contain ink (not blank).
 */
export async function processSignature(file) {
  const detected = detectImageType(file.buffer);
  if (detected !== 'image/png' || file.mimetype !== 'image/png') {
    throw new AppError(400, 'التوقيع لازم يكون صورة PNG من لوحة التوقيع.', 'INVALID_SIGNATURE');
  }

  let metadata;
  try {
    metadata = await sharp(file.buffer, SHARP_INPUT_OPTIONS).metadata();
  } catch {
    throw new AppError(400, 'صورة التوقيع تالفة.', 'INVALID_SIGNATURE');
  }
  if (!metadata.width || !metadata.height || metadata.width < 50 || metadata.height < 30) {
    throw new AppError(400, 'مقاس التوقيع صغير زيادة.', 'INVALID_SIGNATURE');
  }

  const flattened = await sharp(file.buffer, SHARP_INPUT_OPTIONS)
    .flatten({ background: '#ffffff' })
    .resize({ width: 1000, height: 600, fit: 'inside', withoutEnlargement: true })
    .png({ compressionLevel: 9, palette: true })
    .toBuffer({ resolveWithObject: true });

  // Count "ink" pixels on a small greyscale copy. A blank pad has none.
  const { data: raw, info } = await sharp(flattened.data)
    .greyscale()
    .resize({ width: 300, height: 180, fit: 'inside' })
    .raw()
    .toBuffer({ resolveWithObject: true });
  let inkPixels = 0;
  for (let i = 0; i < raw.length; i += info.channels) {
    if (raw[i] < 160) inkPixels += 1;
  }
  const totalPixels = raw.length / info.channels;
  if (inkPixels < Math.max(25, totalPixels * 0.002)) {
    throw new AppError(400, 'التوقيع فاضي، خلّي السواق يوقّع الأول.', 'EMPTY_SIGNATURE');
  }

  if (flattened.data.length > MAX_STORED_IMAGE_BYTES) {
    throw new AppError(400, 'صورة التوقيع كبيرة زيادة.', 'IMAGE_TOO_LARGE');
  }

  return {
    data: flattened.data,
    contentType: 'image/png',
    size: flattened.data.length,
    width: flattened.info.width,
    height: flattened.info.height
  };
}

/**
 * Catalog product photo: real image check, EXIF rotation, max 900px, WebP,
 * kept under 400 KB so a whole catalog page stays light on mobile data.
 */
export async function processCatalogImage(file) {
  const detected = detectImageType(file.buffer);
  if (!detected) throw new AppError(400, 'الملف مش صورة حقيقية.', 'INVALID_IMAGE');
  if (detected !== file.mimetype) throw new AppError(400, 'نوع الصورة مش مطابق لمحتواها.', 'IMAGE_MIME_MISMATCH');
  try {
    const metadata = await sharp(file.buffer, SHARP_INPUT_OPTIONS).metadata();
    if (!metadata.width || !metadata.height) throw new Error('no dimensions');
  } catch {
    throw new AppError(400, 'الصورة تالفة أو مش مدعومة.', 'INVALID_IMAGE');
  }
  let maxSide = 900;
  let quality = 78;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const { data, info } = await sharp(file.buffer, SHARP_INPUT_OPTIONS)
      .rotate()
      .resize({ width: maxSide, height: maxSide, fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#ffffff' })
      .webp({ quality })
      .toBuffer({ resolveWithObject: true });
    if (data.length <= 400 * 1024) return { data, contentType: 'image/webp', size: data.length, width: info.width, height: info.height };
    quality = Math.max(45, quality - 10);
    maxSide = Math.round(maxSide * 0.85);
  }
  throw new AppError(400, 'الصورة كبيرة جدًا حتى بعد الضغط.', 'IMAGE_TOO_LARGE');
}
