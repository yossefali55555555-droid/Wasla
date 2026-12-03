import { useState } from 'react';
import { uploadUrl } from '../../services/api.js';

/**
 * Displays a private upload (signature / delivery photo). The request goes to
 * /api/uploads/:id on the same origin, so the session cookie authenticates it
 * and the server checks that the viewer belongs to the order.
 */
export default function SecureImage({ id, alt, thumb = false }) {
  const [failed, setFailed] = useState(false);
  if (!id) return null;
  const src = uploadUrl(id);
  return (
    <div className={`evidence-img ${thumb ? 'evidence-img--thumb' : ''}`}>
      {failed ? (
        <span className="muted small">مش قادرين نعرض الصورة.</span>
      ) : (
        <a href={src} target="_blank" rel="noopener noreferrer" aria-label={`فتح ${alt}`}>
          <img src={src} alt={alt} loading="lazy" onError={() => setFailed(true)} />
        </a>
      )}
    </div>
  );
}
