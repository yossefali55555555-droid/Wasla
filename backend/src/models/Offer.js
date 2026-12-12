import mongoose from 'mongoose';
import { pointSchema } from './User.js';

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
    // Maker as contractors ask for it ("عز", "السويدي"). Optional.
    brand: { type: String, trim: true, maxlength: 60, default: '' },
    // The supplier's warehouse the goods leave from (a subdocument of
    // supplier.warehouses), with its place copied here for distance queries.
    warehouse: { type: mongoose.Schema.Types.ObjectId },
    warehouseName: { type: String, trim: true, default: '' },
    location: { type: pointSchema, default: undefined },
    status: { type: String, enum: OFFER_STATUSES, default: 'pending', index: true },
    active: { type: Boolean, default: true },
    // Stock in the warehouse (in the offer's unit). An offer without stock
    // isn't shown to contractors. Orders reserve from it while open and take
    // the delivered quantity off it when they're delivered.
    stock: { type: Number, min: 0, default: null },
    reserved: { type: Number, min: 0, default: 0 },
    // Everything that ever came in (opening + additions), to tell when it's running low.
    stockIn: { type: Number, min: 0, default: 0 },
    reviewedAt: { type: Date },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },

    // A new price for an approved offer waits here for admin approval; until
    // then the offer stays live at `price`. Orders always snapshot `price`.
    pendingPrice: {
      price: { type: Number, min: 0.01, max: 100000000 },
      requestedAt: { type: Date },
      note: { type: String, trim: true, maxlength: 200, default: '' }
    },
    // Approved price changes, newest last (kept short).
    priceHistory: {
      type: [
        {
          _id: false,
          from: { type: Number, required: true },
          to: { type: Number, required: true },
          approvedAt: { type: Date, required: true },
          approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }
        }
      ],
      default: []
    }
  },
  { timestamps: true }
);

offerSchema.index({ status: 1, active: 1, masterItem: 1, price: 1 });
offerSchema.index({ supplier: 1, createdAt: -1 });
offerSchema.index({ 'pendingPrice.requestedAt': 1 }, { sparse: true });

export const Offer = mongoose.models.Offer || mongoose.model('Offer', offerSchema);
