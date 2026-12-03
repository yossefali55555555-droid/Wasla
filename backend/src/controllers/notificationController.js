import mongoose from 'mongoose';
import { Notification } from '../models/index.js';
import { notFound } from '../utils/AppError.js';

const serialize = (notification) => ({
  id: notification._id.toString(),
  message: notification.message,
  link: notification.link || '',
  isRead: notification.isRead,
  createdAt: notification.createdAt
});

// Every query is scoped to req.user so nobody can read or modify others' notifications.
export async function listNotifications(req, res) {
  const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 8, 1), 100);
  const [notifications, unreadCount] = await Promise.all([
    Notification.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(limit).lean(),
    Notification.countDocuments({ user: req.user._id, isRead: false })
  ]);
  res.set('Cache-Control', 'no-store');
  res.json({ notifications: notifications.map(serialize), unreadCount });
}

export async function unreadCount(req, res) {
  const count = await Notification.countDocuments({ user: req.user._id, isRead: false });
  res.set('Cache-Control', 'no-store');
  res.json({ unreadCount: count });
}

export async function markAllRead(req, res) {
  await Notification.updateMany({ user: req.user._id, isRead: false }, { $set: { isRead: true } });
  res.json({ ok: true, unreadCount: 0 });
}

export async function markRead(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) throw notFound('الإشعار مش موجود.');
  const result = await Notification.updateOne({ _id: req.params.id, user: req.user._id }, { $set: { isRead: true } });
  if (result.matchedCount === 0) throw notFound('الإشعار مش موجود.');
  const count = await Notification.countDocuments({ user: req.user._id, isRead: false });
  res.json({ ok: true, unreadCount: count });
}
