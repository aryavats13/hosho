import { api } from '../api.js';
import { formatCurrency, formatDate, badge } from '../utils.js';

export async function renderReports(container, user) {
  container.innerHTML = `<div class="loading-spinner"><div class="spinner"></div></div>`;
  try {
    const tabs = buildTabs(user);
    container.innerHTML = `
      <div class="page-header"><h2>Reports & Analytics</h2></div>
      <div class="tabs" id="report-tabs">
        ${tabs.map((t, i) => `<div class="tab ${i === 0 ? 'active' : ''}" onclick="switchReportTab('${t.key}',this)">${t.label}</div>`).join('')}
      </div>
      <div id="report-content"></div>`;

    loadReportTab(tabs[0].key, document.getElementById('report-content'));
  } catch (e) {
    container.innerHTML = `<div class="alert alert-error">${e.message}</div>`;
  }
}

function buildTabs(user) {
  const base = [{ key: 'overview', label: 'Overview' }];
  if (['contract_manager', 'analyst', 'finance'].includes(user.role)) {
    base.push({ key: 'contracts', label: 'Contracts' });
    base.push({ key: 'financial', label: 'Financial' });
  }
  if (['contract_manager', 'analyst', 'account_manager'].includes(user.role)) {
    base.push({ key: 'performance', label: 'Performance' });
  }
  if (['contract_manager', 'analyst', 'finance'].includes(user.role)) {
    base.push({ key: 'sales', label: 'Sales' });
  }
  return base;
}

window.switchReportTab = (key, el) => {
  document.querySelectorAll('#report-tabs .tab').forEach(t => t.classList.remove('active'));
  el.classList.add('active');
  const content = document.getElementById('report-content');
  content.innerHTML = `<div class="loading-spinner"><div class="spinner"></div></div>`;
  loadReportTab(key, content);
};

async function loadReportTab(key, content) {
  try {
    if (key === 'overview') await renderOverview(content);
    else if (key === 'contracts') await renderContractsTab(content);
    else if (key === 'financial') await renderFinancialTab(content);
    else if (key === 'performance') await renderPerformanceTab(content);
    else if (key === 'sales') await renderSalesTab(content);
  } catch (e) {
    content.innerHTML = `<div class="alert alert-error">${e.message}</div>`;
  }
}

async function renderOverview(content) {
  const [summary, perf] = await Promise.all([api.getSummary(), api.getPerformanceReport()]);
  const s = summary.data;
  const kpis = perf.data.kpis;
  content.innerHTML = `
    <div class="stats-grid" style="margin-bottom:1.5rem">
      ${kpiCard('Total Contracts', s.total_contracts, 'blue')}
      ${kpiCard('Active Contracts', s.active_contracts, 'green')}
      ${kpiCard('Total Active Value', formatCurrency(s.total_active_value), 'green')}
      ${kpiCard('Expiring (30d)', s.expiring_30_days, s.expiring_30_days > 0 ? 'yellow' : 'green')}
      ${kpiCard('Renewal Rate', kpis.renewal_rate + '%', 'purple')}
      ${kpiCard('Avg Contract Value', formatCurrency(kpis.avg_contract_value), 'cyan')}
      ${kpiCard('Milestone Completion', kpis.on_time_milestone_rate + '%', 'blue')}
      ${kpiCard('Compliance Score', kpis.compliance_score + '%', 'green')}
    </div>
    <div class="grid-2">
      <div class="card">
        <div class="card-header"><span class="card-title">Contracts by Status</span></div>
        <div class="card-body"><div class="chart-container"><canvas id="rpt-status"></canvas></div></div>
      </div>
      <div class="card">
        <div class="card-header"><span class="card-title">Contracts by Risk Level</span></div>
        <div class="card-body"><div class="chart-container"><canvas id="rpt-risk"></canvas></div></div>
      </div>
    </div>`;
  setTimeout(async () => {
    const rep = await api.getContractsReport();
    const byStatus = rep.data.by_status || [];
    const byRisk = rep.data.by_risk || [];
    makeDonut('rpt-status', byStatus.map(r => r.status.replace(/_/g,' ')), byStatus.map(r => r.count),
      ['#10B981','#F59E0B','#6366F1','#EF4444','#64748B','#06B6D4']);
    makeDonut('rpt-risk', byRisk.map(r => r.risk_level), byRisk.map(r => r.count),
      ['#10B981','#F59E0B','#EF4444','#7C3AED']);
  }, 50);
}

