import { api } from '../api.js';
import { formatCurrency, formatDate, badge, daysUntil } from '../utils.js';

export async function renderDashboard(container, user) {
  container.innerHTML = `<div class="loading-spinner"><div class="spinner"></div></div>`;
  try {
    const [summary, perf] = await Promise.all([api.getSummary(), api.getPerformanceReport()]);
    const s = summary.data;
    const p = perf.data;

    let roleCards = '';
    let roleSection = '';

    if (user.role === 'contract_manager') {
      roleCards = managerCards(s, p);
      roleSection = await managerSection(p);
    } else if (user.role === 'sales_rep') {
      roleCards = await salesCards(user);
      roleSection = await salesSection(user);
    } else if (user.role === 'legal') {
      roleCards = legalCards(s, p);
      roleSection = await legalSection();
    } else if (user.role === 'finance') {
      const fin = await api.getFinancialReport();
      roleCards = financeCards(fin.data);
      roleSection = financeSection(fin.data);
    } else if (user.role === 'account_manager') {
      roleCards = accountCards(s, p);
      roleSection = accountSection(p);
    } else if (user.role === 'analyst') {
      roleCards = analystCards(p.kpis, s);
      roleSection = await analystSection();
    }

    container.innerHTML = `
      <div class="page-header"><h2>Welcome back, ${user.full_name.split(' ')[0]}</h2></div>
      <div class="stats-grid">${roleCards}</div>
      ${roleSection}
    `;
    attachDashboardCharts(user, s);
  } catch (e) {
    container.innerHTML = `<div class="alert alert-error">${e.message}</div>`;
  }
}

function statCard(label, value, sub, iconClass, iconSvg) {
  return `
    <div class="stat-card">
      <div class="stat-icon ${iconClass}">${iconSvg}</div>
      <div class="stat-label">${label}</div>
      <div class="stat-value">${value}</div>
      ${sub ? `<div class="stat-sub">${sub}</div>` : ''}
    </div>`;
}

function managerCards(s, p) {
  return [
    statCard('Total Contracts', s.total_contracts, `${s.active_contracts} active`, 'blue', fileIcon()),
    statCard('Expiring in 30 Days', s.expiring_30_days, 'Renewal action needed', s.expiring_30_days > 0 ? 'yellow' : 'green', clockIcon()),
    statCard('Pending Approval', s.pending_approval, 'Awaiting legal review', s.pending_approval > 0 ? 'yellow' : 'blue', checkIcon()),
    statCard('Active Contract Value', formatCurrency(s.total_active_value), `${s.total_customers} customers`, 'green', dollarIcon()),
    statCard('High Risk Contracts', s.high_risk_contracts, 'Require attention', s.high_risk_contracts > 0 ? 'red' : 'green', alertIcon()),
    statCard('Approved Templates', s.approved_templates, `${s.clause_library} clauses`, 'purple', templateIcon()),
  ].join('');
}

async function managerSection(p) {
  const contracts = await api.getContracts({ limit: 8 });
  const rows = contracts.data.map(c => `
    <tr onclick="navigateTo('contracts')" style="cursor:pointer">
      <td><strong>${c.title}</strong></td>
      <td>${c.customer_name || '—'}</td>
      <td>${badge(c.status)}</td>
      <td>${formatCurrency(c.value)}</td>
      <td>${formatDate(c.end_date)}</td>
      <td>${badge(c.risk_level)}</td>
    </tr>`).join('');
  return `
    <div class="card">
      <div class="card-header"><span class="card-title">Recent Contracts</span>
        <button class="btn btn-sm btn-primary" onclick="navigateTo('contracts')">View All</button></div>
      <div class="table-wrapper">
        <table><thead><tr><th>Title</th><th>Customer</th><th>Status</th><th>Value</th><th>End Date</th><th>Risk</th></tr></thead>
        <tbody>${rows || '<tr><td colspan="6" class="empty-state"><p>No contracts yet</p></td></tr>'}</tbody></table>
      </div>
    </div>`;
}

async function salesCards(user) {
  const contracts = await api.getContracts({ limit: 100 });
  const mine = contracts.data;
  const activeVal = mine.filter(c => c.status === 'active').reduce((a, c) => a + (c.value || 0), 0);
  const commission = mine.reduce((a, c) => a + ((c.value || 0) * (c.commission_rate || 0) / 100), 0);
  const expiring = mine.filter(c => c.status === 'active' && daysUntil(c.end_date) !== null && daysUntil(c.end_date) <= 30).length;
  return [
    statCard('My Contracts', mine.length, `${mine.filter(c=>c.status==='active').length} active`, 'blue', fileIcon()),
    statCard('Active Contract Value', formatCurrency(activeVal), 'Total portfolio value', 'green', dollarIcon()),
    statCard('Total Commission', formatCurrency(commission), 'Across all contracts', 'purple', dollarIcon()),
    statCard('Expiring Soon', expiring, 'Within 30 days', expiring > 0 ? 'yellow' : 'green', clockIcon()),
  ].join('');
}

