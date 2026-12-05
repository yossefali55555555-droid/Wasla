import mongoose from 'mongoose';

export const UPLOAD_KINDS = ['signature', 'photo', 'message'];

// Images live inside MongoDB (never on disk) so they survive Vercel's
// ephemeral filesystem. Each document is kept below 2 MB after sharp processing,
// well under MongoDB's 16 MB document limit.
const uploadSchema = new mongoose.Schema(
  {
    data: { type: Buffer, required: true, select: false },
    contentType: { type: String, required: true, enum: ['image/png', 'image/jpeg', 'image/webp'] },
    size: { type: Number, required: true, max: 2 * 1024 * 1024 },
    kind: { type: String, enum: UPLOAD_KINDS, required: true },
    // Authorization anchor: access is granted only through the related order.
    order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    width: { type: Number },
    height: { type: Number }
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export const Upload = mongoose.models.Upload || mongoose.model('Upload', uploadSchema);
