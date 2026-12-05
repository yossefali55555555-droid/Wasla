import { useCallback, useEffect, useRef, useState } from 'react';
import { orderService } from '../../services/orders.js';
import { useToast } from '../../context/ToastContext.jsx';
import { compressPhoto } from '../../utils/image.js';
import { uploadUrl } from '../../services/api.js';
import Icon from '../common/Icon.jsx';
import { Spinner } from '../common/Feedback.jsx';

const POLL_MS = 15000;
const timeFmt = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

/**
 * Messages between the contractor and the supplier inside one order.
 * Admins can read and reply. Nothing is edited or deleted, so the thread is
 * a record if there's ever a disagreement.
 */
export default function OrderChat({ orderId, counterpartLabel }) {
  const toast = useToast();
  const [messages, setMessages] = useState(null);
  const [error, setError] = useState('');
  const [text, setText] = useState('');
  const [image, setImage] = useState(null); // { file, preview }
  const [busy, setBusy] = useState(false);
  const listRef = useRef(null);
  const fileRef = useRef(null);
  const lastCount = useRef(0);

  const load = useCallback(async () => {
    try {
      const list = await orderService.messages(orderId);
      setMessages(list);
      setError('');
    } catch (err) {
      setError(err.message);
    }
  }, [orderId]);

  useEffect(() => {
    load();
    const tick = () => {
      if (document.visibilityState === 'visible') load();
    };
    const timer = setInterval(tick, POLL_MS);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [load]);

  // Keep the newest message in view when new ones arrive.
  useEffect(() => {
    if (!messages || !listRef.current) return;
    if (messages.length !== lastCount.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
      lastCount.current = messages.length;
    }
  }, [messages]);

  useEffect(() => () => image && URL.revokeObjectURL(image.preview), [image]);

  const pickImage = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const compressed = await compressPhoto(file);
      setImage({ file: compressed, preview: URL.createObjectURL(compressed) });
    } catch (err) {
      toast.error(err.message || 'مقدرناش نقرا الصورة.');
    }
  };

  const send = async (event) => {
    event.preventDefault();
    const body = text.trim();
    if (!body && !image) return;
    setBusy(true);
    try {
      const form = new FormData();
      form.append('body', body);
      if (image) form.append('image', image.file, 'message.jpg');
      const sent = await orderService.sendMessage(orderId, form);
      setMessages((list) => [...(list || []), sent]);
      setText('');
      setImage(null);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  const onKeyDown = (event) => {
    // Ctrl/Cmd + Enter sends; plain Enter makes a new line (better on phones).
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) send(event);
  };

  return (
    <section className="card order-chat" id="messages" aria-labelledby="chat-title" data-testid="order-chat">
      <div className="row-between">
        <h2 id="chat-title" className="mb-0">
          <Icon name="chat" size={20} /> الرسايل
        </h2>
        {counterpartLabel ? <span className="muted small">مع {counterpartLabel}</span> : null}
      </div>
      <p className="xsmall muted">
        الرسايل بتفضل متسجلة على الطلب ومينفعش تتعدّل أو تتمسح، والإدارة بتقدر تشوفها لو حصل خلاف.
      </p>

      <div className="chat-list" ref={listRef} aria-live="polite">
        {messages === null && !error ? <Spinner /> : null}
        {error ? <p className="text-danger small">{error}</p> : null}
        {messages && messages.length === 0 ? (
          <p className="muted small chat-empty">لسه مفيش رسايل. اسأل عن ميعاد التسليم، أو مكان التفريغ، أو أي تفاصيل للطلب.</p>
        ) : null}
        {(messages || []).map((m) => (
          <div key={m.id} className={`chat-msg ${m.mine ? 'mine' : ''} ${m.senderRole === 'admin' ? 'admin' : ''}`} data-testid="chat-message">
            {!m.mine ? <span className="chat-msg__who">{m.senderName}</span> : null}
            {m.body ? <p className="chat-msg__body">{m.body}</p> : null}
            {m.imageId ? (
              <a href={uploadUrl(m.imageId)} target="_blank" rel="noopener noreferrer" className="chat-msg__img">
                <img src={uploadUrl(m.imageId)} alt="صورة في الرسالة" loading="lazy" />
              </a>
            ) : null}
            <time className="chat-msg__time" dateTime={m.createdAt}>
              {timeFmt.format(new Date(m.createdAt))}
            </time>
          </div>
        ))}
      </div>

      <form className="chat-compose" onSubmit={send}>
        {image ? (
          <div className="chat-attach">
            <img src={image.preview} alt="الصورة اللي هتتبعت" />
            <button type="button" className="link-btn" onClick={() => setImage(null)}>
              شيل الصورة
            </button>
          </div>
        ) : null}
        <div className="chat-compose__row">
          <label htmlFor="chat-text" className="sr-only">
            اكتب رسالة
          </label>
          <textarea
            id="chat-text"
            className="textarea"
            rows={2}
            maxLength={1000}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="اكتب رسالتك…"
            data-testid="chat-input"
          />
          <input ref={fileRef} type="file" accept="image/*" className="sr-only" onChange={pickImage} aria-label="ابعت صورة" />
          <button type="button" className="btn btn-outline icon-only" onClick={() => fileRef.current?.click()} aria-label="ابعت صورة" disabled={busy}>
            <Icon name="camera" size={18} />
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy || (!text.trim() && !image)} data-testid="chat-send">
            {busy ? <Spinner small /> : <Icon name="send" size={18} />} ابعت
          </button>
        </div>
      </form>
    </section>
  );
}
