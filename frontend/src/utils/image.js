// Client-side photo compression before upload. Vercel limits request bodies to
// 4.5 MB, so large camera photos are scaled down here. The server still
// re-validates magic bytes and re-encodes with sharp — this is only for size.

const MAX_SIDE = 1600;
const TARGET_BYTES = 1.5 * 1024 * 1024;
const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp'];

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('مش قادرين نقرا الصورة دي. جرّب صورة JPG أو PNG.'));
    };
    img.src = url;
  });
}

function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

export async function compressPhoto(file) {
  if (!file) return null;
  if (!file.type.startsWith('image/')) {
    throw new Error('الملف لازم يكون صورة.');
  }
  // Small, already-supported images go as-is.
  if (ACCEPTED.includes(file.type) && file.size <= TARGET_BYTES) return file;

  const img = await loadImage(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const width = Math.max(1, Math.round(img.naturalWidth * scale));
  const height = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  let quality = 0.85;
  let blob = await canvasToBlob(canvas, 'image/jpeg', quality);
  while (blob && blob.size > TARGET_BYTES && quality > 0.45) {
    quality -= 0.1;
    blob = await canvasToBlob(canvas, 'image/jpeg', quality);
  }
  if (!blob) throw new Error('مش قادرين نضغط الصورة. جرّب صورة تانية.');
  return new File([blob], 'delivery-photo.jpg', { type: 'image/jpeg' });
}
