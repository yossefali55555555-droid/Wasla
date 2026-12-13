import mongoose from 'mongoose';

export const STOCK_MOVE_KINDS = ['opening', 'add', 'adjust', 'delivery', 'return'];

/** One change to an offer's stock: opening balance, more goods, a count fix, a delivery, or a shortage coming back. */
const stockMoveSchema = new mongoose.Schema(
  {
    supplier: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    offer: { type: mongoose.Schema.Types.ObjectId, ref: 'Offer', required: true, index: true },
    warehouse: { type: mongoose.Schema.Types.ObjectId },
    itemName: { type: String, trim: true, default: '' },
    classType: { type: String, trim: true, default: '' },
    unit: { type: String, trim: true, default: '' },
    kind: { type: String, enum: STOCK_MOVE_KINDS, required: true },
    change: { type: Number, required: true },
    balance: { type: Number, required: true },
    order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order' },
    note: { type: String, trim: true, maxlength: 200, default: '' }
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

stockMoveSchema.index({ supplier: 1, warehouse: 1, createdAt: -1 });

export const StockMove = mongoose.models.StockMove || mongoose.model('StockMove', stockMoveSchema);
