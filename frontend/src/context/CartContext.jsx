import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useAuth } from './AuthContext.jsx';

/**
 * Contractor cart, kept in this browser (localStorage) per user. Lines keep a
 * display copy of the offer; the server re-reads every offer and snapshots the
 * real price when the order is sent.
 */
const CartContext = createContext(null);
const MAX_LINES_PER_SUPPLIER = 30;

const keyFor = (user) => (user ? `wasla-cart-${user.id}` : null);

function load(key) {
  if (!key) return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(parsed) ? parsed.filter((l) => l && l.offerId && l.supplier && l.quantity > 0) : [];
  } catch {
    return [];
  }
}

export function CartProvider({ children }) {
  const { user } = useAuth();
  const enabled = user?.role === 'contractor' && user?.status === 'approved';
  const key = enabled ? keyFor(user) : null;
  const [lines, setLines] = useState(() => load(key));

  useEffect(() => {
    setLines(load(key));
  }, [key]);

  useEffect(() => {
    if (!key) return;
    try {
      localStorage.setItem(key, JSON.stringify(lines));
    } catch {
      /* storage full or blocked: the cart still works for this visit */
    }
  }, [key, lines]);

  // Keep tabs in sync.
  useEffect(() => {
    if (!key) return undefined;
    const onStorage = (event) => {
      if (event.key === key) setLines(load(key));
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [key]);

  const add = useCallback((offer, quantity = 1) => {
    let result = 'added';
    setLines((prev) => {
      const existing = prev.find((l) => l.offerId === offer.id);
      const cap = typeof offer.available === 'number' ? offer.available : Infinity;
      if (cap <= 0) {
        result = 'out';
        return prev;
      }
      if (existing) {
        const next = Math.round((existing.quantity + quantity) * 1000) / 1000;
        if (next > cap) {
          result = 'limit';
          return prev.map((l) => (l.offerId === offer.id ? { ...l, quantity: cap, available: cap } : l));
        }
        result = 'updated';
        return prev.map((l) => (l.offerId === offer.id ? { ...l, quantity: next, available: offer.available ?? null } : l));
      }
      const supplierId = offer.supplier.id;
      if (prev.filter((l) => l.supplier.id === supplierId).length >= MAX_LINES_PER_SUPPLIER) {
        result = 'full';
        return prev;
      }
      return [
        ...prev,
        {
          offerId: offer.id,
          quantity: Math.min(quantity, cap),
          available: offer.available ?? null,
          itemName: offer.itemName,
          unit: offer.unit,
          price: offer.price,
          classType: offer.classType,
          material: offer.material || '',
          categoryName: offer.categoryName || '',
          brand: offer.brand || '',
          imageId: offer.imageId || null,
          supplier: { id: supplierId, name: offer.supplier.name, company: offer.supplier.company || '', delivery: offer.supplier.delivery || null },
          warehouse: offer.warehouse || null,
          addedAt: Date.now()
        }
      ];
    });
    return result;
  }, []);

  const setQuantity = useCallback((offerId, quantity) => {
    setLines((prev) => prev.map((l) => (l.offerId === offerId ? { ...l, quantity } : l)));
  }, []);

  const remove = useCallback((offerId) => {
    setLines((prev) => prev.filter((l) => l.offerId !== offerId));
  }, []);

  const removeMany = useCallback((offerIds) => {
    const set = new Set(offerIds);
    setLines((prev) => prev.filter((l) => !set.has(l.offerId)));
  }, []);

  const value = useMemo(() => {
    const groups = [];
    lines.forEach((line) => {
      // One order per supplier warehouse.
      const key = `${line.supplier.id}:${line.warehouse?.id || 'main'}`;
      let group = groups.find((g) => g.key === key);
      if (!group) {
        group = { key, supplier: line.supplier, warehouse: line.warehouse || null, lines: [] };
        groups.push(group);
      }
      group.lines.push(line);
    });
    return {
      enabled,
      lines,
      groups,
      count: lines.length,
      has: (offerId) => lines.some((l) => l.offerId === offerId),
      add,
      setQuantity,
      remove,
      removeMany
    };
  }, [enabled, lines, add, setQuantity, remove, removeMany]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  return useContext(CartContext) || { enabled: false, lines: [], groups: [], count: 0, has: () => false, add: () => 'disabled', setQuantity() {}, remove() {}, removeMany() {} };
}
