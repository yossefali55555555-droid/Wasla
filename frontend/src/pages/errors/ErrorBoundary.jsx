import { Component } from 'react';
import Icon from '../../components/common/Icon.jsx';

/** Catches render errors so one broken component never blanks the whole app. */
export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    console.error('[ui] render error', error, info?.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="container">
          <div className="card status-page" role="alert">
            <div className="status-page__icon neutral" aria-hidden="true">
            <Icon name="wrench" size={28} />
          </div>
            <h1 style={{ fontSize: 'var(--fs-xl)' }}>حصلت مشكلة غير متوقعة</h1>
            <p className="muted">حدّث الصفحة وجرّب تاني. لو المشكلة فضلت، كلّمنا.</p>
            <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
              حدّث الصفحة
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
