import { Router } from 'express';
import { asyncHandler as h } from '../utils/asyncHandler.js';
import { requireAuth, requireApproved, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { publicLimiter, loginLimiter, registerLimiter, sensitiveLimiter, uploadLimiter, catalogImageLimiter, assistantLimiter, forgotLimiter } from '../middleware/rateLimit.js';
import { parseDeliveryUpload, parseMessageUpload, parseCatalogImage, parseLicenseImages } from '../middleware/upload.js';
import * as auth from '../controllers/authController.js';
import * as passwords from '../controllers/passwordController.js';
import * as push from '../controllers/pushController.js';
import * as reports from '../controllers/reportController.js';
import * as messages from '../controllers/messageController.js';
import * as boq from '../controllers/boqController.js';
import * as demo from '../controllers/demoController.js';
import * as purge from '../controllers/purgeController.js';
import * as drivers from '../controllers/driverController.js';
import * as publicApi from '../controllers/publicController.js';
import * as catalog from '../controllers/catalogController.js';
import * as packages from '../controllers/packageController.js';
import * as offers from '../controllers/offerController.js';
import * as orders from '../controllers/orderController.js';
import * as notifications from '../controllers/notificationController.js';
import * as uploads from '../controllers/uploadController.js';
import * as admin from '../controllers/adminController.js';
import * as assistant from '../controllers/assistantController.js';
import * as whatsapp from '../controllers/whatsappController.js';
import {
  whatsappNumberSchema,
  waDraftSchema,
  staffSchema,
  waContractorSchema,
  waOrdersSchema,
  adminSupplierSchema,
  registerSchema,
  loginSchema,
  profileSchema,
  offerBrandSchema,
  offerWarehouseSchema,
  transportRatesSchema,
  licenseReviewSchema,
  imageUrlSchema,
  adminSupplierOffersSchema,
  offerStockSchema,
  packageQuoteSchema,
  packageSchema,
  transportQuoteSchema,
  offerCreateSchema,
  offerActiveSchema,
  browseQuerySchema,
  orderCreateSchema,
  orderConfirmSchema,
  orderRescheduleSchema,
  orderRejectSchema,
  ordersQuerySchema,
  statusDecisionSchema,
  categorySchema,
  masterItemSchema,
  masterItemUpdateSchema,
  adminDriverSchema,
  adminListQuerySchema,
  adminOrdersQuerySchema,
  assistantMessageSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  pushSubscribeSchema,
  pushUnsubscribeSchema,
  offerPriceSchema,
  priceDecisionSchema,
  bulkPriceSchema,
  offerImportSchema,
  cancelOrderSchema,
  siteSchema,
  reportQuerySchema,
  boqMatchSchema,
  boqPriceSchema
} from '../validators/schemas.js';

const router = Router();
const approved = [requireAuth, requireApproved];
// Buyers: contractors and home customers order the same way.
const contractor = [...approved, requireRole('contractor', 'customer')];
const supplier = [...approved, requireRole('supplier')];
const adminOnly = [...approved, requireRole('admin')];
const driverOnly = [...approved, requireRole('driver')];
// Wasla team: admins and staff (WhatsApp orders for contractors).
const team = [...approved, requireRole('admin', 'staff')];

// ── Health ─────────────────────────────────────────────
router.get('/health', (req, res) => res.json({ ok: true, service: 'wasla-api', time: new Date().toISOString() }));

// ── Auth ───────────────────────────────────────────────
router.get('/auth/csrf', h(auth.getCsrfToken));
router.get('/auth/me', h(auth.me));
router.get('/auth/invite', ...approved, h(auth.myInvite));
router.post('/auth/register', registerLimiter, validate(registerSchema), h(auth.register));
router.post('/auth/login', loginLimiter, validate(loginSchema), h(auth.login));
router.post('/auth/logout', h(auth.logout));
router.post('/auth/forgot-password', forgotLimiter, validate(forgotPasswordSchema), h(passwords.forgotPassword));
router.post('/auth/reset-password', forgotLimiter, validate(resetPasswordSchema), h(passwords.resetPassword));

router.get('/push/public-key', h(push.publicKey));
// Public (no sign-in)
router.get('/public/prices', publicLimiter, h(publicApi.dailyPrices));
router.get('/public/catalog', publicLimiter, h(publicApi.publicCatalog));
router.get('/packages', publicLimiter, h(packages.list));
router.post('/packages/:slug/quote', publicLimiter, validate(packageQuoteSchema), h(packages.quote));
router.get('/admin/packages', ...adminOnly, h(packages.adminList));
router.post('/admin/packages', ...adminOnly, sensitiveLimiter, validate(packageSchema), h(packages.create));
router.put('/admin/packages/:id', ...adminOnly, sensitiveLimiter, validate(packageSchema), h(packages.update));
router.delete('/admin/packages/:id', ...adminOnly, sensitiveLimiter, h(packages.remove));
router.get('/public/images/:id', h(publicApi.catalogImage));
router.get('/public/image-credits', publicLimiter, h(publicApi.imageCredits));
router.get('/public/invite/:code', publicLimiter, h(publicApi.inviteInfo));
router.get('/public/whatsapp', publicLimiter, h(whatsapp.publicWhatsapp));
router.post('/public/wa-drafts', publicLimiter, validate(waDraftSchema), h(whatsapp.createDraft));

// ── WhatsApp orders entered by the Wasla team ──────────
router.get('/assist/drafts/:code', ...team, h(whatsapp.getDraft));
router.get('/assist/contractors', ...team, h(whatsapp.searchContractors));
router.post('/assist/contractors', ...team, sensitiveLimiter, validate(waContractorSchema), h(whatsapp.createContractor));
router.get('/assist/orders', ...team, h(whatsapp.listWhatsappOrders));
router.post('/assist/orders', ...team, sensitiveLimiter, validate(waOrdersSchema), h(whatsapp.createWhatsappOrders));
router.put('/admin/settings/whatsapp', ...adminOnly, validate(whatsappNumberSchema), h(whatsapp.setWhatsappNumber));
router.get('/admin/staff', ...adminOnly, h(whatsapp.listStaff));
router.post('/admin/suppliers', ...adminOnly, sensitiveLimiter, validate(adminSupplierSchema), h(whatsapp.createSupplier));
router.post('/admin/staff', ...adminOnly, sensitiveLimiter, validate(staffSchema), h(whatsapp.createStaff));
router.post('/push/subscribe', ...approved, sensitiveLimiter, validate(pushSubscribeSchema), h(push.subscribe));
router.post('/push/unsubscribe', requireAuth, validate(pushUnsubscribeSchema), h(push.unsubscribe));
router.put('/auth/profile', ...approved, sensitiveLimiter, validate(profileSchema), h(auth.updateProfile));
router.post('/auth/sites', ...contractor, validate(siteSchema), h(auth.addSite));
router.put('/auth/sites/:siteId', ...contractor, validate(siteSchema), h(auth.updateSite));
router.delete('/auth/sites/:siteId', ...contractor, h(auth.deleteSite));
router.post('/auth/warehouses', ...supplier, validate(siteSchema), h(auth.addWarehouse));
router.put('/auth/warehouses/:warehouseId', ...supplier, validate(siteSchema), h(auth.updateWarehouse));
router.delete('/auth/warehouses/:warehouseId', ...supplier, h(auth.deleteWarehouse));
router.patch('/offers/:id/warehouse', ...supplier, validate(offerWarehouseSchema), h(offers.setOfferWarehouse));

// ── Catalog (read-only for every approved user) ────────
router.get('/catalog/categories', ...approved, h(catalog.listCategories));
router.get('/catalog/items', ...approved, h(catalog.listMasterItems));

// ── Offers ─────────────────────────────────────────────
router.get('/offers', ...approved, requireRole('contractor', 'admin', 'staff'), validate(browseQuerySchema, 'query'), h(offers.browseOffers));
router.get('/offers/mine', ...supplier, h(offers.listMyOffers));
router.get('/supplier/summary', ...supplier, h(offers.supplierSummary));
router.get('/supplier/warehouses/analysis', ...supplier, h(offers.warehousesAnalysis));
// Bill of quantities (contractors; admins can try it too)
router.post('/boq/match', requireAuth, requireApproved, requireRole('contractor', 'admin'), assistantLimiter, validate(boqMatchSchema), h(boq.match));
router.post('/boq/price', requireAuth, requireApproved, requireRole('contractor', 'admin'), assistantLimiter, validate(boqPriceSchema), h(boq.price));
router.get('/reports/contractor', ...contractor, validate(reportQuerySchema, 'query'), h(reports.contractor));
router.get('/reports/supplier', ...supplier, validate(reportQuerySchema, 'query'), h(reports.supplier));
router.get('/reports/admin', ...adminOnly, validate(reportQuerySchema, 'query'), h(reports.admin));
router.post('/offers', ...supplier, sensitiveLimiter, validate(offerCreateSchema), h(offers.createOffer));
router.patch('/offers/:id/active', ...supplier, validate(offerActiveSchema), h(offers.setOfferActive));
router.post('/offers/import', ...supplier, sensitiveLimiter, validate(offerImportSchema), h(offers.importOffers));
router.patch('/offers/prices', ...supplier, sensitiveLimiter, validate(bulkPriceSchema), h(offers.bulkPriceChange));
router.patch('/offers/:id/price', ...supplier, sensitiveLimiter, validate(offerPriceSchema), h(offers.requestPriceChange));
router.patch('/offers/:id/brand', ...supplier, validate(offerBrandSchema), h(offers.setOfferBrand));
router.patch('/offers/:id/stock', ...supplier, validate(offerStockSchema), h(offers.setOfferStock));
router.get('/supplier/stock-moves', ...supplier, h(offers.listStockMoves));
router.delete('/offers/:id/price', ...supplier, h(offers.cancelPriceChange));
router.delete('/offers/:id', ...supplier, h(offers.deleteOffer));

// ── Orders ─────────────────────────────────────────────
router.get('/contractor/summary', ...contractor, h(orders.contractorSummary));
router.get('/orders', ...approved, validate(ordersQuerySchema, 'query'), h(orders.listOrders));
router.post('/orders', ...contractor, sensitiveLimiter, validate(orderCreateSchema), h(orders.createOrder));
router.get('/orders/:id', ...approved, h(orders.getOrder));
router.post('/transport/quote', ...approved, requireRole('contractor', 'admin', 'staff'), validate(transportQuoteSchema), h(orders.quoteOrderTransport));
router.get('/admin/transport-rates', ...adminOnly, h(admin.getTransportRates));
router.put('/admin/transport-rates', ...adminOnly, sensitiveLimiter, validate(transportRatesSchema), h(admin.setTransportRates));
router.post('/orders/:id/confirm', ...supplier, sensitiveLimiter, validate(orderConfirmSchema), h(orders.confirmOrder));
router.post('/orders/:id/reject', ...supplier, sensitiveLimiter, validate(orderRejectSchema), h(orders.rejectOrder));
router.get('/orders/:id/messages', ...approved, h(messages.listMessages));
router.post('/orders/:id/messages', ...approved, sensitiveLimiter, parseMessageUpload, h(messages.postMessage));
router.post('/orders/:id/cancel', ...contractor, validate(cancelOrderSchema), h(orders.cancelOrder));
router.get('/orders/:id/reorder', ...contractor, h(orders.reorderOptions));
router.post('/orders/:id/deliver', ...contractor, uploadLimiter, parseDeliveryUpload, h(orders.confirmDelivery));
router.post('/orders/:id/pin', ...supplier, sensitiveLimiter, h(orders.regenerateDeliveryPin));
router.patch('/orders/:id/schedule', ...approved, requireRole('supplier', 'admin'), sensitiveLimiter, validate(orderRescheduleSchema), h(orders.rescheduleOrder));
router.post('/orders/:id/schedule-request', ...contractor, sensitiveLimiter, h(orders.requestReschedule));
// Drivers
router.get('/driver/orders', ...driverOnly, h(drivers.listDriverOrders));
router.get('/driver/orders/:id', ...driverOnly, h(drivers.getDriverOrder));
router.post('/driver/orders/:id/accept', ...driverOnly, sensitiveLimiter, h(drivers.acceptOrder));
router.post('/driver/orders/:id/decline', ...driverOnly, sensitiveLimiter, h(drivers.declineOrder));
router.post('/driver/orders/:id/pickup', ...driverOnly, sensitiveLimiter, h(drivers.pickupOrder));
router.post('/driver/orders/:id/location', ...driverOnly, h(drivers.shareLocation));
router.post('/driver/orders/:id/withdraw', ...driverOnly, sensitiveLimiter, h(drivers.withdrawOrder));
router.patch('/driver/availability', ...driverOnly, h(drivers.setAvailability));
// License: allowed while the account is still pending review.
router.post('/driver/license', requireAuth, requireRole('driver'), uploadLimiter, parseLicenseImages, h(drivers.uploadLicense));
router.get('/driver/license/:docId', requireAuth, h(drivers.getLicenseImage));
router.patch('/admin/drivers/:id/license', ...adminOnly, sensitiveLimiter, validate(licenseReviewSchema), h(drivers.reviewLicense));
router.get('/orders/:id/drivers', ...approved, requireRole('supplier', 'admin'), h(drivers.listDriversForOrder));
router.post('/orders/:id/dispatch', ...approved, requireRole('supplier', 'admin'), sensitiveLimiter, h(drivers.dispatchOrder));
router.post('/orders/:id/driver-rating', ...approved, requireRole('contractor', 'customer', 'supplier'), sensitiveLimiter, h(drivers.rateDriver));
router.post('/admin/drivers', ...adminOnly, sensitiveLimiter, validate(adminDriverSchema), h(drivers.adminCreateDriver));

// ── Notifications ──────────────────────────────────────
router.get('/notifications', ...approved, h(notifications.listNotifications));
router.get('/notifications/unread-count', ...approved, h(notifications.unreadCount));
router.post('/notifications/read-all', ...approved, h(notifications.markAllRead));
router.post('/notifications/:id/read', ...approved, h(notifications.markRead));

// ── Assistant (rule-based, free) ───────────────────────
router.get('/assistant/welcome', ...approved, requireRole('contractor', 'supplier'), h(assistant.welcome));
router.post('/assistant/message', ...approved, requireRole('contractor', 'supplier'), assistantLimiter, validate(assistantMessageSchema), h(assistant.message));

// ── Private uploads ────────────────────────────────────
router.get('/uploads/:id', ...approved, h(uploads.getUpload));

// ── Admin ──────────────────────────────────────────────
router.get('/admin/stats', ...adminOnly, h(admin.stats));
router.get('/admin/users', ...adminOnly, validate(adminListQuerySchema, 'query'), h(admin.listUsers));
router.get('/admin/users/categories', ...adminOnly, h(admin.userCategories));
router.get('/admin/users/:id', ...adminOnly, h(admin.userOverview));
router.patch('/admin/users/:id/founder', ...adminOnly, h(admin.setFounder));
router.post('/admin/users/:id/reset-link', ...adminOnly, sensitiveLimiter, h(passwords.adminResetLink));
router.patch('/admin/users/:id/status', ...adminOnly, sensitiveLimiter, validate(statusDecisionSchema), h(admin.setUserStatus));
router.get('/admin/offers', ...adminOnly, validate(adminListQuerySchema, 'query'), h(admin.listOffers));
router.get('/admin/offers/:id', ...adminOnly, h(admin.offerDetails));
router.get('/admin/demo', ...adminOnly, h(demo.status));
router.post('/admin/demo', ...adminOnly, sensitiveLimiter, h(demo.create));
router.delete('/admin/demo', ...adminOnly, sensitiveLimiter, h(demo.remove));
router.get('/admin/purge', ...adminOnly, h(purge.counts));
router.post('/admin/purge/offers', ...adminOnly, sensitiveLimiter, h(purge.purgeOffers));
router.post('/admin/purge/orders', ...adminOnly, sensitiveLimiter, h(purge.purgeOrders));
router.get('/admin/price-changes', ...adminOnly, h(admin.listPriceChanges));
router.patch('/admin/offers/:id/price-change', ...adminOnly, sensitiveLimiter, validate(priceDecisionSchema), h(admin.decidePriceChange));
router.patch('/admin/offers/:id/status', ...adminOnly, sensitiveLimiter, validate(statusDecisionSchema), h(admin.setOfferStatus));
router.delete('/admin/offers/:id', ...adminOnly, h(admin.adminDeleteOffer));
router.delete('/admin/users/:id', ...adminOnly, h(admin.adminDeleteUser));
router.post('/admin/suppliers/:id/offers', ...adminOnly, validate(adminSupplierOffersSchema), h(admin.adminAddSupplierOffers));
router.get('/admin/orders/:id/seal', ...adminOnly, h(orders.verifyDeliverySeal));
router.get('/admin/orders', ...adminOnly, validate(adminOrdersQuerySchema, 'query'), h(admin.listOrders));
router.get('/admin/categories', ...adminOnly, h(admin.listCategories));
router.post('/admin/categories', ...adminOnly, sensitiveLimiter, validate(categorySchema), h(admin.createCategory));
router.delete('/admin/categories/:id', ...adminOnly, sensitiveLimiter, h(admin.deleteCategory));
router.get('/admin/master-items', ...adminOnly, h(admin.listMasterItems));
router.post('/admin/master-items', ...adminOnly, sensitiveLimiter, validate(masterItemSchema), h(admin.createMasterItem));
router.patch('/admin/master-items/:id', ...adminOnly, sensitiveLimiter, validate(masterItemUpdateSchema), h(admin.updateMasterItem));
router.get('/admin/master-items/:id/impact', ...adminOnly, h(admin.masterItemImpact));
router.delete('/admin/master-items/:id', ...adminOnly, sensitiveLimiter, h(admin.deleteMasterItem));
router.post('/admin/master-items/:id/image', ...adminOnly, catalogImageLimiter, parseCatalogImage, h(admin.setMasterItemImage));
router.delete('/admin/master-items/:id/image', ...adminOnly, sensitiveLimiter, h(admin.removeMasterItemImage));
router.put('/admin/master-items/:id/image-url', ...adminOnly, catalogImageLimiter, validate(imageUrlSchema), h(admin.setMasterItemImageUrl));

export default router;
