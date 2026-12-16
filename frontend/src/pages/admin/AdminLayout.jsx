import { useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { useAsync } from '../../hooks/useAsync.js';
import { adminService } from '../../services/admin.js';

// The page title comes from where you are; the top menu is the only menu.
const TITLES = [
  ['/admin/accounts', 'الحسابات'],
  ['/admin/offers', 'العروض'],
  ['/admin/orders', 'الطلبات'],
  ['/admin/shortages', 'الطلبات اللي اتسلمت بعجز'],
  ['/admin/reports', 'التقارير'],
  ['/admin/boq', 'جرّب المقايسة'],
  ['/admin/catalog', 'الكتالوج'],
  ['/admin/packages', 'باقات العملاء'],
  ['/admin/whatsapp', 'طلبات واتساب']
];

export default function AdminLayout() {
  const stats = useAsync(() => adminService.stats(), []);
  const { pathname } = useLocation();
  const title = TITLES.find(([path]) => pathname.startsWith(path))?.[1] || 'الرئيسية';
  // Detail pages (one account, one offer) carry their own heading.
  const detail = /^\/admin\/(accounts|offers)\/[^/]+/.test(pathname);

  // The header shows the counts (pending accounts, offers) next to its links.
  useEffect(() => {
    if (stats.data) window.dispatchEvent(new CustomEvent('wasla:admin-stats', { detail: stats.data }));
  }, [stats.data]);

  return (
    <div className="container">
      {detail ? null : <h1 className="admin-title">{title}</h1>}
      <Outlet context={{ stats, refreshStats: stats.reload }} />
    </div>
  );
}
