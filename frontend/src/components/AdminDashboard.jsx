import React, { useEffect, useState, useCallback, useMemo } from 'react';
import {
  Plus,
  Pencil,
  Trash2,
  X,
  Check,
  RotateCcw,
  Upload,
  Package,
  ClipboardList,
  Users,
  UserCheck,
  PackageCheck,
  TrendingUp,
  Search,
  Download,
  Eye,
  MapPin,
  Phone,
  Mail,
  Ticket,
  ShoppingBag,
  CalendarClock,
  Loader2,
} from 'lucide-react';
import { api } from '../api';
import {
  formatVND,
  formatDots,
  parseDots,
  formatDateTime,
  ORDER_STATUS_MAP,
  IMAGE_PRESETS,
} from '../utils/format';

const EMPTY_FORM = {
  name: '',
  category_id: 1,
  cost_price: '',
  price: '',
  original_price: '',
  stock: 10,
  image_url: '/images/laptop.svg',
  badge: '',
  description: '',
  is_featured: false,
};

const CUSTOMER_SORT_OPTIONS = [
  { value: 'spent_desc', label: 'Chi tiêu cao nhất' },
  { value: 'orders_desc', label: 'Nhiều đơn nhất' },
  { value: 'recent_desc', label: 'Mua gần nhất' },
  { value: 'name_asc', label: 'Tên A → Z' },
];

// Chuẩn hóa nhẹ dữ liệu khách hàng để tương thích an toàn với phản hồi API
function normalizeCustomer(c, idx) {
  const addresses = Array.isArray(c.addresses)
    ? c.addresses.filter(Boolean)
    : Array.isArray(c.shipping_addresses)
      ? c.shipping_addresses.filter(Boolean)
      : c.latest_address || c.primary_address || c.shipping_address
        ? [c.latest_address || c.primary_address || c.shipping_address]
        : [];

  const latestAddress =
    c.latest_address || c.primary_address || c.shipping_address || addresses[0] || '';

  const uniqueAddresses = Array.from(
    new Set([latestAddress, ...addresses].map((a) => String(a || '').trim()).filter(Boolean))
  );

  const productsSummary = Array.isArray(c.products_summary)
    ? c.products_summary
    : Array.isArray(c.purchased_products)
      ? c.purchased_products
      : Array.isArray(c.products)
        ? c.products
        : [];

  const orders = Array.isArray(c.orders) ? c.orders : [];

  const isRegistered =
    typeof c.is_registered === 'boolean'
      ? c.is_registered
      : c.account_type === 'registered' ||
        c.account_type === 'member' ||
        Boolean(c.user_id);

  const orderCount = Number(
    c.valid_order_count ??
      c.valid_orders ??
      c.order_count ??
      c.total_orders ??
      orders.filter((o) => o.status !== 'cancelled').length
  );
  const cancelledOrders = Number(
    c.cancelled_order_count ??
      c.cancelled_orders ??
      c.cancelled_count ??
      orders.filter((o) => o.status === 'cancelled').length
  );
  const totalItems = Number(
    c.total_items ??
      c.total_quantity ??
      productsSummary.reduce((sum, p) => sum + Number(p.total_qty ?? p.quantity ?? p.total_quantity ?? 0), 0)
  );
  const totalSpent = Number(c.total_spent ?? c.total_revenue ?? 0);

  return {
    key: c.key || c.customer_key || c.id || c.user_id || c.phone || c.email || `customer_${idx}`,
    name: c.name || c.full_name || c.customer_name || 'Khách hàng',
    email: c.email || c.customer_email || '',
    phone: c.phone || c.customer_phone || '',
    isRegistered,
    latestAddress,
    addresses: uniqueAddresses,
    orderCount,
    cancelledOrders,
    totalItems,
    totalSpent,
    lastOrderAt: c.last_order_at || c.latest_order_at || orders[0]?.created_at || '',
    productsSummary: productsSummary.map((p, pIdx) => ({
      key: p.product_id || p.id || `${p.product_name || p.name || 'sp'}_${pIdx}`,
      name: p.product_name || p.name || 'Sản phẩm',
      imageUrl: p.image_url || '/images/product-default.svg',
      quantity: Number(p.total_qty ?? p.quantity ?? p.total_quantity ?? 0),
      totalAmount: Number(
        p.total_amount ??
          p.total_spent ??
          Number(p.unit_price || p.price || 0) * Number(p.total_qty ?? p.quantity ?? p.total_quantity ?? 0)
      ),
    })),
    orders,
  };
}

