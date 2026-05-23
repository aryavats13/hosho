import { api } from '../api.js';
import { formatCurrency, formatDate, badge, showToast, openModal, closeModal, daysUntil, escHtml, contractTypeOptions } from '../utils.js';

let allContracts = [];
let customers = [];
let users = [];
let templates = [];

export async function renderContracts(container, user) {
  container.innerHTML = `<div class="loading-spinner"><div class="spinner"></div></div>`;
  try {
    [{ data: allContracts }, { data: customers }, { data: users }, { data: templates }] = await Promise.all([
      api.getContracts({ limit: 100 }),
      api.getCustomers(),
      api.getUsers(),
      api.getTemplates(),
    ]);
    renderList(container, user);
  } catch (e) {
    container.innerHTML = `<div class="alert alert-error">${e.message}</div>`;
  }
}

function renderList(container, user) {
  const canCreate = ['contract_manager', 'sales_rep', 'legal'].includes(user.role);
  container.innerHTML = `
    <div class="page-header">
      <h2>Contracts</h2>
      <div class="page-header-actions">
        ${canCreate ? `<button class="btn btn-primary" id="new-contract-btn">+ New Contract</button>` : ''}
      </div>
    </div>
    <div class="filter-bar">
      <input type="text" id="search-input" placeholder="Search contracts…" style="min-width:200px" />
      <select id="status-filter">
        <option value="">All Statuses</option>
        <option>draft</option><option>pending_approval</option><option>active</option>
        <option>expired</option><option>terminated</option><option>renewed</option>
      </select>
      <select id="customer-filter">
        <option value="">All Customers</option>
        ${customers.map(c => `<option value="${c.id}">${c.name}</option>`).join('')}
      </select>
    </div>
    <div class="card">
      <div class="table-wrapper">
        <table>
          <thead><tr><th>Title</th><th>Customer</th><th>Type</th><th>Status</th>
            <th>Value</th><th>End Date</th><th>Risk</th><th>Actions</th></tr></thead>
          <tbody id="contracts-tbody"></tbody>
        </table>
      </div>
    </div>`;

  renderRows(user);

  document.getElementById('search-input').addEventListener('input', () => renderRows(user));
  document.getElementById('status-filter').addEventListener('change', () => renderRows(user));
  document.getElementById('customer-filter').addEventListener('change', () => renderRows(user));

  if (canCreate) {
    document.getElementById('new-contract-btn').onclick = () => openContractForm(null, user, container);
  }
}

function renderRows(user) {
  const search = document.getElementById('search-input').value.toLowerCase();
  const status = document.getElementById('status-filter').value;
  const custId = document.getElementById('customer-filter').value;

  const filtered = allContracts.filter(c => {
    if (search && !c.title.toLowerCase().includes(search) && !(c.customer_name || '').toLowerCase().includes(search)) return false;
    if (status && c.status !== status) return false;
    if (custId && c.customer_id !== custId) return false;
    return true;
  });

  const tbody = document.getElementById('contracts-tbody');
  if (!filtered.length) {
    tbody.innerHTML = `<tr><td colspan="8"><div class="empty-state"><p>No contracts found</p></div></td></tr>`;
    return;
  }

  tbody.innerHTML = filtered.map(c => {
    const days = daysUntil(c.end_date);
    const expiring = c.status === 'active' && days !== null && days <= 30;
    const rowClass = expiring ? 'style="background:#FFFBEB"' : '';
    return `<tr ${rowClass}>
      <td><strong style="cursor:pointer;color:var(--primary)" onclick="showContractDetail('${c.id}')">${escHtml(c.title)}</strong>
        ${expiring ? `<br><small style="color:var(--warning)">Expires in ${days}d</small>` : ''}
      </td>
      <td>${c.customer_name || '—'}</td>
      <td><span class="badge badge-info">${c.type}</span></td>
      <td>${badge(c.status)}</td>
      <td>${formatCurrency(c.value)}</td>
      <td>${formatDate(c.end_date)}</td>
      <td>${badge(c.risk_level)}</td>
      <td>
        <div class="table-actions">
          <button class="btn btn-sm btn-outline" onclick="showContractDetail('${c.id}')">View</button>
          ${canEdit(c, user) ? `<button class="btn btn-sm btn-secondary" onclick="editContract('${c.id}')">Edit</button>` : ''}
        </div>
      </td>
    </tr>`;
  }).join('');
}

