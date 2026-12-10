import mongoose from 'mongoose';

// Product photos for the catalog, stored in MongoDB like order uploads (Vercel
// has no lasting disk and we pay for no file storage). Public: shown to anyone.
// A new photo is a new document, so its URL can be cached forever.
const catalogImageSchema = new mongoose.Schema(
  {
    data: { type: Buffer, required: true, select: false },
    contentType: { type: String, required: true, enum: ['image/webp', 'image/jpeg'] },
    size: { type: Number, required: true, max: 400 * 1024 },
    width: { type: Number },
    height: { type: Number },
    masterItem: { type: mongoose.Schema.Types.ObjectId, ref: 'MasterItem', index: true },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

export const CatalogImage = mongoose.models.CatalogImage || mongoose.model('CatalogImage', catalogImageSchema);
