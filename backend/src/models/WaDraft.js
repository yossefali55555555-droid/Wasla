import mongoose from 'mongoose';

/**
 * What a visitor or contractor was about to order when they tapped
 * "order on WhatsApp". The WhatsApp message carries only its short code;
 * a team member opens the code to turn it into real orders.
 */
const lineSchema = new mongoose.Schema(
  {
    offer: { type: mongoose.Schema.Types.ObjectId, ref: 'Offer' },
    masterItem: { type: mongoose.Schema.Types.ObjectId, ref: 'MasterItem' },
    name: { type: String, required: true, trim: true, maxlength: 200 },
    quantity: { type: Number, required: true, min: 0 },
    unit: { type: String, trim: true, maxlength: 40, default: '' }
  },
  { _id: false }
);

const waDraftSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true },
    source: { type: String, enum: ['cart', 'boq', 'boq-file', 'calculator', 'package', 'prices', 'catalog', 'other'], default: 'other' },
    lines: { type: [lineSchema], default: [] },
    contractor: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    location: {
      type: { type: String, enum: ['Point'] },
      coordinates: { type: [Number], default: undefined }
    },
    address: { type: String, trim: true, maxlength: 300, default: '' },
    note: { type: String, trim: true, maxlength: 500, default: '' },
    usedAt: { type: Date },
    usedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    orders: { type: [mongoose.Schema.Types.ObjectId], ref: 'Order', default: undefined },
    // Drafts nobody followed up on are removed after 30 days.
    expiresAt: { type: Date, default: () => new Date(Date.now() + 30 * 24 * 3600 * 1000) }
  },
  { timestamps: true }
);

waDraftSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const WaDraft = mongoose.models.WaDraft || mongoose.model('WaDraft', waDraftSchema);
