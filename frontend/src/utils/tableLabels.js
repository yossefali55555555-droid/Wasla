// On phones every data table is shown as stacked cards (see responsive.css):
// each cell needs its column name as a label. This keeps data-label on every
// <td> in sync with its table's header, for all tables, as pages render.
const TABLES = 'table.table, table.lines-table, table.report-table';

function label(table) {
  const heads = [...table.querySelectorAll('thead th')].map((th) => th.textContent.trim());
  if (!heads.length) return;
  table.querySelectorAll('tbody tr').forEach((tr) => {
    let col = 0;
    [...tr.children].forEach((cell) => {
      const name = heads[col] || '';
      if (cell.getAttribute('data-label') !== name) cell.setAttribute('data-label', name);
      col += Number(cell.getAttribute('colspan') || 1);
    });
  });
}

let queued = false;
function run() {
  queued = false;
  document.querySelectorAll(TABLES).forEach(label);
}

export function installTableLabels() {
  if (typeof window === 'undefined' || !('MutationObserver' in window)) return;
  const schedule = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(run);
  };
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true, characterData: true });
  schedule();
}
