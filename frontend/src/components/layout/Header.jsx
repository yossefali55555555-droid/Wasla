import HeaderSearch from './HeaderSearch.jsx';
import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useTheme } from '../../context/ThemeContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import NotificationBell from '../notifications/NotificationBell.jsx';
import { useCart } from '../../context/CartContext.jsx';
import Icon from '../common/Icon.jsx';
import { InstallAppButton } from '../common/InstallApp.jsx';
import { ROLE_LABELS, homePathFor } from '../../utils/format.js';
import { queryAwareClass } from './navActive.js';

const BASE = import.meta.env.BASE_URL;

const NAV_BY_ROLE = {
  customer: [
    { to: '/customer', label: 'الباقات', icon: 'home', end: true },
    { to: '/products', label: 'المنتجات', icon: 'search' },
    { to: '/customer/orders', label: 'طلباتي', icon: 'receipt' },
    { to: '/profile', label: 'حسابي', icon: 'user' }
  ],
  contractor: [
    { to: '/contractor', label: 'الرئيسية', icon: 'home', end: true },
    { to: '/contractor/browse', label: 'تصفح العروض', icon: 'search' },
    { to: '/contractor/analysis', label: 'تحليل العروض', icon: 'scale' },
    { to: '/contractor/boq', label: 'المقايسة', icon: 'clipboard' },
    { to: '/contractor/orders', label: 'طلباتي', icon: 'receipt' },
    { to: '/contractor/reports', label: 'التقارير', icon: 'chart' },
    { to: '/profile', label: 'حسابي', icon: 'user' }
  ],
  supplier: [
    { to: '/supplier', label: 'الرئيسية', icon: 'home', end: true },
    { to: '/supplier/orders', label: 'الطلبات', icon: 'inbox' },
    { to: '/supplier/offers', label: 'عروضي', icon: 'tag' },
    { to: '/supplier/warehouses', label: 'مخازني', icon: 'store' },
    { to: '/supplier/prices', label: 'الأسعار', icon: 'banknote' },
    { to: '/supplier/reports', label: 'التقارير', icon: 'chart' },
    { to: '/profile', label: 'حسابي', icon: 'user' }
  ],
  driver: [
    { to: '/driver', label: 'الطلبات المتاحة', icon: 'truck', end: true },
    { to: '/driver?view=mine', label: 'توصيلاتي', icon: 'box' },
    { to: '/driver?view=done', label: 'اللي سلّمته', icon: 'checkCircle' },
    { to: '/profile', label: 'حسابي', icon: 'user' }
  ],
  staff: [
    { to: '/team', label: 'طلبات واتساب', icon: 'chat', end: true },
    { to: '/profile', label: 'حسابي', icon: 'user' }
  ],
  admin: [
    { to: '/admin', label: 'الرئيسية', icon: 'home', end: true },
    { to: '/admin/accounts', label: 'الحسابات', icon: 'users', countKey: ['pendingAccounts'] },
    { to: '/admin/offers', label: 'العروض', icon: 'tag', countKey: ['pendingOffers', 'pendingPriceChanges'] },
    { to: '/admin/orders', label: 'الطلبات', icon: 'receipt' },
    { to: '/admin/whatsapp', label: 'واتساب', icon: 'chat' },
    { to: '/admin/catalog', label: 'الكتالوج', icon: 'layers' },
    { to: '/admin/reports', label: 'التقارير', icon: 'chart' }
  ]
};

