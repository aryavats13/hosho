import { api } from './api.js';
import { showToast, closeModal, roleName } from './utils.js';
import { renderDashboard } from './pages/dashboard.js';
import { renderContracts } from './pages/contracts.js';
import { renderTemplates } from './pages/templates.js';
import { renderClauses } from './pages/clauses.js';
import { renderNotifications } from './pages/notifications.js';
import { renderCustomers } from './pages/customers.js';
import { renderReports } from './pages/reports.js';
import { renderUsers } from './pages/users.js';

let currentUser = null;

// ── Navigation config per role ──────────────────────────────
const NAV = {
  contract_manager: [
    { route: 'dashboard',     label: 'Dashboard',    icon: gridIcon() },
    { route: 'contracts',     label: 'Contracts',    icon: docIcon() },
    { route: 'templates',     label: 'Templates',    icon: templateIcon() },
    { route: 'customers',     label: 'Customers',    icon: usersIcon() },
    { route: 'notifications', label: 'Notifications',icon: bellIcon() },
    { route: 'users',         label: 'Manage Users', icon: userIcon() },
  ],
  sales_rep: [
    { route: 'dashboard',     label: 'Dashboard',    icon: gridIcon() },
    { route: 'contracts',     label: 'My Contracts', icon: docIcon() },
    { route: 'templates',     label: 'Templates',    icon: templateIcon() },
    { route: 'customers',     label: 'Customers',    icon: usersIcon() },
    { route: 'notifications', label: 'Notifications',icon: bellIcon() },
  ],
  legal: [
    { route: 'dashboard',     label: 'Dashboard',    icon: gridIcon() },
    { route: 'contracts',     label: 'Contracts',    icon: docIcon() },
    { route: 'templates',     label: 'Templates',    icon: templateIcon() },
    { route: 'clauses',       label: 'Clause Library',icon: clauseIcon() },
    { route: 'notifications', label: 'Notifications',icon: bellIcon() },
  ],
  finance: [
    { route: 'dashboard',     label: 'Dashboard',    icon: gridIcon() },
    { route: 'contracts',     label: 'Contracts',    icon: docIcon() },
    { route: 'reports',       label: 'Reports',      icon: chartIcon() },
    { route: 'customers',     label: 'Customers',    icon: usersIcon() },
    { route: 'notifications', label: 'Notifications',icon: bellIcon() },
  ],
  account_manager: [
    { route: 'dashboard',     label: 'Dashboard',    icon: gridIcon() },
    { route: 'contracts',     label: 'Contracts',    icon: docIcon() },
    { route: 'customers',     label: 'Customers',    icon: usersIcon() },
    { route: 'notifications', label: 'Notifications',icon: bellIcon() },
  ],
  analyst: [
    { route: 'dashboard',     label: 'Dashboard',    icon: gridIcon() },
    { route: 'contracts',     label: 'Contracts',    icon: docIcon() },
    { route: 'reports',       label: 'Reports',      icon: chartIcon() },
    { route: 'notifications', label: 'Notifications',icon: bellIcon() },
  ],
};

// ── Bootstrap ────────────────────────────────────────────────
async function boot() {
  const token = localStorage.getItem('cms_token');
  if (!token) return showLogin();
  try {
    const res = await api.me();
    currentUser = res.user;
    showApp();
  } catch {
    localStorage.removeItem('cms_token');
    showLogin();
  }
}

function showLogin() {
  document.getElementById('login-screen').classList.remove('hidden');
  document.getElementById('app-shell').classList.add('hidden');

  document.getElementById('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('login-email').value;
    const password = document.getElementById('login-password').value;
    const btn = document.getElementById('login-btn');
    const err = document.getElementById('login-error');
    err.classList.add('hidden');
    btn.disabled = true;
    btn.textContent = 'Signing in…';
    try {
      const res = await api.login(email, password);
      localStorage.setItem('cms_token', res.token);
      currentUser = res.user;
      document.getElementById('login-screen').classList.add('hidden');
      showApp();
    } catch (ex) {
      err.textContent = ex.message;
      err.classList.remove('hidden');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Sign in';
    }
  });
}

function showApp() {
  document.getElementById('app-shell').classList.remove('hidden');
  buildSidebar();
  updateTopbar();

  document.getElementById('logout-btn').onclick = () => {
    localStorage.removeItem('cms_token');
    currentUser = null;
    location.reload();
  };
  document.getElementById('menu-toggle').onclick = () => {
    document.getElementById('sidebar').classList.toggle('open');
  };
  document.getElementById('modal-close').onclick = closeModal;
  document.getElementById('modal-overlay').addEventListener('click', (e) => {
    if (e.target === document.getElementById('modal-overlay')) closeModal();
  });

  window.addEventListener('hashchange', route);
  route();
  refreshNotifBadge();
}

function buildSidebar() {
  const items = NAV[currentUser.role] || [];
  const nav = document.getElementById('sidebar-nav');
  nav.innerHTML = items.map(item => `
    <div class="nav-item" data-route="${item.route}" onclick="navigateTo('${item.route}')">
      ${item.icon}
      <span>${item.label}</span>
    </div>
  `).join('');
}

function updateTopbar() {
  document.getElementById('topbar-user').textContent = currentUser.full_name;
  document.getElementById('user-info-sidebar').innerHTML = `
    <div class="user-name">${currentUser.full_name}</div>
    <div class="user-role">${roleName(currentUser.role)}</div>
  `;
}

function route() {
  const hash = location.hash.replace('#/', '') || 'dashboard';
  const page = hash.split('/')[0];

  document.querySelectorAll('.nav-item').forEach(el => {
    el.classList.toggle('active', el.dataset.route === page);
  });

  const content = document.getElementById('main-content');
  const titles = {
    dashboard: 'Dashboard', contracts: 'Contracts', templates: 'Templates',
    clauses: 'Clause Library', notifications: 'Notifications', customers: 'Customers',
    reports: 'Reports', users: 'Users',
  };
  document.getElementById('page-title').textContent = titles[page] || page;

  const map = {
    dashboard: renderDashboard,
    contracts: renderContracts,
    templates: renderTemplates,
    clauses: renderClauses,
    notifications: renderNotifications,
    customers: renderCustomers,
    reports: renderReports,
    users: renderUsers,
  };
  if (map[page]) map[page](content, currentUser);
}

async function refreshNotifBadge() {
  try {
    const res = await api.getNotifications();
    const badge = document.getElementById('notif-badge');
    if (res.unread > 0) {
      badge.textContent = res.unread > 9 ? '9+' : res.unread;
      badge.classList.remove('hidden');
    } else {
      badge.classList.add('hidden');
    }
  } catch {}
  setTimeout(refreshNotifBadge, 30000);
}

window.navigateTo = (route) => { location.hash = '/' + route; };
window.currentUser = () => currentUser;

// ── SVG Icons ────────────────────────────────────────────────
function gridIcon()     { return `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/></svg>`; }
function docIcon()      { return `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/><line x1="10" y1="9" x2="8" y2="9"/></svg>`; }
function templateIcon() { return `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="9" y1="21" x2="9" y2="9"/></svg>`; }
function bellIcon()     { return `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 0 1-3.46 0"/></svg>`; }
function usersIcon()    { return `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>`; }
function chartIcon()    { return `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/><line x1="2" y1="20" x2="22" y2="20"/></svg>`; }
function clauseIcon()   { return `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>`; }
function userIcon()     { return `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`; }

boot();
