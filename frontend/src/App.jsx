import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from './context/ThemeContext.jsx';
import { ToastProvider } from './context/ToastContext.jsx';
import { AuthProvider } from './context/AuthContext.jsx';
import { NotificationsProvider } from './context/NotificationsContext.jsx';
import { CartProvider } from './context/CartContext.jsx';
import ErrorBoundary from './pages/errors/ErrorBoundary.jsx';
import AppLayout from './layouts/AppLayout.jsx';
import ProtectedRoute, { GuestRoute } from './components/common/ProtectedRoute.jsx';

import Home from './pages/Home.jsx';
import Login from './pages/auth/Login.jsx';
import Register from './pages/auth/Register.jsx';
import { PendingPage, RejectedPage } from './pages/auth/AccountStatusPages.jsx';
import { ForgotPasswordPage, ResetPasswordPage } from './pages/auth/PasswordReset.jsx';

import ContractorDashboard from './pages/contractor/ContractorDashboard.jsx';
import BrowseOffers from './pages/contractor/BrowseOffers.jsx';
import ContractorOrders from './pages/contractor/ContractorOrders.jsx';
import CartPage from './pages/contractor/CartPage.jsx';
import BoqPage from './pages/contractor/BoqPage.jsx';
import InvoicePage from './pages/shared/InvoicePage.jsx';

import SupplierDashboard from './pages/supplier/SupplierDashboard.jsx';
import SupplierOffers from './pages/supplier/SupplierOffers.jsx';
import SupplierPrices from './pages/supplier/SupplierPrices.jsx';
import SupplierOrders from './pages/supplier/SupplierOrders.jsx';
import SupplierWarehouses from './pages/supplier/SupplierWarehouses.jsx';
import CustomerHome from './pages/customer/CustomerHome.jsx';
import PackagePage from './pages/customer/PackagePage.jsx';
import CustomerOrders from './pages/customer/CustomerOrders.jsx';
import AdminPackages from './pages/admin/AdminPackages.jsx';

import AdminLayout from './pages/admin/AdminLayout.jsx';
import AdminOverview from './pages/admin/AdminOverview.jsx';
import AdminAccounts from './pages/admin/AdminAccounts.jsx';
import AdminAccountDetails from './pages/admin/AdminAccountDetails.jsx';
import DriverHome from './pages/driver/DriverHome.jsx';
import WhatsappOrdersPage from './pages/team/WhatsappOrdersPage.jsx';
import PublicPrices from './pages/PublicPrices.jsx';
import PublicCatalog from './pages/PublicCatalog.jsx';
import OfferAnalysis from './pages/contractor/OfferAnalysis.jsx';
import GuaranteePage from './pages/GuaranteePage.jsx';
import ImageCredits from './pages/ImageCredits.jsx';
import DriverOrderPage from './pages/driver/DriverOrderPage.jsx';
import AdminOfferDetails from './pages/admin/AdminOfferDetails.jsx';
import AdminOffers from './pages/admin/AdminOffers.jsx';
import AdminOrders from './pages/admin/AdminOrders.jsx';
import AdminShortages from './pages/admin/AdminShortages.jsx';
import AdminReports from './pages/reports/AdminReports.jsx';
import ContractorReports from './pages/reports/ContractorReports.jsx';
import SupplierReports from './pages/reports/SupplierReports.jsx';
import AdminCatalog from './pages/admin/AdminCatalog.jsx';

import OrderDetailsPage from './pages/shared/OrderDetailsPage.jsx';
import NotificationsPage from './pages/shared/NotificationsPage.jsx';
import ProfilePage from './pages/shared/ProfilePage.jsx';
import NotFound from './pages/errors/NotFound.jsx';

