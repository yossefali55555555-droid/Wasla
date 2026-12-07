/** "Founding supplier" badge, set by the admin for the first suppliers who joined. */
export default function FounderBadge({ show, compact = false }) {
  if (!show) return null;
  return (
    <span className="founder-badge" title="من أوائل الموردين اللي انضموا لوصلة" data-testid="founder-badge">
      <span aria-hidden="true">🏅</span> {compact ? 'مؤسس' : 'مورد مؤسس'}
    </span>
  );
}
