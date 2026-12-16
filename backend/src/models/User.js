import crypto from 'node:crypto';
import mongoose from 'mongoose';

// staff: Wasla team members who enter WhatsApp orders for contractors (added by an admin).
// customer: a home owner (B2C) who buys ready-made packages.
export const ROLES = ['contractor', 'supplier', 'admin', 'driver', 'staff', 'customer'];
export const VEHICLE_TYPES = ['ربع نقل', 'نص نقل', 'نقل جامبو', 'تريلا', 'قلاب', 'تروسيكل', 'تاني'];
export const ACCOUNT_STATUSES = ['pending', 'approved', 'rejected'];

export const pointSchema = new mongoose.Schema(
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
    // Suppliers only: transport is charged separately from the goods. A fixed
    // amount per order plus an optional amount per km to the site, and how many
    // days after confirmation it usually arrives (0 = same day).
    delivery: {
      set: { type: Boolean, default: false },
      fee: { type: Number, min: 0, max: 1000000, default: 0 },
      perKm: { type: Number, min: 0, max: 100000, default: 0 },
      days: { type: Number, min: 0, max: 30, default: 1 }
    },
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
    // Drivers only: the vehicle and whether they take new deliveries now.
    vehicle: {
      type: { type: String, enum: VEHICLE_TYPES },
      plate: { type: String, trim: true, maxlength: 20, default: '' },
      capacityTons: { type: Number, min: 0, max: 100 }
    },
    // Drivers only: driving license (+ vehicle license) photos, reviewed by an
    // admin. Only a driver with an approved license gets delivery jobs.
    driverLicense: {
      status: { type: String, enum: ['missing', 'submitted', 'approved', 'rejected'], default: 'missing' },
      license: { type: mongoose.Schema.Types.ObjectId, ref: 'DriverDocument' },
      vehicle: { type: mongoose.Schema.Types.ObjectId, ref: 'DriverDocument' },
      submittedAt: { type: Date },
      reviewedAt: { type: Date },
      note: { type: String, trim: true, maxlength: 300, default: '' }
    },
    driverAvailable: { type: Boolean, default: true },
    // Drivers: average of the 1–5 ratings contractors and suppliers give after delivery.
    driverRating: {
      score: { type: Number, min: 1, max: 5 },
      count: { type: Number, default: 0 },
      deliveries: { type: Number, default: 0 }
    },
    // Contractors: saved project sites to deliver to (max 20).
    // Suppliers only: their warehouses. Every offer comes from one of them;
    // distance, transport and the driver's pickup are from that warehouse.
    warehouses: {
      type: [
        new mongoose.Schema({
          name: { type: String, required: true, trim: true, maxlength: 60 },
          address: { type: String, trim: true, maxlength: 300, default: '' },
          location: { type: pointSchema, required: true }
        })
      ],
      default: undefined
    },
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
    // Invites: every account gets a short code; whoever signs up with it is linked.
    inviteCode: { type: String, uppercase: true, trim: true },
    invitedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
    // Suppliers marked by the admin as founding suppliers (badge on their offers).
    founder: { type: Boolean, default: false },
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

userSchema.index({ inviteCode: 1 }, { unique: true, partialFilterExpression: { inviteCode: { $type: 'string' } } });

// No 0/O or 1/I so the code is easy to read out on the phone.
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function newInviteCode() {
  let code = '';
  const bytes = crypto.randomBytes(6);
  for (const b of bytes) code += CODE_ALPHABET[b % CODE_ALPHABET.length];
  return code;
}

/** The user's invite code, created on first use. */
userSchema.methods.ensureInviteCode = async function ensureInviteCode() {
  if (this.inviteCode) return this.inviteCode;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const code = newInviteCode();
    const res = await this.constructor.updateOne({ _id: this._id, inviteCode: { $exists: false } }, { $set: { inviteCode: code } }).catch((e) => {
      if (e?.code === 11000) return null;
      throw e;
    });
    if (res?.modifiedCount) {
      this.inviteCode = code;
      return code;
    }
    const fresh = await this.constructor.findById(this._id).select('inviteCode').lean();
    if (fresh?.inviteCode) return (this.inviteCode = fresh.inviteCode);
  }
  throw new Error('could not create an invite code');
};

/** A driver's license review, as the driver and admins see it. */
export function licenseView(user) {
  const l = user?.driverLicense || {};
  return {
    status: l.status || 'missing',
    note: l.note || '',
    license: l.license ? String(l.license) : null,
    vehicle: l.vehicle ? String(l.vehicle) : null,
    submittedAt: l.submittedAt || null,
    reviewedAt: l.reviewedAt || null
  };
}

/** A supplier's transport terms for display; null until he sets them. */
export function publicDelivery(d) {
  if (!d || !d.set) return null;
  return { days: d.days ?? 1 };
}

/** Transport is priced by Wasla per order now (services/transportService.js). */
export function transportEstimate() {
  return null;
}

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
    founder: this.role === 'supplier' ? Boolean(this.founder) : undefined,
    delivery: this.role === 'supplier' ? publicDelivery(this.delivery) : undefined,
    warehouses:
      this.role === 'supplier'
        ? (this.warehouses || []).map((w) => ({
            id: w._id.toString(),
            name: w.name,
            address: w.address || '',
            location: { lat: w.location.coordinates[1], lng: w.location.coordinates[0] }
          }))
        : undefined,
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
    vehicle:
      this.role === 'driver'
        ? { type: this.vehicle?.type || '', plate: this.vehicle?.plate || '', capacityTons: this.vehicle?.capacityTons ?? null }
        : undefined,
    driverAvailable: this.role === 'driver' ? this.driverAvailable !== false : undefined,
    driverLicense: this.role === 'driver' ? licenseView(this) : undefined,
    driverRating:
      this.role === 'driver'
        ? { score: this.driverRating?.score ?? null, count: this.driverRating?.count || 0, deliveries: this.driverRating?.deliveries || 0 }
        : undefined,
    location,
    createdAt: this.createdAt
  };
};

export const User = mongoose.models.User || mongoose.model('User', userSchema);
