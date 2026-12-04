import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { Spinner, FieldError } from '../../components/common/Feedback.jsx';
import { homePathFor } from '../../utils/format.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import Icon from '../../components/common/Icon.jsx';

const BASE = import.meta.env.BASE_URL;

export default function Login() {
  useDocumentTitle('تسجيل الدخول');
  const { login } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    if (!email.trim() || !password) {
      setError('اكتب الإيميل وكلمة السر.');
      return;
    }
    setBusy(true);
    try {
      const user = await login(email.trim(), password);
      const from = location.state?.from;
      const target = user.status === 'approved' && from && from !== '/login' ? from : homePathFor(user);
      navigate(target, { replace: true });
      toast.success(`أهلًا ${user.name}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="card auth-card">
        <div className="auth-card__logo">
          <img src={`${BASE}images/wasla-logo-full.png`} alt="وصلة WASLA" />
        </div>
        <h1 style={{ textAlign: 'center', fontSize: 'var(--fs-xl)' }}>أهلًا بيك تاني</h1>
        <p className="auth-sub">
          سجّل دخولك وكمّل شغلك مع وصلة.
        </p>

        <form className="form" onSubmit={submit} noValidate>
          <div className="field">
            <label htmlFor="login-email">الإيميل</label>
            <input
              id="login-email"
              type="email"
              className="input ltr"
              style={{ width: '100%' }}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              inputMode="email"
              required
            />
          </div>
          <div className="field">
            <label htmlFor="login-password">كلمة السر</label>
            <div className="row" style={{ flexWrap: 'nowrap' }}>
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                className="input"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="current-password"
                required
              />
              <button type="button" className="btn btn-outline btn-sm" onClick={() => setShowPassword((v) => !v)} aria-label="إظهار كلمة السر">
                <Icon name={showPassword ? 'eyeOff' : 'eye'} size={18} />
              </button>
            </div>
          </div>

          <p className="small mb-0" style={{ marginTop: '-4px' }}>
            <Link to="/forgot-password" data-testid="forgot-link">
              نسيت كلمة السر؟
            </Link>
          </p>

          <FieldError message={error} />

          <button type="submit" className="btn btn-primary btn-lg btn-block" disabled={busy} data-testid="login-submit">
            {busy ? <Spinner small /> : null} دخول
          </button>
        </form>

        <p className="mt-4 mb-0" style={{ textAlign: 'center' }}>
          معندكش حساب؟ <Link to="/register">سجّل دلوقتي</Link>
        </p>
      </div>
    </div>
  );
}
