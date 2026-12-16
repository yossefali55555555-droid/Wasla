import { useAsync } from '../../hooks/useAsync.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { reportService } from '../../services/reports.js';
import { Loading, ErrorState } from '../../components/common/Feedback.jsx';
import { usePeriod, PeriodPicker, Figures, Bars, ReportTable, ExcelButton, summarySheet, monthLabel, ORDER_COLUMNS } from '../../components/reports/ReportKit.jsx';

const MONTH_COLUMNS = [
  { header: 'الشهر', value: (r) => monthLabel(r.month), width: 18 },
  { header: 'الطلبات', key: 'orders', type: 'int' },
  { header: 'اتسلم', key: 'completed', type: 'int' },
  { header: 'قيمة المسلَّم', key: 'spent', type: 'money' },
  { header: 'في الطريق', key: 'committed', type: 'money' },
  { header: 'خصم العجز', key: 'shortage', type: 'money' },
  { header: 'مقاولين جداد', key: 'newContractors', type: 'int' },
  { header: 'موردين جداد', key: 'newSuppliers', type: 'int' }
];
const SUPPLIER_COLUMNS = [
  { header: 'المورد', key: 'name', width: 26 },
  { header: 'التقييم', key: 'rating', type: 'decimal' },
  { header: 'الطلبات', key: 'orders', type: 'int' },
  { header: 'اتسلم', key: 'completed', type: 'int' },
  { header: 'رفض', key: 'rejected', type: 'int' },
  { header: 'المبيعات', key: 'sales', type: 'money' },
  { header: 'خصم العجز', key: 'shortage', type: 'money' }
];
const CATEGORY_COLUMNS = [
  { header: 'القسم', key: 'name', width: 24 },
  { header: 'بنود اتسلمت', key: 'lines', type: 'int' },
  { header: 'المبيعات', key: 'sales', type: 'money' }
];
const ORDERS = [
  ...ORDER_COLUMNS.slice(0, 3),
  { header: 'المقاول', key: 'contractor', width: 22 },
  { header: 'المورد', key: 'supplier', width: 22 },
  ...ORDER_COLUMNS.slice(3)
];

/** Admin: the whole platform over a period. */
export default function AdminReports() {
  useDocumentTitle('تقارير المنصة');
  const period = usePeriod('year');
  const report = useAsync(() => reportService.admin(period.range), [JSON.stringify(period.range)]);
  const d = report.data;
  const pct = (v) => (v === null || v === undefined ? '—' : `${Math.round(v * 100).toLocaleString('ar-EG')}٪`);

  return (
    <div className="stack">
      <div className="report-head">
        <div>
          <h2 className="mb-0">تقارير المنصة</h2>
          <p className="muted mb-0">قيمة المسلَّم هي مجموع الفواتير النهائية للطلبات اللي اتسلمت في الفترة (حسب تاريخ الطلب).</p>
        </div>
        <div className="report-actions">
          <PeriodPicker period={period} />
          <ExcelButton
            title="تقرير المنصة"
            periodLabel={period.label}
            disabled={!d}
            filename={`wasla-platform-${period.range.from || 'all'}-${period.range.to || 'now'}.xlsx`}
            buildSheets={() => [
              summarySheet('البند', period.label, [
                ['قيمة المسلَّم', d.totals.spent],
                ['في الطريق', d.totals.committed],
                ['مستني الموردين', d.totals.waiting],
                ['عدد الطلبات', d.totals.orders, 'int'],
                ['اتسلم', d.totals.completed, 'int'],
                ['رفض المورد', d.totals.rejected, 'int'],
                ['ألغاها المقاول', d.totals.cancelled, 'int'],
                ['طلبات بعجز', d.totals.shortageOrders, 'int'],
                ['قيمة العجز', d.totals.shortage],
                ['متوسط الطلب', d.totals.averageOrder],
                ['مقاولين طلبوا', d.totals.activeContractors, 'int'],
                ['موردين جالهم طلبات', d.totals.activeSuppliers, 'int'],
                ['مقاولين جداد', d.totals.newContractors, 'int'],
                ['موردين جداد', d.totals.newSuppliers, 'int']
              ]),
              { name: 'الشهور', columns: MONTH_COLUMNS, rows: d.byMonth },
              { name: 'الموردين', columns: SUPPLIER_COLUMNS, rows: d.bySupplier },
              { name: 'الأقسام', columns: CATEGORY_COLUMNS, rows: d.byCategory },
              { name: 'الطلبات', columns: ORDERS, rows: d.orders }
            ]}
          />
        </div>
      </div>

      {report.loading && !d ? <Loading /> : null}
      {report.error ? <ErrorState error={report.error} onRetry={report.reload} /> : null}
      {d ? (
        <>
          <Figures
            items={[
              { label: 'قيمة المسلَّم', value: d.totals.spent, money: true, tone: 'main', hint: `${d.totals.completed.toLocaleString('ar-EG')} طلب اتسلم` },
              { label: 'الطلبات', value: d.totals.orders, hint: `${d.totals.activeContractors.toLocaleString('ar-EG')} مقاول و${d.totals.activeSuppliers.toLocaleString('ar-EG')} مورد` },
              { label: 'متوسط الطلب', value: d.totals.averageOrder, money: true },
              { label: 'نسبة العجز', value: d.totals.shortageOrders, hint: `${pct(d.totals.shortageRate)} من المسلَّم`, tone: d.totals.shortageOrders ? 'warn' : '' }
            ]}
          />

          <section className="card">
            <h2>كل شهر</h2>
            <Bars rows={d.byMonth} valueKey="spent" secondKey="committed" firstLabel="اتسلم" secondLabel="في الطريق" labelOf={(r) => monthLabel(r.month)} />
            <div className="mt-4">
              <ReportTable columns={MONTH_COLUMNS} rows={d.byMonth} testId="report-months" />
            </div>
          </section>

          <div className="grid two">
            <section className="card">
              <h2>الموردين</h2>
              <ReportTable columns={SUPPLIER_COLUMNS} rows={d.bySupplier} />
            </section>
            <section className="card">
              <h2>الأقسام</h2>
              <Bars rows={d.byCategory} valueKey="sales" labelOf={(r) => r.name} />
            </section>
          </div>

          <section className="card">
            <h2>الطلبات</h2>
            <ReportTable columns={ORDERS} rows={d.orders.slice(0, 50)} rowLink={(row) => `/orders/${row.id}`} />
            {d.orders.length > 50 ? <p className="xsmall muted mt-3 mb-0">بيظهر آخر ٥٠ طلب. ملف الـ Excel فيه كل الطلبات ({d.orders.length.toLocaleString('ar-EG')}).</p> : null}
          </section>
        </>
      ) : null}
    </div>
  );
}