async function salesSection(user) {
  const contracts = await api.getContracts({ limit: 20 });
  const rows = contracts.data.map(c => {
    const comm = ((c.value || 0) * (c.commission_rate || 0) / 100);
    return `<tr><td><strong>${c.title}</strong></td><td>${c.customer_name || '—'}</td>
      <td>${badge(c.status)}</td><td>${formatCurrency(c.value)}</td>
      <td>${formatCurrency(comm)}</td><td>${formatDate(c.end_date)}</td></tr>`;
  }).join('');
  return `
    <div class="card">
      <div class="card-header"><span class="card-title">My Contracts & Commission</span></div>
      <div class="table-wrapper">
        <table><thead><tr><th>Title</th><th>Customer</th><th>Status</th><th>Value</th><th>Commission</th><th>End Date</th></tr></thead>
        <tbody>${rows || '<tr><td colspan="6"><p style="padding:1rem;color:#64748B">No contracts assigned</p></td></tr>'}</tbody></table>
      </div>
    </div>`;
}

function legalCards(s, p) {
  const highRisk = p.high_risk_contracts ? p.high_risk_contracts.filter(c => c.risk_level === 'high').length : 0;
  return [
    statCard('Pending Reviews', s.pending_approval, 'Contracts awaiting approval', s.pending_approval > 0 ? 'yellow' : 'green', checkIcon()),
    statCard('High Risk Contracts', s.high_risk_contracts, 'Need risk mitigation', s.high_risk_contracts > 0 ? 'red' : 'green', alertIcon()),
    statCard('Total Contracts', s.total_contracts, `${s.active_contracts} active`, 'blue', fileIcon()),
    statCard('Clause Library', s.clause_library, 'Standardized clauses', 'purple', templateIcon()),
  ].join('');
}

async function legalSection() {
  const [contracts, clauses] = await Promise.all([
    api.getContracts({ status: 'pending_approval' }),
    api.getClauses(),
  ]);
  const reviewRows = contracts.data.map(c => `
    <tr><td><strong>${c.title}</strong></td><td>${c.customer_name || '—'}</td>
    <td>${formatCurrency(c.value)}</td><td>${badge(c.risk_level)}</td>
    <td><button class="btn btn-sm btn-primary" onclick="navigateTo('contracts')">Review</button></td></tr>`).join('');
  const clauseRows = clauses.data.slice(0, 4).map(cl => `
    <tr><td><strong>${cl.name}</strong></td><td><span class="badge badge-info">${cl.category}</span></td></tr>`).join('');
  return `
    <div class="grid-2">
      <div class="card">
        <div class="card-header"><span class="card-title">Pending Legal Reviews</span></div>
        <div class="table-wrapper"><table><thead><tr><th>Contract</th><th>Customer</th><th>Value</th><th>Risk</th><th></th></tr></thead>
        <tbody>${reviewRows || '<tr><td colspan="5" style="padding:1rem;color:#64748B">No pending reviews</td></tr>'}</tbody></table></div>
      </div>
      <div class="card">
        <div class="card-header"><span class="card-title">Clause Library (Recent)</span>
          <button class="btn btn-sm btn-outline" onclick="navigateTo('clauses')">View All</button></div>
        <div class="table-wrapper"><table><thead><tr><th>Clause</th><th>Category</th></tr></thead>
        <tbody>${clauseRows}</tbody></table></div>
      </div>
    </div>`;
}

function financeCards(fin) {
  const t = fin.totals || {};
  return [
    statCard('Total Active Value', formatCurrency(t.active_value), 'Current portfolio', 'green', dollarIcon()),
    statCard('Total Invoiced', formatCurrency(t.invoiced_value), 'Revenue recognized', 'blue', dollarIcon()),
    statCard('Pending Invoice', formatCurrency(t.pending_invoice), 'Awaiting billing', 'yellow', clockIcon()),
    statCard('Total Commission', formatCurrency(fin.total_commission), 'All contracts', 'purple', dollarIcon()),
  ].join('');
}

function financeSection(fin) {
  const obligRows = (fin.payment_obligations || []).map(c => `
    <tr><td><strong>${c.title}</strong></td><td>${formatCurrency(c.value)}</td>
    <td>${c.payment_terms || '—'}</td><td>${formatDate(c.end_date)}</td></tr>`).join('');
  const custRows = (fin.by_customer || []).map(c => `
    <tr><td><strong>${c.name}</strong></td><td>${c.contracts}</td><td>${formatCurrency(c.total_value)}</td></tr>`).join('');
  return `
    <div class="grid-2">
      <div class="card">
        <div class="card-header"><span class="card-title">Payment Obligations</span></div>
        <div class="table-wrapper"><table><thead><tr><th>Contract</th><th>Value</th><th>Terms</th><th>End Date</th></tr></thead>
        <tbody>${obligRows || '<tr><td colspan="4" style="padding:1rem;color:#64748B">—</td></tr>'}</tbody></table></div>
      </div>
      <div class="card">
        <div class="card-header"><span class="card-title">Revenue by Customer</span></div>
        <div class="table-wrapper"><table><thead><tr><th>Customer</th><th>Contracts</th><th>Total Value</th></tr></thead>
        <tbody>${custRows}</tbody></table></div>
      </div>
    </div>`;
}

