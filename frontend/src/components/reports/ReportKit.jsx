import { useCountUp } from '../../hooks/useCountUp.js';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Icon from '../common/Icon.jsx';
import { Spinner } from '../common/Feedback.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { formatQty } from '../../utils/format.js';
import { xlsxBlob } from '../../utils/xlsx.js';
import { downloadBlob } from '../../utils/pdf.js';
import Money from '../common/Money.jsx';

/** Shared building blocks for the contractor, supplier and admin reports. */

const cairoDay = (date = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(date);

function presetRange(preset) {
  const today = cairoDay();
  const [y, m] = today.split('-').map(Number);
  const first = (yy, mm) => new Date(Date.UTC(yy, mm - 1, 1)).toISOString().slice(0, 10);
  switch (preset) {
    case 'month':
      return { from: first(y, m), to: today };
    case 'lastMonth': {
      const start = new Date(Date.UTC(y, m - 2, 1));
      const end = new Date(Date.UTC(y, m - 1, 0));
      return { from: start.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10) };
    }
    case 'quarter':
      return { from: new Date(Date.UTC(y, m - 3, 1)).toISOString().slice(0, 10), to: today };
    case 'year':
      return { from: `${y}-01-01`, to: today };
    default:
      return {};
  }
}

export const PRESETS = [
  { id: 'month', label: 'الشهر ده' },
  { id: 'lastMonth', label: 'الشهر اللي فات' },
  { id: 'quarter', label: 'آخر ٣ شهور' },
  { id: 'year', label: 'السنة دي' },
  { id: 'all', label: 'كل الوقت' },
  { id: 'custom', label: 'فترة محددة' }
];

export function usePeriod(initial = 'year') {
  const [preset, setPreset] = useState(initial);
  const [custom, setCustom] = useState(() => presetRange('month'));
  const range = preset === 'custom' ? custom : presetRange(preset);
  const label =
    preset === 'custom'
      ? `من ${custom.from || '…'} لـ ${custom.to || '…'}`
      : PRESETS.find((p) => p.id === preset)?.label || '';
  return { preset, setPreset, custom, setCustom, range, label };
}

