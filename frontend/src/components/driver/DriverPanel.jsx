import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useToast } from '../../context/ToastContext.jsx';
import Modal from '../common/Modal.jsx';
import { Spinner, EmptyState } from '../common/Feedback.jsx';
import Icon from '../common/Icon.jsx';
import { formatDateTime } from '../../utils/format.js';
import { driverService } from '../../services/driver.js';

const n = (v) => Number(v || 0).toLocaleString('ar-EG');

function DriverLine({ driver, showPhone, linkToAccount }) {
  if (!driver) return null;
  return (
    <div className="driver-line">
      <span className="driver-line__avatar" aria-hidden="true">
        <Icon name="truck" size={22} />
      </span>
      <div>
        <strong>{linkToAccount ? <Link to={`/admin/accounts/${driver.id}`}>{driver.name}</Link> : driver.name}</strong>
        <div className="small muted">
          {[driver.vehicleType, driver.plate, driver.capacityTons ? `${n(driver.capacityTons)} طن` : ''].filter(Boolean).join(' · ')}
        </div>
        <div className="small">
          {driver.rating ? `⭐ ${driver.rating.toLocaleString('ar-EG')} (${n(driver.ratingCount)})` : 'لسه ملوش تقييم'}
          {driver.deliveries ? ` · ${n(driver.deliveries)} توصيلة` : ''}
        </div>
      </div>
      {showPhone && driver.phone ? (
        <a className="btn btn-outline btn-sm" href={`tel:${driver.phone}`}>
          <Icon name="phone" size={16} /> <span className="ltr">{driver.phone}</span>
        </a>
      ) : null}
    </div>
  );
}

function RateDriver({ orderId, onDone }) {
  const toast = useToast();
  const [score, setScore] = useState(0);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    try {
      await driverService.rate(orderId, score, comment.trim());
      toast.success('شكرًا على التقييم.');
      onDone();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="rate-driver" data-testid="rate-driver">
      <p className="mb-1">قيّم السواق:</p>
      <div className="stars" role="radiogroup" aria-label="التقييم">
        {[1, 2, 3, 4, 5].map((s) => (
          <button key={s} type="button" role="radio" aria-checked={score === s} aria-label={`${s} من ٥`} className={`star ${s <= score ? 'is-on' : ''}`} onClick={() => setScore(s)}>
            ★
          </button>
        ))}
      </div>
      {score ? (
        <>
          <input className="input mt-2" value={comment} onChange={(e) => setComment(e.target.value)} placeholder="كلمة عن التوصيل (اختياري)" maxLength={300} />
          <button type="button" className="btn btn-primary btn-sm mt-2" onClick={send} disabled={busy}>
            {busy ? <Spinner small /> : null} ابعت التقييم
          </button>
        </>
      ) : null}
    </div>
  );
}

/**
 * Who drives the order. Supplier and admin choose a driver or send it to all
 * drivers; the contractor sees the driver once one accepts and rates them after.
 */
