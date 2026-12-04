import { useState } from 'react';
import Modal from './Modal.jsx';
import Icon from './Icon.jsx';
import { useInstallPrompt } from '../../hooks/useInstallPrompt.js';
import { promptInstall } from '../../pwa/install.js';
import { useToast } from '../../context/ToastContext.jsx';

/**
 * "Install the app" control.
 * - Android / Chrome / Edge: opens the browser's native install dialog.
 * - iPhone / iPad (Safari has no install API): shows Add-to-Home-Screen steps.
 * - Other browsers: shows general instructions.
 * Hidden automatically once the app is installed or opened as an app.
 */
export function useInstallAction() {
  const install = useInstallPrompt();
  const toast = useToast();
  const [guideOpen, setGuideOpen] = useState(false);

  const start = async () => {
    if (install.canPrompt) {
      const outcome = await promptInstall();
      if (outcome === 'accepted') toast.success('تم تثبيت تطبيق وصلة على جهازك.');
      return;
    }
    setGuideOpen(true);
  };

  return { install, start, guideOpen, closeGuide: () => setGuideOpen(false) };
}

export function InstallGuide({ open, onClose, ios, android }) {
  return (
    <Modal open={open} onClose={onClose} title="تثبيت تطبيق وصلة">
      <div className="stack">
        <p className="mb-0">ثبّت وصلة على موبايلك، وهيفتح زي أي تطبيق بأيقونته على الشاشة الرئيسية، من غير متجر تطبيقات.</p>
        {ios ? (
          <ol className="install-steps">
            <li>
              <span className="install-steps__icon"><Icon name="share" size={18} /></span>
              افتح الموقع من <strong>Safari</strong> ودوس زرار <strong>المشاركة</strong> اللي تحت الشاشة.
            </li>
            <li>
              <span className="install-steps__icon"><Icon name="plusSquare" size={18} /></span>
              انزل في القائمة واختار <strong>«إضافة إلى الشاشة الرئيسية»</strong> (Add to Home Screen).
            </li>
            <li>
              <span className="install-steps__icon"><Icon name="check" size={18} /></span>
              دوس <strong>«إضافة»</strong>، وأيقونة وصلة هتظهر على شاشتك.
            </li>
          </ol>
        ) : (
          <ol className="install-steps">
            <li>
              <span className="install-steps__icon"><Icon name="moreVertical" size={18} /></span>
              {android ? 'افتح الموقع من Chrome ودوس على قائمة النقط التلاتة فوق.' : 'افتح قائمة المتصفح (النقط التلاتة أو الخطوط فوق).'}
            </li>
            <li>
              <span className="install-steps__icon"><Icon name="download" size={18} /></span>
              اختار <strong>«تثبيت التطبيق»</strong> أو <strong>«إضافة إلى الشاشة الرئيسية»</strong>.
            </li>
            <li>
              <span className="install-steps__icon"><Icon name="check" size={18} /></span>
              أكّد التثبيت، وأيقونة وصلة هتظهر مع باقي تطبيقاتك.
            </li>
          </ol>
        )}
        <p className="small muted mb-0">لو الاختيار مش ظاهر، جرّب متصفح Chrome على أندرويد أو Safari على آيفون.</p>
      </div>
    </Modal>
  );
}

/** Compact header button. */
export function InstallAppButton() {
  const { install, start, guideOpen, closeGuide } = useInstallAction();
  if (install.installed) return null;
  return (
    <>
      <button type="button" className="icon-btn install-btn" onClick={start} title="حمّل التطبيق" aria-label="حمّل تطبيق وصلة" data-testid="install-app">
        <Icon name="download" />
        <span className="install-btn__text">حمّل التطبيق</span>
      </button>
      <InstallGuide open={guideOpen} onClose={closeGuide} ios={install.ios} android={install.android} />
    </>
  );
}

/** Larger call to action used on the home page. */
export function InstallAppCard() {
  const { install, start, guideOpen, closeGuide } = useInstallAction();
  if (install.installed) return null;
  return (
    <section className="card install-card" aria-labelledby="install-title">
      <span className="install-card__icon">
        <Icon name="smartphone" size={28} />
      </span>
      <div className="install-card__body">
        <h2 id="install-title">وصلة على موبايلك</h2>
        <p className="muted mb-0">ثبّت التطبيق وتابع طلباتك وإشعاراتك من الشاشة الرئيسية، وأكّد الاستلام من الموقع بسرعة.</p>
      </div>
      <button type="button" className="btn btn-primary" onClick={start} data-testid="install-app-card">
        <Icon name="download" size={18} />
        حمّل التطبيق
      </button>
      <InstallGuide open={guideOpen} onClose={closeGuide} ios={install.ios} android={install.android} />
    </section>
  );
}
