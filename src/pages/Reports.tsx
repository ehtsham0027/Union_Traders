import { useState } from "react";
import { ArrowDownToLine, CalendarDays, FileBarChart, TrendingUp } from "lucide-react";
import { SearchableSelect } from "../components/SearchableSelect";

export function Reports({ onToast }: { onToast: (message: string) => void }) {
  const [period, setPeriod] = useState("Last 30 days");
  return <div className="page-stack">
    <div className="page-title-row"><div><span className="eyebrow">BUSINESS INSIGHTS</span><h1>Reports & analytics</h1><p>A clear view of document activity and business performance.</p></div><button className="btn btn-outline" onClick={() => onToast("Report export will be connected to the backend.")}><ArrowDownToLine size={16}/> Export reports</button></div>
    <div className="report-filter panel"><div><CalendarDays size={17}/><span>Reporting period</span></div><div className="report-period-select"><SearchableSelect label="" value={period} options={["Last 30 days","This month","This quarter","This year"]} onChange={setPeriod}/></div></div>
    <div className="report-kpis"><div className="panel report-kpi"><span>Documents created</span><strong>130</strong><small><TrendingUp size={14}/> 11.4% vs. previous period</small></div><div className="panel report-kpi"><span>Quotation value</span><strong>Rs. 24.8M</strong><small><TrendingUp size={14}/> 8.2% vs. previous period</small></div><div className="panel report-kpi"><span>Average document value</span><strong>Rs. 184K</strong><small>Across selected firm</small></div></div>
    <div className="report-grid">
      <div className="panel report-chart"><div className="panel-heading"><div><h2>Document activity</h2><p>Created documents by month</p></div><span className="chart-legend"><i/> Documents</span></div><div className="bar-chart">{[42,60,52,76,64,88,72,94,80,68,90,100].map((v,i)=><div className="bar-col" key={i}><div className="bar-track"><i style={{height:`${v}%`}}/></div><span>{["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][i]}</span></div>)}</div></div>
      <div className="panel report-breakdown"><div className="panel-heading"><div><h2>Document mix</h2><p>By document type</p></div></div><div className="donut-wrap"><div className="donut"><div><strong>130</strong><span>Total</span></div></div><div className="donut-legend"><span><i className="blue"/>Invoices <b>36</b></span><span><i className="gold"/>Bills <b>48</b></span><span><i className="green"/>Delivery challans <b>27</b></span><span><i className="purple"/>Quotations <b>19</b></span></div></div></div>
    </div>
    <div className="panel report-note"><FileBarChart size={19}/><div><strong>Reports are preview data</strong><span>Connect the reporting endpoints to replace sample metrics with live, firm-scoped business data.</span></div></div>
  </div>;
}
