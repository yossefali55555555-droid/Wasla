import mongoose from 'mongoose';

// Only these four statuses exist. Do not add more.
export const ORDER_STATUSES = ['pending', 'confirmed', 'completed', 'rejected'];

const pointSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ['Point'], required: true },
    coordinates: { type: [Number], required: true }
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    offer: { type: mongoose.Schema.Types.ObjectId, ref: 'Offer', required: true },

    // ── Snapshots taken at order time. Later offer/catalog changes never alter these. ──
    itemName: { type: String, required: true, trim: true },
    unit: { type: String, required: true, trim: true },
    unitPrice: { type: Number, required: true, min: 0 },
    classType: { type: String, enum: ['A', 'B', 'C'], required: true },
    material: { type: String, trim: true, default: '' },
    categoryName: { type: String, trim: true, default: '' },
    masterItemId: { type: mongoose.Schema.Types.ObjectId, ref: 'MasterItem' },

    contractor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    supplier: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },

    quantity: { type: Number, required: true, min: 0.001 },
    note: { type: String, trim: true, maxlength: 500, default: '' },
    deliveryLocation: { type: pointSchema, required: true },
    deliveryAddress: { type: String, trim: true, maxlength: 300, default: '' },

    // Original total = unitPrice × ordered quantity (computed on the server at creation).
    originalTotal: { type: Number, required: true, min: 0 },

    status: { type: String, enum: ORDER_STATUSES, default: 'pending', index: true },

    // Supplier confirmation
    expectedDelivery: { type: Date },
    confirmedAt: { type: Date },
    rejectedAt: { type: Date },
    rejectionReason: { type: String, trim: true, maxlength: 300, default: '' },

    // On-site delivery confirmation (contractor device, driver present)
    driverName: { type: String, trim: true, maxlength: 100 },
    driverPhotoId: { type: mongoose.Schema.Types.ObjectId, ref: 'Upload' },
    driverSignatureId: { type: mongoose.Schema.Types.ObjectId, ref: 'Upload' },
    deliveredQuantity: { type: Number, min: 0 },
    deliveryNote: { type: String, trim: true, maxlength: 500, default: '' },
    deliveredAt: { type: Date },

    // Final invoice = unitPrice × deliveredQuantity (server-computed only).
    finalInvoice: { type: Number, min: 0 },
    hasShortage: { type: Boolean, default: false, index: true },
    shortageQuantity: { type: Number, min: 0, default: 0 },
    shortageAmount: { type: Number, min: 0, default: 0 }
  },
  { timestamps: true }
);

orderSchema.index({ deliveryLocation: '2dsphere' });
orderSchema.index({ contractor: 1, createdAt: -1 });
orderSchema.index({ supplier: 1, createdAt: -1 });
orderSchema.index({ status: 1, hasShortage: 1, deliveredAt: -1 });

export const Order = mongoose.models.Order || mongoose.model('Order', orderSchema);
