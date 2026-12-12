import mongoose from 'mongoose';

const masterItemSchema = new mongoose.Schema(
  {
    category: { type: mongoose.Schema.Types.ObjectId, ref: 'Category', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    defaultUnit: { type: String, required: true, trim: true, maxlength: 30 },
    // Product photo (CatalogImage), set by the admin. Shown publicly.
    image: { type: mongoose.Schema.Types.ObjectId, ref: 'CatalogImage', default: null },
    // Tons per unit, for pricing transport. Empty: guessed from the unit name.
    unitTons: { type: Number, min: 0, max: 100 }
  },
  { timestamps: true }
);

masterItemSchema.index({ category: 1, name: 1 }, { unique: true });

export const MasterItem = mongoose.models.MasterItem || mongoose.model('MasterItem', masterItemSchema);
