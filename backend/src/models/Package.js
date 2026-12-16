import mongoose from 'mongoose';

/**
 * A ready-made package for home customers (B2C), e.g. "تشطيب حمام".
 * The customer types one size (the basis, like the bathroom's floor area)
 * and each item's quantity = perUnit × size + fixed, rounded up.
 */
const packageItemSchema = new mongoose.Schema(
  {
    masterItem: { type: mongoose.Schema.Types.ObjectId, ref: 'MasterItem', required: true },
    perUnit: { type: Number, min: 0, default: 0 },
    fixed: { type: Number, min: 0, default: 0 },
    note: { type: String, trim: true, maxlength: 120, default: '' }
  },
  { _id: false }
);

const packageSchema = new mongoose.Schema(
  {
    slug: { type: String, required: true, trim: true, lowercase: true, unique: true, maxlength: 60 },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    description: { type: String, trim: true, maxlength: 300, default: '' },
    basis: {
      label: { type: String, trim: true, maxlength: 60, default: 'المساحة' },
      unit: { type: String, trim: true, maxlength: 20, default: 'م²' },
      default: { type: Number, min: 0, default: 10 },
      min: { type: Number, min: 0, default: 1 },
      max: { type: Number, min: 0, default: 500 },
      step: { type: Number, min: 0, default: 1 }
    },
    items: { type: [packageItemSchema], default: [] },
    active: { type: Boolean, default: true },
    order: { type: Number, default: 0 }
  },
  { timestamps: true }
);

export const Package = mongoose.models.Package || mongoose.model('Package', packageSchema);
