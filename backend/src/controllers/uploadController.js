import mongoose from 'mongoose';
import { Upload, Order } from '../models/index.js';
import { notFound } from '../utils/AppError.js';

/**
 * Streams a private image (driver signature / delivery photo) from MongoDB.
 * Access: the contractor or supplier of the related order, or an admin.
 * Anyone else gets a 404 so the existence of the file is not revealed.
 */
export async function getUpload(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) throw notFound('الملف مش موجود.');

  const meta = await Upload.findById(req.params.id).select('order contentType size kind').lean();
  if (!meta) throw notFound('الملف مش موجود.');

  if (req.user.role !== 'admin') {
    const order = await Order.findById(meta.order).select('contractor supplier').lean();
    const userId = req.user._id.toString();
    if (!order || (order.contractor.toString() !== userId && order.supplier.toString() !== userId)) {
      throw notFound('الملف مش موجود.');
    }
  }

  const upload = await Upload.findById(req.params.id).select('+data').lean();
  if (!upload || !upload.data) throw notFound('الملف مش موجود.');

  const buffer = Buffer.isBuffer(upload.data) ? upload.data : Buffer.from(upload.data.buffer || upload.data);
  res.set({
    'Content-Type': upload.contentType,
    'Content-Length': String(buffer.length),
    'Cache-Control': 'private, max-age=3600',
    'Content-Disposition': `inline; filename="${meta.kind}-${req.params.id}.${upload.contentType.split('/')[1]}"`,
    'X-Content-Type-Options': 'nosniff',
    'Cross-Origin-Resource-Policy': 'same-origin'
  });
  res.end(buffer);
}
