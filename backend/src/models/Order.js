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

// One product line of an order. Price and product details are snapshots taken
// when the order is placed; later offer/catalog changes never alter them.
const orderItemSchema = new mongoose.Schema({
  offer: { type: mongoose.Schema.Types.ObjectId, ref: 'Offer', required: true },
  masterItemId: { type: mongoose.Schema.Types.ObjectId, ref: 'MasterItem' },
  itemName: { type: String, required: true, trim: true },
  unit: { type: String, required: true, trim: true },
  unitPrice: { type: Number, required: true, min: 0 },
  classType: { type: String, enum: ['A', 'B', 'C'], required: true },
  material: { type: String, trim: true, default: '' },
  brand: { type: String, trim: true, default: '' },
  categoryName: { type: String, trim: true, default: '' },
  quantity: { type: Number, required: true, min: 0.001 },
  lineTotal: { type: Number, required: true, min: 0 },
  // Filled in at delivery (server-computed).
  deliveredQuantity: { type: Number, min: 0 },
  finalLine: { type: Number, min: 0 },
  shortageQuantity: { type: Number, min: 0, default: 0 },
  shortageAmount: { type: Number, min: 0, default: 0 }
});

export const MAX_ORDER_ITEMS = 30;

const orderSchema = new mongoose.Schema(
  {
    // All product lines of the order (one supplier). Orders placed before the
    // cart existed are converted to a single line at bootstrap.
    items: {
      type: [orderItemSchema],
      default: [],
      validate: [(v) => v.length <= MAX_ORDER_ITEMS, 'عدد المنتجات في الطلب كبير زيادة.']
    },

    // ── Summary / legacy single-item fields. For one-item orders they mirror the
    // line; for multi-item orders itemName is a title and the rest are unused. ──
    offer: { type: mongoose.Schema.Types.ObjectId, ref: 'Offer', required: true },
    itemName: { type: String, required: true, trim: true },
    unit: { type: String, trim: true },
    unitPrice: { type: Number, min: 0 },
    classType: { type: String, enum: ['A', 'B', 'C'] },
    material: { type: String, trim: true, default: '' },
    categoryName: { type: String, trim: true, default: '' },
    masterItemId: { type: mongoose.Schema.Types.ObjectId, ref: 'MasterItem' },

    contractor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    supplier: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },

    quantity: { type: Number, min: 0.001 },
    note: { type: String, trim: true, maxlength: 500, default: '' },
    deliveryLocation: { type: pointSchema, required: true },
    deliveryAddress: { type: String, trim: true, maxlength: 300, default: '' },
    // Where the driver loads: the supplier's warehouse at ordering time.
    pickup: {
      warehouse: { type: mongoose.Schema.Types.ObjectId },
      name: { type: String, trim: true, default: '' },
      location: { type: pointSchema, default: undefined }
    },
    // Transport as the supplier priced it when the order was placed. Paid to the
    // supplier on top of the goods; never part of the goods invoice.
    transport: {
      set: { type: Boolean, default: false },
      fee: { type: Number, min: 0 },
      perKm: { type: Number, min: 0 },
      distanceKm: { type: Number, min: 0 },
      estimate: { type: Number, min: 0 },
      days: { type: Number, min: 0 },
      // Wasla's own price (services/transportService.js), fixed at ordering.
      // Paid by the contractor to whoever delivers, outside the goods invoice.
      by: { type: String, enum: ['wasla', 'supplier'] },
      amount: { type: Number, min: 0 },
      vehicle: { type: String, trim: true },
      trips: { type: Number, min: 1 },
      perTrip: { type: Number, min: 0 },
      weightTons: { type: Number, min: 0 },
      weightKnown: { type: Boolean },
      setAt: { type: Date },
      raised: { type: Boolean }
    },

    // Original total = Σ unitPrice × ordered quantity (computed on the server at creation).
    originalTotal: { type: Number, required: true, min: 0 },

    status: { type: String, enum: ORDER_STATUSES, default: 'pending', index: true },
    // The order's quantities are held from the offers' stock (orders placed
    // before stock existed aren't), and whether that hold was settled.
    stockReserved: { type: Boolean, default: false },
    stockSettled: { type: Boolean, default: false },

    // Supplier confirmation
    expectedDelivery: { type: Date },
    confirmedAt: { type: Date },
    rejectedAt: { type: Date },
    rejectionReason: { type: String, trim: true, maxlength: 300, default: '' },
    // 'rejected' covers both: the supplier declined, or the contractor cancelled
    // before confirmation (the four order statuses stay as they are).
    cancelledBy: { type: String, enum: ['contractor'] },
    // Contractor's saved project site the order was delivered to (snapshot of its name).
    site: { type: mongoose.Schema.Types.ObjectId },
    siteName: { type: String, trim: true, maxlength: 60 },

    // Delivery PIN: generated when the supplier confirms, handed to the driver,
    // typed by the contractor on site. Proves the driver came from this supplier.
    deliveryPin: { type: String, match: /^\d{4}$/ },
    deliveryPinFailures: { type: Number, default: 0, min: 0 },

    // On-site delivery confirmation (contractor device, driver present)
    driverName: { type: String, trim: true, maxlength: 100 },
    driverPhotoId: { type: mongoose.Schema.Types.ObjectId, ref: 'Upload' },
    driverSignatureId: { type: mongoose.Schema.Types.ObjectId, ref: 'Upload' },
    deliveredQuantity: { type: Number, min: 0 },
    deliveryNote: { type: String, trim: true, maxlength: 500, default: '' },
    deliveredAt: { type: Date },

    // Where the contractor's device was when delivery was confirmed (from the browser,
    // may be missing if the user refused location access) and its distance to the site.
    deliveryCheck: {
      location: { type: pointSchema, default: undefined },
      accuracyM: { type: Number, min: 0 },
      distanceKm: { type: Number, min: 0 },
      farFromSite: { type: Boolean, default: false },
      locationMissing: { type: Boolean, default: false },
      pinVerified: { type: Boolean, default: false },
      ip: { type: String, trim: true, maxlength: 64 },
      userAgent: { type: String, trim: true, maxlength: 300 }
    },
    // Tamper seal: HMAC-SHA256 over the delivery record and the image bytes.
    deliverySeal: { type: String, match: /^[a-f0-9]{64}$/ },
    deliverySealVersion: { type: Number },

    // Who drives the order to site. Separate from the four order statuses:
    // only meaningful while the order is 'confirmed' (and kept afterwards).
    //  open       – every driver sees it and the first to accept takes it
    //  requested  – sent to one driver (chosen by the supplier or an admin)
    //  accepted   – a driver took it
    //  picked_up  – the driver loaded it at the supplier
    dispatch: {
      state: { type: String, enum: ['open', 'requested', 'accepted', 'picked_up'] },
      driver: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      requestedByRole: { type: String, enum: ['supplier', 'admin'] },
      requestedAt: { type: Date },
      acceptedAt: { type: Date },
      pickedUpAt: { type: Date },
      declinedBy: { type: [mongoose.Schema.Types.ObjectId], default: undefined },
      // Driver's last shared position while the job is his (live tracking).
      lastLocation: {
        lat: { type: Number, min: -90, max: 90 },
        lng: { type: Number, min: -180, max: 180 },
        at: { type: Date }
      }
    },
    // 1–5 rating of the driver, once each by the contractor and the supplier.
    driverRatings: {
      type: [
        {
          _id: false,
          by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
          role: { type: String, enum: ['contractor', 'supplier'], required: true },
          driver: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
          score: { type: Number, min: 1, max: 5, required: true },
          comment: { type: String, trim: true, maxlength: 300, default: '' },
          at: { type: Date, default: Date.now }
        }
      ],
      default: undefined
    },

    // How the order came in: the contractor in the app, or a Wasla team member
    // (admin or staff) entering it from a WhatsApp chat on the contractor's behalf.
    createdVia: { type: String, enum: ['app', 'whatsapp'], default: 'app', index: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },

    // Final invoice = Σ unitPrice × deliveredQuantity (server-computed only).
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
orderSchema.index({ status: 1, 'dispatch.state': 1, expectedDelivery: 1 });
orderSchema.index({ 'dispatch.driver': 1, status: 1 });

export const Order = mongoose.models.Order || mongoose.model('Order', orderSchema);
