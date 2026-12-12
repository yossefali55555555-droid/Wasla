import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { useAsync } from '../../hooks/useAsync.js';
import { useUrlParam } from '../../hooks/useUrlParam.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { Loading, ErrorState, EmptyState, Spinner } from '../../components/common/Feedback.jsx';
import Icon from '../../components/common/Icon.jsx';
import { formatDateTime, formatQty } from '../../utils/format.js';
import Money from '../../components/common/Money.jsx';
import { driverService, dayKey, DAY_LABELS } from '../../services/driver.js';
import DriverLicenseCard from '../../components/driver/DriverLicenseCard.jsx';

const n = (v) => Number(v || 0).toLocaleString('ar-EG');
const km = (v) => (v === null || v === undefined ? null : `${Number(v).toLocaleString('ar-EG', { maximumFractionDigits: 1 })} كم`);
const itemsText = (items) =>
  items
    .slice(0, 3)
    .map((l) => `${Number(l.quantity).toLocaleString('ar-EG')} ${l.unit} ${l.name}`)
    .join('، ') + (items.length > 3 ? ` و${n(items.length - 3)} تاني` : '');

function JobCard({ job, onAccept, onDecline, busy }) {
  const day = dayKey(job.expectedDelivery);
  return (
    <article className={`card job-card ${job.requestedToMe ? 'job-card--requested' : ''}`} data-testid="job-card">
      <div className="job-card__top">
        {job.status === 'confirmed' ? <span className={`job-day job-day--${day}`}>{DAY_LABELS[day]}</span> : null}
        {job.requestedToMe ? <span className="badge badge-gold">مطلوب منك بالاسم</span> : null}
        {job.state === 'picked_up' ? <span className="badge badge-info">محمّل وفي الطريق</span> : null}
        {job.status === 'completed' ? <span className="status status-completed">اتسلّم</span> : null}
        {job.cancelled ? <span className="status status-rejected">اتلغى</span> : null}
      </div>
      <h3 className="job-card__title">
        <Link to={`/driver/orders/${job.id}`}>{itemsText(job.items)}</Link>
      </h3>
      <p className="muted small mb-2">
        <Icon name="calendar" size={15} /> {job.expectedDelivery ? formatDateTime(job.expectedDelivery) : 'الميعاد لسه متحددش'}
      </p>
      <ol className="route">
        <li>
          <span className="route__dot route__dot--from" aria-hidden="true" />
          <div>
            <span className="route__label">هتحمّل من</span>
            <strong>{job.pickup.name || 'المورد'}</strong>
            {job.pickup.address ? <span className="small muted"> · {job.pickup.address}</span> : null}
            {km(job.fromMeKm) ? <span className="route__km">{km(job.fromMeKm)} منك</span> : null}
          </div>
        </li>
        <li>
          <span className="route__dot route__dot--to" aria-hidden="true" />
          <div>
            <span className="route__label">هتسلّم في</span>
            <strong>{job.dropoff.siteName || job.dropoff.address || 'موقع المشروع'}</strong>
            {job.dropoff.siteName && job.dropoff.address ? <span className="small muted"> · {job.dropoff.address}</span> : null}
            {km(job.tripKm) ? <span className="route__km">المشوار {km(job.tripKm)}</span> : null}
          </div>
        </li>
      </ol>
      {job.fare ? (
        <div className="driver-fare" data-testid="driver-fare">
          <span>أجرة النقل <span className="xsmall muted">(بتاخدها من المقاول وقت التسليم)</span></span>
          <strong><Money value={job.fare.amount} /></strong>
          <span className="xsmall muted">{job.fare.vehicle}{job.fare.trips > 1 ? ` × ${job.fare.trips} نقلات` : ''}{job.fare.weightTons ? `، ${formatQty(job.fare.weightTons)} طن` : ''}</span>
        </div>
      ) : null}
      <div className="btn-group">
        {onAccept ? (
          <button type="button" className="btn btn-success" disabled={busy} onClick={() => onAccept(job)} data-testid="accept-job">
            {busy === 'accept' ? <Spinner small /> : <Icon name="check" size={18} />} اقبل التوصيلة
          </button>
        ) : null}
        <Link to={`/driver/orders/${job.id}`} className="btn btn-outline">
          التفاصيل
        </Link>
        {onDecline ? (
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => onDecline(job)}>
            {job.requestedToMe ? 'اعتذر' : 'مش مناسبني'}
          </button>
        ) : null}
      </div>
    </article>
  );
}