export default function AdminDashboard({ categories = [], onDataChanged, showToast }) {
  const [tab, setTab] = useState('products'); // products | orders | customers
  const [stats, setStats] = useState(null);
  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [orderFilter, setOrderFilter] = useState('all');

  // Bộ lọc sản phẩm trong Admin
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [stockFilter, setStockFilter] = useState('all');

  // Chỉnh nhanh giá gốc / giá bán ra / tồn kho ngay trên bảng
  const [drafts, setDrafts] = useState({});
  const [savingRowId, setSavingRowId] = useState(null);

  // Modal thêm / sửa chi tiết sản phẩm
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);

  // Tab Khách hàng
  const [customers, setCustomers] = useState([]);
  const [customerSummary, setCustomerSummary] = useState(null);
  const [customerSearch, setCustomerSearch] = useState('');
  const [customerSort, setCustomerSort] = useState('spent_desc');
  const [loadingCustomers, setLoadingCustomers] = useState(false);
  const [exportingCsv, setExportingCsv] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState(null);

  const loadAll = useCallback(async () => {
    try {
      const [sRes, pRes, oRes] = await Promise.all([
        api.getAdminStats(),
        api.getAdminProducts({ limit: 200 }),
        api.getAdminOrders(orderFilter),
      ]);
      setStats(sRes.stats);
      setProducts(pRes.products || []);
      setOrders(oRes.orders || []);
    } catch (err) {
      showToast(err.message, true);
    }
  }, [orderFilter, showToast]);

  const loadCustomers = useCallback(
    async (searchValue = customerSearch, sortValue = customerSort) => {
      setLoadingCustomers(true);
      try {
        const res = await api.getAdminCustomers({
          search: searchValue.trim(),
          sort: sortValue,
        });
        const list = (res.customers || []).map(normalizeCustomer);
        setCustomers(list);
        if (res.summary) {
          setCustomerSummary({
            total_customers: Number(res.summary.total_customers ?? list.length),
            registered_customers: Number(
              res.summary.registered_customers ??
                res.summary.member_customers ??
                list.filter((c) => c.isRegistered).length
            ),
            total_valid_orders: Number(
              res.summary.total_valid_orders ??
                res.summary.valid_orders ??
                res.summary.total_orders ??
                list.reduce((sum, c) => sum + c.orderCount, 0)
            ),
            total_revenue: Number(
              res.summary.total_revenue ??
                res.summary.total_spent ??
                list.reduce((sum, c) => sum + c.totalSpent, 0)
            ),
          });
        } else {
          setCustomerSummary({
            total_customers: list.length,
            registered_customers: list.filter((c) => c.isRegistered).length,
            total_valid_orders: list.reduce((sum, c) => sum + c.orderCount, 0),
            total_revenue: list.reduce((sum, c) => sum + c.totalSpent, 0),
          });
        }
      } catch (err) {
        showToast(err.message, true);
      } finally {
        setLoadingCustomers(false);
      }
    },
    [customerSearch, customerSort, showToast]
  );

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  // Tải danh sách khách hàng (debounce nhẹ khi gõ tìm kiếm)
  useEffect(() => {
    const delay = customerSearch ? 220 : 0;
    const timer = setTimeout(() => {
      loadCustomers(customerSearch, customerSort);
    }, delay);
    return () => clearTimeout(timer);
  }, [customerSearch, customerSort, loadCustomers]);

  // Đóng modal bằng phím Escape
  useEffect(() => {
    if (!selectedCustomer && !modalOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (selectedCustomer) setSelectedCustomer(null);
        else if (modalOpen) setModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedCustomer, modalOpen]);

  // Lọc danh sách sản phẩm trong bảng Admin
  const filteredProducts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return products.filter((p) => {
      if (q && !p.name.toLowerCase().includes(q) && !(p.category_name || '').toLowerCase().includes(q)) {
        return false;
      }
      if (categoryFilter !== 'all' && String(p.category_id) !== String(categoryFilter)) {
        return false;
      }
      if (stockFilter === 'low' && !(Number(p.stock) > 0 && Number(p.stock) <= 10)) {
        return false;
      }
      if (stockFilter === 'out' && Number(p.stock) !== 0) {
        return false;
      }
      return true;
    });
  }, [products, searchTerm, categoryFilter, stockFilter]);

  // Tính tổng số lượng, vốn tồn kho & lợi nhuận theo danh sách đang hiển thị
  const filteredSummary = useMemo(() => {
    let totalUnits = 0;
    let totalCostValue = 0;
    let totalRetailValue = 0;

    for (const p of filteredProducts) {
      const d = drafts[p.id];
      const stock = d?.stock !== undefined ? Number(d.stock) || 0 : Number(p.stock) || 0;
      const cost = d?.cost_price !== undefined ? Number(d.cost_price) || 0 : Number(p.cost_price) || 0;
      const price = d?.price !== undefined ? Number(d.price) || 0 : Number(p.price) || 0;

      totalUnits += stock;
      totalCostValue += cost * stock;
      totalRetailValue += price * stock;
    }

    return {
      skuCount: filteredProducts.length,
      totalUnits,
      totalCostValue,
      totalRetailValue,
      expectedProfit: totalRetailValue - totalCostValue,
    };
  }, [filteredProducts, drafts]);

  function getRowValues(product) {
    const d = drafts[product.id];
    return {
      cost_price: d?.cost_price !== undefined ? d.cost_price : Number(product.cost_price || 0),
      price: d?.price !== undefined ? d.price : Number(product.price || 0),
      stock: d?.stock !== undefined ? d.stock : Number(product.stock || 0),
    };
  }

  function isRowDirty(product) {
    const d = drafts[product.id];
    if (!d) return false;
    return (
      Number(d.cost_price) !== Number(product.cost_price || 0) ||
      Number(d.price) !== Number(product.price || 0) ||
      Number(d.stock) !== Number(product.stock || 0)
    );
  }

  function updateDraft(product, field, value) {
    const current = getRowValues(product);
    const cleaned = value === '' ? '' : Math.max(0, Number(value));
    setDrafts((prev) => ({
      ...prev,
      [product.id]: {
        ...current,
        [field]: cleaned,
      },
    }));
  }

  function resetDraft(productId) {
    setDrafts((prev) => {
      const next = { ...prev };
      delete next[productId];
      return next;
    });
  }

  async function saveInlineRow(product) {
    const vals = getRowValues(product);
    if (vals.price === '' || Number(vals.price) < 0) {
      showToast('Giá bán ra không hợp lệ.', true);
      return;
    }
    setSavingRowId(product.id);
    try {
      await api.updateAdminProductPricing(product.id, {
        cost_price: Number(vals.cost_price || 0),
        price: Number(vals.price),
        stock: Math.max(0, Math.floor(Number(vals.stock || 0))),
      });
      resetDraft(product.id);
      showToast(`Đã cập nhật giá & tồn kho cho "${product.name}".`);
      await loadAll();
      onDataChanged?.();
    } catch (err) {
      showToast(err.message, true);
    } finally {
      setSavingRowId(null);
    }
  }

  function openCreate() {
    setEditingId(null);
    setForm({
      ...EMPTY_FORM,
      category_id: categories[0]?.id || 1,
    });
    setModalOpen(true);
  }

  function openEdit(product) {
    setEditingId(product.id);
    setForm({
      name: product.name,
      category_id: product.category_id,
      cost_price: product.cost_price ?? 0,
      price: product.price,
      original_price: product.original_price || '',
      stock: product.stock,
      image_url: product.image_url || '/images/product-default.svg',
      badge: product.badge || '',
      description: product.description || '',
      is_featured: Boolean(product.is_featured),
    });
    setModalOpen(true);
  }

  function applyMarkup(percent) {
    const cost = Number(form.cost_price || 0);
    if (cost <= 0) {
      showToast('Hãy nhập Giá gốc trước khi tính theo % lãi.', true);
      return;
    }
    const selling = Math.round((cost * (1 + percent / 100)) / 10000) * 10000;
    setForm((prev) => ({ ...prev, price: selling }));
  }

  async function handleImageUpload(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    try {
      const res = await api.uploadAdminProductImage(file);
      setForm((prev) => ({ ...prev, image_url: res.image_url }));
      showToast('Đã tải ảnh sản phẩm từ máy tính lên.');
    } catch (err) {
      showToast(err.message, true);
    } finally {
      setUploadingImage(false);
      e.target.value = '';
    }
  }

  async function handleSaveProduct(e) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        ...form,
        category_id: Number(form.category_id),
        cost_price: Math.max(0, Number(form.cost_price || 0)),
        price: Number(form.price),
        original_price: form.original_price ? Number(form.original_price) : null,
        stock: Math.max(0, Number(form.stock || 0)),
        badge: form.badge.trim() || null,
      };
      if (editingId) {
        await api.updateAdminProduct(editingId, payload);
        resetDraft(editingId);
        showToast('Đã cập nhật sản phẩm.');
      } else {
        await api.createAdminProduct(payload);
        showToast('Đã thêm sản phẩm mới.');
      }
      setModalOpen(false);
      await loadAll();
      onDataChanged?.();
    } catch (err) {
      showToast(err.message, true);
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteProduct(product) {
    if (!window.confirm(`Bạn có chắc muốn xóa "${product.name}"?`)) return;
    try {
      await api.deleteAdminProduct(product.id);
      resetDraft(product.id);
      showToast('Đã xóa sản phẩm.');
      await loadAll();
      onDataChanged?.();
    } catch (err) {
      showToast(err.message, true);
    }
  }

  async function handleStatusChange(orderId, newStatus) {
    try {
      await api.updateAdminOrderStatus(orderId, newStatus);
      showToast('Đã cập nhật trạng thái đơn hàng.');
      await Promise.all([loadAll(), loadCustomers(customerSearch, customerSort)]);
    } catch (err) {
      showToast(err.message, true);
    }
  }

  async function handleExportCustomersCsv() {
    setExportingCsv(true);
    try {
      const { blob, filename } = await api.exportAdminCustomersCsv({
        search: customerSearch.trim(),
        sort: customerSort,
      });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
      showToast(`Đã xuất file ${filename} thành công!`);
    } catch (err) {
      showToast(err.message || 'Không thể xuất file Excel (.csv).', true);
    } finally {
      setExportingCsv(false);
    }
  }

  const formCost = Number(form.cost_price || 0);
  const formPrice = Number(form.price || 0);
  const formProfit = formPrice - formCost;
  const formMargin = formCost > 0 ? Math.round((formProfit / formCost) * 100) : 0;

  const customerTabCount = customerSummary?.total_customers ?? customers.length;
  const guestCustomerCount = Math.max(
    0,
    (customerSummary?.total_customers ?? customers.length) -
      (customerSummary?.registered_customers ?? 0)
  );

  return (
    <section className="container page-section admin-dashboard-section">
      <div className="section-header admin-dashboard-header">
        <div>
          <span className="admin-section-eyebrow">BẢNG ĐIỀU KHIỂN · NDTECH</span>
          <h1>Quản trị cửa hàng</h1>
        </div>

        <div className="admin-tabs" role="tablist" aria-label="Khu vực quản trị">
          <button
            role="tab"
            aria-selected={tab === 'products'}
            className={`admin-tab-btn ${tab === 'products' ? 'active' : ''}`}
            onClick={() => setTab('products')}
          >
            <Package size={15} />
            <span>Kho &amp; Giá sản phẩm</span>
            <span className="admin-tab-count">{products.length}</span>
          </button>

          <button
            role="tab"
            aria-selected={tab === 'orders'}
            className={`admin-tab-btn ${tab === 'orders' ? 'active' : ''}`}
            onClick={() => setTab('orders')}
          >
            <ClipboardList size={15} />
            <span>Đơn hàng</span>
            <span className="admin-tab-count">{stats?.total_orders ?? orders.length}</span>
          </button>

          <button
            role="tab"
            aria-selected={tab === 'customers'}
            className={`admin-tab-btn admin-tab-highlight ${tab === 'customers' ? 'active' : ''}`}
            onClick={() => setTab('customers')}
          >
            <Users size={15} />
            <span>Khách hàng</span>
            <span className="admin-tab-count">{customerTabCount}</span>
          </button>
        </div>
      </div>

      {stats && tab !== 'customers' && (
        <div className="stats-grid">
          <div className="stat-card">
            <span>Doanh thu đơn hàng</span>
            <strong style={{ color: 'var(--primary)' }}>{formatVND(stats.total_revenue)}</strong>
            <div className="stat-sub">
              {stats.total_orders} đơn · {stats.pending_orders} chờ xác nhận
            </div>
          </div>

          <div className="stat-card">
            <span>Số lượng mẫu sản phẩm</span>
            <strong>{stats.total_products} mẫu</strong>
            <div className="stat-sub">
              {stats.low_stock_products} sắp hết (≤10) · {stats.out_of_stock_products} hết hàng
            </div>
          </div>

          <div className="stat-card">
            <span>Tổng số lượng tồn kho</span>
            <strong style={{ color: '#4f46e5' }}>
              {Number(stats.total_stock_units || 0).toLocaleString('vi-VN')} chiếc
            </strong>
            <div className="stat-sub">Tổng hàng đang có trong kho</div>
          </div>

          <div className="stat-card">
            <span>Tổng vốn tồn kho (Giá gốc)</span>
            <strong>{formatVND(stats.inventory_cost_value)}</strong>
            <div className="stat-sub">Giá bán dự kiến: {formatVND(stats.inventory_retail_value)}</div>
          </div>

          <div className="stat-card">
            <span>Lợi nhuận dự kiến từ kho</span>
            <strong style={{ color: 'var(--success)' }}>{formatVND(stats.inventory_expected_profit)}</strong>
            <div className="stat-sub">{stats.total_customers} khách hàng đã đăng ký</div>
          </div>
        </div>
      )}

      {tab === 'products' && (
        <div className="card-box">
          <div className="admin-toolbar">
            <div className="admin-filters">
              <input
                type="text"
                className="admin-search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Tìm tên sản phẩm..."
              />
              <select
                className="sort-select"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
              >
                <option value="all">Tất cả danh mục</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <select
                className="sort-select"
                value={stockFilter}
                onChange={(e) => setStockFilter(e.target.value)}
              >
                <option value="all">Mọi tình trạng kho</option>
                <option value="low">Sắp hết hàng (1–10)</option>
                <option value="out">Đã hết hàng (0)</option>
              </select>
            </div>

            <button className="btn btn-primary btn-sm" onClick={openCreate}>
              <Plus size={16} />
              <span>Thêm sản phẩm</span>
            </button>
          </div>

          <div className="summary-strip">
            <span>
              Đang hiển thị: <strong>{filteredSummary.skuCount} mẫu</strong>
            </span>
            <span>
              Tổng số lượng:{' '}
              <strong>{filteredSummary.totalUnits.toLocaleString('vi-VN')} chiếc</strong>
            </span>
            <span>
              Tổng vốn (giá gốc): <strong>{formatVND(filteredSummary.totalCostValue)}</strong>
            </span>
            <span>
              Lãi gộp dự kiến:{' '}
              <strong style={{ color: 'var(--success)' }}>
                {formatVND(filteredSummary.expectedProfit)}
              </strong>
            </span>
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Sản phẩm</th>
                  <th>Giá gốc (Nhập)</th>
                  <th>Giá bán ra</th>
                  <th>Lợi nhuận / sp</th>
                  <th>Số lượng kho</th>
                  <th style={{ textAlign: 'right' }}>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {filteredProducts.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 32 }}>
                      Không có sản phẩm nào phù hợp bộ lọc.
                    </td>
                  </tr>
                ) : (
                  filteredProducts.map((p) => {
                    const vals = getRowValues(p);
                    const dirty = isRowDirty(p);
                    const costNum = Number(vals.cost_price || 0);
                    const priceNum = Number(vals.price || 0);
                    const profit = priceNum - costNum;
                    const marginPct = costNum > 0 ? Math.round((profit / costNum) * 100) : null;

                    return (
                      <tr key={p.id}>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                            <img
                              src={p.image_url || '/images/product-default.svg'}
                              alt={p.name}
                              style={{
                                width: 42,
                                height: 42,
                                objectFit: 'contain',
                                background: 'var(--surface-alt)',
                                borderRadius: 8,
                                padding: 4,
                                flexShrink: 0,
                              }}
                            />
                            <div>
                              <div style={{ fontWeight: 600 }}>{p.name}</div>
                              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                                {p.category_name}
                                {p.badge ? ` · ${p.badge}` : ''}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td>
                          <input
                            type="text"
                            inputMode="numeric"
                            className={`inline-input ${
                              Number(vals.cost_price) !== Number(p.cost_price || 0) ? 'dirty' : ''
                            }`}
                            value={formatDots(vals.cost_price)}
                            onChange={(e) => updateDraft(p, 'cost_price', parseDots(e.target.value))}
                            placeholder="0"
                            aria-label={`Giá gốc ${p.name}`}
                          />
                        </td>

                        <td>
                          <input
                            type="text"
                            inputMode="numeric"
                            className={`inline-input ${
                              Number(vals.price) !== Number(p.price || 0) ? 'dirty' : ''
                            }`}
                            value={formatDots(vals.price)}
                            onChange={(e) => updateDraft(p, 'price', parseDots(e.target.value))}
                            placeholder="0"
                            aria-label={`Giá bán ra ${p.name}`}
                          />
                        </td>

                        <td>
                          <div className={profit >= 0 ? 'profit-positive' : 'profit-negative'}>
                            {profit >= 0 ? '+' : ''}
                            {formatVND(profit)}
                          </div>
                          <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                            {marginPct !== null
                              ? `${marginPct >= 0 ? '+' : ''}${marginPct}% trên giá gốc`
                              : 'Chưa có giá gốc'}
                          </div>
                        </td>

                        <td>
                          <div className="inline-stock-wrap">
                            <button
                              type="button"
                              className="inline-stock-btn"
                              onClick={() => updateDraft(p, 'stock', Math.max(0, Number(vals.stock || 0) - 1))}
                            >
                              -
                            </button>
                            <input
                              type="number"
                              min="0"
                              className={`inline-stock-input ${
                                Number(vals.stock) !== Number(p.stock || 0) ? 'dirty' : ''
                              }`}
                              value={vals.stock}
                              onChange={(e) => updateDraft(p, 'stock', e.target.value)}
                              aria-label={`Số lượng ${p.name}`}
                            />
                            <button
                              type="button"
                              className="inline-stock-btn"
                              onClick={() => updateDraft(p, 'stock', Number(vals.stock || 0) + 1)}
                            >
                              +
                            </button>
                          </div>
                        </td>

                        <td style={{ textAlign: 'right' }}>
                          <div style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                            {dirty && (
                              <>
                                <button
                                  className="btn btn-primary btn-sm"
                                  disabled={savingRowId === p.id}
                                  onClick={() => saveInlineRow(p)}
                                  title="Lưu thay đổi giá & tồn kho"
                                >
                                  <Check size={14} />
                                  <span>{savingRowId === p.id ? '...' : 'Lưu'}</span>
                                </button>
                                <button
                                  className="btn btn-ghost btn-sm"
                                  onClick={() => resetDraft(p.id)}
                                  title="Hoàn tác"
                                >
                                  <RotateCcw size={14} />
                                </button>
                              </>
                            )}
                            <button
                              className="btn btn-secondary btn-sm"
                              onClick={() => openEdit(p)}
                              title="Sửa đầy đủ thông tin"
                            >
                              <Pencil size={14} />
                            </button>
                            <button
                              className="btn btn-danger btn-sm"
                              onClick={() => handleDeleteProduct(p)}
                              title="Xóa sản phẩm"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'orders' && (
        <div className="card-box">
          <div className="admin-toolbar">
            <strong>Quản lý đơn hàng</strong>
            <select
              className="sort-select"
              value={orderFilter}
              onChange={(e) => setOrderFilter(e.target.value)}
            >
              <option value="all">Tất cả trạng thái</option>
              <option value="pending">Chờ xác nhận</option>
              <option value="confirmed">Đã xác nhận</option>
              <option value="shipping">Đang giao hàng</option>
              <option value="completed">Hoàn thành</option>
              <option value="cancelled">Đã hủy</option>
            </select>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Mã đơn</th>
                  <th>Khách hàng</th>
                  <th>Sản phẩm</th>
                  <th>Tổng tiền</th>
                  <th>Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                {orders.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 32 }}>
                      Chưa có đơn hàng nào.
                    </td>
                  </tr>
                ) : (
                  orders.map((order) => (
                    <tr key={order.id}>
                      <td>
                        <strong style={{ fontFamily: 'var(--font-mono)' }}>{order.order_code}</strong>
                        <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                          {formatDateTime(order.created_at)}
                        </div>
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{order.customer_name}</div>
                        <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                          {order.customer_phone} · {order.shipping_address}
                        </div>
                      </td>
                      <td>
                        {(order.items || []).map((i) => (
                          <div key={i.id} style={{ fontSize: '0.84rem' }}>
                            {i.product_name} × {i.quantity}
                          </div>
                        ))}
                      </td>
                      <td>
                        <strong style={{ color: 'var(--primary)', fontFamily: 'var(--font-mono)' }}>
                          {formatVND(order.total_amount)}
                        </strong>
                      </td>
                      <td>
                        <select
                          className="sort-select"
                          value={order.status}
                          onChange={(e) => handleStatusChange(order.id, e.target.value)}
                        >
                          {Object.entries(ORDER_STATUS_MAP).map(([key, val]) => (
                            <option key={key} value={key}>
                              {val.label}
                            </option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'customers' && (
        <div className="customers-tab-panel">
          <div className="stats-grid customer-stats-grid">
            <div className="stat-card customer-stat-card">
              <div className="customer-stat-head">
                <span>Tổng khách hàng</span>
                <span className="customer-stat-icon" aria-hidden="true">
                  <Users size={16} />
                </span>
              </div>
              <strong>
                {Number(customerSummary?.total_customers ?? 0).toLocaleString('vi-VN')}
              </strong>
              <div className="stat-sub">Gồm cả thành viên &amp; khách đặt nhanh</div>
            </div>

            <div className="stat-card customer-stat-card">
              <div className="customer-stat-head">
                <span>Khách thành viên</span>
                <span className="customer-stat-icon is-success" aria-hidden="true">
                  <UserCheck size={16} />
                </span>
              </div>
              <strong style={{ color: 'var(--success)' }}>
                {Number(customerSummary?.registered_customers ?? 0).toLocaleString('vi-VN')}
              </strong>
              <div className="stat-sub">{guestCustomerCount} khách đặt nhanh chưa đăng ký</div>
            </div>

            <div className="stat-card customer-stat-card">
              <div className="customer-stat-head">
                <span>Đơn hàng hợp lệ</span>
                <span className="customer-stat-icon is-indigo" aria-hidden="true">
                  <PackageCheck size={16} />
                </span>
              </div>
              <strong>
                {Number(customerSummary?.total_valid_orders ?? 0).toLocaleString('vi-VN')} đơn
              </strong>
              <div className="stat-sub">Không tính đơn đã hủy</div>
            </div>

            <div className="stat-card customer-stat-card">
              <div className="customer-stat-head">
                <span>Tổng doanh thu khách hàng</span>
                <span className="customer-stat-icon is-lacquer" aria-hidden="true">
                  <TrendingUp size={16} />
                </span>
              </div>
              <strong style={{ color: 'var(--lacquer)' }}>
                {formatVND(customerSummary?.total_revenue ?? 0)}
              </strong>
              <div className="stat-sub">Tính trên các đơn hợp lệ</div>
            </div>
          </div>

          <div className="card-box">
            <div className="admin-toolbar customer-toolbar">
              <div className="admin-filters customer-filters">
                <div className="customer-search-wrap">
                  <Search size={15} className="customer-search-icon" aria-hidden="true" />
                  <input
                    type="text"
                    className="admin-search customer-search-input"
                    value={customerSearch}
                    onChange={(e) => setCustomerSearch(e.target.value)}
                    placeholder="Tìm theo tên, SĐT, email, địa chỉ, sản phẩm đã mua..."
                  />
                  {customerSearch && (
                    <button
                      type="button"
                      className="customer-search-clear"
                      onClick={() => setCustomerSearch('')}
                      aria-label="Xóa từ khóa tìm kiếm khách hàng"
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>

                <select
                  className="sort-select"
                  value={customerSort}
                  onChange={(e) => setCustomerSort(e.target.value)}
                  aria-label="Sắp xếp khách hàng"
                >
                  {CUSTOMER_SORT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                className="btn btn-sm customer-export-btn"
                onClick={handleExportCustomersCsv}
                disabled={exportingCsv}
              >
                {exportingCsv ? (
                  <Loader2 size={15} className="admin-spin" />
                ) : (
                  <Download size={15} />
                )}
                <span>{exportingCsv ? 'Đang xuất...' : 'Xuất Excel (.csv)'}</span>
              </button>
            </div>

            <div className="table-wrap">
              <table className="customers-table">
                <thead>
                  <tr>
                    <th>Khách hàng</th>
                    <th>Số điện thoại</th>
                    <th>Địa chỉ giao hàng</th>
                    <th>Đơn &amp; SP</th>
                    <th>Sản phẩm nổi bật</th>
                    <th style={{ textAlign: 'right' }}>Tổng chi tiêu</th>
                    <th>Mua gần nhất</th>
                    <th style={{ textAlign: 'right' }}>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {loadingCustomers ? (
                    <tr>
                      <td colSpan={8} className="customer-table-empty">
                        <div className="customer-loading-inline">
                          <Loader2 size={17} className="admin-spin" />
                          <span>Đang tải danh sách khách hàng...</span>
                        </div>
                      </td>
                    </tr>
                  ) : customers.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="customer-table-empty">
                        Không tìm thấy khách hàng nào phù hợp bộ lọc.
                      </td>
                    </tr>
                  ) : (
                    customers.map((c) => {
                      const extraAddresses = Math.max(0, c.addresses.length - 1);
                      const topProducts = c.productsSummary.slice(0, 2);
                      const extraProducts = Math.max(0, c.productsSummary.length - topProducts.length);

                      return (
                        <tr key={c.key} className="customer-row">
                          <td>
                            <div className="customer-identity">
                              <span
                                className={`customer-avatar ${c.isRegistered ? 'is-member' : ''}`}
                                aria-hidden="true"
                              >
                                {c.name.charAt(0).toUpperCase()}
                              </span>
                              <div className="customer-identity-meta">
                                <button
                                  type="button"
                                  className="customer-name-btn"
                                  onClick={() => setSelectedCustomer(c)}
                                >
                                  {c.name}
                                </button>
                                <div className="customer-sub-row">
                                  <span
                                    className={`customer-type-badge ${
                                      c.isRegistered ? 'is-member' : 'is-guest'
                                    }`}
                                  >
                                    {c.isRegistered ? 'Thành viên' : 'Đặt nhanh'}
                                  </span>
                                  {c.email && (
                                    <span className="customer-email" title={c.email}>
                                      {c.email}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          </td>

                          <td>
                            <span className="customer-phone-mono">
                              {c.phone || '—'}
                            </span>
                          </td>

                          <td>
                            <div className="customer-address-cell">
                              <span className="customer-address-text" title={c.latestAddress}>
                                {c.latestAddress || 'Chưa cập nhật'}
                              </span>
                              {extraAddresses > 0 && (
                                <span className="customer-extra-pill">
                                  +{extraAddresses} địa chỉ khác
                                </span>
                              )}
                            </div>
                          </td>

                          <td>
                            <div className="customer-orders-metric">
                              <strong>
                                {c.orderCount} đơn · {c.totalItems} SP
                              </strong>
                              {c.cancelledOrders > 0 && (
                                <span className="customer-cancelled-note">
                                  ({c.cancelledOrders} đơn hủy)
                                </span>
                              )}
                            </div>
                          </td>

                          <td>
                            {topProducts.length === 0 ? (
                              <span className="text-muted-sm">Chưa có sản phẩm</span>
                            ) : (
                              <div className="customer-top-products">
                                {topProducts.map((item) => (
                                  <span key={item.key} className="customer-product-line" title={item.name}>
                                    {item.name}
                                  </span>
                                ))}
                                {extraProducts > 0 && (
                                  <span className="customer-extra-pill">
                                    +{extraProducts} SP khác
                                  </span>
                                )}
                              </div>
                            )}
                          </td>

                          <td style={{ textAlign: 'right' }}>
                            <strong className="customer-spent-mono">
                              {formatVND(c.totalSpent)}
                            </strong>
                          </td>

                          <td>
                            <span className="customer-date-cell">
                              {c.lastOrderAt ? formatDateTime(c.lastOrderAt) : '—'}
                            </span>
                          </td>

                          <td style={{ textAlign: 'right' }}>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm customer-detail-btn"
                              onClick={() => setSelectedCustomer(c)}
                            >
                              <Eye size={14} />
                              <span>Xem chi tiết</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Modal thêm / sửa sản phẩm */}
      {modalOpen && (
        <div className="overlay" onClick={() => setModalOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>{editingId ? 'Chỉnh sửa sản phẩm' : 'Thêm sản phẩm mới'}</h2>
              <button className="btn btn-ghost btn-icon" onClick={() => setModalOpen(false)}>
                <X size={20} />
              </button>
            </div>
            <div className="modal-body">
              <form onSubmit={handleSaveProduct}>
                <div className="form-group">
                  <label>Tên sản phẩm *</label>
                  <input
                    className="form-control"
                    required
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="VD: Chuột Gaming Không dây Pro"
                  />
                </div>
                <div className="form-group">
                  <label>Danh mục *</label>
                  <select
                    className="form-control"
                    value={form.category_id}
                    onChange={(e) => setForm({ ...form, category_id: e.target.value })}
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="form-group">
                  <label>Hình ảnh sản phẩm (tải từ máy tính hoặc chọn mẫu)</label>
                  <div className="image-upload-box">
                    <div className="image-preview-thumb">
                      <img
                        src={form.image_url || '/images/product-default.svg'}
                        alt="Xem trước sản phẩm"
                      />
                    </div>
                    <div className="upload-controls">
                      <label className={`upload-btn-label ${uploadingImage ? 'disabled' : ''}`}>
                        <Upload size={15} />
                        <span>{uploadingImage ? 'Đang tải ảnh lên...' : 'Tải ảnh từ máy tính'}</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
                          style={{ display: 'none' }}
                          disabled={uploadingImage}
                          onChange={handleImageUpload}
                        />
                      </label>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                        Hỗ trợ JPG, PNG, WebP, GIF, SVG (tối đa 5MB).
                      </div>
                      <select
                        className="form-control"
                        style={{ padding: '6px 10px', fontSize: '0.84rem' }}
                        value={
                          IMAGE_PRESETS.some((img) => img.value === form.image_url)
                            ? form.image_url
                            : ''
                        }
                        onChange={(e) => {
                          if (e.target.value) setForm({ ...form, image_url: e.target.value });
                        }}
                      >
                        <option value="">
                          {form.image_url?.startsWith('/api/uploads/') ||
                          form.image_url?.startsWith('/uploads/')
                            ? '✓ Đang dùng ảnh tải từ máy tính'
                            : 'Hoặc chọn ảnh minh họa có sẵn...'}
                        </option>
                        {IMAGE_PRESETS.map((img) => (
                          <option key={img.value} value={img.value}>
                            {img.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                <div className="form-grid">
                  <div className="form-group">
                    <label>Giá gốc / Giá nhập (VNĐ) *</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      required
                      className="form-control"
                      value={formatDots(form.cost_price)}
                      onChange={(e) => setForm({ ...form, cost_price: parseDots(e.target.value) })}
                      placeholder="VD: 1.500.000 (chỉ Admin thấy)"
                    />
                  </div>
                  <div className="form-group">
                    <label>Giá bán ra (VNĐ) *</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      required
                      className="form-control"
                      value={formatDots(form.price)}
                      onChange={(e) => setForm({ ...form, price: parseDots(e.target.value) })}
                      placeholder="VD: 1.990.000 (khách hàng thấy)"
                    />
                  </div>
                </div>

                <div className="markup-row">
                  <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                    Tính nhanh giá bán từ giá gốc:
                  </span>
                  {[15, 25, 35, 50].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      className="btn btn-secondary btn-sm"
                      style={{ height: 28, padding: '0 10px', fontSize: '0.78rem' }}
                      onClick={() => applyMarkup(pct)}
                    >
                      +{pct}%
                    </button>
                  ))}
                </div>

                {(formCost > 0 || formPrice > 0) && (
                  <div className="profit-preview">
                    <span>Lợi nhuận dự kiến mỗi sản phẩm:</span>
                    <strong className={formProfit >= 0 ? 'profit-positive' : 'profit-negative'}>
                      {formProfit >= 0 ? '+' : ''}
                      {formatVND(formProfit)}{' '}
                      {formCost > 0 ? `(${formMargin >= 0 ? '+' : ''}${formMargin}%)` : ''}
                    </strong>
                  </div>
                )}

                <div className="form-grid">
                  <div className="form-group">
                    <label>Giá niêm yết gạch ngang (tuỳ chọn)</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      className="form-control"
                      value={formatDots(form.original_price)}
                      onChange={(e) => setForm({ ...form, original_price: parseDots(e.target.value) })}
                      placeholder="VD: 2.290.000 (tạo nhãn giảm giá %)"
                    />
                  </div>
                  <div className="form-group">
                    <label>Số lượng tồn kho *</label>
                    <input
                      type="number"
                      min="0"
                      required
                      className="form-control"
                      value={form.stock}
                      onChange={(e) => setForm({ ...form, stock: e.target.value })}
                    />
                  </div>
                </div>

                <div className="form-group">
                  <label>Nhãn nổi bật (VD: Mới, Hot, Bán chạy)</label>
                  <input
                    className="form-control"
                    value={form.badge}
                    onChange={(e) => setForm({ ...form, badge: e.target.value })}
                  />
                </div>

                <div className="form-group">
                  <label>Mô tả sản phẩm</label>
                  <textarea
                    rows={3}
                    className="form-control"
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                  />
                </div>
                <button className="btn btn-primary" style={{ width: '100%' }} disabled={saving}>
                  {saving ? 'Đang lưu...' : editingId ? 'Lưu thay đổi' : 'Tạo sản phẩm'}
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Modal Chi tiết Khách hàng */}
      {selectedCustomer && (
        <div className="overlay" onClick={() => setSelectedCustomer(null)}>
          <div
            className="modal customer-detail-modal"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label={`Chi tiết khách hàng ${selectedCustomer.name}`}
          >
            <div className="modal-header customer-detail-header">
              <div className="customer-detail-title-group">
                <span
                  className={`customer-avatar customer-avatar-lg ${
                    selectedCustomer.isRegistered ? 'is-member' : ''
                  }`}
                  aria-hidden="true"
                >
                  {selectedCustomer.name.charAt(0).toUpperCase()}
                </span>
                <div>
                  <div className="customer-detail-name-row">
                    <h2>{selectedCustomer.name}</h2>
                    <span
                      className={`customer-type-badge ${
                        selectedCustomer.isRegistered ? 'is-member' : 'is-guest'
                      }`}
                    >
                      {selectedCustomer.isRegistered ? 'Thành viên' : 'Đặt nhanh'}
                    </span>
                  </div>
                  <p className="customer-detail-sub">
                    Hồ sơ mua hàng chi tiết tại hệ thống NDTech
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                onClick={() => setSelectedCustomer(null)}
                aria-label="Đóng chi tiết khách hàng"
              >
                <X size={20} />
              </button>
            </div>

            <div className="modal-body customer-detail-body">
              {/* Khối thông tin liên hệ & chỉ số */}
              <div className="customer-info-grid">
                <div className="customer-info-panel">
                  <h3>Thông tin liên hệ</h3>
                  <div className="customer-info-list">
                    <div className="customer-info-item">
                      <Phone size={15} />
                      <span>Số điện thoại:</span>
                      <strong className="customer-phone-mono">
                        {selectedCustomer.phone || 'Chưa cung cấp'}
                      </strong>
                    </div>
                    <div className="customer-info-item">
                      <Mail size={15} />
                      <span>Email:</span>
                      <strong>{selectedCustomer.email || 'Chưa cung cấp'}</strong>
                    </div>
                    <div className="customer-info-item">
                      <CalendarClock size={15} />
                      <span>Mua gần nhất:</span>
                      <strong>
                        {selectedCustomer.lastOrderAt
                          ? formatDateTime(selectedCustomer.lastOrderAt)
                          : 'Chưa có đơn'}
                      </strong>
                    </div>
                  </div>

                  <div className="customer-addresses-box">
                    <div className="customer-addresses-title">
                      <MapPin size={14} />
                      <span>
                        Địa chỉ giao hàng đã dùng ({selectedCustomer.addresses.length})
                      </span>
                    </div>
                    {selectedCustomer.addresses.length === 0 ? (
                      <p className="text-muted-sm">Chưa có địa chỉ giao hàng.</p>
                    ) : (
                      <ul className="customer-address-list">
                        {selectedCustomer.addresses.map((addr, i) => (
                          <li key={i}>{addr}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>

                <div className="customer-kpi-panel">
                  <div className="customer-kpi-item">
                    <span>Tổng chi tiêu hợp lệ</span>
                    <strong className="customer-kpi-revenue">
                      {formatVND(selectedCustomer.totalSpent)}
                    </strong>
                  </div>
                  <div className="customer-kpi-row">
                    <div className="customer-kpi-mini">
                      <span>Đơn hợp lệ</span>
                      <strong>{selectedCustomer.orderCount} đơn</strong>
                    </div>
                    <div className="customer-kpi-mini">
                      <span>Sản phẩm đã mua</span>
                      <strong>{selectedCustomer.totalItems} SP</strong>
                    </div>
                  </div>
                  {selectedCustomer.cancelledOrders > 0 && (
                    <div className="customer-kpi-cancelled">
                      Có {selectedCustomer.cancelledOrders} đơn đã hủy (không tính vào doanh thu)
                    </div>
                  )}
                </div>
              </div>

              {/* Khối Tổng hợp sản phẩm đã mua */}
              <div className="customer-block">
                <div className="customer-block-head">
                  <ShoppingBag size={16} />
                  <h3>Tổng hợp sản phẩm đã mua</h3>
                  <span className="customer-block-count">
                    {selectedCustomer.productsSummary.length} dòng sản phẩm
                  </span>
                </div>

                {selectedCustomer.productsSummary.length === 0 ? (
                  <div className="customer-block-empty">Khách hàng chưa có sản phẩm nào trong đơn hợp lệ.</div>
                ) : (
                  <div className="customer-products-grid">
                    {selectedCustomer.productsSummary.map((prod) => (
                      <div key={prod.key} className="customer-product-card">
                        <div className="customer-product-thumb">
                          <img src={prod.imageUrl} alt={prod.name} />
                        </div>
                        <div className="customer-product-meta">
                          <strong>{prod.name}</strong>
                          <div className="customer-product-nums">
                            <span className="customer-qty-pill">SL: ×{prod.quantity}</span>
                            <span className="customer-prod-amount">{formatVND(prod.totalAmount)}</span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Khối Lịch sử từng đơn hàng */}
              <div className="customer-block">
                <div className="customer-block-head">
                  <ClipboardList size={16} />
                  <h3>Lịch sử từng đơn hàng</h3>
                  <span className="customer-block-count">
                    {selectedCustomer.orders.length} đơn
                  </span>
                </div>

                {selectedCustomer.orders.length === 0 ? (
                  <div className="customer-block-empty">Chưa có lịch sử đơn hàng chi tiết.</div>
                ) : (
                  <div className="customer-orders-list">
                    {selectedCustomer.orders.map((ord) => {
                      const statusInfo = ORDER_STATUS_MAP[ord.status] || {
                        label: ord.status || 'Không rõ',
                        className: 'badge-amber',
                      };
                      const items = Array.isArray(ord.items) ? ord.items : [];

                      return (
                        <div key={ord.id || ord.order_code} className="customer-order-card">
                          <div className="customer-order-head">
                            <div className="customer-order-code-wrap">
                              <strong className="customer-order-code">
                                {ord.order_code || `#${ord.id}`}
                              </strong>
                              <span className="customer-order-date">
                                {formatDateTime(ord.created_at)}
                              </span>
                            </div>
                            <span className={`badge ${statusInfo.className}`}>
                              {statusInfo.label}
                            </span>
                          </div>

                          <div className="customer-order-meta">
                            {ord.shipping_address && (
                              <span className="customer-order-addr">
                                <MapPin size={13} />
                                <span>{ord.shipping_address}</span>
                              </span>
                            )}
                            {ord.voucher_code && (
                              <span className="customer-order-voucher">
                                <Ticket size={13} />
                                <span>
                                  {ord.voucher_code}
                                  {Number(ord.discount_amount || 0) > 0
                                    ? ` (−${formatVND(ord.discount_amount)})`
                                    : ''}
                                </span>
                              </span>
                            )}
                          </div>

                          {items.length > 0 && (
                            <div className="customer-order-items">
                              {items.map((item, idx) => {
                                const qty = Number(item.quantity || 0);
                                const lineTotal = Number(
                                  item.subtotal ??
                                    item.line_total ??
                                    Number(item.unit_price || item.price || 0) * qty
                                );
                                return (
                                  <div
                                    key={item.id || `${item.product_name}_${idx}`}
                                    className="customer-order-item-row"
                                  >
                                    <span className="customer-order-item-name">
                                      {item.product_name || item.name}{' '}
                                      <em>× {qty}</em>
                                    </span>
                                    <strong className="customer-order-item-total">
                                      {formatVND(lineTotal)}
                                    </strong>
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          <div className="customer-order-footer">
                            <span>Tổng đơn hàng</span>
                            <strong>{formatVND(ord.total_amount)}</strong>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