function accountCards(s, p) {
  const msCount = (p.milestones_due_soon || []).length;
  return [
    statCard('Active Accounts', s.total_customers, 'Total customers', 'blue', usersIcon()),
    statCard('Active Contracts', s.active_contracts, 'Across all accounts', 'green', fileIcon()),
    statCard('Milestones Due (7d)', msCount, 'Requiring attention', msCount > 0 ? 'yellow' : 'green', clockIcon()),
    statCard('Expiring (30d)', s.expiring_30_days, 'Renewal discussions needed', s.expiring_30_days > 0 ? 'red' : 'green', alertIcon()),
  ].join('');
}

function accountSection(p) {
  const msRows = (p.milestones_due_soon || []).map(m => `
    <tr><td><strong>${m.title}</strong></td><td>${m.contract_title}</td>
    <td>${formatDate(m.due_date)}</td><td>${badge(m.status)}</td></tr>`).join('');
  const expRows = (p.expiring_contracts || []).map(c => `
    <tr><td><strong>${c.title}</strong></td><td>${c.customer_name}</td>
    <td>${formatDate(c.end_date)}</td><td>${formatCurrency(c.value)}</td></tr>`).join('');
  return `
    <div class="grid-2">
      <div class="card">
        <div class="card-header"><span class="card-title">Milestones Due Soon</span></div>
        <div class="table-wrapper"><table><thead><tr><th>Milestone</th><th>Contract</th><th>Due Date</th><th>Status</th></tr></thead>
        <tbody>${msRows || '<tr><td colspan="4" style="padding:1rem;color:#64748B">No milestones due</td></tr>'}</tbody></table></div>
      </div>
      <div class="card">
        <div class="card-header"><span class="card-title">Expiring Contracts</span></div>
        <div class="table-wrapper"><table><thead><tr><th>Contract</th><th>Customer</th><th>Expires</th><th>Value</th></tr></thead>
        <tbody>${expRows || '<tr><td colspan="4" style="padding:1rem;color:#64748B">None expiring soon</td></tr>'}</tbody></table></div>
      </div>
    </div>`;
}

function analystCards(kpis, s) {
  return [
    statCard('Total Contracts', s.total_contracts, `${s.active_contracts} active`, 'blue', fileIcon()),
    statCard('Avg Contract Value', formatCurrency(kpis.avg_contract_value), 'Across all contracts', 'green', dollarIcon()),
    statCard('Renewal Rate', kpis.renewal_rate + '%', 'Historical rate', 'purple', chartIcon()),
    statCard('Compliance Score', kpis.compliance_score + '%', 'Current period', 'cyan', checkIcon()),
  ].join('');
}

async function analystSection() {
  const rep = await api.getContractsReport();
  const byStatus = rep.data.by_status || [];
  return `
    <div class="grid-2">
      <div class="card">
        <div class="card-header"><span class="card-title">Contracts by Status</span></div>
        <div class="card-body"><div class="chart-container"><canvas id="dash-status-chart"></canvas></div></div>
      </div>
      <div class="card">
        <div class="card-header"><span class="card-title">Contracts by Type</span></div>
        <div class="card-body">
          <div class="table-wrapper"><table><thead><tr><th>Type</th><th>Count</th><th>Total Value</th></tr></thead>
          <tbody>${(rep.data.by_type || []).map(r => `
            <tr><td>${r.type}</td><td>${r.count}</td><td>${formatCurrency(r.total_value)}</td></tr>`).join('')}
          </tbody></table></div>
        </div>
      </div>
    </div>`;
}

function attachDashboardCharts(user, s) {
  if (user.role === 'analyst') {
    setTimeout(async () => {
      const rep = await api.getContractsReport();
      const byStatus = rep.data.by_status || [];
      const ctx = document.getElementById('dash-status-chart');
      if (!ctx) return;
      new Chart(ctx, {
        type: 'doughnut',
        data: {
          labels: byStatus.map(r => r.status.replace(/_/g, ' ')),
          datasets: [{ data: byStatus.map(r => r.count), backgroundColor: ['#10B981','#F59E0B','#6366F1','#EF4444','#64748B','#06B6D4'] }],
        },
        options: { plugins: { legend: { position: 'bottom' } }, cutout: '65%' },
      });
    }, 100);
  }
}

// mini icons
function fileIcon()     { return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>`; }
function clockIcon()    { return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`; }
function checkIcon()    { return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"/></svg>`; }
function dollarIcon()   { return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>`; }
function alertIcon()    { return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>`; }
function templateIcon() { return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="9" y1="21" x2="9" y2="9"/></svg>`; }
function usersIcon()    { return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>`; }
function chartIcon()    { return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>`; }
function checkIcon2()   { return `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>`; }