// Router basename follows Vite's base so the app also works under a sub-path.
const basename = import.meta.env.BASE_URL.replace(/\/+$/, '') || '/';

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <BrowserRouter basename={basename}>
          <AuthProvider>
            <NotificationsProvider>
              <CartProvider>
              <ErrorBoundary>
                <Routes>
                  <Route element={<AppLayout />}>
                    <Route index element={<Home />} />
                    <Route path="prices" element={<PublicPrices />} />
                    <Route path="products" element={<PublicCatalog />} />
                    <Route path="guarantee" element={<GuaranteePage />} />
                    <Route path="image-credits" element={<ImageCredits />} />
                    <Route path="calculator" element={<Navigate to="/products" replace />} />

                    <Route element={<GuestRoute />}>
                      <Route path="login" element={<Login />} />
                      <Route path="register" element={<Register />} />
                      <Route path="forgot-password" element={<ForgotPasswordPage />} />
                    </Route>
                    <Route path="reset-password" element={<ResetPasswordPage />} />

                    <Route path="pending" element={<PendingPage />} />
                    <Route path="rejected" element={<RejectedPage />} />

                    <Route element={<ProtectedRoute roles={['contractor']} />}>
                      <Route path="contractor" element={<ContractorDashboard />} />
                      <Route path="contractor/browse" element={<BrowseOffers />} />
                      <Route path="contractor/analysis" element={<OfferAnalysis />} />
                      <Route path="contractor/orders" element={<ContractorOrders />} />
                      <Route path="contractor/cart" element={<CartPage />} />
                      <Route path="contractor/boq" element={<BoqPage />} />
                      <Route path="contractor/reports" element={<ContractorReports />} />
                    </Route>

                    <Route element={<ProtectedRoute roles={['customer']} />}>
                      <Route path="customer" element={<CustomerHome />} />
                      <Route path="customer/packages/:slug" element={<PackagePage />} />
                      <Route path="customer/orders" element={<CustomerOrders />} />
                    </Route>

                    <Route element={<ProtectedRoute roles={['supplier']} />}>
                      <Route path="supplier" element={<SupplierDashboard />} />
                      <Route path="supplier/offers" element={<SupplierOffers />} />
                      <Route path="supplier/prices" element={<SupplierPrices />} />
                      <Route path="supplier/reports" element={<SupplierReports />} />
                      <Route path="supplier/orders" element={<SupplierOrders />} />
                      <Route path="supplier/warehouses" element={<SupplierWarehouses />} />
                    </Route>

                    <Route element={<ProtectedRoute roles={['driver']} />}>
                      <Route path="driver" element={<DriverHome />} />
                      <Route path="driver/orders/:id" element={<DriverOrderPage />} />
                    </Route>

                    <Route element={<ProtectedRoute roles={['staff']} />}>
                      <Route path="team" element={<WhatsappOrdersPage />} />
                    </Route>

                    <Route element={<ProtectedRoute roles={['contractor', 'supplier', 'driver', 'staff', 'customer']} />}>
                      <Route path="profile" element={<ProfilePage />} />
                    </Route>

                    <Route element={<ProtectedRoute roles={['admin']} />}>
                      <Route path="admin" element={<AdminLayout />}>
                        <Route index element={<AdminOverview />} />
                        <Route path="accounts" element={<AdminAccounts />} />
                        <Route path="accounts/:id" element={<AdminAccountDetails />} />
                        <Route path="offers" element={<AdminOffers />} />
                        <Route path="offers/:id" element={<AdminOfferDetails />} />
                        <Route path="orders" element={<AdminOrders />} />
                        <Route path="shortages" element={<AdminShortages />} />
                        <Route path="reports" element={<AdminReports />} />
                        <Route path="boq" element={<BoqPage />} />
                        <Route path="catalog" element={<AdminCatalog />} />
                        <Route path="packages" element={<AdminPackages />} />
                        <Route path="whatsapp" element={<WhatsappOrdersPage />} />
                      </Route>
                    </Route>

                    <Route element={<ProtectedRoute />}>
                      <Route path="orders/:id" element={<OrderDetailsPage />} />
                      <Route path="orders/:id/invoice" element={<InvoicePage />} />
                      <Route path="notifications" element={<NotificationsPage />} />
                    </Route>

                    <Route path="*" element={<NotFound />} />
                  </Route>
                </Routes>
              </ErrorBoundary>
              </CartProvider>
            </NotificationsProvider>
          </AuthProvider>
        </BrowserRouter>
      </ToastProvider>
    </ThemeProvider>
  );
}
