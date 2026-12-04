import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import Icon from '../common/Icon.jsx';

/**
 * Driver signature canvas (replaces a fingerprint — browsers cannot read real fingerprints).
 * - Pointer Events: one code path for mouse, pen and touch.
 * - touch-action: none on the canvas so drawing never scrolls the page.
 * - Retina-aware: backing store is scaled by devicePixelRatio.
 * - Smooth strokes using quadratic curves between midpoints.
 * - Exposes isEmpty(), clear() and toBlob() (PNG) through the ref.
 */
const SignaturePad = forwardRef(function SignaturePad({ onChange, invalid = false, placeholder = 'خلّي السواق يوقّع هنا بصباعه أو بالماوس' }, ref) {
  const wrapperRef = useRef(null);
  const canvasRef = useRef(null);
  const drawing = useRef(false);
  const points = useRef([]);
  const strokeCount = useRef(0);
  const pointerId = useRef(null);
  const snapshot = useRef(null);
  const [hasInk, setHasInk] = useState(false);

  const setupCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    const wrapper = wrapperRef.current;
    if (!canvas || !wrapper) return;
    const rect = wrapper.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const ratio = Math.max(window.devicePixelRatio || 1, 1);

    // Preserve existing ink when the size changes (e.g. rotation).
    let previous = null;
    if (strokeCount.current > 0 && canvas.width > 0 && canvas.height > 0) {
      previous = document.createElement('canvas');
      previous.width = canvas.width;
      previous.height = canvas.height;
      previous.getContext('2d').drawImage(canvas, 0, 0);
    }

    canvas.width = Math.round(rect.width * ratio);
    canvas.height = Math.round(rect.height * ratio);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#0b1f33';
    ctx.lineWidth = 2.6;
    if (previous) {
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(previous, 0, 0, canvas.width, canvas.height);
      ctx.restore();
    }
  }, []);

  useEffect(() => {
    setupCanvas();
    const wrapper = wrapperRef.current;
    let observer = null;
    if (typeof ResizeObserver !== 'undefined' && wrapper) {
      observer = new ResizeObserver(() => setupCanvas());
      observer.observe(wrapper);
    } else {
      window.addEventListener('resize', setupCanvas);
    }
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', setupCanvas);
    };
  }, [setupCanvas]);

  const pointFrom = (event) => {
    const rect = canvasRef.current.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top, p: event.pressure || 0.5 };
  };

  const handlePointerDown = (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (pointerId.current !== null) return; // ignore a second finger
    event.preventDefault();
    const canvas = canvasRef.current;
    try {
      canvas.setPointerCapture?.(event.pointerId);
    } catch {
      /* some browsers reject capture for synthetic pointers; drawing still works */
    }
    pointerId.current = event.pointerId;
    drawing.current = true;
    const pt = pointFrom(event);
    points.current = [pt];
    const ctx = canvas.getContext('2d');
    snapshot.current = null;
    // A dot for a simple tap.
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, ctx.lineWidth / 2, 0, Math.PI * 2);
    ctx.fillStyle = ctx.strokeStyle;
    ctx.fill();
  };

  const handlePointerMove = (event) => {
    if (!drawing.current || event.pointerId !== pointerId.current) return;
    event.preventDefault();
    const ctx = canvasRef.current.getContext('2d');
    const events = typeof event.getCoalescedEvents === 'function' ? event.getCoalescedEvents() : [event];
    for (const e of events.length ? events : [event]) {
      const pt = pointFrom(e);
      const pts = points.current;
      pts.push(pt);
      if (pts.length < 3) {
        const a = pts[0];
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(pt.x, pt.y);
        ctx.stroke();
        continue;
      }
      const p0 = pts[pts.length - 3];
      const p1 = pts[pts.length - 2];
      const p2 = pts[pts.length - 1];
      const mid1 = { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 };
      const mid2 = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
      ctx.beginPath();
      ctx.moveTo(mid1.x, mid1.y);
      ctx.quadraticCurveTo(p1.x, p1.y, mid2.x, mid2.y);
      ctx.stroke();
    }
  };

  const endStroke = (event) => {
    if (!drawing.current || (event && event.pointerId !== pointerId.current)) return;
    drawing.current = false;
    pointerId.current = null;
    strokeCount.current += 1;
    if (!hasInk) {
      setHasInk(true);
    }
    onChange?.(true);
  };

  const clear = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
    strokeCount.current = 0;
    points.current = [];
    setHasInk(false);
    onChange?.(false);
  }, [onChange]);

  useImperativeHandle(ref, () => ({
    isEmpty: () => strokeCount.current === 0,
    clear,
    /** Returns a PNG Blob of the signature (transparent background, dark ink). */
    toBlob: () =>
      new Promise((resolve, reject) => {
        const canvas = canvasRef.current;
        if (!canvas || strokeCount.current === 0) {
          reject(new Error('التوقيع فاضي.'));
          return;
        }
        canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('مش قادرين نحفظ التوقيع.'))), 'image/png');
      })
  }));

  return (
    <div className="stack-sm">
      <div
        ref={wrapperRef}
        className={`signature-pad ${invalid ? 'invalid' : ''} ${hasInk ? 'signed' : ''}`}
        data-testid="signature-pad"
      >
        <canvas
          ref={canvasRef}
          role="img"
          aria-label="لوحة توقيع السواق"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={endStroke}
          onPointerCancel={endStroke}
          onPointerLeave={(event) => {
            if (event.pointerType === 'mouse') endStroke(event);
          }}
          onContextMenu={(event) => event.preventDefault()}
        />
        <div className="signature-pad__line" />
        {!hasInk ? <div className="signature-pad__placeholder"><Icon name="pen" /> {placeholder}</div> : null}
      </div>
      <div className="row-between">
        <span className={`field-hint ${hasInk ? 'text-success' : ''}`}>{hasInk ? 'تم التوقيع' : 'التوقيع مطلوب'}</span>
        <button type="button" className="btn btn-outline btn-sm" onClick={clear} disabled={!hasInk}>
          <Icon name="eraser" size={16} /> امسح التوقيع
        </button>
      </div>
    </div>
  );
});

export default SignaturePad;