function canEdit(c, user) {
  if (user.role === 'contract_manager') return true;
  if (user.role === 'sales_rep' && c.assigned_sales_rep === user.id && c.status === 'draft') return true;
  if (user.role === 'legal' && c.status === 'pending_approval') return true;
  return false;
}

window.showContractDetail = async (id) => {
  openModal('Contract Details', `<div class="loading-spinner"><div class="spinner"></div></div>`, { large: true });
  try {
    const [{ data: c }, { data: versions }, { data: milestones }, { data: risks }] = await Promise.all([
      api.getContract(id),
      api.getVersions(id),
      api.getMilestones(id),
      api.getRisks(id),
    ]);
    const user = window.currentUser();
    const actions = buildActions(c, user);
    document.getElementById('modal-title').textContent = c.title;
    document.getElementById('modal-body').innerHTML = `
      ${actions}
      <div class="tabs">
        <div class="tab active" onclick="switchTab('details',this)">Details</div>
        <div class="tab" onclick="switchTab('versions',this)">Versions (${versions.length})</div>
        <div class="tab" onclick="switchTab('milestones',this)">Milestones (${milestones.length})</div>
        <div class="tab" onclick="switchTab('risks',this)">Risks (${risks.length})</div>
        ${(user.role === 'legal' || user.role === 'contract_manager') ? `<div class="tab" onclick="switchTab('approval',this)">Approval</div>` : ''}
      </div>
      <div id="tab-details" class="tab-content active">
        <div class="detail-grid">
          <div class="detail-item"><div class="detail-label">Customer</div><div class="detail-value">${c.customer_name || '—'}</div></div>
          <div class="detail-item"><div class="detail-label">Type</div><div class="detail-value">${c.type}</div></div>
          <div class="detail-item"><div class="detail-label">Status</div><div class="detail-value">${badge(c.status)}</div></div>
          <div class="detail-item"><div class="detail-label">Risk Level</div><div class="detail-value">${badge(c.risk_level)}</div></div>
          <div class="detail-item"><div class="detail-label">Contract Value</div><div class="detail-value">${formatCurrency(c.value)}</div></div>
          <div class="detail-item"><div class="detail-label">Commission Rate</div><div class="detail-value">${c.commission_rate || 0}%</div></div>
          <div class="detail-item"><div class="detail-label">Start Date</div><div class="detail-value">${formatDate(c.start_date)}</div></div>
          <div class="detail-item"><div class="detail-label">End Date</div><div class="detail-value">${formatDate(c.end_date)}</div></div>
          <div class="detail-item"><div class="detail-label">Payment Terms</div><div class="detail-value">${c.payment_terms || '—'}</div></div>
          <div class="detail-item"><div class="detail-label">Sales Rep</div><div class="detail-value">${c.sales_rep_name || '—'}</div></div>
          <div class="detail-item"><div class="detail-label">Account Manager</div><div class="detail-value">${c.account_manager_name || '—'}</div></div>
          <div class="detail-item"><div class="detail-label">Version</div><div class="detail-value">v${c.version}</div></div>
          <div class="detail-item"><div class="detail-label">Invoiced</div><div class="detail-value">${badge(c.is_invoiced ? 'yes' : 'no')}</div></div>
        </div>
        ${c.notes ? `<div class="alert alert-info" style="margin-top:.5rem"><strong>Notes:</strong> ${escHtml(c.notes)}</div>` : ''}
        ${c.content ? `<div style="margin-top:1rem"><strong style="font-size:.8rem;color:#64748B">CONTRACT CONTENT</strong>
          <div style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:6px;padding:1rem;margin-top:.5rem;font-size:.85rem;white-space:pre-wrap;max-height:200px;overflow-y:auto">${escHtml(c.content)}</div>
        </div>` : ''}
      </div>
      <div id="tab-versions" class="tab-content">
        ${versions.length ? versions.map(v => `
          <div class="version-item">
            <div><div class="version-num">Version ${v.version_num}</div>
              <div class="version-meta">${v.changed_by_name} • ${formatDate(v.created_at)}</div>
              ${v.change_note ? `<div class="version-meta" style="margin-top:.2rem">${escHtml(v.change_note)}</div>` : ''}
            </div>
          </div>`).join('') : '<p style="color:#64748B;padding:.5rem">No version history</p>'}
      </div>
      <div id="tab-milestones" class="tab-content">
        ${milestones.length ? milestones.map(m => `
          <div class="risk-item">
            <div style="display:flex;justify-content:space-between;align-items:start">
              <div><strong>${escHtml(m.title)}</strong>
                ${m.description ? `<div style="font-size:.82rem;color:#64748B;margin-top:.2rem">${escHtml(m.description)}</div>` : ''}
              </div>
              <div style="text-align:right">${badge(m.status)}<br>
                <small style="color:#94A3B8">${formatDate(m.due_date)}</small></div>
            </div>
          </div>`).join('') : '<p style="color:#64748B;padding:.5rem">No milestones</p>'}
        ${(user.role === 'contract_manager' || user.role === 'account_manager') ?
          `<button class="btn btn-sm btn-outline" style="margin-top:.75rem" onclick="addMilestone('${id}')">+ Add Milestone</button>` : ''}
      </div>
      <div id="tab-risks" class="tab-content">
        ${risks.length ? risks.map(r => `
          <div class="risk-item">
            <div style="display:flex;justify-content:space-between;align-items:start">
              <div><strong>${badge(r.risk_level)} ${escHtml(r.description)}</strong>
                ${r.mitigation ? `<div style="font-size:.82rem;color:#64748B;margin-top:.3rem"><strong>Mitigation:</strong> ${escHtml(r.mitigation)}</div>` : ''}
                <div style="font-size:.75rem;color:#94A3B8;margin-top:.2rem">Assessed by ${r.assessed_by_name} • ${formatDate(r.created_at)}</div>
              </div>
            </div>
          </div>`).join('') : '<p style="color:#64748B;padding:.5rem">No risk assessments</p>'}
        ${(user.role === 'legal' || user.role === 'contract_manager') ?
          `<button class="btn btn-sm btn-outline" style="margin-top:.75rem" onclick="addRisk('${id}')">+ Add Risk Assessment</button>` : ''}
      </div>
      ${(user.role === 'legal' || user.role === 'contract_manager') ? `
      <div id="tab-approval" class="tab-content">
        ${c.status === 'pending_approval' ? `
          <p style="margin-bottom:1rem;color:#64748B">This contract is pending legal review. Please review the contract and approve or reject.</p>
          <div class="form-group"><label>Notes (optional)</label><textarea id="approval-notes" rows="3" placeholder="Add comments…"></textarea></div>
          <div style="display:flex;gap:.5rem">
            <button class="btn btn-success" onclick="doApprove('${id}','approved')">Approve Contract</button>
            <button class="btn btn-danger" onclick="doApprove('${id}','rejected')">Reject Contract</button>
          </div>` : `<p style="color:#64748B">Contract status: ${badge(c.status)}</p>`}
      </div>` : ''}
    `;
  } catch (e) {
    document.getElementById('modal-body').innerHTML = `<div class="alert alert-error">${e.message}</div>`;
  }
};

