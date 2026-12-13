import { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { getPushState, enablePush, disablePush, syncPush } from '../../pwa/push.js';
import Icon from './Icon.jsx';

const DISMISS_KEY = 'wasla-push-prompt-dismissed';
const ASK_AFTER_MS = 12000; // let people see the page first
const ASK_AGAIN_DAYS = 7;

function usePushState() {
  const [state, setState] = useState('loading');
  useEffect(() => {
    let alive = true;
    getPushState()
      .then((s) => alive && setState(s))
      .catch(() => alive && setState('unsupported'));
    return () => {
      alive = false;
    };
  }, []);
  return [state, setState];
}

const HELP = {
  'needs-install': 'على الآيفون الإشعارات بتشتغل من التطبيق المتسطب بس: نزّل وصلة على الشاشة الرئيسية الأول، وافتحها منها.',
  denied: 'الإشعارات مقفولة للموقع ده من إعدادات المتصفح. افتح إعدادات الموقع وخلّي الإشعارات «مسموح».',
  unsupported: 'المتصفح ده مش بيدعم الإشعارات. جرّب Chrome على الموبايل أو الكمبيوتر.'
};

/** Settings card: turn device notifications on/off (Profile and Notifications pages). */
export function PushSettingsCard() {
  const toast = useToast();
  const [state, setState] = usePushState();
  const [busy, setBusy] = useState(false);

  const toggle = async () => {
    setBusy(true);
    try {
      if (state === 'enabled') {
        setState(await disablePush());
        toast.info('اتقفلت الإشعارات على الجهاز ده.');
      } else {
        setState(await enablePush());
        toast.success('اتفعّلت الإشعارات على الجهاز ده.');
      }
    } catch (error) {
      toast.error(error.message);
      setState(await getPushState().catch(() => 'unsupported'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card push-card" data-testid="push-card">
      <div className="push-card__text">
        <h2 className="mb-0">
          <Icon name="bell" size={20} /> إشعارات على الجهاز ده
        </h2>
        <p className="muted mb-0">
          {state === 'enabled'
            ? 'شغالة: أي طلب جديد أو تحديث هيوصلك على الموبايل أو الكمبيوتر ده حتى لو الموقع مقفول.'
            : HELP[state] || 'فعّلها عشان أي طلب جديد أو تحديث يوصلك فورًا، حتى لو الموقع مقفول.'}
        </p>
      </div>
      {state === 'enabled' || state === 'disabled' ? (
        <button
          type="button"
          className={`btn ${state === 'enabled' ? 'btn-outline' : 'btn-cta'}`}
          onClick={toggle}
          disabled={busy}
          data-testid="push-toggle"
        >
          <Icon name={state === 'enabled' ? 'bellOff' : 'bell'} size={18} /> {state === 'enabled' ? 'اقفل الإشعارات' : 'فعّل الإشعارات'}
        </button>
      ) : null}
    </div>
  );
}

/** One-time banner after sign-in asking to turn device notifications on. */
export function PushPrompt() {
  const { user } = useAuth();
  const toast = useToast();
  const [state, setState] = usePushState();
  const [hidden, setHidden] = useState(() => {
    try {
      const at = Number(localStorage.getItem(DISMISS_KEY));
      // Old value '1' = dismissed before this change: ask again after a week from now.
      if (localStorage.getItem(DISMISS_KEY) === '1') {
        localStorage.setItem(DISMISS_KEY, String(Date.now()));
        return true;
      }
      return Boolean(at) && Date.now() - at < ASK_AGAIN_DAYS * 86400000;
    } catch {
      return false;
    }
  });
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setReady(true), ASK_AFTER_MS);
    return () => clearTimeout(t);
  }, []);
  const [busy, setBusy] = useState(false);

  // Device already allowed: make sure it is linked to the signed-in account.
  useEffect(() => {
    if (state === 'enabled') syncPush();
  }, [state, user?.id]);

  if (hidden || !ready || state !== 'disabled') return null;

  const dismiss = () => {
    setHidden(true);
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      /* ignore */
    }
  };

  const enable = async () => {
    setBusy(true);
    try {
      setState(await enablePush());
      toast.success('اتفعّلت الإشعارات. هيوصلك أي جديد فورًا.');
    } catch (error) {
      toast.error(error.message);
      dismiss();
    } finally {
      setBusy(false);
    }
  };

  const text =
    user?.role === 'supplier'
      ? 'فعّل الإشعارات عشان الطلبات الجديدة توصلك على الموبايل أول ما تتبعت.'
      : user?.role === 'admin'
        ? 'فعّل الإشعارات عشان الحسابات والعروض الجديدة والعجز يوصلوك فورًا.'
        : 'فعّل الإشعارات عشان تعرف أول ما المورد يأكد طلبك.';

  return (
    <div className="push-prompt" role="region" aria-label="تفعيل الإشعارات" data-testid="push-prompt">
      <span className="push-prompt__icon" aria-hidden="true">
        <Icon name="bell" size={20} />
      </span>
      <span className="push-prompt__text">{text}</span>
      <div className="push-prompt__actions">
        <button type="button" className="btn btn-cta btn-sm" onClick={enable} disabled={busy}>
          فعّل
        </button>
        <button type="button" className="btn btn-outline btn-sm" onClick={dismiss}>
          بعدين
        </button>
      </div>
    </div>
  );
}
