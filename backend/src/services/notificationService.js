import { Notification, User } from '../models/index.js';
import { deliverOutbound } from './outboundService.js';

/** Creates one in-app notification. Failures are logged but never break the main action. */
export async function notifyUser(userId, message, link = '') {
  try {
    await Notification.create({ user: userId, message, link });
  } catch (error) {
    console.error('[notify] failed to create notification:', error.message);
  }
  // Push to the user's devices and email (if set up). Never breaks the main action.
  await deliverOutbound([userId], message, link);
}

/** Notifies every approved admin account. */
export async function notifyAdmins(message, link = '') {
  try {
    const admins = await User.find({ role: 'admin', status: 'approved' }).select('_id').lean();
    if (admins.length === 0) return 0;
    await Notification.insertMany(admins.map((admin) => ({ user: admin._id, message, link })));
    await deliverOutbound(
      admins.map((admin) => admin._id),
      message,
      link
    );
    return admins.length;
  } catch (error) {
    console.error('[notify] failed to notify admins:', error.message);
    return 0;
  }
}
