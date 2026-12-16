import { NavLink, useLocation } from 'react-router-dom';
import { queryAwareClass } from './navActive.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useCart } from '../../context/CartContext.jsx';
import Icon from '../common/Icon.jsx';

/**
 * Phone navigation: the five main places as big icon + word buttons at the
 * bottom of the screen, within thumb reach. Hidden on wide screens.
 */
const ITEMS = {
  contractor: [
    { to: '/contractor', label: 'الرئيسية', icon: 'home', end: true },
    { to: '/contractor/browse', label: 'العروض', icon: 'search' },
    { to: '/contractor/cart', label: 'السلة', icon: 'cart', cart: true },
    { to: '/contractor/orders', label: 'طلباتي', icon: 'receipt' },
    { to: '/profile', label: 'حسابي', icon: 'user' }
  ],
  customer: [
    { to: '/customer', label: 'الباقات', icon: 'home', end: true },
    { to: '/products', label: 'المنتجات', icon: 'search' },
    { to: '/customer/orders', label: 'طلباتي', icon: 'receipt' },
    { to: '/profile', label: 'حسابي', icon: 'user' }
  ],
  supplier: [
    { to: '/supplier', label: 'الرئيسية', icon: 'home', end: true },
    { to: '/supplier/orders', label: 'الطلبات', icon: 'inbox' },
    { to: '/supplier/offers', label: 'عروضي', icon: 'tag' },
    { to: '/supplier/prices', label: 'الأسعار', icon: 'banknote' },
    { to: '/profile', label: 'حسابي', icon: 'user' }
  ],
  driver: [
    { to: '/driver', label: 'المتاحة', icon: 'truck', end: true },
    { to: '/driver?view=mine', label: 'توصيلاتي', icon: 'box' },
    { to: '/driver?view=done', label: 'سلّمتها', icon: 'checkCircle' },
    { to: '/profile', label: 'حسابي', icon: 'user' }
  ],
  staff: [
    { to: '/team', label: 'واتساب', icon: 'chat', end: true },
    { to: '/profile', label: 'حسابي', icon: 'user' }
  ],
  admin: [
    { to: '/admin', label: 'الرئيسية', icon: 'home', end: true },
    { to: '/admin/accounts', label: 'الحسابات', icon: 'users' },
    { to: '/admin/offers', label: 'العروض', icon: 'tag' },
    { to: '/admin/orders', label: 'الطلبات', icon: 'receipt' },
    { to: '/admin/reports', label: 'التقارير', icon: 'chart' }
  ]
};

export default function BottomNav() {
  const { user } = useAuth();
  const cart = useCart();
  const location = useLocation();
  if (!user || user.status !== 'approved') return null;
  const items = ITEMS[user.role];
  if (!items) return null;
  return (
    <nav className="bottom-nav" aria-label="التنقل السريع" data-testid="bottom-nav">
      {items.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.end}
          className={({ isActive }) => queryAwareClass(item, items, location, 'bottom-nav__item') ?? `bottom-nav__item${isActive ? ' active' : ''}`}
        >
          <span className="bottom-nav__icon">
            <Icon name={item.icon} size={22} />
            {item.cart && cart.count > 0 ? <span className="bottom-nav__badge" key={cart.count}>{cart.count}</span> : null}
          </span>
          <span className="bottom-nav__label">{item.label}</span>
        </NavLink>
      ))}
    </nav>
  );
}