/** Driver home: available jobs (by day and distance), my jobs, delivered. */
export default function DriverHome() {
  const { user, refresh } = useAuth();
  const toast = useToast();
  const [view, setView] = useUrlParam('view', 'available', ['available', 'mine', 'done']);
  const [day, setDay] = useUrlParam('day', '', ['late', 'today', 'tomorrow', 'later', 'none']);
  const [here, setHere] = useState(null);
  const [sortBy, setSortBy] = useState('date');
  const [busy, setBusy] = useState({});
  const [locating, setLocating] = useState(false);
  const [available, setAvailable] = useState(user.driverAvailable !== false);
  useDocumentTitle(view === 'mine' ? 'توصيلاتي' : view === 'done' ? 'اللي سلّمته' : 'الطلبات المتاحة');

  const data = useAsync(() => driverService.list(view, here), [view, here?.lat, here?.lng]);
  const jobs = data.data?.orders || [];
  const counts = data.data?.counts || {};
  const rating = data.data?.rating;

  const dayCounts = useMemo(() => jobs.reduce((acc, j) => ((acc[dayKey(j.expectedDelivery)] = (acc[dayKey(j.expectedDelivery)] || 0) + 1), acc), {}), [jobs]);
  const shown = useMemo(() => {
    const list = jobs.filter((j) => !day || dayKey(j.expectedDelivery) === day);
    if (sortBy === 'near' && here) return [...list].sort((a, b) => (a.fromMeKm ?? 1e9) - (b.fromMeKm ?? 1e9));
    return list;
  }, [jobs, day, sortBy, here]);

  const locate = () => {
    if (!navigator.geolocation) {
      toast.error('الموبايل ده مش بيدعم تحديد المكان.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setHere({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setSortBy('near');
        setLocating(false);
      },
      () => {
        toast.error('مقدرناش نعرف مكانك. اسمح للموقع يوصل لمكانك من إعدادات المتصفح.');
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 }
    );
  };

  const act = async (job, kind) => {
    setBusy((b) => ({ ...b, [job.id]: kind }));
    try {
      if (kind === 'accept') {
        await driverService.accept(job.id);
        toast.success('التوصيلة بقت بتاعتك. افتحها عشان تشوف أرقام المورد والمقاول وكود التسليم.');
        setView('mine');
      } else {
        await driverService.decline(job.id);
        toast.info(job.requestedToMe ? 'اعتذرت، والطلب راح لباقي السواقين.' : 'شلناه من قايمتك.');
      }
      await data.reload();
    } catch (err) {
      toast.error(err.message);
      data.reload();
    } finally {
      setBusy((b) => ({ ...b, [job.id]: '' }));
    }
  };

  const toggleAvailable = async () => {
    const next = !available;
    setAvailable(next);
    try {
      await driverService.setAvailable(next);
      toast.success(next ? 'تمام، هتوصلك الطلبات الجديدة.' : 'مش هتوصلك طلبات جديدة لحد ما تشغّلها تاني.');
      refresh?.();
    } catch (err) {
      setAvailable(!next);
      toast.error(err.message);
    }
  };

  return (
    <div className="container stack" data-testid="driver-home">
      <DriverLicenseCard compact />
      <div className="page-header">
        <div>
          <h1>أهلًا {user.name}</h1>
          <p>
            {user.vehicle?.type ? `${user.vehicle.type}${user.vehicle.plate ? ` · ${user.vehicle.plate}` : ''}` : 'السواق'}
            {user.vehicle?.type ? <span className="xsmall muted"> (بتشوف التوصيلات اللي محتاجة {user.vehicle.type})</span> : null}
            {rating?.rating ? ` · ⭐ ${rating.rating.toLocaleString('ar-EG')} (${n(rating.ratingCount)} تقييم)` : ''}
            {rating?.deliveries ? ` · ${n(rating.deliveries)} توصيلة` : ''}
          </p>
        </div>
        <button type="button" className={`btn ${available ? 'btn-success' : 'btn-outline'}`} onClick={toggleAvailable} aria-pressed={available} data-testid="availability">
          <span className={`avail-dot ${available ? "avail-dot--on" : ""}`} aria-hidden="true" /> {available ? 'شغال وباخد طلبات' : 'مش باخد طلبات دلوقتي'}
        </button>
      </div>

      <div className="seg-tabs" role="tablist" aria-label="الطلبات">
        <button type="button" role="tab" aria-selected={view === 'available'} className={view === 'available' ? 'is-active' : ''} onClick={() => setView('available')}>
          <Icon name="truck" size={18} /> المتاحة ({n(counts.available)})
        </button>
        <button type="button" role="tab" aria-selected={view === 'mine'} className={view === 'mine' ? 'is-active' : ''} onClick={() => setView('mine')}>
          <Icon name="box" size={18} /> توصيلاتي ({n(counts.mine)})
        </button>
        <button type="button" role="tab" aria-selected={view === 'done'} className={view === 'done' ? 'is-active' : ''} onClick={() => setView('done')}>
          <Icon name="checkCircle" size={18} /> اللي سلّمته
        </button>
      </div>

      {view !== 'done' ? (
        <div className="row-between wrap gap-2">
          <div className="chip-tabs chip-tabs--sm mb-0" role="tablist" aria-label="يوم التسليم">
            {[['', 'كل الأيام'], ['today', 'النهارده'], ['tomorrow', 'بكرة'], ['later', 'بعد كده'], ['late', 'متأخر']].map(([v, label]) =>
              v && !dayCounts[v] && day !== v ? null : (
                <button key={v || 'all'} type="button" role="tab" aria-selected={day === v} className={`chip-tab ${day === v ? 'is-active' : ''}`} onClick={() => setDay(v)}>
                  {label}
                  <span className="chip-tab__count">{n(v ? dayCounts[v] : jobs.length)}</span>
                </button>
              )
            )}
          </div>
          <div className="btn-group">
            <button type="button" className={`btn btn-sm ${sortBy === 'date' ? 'btn-primary' : 'btn-outline'}`} onClick={() => setSortBy('date')}>
              <Icon name="calendar" size={16} /> بالميعاد
            </button>
            <button type="button" className={`btn btn-sm ${sortBy === 'near' ? 'btn-primary' : 'btn-outline'}`} onClick={here ? () => setSortBy('near') : locate} disabled={locating} data-testid="sort-near">
              {locating ? <Spinner small /> : <Icon name="locate" size={16} />} الأقرب ليا
            </button>
          </div>
        </div>
      ) : null}

      {data.loading && !data.data ? <Loading /> : null}
      {data.error ? <ErrorState error={data.error} onRetry={data.reload} /> : null}
      {data.data && shown.length === 0 ? (
        <EmptyState icon={view === 'done' ? 'checkCircle' : 'truck'} title={view === 'available' ? 'مفيش طلبات متاحة دلوقتي' : view === 'mine' ? 'مفيش توصيلات معاك دلوقتي' : 'لسه مسلّمتش طلبات'}>
          {view === 'available'
            ? available
              ? 'أول ما مورد يأكد طلب، هيوصلك إشعار وهيظهر هنا.'
              : 'انت قافل استقبال الطلبات. شغّله من الزرار اللي فوق.'
            : view === 'mine'
              ? 'اقبل توصيلة من «المتاحة» وهتظهر هنا.'
              : null}
        </EmptyState>
      ) : null}

      <div className="job-list">
        {shown.map((job) => (
          <JobCard
            key={job.id}
            job={job}
            busy={busy[job.id]}
            onAccept={view === 'available' ? () => act(job, 'accept') : null}
            onDecline={view === 'available' ? () => act(job, 'decline') : null}
          />
        ))}
      </div>
    </div>
  );
}
