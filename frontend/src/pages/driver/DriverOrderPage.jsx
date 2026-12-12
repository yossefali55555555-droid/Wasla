import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useToast } from '../../context/ToastContext.jsx';
import { useAsync } from '../../hooks/useAsync.js';
import { useShareLocation } from '../../hooks/useShareLocation.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { Loading, ErrorState, BackLink, Spinner } from '../../components/common/Feedback.jsx';
import Icon from '../../components/common/Icon.jsx';
import { formatDateTime, formatQty } from '../../utils/format.js';
import Money from '../../components/common/Money.jsx';
import { driverService, dayKey, DAY_LABELS, mapsDirections } from '../../services/driver.js';

const qty = (v) => Number(v).toLocaleString('ar-EG');
const km = (v) => (v === null || v === undefined ? null : `${Number(v).toLocaleString('ar-EG', { maximumFractionDigits: 1 })} كم`);

function Stop({ kind, title, name, address, location, phone, extra }) {
  const directions = mapsDirections(location);
  return (
    <section className={`card stop stop--${kind}`}>
      <p className="stop__label">{title}</p>
      <h2 className="stop__name">{name}</h2>
      {address ? <p className="muted mb-2">{address}</p> : null}
      {extra}
      <div className="btn-group">
        {directions ? (
          <a className="btn btn-primary" href={directions} target="_blank" rel="noopener noreferrer">
            <Icon name="map" size={18} /> افتح الطريق في الخريطة
          </a>
        ) : null}
        {phone ? (
          <a className="btn btn-outline" href={`tel:${phone}`}>
            <Icon name="phone" size={18} /> اتصل <span className="ltr">{phone}</span>
          </a>
        ) : null}
      </div>
    </section>
  );
}

