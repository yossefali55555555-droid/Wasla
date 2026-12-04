import mongoose from 'mongoose';

/** Small key/value store for server settings generated at runtime (e.g. VAPID keys). */
const appSettingSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true },
    value: { type: mongoose.Schema.Types.Mixed, required: true }
  },
  { timestamps: true }
);

export const AppSetting = mongoose.models.AppSetting || mongoose.model('AppSetting', appSettingSchema);