function buildActions(c, user) {
  const btns = [];
  if (c.status === 'draft' && (user.role === 'contract_manager' || user.role === 'sales_rep')) {
    btns.push(`<button class="btn btn-sm btn-primary" onclick="submitContract('${c.id}')">Submit for Approval</button>`);
  }
  if (c.status === 'pending_approval' && user.role === 'contract_manager') {
    btns.push(`<button class="btn btn-sm btn-success" onclick="activateContract('${c.id}')">Activate</button>`);
  }
  if (c.status === 'active' && (user.role === 'contract_manager' || user.role === 'sales_rep')) {
    btns.push(`<button class="btn btn-sm btn-outline" onclick="renewContract('${c.id}')">Renew</button>`);
  }
  if (c.status === 'active' && user.role === 'contract_manager') {
    btns.push(`<button class="btn btn-sm btn-secondary" onclick="terminateContract('${c.id}')">Terminate</button>`);
  }
  if (!c.is_invoiced && c.status === 'active' && (user.role === 'finance' || user.role === 'contract_manager')) {
    btns.push(`<button class="btn btn-sm btn-success" onclick="markInvoiced('${c.id}')">Mark Invoiced</button>`);
  }
  return btns.length ? `<div class="detail-actions">${btns.join('')}</div>` : '';
}