export default function Header() {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const cart = useCart();

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  const approved = user && user.status === 'approved';
  const links = approved ? NAV_BY_ROLE[user.role] || [] : [];
  const [adminCounts, setAdminCounts] = useState(null);
  useEffect(() => {
    const onStats = (e) => setAdminCounts(e.detail);
    window.addEventListener('wasla:admin-stats', onStats);
    return () => window.removeEventListener('wasla:admin-stats', onStats);
  }, []);

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
    toast.info('تم تسجيل الخروج.');
  };

  return (
    <header className="site-header">
      <div className="site-header__inner">
        <Link to={user ? homePathFor(user) : '/'} className="brand" aria-label="وصلة — الرئيسية">
          <img className="brand__mark" src={`${BASE}images/wasla-logo-icon.png`} alt="" width="48" height="34" />
          <span className="brand__name">
            وصلة<span>WASLA</span>
          </span>
        </Link>

        <nav className="main-nav" aria-label="القائمة الرئيسية">
          {links.map((link) => (
            <NavLink key={link.to} to={link.to} end={link.end} className={({ isActive }) => queryAwareClass(link, links, location) ?? (isActive ? 'active' : '')}>
              <Icon name={link.icon} size={17} /> {link.label}
              {link.countKey && adminCounts ? (() => {
                const count = link.countKey.reduce((sum, key) => sum + (adminCounts[key] || 0), 0);
                return count > 0 ? <span className="tab-count" aria-label={`${count} مستني`}>{count}</span> : null;
              })() : null}
            </NavLink>
          ))}
        </nav>

        <div className="header-spacer">{!user ? <HeaderSearch /> : null}</div>

        <div className="header-actions">
          {user ? (
            <span className="header-user desktop-only" title={user.email}>
              <strong>{user.name}</strong>
              <span>{ROLE_LABELS[user.role]}</span>
            </span>
          ) : null}

          <InstallAppButton />

          <button
            type="button"
            className="icon-btn"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'الوضع الفاتح' : 'الوضع الغامق'}
            title={theme === 'dark' ? 'الوضع الفاتح' : 'الوضع الغامق'}
            data-testid="theme-toggle"
          >
            <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
          </button>


          {cart.enabled ? (
            <Link to="/contractor/cart" className="icon-btn cart-btn" aria-label={`السلة (${cart.count})`} title="السلة" data-testid="cart-link">
              <Icon name="cart" />
              {cart.count > 0 ? <span className="cart-count" key={cart.count} data-testid="cart-count">{cart.count}</span> : null}
            </Link>
          ) : null}

          {approved ? <NotificationBell /> : null}

          {user ? (
            <button type="button" className="icon-btn desktop-only" onClick={handleLogout} title="تسجيل الخروج" aria-label="تسجيل الخروج">
              <Icon name="logout" />
            </button>
          ) : (
            <>
              <Link to="/products" className="icon-btn desktop-only">
                المنتجات
              </Link>
              <Link to="/prices" className="icon-btn desktop-only">
                أسعار اليوم
              </Link>
              <Link to="/login" className="icon-btn">
                دخول
              </Link>
              <Link to="/register" className="btn btn-cta btn-sm desktop-only">
                إنشاء حساب
              </Link>
            </>
          )}

          {user ? (
            <button
              type="button"
              className="icon-btn mobile-menu-btn"
              onClick={() => setMenuOpen((value) => !value)}
              aria-expanded={menuOpen}
              aria-controls="mobile-nav"
              aria-label="القائمة"
              data-testid="mobile-menu-button"
            >
              <Icon name={menuOpen ? 'x' : 'menu'} size={22} />
            </button>
          ) : null}
        </div>
      </div>

      {user && menuOpen ? (
        <nav className="mobile-nav" id="mobile-nav" aria-label="قائمة الموبايل">
          <span className="user-line">
            <strong>{user.name}</strong>
            {ROLE_LABELS[user.role]}
          </span>
          {links.map((link) => (
            <NavLink key={link.to} to={link.to} end={link.end}>
              <Icon name={link.icon} size={20} /> {link.label}
            </NavLink>
          ))}
          {approved ? (
            <NavLink to="/notifications">
              <Icon name="bell" size={20} /> الإشعارات
            </NavLink>
          ) : null}
          <button type="button" className="link-like" onClick={handleLogout}>
            <Icon name="logout" size={18} />
            تسجيل الخروج
          </button>
        </nav>
      ) : null}
    </header>
  );
}