async function renderContractsTab(content) {
  const { data } = await api.getContractsReport();
  const monthly = data.monthly || [];
  content.innerHTML = `
    <div class="card" style="margin-bottom:1rem">
      <div class="card-header"><span class="card-title">Monthly Contract Creation</span></div>
      <div class="card-body"><div class="chart-container"><canvas id="rpt-monthly"></canvas></div></div>
    </div>
    <div class="grid-2">
      <div class="card">
        <div class="card-header"><span class="card-title">By Type</span></div>
        <div class="table-wrapper">
          <table><thead><tr><th>Type</th><th>Count</th><th>Total Value</th></tr></thead>
          <tbody>${(data.by_type || []).map(r => `<tr><td>${r.type}</td><td>${r.count}</td><td>${formatCurrency(r.total_value)}</td></tr>`).join('')}</tbody></table>
        </div>
      </div>
      <div class="card">
        <div class="card-header"><span class="card-title">Recent Contracts</span></div>
        <div class="table-wrapper">
          <table><thead><tr><th>Title</th><th>Status</th><th>Value</th></tr></thead>
          <tbody>${(data.recent || []).map(r => `<tr><td>${r.title}</td><td>${badge(r.status)}</td><td>${formatCurrency(r.value)}</td></tr>`).join('')}</tbody></table>
        </div>
      </div>
    </div>`;
  setTimeout(() => {
    makeBar('rpt-monthly', monthly.map(r => r.month), monthly.map(r => r.count), 'Contracts Created', '#2563EB');
  }, 50);
}

async function renderFinancialTab(content) {
  const { data } = await api.getFinancialReport();
  const t = data.totals || {};
  content.innerHTML = `
    <div class="stats-grid" style="margin-bottom:1.5rem">
      ${kpiCard('Total Active Value', formatCurrency(t.active_value), 'green')}
      ${kpiCard('Total Invoiced', formatCurrency(t.invoiced_value), 'blue')}
      ${kpiCard('Pending Invoice', formatCurrency(t.pending_invoice), 'yellow')}
      ${kpiCard('Total Commission', formatCurrency(data.total_commission), 'purple')}
    </div>
    <div class="grid-2">
      <div class="card">
        <div class="card-header"><span class="card-title">Revenue by Customer</span></div>
        <div class="card-body"><div class="chart-container"><canvas id="rpt-cust"></canvas></div></div>
      </div>
      <div class="card">
        <div class="card-header"><span class="card-title">Payment Obligations</span></div>
        <div class="table-wrapper">
          <table><thead><tr><th>Contract</th><th>Value</th><th>Terms</th><th>Expires</th></tr></thead>
          <tbody>${(data.payment_obligations || []).map(c => `
            <tr><td>${c.title}</td><td>${formatCurrency(c.value)}</td>
            <td style="font-size:.8rem">${c.payment_terms || '—'}</td><td>${formatDate(c.end_date)}</td></tr>`).join('')}
          </tbody></table>
        </div>
      </div>
    </div>`;
  setTimeout(() => {
    const bc = data.by_customer || [];
    makeBar('rpt-cust', bc.map(r => r.name), bc.map(r => r.total_value), 'Contract Value ($)', '#10B981');
  }, 50);
}

