import { serializeDispatch } from '../services/dispatchService.js';
import { publicRating } from '../services/supplierRating.js';
import { orderLines } from '../services/orderItems.js';
import { fromPoint } from './geo.js';
import { publicDelivery, transportEstimate } from '../models/User.js';
import { imageRef } from '../models/MasterItem.js';

const idOf = (value) => {
  if (!value) return null;
  if (typeof value === 'string') return value;
  if (value._id) return value._id.toString();
  return value.toString();
};

export function serializeUserSummary(user, { includeContact = false, includePayment = false } = {}) {
  if (!user || !user._id) return null;
  const summary = {
    id: user._id.toString(),
    name: user.name,
    company: user.company || '',
    address: user.address || ''
  };
  if (includeContact) {
    summary.phone = user.phone || '';
    summary.email = user.email || '';
  }
  if (includePayment) {
    summary.paymentNumber = user.paymentNumber || '';
    summary.accountNumber = user.accountNumber || '';
  }
  return summary;
}

export function serializeOffer(offer, extra = {}) {
  const masterItem = offer.masterItem && offer.masterItem._id ? offer.masterItem : null;
  const category = offer.category && offer.category._id ? offer.category : null;
  const supplier = offer.supplier && offer.supplier._id ? offer.supplier : null;
  return {
    id: offer._id.toString(),
    masterItemId: masterItem ? masterItem._id.toString() : idOf(offer.masterItem),
    itemName: masterItem ? masterItem.name : '',
    imageId: masterItem ? imageRef(masterItem) : null,
    categoryId: category ? category._id.toString() : idOf(offer.category),
    categoryName: category ? category.name : '',
    categoryIcon: category ? category.icon : '',
    classType: offer.classType,
    material: offer.material,
    price: offer.price,
    unit: offer.unit,
    description: offer.description || '',
    brand: offer.brand || '',
    warehouse: offer.warehouse ? { id: offer.warehouse.toString(), name: offer.warehouseName || '' } : null,
    status: offer.status,
    pendingPrice:
      offer.pendingPrice && offer.pendingPrice.price
        ? {
            price: offer.pendingPrice.price,
            requestedAt: offer.pendingPrice.requestedAt || null,
            note: offer.pendingPrice.note || ''
          }
        : null,
    lastPriceChange:
      offer.priceHistory && offer.priceHistory.length
        ? (({ from, to, approvedAt }) => ({ from, to, approvedAt }))(offer.priceHistory[offer.priceHistory.length - 1])
        : null,
    active: offer.active,
    stock: offer.stock ?? null,
    reserved: offer.reserved || 0,
    available: offer.stock === null || offer.stock === undefined ? null : Math.max(0, Math.round((offer.stock - (offer.reserved || 0)) * 1000) / 1000),
    stockIn: offer.stockIn || 0,
    supplier: supplier
      ? {
          id: supplier._id.toString(),
          name: supplier.name,
          company: supplier.company || '',
          address: supplier.address || '',
          rating: publicRating(supplier.rating),
          founder: Boolean(supplier.founder),
          delivery: publicDelivery(supplier.delivery),
          phone: extra.includeSupplierPhone ? supplier.phone || '' : undefined,
          status: extra.includeSupplierStatus ? supplier.status : undefined
        }
      : { id: idOf(offer.supplier) },
    createdAt: offer.createdAt,
    reviewedAt: offer.reviewedAt || null,
    ...(extra.distanceKm !== undefined ? { distanceKm: extra.distanceKm } : {}),
    transportEstimate: supplier ? transportEstimate(supplier.delivery, extra.distanceKm) : null,
    ...(extra.badges ? { badges: extra.badges } : {})
  };
}

/**
 * Serializes an order for a specific viewer role.
 * Contractors see the supplier's payment details and phone only after the
 * supplier confirmed the order (confirmed or completed).
 */
