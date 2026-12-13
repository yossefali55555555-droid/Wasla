import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { assistantService } from '../../services/assistant.js';
import Icon from '../common/Icon.jsx';
import PlaceOrderModal from '../offers/PlaceOrderModal.jsx';
import { formatMoney, formatQty, formatKm, formatDateTime } from '../../utils/format.js';
import Money from '../common/Money.jsx';

const MAX_MESSAGES = 40;
let idCounter = 0;
const nextId = () => `m${Date.now().toString(36)}${(idCounter += 1)}`;

function storageKey(user) {
  return `wasla-assistant-${user.id}`;
}

function loadHistory(user) {
  try {
    const raw = sessionStorage.getItem(storageKey(user));
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveHistory(user, messages) {
  try {
    sessionStorage.setItem(storageKey(user), JSON.stringify(messages.slice(-MAX_MESSAGES)));
  } catch {
    /* storage full or blocked: history just won't persist */
  }
}

// ── Answer blocks ─────────────────────────────────────────────

function OffersBlock({ block, role, onOrder, go }) {
  const qty = block.qty || null;
  return (
    <div className="as-block">
      {block.groups.map(({ item, offers, total }) => (
        <div className="as-group" key={item.id}>
          <div className="as-group__head">
            <strong>{item.name}</strong>
            <span className="muted xsmall">{item.categoryName}، بال{item.unit}</span>
          </div>
          {offers.length === 0 ? (
            <p className="as-empty">مفيش عروض عليه دلوقتي.</p>
          ) : (
            <ul className="as-offers">
              {offers.map((offer, index) => (
                <li key={offer.id}>
                  <div className="as-offer__info">
                    <span className="as-offer__supplier">
                      {offer.supplier.company || offer.supplier.name}
                      {index === 0 && total > 1 ? <span className="badge badge-cheapest">الأرخص</span> : null}
                    </span>
                    <span className="xsmall muted">
                      فئة {offer.classType}
                      {typeof offer.distanceKm === 'number' ? `، ${formatKm(offer.distanceKm)}` : ''}
                    </span>
                    {typeof offer.available === 'number' ? (
                      <span className={`as-stock${offer.available <= 0 ? ' is-out' : ''}`}>
                        {offer.available <= 0 ? 'نفد' : `متاح ${formatQty(offer.available)} ${offer.unit}`}
                      </span>
                    ) : null}
                  </div>
                  <span className="as-offer__price">
                    <Money value={offer.price} />
                    {qty ? (
                      <span className="as-offer__total">
                        إجمالي {formatQty(qty)} {offer.unit}: <Money value={offer.price * qty} />
                      </span>
                    ) : null}
                  </span>
                  {role === 'contractor' ? (
                    <button
                      type="button"
                      className="btn btn-cta btn-sm"
                      onClick={() => onOrder({ offer, qty })}
                      disabled={offer.available === 0}
                    >
                      {offer.available === 0 ? 'نفد' : 'اطلب'}
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
          {total > offers.length || total > 1 ? (
            <button
              type="button"
              className="as-link"
              onClick={() => go(`/contractor/browse?category=${item.categoryId}&masterItem=${item.id}`)}
            >
              قارن كل العروض ({total.toLocaleString('ar-EG')})
            </button>
          ) : null}
        </div>
      ))}
    </div>
  );
}

function MarketBlock({ block, go }) {
  return (
    <div className="as-block">
      {block.rows.map(({ item, offerCount, minPrice, avgPrice }) => (
        <div className="as-group" key={item.id}>
          <div className="as-group__head">
            <strong>{item.name}</strong>
            <span className="muted xsmall">{item.categoryName}، بال{item.unit}</span>
          </div>
          <p className="as-meta">
            {offerCount
              ? `${offerCount.toLocaleString('ar-EG')} عرض في السوق، أقل سعر ${formatMoney(minPrice)} والمتوسط ${formatMoney(avgPrice)}.`
              : 'مفيش موردين عارضينه لسه، فرصة تبقى أول واحد.'}
          </p>
          <button type="button" className="as-link" onClick={() => go(`/supplier/offers?category=${item.categoryId}&item=${item.id}`)}>
            ضيف عرض على المنتج ده
          </button>
        </div>
      ))}
    </div>
  );
}

function PricePositionBlock({ block }) {
  return (
    <ul className="as-block as-rows">
      {block.rows.map((row) => (
        <li key={`${row.itemName}-${row.classType}-${row.myPrice}`}>
          <div className="as-group__head">
            <strong>{row.itemName}</strong>
            <span className="muted xsmall">فئة {row.classType}</span>
          </div>
          <div className="as-kv">
            <span>سعرك</span>
            <strong><Money value={row.myPrice} /></strong>
          </div>
          <div className="as-kv">
            <span>أقل سعر</span>
            <span><Money value={row.minPrice} /></span>
          </div>
          <div className="as-kv">
            <span>المتوسط</span>
            <span><Money value={row.avgPrice} /></span>
          </div>
          <span className={`badge ${row.rank === 1 ? 'badge-cheapest' : 'badge-class'}`}>
            {row.total <= 1 ? 'إنت الوحيد اللي عارضه' : row.rank === 1 ? 'إنت الأرخص' : `ترتيبك ${row.rank.toLocaleString('ar-EG')} من ${row.total.toLocaleString('ar-EG')}`}
          </span>
        </li>
      ))}
    </ul>
  );
}

function OrdersBlock({ block, go }) {
  return (
    <ul className="as-block as-rows">
      {block.orders.map((order) => (
        <li key={order.id}>
          <button type="button" className="as-order" onClick={() => go(order.link)}>
            <span className="as-group__head">
              <strong>{order.itemName}</strong>
              <span className={`status status-${order.status}`}>{order.statusLabel}</span>
            </span>
            <span className="xsmall muted">
              {order.qtyText}، <Money value={order.total} />
              {order.counterpart ? `، ${order.counterpart}` : ''}
            </span>
            {order.expectedDelivery ? <span className="xsmall">التسليم المتوقع: {formatDateTime(order.expectedDelivery)}</span> : null}
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Grouped ready-made questions: tap one instead of typing. */
function QuestionMenu({ menu, onAsk, disabled }) {
  return (
    <div className="as-menu">
      {menu.map((group) => (
        <div className="as-menu__group" key={group.title}>
          <span className="as-menu__title">
            <Icon name={group.icon || 'info'} size={15} /> {group.title}
          </span>
          <div className="as-menu__items">
            {group.items.map((q) => (
              <button key={q} type="button" className="as-q" onClick={() => onAsk(q)} disabled={disabled}>
                {q}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function Blocks({ blocks, role, onOrder, go }) {
  return blocks.map((block, index) => {
    const key = `${block.type}-${index}`;
    if (block.type === 'offers') return <OffersBlock key={key} block={block} role={role} onOrder={onOrder} go={go} />;
    if (block.type === 'market') return <MarketBlock key={key} block={block} go={go} />;
    if (block.type === 'pricePosition') return <PricePositionBlock key={key} block={block} />;
    if (block.type === 'orders') return <OrdersBlock key={key} block={block} go={go} />;
    if (block.type === 'steps') {
      return (
        <ol key={key} className="as-steps">
          {block.steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      );
    }
    if (block.type === 'links') {
      return (
        <div key={key} className="as-links">
          {block.links.map((link) => (
            <button key={link.to} type="button" className="btn btn-outline btn-sm" onClick={() => go(link.to)}>
              {link.label}
            </button>
          ))}
        </div>
      );
    }
    return null;
  });
}

// ── Widget ────────────────────────────────────────────────────

export default function AssistantWidget() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState(() => loadHistory(user));
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [orderOffer, setOrderOffer] = useState(null);
  const listRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => saveHistory(user, messages), [user, messages]);

  useEffect(() => {
    if (!open) return undefined;
    if (messages.length === 0) {
      setBusy(true);
      assistantService
        .welcome()
        .then((reply) => setMessages([{ id: nextId(), from: 'bot', ...reply }]))
        .catch((error) => setMessages([{ id: nextId(), from: 'bot', text: error.message, blocks: [], chips: [] }]))
        .finally(() => setBusy(false));
    }
    const t = setTimeout(() => inputRef.current?.focus(), 50);
    const onKey = (event) => {
      if (event.key === 'Escape' && !orderOffer) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(t);
      document.removeEventListener('keydown', onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messages, busy, open]);

  // Close the panel when the page changes on small screens (it covers the page there).
  useEffect(() => {
    if (window.matchMedia && window.matchMedia('(max-width: 639px)').matches) setOpen(false);
  }, [location.pathname]);

  const send = async (text) => {
    const message = text.trim();
    if (!message || busy) return;
    setInput('');
    setMessages((list) => [...list, { id: nextId(), from: 'user', text: message }]);
    setBusy(true);
    try {
      const reply = await assistantService.send(message);
      setMessages((list) => [...list, { id: nextId(), from: 'bot', ...reply }].slice(-MAX_MESSAGES));
    } catch (error) {
      setMessages((list) => [...list, { id: nextId(), from: 'bot', text: error.message, blocks: [], chips: [], error: true }]);
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  };

  const go = (to) => {
    navigate(to);
    if (window.matchMedia && window.matchMedia('(max-width: 639px)').matches) setOpen(false);
  };

  // The question menu again, without a trip to the server.
  const showMenu = () => {
    const withMenu = [...messages].reverse().find((m) => m.menu && m.menu.length);
    if (withMenu) {
      setMessages((list) => [...list, { id: nextId(), from: 'bot', text: 'اختار سؤال:', blocks: [], chips: [], menu: withMenu.menu }].slice(-MAX_MESSAGES));
    } else {
      send('ساعدني');
    }
  };

  const reset = () => {
    setMessages([]);
    setOpen(false);
    setTimeout(() => setOpen(true), 0);
  };

  const lastBot = [...messages].reverse().find((m) => m.from === 'bot');

  return (
    <>
      {!open ? (
        <button type="button" className="assistant-fab" onClick={() => setOpen(true)} aria-label="افتح مساعد وصلة" data-testid="assistant-open">
          <Icon name="chat" size={24} />
          <span className="assistant-fab__label">مساعد وصلة</span>
        </button>
      ) : null}

      {open ? (
        <section className="assistant" role="dialog" aria-label="مساعد وصلة" data-testid="assistant-panel">
          <header className="assistant__head">
            <span className="assistant__avatar" aria-hidden="true">
              <Icon name="chat" size={20} />
            </span>
            <div className="assistant__title">
              <strong>مساعد وصلة</strong>
              <span>بيدوّر في الكتالوج والعروض وطلباتك</span>
            </div>
            <button type="button" className="assistant__icon" onClick={reset} title="محادثة جديدة" aria-label="محادثة جديدة">
              <Icon name="refresh" size={18} />
            </button>
            <button type="button" className="assistant__icon" onClick={() => setOpen(false)} aria-label="إغلاق المساعد">
              <Icon name="x" size={20} />
            </button>
          </header>

          <div className="assistant__list" ref={listRef} aria-live="polite">
            {messages.map((m) => (
              <div key={m.id} className={`as-msg as-msg--${m.from} ${m.error ? 'as-msg--error' : ''}`}>
                {m.text ? <p className="as-msg__text">{m.text}</p> : null}
                {m.blocks && m.blocks.length ? <Blocks blocks={m.blocks} role={user.role} onOrder={setOrderOffer} go={go} /> : null}
                {m.menu && m.menu.length ? <QuestionMenu menu={m.menu} onAsk={send} disabled={busy} /> : null}
              </div>
            ))}
            {busy ? (
              <div className="as-msg as-msg--bot as-typing" aria-label="المساعد بيكتب">
                <span />
                <span />
                <span />
              </div>
            ) : null}
          </div>

          {lastBot && !busy && !(lastBot.menu && lastBot.menu.length) ? (
            <div className="assistant__chips">
              {(lastBot.chips || []).slice(0, 3).map((chip) => (
                <button key={chip} type="button" className="as-chip" onClick={() => send(chip)}>
                  {chip}
                </button>
              ))}
              <button type="button" className="as-chip as-chip--menu" onClick={showMenu} data-testid="assistant-menu">
                <Icon name="grid" size={15} /> كل الأسئلة
              </button>
            </div>
          ) : null}

          <form
            className="assistant__form"
            onSubmit={(event) => {
              event.preventDefault();
              send(input);
            }}
          >
            <label htmlFor="assistant-input" className="sr-only">
              اكتب سؤالك
            </label>
            <input
              id="assistant-input"
              ref={inputRef}
              className="input"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder={user.role === 'supplier' ? 'اكتب سؤالك، مثلًا: إيه اللي قرب يخلص؟' : 'اكتب منتج وكمية، مثلًا: 10 طن حديد 16'}
              maxLength={300}
              autoComplete="off"
              data-testid="assistant-input"
            />
            <button type="submit" className="btn btn-primary" disabled={busy || !input.trim()} aria-label="ابعت">
              <Icon name="send" size={18} />
            </button>
          </form>
        </section>
      ) : null}

      <PlaceOrderModal
        offer={orderOffer?.offer || null}
        open={Boolean(orderOffer)}
        onClose={() => setOrderOffer(null)}
        initialLocation={null}
        initialQuantity={orderOffer?.qty || undefined}
      />
    </>
  );
}
