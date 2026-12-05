import mongoose from 'mongoose';

/**
 * A message in an order's thread between the contractor and the supplier
 * (admins can read and reply). Messages are never edited or deleted, so the
 * thread stays a record if there is a dispute.
 */
const orderMessageSchema = new mongoose.Schema(
  {
    order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true },
    sender: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    senderRole: { type: String, enum: ['contractor', 'supplier', 'admin'], required: true },
    body: { type: String, trim: true, maxlength: 1000, default: '' },
    image: { type: mongoose.Schema.Types.ObjectId, ref: 'Upload' },
    readBy: { type: [mongoose.Schema.Types.ObjectId], default: [] }
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

orderMessageSchema.index({ order: 1, createdAt: 1 });
orderMessageSchema.index({ order: 1, readBy: 1 });

// Immutable: block updates and deletes through the model. The only change
// allowed is adding a reader to `readBy` (read receipts).
const READ_ONLY_OPS = new Set(['$addToSet']);
function onlyMarksRead(update) {
  if (!update || typeof update !== 'object') return false;
  const ops = Object.entries(update).filter(([, fields]) => fields && Object.keys(fields).length);
  if (!ops.length) return false;
  return ops.every(([op, fields]) => {
    const keys = Object.keys(fields);
    if (op === '$setOnInsert') return keys.every((k) => k === 'createdAt'); // added by timestamps
    return READ_ONLY_OPS.has(op) && keys.every((k) => k === 'readBy');
  });
}

orderMessageSchema.pre(
  ['updateOne', 'updateMany', 'findOneAndUpdate', 'deleteOne', 'deleteMany', 'findOneAndDelete', 'replaceOne'],
  { document: false, query: true },
  function guard(next) {
    const isUpdate = ['updateOne', 'updateMany', 'findOneAndUpdate'].includes(this.op);
    if (isUpdate && onlyMarksRead(this.getUpdate())) return next();
    return next(new Error('Order messages cannot be changed.'));
  }
);

export const OrderMessage = mongoose.models.OrderMessage || mongoose.model('OrderMessage', orderMessageSchema);
