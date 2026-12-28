import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { Plus, Pencil, Trash2, X, Check, RotateCcw, Upload } from 'lucide-react';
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

export default function AdminDashboard({ categories, onDataChanged, showToast }) {
  const [tab, setTab] = useState('products');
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

  const loadAll = useCallback(async () => {
    try {
      const [sRes, pRes, oRes] = await Promise.all([
        api.getStats(),
        api.getProducts({ limit: 200 }),
        api.getAllOrders(orderFilter),
      ]);
      setStats(sRes.stats);
      setProducts(pRes.products || []);
      setOrders(oRes.orders || []);
    } catch (err) {
      showToast(err.message, true);
    }
  }, [orderFilter, showToast]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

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
      await api.updateProductPricing(product.id, {
        cost_price: Number(vals.cost_price || 0),
        price: Number(vals.price),
        stock: Math.max(0, Math.floor(Number(vals.stock || 0))),
      });
      resetDraft(product.id);
      showToast(`Đã cập nhật giá & tồn kho cho "${product.name}".`);
      await loadAll();
      onDataChanged();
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
      const res = await api.uploadProductImage(file);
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
        await api.updateProduct(editingId, payload);
        resetDraft(editingId);
        showToast('Đã cập nhật sản phẩm.');
      } else {
        await api.createProduct(payload);
        showToast('Đã thêm sản phẩm mới.');
      }
      setModalOpen(false);
      await loadAll();
      onDataChanged();
    } catch (err) {
      showToast(err.message, true);
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteProduct(product) {
    if (!window.confirm(`Bạn có chắc muốn xóa "${product.name}"?`)) return;
    try {
      await api.deleteProduct(product.id);
      resetDraft(product.id);
      showToast('Đã xóa sản phẩm.');
      await loadAll();
      onDataChanged();
    } catch (err) {
      showToast(err.message, true);
    }
  }

  async function handleStatusChange(orderId, newStatus) {
    try {
      await api.updateOrderStatus(orderId, newStatus);
      showToast('Đã cập nhật trạng thái đơn hàng.');
      await loadAll();
    } catch (err) {
      showToast(err.message, true);
    }
  }

  const formCost = Number(form.cost_price || 0);
  const formPrice = Number(form.price || 0);
  const formProfit = formPrice - formCost;
  const formMargin = formCost > 0 ? Math.round((formProfit / formCost) * 100) : 0;

  return (
    <section className="container page-section">
      <div className="section-header">
        <h1>Trang Quản trị cửa hàng</h1>
        <div style={{ display: 'flex', gap: 10 }}>
          <button
            className={`btn btn-sm ${tab === 'products' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setTab('products')}
          >
            Kho & Giá sản phẩm ({products.length})
          </button>
          <button
            className={`btn btn-sm ${tab === 'orders' ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setTab('orders')}
          >
            Đơn hàng ({stats?.total_orders ?? orders.length})
          </button>
        </div>
      </div>

      {stats && (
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
                        <strong>{order.order_code}</strong>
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
                        <strong style={{ color: 'var(--primary)' }}>{formatVND(order.total_amount)}</strong>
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
                      {formatVND(formProfit)} {formCost > 0 ? `(${formMargin >= 0 ? '+' : ''}${formMargin}%)` : ''}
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
    </section>
  );
}
