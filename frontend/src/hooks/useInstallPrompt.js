import { useEffect, useState } from 'react';
import { getInstallState, subscribeInstall } from '../pwa/install.js';

/** Live install status: { canPrompt, installed, ios, android }. */
export function useInstallPrompt() {
  const [state, setState] = useState(getInstallState);

  useEffect(() => {
    const unsubscribe = subscribeInstall(setState);
    const media = window.matchMedia ? window.matchMedia('(display-mode: standalone)') : null;
    const onChange = () => setState(getInstallState());
    media?.addEventListener?.('change', onChange);
    return () => {
      unsubscribe();
      media?.removeEventListener?.('change', onChange);
    };
  }, []);

  return state;
}
