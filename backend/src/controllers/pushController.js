import { PushSubscription } from '../models/index.js';
import { getVapidKeys } from '../services/outboundService.js';
import { isAllowedEndpoint } from '../services/webPush.js';
import { badRequest } from '../utils/AppError.js';

/** Public VAPID key the browser needs to subscribe. */
export async function publicKey(req, res) {
  const { publicKey: key } = await getVapidKeys();
  res.json({ publicKey: key });
}

export async function subscribe(req, res) {
  const { endpoint, keys } = req.body;
  if (!isAllowedEndpoint(endpoint)) throw badRequest('المتصفح ده مش مدعوم للإشعارات.');
  await PushSubscription.findOneAndUpdate(
    { endpoint },
    { $set: { user: req.user._id, keys, userAgent: String(req.get('user-agent') || '').slice(0, 300), failures: 0 } },
    { upsert: true, setDefaultsOnInsert: true }
  );
  // Keep the list bounded: at most 10 devices per user, newest first.
  const extra = await PushSubscription.find({ user: req.user._id }).sort({ updatedAt: -1 }).skip(10).select('_id').lean();
  if (extra.length) await PushSubscription.deleteMany({ _id: { $in: extra.map((d) => d._id) } });
  res.json({ ok: true });
}

export async function unsubscribe(req, res) {
  await PushSubscription.deleteOne({ endpoint: req.body.endpoint, user: req.user._id });
  res.json({ ok: true });
}
