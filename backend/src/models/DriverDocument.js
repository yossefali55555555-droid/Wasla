import mongoose from 'mongoose';

// A driver's license photos. Private: only the driver himself and admins.
const driverDocumentSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    kind: { type: String, enum: ['license', 'vehicle'], required: true },
    data: { type: Buffer, required: true, select: false },
    contentType: { type: String, required: true, enum: ['image/webp', 'image/jpeg'] },
    size: { type: Number, required: true, max: 400 * 1024 }
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export const DriverDocument = mongoose.models.DriverDocument || mongoose.model('DriverDocument', driverDocumentSchema);
