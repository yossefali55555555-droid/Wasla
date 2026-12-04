import mongoose from 'mongoose';

/** A browser/app push endpoint registered by a signed-in user. */
const pushSubscriptionSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    endpoint: { type: String, required: true, unique: true, maxlength: 1000 },
    keys: {
      p256dh: { type: String, required: true, maxlength: 200 },
      auth: { type: String, required: true, maxlength: 100 }
    },
    userAgent: { type: String, trim: true, maxlength: 300, default: '' },
    failures: { type: Number, default: 0 }
  },
  { timestamps: true }
);

export const PushSubscription = mongoose.models.PushSubscription || mongoose.model('PushSubscription', pushSubscriptionSchema);
