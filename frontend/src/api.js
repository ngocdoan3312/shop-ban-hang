const API_BASE = '/api';

// Token khách hàng (công khai trên trang bán hàng)
export function getToken() {
  return localStorage.getItem('auratech_token') || '';
}

export function setToken(token) {
  if (token) localStorage.setItem('auratech_token', token);
  else localStorage.removeItem('auratech_token');
}

// Token quản trị (tách biệt hoàn toàn tại /quan-tri)
export function getAdminToken() {
  return localStorage.getItem('ndtech_admin_token') || '';
}

export function setAdminToken(token) {
  if (token) localStorage.setItem('ndtech_admin_token', token);
  else localStorage.removeItem('ndtech_admin_token');
}

function buildQuery(params = {}) {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') qs.set(k, v);
  });
  const query = qs.toString();
  return query ? `?${query}` : '';
}

function extractFilename(disposition, fallback) {
  if (!disposition) return fallback;
  const utf8Match = disposition.match(/filename\*=UTF-8''([^;]+)/i);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1].trim());
    } catch {
      // bỏ qua lỗi giải mã
    }
  }
  const plainMatch = disposition.match(/filename="?([^";]+)"?/i);
  if (plainMatch?.[1]) return plainMatch[1].trim();
  return fallback;
}

async function request(path, options = {}) {
  const token = getToken();
  const isFormData = options.body instanceof FormData;
  const headers = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || `Lỗi kết nối (${res.status})`);
  }
  return data;
}

async function adminRequest(path, options = {}) {
  const token = getAdminToken();
  const isFormData = options.body instanceof FormData;
  const headers = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.message || `Lỗi kết nối (${res.status})`);
  }
  return data;
}

export const api = {
  // Auth khách hàng
  login: (payload) => request('/auth/login', { method: 'POST', body: JSON.stringify(payload) }),
  register: (payload) => request('/auth/register', { method: 'POST', body: JSON.stringify(payload) }),
  me: () => request('/auth/me'),

  // Auth quản trị (tách riêng)
  adminLogin: (payload) =>
    adminRequest('/auth/admin/login', { method: 'POST', body: JSON.stringify(payload) }),
  adminMe: () => adminRequest('/auth/admin/me'),

  // Quản trị hệ thống (/quan-tri)
  getAdminStats: () => adminRequest('/orders/stats/summary'),
  getAdminProducts: (params = {}) => adminRequest(`/products${buildQuery(params)}`),
  createAdminProduct: (payload) =>
    adminRequest('/products', { method: 'POST', body: JSON.stringify(payload) }),
  updateAdminProduct: (id, payload) =>
    adminRequest(`/products/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  updateAdminProductPricing: (id, payload) =>
    adminRequest(`/products/${id}/pricing`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteAdminProduct: (id) => adminRequest(`/products/${id}`, { method: 'DELETE' }),
  uploadAdminProductImage: async (file) => {
    const token = getAdminToken();
    const formData = new FormData();
    formData.append('image', file);
    const res = await fetch(`${API_BASE}/products/upload-image`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: formData,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.message || `Không thể tải ảnh (${res.status})`);
    }
    return data;
  },
  getAdminOrders: (status = 'all') =>
    adminRequest(`/orders?status=${encodeURIComponent(status)}`),
  updateAdminOrderStatus: (id, status) =>
    adminRequest(`/orders/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  getAdminCustomers: (params = {}) => adminRequest(`/admin/customers${buildQuery(params)}`),
  exportAdminCustomersCsv: async (params = {}) => {
    const token = getAdminToken();
    const res = await fetch(`${API_BASE}/admin/customers/export${buildQuery(params)}`, {
      method: 'GET',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.message || `Không thể xuất danh sách khách hàng (${res.status})`);
    }
    const blob = await res.blob();
    const today = new Date().toISOString().slice(0, 10);
    const filename = extractFilename(
      res.headers.get('Content-Disposition'),
      `khach-hang-ndtech-${today}.csv`
    );
    return { blob, filename };
  },

  // Categories
  getCategories: () => request('/categories'),

  // Products (cửa hàng công khai)
  getProducts: (params = {}) => request(`/products${buildQuery(params)}`),
  createProduct: (payload) => request('/products', { method: 'POST', body: JSON.stringify(payload) }),
  updateProduct: (id, payload) => request(`/products/${id}`, { method: 'PUT', body: JSON.stringify(payload) }),
  updateProductPricing: (id, payload) =>
    request(`/products/${id}/pricing`, { method: 'PATCH', body: JSON.stringify(payload) }),
  uploadProductImage: async (file) => {
    const token = getToken();
    const formData = new FormData();
    formData.append('image', file);
    const res = await fetch(`${API_BASE}/products/upload-image`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: formData,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.message || `Không thể tải ảnh (${res.status})`);
    }
    return data;
  },
  deleteProduct: (id) => request(`/products/${id}`, { method: 'DELETE' }),

  // Cart (khi đã đăng nhập)
  getCart: () => request('/cart'),
  addToCart: (product_id, quantity = 1) =>
    request('/cart', { method: 'POST', body: JSON.stringify({ product_id, quantity }) }),
  syncCart: (items) => request('/cart/sync', { method: 'POST', body: JSON.stringify({ items }) }),
  updateCartItem: (productId, quantity) =>
    request(`/cart/${productId}`, { method: 'PUT', body: JSON.stringify({ quantity }) }),
  removeCartItem: (productId) => request(`/cart/${productId}`, { method: 'DELETE' }),

  // Orders
  createOrder: (payload) => request('/orders', { method: 'POST', body: JSON.stringify(payload) }),
  getMyOrders: () => request('/orders/my'),
  getAllOrders: (status = 'all') => request(`/orders?status=${encodeURIComponent(status)}`),
  updateOrderStatus: (id, status) =>
    request(`/orders/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  getStats: () => request('/orders/stats/summary'),

  // Chatbot Em Thảo (Gemini + MySQL live catalog)
  getChatStatus: () => request('/chat/status'),
  chatWithThao: (payload) => request('/chat', { method: 'POST', body: JSON.stringify(payload) }),

  // Khuyến mãi Tết 2027 · Vòng Quay Lì Xì & Voucher
  getPromoConfig: (clientId) => request('/promo/config?client_id=' + encodeURIComponent(clientId)),
  spinLuckyWheel: (clientId) =>
    request('/promo/spin', { method: 'POST', body: JSON.stringify({ client_id: clientId }) }),
  validateVoucher: (code, subtotal) =>
    request('/promo/validate', { method: 'POST', body: JSON.stringify({ code, subtotal }) }),
};
