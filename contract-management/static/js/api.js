const BASE = '';

function getToken() {
  return localStorage.getItem('cms_token');
}

async function request(method, path, body = null) {
  const headers = { 'Content-Type': 'application/json' };
  const token = getToken();
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const opts = { method, headers };
  if (body !== null) opts.body = JSON.stringify(body);

  const res = await fetch(BASE + path, opts);
  if (res.status === 204) return { success: true };

  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || data.message || 'Request failed');
  return data;
}

export const api = {
  // Auth
  login: (email, password) => request('POST', '/api/auth/login', { email, password }),
  me: () => request('GET', '/api/auth/me'),

  // Contracts
  getContracts: (params = {}) => {
    const q = new URLSearchParams(params).toString();
    return request('GET', `/api/contracts${q ? '?' + q : ''}`);
  },
  getContract: (id) => request('GET', `/api/contracts/${id}`),
  createContract: (data) => request('POST', '/api/contracts', data),
  updateContract: (id, data) => request('PUT', `/api/contracts/${id}`, data),
  deleteContract: (id) => request('DELETE', `/api/contracts/${id}`),
  getVersions: (id) => request('GET', `/api/contracts/${id}/versions`),
  submitContract: (id) => request('POST', `/api/contracts/${id}/submit`),
  approveContract: (id, data) => request('POST', `/api/contracts/${id}/approve`, data),
  activateContract: (id) => request('POST', `/api/contracts/${id}/activate`),
  terminateContract: (id) => request('POST', `/api/contracts/${id}/terminate`),
  renewContract: (id) => request('POST', `/api/contracts/${id}/renew`),
  markInvoiced: (id) => request('POST', `/api/contracts/${id}/invoice`),

  // Milestones
  getMilestones: (contractId) => request('GET', `/api/contracts/${contractId}/milestones`),
  createMilestone: (contractId, data) => request('POST', `/api/contracts/${contractId}/milestones`, data),
  updateMilestone: (id, data) => request('PUT', `/api/contracts/milestones/${id}`, data),

  // Risks
  getRisks: (contractId) => request('GET', `/api/contracts/${contractId}/risks`),
  createRisk: (contractId, data) => request('POST', `/api/contracts/${contractId}/risks`, data),

  // Templates
  getTemplates: () => request('GET', '/api/templates'),
  getTemplate: (id) => request('GET', `/api/templates/${id}`),
  createTemplate: (data) => request('POST', '/api/templates', data),
  updateTemplate: (id, data) => request('PUT', `/api/templates/${id}`, data),
  deleteTemplate: (id) => request('DELETE', `/api/templates/${id}`),
  approveTemplate: (id) => request('POST', `/api/templates/${id}/approve`),

  // Clauses
  getClauses: () => request('GET', '/api/clauses'),
  createClause: (data) => request('POST', '/api/clauses', data),
  updateClause: (id, data) => request('PUT', `/api/clauses/${id}`, data),
  deleteClause: (id) => request('DELETE', `/api/clauses/${id}`),

  // Customers
  getCustomers: () => request('GET', '/api/customers'),
  getCustomer: (id) => request('GET', `/api/customers/${id}`),
  createCustomer: (data) => request('POST', '/api/customers', data),
  updateCustomer: (id, data) => request('PUT', `/api/customers/${id}`, data),

  // Notifications
  getNotifications: () => request('GET', '/api/notifications'),
  markRead: (id) => request('PUT', `/api/notifications/${id}/read`),
  markAllRead: () => request('PUT', '/api/notifications/read-all/all'),

  // Reports
  getSummary: () => request('GET', '/api/reports/summary'),
  getContractsReport: () => request('GET', '/api/reports/contracts'),
  getFinancialReport: () => request('GET', '/api/reports/financial'),
  getPerformanceReport: () => request('GET', '/api/reports/performance'),
  getSalesReport: () => request('GET', '/api/reports/sales'),

  // Users
  getUsers: () => request('GET', '/api/users'),
  createUser: (data) => request('POST', '/api/users', data),
  updateUser: (id, data) => request('PUT', `/api/users/${id}`, data),
};