window.switchTab = (name, el) => {
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  document.querySelectorAll('.tab-content').forEach(t => t.classList.remove('active'));
  el.classList.add('active');
  const tc = document.getElementById('tab-' + name);
  if (tc) tc.classList.add('active');
};

window.editContract = (id) => {
  const c = allContracts.find(x => x.id === id);
  if (!c) return;
  openContractForm(c, window.currentUser(), null);
};

window.submitContract = async (id) => {
  try {
    await api.submitContract(id);
    showToast('Contract submitted for approval', 'success');
    closeModal();
    const cont = document.getElementById('main-content');
    renderContracts(cont, window.currentUser());
  } catch (e) { showToast(e.message, 'error'); }
};

window.activateContract = async (id) => {
  try {
    await api.activateContract(id);
    showToast('Contract activated', 'success');
    closeModal();
    renderContracts(document.getElementById('main-content'), window.currentUser());
  } catch (e) { showToast(e.message, 'error'); }
};

window.terminateContract = async (id) => {
  if (!confirm('Terminate this contract? This cannot be undone.')) return;
  try {
    await api.terminateContract(id);
    showToast('Contract terminated', 'success');
    closeModal();
    renderContracts(document.getElementById('main-content'), window.currentUser());
  } catch (e) { showToast(e.message, 'error'); }
};

window.renewContract = async (id) => {
  try {
    const res = await api.renewContract(id);
    showToast('Renewal contract created as draft', 'success');
    closeModal();
    renderContracts(document.getElementById('main-content'), window.currentUser());
  } catch (e) { showToast(e.message, 'error'); }
};

window.markInvoiced = async (id) => {
  try {
    await api.markInvoiced(id);
    showToast('Marked as invoiced', 'success');
    closeModal();
    renderContracts(document.getElementById('main-content'), window.currentUser());
  } catch (e) { showToast(e.message, 'error'); }
};

window.doApprove = async (id, status) => {
  const notes = document.getElementById('approval-notes')?.value || '';
  try {
    await api.approveContract(id, { status, notes });
    showToast(`Contract ${status}`, status === 'approved' ? 'success' : 'info');
    closeModal();
    renderContracts(document.getElementById('main-content'), window.currentUser());
  } catch (e) { showToast(e.message, 'error'); }
};

window.addMilestone = (contractId) => {
  openModal('Add Milestone', `
    <div class="form-group"><label>Title *</label><input id="ms-title" type="text" placeholder="Milestone title" /></div>
    <div class="form-group"><label>Description</label><textarea id="ms-desc" rows="2" placeholder="Details…"></textarea></div>
    <div class="form-group"><label>Due Date</label><input id="ms-due" type="date" /></div>
    <div class="form-group"><label>Status</label>
      <select id="ms-status"><option value="pending">Pending</option><option value="in_progress">In Progress</option><option value="completed">Completed</option></select></div>
    <div style="display:flex;gap:.5rem;justify-content:flex-end;margin-top:1rem">
      <button class="btn btn-secondary" onclick="closeModal()">Cancel</button>
      <button class="btn btn-primary" onclick="saveMilestone('${contractId}')">Add Milestone</button>
    </div>`);
};

