export function formatCurrency(val) {
  if (!val && val !== 0) return '—';
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(val);
}

export function formatDate(str) {
  if (!str) return '—';
  const d = new Date(str.includes('T') ? str : str + 'T00:00:00');
  return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

export function formatDatetime(str) {
  if (!str) return '—';
  return new Date(str).toLocaleString('en-US', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function timeAgo(str) {
  if (!str) return '';
  const diff = Date.now() - new Date(str).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return formatDate(str);
}

export function badge(value, extraClass = '') {
  const cls = `badge badge-${(value || 'unknown').toLowerCase().replace(/\s+/g, '_')} ${extraClass}`;
  return `<span class="${cls}">${(value || '').replace(/_/g, ' ')}</span>`;
}

export function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `
    ${type === 'success' ? '✓' : type === 'error' ? '✕' : 'ℹ'}
    <span>${message}</span>`;
  container.appendChild(el);
  setTimeout(() => el.remove(), 3500);
}

export function openModal(title, bodyHtml, options = {}) {
  document.getElementById('modal-title').textContent = title;
  document.getElementById('modal-body').innerHTML = bodyHtml;
  const modal = document.getElementById('modal');
  modal.className = 'modal' + (options.large ? ' modal-lg' : '');
  document.getElementById('modal-overlay').classList.remove('hidden');
}

export function closeModal() {
  document.getElementById('modal-overlay').classList.add('hidden');
}

export function setPageTitle(title) {
  document.getElementById('page-title').textContent = title;
}

export function daysUntil(dateStr) {
  if (!dateStr) return null;
  const diff = new Date(dateStr + 'T00:00:00') - new Date();
  return Math.ceil(diff / (1000 * 60 * 60 * 24));
}

export function escHtml(str) {
  return (str || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

export function roleName(role) {
  const map = {
    contract_manager: 'Contract Manager',
    sales_rep: 'Sales Representative',
    legal: 'Legal Team',
    finance: 'Finance Team',
    account_manager: 'Account Manager',
    analyst: 'Contract Analyst',
  };
  return map[role] || role;
}

export function contractTypeOptions() {
  return ['Service', 'NDA', 'License', 'Support', 'MSA', 'SLA', 'Consulting', 'Procurement', 'Other'];
}
