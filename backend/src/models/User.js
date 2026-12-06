import mongoose from 'mongoose';

export const ROLES = ['contractor', 'supplier', 'admin'];
export const ACCOUNT_STATUSES = ['pending', 'approved', 'rejected'];

const pointSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ['Point'], required: true },
    // GeoJSON order: [longitude, latitude]
    coordinates: {
      type: [Number],
      required: true,
      validate: {
        validator: (value) =>
          Array.isArray(value) &&
          value.length === 2 &&
          value[0] >= -180 &&
          value[0] <= 180 &&
          value[1] >= -90 &&
          value[1] <= 90,
        message: 'إحداثيات غير صحيحة'
      }
    }
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    role: { type: String, enum: ROLES, required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 100 },
    company: { type: String, trim: true, maxlength: 150, default: '' },
    phone: { type: String, required: true, trim: true, maxlength: 20 },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 160
    },
    passwordHash: { type: String, required: true, select: false },
    status: { type: String, enum: ACCOUNT_STATUSES, default: 'pending', index: true },
    paymentNumber: { type: String, trim: true, maxlength: 60, default: '' },
    accountNumber: { type: String, trim: true, maxlength: 60, default: '' },
    // No default: documents without a location are skipped by the 2dsphere index.
    location: { type: pointSchema, default: undefined },
    address: { type: String, trim: true, maxlength: 300, default: '' },
    // Suppliers only: automatic rating from delivery records (services/supplierRating.js).
    rating: {
      score: { type: Number, min: 1, max: 5 },
      completedOrders: { type: Number, default: 0 },
      shortageOrders: { type: Number, default: 0 },
      decidedOrders: { type: Number, default: 0 },
      fullDeliveryRate: { type: Number, min: 0, max: 1 },
      fulfillmentRate: { type: Number, min: 0, max: 1 },
      onTimeRate: { type: Number, min: 0, max: 1 },
      acceptanceRate: { type: Number, min: 0, max: 1 },
      medianResponseHours: { type: Number, min: 0 },
      computedAt: { type: Date }
    },
    // Contractors: saved project sites to deliver to (max 20).
    sites: {
      type: [
        new mongoose.Schema({
          name: { type: String, required: true, trim: true, maxlength: 60 },
          address: { type: String, trim: true, maxlength: 300, default: '' },
          location: { type: pointSchema, required: true }
        })
      ],
      default: [],
      validate: [(v) => v.length <= 20, 'أقصى عدد مواقع ٢٠.']
    },
    // Demo accounts created from the admin panel (removable in one click).
    isDemo: { type: Boolean, default: false, index: true },
    // Bumped when the password is reset: every older session is signed out.
    sessionVersion: { type: Number, default: 0 },
    // Notifications by email (when email sending is set up). Users can turn it off.
    emailNotifications: { type: Boolean, default: true },
    statusChangedAt: { type: Date },
    lastLoginAt: { type: Date }
  },
  { timestamps: true }
);

userSchema.index({ location: '2dsphere' });
userSchema.index({ role: 1, status: 1 });

userSchema.methods.toPublicJSON = function toPublicJSON() {
  const location =
    this.location && Array.isArray(this.location.coordinates)
      ? { lat: this.location.coordinates[1], lng: this.location.coordinates[0] }
      : null;
  return {
    id: this._id.toString(),
    role: this.role,
    name: this.name,
    company: this.company,
    phone: this.phone,
    email: this.email,
    status: this.status,
    paymentNumber: this.paymentNumber,
    accountNumber: this.accountNumber,
    address: this.address,
    emailNotifications: this.emailNotifications !== false,
    isDemo: Boolean(this.isDemo),
    sites:
      this.role === 'contractor'
        ? (this.sites || []).map((site) => ({
            id: site._id.toString(),
            name: site.name,
            address: site.address || '',
            location: { lat: site.location.coordinates[1], lng: site.location.coordinates[0] }
          }))
        : undefined,
    rating:
      this.role === 'supplier' && this.rating && this.rating.computedAt
        ? {
            score: this.rating.score ?? null,
            completedOrders: this.rating.completedOrders || 0,
            fullDeliveryRate: this.rating.fullDeliveryRate ?? null,
            onTimeRate: this.rating.onTimeRate ?? null
          }
        : undefined,
    location,
    createdAt: this.createdAt
  };
};

export const User = mongoose.models.User || mongoose.model('User', userSchema);
