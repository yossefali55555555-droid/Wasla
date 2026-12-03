import mongoose from 'mongoose';

// Backing collection for express-rate-limit. Serverless instances do not share
// memory, so counters must live in MongoDB to be enforced consistently.
const rateLimitSchema = new mongoose.Schema(
  {
    _id: { type: String },
    hits: { type: Number, default: 0 },
    resetAt: { type: Date, required: true }
  },
  { versionKey: false }
);

// MongoDB removes each counter automatically once its window is over.
rateLimitSchema.index({ resetAt: 1 }, { expireAfterSeconds: 0 });

export const RateLimit = mongoose.models.RateLimit || mongoose.model('RateLimit', rateLimitSchema);
