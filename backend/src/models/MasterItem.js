import mongoose from 'mongoose';

const masterItemSchema = new mongoose.Schema(
  {
    category: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    defaultUnit: { type: String, required: true, trim: true, maxlength: 30 }
  },
  { timestamps: true }
);

masterItemSchema.index({ category: 1, name: 1 }, { unique: true });

export const MasterItem = mongoose.models.MasterItem || mongoose.model('MasterItem', masterItemSchema);