async function renderPerformanceTab(content) {
  const { data } = await api.getPerformanceReport();
  content.innerHTML = `
    <div class="stats-grid" style="margin-bottom:1.5rem">
      ${kpiCard('Renewal Rate', data.kpis.renewal_rate + '%', 'blue')}
      ${kpiCard('Milestone Completion', data.kpis.on_time_milestone_rate + '%', 'green')}
      ${kpiCard('Avg Contract Value', formatCurrency(data.kpis.avg_contract_value), 'purple')}
      ${kpiCard('Compliance Score', data.kpis.compliance_score + '%', 'green')}
    </div>
    <div class="grid-2">
      <div class="card">
        <div class="card-header"><span class="card-title">Expiring Contracts (30 days)</span></div>
        <div class="table-wrapper">
          <table><thead><tr><th>Contract</th><th>Customer</th><th>Expires</th><th>Value</th></tr></thead>
          <tbody>${(data.expiring_contracts || []).map(c => `
            <tr><td>${c.title}</td><td>${c.customer_name}</td><td><strong style="color:var(--warning)">${formatDate(c.end_date)}</strong></td><td>${formatCurrency(c.value)}</td></tr>`).join('') || '<tr><td colspan="4" style="padding:.75rem;color:#94A3B8">None expiring</td></tr>'}
          </tbody></table>
        </div>
      </div>
      <div class="card">
        <div class="card-header"><span class="card-title">High/Medium Risk Contracts</span></div>
        <div class="table-wrapper">
          <table><thead><tr><th>Contract</th><th>Risk</th><th>Value</th></tr></thead>
          <tbody>${(data.high_risk_contracts || []).map(c => `
            <tr><td>${c.title}</td><td>${badge(c.risk_level)}</td><td>${formatCurrency(c.value)}</td></tr>`).join('') || '<tr><td colspan="3" style="padding:.75rem;color:#94A3B8">—</td></tr>'}
          </tbody></table>
        </div>
      </div>
    </div>`;
}

async function renderSalesTab(content) {
  const { data } = await api.getSalesReport();
  content.innerHTML = `
    <div class="card">
      <div class="card-header"><span class="card-title">Sales Representative Performance</span></div>
      <div class="card-body"><div class="chart-container"><canvas id="rpt-sales-bar"></canvas></div></div>
    </div>
    <div class="card" style="margin-top:1rem">
      <div class="table-wrapper">
        <table><thead><tr><th>Sales Rep</th><th>Contracts</th><th>Total Value</th><th>Commission Earned</th></tr></thead>
        <tbody>${(data.by_rep || []).map(r => `
          <tr><td><strong>${r.rep_name}</strong></td><td>${r.contracts}</td>
          <td>${formatCurrency(r.total_value)}</td><td>${formatCurrency(r.commission)}</td></tr>`).join('')}
        </tbody></table>
      </div>
    </div>`;
  setTimeout(() => {
    const reps = data.by_rep || [];
    makeBar('rpt-sales-bar', reps.map(r => r.rep_name), reps.map(r => r.total_value), 'Contract Value ($)', '#6366F1');
  }, 50);
}

function kpiCard(label, value, color) {
  const colors = { blue:'#EFF6FF', green:'#ECFDF5', yellow:'#FFFBEB', purple:'#F5F3FF', cyan:'#ECFEFF' };
  const textColors = { blue:'#1D4ED8', green:'#065F46', yellow:'#92400E', purple:'#5B21B6', cyan:'#164E63' };
  return `<div class="stat-card" style="border-top:3px solid ${textColors[color]}">
    <div class="stat-label">${label}</div>
    <div class="stat-value" style="font-size:1.4rem">${value}</div>
  </div>`;
}

function makeDonut(id, labels, data, colors) {
  const ctx = document.getElementById(id);
  if (!ctx) return;
  new Chart(ctx, {
    type: 'doughnut',
    data: { labels, datasets: [{ data, backgroundColor: colors, borderWidth: 2 }] },
    options: { plugins: { legend: { position: 'bottom', labels: { boxWidth: 12 } } }, cutout: '60%', maintainAspectRatio: false },
  });
}

function makeBar(id, labels, data, label, color) {
  const ctx = document.getElementById(id);
  if (!ctx) return;
  new Chart(ctx, {
    type: 'bar',
    data: { labels, datasets: [{ label, data, backgroundColor: color + 'CC', borderColor: color, borderWidth: 1, borderRadius: 4 }] },
    options: { plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true } }, maintainAspectRatio: false },
  });
}
