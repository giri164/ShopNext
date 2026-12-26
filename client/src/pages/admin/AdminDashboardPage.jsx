/**
 * Admin dashboard: today's sales, orders to fulfil, COD to collect, messages and returns to review, a sales trend, top products and revenue by category for a date range.
 */
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AlertCircle, Banknote, DollarSign, Inbox, Mail, PackageCheck, ShoppingBag, TriangleAlert, Truck, Undo2, Users } from "lucide-react";
import api from "../../api/axios";
import { formatPrice, getErrorMessage } from "../../utils/helpers";

function MetricCard({ icon: Icon, label, value, accent }) {
  return (
    <article className="admin-stat">
      <span className={`admin-stat-icon ${accent}`}><Icon size={20}/></span>
      <div><p>{label}</p><strong>{value}</strong></div>
    </article>
  );
}

function MiniLineChart({ data }) {
  if (!data.length) return <div className="admin-empty-chart">No sales in this date range</div>;
  const width = 720;
  const height = 220;
  const max = Math.max(...data.map((item) => Number(item.sales || 0)), 1);
  const points = data.map((item, index) => {
    const x = data.length === 1 ? width / 2 : index * (width / (data.length - 1));
    const y = height - (Number(item.sales || 0) / max) * (height - 24);
    return `${x},${y}`;
  }).join(" ");
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="admin-chart" role="img" aria-label="Sales trend chart" preserveAspectRatio="none">
      <defs><linearGradient id="salesFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" style={{stopColor:"rgb(var(--b-500))"}} stopOpacity=".25"/><stop offset="100%" style={{stopColor:"rgb(var(--b-500))"}} stopOpacity="0"/></linearGradient></defs>
      <polyline points={`0,${height} ${points} ${width},${height}`} fill="url(#salesFill)" stroke="none"/>
      <polyline points={points} fill="none" style={{stroke:"rgb(var(--b-600))"}} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/>
      {data.map((item, index) => {
        const [x, y] = points.split(" ")[index].split(",");
        return <circle key={item._id} cx={x} cy={y} r="4" style={{fill:"rgb(var(--surface))",stroke:"rgb(var(--b-600))"}} strokeWidth="3"><title>{item._id}: {formatPrice(item.sales)}</title></circle>;
      })}
    </svg>
  );
}

