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

// Immutable: block updates and deletes through the model.
const immutable = function blockChange(next) {
  next(new Error('Order messages cannot be changed.'));
};
orderMessageSchema.pre(['updateOne', 'updateMany', 'findOneAndUpdate', 'deleteOne', 'deleteMany', 'findOneAndDelete', 'replaceOne'], function guard(next) {
  // Only marking as read is allowed.
  const update = this.getUpdate ? this.getUpdate() : null;
  const keys = update ? Object.keys(update) : [];
  if (keys.length && keys.every((k) => k === '$addToSet' && Object.keys(update[k]).every((f) => f === 'readBy'))) return next();
  return immutable(next);
});

export const OrderMessage = mongoose.models.OrderMessage || mongoose.model('OrderMessage', orderMessageSchema);
