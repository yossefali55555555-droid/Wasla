import mongoose from 'mongoose';
import { Notification, Order, OrderMessage, Upload } from '../models/index.js';
import { processDeliveryPhoto } from '../services/imageService.js';
import { notifyUser } from '../services/notificationService.js';
import { badRequest, notFound } from '../utils/AppError.js';

const NOTIFY_QUIET_MS = 10 * 60 * 1000; // one alert per thread per 10 minutes while unread
const MAX_THREAD = 500;

async function threadOrder(req) {
  if (!mongoose.isValidObjectId(req.params.id)) throw notFound('الطلب مش موجود.');
  const order = await Order.findById(req.params.id).select('contractor supplier itemName status').lean();
  if (!order) throw notFound('الطلب مش موجود.');
  const me = req.user._id.toString();
  const party = order.contractor.toString() === me ? 'contractor' : order.supplier.toString() === me ? 'supplier' : null;
  if (!party && req.user.role !== 'admin') throw notFound('الطلب مش موجود.');
  return order;
}

function serializeMessage(m, me) {
  const sender = m.sender && m.sender._id ? m.sender : null;
  return {
    id: m._id.toString(),
    senderId: (sender?._id || m.sender).toString(),
    senderRole: m.senderRole,
    senderName: m.senderRole === 'admin' ? 'إدارة وصلة' : sender ? sender.company || sender.name : '',
    mine: (sender?._id || m.sender).toString() === me,
    body: m.body || '',
    imageId: m.image ? m.image.toString() : null,
    createdAt: m.createdAt
  };
}

/** The order's thread, oldest first. Opening it marks the other side's messages as read. */
export async function listMessages(req, res) {
  const order = await threadOrder(req);
  const me = req.user._id;
  const messages = await OrderMessage.find({ order: order._id })
    .sort({ createdAt: 1 })
    .limit(MAX_THREAD)
    .populate('sender', 'name company')
    .lean();
  await OrderMessage.updateMany(
    { order: order._id, sender: { $ne: me }, readBy: { $ne: me } },
    { $addToSet: { readBy: me } },
    { timestamps: false }
  );
  res.set('Cache-Control', 'no-store');
  res.json({ messages: messages.map((m) => serializeMessage(m, me.toString())) });
}

/** Sends a message (text and/or one photo). Nothing can be edited or deleted afterwards. */
export async function postMessage(req, res) {
  const order = await threadOrder(req);
  const body = String(req.body?.body ?? '').trim();
  const file = req.files?.image?.[0];
  if (body.length > 1000) throw badRequest('الرسالة طويلة زيادة (أقصى ١٠٠٠ حرف).', { fields: { body: 'أقصى ١٠٠٠ حرف.' } });
  if (!body && !file) throw badRequest('اكتب رسالة أو ابعت صورة.', { fields: { body: 'الرسالة فاضية.' } });

  const me = req.user._id;
  const role = req.user.role === 'admin' ? 'admin' : order.contractor.toString() === me.toString() ? 'contractor' : 'supplier';

  let imageId;
  if (file) {
    const image = await processDeliveryPhoto(file);
    const upload = await Upload.create({
      data: image.data,
      contentType: image.contentType,
      size: image.size,
      kind: 'message',
      order: order._id,
      uploadedBy: me,
      width: image.width,
      height: image.height
    });
    imageId = upload._id;
  }

  const message = await OrderMessage.create({ order: order._id, sender: me, senderRole: role, body, image: imageId, readBy: [me] });

  // Tell the other side (admins' replies go to both parties), at most once per 10 minutes while unread.
  const recipients = role === 'contractor' ? [order.supplier] : role === 'supplier' ? [order.contractor] : [order.contractor, order.supplier];
  const link = `/orders/${order._id}#messages`;
  const who = role === 'admin' ? 'إدارة وصلة' : req.user.company || req.user.name;
  const preview = body ? `: «${body.length > 80 ? `${body.slice(0, 77)}…` : body}»` : ' (صورة)';
  for (const userId of recipients) {
    const recent = await Notification.findOne({ user: userId, link, isRead: false, createdAt: { $gt: new Date(Date.now() - NOTIFY_QUIET_MS) } })
      .select('_id')
      .lean();
    if (!recent) await notifyUser(userId, `💬 رسالة من ${who} على طلب ${order.itemName}${preview}`, link);
  }

  const populated = await OrderMessage.findById(message._id).populate('sender', 'name company').lean();
  res.status(201).json({ message: serializeMessage(populated, me.toString()) });
}

/** Unread counts for a set of orders (for order lists). */
export async function unreadCounts(orderIds, userId) {
  if (!orderIds.length) return new Map();
  const rows = await OrderMessage.aggregate([
    { $match: { order: { $in: orderIds }, sender: { $ne: userId }, readBy: { $ne: userId } } },
    { $group: { _id: '$order', count: { $sum: 1 } } }
  ]);
  return new Map(rows.map((r) => [r._id.toString(), r.count]));
}