window.saveMilestone = async (contractId) => {
  const title = document.getElementById('ms-title').value.trim();
  if (!title) return showToast('Title is required', 'error');
  try {
    await api.createMilestone(contractId, {
      title,
      description: document.getElementById('ms-desc').value,
      due_date: document.getElementById('ms-due').value || null,
      status: document.getElementById('ms-status').value,
    });
    showToast('Milestone added', 'success');
    showContractDetail(contractId);
  } catch (e) { showToast(e.message, 'error'); }
};

window.addRisk = (contractId) => {
  openModal('Add Risk Assessment', `
    <div class="form-group"><label>Risk Level *</label>
      <select id="risk-level"><option value="low">Low</option><option value="medium">Medium</option>
        <option value="high">High</option><option value="critical">Critical</option></select></div>
    <div class="form-group"><label>Description *</label><textarea id="risk-desc" rows="3" placeholder="Describe the risk…"></textarea></div>
    <div class="form-group"><label>Mitigation Strategy</label><textarea id="risk-mit" rows="2" placeholder="How to mitigate…"></textarea></div>
    <div style="display:flex;gap:.5rem;justify-content:flex-end;margin-top:1rem">
      <button class="btn btn-secondary" onclick="closeModal()">Cancel</button>
      <button class="btn btn-primary" onclick="saveRisk('${contractId}')">Add Risk</button>
    </div>`);
};

window.saveRisk = async (contractId) => {
  const desc = document.getElementById('risk-desc').value.trim();
  if (!desc) return showToast('Description is required', 'error');
  try {
    await api.createRisk(contractId, {
      risk_level: document.getElementById('risk-level').value,
      description: desc,
      mitigation: document.getElementById('risk-mit').value,
    });
    showToast('Risk assessment added', 'success');
    showContractDetail(contractId);
  } catch (e) { showToast(e.message, 'error'); }
};