/** One delivery for the driver: route, contacts once accepted, the PIN, and the steps. */
export default function DriverOrderPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { data: job, error, loading, reload, setData } = useAsync(() => driverService.get(id), [id]);
  const sharing = useShareLocation(job?.id, Boolean(job?.mine && job?.status === 'confirmed' && ['accepted', 'picked_up'].includes(job?.state)));
  const [busy, setBusy] = useState('');
  useDocumentTitle(job ? job.title : 'التوصيلة');

  const run = async (kind) => {
    setBusy(kind);
    try {
      if (kind === 'accept') {
        setData(await driverService.accept(id));
        toast.success('التوصيلة بقت بتاعتك.');
      } else if (kind === 'pickup') {
        setData(await driverService.pickup(id));
        toast.success('تمام، المقاول اتبلّغ إنك في الطريق.');
      } else if (kind === 'decline') {
        await driverService.decline(id);
        toast.info('اعتذرت عن التوصيلة.');
        navigate('/driver', { replace: true });
        return;
      } else if (kind === 'withdraw') {
        await driverService.withdraw(id);
        toast.info('رجّعت التوصيلة، وهتروح لسواق تاني.');
        navigate('/driver', { replace: true });
        return;
      }
    } catch (err) {
      toast.error(err.message);
      reload();
    } finally {
      setBusy('');
    }
  };

  if (loading && !job) return <Loading />;
  if (error)
    return (
      <div className="container stack">
        <BackLink to="/driver">الطلبات</BackLink>
        <ErrorState error={error} onRetry={reload} />
      </div>
    );
  if (!job) return null;

  const active = job.status === 'confirmed';
  const day = dayKey(job.expectedDelivery);
  const step = !job.mine ? 0 : job.status === 'completed' ? 3 : job.state === 'picked_up' ? 2 : 1;

  return (
    <div className="container stack" data-testid="driver-order">
      <BackLink to={job.mine ? '/driver?view=mine' : '/driver'}>{job.mine ? 'توصيلاتي' : 'الطلبات المتاحة'}</BackLink>

      <section className="card">
        <div className="job-card__top">
          {job.status === 'confirmed' ? <span className={`job-day job-day--${day}`}>{DAY_LABELS[day]}</span> : null}
          {job.requestedToMe ? <span className="badge badge-gold">مطلوب منك بالاسم</span> : null}
          {job.cancelled ? <span className="status status-rejected">الطلب اتلغى</span> : null}
          {job.status === 'completed' ? <span className="status status-completed">اتسلّم</span> : null}
        </div>
        <h1 className="mb-1">التوصيلة</h1>
        {sharing === 'on' ? (
          <p className="small text-success mb-1" data-testid="sharing-on">
            <Icon name="locate" size={14} /> بنشارك مكانك مع المقاول وانت فاتح الصفحة دي.
          </p>
        ) : sharing === 'denied' ? (
          <p className="small text-warning mb-1">اسمح للمتصفح يعرف مكانك عشان المقاول يتابع الشحنة.</p>
        ) : null}
        <p className="muted">
          <Icon name="calendar" size={16} /> ميعاد التسليم: {job.expectedDelivery ? formatDateTime(job.expectedDelivery) : 'لسه متحددش'}
          {km(job.tripKm) ? ` · المشوار ${km(job.tripKm)}` : ''}
        </p>
        {job.fare ? (
          <div className="driver-fare" data-testid="driver-fare">
            <span>أجرة النقل <span className="xsmall muted">(بتاخدها من المقاول وقت التسليم)</span></span>
            <strong><Money value={job.fare.amount} /></strong>
            <span className="xsmall muted">{job.fare.vehicle}{job.fare.trips > 1 ? ` × ${job.fare.trips} نقلات` : ''}{job.fare.weightTons ? `، ${formatQty(job.fare.weightTons)} طن` : ''}</span>
          </div>
        ) : null}
        
        <table className="table table-compact">
          <thead>
            <tr>
              <th>الحمولة</th>
              <th>الكمية</th>
            </tr>
          </thead>
          <tbody>
            {job.items.map((l, i) => (
              <tr key={`${l.name}-${i}`}>
                <td>{l.name}</td>
                <td className="nowrap">
                  {qty(l.quantity)} {l.unit}
                  {l.deliveredQuantity !== null && l.deliveredQuantity !== l.quantity ? <div className="xsmall text-danger">اتسلّم {qty(l.deliveredQuantity)}</div> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {job.note ? <p className="small mt-2">ملاحظة المقاول: {job.note}</p> : null}
      </section>

      {job.mine ? (
        <ol className="trip-steps" aria-label="مراحل التوصيلة">
          {['قبلت التوصيلة', 'حمّلت من المورد', 'المقاول استلم'].map((label, i) => (
            <li key={label} className={step > i ? 'is-done' : step === i + 1 ? 'is-current' : ''}>
              <span className="trip-steps__dot">{step > i ? <Icon name="check" size={14} /> : i + 1}</span>
              {label}
            </li>
          ))}
        </ol>
      ) : null}

      {job.deliveryPin ? (
        <section className="card pin-card" data-testid="driver-pin">
          <p className="mb-1">كود التسليم</p>
          <p className="pin-card__code ltr">{job.deliveryPin}</p>
          <p className="small muted mb-0">قول الكود ده للمقاول في الموقع. هو بيكتبه عنده عشان يأكد إنه استلم منك. متبعتهوش لحد قبل ما توصل.</p>
        </section>
      ) : null}

      <Stop
        kind="from"
        title="١. هتحمّل من"
        name={job.pickup.name || 'المورد'}
        address={job.pickup.address}
        location={job.pickup.location}
        phone={job.pickup.phone}
        extra={km(job.fromMeKm) ? <p className="small">على بعد {km(job.fromMeKm)} منك</p> : null}
      />
      <Stop
        kind="to"
        title="٢. هتسلّم في"
        name={job.dropoff.siteName || 'موقع المشروع'}
        address={job.dropoff.address}
        location={job.dropoff.location}
        phone={job.dropoff.phone}
        extra={job.dropoff.contactName ? <p className="small">المقاول: {job.dropoff.contactName}</p> : null}
      />
      {!job.mine ? <p className="small muted">أرقام المورد والمقاول وكود التسليم بيظهروا لما تقبل التوصيلة.</p> : null}

      {active ? (
        <div className="sticky-actions">
          {!job.mine || job.requestedToMe ? (
            <>
              <button type="button" className="btn btn-success btn-lg" disabled={Boolean(busy)} onClick={() => run('accept')} data-testid="accept-job">
                {busy === 'accept' ? <Spinner small /> : <Icon name="check" size={20} />} اقبل التوصيلة
              </button>
              <button type="button" className="btn btn-ghost" disabled={Boolean(busy)} onClick={() => run('decline')}>
                {job.requestedToMe ? 'اعتذر' : 'مش مناسبني'}
              </button>
            </>
          ) : job.state === 'accepted' ? (
            <>
              <button type="button" className="btn btn-primary btn-lg" disabled={Boolean(busy)} onClick={() => run('pickup')} data-testid="pickup-job">
                {busy === 'pickup' ? <Spinner small /> : <Icon name="truck" size={20} />} حمّلت وخارج للموقع
              </button>
              <button type="button" className="btn btn-ghost" disabled={Boolean(busy)} onClick={() => run('withdraw')}>
                مش هقدر أوصّلها
              </button>
            </>
          ) : (
            <p className="mb-0">
              <Icon name="info" size={18} /> لما توصل، المقاول بيأكد الاستلام من موبايله بالكود وبإمضتك.
            </p>
          )}
        </div>
      ) : null}

      {job.myRating?.length ? (
        <section className="card">
          <h2 className="h3">تقييمك على التوصيلة دي</h2>
          {job.myRating.map((r) => (
            <p key={r.role} className="mb-1">
              {r.role === 'contractor' ? 'المقاول' : 'المورد'}: {'⭐'.repeat(r.score)} {r.comment ? <span className="muted">«{r.comment}»</span> : null}
            </p>
          ))}
        </section>
      ) : null}
    </div>
  );
}
