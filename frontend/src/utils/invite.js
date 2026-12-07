// Invite links: /anything?ref=CODE. The code is kept for 30 days so it still
// counts if the visitor signs up later.
const KEY = 'wasla-ref';
const TTL = 30 * 24 * 60 * 60 * 1000;

export function captureInviteCode(search) {
  try {
    const ref = new URLSearchParams(search).get('ref');
    if (ref && /^[A-Za-z0-9]{4,12}$/.test(ref)) localStorage.setItem(KEY, JSON.stringify({ code: ref.toUpperCase(), at: Date.now() }));
  } catch {
    /* storage off: the link still works on the same page */
  }
}

export function savedInviteCode() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (v && Date.now() - v.at < TTL) return v.code;
  } catch {
    /* ignore */
  }
  return null;
}

export function clearInviteCode() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

export const inviteUrl = (code) => `${window.location.origin}/register?ref=${code}`;
export const whatsappUrl = (text) => `https://wa.me/?text=${encodeURIComponent(text)}`;
