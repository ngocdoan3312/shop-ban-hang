const API_BASE = '/api';

export function getToken() {
  return localStorage.getItem('auratech_token') || '';
}

export function setToken(token) {
  if (token) localStorage.setItem('auratech_token', token);
  else localStorage.removeItem('auratech_token');
}

async function request(path, options = {}) {
  const token = getToken();
  const headers = {
    'Content-Type': 'application/json',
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
  // Auth
  login: (payload) => request('/auth/login', { method: 'POST', body: JSON.stringify(payload) }),
  register: (payload) => request('/auth/register', { method: 'POST', body: JSON.stringify(payload) }),
  me: () => request('/auth/me'),

  // Categories
  getCategories: () => request('/categories'),

  // Products
  getProducts: (params = {}) => {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') qs.set(k, v);
    });
    const query = qs.toString();
    return request(`/products${query ? `?${query}` : ''}`);
  },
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
