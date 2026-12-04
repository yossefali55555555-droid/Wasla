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
    location,
    createdAt: this.createdAt
  };
};

export const User = mongoose.models.User || mongoose.model('User', userSchema);
