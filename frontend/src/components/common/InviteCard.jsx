import { useAsync } from '../../hooks/useAsync.js';
import { useToast } from '../../context/ToastContext.jsx';
import { api } from '../../services/api.js';
import Icon from './Icon.jsx';
import { inviteUrl, whatsappUrl } from '../../utils/invite.js';

const MESSAGE = {
  contractor: 'أنا بطلب مواد البناء من وصلة: بقارن أسعار كذا مورد وبدفع على اللي وصلني بس. سجّل من هنا:',
  supplier: 'أنا بعرض أسعاري على وصلة وبتجيلي طلبات من مقاولين. سجّل من هنا:',
  driver: 'أنا بشتغل توصيل مواد بناء مع وصلة. سجّل كسواق من هنا:'
};

/** The user's invite link, with copy and WhatsApp share, and how many joined with it. */
export default function InviteCard({ role }) {
  const toast = useToast();
  const { data } = useAsync(() => api.get('/auth/invite'), []);
  if (!data) return null;
  const url = inviteUrl(data.code);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success('اتنسخ اللينك.');
    } catch {
      toast.error('علّم على اللينك وانسخه بإيدك.');
    }
  };
  return (
    <section id="invite" className="card stack-sm invite-card" data-testid="invite-card">
      <h2 className="mb-0">
        <Icon name="users" /> اعزم زمايلك على وصلة
      </h2>
      <p className="muted mb-0">ابعت اللينك ده لأي مقاول أو مورد أو سواق تعرفه. لما يسجّل منه، بيتسجل إنه جه من عندك.</p>
      <p className="invite-link ltr" data-testid="invite-link">
        {url}
      </p>
      <div className="btn-group">
        <a className="btn btn-success" href={whatsappUrl(`${MESSAGE[role] || MESSAGE.contractor}\n${url}`)} target="_blank" rel="noopener noreferrer">
          <Icon name="send" size={18} /> ابعته على واتساب
        </a>
        <button type="button" className="btn btn-outline" onClick={copy}>
          <Icon name="clipboard" size={18} /> انسخ اللينك
        </button>
      </div>
      <p className="small mb-0">
        {data.invited
          ? `سجّل من لينكك ${data.invited.toLocaleString('ar-EG')}، اتفعّل منهم ${data.approved.toLocaleString('ar-EG')}.`
          : 'لسه محدش سجّل من لينكك.'}
      </p>
    </section>
  );
}
