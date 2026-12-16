import { useAsync } from '../../hooks/useAsync.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { reportService } from '../../services/reports.js';
import { Loading, ErrorState } from '../../components/common/Feedback.jsx';
import { usePeriod, PeriodPicker, Figures, Bars, ReportTable, ExcelButton, summarySheet, monthLabel, ORDER_COLUMNS } from '../../components/reports/ReportKit.jsx';

const SITE_COLUMNS = [
  { header: 'الموقع', key: 'name', width: 26 },
  { header: 'الطلبات', key: 'orders', type: 'int' },
  { header: 'اتسلم', key: 'completed', type: 'int' },
  { header: 'المصروف', key: 'spent', type: 'money' },
  { header: 'متأكد ولسه متسلمش', key: 'committed', type: 'money' },
  { header: 'مستني المورد', key: 'waiting', type: 'money' },
  { header: 'خصم العجز', key: 'shortage', type: 'money' },
  { header: 'آخر طلب', key: 'lastOrderAt', type: 'date' }
];
const SUPPLIER_COLUMNS = [
  { header: 'المورد', key: 'name', width: 26 },
  { header: 'الطلبات', key: 'orders', type: 'int' },
  { header: 'المصروف', key: 'spent', type: 'money' },
  { header: 'خصم العجز', key: 'shortage', type: 'money' }
];
const MONTH_COLUMNS = [
  { header: 'الشهر', value: (r) => monthLabel(r.month), width: 18 },
  { header: 'الطلبات', key: 'orders', type: 'int' },
  { header: 'اتسلم', key: 'completed', type: 'int' },
  { header: 'المصروف', key: 'spent', type: 'money' },
  { header: 'متأكد ولسه متسلمش', key: 'committed', type: 'money' }
];
const ORDERS = [...ORDER_COLUMNS.slice(0, 3), { header: 'الموقع', key: 'site', width: 20 }, { header: 'المورد', key: 'supplier', width: 22 }, ...ORDER_COLUMNS.slice(3)];

/** Contractor: what each project cost, by supplier and by month. */
export default function ContractorReports() {
  useDocumentTitle('تقاريري');
  const period = usePeriod('year');
  const report = useAsync(() => reportService.contractor(period.range), [JSON.stringify(period.range)]);
  const d = report.data;

  return (
    <div className="container">
      <div className="page-header report-head">
        <div>
          <h1>تقاريري</h1>
          <p>صرفت كام على كل مشروع، ومن مين، وفي أنهي شهر. المصروف هو الفواتير النهائية للطلبات اللي اتسلمت.</p>
        </div>
        <div className="report-actions">
          <PeriodPicker period={period} />
          <ExcelButton
            title="تقرير المشتريات"
            periodLabel={period.label}
            disabled={!d}
            filename={`wasla-projects-${period.range.from || 'all'}-${period.range.to || 'now'}.xlsx`}
            buildSheets={() => [
              summarySheet('البند', period.label, [
                ['المصروف (اتسلم)', d.totals.spent],
                ['متأكد ولسه متسلمش', d.totals.committed],
                ['مستني الموردين', d.totals.waiting],
                ['خصم العجز', d.totals.shortage],
                ['عدد الطلبات', d.totals.orders, 'int'],
                ['اتسلم', d.totals.completed, 'int'],
                ['ملغي أو مرفوض', d.totals.cancelled + d.totals.rejected, 'int']
              ]),
              { name: 'المشاريع', columns: SITE_COLUMNS, rows: d.bySite },
              { name: 'الموردين', columns: SUPPLIER_COLUMNS, rows: d.bySupplier },
              { name: 'الشهور', columns: MONTH_COLUMNS, rows: d.byMonth },
              { name: 'الطلبات', columns: ORDERS, rows: d.orders }
            ]}
          />
        </div>
      </div>

      {report.loading && !d ? <Loading /> : null}
      {report.error ? <ErrorState error={report.error} onRetry={report.reload} /> : null}
      {d ? (
        <div className="stack">
          <Figures
            items={[
              { label: 'المصروف', value: d.totals.spent, money: true, tone: 'main', hint: `${d.totals.completed.toLocaleString('ar-EG')} طلب اتسلم` },
              { label: 'متأكد ولسه متسلمش', value: d.totals.committed, money: true },
              { label: 'مستني الموردين', value: d.totals.waiting, money: true },
              { label: 'وفّرت من العجز', value: d.totals.shortage, money: true, hint: 'اتخصم من الفواتير' }
            ]}
          />

          <section className="card">
            <h2>المصروف على كل مشروع</h2>
            <Bars rows={d.bySite} valueKey="spent" secondKey="committed" firstLabel="اتسلم" secondLabel="متأكد ولسه متسلمش" labelOf={(r) => r.name} />
            <div className="mt-4">
              <ReportTable columns={SITE_COLUMNS} rows={d.bySite} testId="report-sites" />
            </div>
            <p className="xsmall muted mt-3 mb-0">
              الطلبات اللي اختارت فيها موقع من «مواقع مشاريعي» بتتحسب عليه. والطلبات القديمة بتتحسب على أقرب موقع محفوظ في حدود نص كيلو.
            </p>
          </section>

          <section className="card">
            <h2>كل شهر</h2>
            <Bars rows={d.byMonth} valueKey="spent" labelOf={(r) => monthLabel(r.month)} />
          </section>

          <section className="card">
            <h2>الموردين</h2>
            <ReportTable columns={SUPPLIER_COLUMNS} rows={d.bySupplier} />
          </section>

          <section className="card">
            <h2>الطلبات</h2>
            <ReportTable columns={ORDERS} rows={d.orders.slice(0, 50)} rowLink={(row) => `/orders/${row.id}`} />
            {d.orders.length > 50 ? <p className="xsmall muted mt-3 mb-0">بيظهر آخر ٥٠ طلب. ملف الـ Excel فيه كل الطلبات ({d.orders.length.toLocaleString('ar-EG')}).</p> : null}
          </section>
        </div>
      ) : null}
    </div>
  );
}
