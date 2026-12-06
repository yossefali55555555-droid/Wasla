import { NavLink, Outlet } from 'react-router-dom';
import { useAsync } from '../../hooks/useAsync.js';
import { adminService } from '../../services/admin.js';

const TABS = [
  { to: '/admin', label: 'نظرة عامة', end: true },
  { to: '/admin/accounts', label: 'الحسابات', countKey: 'pendingAccounts' },
  { to: '/admin/offers', label: 'العروض', countKey: ['pendingOffers', 'pendingPriceChanges'] },
  { to: '/admin/orders', label: 'الطلبات' },
  { to: '/admin/shortages', label: 'العجز', countKey: 'shortageOrders' },
  { to: '/admin/reports', label: 'التقارير' },
  { to: '/admin/boq', label: 'جرّب المقايسة' },
  { to: '/admin/catalog', label: 'الكتالوج' }
];

export default function AdminLayout() {
  const stats = useAsync(() => adminService.stats(), []);

  return (
    <div className="container">
      <div className="page-header">
        <div>
          <h1>لوحة تحكم الإدارة</h1>
          <p>راجع الحسابات والعروض، تابع الطلبات، وادير الكتالوج.</p>
        </div>
      </div>
      <nav className="tabs" aria-label="أقسام لوحة الإدارة">
        {TABS.map((tab) => (
          <NavLink key={tab.to} to={tab.to} end={tab.end}>
            {tab.label}
            {(() => {
              if (!tab.countKey || !stats.data) return null;
              const count = [].concat(tab.countKey).reduce((sum, key) => sum + (stats.data[key] || 0), 0);
              return count > 0 ? <span className="tab-count">{count}</span> : null;
            })()}
          </NavLink>
        ))}
      </nav>
      <Outlet context={{ stats, refreshStats: stats.reload }} />
    </div>
  );
}