export function serializeOrder(order, viewer) {
  const isAdmin = viewer.role === 'admin';
  const isContractor = viewer.role === 'contractor' || viewer.role === 'customer';
  const isSupplier = viewer.role === 'supplier';
  const isStaff = viewer.role === 'staff';
  const supplierDetailsVisible = isAdmin || isStaff || isSupplier || ['confirmed', 'completed'].includes(order.status);

  const contractor = order.contractor && order.contractor._id ? order.contractor : null;
  const supplier = order.supplier && order.supplier._id ? order.supplier : null;

  return {
    id: order._id.toString(),
    offerId: idOf(order.offer),
    items: orderLines(order).map((l) => ({
      id: l._id.toString(),
      offerId: idOf(l.offer),
      itemName: l.itemName,
      unit: l.unit,
      unitPrice: l.unitPrice,
      classType: l.classType,
      material: l.material || '',
      brand: l.brand || '',
      categoryName: l.categoryName || '',
      quantity: l.quantity,
      lineTotal: l.lineTotal,
      deliveredQuantity: l.deliveredQuantity ?? null,
      finalLine: l.finalLine ?? null,
      shortageQuantity: l.shortageQuantity || 0,
      shortageAmount: l.shortageAmount || 0
    })),
    itemName: order.itemName,
    unit: order.unit,
    unitPrice: order.unitPrice,
    classType: order.classType,
    material: order.material || '',
    categoryName: order.categoryName || '',
    quantity: order.quantity,
    note: order.note || '',
    deliveryLocation: fromPoint(order.deliveryLocation),
    deliveryAddress: order.deliveryAddress || '',
    pickupName: order.pickup?.name || '',
    pickupLocation: fromPoint(order.pickup?.location),
    transport:
      order.transport && (order.transport.set || typeof order.transport.amount === 'number')
        ? {
            by: order.transport.by || 'supplier',
            quoted: Boolean(order.transport.set),
            fee: order.transport.fee || 0,
            perKm: order.transport.perKm || 0,
            days: order.transport.days ?? null,
            distanceKm: order.transport.distanceKm ?? null,
            estimate: order.transport.estimate ?? null,
            amount: order.transport.amount ?? null,
            vehicle: order.transport.vehicle || '',
            trips: order.transport.trips ?? null,
            perTrip: order.transport.perTrip ?? null,
            weightTons: order.transport.weightTons ?? null,
            weightKnown: order.transport.weightKnown !== false,
            raised: Boolean(order.transport.raised)
          }
        : null,
    canCancelForTransport: order.status === 'confirmed' && Boolean(order.transport?.raised) && !order.deliveredAt,
    originalTotal: order.originalTotal,
    status: order.status,
    createdVia: order.createdVia || 'app',
    expectedDelivery: order.expectedDelivery || null,
    confirmedAt: order.confirmedAt || null,
    rejectedAt: order.rejectedAt || null,
    rejectionReason: order.rejectionReason || '',
    driverName: order.driverName || '',
    driverPhotoId: order.driverPhotoId ? order.driverPhotoId.toString() : null,
    driverSignatureId: order.driverSignatureId ? order.driverSignatureId.toString() : null,
    deliveredQuantity: order.deliveredQuantity ?? null,
    deliveryNote: order.deliveryNote || '',
    deliveredAt: order.deliveredAt || null,
    // PIN only for the supplier (to hand to the driver) and admins, never the contractor.
    deliveryPin: (isSupplier || isAdmin) && order.status === 'confirmed' ? order.deliveryPin || null : null,
    deliveryPinLocked: order.status === 'confirmed' && (order.deliveryPinFailures || 0) >= 5,
    deliveryCheck: order.deliveryCheck && order.status === 'completed'
      ? {
          location: fromPoint(order.deliveryCheck.location),
          accuracyM: order.deliveryCheck.accuracyM ?? null,
          distanceKm: order.deliveryCheck.distanceKm ?? null,
          farFromSite: Boolean(order.deliveryCheck.farFromSite),
          locationMissing: Boolean(order.deliveryCheck.locationMissing),
          pinVerified: Boolean(order.deliveryCheck.pinVerified),
          ...(isAdmin ? { ip: order.deliveryCheck.ip || '', userAgent: order.deliveryCheck.userAgent || '' } : {})
        }
      : null,
    cancelledBy: order.cancelledBy || null,
    dispatch: serializeDispatch(order, viewer),
    siteId: order.site ? order.site.toString() : null,
    siteName: order.siteName || '',
    sealed: Boolean(order.deliverySeal),
    // Short reference printed on invoices (a prefix of the seal, reveals nothing).
    sealRef: order.deliverySeal ? order.deliverySeal.slice(0, 12).toUpperCase() : null,
    finalInvoice: order.finalInvoice ?? null,
    hasShortage: Boolean(order.hasShortage),
    shortageQuantity: order.shortageQuantity || 0,
    shortageAmount: order.shortageAmount || 0,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    contractor: contractor
      ? serializeUserSummary(contractor, { includeContact: isSupplier || isAdmin || isStaff || isContractor })
      : { id: idOf(order.contractor) },
    supplier: supplier
      ? serializeUserSummary(supplier, {
          includeContact: supplierDetailsVisible,
          includePayment: supplierDetailsVisible
        })
      : { id: idOf(order.supplier) },
    supplierDetailsVisible
  };
}
