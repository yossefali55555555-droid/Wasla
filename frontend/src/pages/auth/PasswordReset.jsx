import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../../services/api.js';
import { Spinner, FieldError } from '../../components/common/Feedback.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import Icon from '../../components/common/Icon.jsx';

/** Step 1: ask for a reset link by email. */
export function ForgotPasswordPage() {
  useDocumentTitle('نسيت كلمة السر');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  const submit = async (event) => {
    event.preventDefault();
    if (!email.trim()) {
      setError('اكتب الإيميل اللي سجلت بيه.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      setResult(await api.post('/auth/forgot-password', { email: email.trim() }));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="card auth-card">
        <h1>نسيت كلمة السر؟</h1>
        {result ? (
          result.emailEnabled ? (
            <div className="alert alert-success" data-testid="forgot-sent">
              <Icon name="checkCircle" size={18} />
              <span>
                لو الإيميل ده متسجل عندنا، هيوصلك عليه لينك لتغيير كلمة السر خلال دقايق. اللينك شغال ساعة واحدة. لو ملقتهوش، بص في الـ Spam.
              </span>
            </div>
          ) : (
            <div className="alert alert-info" data-testid="forgot-manual">
              <Icon name="info" size={18} />
              <span>
                إرسال الإيميلات لسه مش متفعّل. كلّم إدارة وصلة وهيبعتولك لينك تغيير كلمة السر على الواتساب.
              </span>
            </div>
          )
        ) : (
          <form className="form" onSubmit={submit} noValidate>
            <p className="muted">اكتب الإيميل اللي سجلت بيه، وهنبعتلك لينك تغيّر بيه كلمة السر.</p>
            <div className="field">
              <label htmlFor="forgot-email">الإيميل</label>
              <input
                id="forgot-email"
                type="email"
                className="input ltr"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
                inputMode="email"
                required
              />
            </div>
            <FieldError message={error} />
            <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy} data-testid="forgot-submit">
              {busy ? <Spinner small /> : null} ابعت اللينك
            </button>
          </form>
        )}
        <p className="mt-4 mb-0" style={{ textAlign: 'center' }}>
          <Link to="/login">رجوع لتسجيل الدخول</Link>
        </p>
      </div>
    </div>
  );
}

/** Step 2: set a new password from the link. */
export function ResetPasswordPage() {
  useDocumentTitle('كلمة سر جديدة');
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const navigate = useNavigate();
  const toast = useToast();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [show, setShow] = useState(false);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    const next = {};
    if (password.length < 8 || !/\d/.test(password) || !/[A-Za-z؀-ۿ]/.test(password)) {
      next.password = 'كلمة السر لازم تكون 8 حروف على الأقل وفيها حروف وأرقام.';
    }
    if (confirm !== password) next.confirm = 'كلمتين السر مش زي بعض.';
    setErrors(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      await api.post('/auth/reset-password', { token, password });
      toast.success('اتغيرت كلمة السر. ادخل بالكلمة الجديدة.');
      navigate('/login', { replace: true });
    } catch (err) {
      setErrors({ ...(err.fields || {}), form: err.message });
    } finally {
      setBusy(false);
    }
  };

  if (!token) {
    return (
      <div className="auth-page">
        <div className="card auth-card">
          <h1>اللينك ناقص</h1>
          <p className="muted">افتح اللينك اللي وصلك بالكامل، أو اطلب لينك جديد.</p>
          <Link to="/forgot-password" className="btn btn-primary">
            اطلب لينك جديد
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-page">
      <div className="card auth-card">
        <h1>اختار كلمة سر جديدة</h1>
        <form className="form" onSubmit={submit} noValidate>
          <div className="field">
            <label htmlFor="reset-password">كلمة السر الجديدة</label>
            <div className="row" style={{ flexWrap: 'nowrap' }}>
              <input
                id="reset-password"
                type={show ? 'text' : 'password'}
                className={`input ${errors.password ? 'invalid' : ''}`}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
                required
              />
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setShow((v) => !v)} aria-label="إظهار كلمة السر">
                <Icon name={show ? 'eyeOff' : 'eye'} size={18} />
              </button>
            </div>
            <span className="field-hint">8 حروف على الأقل، فيها حروف وأرقام.</span>
            <FieldError message={errors.password} />
          </div>
          <div className="field">
            <label htmlFor="reset-confirm">اكتبها تاني</label>
            <input
              id="reset-confirm"
              type={show ? 'text' : 'password'}
              className={`input ${errors.confirm ? 'invalid' : ''}`}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              autoComplete="new-password"
              required
            />
            <FieldError message={errors.confirm} />
          </div>
          <FieldError message={errors.form} />
          {errors.form ? (
            <p className="small mb-0">
              <Link to="/forgot-password">اطلب لينك جديد</Link>
            </p>
          ) : null}
          <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy} data-testid="reset-submit">
            {busy ? <Spinner small /> : null} غيّر كلمة السر
          </button>
        </form>
      </div>
    </div>
  );
}