export default function AdminDashboardPage() {
  const [range, setRange] = useState("30d");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = start && end ? { start, end } : { period: range };
      const response = await api.get("/api/admin/analytics", { params });
      setData(response.data);
    } catch (err) {
      setError(getErrorMessage(err, "Couldn't load analytics."));
    } finally {
      setLoading(false);
    }
  }, [start, end, range]);

  useEffect(() => { load(); }, [load]);

  return (
    <>
      <div className="admin-page-header">
        <div><p className="admin-eyebrow">Overview</p><h1>Sales dashboard</h1></div>
        <div className="admin-range">
          <select aria-label="Date range" value={range} disabled={Boolean(start || end)} onChange={(e) => setRange(e.target.value)}>
            <option value="daily">Today</option><option value="weekly">Last 7 days</option><option value="30d">Last 30 days</option><option value="monthly">This month</option>
          </select>
          <input aria-label="Start date" type="date" value={start} onChange={(e) => setStart(e.target.value)} />
          <input aria-label="End date" type="date" value={end} onChange={(e) => setEnd(e.target.value)} />
          <button type="button" className="primary" onClick={load}>Apply</button>
        </div>
      </div>

      {error && <p role="alert" className="admin-alert"><AlertCircle size={18}/>{error} <button type="button" onClick={load}>Retry</button></p>}
      {loading ? <div className="admin-skeleton-grid">{[1,2,3,4].map(n => <div key={n}/>)}</div> : data && (
        <>
          {data.overview && (
            <>
              <div className="admin-stats">
                <MetricCard icon={DollarSign} label="Today's sales" value={formatPrice(data.overview.today.sales)} accent="indigo"/>
                <MetricCard icon={Truck} label="Orders to fulfil" value={data.overview.toFulfil} accent="amber"/>
                <MetricCard icon={Banknote} label={`COD to collect (${data.overview.codPending.orders})`} value={formatPrice(data.overview.codPending.amount)} accent="green"/>
                <MetricCard icon={ShoppingBag} label="Orders today" value={data.overview.today.orders} accent="sky"/>
              </div>
              <div className="admin-two-column">
                <section className="admin-panel">
                  <div className="admin-panel-title"><div><p>Needs attention</p><h2>Inbox and stock</h2></div></div>
                  <div className="admin-attention">
                    <Link to="/admin/inbox"><Inbox size={18}/><span><b>{data.overview.unreadMessages}</b> unread {data.overview.unreadMessages === 1 ? "message" : "messages"}</span></Link>
                    <Link to="/admin/subscribers"><Mail size={18}/><span><b>{data.overview.subscribers}</b> newsletter {data.overview.subscribers === 1 ? "subscriber" : "subscribers"}</span></Link>
                    <Link to="/admin/orders"><Truck size={18}/><span><b>{data.overview.toFulfil}</b> paid orders waiting to ship</span></Link>
                    <Link to="/admin/orders"><Undo2 size={18}/><span><b>{data.overview.returnsPending || 0}</b> {data.overview.returnsPending === 1 ? "return" : "returns"} to review</span></Link>
                  </div>
                  {data.overview.lowStock.length > 0 && (
                    <div className="admin-lowstock">
                      <p><TriangleAlert size={15}/> Running low</p>
                      <ul>{data.overview.lowStock.map((item) => <li key={item._id}><span>{item.name}</span><b>{item.stock} left</b></li>)}</ul>
                    </div>
                  )}
                </section>
                <section className="admin-panel">
                  <div className="admin-panel-title"><div><p>Payments</p><h2>Payment mix</h2></div></div>
                  {data.overview.paymentMix.length ? (
                    <div className="admin-category-bars">{data.overview.paymentMix.map((row) => {
                      const max = Math.max(...data.overview.paymentMix.map((r) => Number(r.value || 0)), 1);
                      return <div key={row.method}><div><strong>{row.method}</strong><b>{formatPrice(row.value)} · {row.orders} {row.orders === 1 ? "order" : "orders"}</b></div><span><i style={{ width: `${Math.max(3, row.value / max * 100)}%` }}/></span></div>;
                    })}</div>
                  ) : <p className="admin-empty">No paid orders in this range.</p>}
                </section>
              </div>
            </>
          )}
          <div className="admin-stats">
            <MetricCard icon={DollarSign} label="Total sales" value={formatPrice(data.metrics.totalSales)} accent="indigo"/>
            <MetricCard icon={ShoppingBag} label="Paid/fulfilled orders" value={data.metrics.totalOrders} accent="green"/>
            <MetricCard icon={PackageCheck} label="Average order value" value={formatPrice(data.metrics.averageOrderValue)} accent="amber"/>
            <MetricCard icon={Users} label="Customers" value={data.metrics.totalCustomers} accent="sky"/>
          </div>

          <section className="admin-panel">
            <div className="admin-panel-title"><div><p>Revenue</p><h2>Sales trend</h2></div><strong>{formatPrice(data.metrics.totalSales)}</strong></div>
            <MiniLineChart data={data.trend}/>
          </section>

          <div className="admin-two-column">
            <section className="admin-panel">
              <div className="admin-panel-title"><div><p>Products</p><h2>Top sellers</h2></div></div>
              {data.topProducts.length ? <div className="admin-ranked">{data.topProducts.map((item, index) => (
                <div key={String(item._id)}><span>{index + 1}</span><div><strong>{item.name}</strong><small>{item.quantity} units sold</small></div><b>{formatPrice(item.revenue)}</b></div>
              ))}</div> : <p className="admin-empty">No paid or fulfilled product sales.</p>}
            </section>
            <section className="admin-panel">
              <div className="admin-panel-title"><div><p>Categories</p><h2>Category performance</h2></div></div>
              {data.categories.length ? <div className="admin-category-bars">{data.categories.map((item) => {
                const max = Math.max(...data.categories.map((row) => Number(row.revenue || 0)), 1);
                return <div key={item._id}><div><strong>{item._id}</strong><b>{formatPrice(item.revenue)}</b></div><span><i style={{ width: `${Math.max(3, item.revenue / max * 100)}%` }}/></span></div>;
              })}</div> : <p className="admin-empty">No category sales.</p>}
            </section>
          </div>
        </>
      )}
    </>
  );
}
