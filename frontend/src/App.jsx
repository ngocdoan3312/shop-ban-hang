import React, { useEffect, useState, useCallback } from 'react';
import { Sparkles, Truck, ShieldCheck, RefreshCw } from 'lucide-react';
import { api, getToken, setToken } from './api';
import Navbar from './components/Navbar';
import ProductCard from './components/ProductCard';
import ProductDetailModal from './components/ProductDetailModal';
import CartDrawer from './components/CartDrawer';
import CheckoutModal from './components/CheckoutModal';
import AuthModal from './components/AuthModal';
import MyOrdersView from './components/MyOrdersView';
import AdminDashboard from './components/AdminDashboard';

const LOCAL_CART_KEY = 'auratech_guest_cart';

function loadGuestCart() {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_CART_KEY) || '[]');
  } catch {
    return [];
  }
}

export default function App() {
  const [activeView, setActiveView] = useState('shop'); // shop | orders | admin
  const [user, setUser] = useState(null);
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [loadingProducts, setLoadingProducts] = useState(true);

  const [selectedCategory, setSelectedCategory] = useState('all');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('newest');

  const [cartItems, setCartItems] = useState(loadGuestCart);
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [toast, setToast] = useState(null);

  const showToast = useCallback((message, isError = false) => {
    setToast({ message, isError });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2800);
    return () => clearTimeout(t);
  }, [toast]);

  // Kiểm tra phiên đăng nhập khi mở trang
  useEffect(() => {
    if (!getToken()) return;
    api
      .me()
      .then(async (res) => {
        setUser(res.user);
        const cartRes = await api.getCart();
        setCartItems(cartRes.items || []);
      })
      .catch(() => {
        setToken('');
        setUser(null);
      });
  }, []);

  // Tải danh mục
  useEffect(() => {
    api
      .getCategories()
      .then((res) => setCategories(res.categories || []))
      .catch(() => {});
  }, []);

  // Tải danh sách sản phẩm
  const fetchProducts = useCallback(async () => {
    setLoadingProducts(true);
    try {
      const res = await api.getProducts({
        category: selectedCategory,
        search,
        sort,
      });
      setProducts(res.products || []);
    } catch (err) {
      showToast(err.message, true);
    } finally {
      setLoadingProducts(false);
    }
  }, [selectedCategory, search, sort, showToast]);

  useEffect(() => {
    const timer = setTimeout(fetchProducts, 180);
    return () => clearTimeout(timer);
  }, [fetchProducts, user]);

  // Lưu guest cart vào localStorage
  useEffect(() => {
    if (!user) {
      localStorage.setItem(LOCAL_CART_KEY, JSON.stringify(cartItems));
    }
  }, [cartItems, user]);

  async function handleAuthSuccess(loggedInUser) {
    setUser(loggedInUser);
    showToast(`Chào mừng ${loggedInUser.full_name}!`);
    const guestCart = loadGuestCart();
    try {
      const res = guestCart.length
        ? await api.syncCart(guestCart.map((i) => ({ product_id: i.product_id, quantity: i.quantity })))
        : await api.getCart();
      setCartItems(res.items || []);
      localStorage.removeItem(LOCAL_CART_KEY);
    } catch {
      // ignore sync error
    }
  }

  function handleLogout() {
    setToken('');
    setUser(null);
    setCartItems([]);
    setActiveView('shop');
    showToast('Đã đăng xuất.');
  }

  async function handleAddToCart(product, quantity = 1) {
    if (user) {
      try {
        const res = await api.addToCart(product.id, quantity);
        setCartItems(res.items || []);
        showToast(`Đã thêm "${product.name}" vào giỏ hàng.`);
      } catch (err) {
        showToast(err.message, true);
      }
      return;
    }

    setCartItems((prev) => {
      const maxStock = product.stock !== undefined ? Number(product.stock) : 99;
      const idx = prev.findIndex((i) => i.product_id === product.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = {
          ...next[idx],
          quantity: Math.min(maxStock, next[idx].quantity + quantity),
        };
        return next;
      }
      return [
        {
          product_id: product.id,
          name: product.name,
          price: Number(product.price),
          stock: maxStock,
          image_url: product.image_url,
          quantity: Math.min(maxStock, quantity),
        },
        ...prev,
      ];
    });
    showToast(`Đã thêm "${product.name}" vào giỏ hàng.`);
  }

  async function handleBuyNow(product, quantity = 1) {
    await handleAddToCart(product, quantity);
    setCheckoutOpen(true);
  }

  async function handleUpdateCartQty(productId, quantity) {
    if (user) {
      try {
        const res = await api.updateCartItem(productId, quantity);
        setCartItems(res.items || []);
      } catch (err) {
        showToast(err.message, true);
      }
      return;
    }

    setCartItems((prev) =>
      quantity <= 0
        ? prev.filter((i) => i.product_id !== productId)
        : prev.map((i) => (i.product_id === productId ? { ...i, quantity } : i))
    );
  }

  async function handleRemoveCartItem(productId) {
    if (user) {
      try {
        const res = await api.removeCartItem(productId);
        setCartItems(res.items || []);
      } catch (err) {
        showToast(err.message, true);
      }
      return;
    }
    setCartItems((prev) => prev.filter((i) => i.product_id !== productId));
  }

  function handleOrderSuccess() {
    setCartItems([]);
    localStorage.removeItem(LOCAL_CART_KEY);
    fetchProducts();
    showToast('Đặt hàng thành công!');
  }

  const cartCount = cartItems.reduce((sum, item) => sum + Number(item.quantity), 0);

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <Navbar
        search={search}
        onSearchChange={setSearch}
        cartCount={cartCount}
        onOpenCart={() => setCartOpen(true)}
        user={user}
        onOpenAuth={() => setAuthOpen(true)}
        onLogout={handleLogout}
        activeView={activeView}
        onNavigate={setActiveView}
      />

      <main style={{ flex: 1 }}>
        {activeView === 'orders' && user && <MyOrdersView />}

        {activeView === 'admin' && user?.role === 'admin' && (
          <AdminDashboard
            categories={categories}
            onDataChanged={fetchProducts}
            showToast={showToast}
          />
        )}

        {activeView === 'shop' && (
          <div className="container">
            <section className="hero">
              <div>
                <div className="hero-tag">
                  <Sparkles size={14} />
                  <span>Hệ thống bán hàng Fullstack · Node.js + MySQL</span>
                </div>
                <h1>Công nghệ đỉnh cao cho góc làm việc hiện đại</h1>
                <p>
                  Khám phá laptop, bàn phím cơ, tai nghe chống ồn và phụ kiện chính hãng với mức giá
                  tốt nhất cùng chính sách bảo hành 1 đổi 1.
                </p>
                <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                  <a
                    href="#catalog"
                    className="btn btn-primary"
                    style={{ textDecoration: 'none' }}
                  >
                    Khám phá sản phẩm
                  </a>
                  {!user && (
                    <button
                      className="btn btn-secondary"
                      style={{ background: 'rgba(255,255,255,0.1)', color: '#fff', borderColor: 'rgba(255,255,255,0.2)' }}
                      onClick={() => setAuthOpen(true)}
                    >
                      Đăng nhập / Dùng thử Admin
                    </button>
                  )}
                </div>
              </div>

              <div className="hero-stats">
                <div className="hero-stat-card">
                  <Truck size={20} style={{ marginBottom: 8, color: '#93c5fd' }} />
                  <strong>Miễn phí</strong>
                  <span>Giao nhanh nội thành 2h</span>
                </div>
                <div className="hero-stat-card">
                  <ShieldCheck size={20} style={{ marginBottom: 8, color: '#86efac' }} />
                  <strong>12 Tháng</strong>
                  <span>Bảo hành chính hãng</span>
                </div>
                <div className="hero-stat-card">
                  <RefreshCw size={20} style={{ marginBottom: 8, color: '#fcd34d' }} />
                  <strong>30 Ngày</strong>
                  <span>Đổi trả miễn phí</span>
                </div>
                <div className="hero-stat-card">
                  <Sparkles size={20} style={{ marginBottom: 8, color: '#c4b5fd' }} />
                  <strong>100%</strong>
                  <span>Hàng chính hãng</span>
                </div>
              </div>
            </section>

            <section id="catalog">
              <div className="toolbar">
                <div className="category-pills">
                  <button
                    className={`pill ${selectedCategory === 'all' ? 'active' : ''}`}
                    onClick={() => setSelectedCategory('all')}
                  >
                    Tất cả
                  </button>
                  {categories.map((cat) => (
                    <button
                      key={cat.id}
                      className={`pill ${String(selectedCategory) === String(cat.id) ? 'active' : ''}`}
                      onClick={() => setSelectedCategory(String(cat.id))}
                    >
                      {cat.name}
                    </button>
                  ))}
                </div>

                <select className="sort-select" value={sort} onChange={(e) => setSort(e.target.value)}>
                  <option value="newest">Sắp xếp: Mới nhất</option>
                  <option value="price_asc">Giá: Thấp đến cao</option>
                  <option value="price_desc">Giá: Cao đến thấp</option>
                  <option value="name_asc">Tên: A → Z</option>
                </select>
              </div>

              {loadingProducts ? (
                <div className="empty-state">Đang tải danh sách sản phẩm...</div>
              ) : products.length === 0 ? (
                <div className="card-box empty-state">
                  Không tìm thấy sản phẩm nào khớp với từ khóa của bạn.
                </div>
              ) : (
                <div className="product-grid">
                  {products.map((product) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      isAdmin={user?.role === 'admin'}
                      onSelect={setSelectedProduct}
                      onAddToCart={handleAddToCart}
                    />
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </main>

      <footer className="footer">
        <div className="container footer-inner">
          <span>© 2026 AuraTech Store — Dự án Web Bán Hàng Fullstack (React + Node.js + MySQL)</span>
          <span>Hotline: 1900 6868 · support@auratech.vn</span>
        </div>
      </footer>

      <ProductDetailModal
        product={selectedProduct}
        isAdmin={user?.role === 'admin'}
        onClose={() => setSelectedProduct(null)}
        onAddToCart={handleAddToCart}
        onBuyNow={handleBuyNow}
      />

      <CartDrawer
        open={cartOpen}
        items={cartItems}
        onClose={() => setCartOpen(false)}
        onUpdateQty={handleUpdateCartQty}
        onRemove={handleRemoveCartItem}
        onCheckout={() => {
          setCartOpen(false);
          setCheckoutOpen(true);
        }}
      />

      <CheckoutModal
        open={checkoutOpen}
        items={cartItems}
        user={user}
        onClose={() => setCheckoutOpen(false)}
        onOrderSuccess={handleOrderSuccess}
      />

      <AuthModal
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        onAuthSuccess={handleAuthSuccess}
      />

      {toast && <div className={`toast ${toast.isError ? 'error' : ''}`}>{toast.message}</div>}
    </div>
  );
}
