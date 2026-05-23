import { api } from '../api.js';
import { timeAgo, showToast } from '../utils.js';

const TYPE_COLORS = {
  expiry: '#F59E0B',
  approval_request: '#2563EB',
  approval_result: '#10B981',
  status_change: '#6366F1',
  commission: '#10B981',
  renewal_check: '#EF4444',
  default: '#64748B',
};

export async function renderNotifications(container, user) {
  container.innerHTML = `<div class="loading-spinner"><div class="spinner"></div></div>`;
  try {
    const { data, unread } = await api.getNotifications();
    container.innerHTML = `
      <div class="page-header">
        <h2>Notifications <span style="font-size:.9rem;color:#64748B;font-weight:400">(${unread} unread)</span></h2>
        ${unread > 0 ? `<button class="btn btn-secondary btn-sm" onclick="markAllRead()">Mark all as read</button>` : ''}
      </div>
      <div class="card">
        ${data.length === 0 ? `<div class="empty-state" style="padding:3rem"><p>No notifications</p></div>` :
          data.map(n => `
          <div class="notif-item ${!n.is_read ? 'unread' : ''}" onclick="markRead('${n.id}', this)">
            <div class="notif-dot ${n.is_read ? 'read' : ''}"></div>
            <div style="flex:1">
              <div class="notif-type" style="color:${TYPE_COLORS[n.type] || TYPE_COLORS.default}">${n.type.replace(/_/g, ' ')}</div>
              <div class="notif-msg">${n.message}</div>
              ${n.contract_title ? `<div style="font-size:.78rem;color:#64748B;margin-top:.2rem">📄 ${n.contract_title}</div>` : ''}
              <div class="notif-time">${timeAgo(n.created_at)}</div>
            </div>
          </div>`).join('')}
      </div>`;
  } catch (e) {
    container.innerHTML = `<div class="alert alert-error">${e.message}</div>`;
  }
}

window.markRead = async (id, el) => {
  try {
    await api.markRead(id);
    el.classList.remove('unread');
    el.querySelector('.notif-dot').classList.add('read');
  } catch {}
};

window.markAllRead = async () => {
  try {
    await api.markAllRead();
    showToast('All notifications marked as read', 'success');
    renderNotifications(document.getElementById('main-content'), window.currentUser());
    document.getElementById('notif-badge').classList.add('hidden');
  } catch (e) { showToast(e.message, 'error'); }
};
