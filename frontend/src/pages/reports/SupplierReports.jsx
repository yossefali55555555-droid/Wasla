import { useAsync } from '../../hooks/useAsync.js';
import { useDocumentTitle } from '../../hooks/useDocumentTitle.js';
import { reportService } from '../../services/reports.js';
import { Loading, ErrorState } from '../../components/common/Feedback.jsx';
import { usePeriod, PeriodPicker, Figures, Bars, ReportTable, ExcelButton, summarySheet, monthLabel, ORDER_COLUMNS } from '../../components/reports/ReportKit.jsx';

const MONTH_COLUMNS = [
  { header: 'الشهر', value: (r) => monthLabel(r.month), width: 18 },
  { header: 'الطلبات', key: 'orders', type: 'int' },
  { header: 'اتسلم', key: 'completed', type: 'int' },
  { header: 'المبيعات', key: 'spent', type: 'money' },
  { header: 'في الطريق', key: 'committed', type: 'money' },
  { header: 'خصم العجز', key: 'shortage', type: 'money' },
  { header: 'مرفوض أو ملغي', key: 'rejected', type: 'int' }
];
const PRODUCT_COLUMNS = [
  { header: 'المنتج', key: 'itemName', width: 28 },
  { header: 'الوحدة', key: 'unit', width: 10 },
  { header: 'طلبات', key: 'orders', type: 'int' },
  { header: 'الكمية اللي اتسلمت', key: 'quantity', type: 'decimal' },
  { header: 'العجز', key: 'shortageQuantity', type: 'decimal' },
  { header: 'المبيعات', key: 'sales', type: 'money' }
];
const CONTRACTOR_COLUMNS = [
  { header: 'المقاول', key: 'name', width: 26 },
  { header: 'الطلبات', key: 'orders', type: 'int' },
  { header: 'اتسلم', key: 'completed', type: 'int' },
  { header: 'المبيعات', key: 'sales', type: 'money' }
];
const ORDERS = [...ORDER_COLUMNS.slice(0, 3), { header: 'المقاول', key: 'contractor', width: 22 }, ...ORDER_COLUMNS.slice(3)];

/** Supplier: sales per month, per product and per contractor. */
export default function SupplierReports() {
  useDocumentTitle('تقارير المبيعات');
  const period = usePeriod('year');
  const report = useAsync(() => reportService.supplier(period.range), [JSON.stringify(period.range)]);
  const d = report.data;

  return (
    <div className="container">
      <div className="page-header report-head">
        <div>
          <h1>تقارير المبيعات</h1>
          <p>مبيعاتك على وصلة كل شهر، وأكتر المنتجات والمقاولين. المبيعات هي الفواتير النهائية بعد خصم أي عجز.</p>
        </div>
        <div className="report-actions">
          <PeriodPicker period={period} />
          <ExcelButton
            title="تقرير المبيعات"
            periodLabel={period.label}
            disabled={!d}
            filename={`wasla-sales-${period.range.from || 'all'}-${period.range.to || 'now'}.xlsx`}
            buildSheets={() => [
              summarySheet('البند', period.label, [
                ['المبيعات (اتسلم)', d.totals.spent],
                ['طلبات متأكدة في الطريق', d.totals.committed],
                ['طلبات مستنية ردّك', d.totals.waiting],
                ['خصم العجز', d.totals.shortage],
                ['عدد الطلبات', d.totals.orders, 'int'],
                ['اتسلم', d.totals.completed, 'int'],
                ['رفضتها', d.totals.rejected, 'int'],
                ['المقاول لغاها', d.totals.cancelled, 'int'],
                ['متوسط الطلب', d.totals.averageOrder]
              ]),
              { name: 'الشهور', columns: MONTH_COLUMNS, rows: d.byMonth },
              { name: 'المنتجات', columns: PRODUCT_COLUMNS, rows: d.byProduct },
              { name: 'المقاولين', columns: CONTRACTOR_COLUMNS, rows: d.byContractor },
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
              { label: 'المبيعات', value: d.totals.spent, money: true, tone: 'main', hint: `${d.totals.completed.toLocaleString('ar-EG')} طلب اتسلم` },
              { label: 'في الطريق', value: d.totals.committed, money: true, hint: 'متأكدة ولسه متسلمتش' },
              { label: 'متوسط الطلب', value: d.totals.averageOrder, money: true },
              { label: 'خصم العجز', value: d.totals.shortage, money: true, tone: d.totals.shortage ? 'warn' : '' }
            ]}
          />

          <section className="card">
            <h2>المبيعات كل شهر</h2>
            <Bars rows={d.byMonth} valueKey="spent" labelOf={(r) => monthLabel(r.month)} />
            <div className="mt-4">
              <ReportTable columns={MONTH_COLUMNS} rows={d.byMonth} testId="report-months" />
            </div>
          </section>

          <section className="card">
            <h2>أكتر المنتجات مبيعًا</h2>
            <ReportTable columns={PRODUCT_COLUMNS} rows={d.byProduct} />
          </section>

          <section className="card">
            <h2>المقاولين</h2>
            <ReportTable columns={CONTRACTOR_COLUMNS} rows={d.byContractor} />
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