function openContractForm(existing, user, container) {
  const isEdit = !!existing;
  const typeOpts = contractTypeOptions().map(t => `<option value="${t}" ${existing?.type === t ? 'selected' : ''}>${t}</option>`).join('');
  const custOpts = customers.map(c => `<option value="${c.id}" ${existing?.customer_id === c.id ? 'selected' : ''}>${c.name}</option>`).join('');
  const tmplOpts = templates.filter(t => t.is_approved).map(t => `<option value="${t.id}" ${existing?.template_id === t.id ? 'selected' : ''}>${t.name}</option>`).join('');
  const salesReps = users.filter(u => u.role === 'sales_rep');
  const acctMgrs = users.filter(u => u.role === 'account_manager');
  const repOpts = salesReps.map(u => `<option value="${u.id}" ${existing?.assigned_sales_rep === u.id ? 'selected' : ''}>${u.full_name}</option>`).join('');
  const mgrOpts = acctMgrs.map(u => `<option value="${u.id}" ${existing?.assigned_account_manager === u.id ? 'selected' : ''}>${u.full_name}</option>`).join('');

  openModal(isEdit ? 'Edit Contract' : 'New Contract', `
    <div class="form-group"><label>Title *</label><input id="cf-title" type="text" value="${escHtml(existing?.title || '')}" placeholder="Contract title" /></div>
    <div class="form-row">
      <div class="form-group"><label>Type *</label><select id="cf-type">${typeOpts}</select></div>
      <div class="form-group"><label>Template</label><select id="cf-template"><option value="">— None —</option>${tmplOpts}</select></div>
    </div>
    <div class="form-group"><label>Customer</label><select id="cf-customer"><option value="">— Select customer —</option>${custOpts}</select></div>
    <div class="form-row">
      <div class="form-group"><label>Start Date</label><input id="cf-start" type="date" value="${existing?.start_date || ''}" /></div>
      <div class="form-group"><label>End Date</label><input id="cf-end" type="date" value="${existing?.end_date || ''}" /></div>
    </div>
    <div class="form-row">
      <div class="form-group"><label>Contract Value ($)</label><input id="cf-value" type="number" value="${existing?.value || ''}" placeholder="0" /></div>
      <div class="form-group"><label>Commission Rate (%)</label><input id="cf-commission" type="number" value="${existing?.commission_rate || 5}" placeholder="5" /></div>
    </div>
    <div class="form-group"><label>Payment Terms</label><input id="cf-payment" type="text" value="${escHtml(existing?.payment_terms || '')}" placeholder="e.g. Monthly — $1,000/mo" /></div>
    <div class="form-row">
      <div class="form-group"><label>Risk Level</label>
        <select id="cf-risk">${['low','medium','high'].map(r => `<option value="${r}" ${existing?.risk_level === r ? 'selected':''}>${r}</option>`).join('')}</select></div>
      <div class="form-group"><label>Renewal Notice (days)</label><input id="cf-notice" type="number" value="${existing?.renewal_notice_days || 30}" /></div>
    </div>
    <div class="form-row">
      <div class="form-group"><label>Sales Rep</label><select id="cf-salesrep"><option value="">— None —</option>${repOpts}</select></div>
      <div class="form-group"><label>Account Manager</label><select id="cf-acctmgr"><option value="">— None —</option>${mgrOpts}</select></div>
    </div>
    <div class="form-group"><label>Content</label><textarea id="cf-content" rows="5" placeholder="Contract body text…">${escHtml(existing?.content || '')}</textarea></div>
    ${isEdit ? `<div class="form-group"><label>Change Note (for version history)</label><input id="cf-changenote" type="text" placeholder="What changed?" /></div>` : ''}
    <div class="form-group"><label>Notes</label><input id="cf-notes" type="text" value="${escHtml(existing?.notes || '')}" placeholder="Internal notes…" /></div>
    <div style="display:flex;gap:.5rem;justify-content:flex-end;margin-top:1rem">
      <button class="btn btn-secondary" onclick="closeModal()">Cancel</button>
      <button class="btn btn-primary" onclick="saveContract('${existing?.id || ''}')">
        ${isEdit ? 'Save Changes' : 'Create Contract'}</button>
    </div>
  `, { large: true });
}

window.saveContract = async (existingId) => {
  const title = document.getElementById('cf-title').value.trim();
  if (!title) return showToast('Title is required', 'error');
  const data = {
    title,
    type: document.getElementById('cf-type').value,
    template_id: document.getElementById('cf-template').value || null,
    customer_id: document.getElementById('cf-customer').value || null,
    start_date: document.getElementById('cf-start').value || null,
    end_date: document.getElementById('cf-end').value || null,
    value: parseFloat(document.getElementById('cf-value').value) || 0,
    commission_rate: parseFloat(document.getElementById('cf-commission').value) || 5,
    payment_terms: document.getElementById('cf-payment').value || null,
    risk_level: document.getElementById('cf-risk').value,
    renewal_notice_days: parseInt(document.getElementById('cf-notice').value) || 30,
    assigned_sales_rep: document.getElementById('cf-salesrep').value || null,
    assigned_account_manager: document.getElementById('cf-acctmgr').value || null,
    content: document.getElementById('cf-content').value,
    notes: document.getElementById('cf-notes').value || null,
  };
  if (existingId) {
    const cn = document.getElementById('cf-changenote');
    if (cn) data.change_note = cn.value;
  }
  try {
    if (existingId) {
      await api.updateContract(existingId, data);
      showToast('Contract updated', 'success');
    } else {
      await api.createContract(data);
      showToast('Contract created', 'success');
    }
    closeModal();
    renderContracts(document.getElementById('main-content'), window.currentUser());
  } catch (e) { showToast(e.message, 'error'); }
};