export function PeriodPicker({ period }) {
  return (
    <div className="period-picker">
      <div className="field mb-0">
        <label htmlFor="report-period">الفترة</label>
        <select id="report-period" className="select" value={period.preset} onChange={(e) => period.setPreset(e.target.value)} data-testid="report-period">
          {PRESETS.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
      </div>
      {period.preset === 'custom' ? (
        <>
          <div className="field mb-0">
            <label htmlFor="report-from">من</label>
            <input
              id="report-from"
              type="date"
              className="input"
              value={period.custom.from || ''}
              max={period.custom.to || undefined}
              onChange={(e) => period.setCustom((c) => ({ ...c, from: e.target.value }))}
            />
          </div>
          <div className="field mb-0">
            <label htmlFor="report-to">لـ</label>
            <input
              id="report-to"
              type="date"
              className="input"
              value={period.custom.to || ''}
              min={period.custom.from || undefined}
              onChange={(e) => period.setCustom((c) => ({ ...c, to: e.target.value }))}
            />
          </div>
        </>
      ) : null}
    </div>
  );
}

export function monthLabel(key) {
  const [y, m] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString('ar-EG', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

/** Big figures in one row. items: [{ label, value, money?, tone?, hint? }] */
function FigureValue({ value, money }) {
  const shown = useCountUp(value);
  return money ? <Money value={shown} /> : formatQty(shown);
}

export function Figures({ items }) {
  return (
    <div className="report-figures">
      {items.map((item) => (
        <div key={item.label} className={`report-figure ${item.tone || ''}`} title={item.hint || undefined}>
          <span className="report-figure__label">{item.label}</span>
          <span className="report-figure__value">
            <FigureValue value={item.value} money={item.money} />
          </span>
          {item.hint ? <span className="report-figure__hint">{item.hint}</span> : null}
        </div>
      ))}
    </div>
  );
}

/** Horizontal bars per month (or any label), drawn as HTML rows. */
export function Bars({ rows, valueKey, labelOf, money = true, secondKey, secondLabel, firstLabel }) {
  const max = Math.max(1, ...rows.map((r) => (r[valueKey] || 0) + (secondKey ? r[secondKey] || 0 : 0)));
  if (!rows.length) return <p className="muted mb-0">مفيش بيانات في الفترة دي.</p>;
  return (
    <div className="report-bars">
      {secondKey ? (
        <div className="report-legend small">
          <span>
            <i className="dot dot-a" /> {firstLabel}
          </span>
          <span>
            <i className="dot dot-b" /> {secondLabel}
          </span>
        </div>
      ) : null}
      {rows.map((r) => {
        const a = r[valueKey] || 0;
        const b = secondKey ? r[secondKey] || 0 : 0;
        return (
          <div className="report-bar" key={labelOf(r)}>
            <span className="report-bar__label">{labelOf(r)}</span>
            <span className="report-bar__track">
              <span className="report-bar__fill" style={{ width: `${(a / max) * 100}%` }} />
              {secondKey ? <span className="report-bar__fill report-bar__fill--b" style={{ width: `${(b / max) * 100}%` }} /> : null}
            </span>
            <span className="report-bar__value">{money ? <Money value={a + b} /> : formatQty(a + b)}</span>
          </div>
        );
      })}
    </div>
  );
}

/** Table with right-aligned figures. columns: [{ header, key | value(row), type }] */
export function ReportTable({ columns, rows, empty = 'مفيش بيانات في الفترة دي.', testId, rowLink }) {
  const navigate = useNavigate();
  if (!rows.length) return <p className="muted mb-0">{empty}</p>;
  const show = (c, row) => {
    const v = typeof c.value === 'function' ? c.value(row) : row[c.key];
    if (c.type === 'money') return <Money value={v} />;
    if (c.type === 'int' || c.type === 'decimal') return formatQty(v);
    if (c.type === 'percent') return v === null || v === undefined ? '—' : `${formatQty(Math.round(v * 100))}٪`;
    if (c.type === 'date') return v ? new Date(v).toLocaleDateString('ar-EG', { timeZone: 'Africa/Cairo' }) : '—';
    return v || '—';
  };
  return (
    <div className="table-wrap">
      <table className="table report-table" data-testid={testId}>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.header} className={c.type && c.type !== 'text' ? 'num' : ''}>
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr
              key={row.id || row.siteId || row.name || row.itemName || row.month || i}
              className={rowLink ? 'row-link' : undefined}
              onClick={rowLink ? () => navigate(rowLink(row)) : undefined}
            >
              {columns.map((c) => (
                <td key={c.header} className={c.type && c.type !== 'text' ? 'num' : ''}>
                  {show(c, row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Downloads the report as an .xlsx workbook. */
export function ExcelButton({ filename, buildSheets, disabled, title = 'تقرير وصلة', periodLabel = '' }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = () => {
    setBusy(true);
    try {
      const made = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', dateStyle: 'long', timeStyle: 'short' }).format(new Date());
      const subtitle = [periodLabel && `الفترة: ${periodLabel}`, `اتعمل ${made}`].filter(Boolean).join('، ');
      const sheets = buildSheets().map((sh) => ({ ...sh, report: { title: `وصلة، ${title}: ${sh.name}`, subtitle } }));
      downloadBlob(xlsxBlob(sheets), filename);
      toast.success('اتنزّل ملف الـ Excel.');
    } catch (err) {
      toast.error('مقدرناش نعمل ملف الـ Excel. جرّب تاني.');
      // eslint-disable-next-line no-console
      console.error(err);
    } finally {
      setBusy(false);
    }
  };
  return (
    <button type="button" className="btn btn-cta" onClick={run} disabled={disabled || busy} data-testid="report-excel">
      {busy ? <Spinner small /> : <Icon name="download" size={18} />} نزّل Excel
    </button>
  );
}

/**
 * Excel sheet of key/value totals. Each pair is [label, value, type?];
 * type is 'money' (default) or 'int' for counts.
 */
export function summarySheet(title, periodLabel, pairs) {
  return {
    name: 'ملخص',
    totals: false,
    columns: [
      { header: title, key: 'label', width: 32, label: true },
      { header: periodLabel || 'القيمة', key: 'value', type: (row) => row.type, width: 24 }
    ],
    rows: pairs.map(([label, value, type = 'money']) => ({ label, value, type }))
  };
}

export const ORDER_COLUMNS = [
  { header: 'التاريخ', key: 'createdAt', type: 'date' },
  { header: 'رقم الطلب', key: 'number', width: 14 },
  { header: 'الحالة', key: 'statusLabel', width: 14 },
  { header: 'المنتجات', key: 'items', width: 46 },
  { header: 'إجمالي الطلب', key: 'originalTotal', type: 'money' },
  { header: 'الفاتورة النهائية', key: 'finalInvoice', type: 'money' },
  { header: 'خصم العجز', key: 'shortageAmount', type: 'money' }
];
