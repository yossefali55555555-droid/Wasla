import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { useTheme } from '../../context/ThemeContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import NotificationBell from '../notifications/NotificationBell.jsx';
import { ROLE_LABELS, homePathFor } from '../../utils/format.js';

const BASE = import.meta.env.BASE_URL;

const NAV_BY_ROLE = {
  contractor: [
    { to: '/contractor', label: 'الرئيسية', end: true },
    { to: '/contractor/browse', label: 'تصفح العروض' },
    { to: '/contractor/orders', label: 'طلباتي' },
    { to: '/profile', label: 'حسابي' }
  ],
  supplier: [
    { to: '/supplier', label: 'الرئيسية', end: true },
    { to: '/supplier/offers', label: 'عروضي' },
    { to: '/supplier/orders', label: 'الطلبات' },
    { to: '/profile', label: 'حسابي' }
  ],
  admin: [
    { to: '/admin', label: 'لوحة التحكم', end: true },
    { to: '/admin/accounts', label: 'الحسابات' },
    { to: '/admin/offers', label: 'العروض' },
    { to: '/admin/orders', label: 'الطلبات' },
    { to: '/admin/catalog', label: 'الكتالوج' }
  ]
};

export default function Header() {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  const approved = user && user.status === 'approved';
  const links = approved ? NAV_BY_ROLE[user.role] || [] : [];

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
    toast.info('سجلت خروج. نشوفك قريب 👋');
  };

  return (
    <header className="site-header">
      <div className="site-header__inner">
        <Link to={user ? homePathFor(user) : '/'} className="brand" aria-label="وصلة — الرئيسية">
          {/* Icon only on the navy header (never the dark-blue wordmark). */}
          <span className="brand__chip">
            <img src={`${BASE}images/wasla-logo-icon.png`} alt="" width="60" height="34" />
          </span>
          <span className="brand__name">
            وصلة<span>WASLA</span>
          </span>
        </Link>

        <nav className="main-nav" aria-label="القائمة الرئيسية">
          {links.map((link) => (
            <NavLink key={link.to} to={link.to} end={link.end}>
              {link.label}
            </NavLink>
          ))}
        </nav>

        <div className="header-spacer" />

        <div className="header-actions">
          {user ? (
            <span className="header-user desktop-only" title={user.email}>
              {user.name} · {ROLE_LABELS[user.role]}
            </span>
          ) : null}

          <button
            type="button"
            className="icon-btn"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'الوضع الفاتح' : 'الوضع الغامق'}
            title={theme === 'dark' ? 'الوضع الفاتح' : 'الوضع الغامق'}
            data-testid="theme-toggle"
          >
            <span aria-hidden="true">{theme === 'dark' ? '☀️' : '🌙'}</span>
          </button>

          {approved ? <NotificationBell /> : null}

          {user ? (
            <button type="button" className="icon-btn desktop-only" onClick={handleLogout} title="خروج">
              خروج
            </button>
          ) : (
            <>
              <Link to="/login" className="icon-btn" style={{ textDecoration: 'none' }}>
                دخول
              </Link>
              <Link to="/register" className="btn btn-cta btn-sm desktop-only">
                سجّل مجانًا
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
              <span aria-hidden="true">{menuOpen ? '✕' : '☰'}</span>
            </button>
          ) : null}
        </div>
      </div>

      {user && menuOpen ? (
        <nav className="mobile-nav" id="mobile-nav" aria-label="قائمة الموبايل">
          <span className="user-line">
            {user.name} · {ROLE_LABELS[user.role]}
          </span>
          {links.map((link) => (
            <NavLink key={link.to} to={link.to} end={link.end}>
              {link.label}
            </NavLink>
          ))}
          {approved ? <NavLink to="/notifications">الإشعارات</NavLink> : null}
          <button type="button" className="link-like" onClick={handleLogout}>
            تسجيل خروج
          </button>
        </nav>
      ) : null}
    </header>
  );
}