export default function DriverPanel({ order, role, onChanged }) {
  const toast = useToast();
  const [picking, setPicking] = useState(false);
  const [drivers, setDrivers] = useState(null);
  const [chosen, setChosen] = useState('');
  const [busy, setBusy] = useState('');
  const d = order.dispatch;
  // After a driver accepts, only the admin can change him.
  const canDispatch =
    (role === 'supplier' || role === 'admin') && order.status === 'confirmed' && (!['accepted', 'picked_up'].includes(d?.state) || role === 'admin');
  const isAdmin = role === 'admin';

  if (order.status === 'pending' || (order.status === 'rejected' && !d?.driver)) return null;
  if (order.status === 'completed' && !d?.driver) return null;

  const openPicker = async () => {
    setPicking(true);
    setChosen('');
    try {
      setDrivers(await driverService.driversFor(order.id));
    } catch (err) {
      toast.error(err.message);
      setPicking(false);
    }
  };

  const send = async (driverId) => {
    setBusy(driverId ? 'one' : 'all');
    try {
      await driverService.dispatch(order.id, driverId);
      toast.success(driverId ? 'الطلب اتبعت للسواق. هيوصلك إشعار لما يرد.' : 'الطلب اتبعت لكل السواقين، وأول واحد يقبل هياخده.');
      setPicking(false);
      onChanged();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy('');
    }
  };

  const stateText = {
    open: { icon: 'clock', text: 'مستني سواق يقبل. الطلب ظاهر لكل السواقين، وأول واحد يقبل هياخده.' },
    requested: { icon: 'send', text: `اتبعت لـ ${d?.driver?.name || 'سواق'} ومستني رده.` },
    accepted: { icon: 'checkCircle', text: 'السواق قبل التوصيل.' },
    picked_up: { icon: 'truck', text: 'السواق حمّل البضاعة وفي الطريق للموقع.' }
  }[d?.state] || { icon: 'truck', text: 'لسه محدش اتطلب منه يوصّل الطلب ده.' };

  return (
    <section className="card mb-4 driver-panel" data-testid="driver-panel">
      <div className="row-between wrap gap-2">
        <h2 className="mb-0">
          <Icon name="truck" /> السواق
        </h2>
        {canDispatch ? (
          <div className="btn-group">
            <button type="button" className="btn btn-outline btn-sm" onClick={openPicker} data-testid="pick-driver">
              <Icon name="user" size={16} /> {d?.driver ? 'غيّر السواق' : 'اختار سواق'}
            </button>
            {d?.state && d.state !== 'open' ? (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => send(null)} disabled={Boolean(busy)}>
                {busy === 'all' ? <Spinner small /> : null} ابعته لكل السواقين
              </button>
            ) : !d?.state ? (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => send(null)} disabled={Boolean(busy)}>
                {busy === 'all' ? <Spinner small /> : null} ابعته لكل السواقين
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      {role === 'contractor' || role === 'customer' ? null : order.status === 'confirmed' ? (
        <p className="driver-panel__state">
          <Icon name={stateText.icon} size={18} /> {stateText.text}
          {d?.state === 'open' && d.declinedCount && role !== 'contractor' && role !== 'customer' ? <span className="muted small"> ({n(d.declinedCount)} اعتذروا)</span> : null}
        </p>
      ) : order.status === 'completed' ? (
        <p className="driver-panel__state">
          <Icon name="checkCircle" size={18} /> وصّل الطلب.
        </p>
      ) : null}

      <DriverLine driver={d?.driver} showPhone={Boolean(d?.driver?.phone)} linkToAccount={isAdmin} />
      {d?.pickedUpAt ? <p className="small muted mt-2">حمّل {formatDateTime(d.pickedUpAt)}</p> : d?.acceptedAt ? <p className="small muted mt-2">قبل {formatDateTime(d.acceptedAt)}</p> : null}

      {order.status === 'completed' && d?.driver && role !== 'admin' ? (
        d.myRating ? (
          <p className="mt-2 mb-0">
            تقييمك: {'★'.repeat(d.myRating.score)}
            {d.myRating.comment ? <span className="muted"> «{d.myRating.comment}»</span> : null}
          </p>
        ) : (
          <RateDriver orderId={order.id} onDone={onChanged} />
        )
      ) : null}

      <Modal
        open={picking}
        onClose={() => !busy && setPicking(false)}
        title="اختار السواق"
        footer={
          <>
            <button type="button" className="btn btn-outline" onClick={() => setPicking(false)} disabled={Boolean(busy)}>
              رجوع
            </button>
            <button type="button" className="btn btn-primary" onClick={() => send(chosen)} disabled={!chosen || Boolean(busy)} data-testid="send-to-driver">
              {busy === 'one' ? <Spinner small /> : <Icon name="send" size={18} />} ابعت الطلب للسواق
            </button>
          </>
        }
      >
        <p className="muted small">الطلب بيروح للسواق اللي تختاره بس. لو اعتذر، بيرجع لكل السواقين لوحده.</p>
        {!drivers ? (
          <Spinner />
        ) : drivers.length === 0 ? (
          <EmptyState icon="truck" title="مفيش سواقين متسجلين لسه">
            {isAdmin ? 'ضيف سواق من صفحة الحسابات.' : 'الطلب هيفضل ظاهر لكل السواقين لما يتسجلوا.'}
          </EmptyState>
        ) : (
          <div className="driver-pick-list" role="radiogroup">
            {drivers.map((dr) => (
              <label key={dr.id} className={`driver-pick ${chosen === dr.id ? 'is-chosen' : ''} ${dr.available && dr.fits !== false && dr.licensed !== false ? '' : 'is-off'}`}>
                <input type="radio" name="driver" value={dr.id} checked={chosen === dr.id} onChange={() => setChosen(dr.id)} disabled={!dr.available || dr.fits === false || dr.licensed === false} />
                <DriverLine driver={dr} />
                <span className="small muted driver-pick__meta">
                  {dr.distanceKm !== null ? `${dr.distanceKm.toLocaleString('ar-EG')} كم من المورد` : ''}
                  {!dr.available ? ' · مش باخد طلبات دلوقتي' : ''}
                  {dr.fits === false ? ` · عربيته ${dr.vehicleType || 'مش محددة'}، والطلب محتاج ${order.transport?.vehicle || ''}` : ''}
                  {dr.licensed === false ? ' · رخصته لسه ما اتراجعتش' : ''}
                  {dr.declined ? ' · اعتذر قبل كده' : ''}
                </span>
              </label>
            ))}
          </div>
        )}
      </Modal>
    </section>
  );
}
