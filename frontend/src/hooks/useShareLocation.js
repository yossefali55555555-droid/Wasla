import { useEffect, useState } from 'react';
import { driverService } from '../services/driver.js';

/**
 * While a delivery is the driver's (accepted / loaded), share his position
 * with the order every ~30 s so the contractor can follow it. Stops when the
 * page closes or the job ends. Returns 'on' | 'denied' | 'off'.
 */
export function useShareLocation(orderId, active) {
  const [state, setState] = useState('off');
  useEffect(() => {
    if (!active || !orderId || !navigator.geolocation) {
      setState('off');
      return undefined;
    }
    let last = 0;
    const watch = navigator.geolocation.watchPosition(
      (pos) => {
        setState('on');
        const now = Date.now();
        if (now - last < 30000) return;
        last = now;
        driverService.shareLocation(orderId, { lat: pos.coords.latitude, lng: pos.coords.longitude }).catch(() => null);
      },
      (err) => setState(err.code === 1 ? 'denied' : 'off'),
      { enableHighAccuracy: true, maximumAge: 15000, timeout: 30000 }
    );
    return () => navigator.geolocation.clearWatch(watch);
  }, [orderId, active]);
  return state;
}
