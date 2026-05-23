import { api } from '../api.js';
import { formatCurrency, formatDate, badge, showToast, openModal, closeModal, escHtml } from '../utils.js';

export async function renderCustomers(container, user) {
  container.innerHTML = `<div class="loading-spinner"><div class="spinner"></div></div>`;
  try {
    const { data } = await api.getCustomers();
    const canEdit = ['contract_manager', 'sales_rep', 'account_manager'].includes(user.role);
    container.innerHTML = `
      <div class="page-header">
        <h2>Customers</h2>
        ${canEdit ? `<button class="btn btn-primary" onclick="openCustomerForm(null)">+ Add Customer</button>` : ''}
      </div>
      <div class="filter-bar">
        <input type="text" id="cust-search" placeholder="Search customers…" style="min-width:200px" />
      </div>
      <div class="card">
        <div class="table-wrapper">
          <table>
            <thead><tr><th>Name</th><th>Company</th><th>Industry</th><th>Email</th><th>Contracts</th><th>Active Value</th><th>Actions</th></tr></thead>
            <tbody id="cust-tbody"></tbody>
          </table>
        </div>
      </div>`;

    let all = data;
    const render = () => {
      const q = document.getElementById('cust-search').value.toLowerCase();
      const filtered = all.filter(c =>
        !q || c.name.toLowerCase().includes(q) || (c.company || '').toLowerCase().includes(q)
      );
      const tbody = document.getElementById('cust-tbody');
      tbody.innerHTML = filtered.map(c => `
        <tr>
          <td><strong style="cursor:pointer;color:var(--primary)" onclick="viewCustomer('${c.id}')">${escHtml(c.name)}</strong></td>
          <td>${escHtml(c.company || '—')}</td>
          <td>${c.industry ? `<span class="badge badge-info">${c.industry}</span>` : '—'}</td>
          <td>${c.email || '—'}</td>
          <td>${c.contract_count || 0} <small style="color:#94A3B8">(${c.active_contracts || 0} active)</small></td>
          <td>${formatCurrency(c.total_active_value)}</td>
          <td>
            <div class="table-actions">
              <button class="btn btn-sm btn-outline" onclick="viewCustomer('${c.id}')">View</button>
              ${canEdit ? `<button class="btn btn-sm btn-secondary" onclick='openCustomerForm(${JSON.stringify(c).replace(/'/g,"&#39;")})'>Edit</button>` : ''}
            </div>
          </td>
        </tr>`).join('') || `<tr><td colspan="7"><div class="empty-state"><p>No customers found</p></div></td></tr>`;
    };

    document.getElementById('cust-search').addEventListener('input', render);
    render();
  } catch (e) {
    container.innerHTML = `<div class="alert alert-error">${e.message}</div>`;
  }
}

window.viewCustomer = async (id) => {
  const { data } = await api.getCustomer(id);
  const c = data;
  openModal(c.name, `
    <div class="detail-grid" style="margin-bottom:1.25rem">
      <div class="detail-item"><div class="detail-label">Company</div><div class="detail-value">${c.company || '—'}</div></div>
      <div class="detail-item"><div class="detail-label">Industry</div><div class="detail-value">${c.industry || '—'}</div></div>
      <div class="detail-item"><div class="detail-label">Email</div><div class="detail-value">${c.email || '—'}</div></div>
      <div class="detail-item"><div class="detail-label">Phone</div><div class="detail-value">${c.phone || '—'}</div></div>
      <div class="detail-item"><div class="detail-label">Customer Since</div><div class="detail-value">${formatDate(c.created_at)}</div></div>
    </div>
    <h4 style="font-size:.85rem;font-weight:600;color:#64748B;margin-bottom:.75rem">Contract History (${(c.contracts || []).length})</h4>
    <div class="table-wrapper">
      <table>
        <thead><tr><th>Contract</th><th>Type</th><th>Status</th><th>Value</th><th>End Date</th></tr></thead>
        <tbody>${(c.contracts || []).map(ct => `
          <tr><td>${escHtml(ct.title)}</td><td>${ct.type}</td><td>${badge(ct.status)}</td>
          <td>${formatCurrency(ct.value)}</td><td>${formatDate(ct.end_date)}</td></tr>`).join('') || '<tr><td colspan="5" style="padding:.75rem;color:#94A3B8">No contracts</td></tr>'}
        </tbody>
      </table>
    </div>
  `, { large: true });
};

window.openCustomerForm = (existing) => {
  openModal(existing ? 'Edit Customer' : 'Add Customer', `
    <div class="form-group"><label>Name *</label><input id="cu-name" type="text" value="${escHtml(existing?.name || '')}" placeholder="Contact name" /></div>
    <div class="form-group"><label>Company</label><input id="cu-company" type="text" value="${escHtml(existing?.company || '')}" placeholder="Company name" /></div>
    <div class="form-row">
      <div class="form-group"><label>Email</label><input id="cu-email" type="email" value="${existing?.email || ''}" placeholder="email@example.com" /></div>
      <div class="form-group"><label>Phone</label><input id="cu-phone" type="tel" value="${existing?.phone || ''}" placeholder="+1-555-0000" /></div>
    </div>
    <div class="form-group"><label>Industry</label>
      <select id="cu-industry">
        ${['','Technology','Software','Manufacturing','Retail','Healthcare','Finance','Education','Other'].map(i => `<option value="${i}" ${existing?.industry === i ? 'selected':''}>${i || '— Select —'}</option>`).join('')}
      </select></div>
    <div style="display:flex;gap:.5rem;justify-content:flex-end;margin-top:1rem">
      <button class="btn btn-secondary" onclick="closeModal()">Cancel</button>
      <button class="btn btn-primary" onclick="saveCustomer('${existing?.id || ''}')">
        ${existing ? 'Save Changes' : 'Add Customer'}</button>
    </div>`);
};

window.saveCustomer = async (existingId) => {
  const name = document.getElementById('cu-name').value.trim();
  if (!name) return showToast('Name is required', 'error');
  const data = {
    name,
    company: document.getElementById('cu-company').value || null,
    email: document.getElementById('cu-email').value || null,
    phone: document.getElementById('cu-phone').value || null,
    industry: document.getElementById('cu-industry').value || null,
  };
  try {
    if (existingId) {
      await api.updateCustomer(existingId, data);
      showToast('Customer updated', 'success');
    } else {
      await api.createCustomer(data);
      showToast('Customer added', 'success');
    }
    closeModal();
    renderCustomers(document.getElementById('main-content'), window.currentUser());
  } catch (e) { showToast(e.message, 'error'); }
};
