import mongoose from 'mongoose';

export const CLASS_TYPES = ['A', 'B', 'C'];
export const OFFER_STATUSES = ['pending', 'approved', 'rejected'];

const offerSchema = new mongoose.Schema(
  {
    supplier: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    masterItem: { type: mongoose.Schema.Types.ObjectId, ref: 'MasterItem', required: true, index: true },
    category: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', required: true, index: true },
    classType: { type: String, enum: CLASS_TYPES, required: true },
    material: { type: String, required: true, trim: true, maxlength: 200 },
    price: { type: Number, required: true, min: 0.01, max: 100000000 },
    // Always copied from MasterItem.defaultUnit on the server, never typed by the supplier.
    unit: { type: String, required: true, trim: true, maxlength: 30 },
    description: { type: String, trim: true, maxlength: 1000, default: '' },
    status: { type: String, enum: OFFER_STATUSES, default: 'pending', index: true },
    active: { type: Boolean, default: true },
    reviewedAt: { type: Date },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
  },
  { timestamps: true }
);

offerSchema.index({ status: 1, active: 1, masterItem: 1, price: 1 });
offerSchema.index({ supplier: 1, createdAt: -1 });

export const Offer = mongoose.models.Offer || mongoose.model('Offer', offerSchema);
