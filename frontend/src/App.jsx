import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Smartphone,
  Laptop,
  Tablet,
  Watch,
  Headphones,
  Monitor,
  LayoutGrid,
  Plus,
  Truck,
  ShieldCheck,
  RotateCcw,
  Sparkles,
  Phone,
  Mail,
  MapPin,
  Gift,
  Flower2,
  Check,
  Ticket,
} from 'lucide-react';
import { api, getToken, setToken } from './api';
import { formatVND } from './utils/format';
import Navbar from './components/Navbar';
import ProductCard from './components/ProductCard';
import ProductDetailModal from './components/ProductDetailModal';
import CartDrawer from './components/CartDrawer';
import CheckoutModal from './components/CheckoutModal';
import AuthModal from './components/AuthModal';
import MyOrdersView from './components/MyOrdersView';
import AdminPortal from './components/AdminPortal';
import ThaoChatbot from './components/ThaoChatbot';
import TetPetals from './components/TetPetals';
import LuckyWheelModal from './components/LuckyWheelModal';

const LOCAL_CART_KEY = 'auratech_guest_cart';
const CLIENT_ID_KEY = 'ndtech_client_id';
const ACTIVE_VOUCHER_KEY = 'ndtech_active_voucher';
const PETALS_ENABLED_KEY = 'ndtech_tet_petals';

const TICKER_ITEMS = [
  'Khai Xuân Đinh Mùi 2027 · Quay Lì Xì Nhận Voucher Đến 500.000₫',
  'Nhập mã NDTET2027 giảm ngay 300.000₫',
  'Mã LIXI500 tặng 500.000₫ cho đơn cao cấp',
  'Mã XUAN5PT giảm 5% đón Xuân sang',
  'Giao nhanh nội thành trong 2 giờ · Bảo hành 12 tháng 1 đổi 1',
  'Đổi trả miễn phí 30 ngày · Trả góp 0% lãi suất',
];

const DEFAULT_PUBLIC_ENVELOPES = [
  {
    code: 'NDTET2027',
    short: '−300K',
    title: 'Lì Xì Khai Xuân',
    condition: 'Giảm 300.000₫ · Áp dụng đơn đủ điều kiện',
  },
  {
    code: 'LIXI500',
    short: '−500K',
    title: 'Lộc Vàng Flagship',
    condition: 'Giảm 500.000₫ · Ưu đãi đầu năm Đinh Mùi',
  },
  {
    code: 'XUAN5PT',
    short: '−5%',
    title: 'Xuân An Khang',
    condition: 'Giảm 5% tổng giá trị đơn hàng Tết',
  },
];

function getOrCreateClientId() {
  try {
    const existing = localStorage.getItem(CLIENT_ID_KEY);
    if (existing) return existing;
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `nd_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(CLIENT_ID_KEY, generated);
    return generated;
  } catch {
    return `nd_${Date.now()}`;
  }
}

function loadPetalsPreference() {
  try {
    const saved = localStorage.getItem(PETALS_ENABLED_KEY);
    if (saved === null) return true;
    return saved === 'true';
  } catch {
    return true;
  }
}

function formatEnvelopeShort(v) {
  if (!v) return '';
  if (v.short) return v.short;
  const val = Number(v.discount_value || 0);
  if (v.discount_type === 'percent' && val > 0) return `−${val}%`;
  if (val >= 1000) return `−${Math.round(val / 1000)}K`;
  return 'Lì Xì';
}

function formatEnvelopeDesc(v) {
  if (!v) return '';
  if (v.condition) return v.condition;
  const parts = [];
  if (v.title || v.label || v.description) parts.push(v.title || v.label || v.description);
  const minOrder = Number(v.min_order_amount ?? v.min_order ?? 0);
  if (minOrder > 0) parts.push(`Đơn từ ${formatVND(minOrder)}`);
  return parts.join(' · ') || 'Ưu đãi Tết Đinh Mùi 2027';
}

function loadGuestCart() {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_CART_KEY) || '[]');
  } catch {
    return [];
  }
}

function getCategoryIcon(name = '') {
  const n = name.toLowerCase();
  if (n.includes('điện thoại') || n.includes('phone')) return Smartphone;
  if (n.includes('laptop')) return Laptop;
  if (n.includes('máy tính bảng') || n.includes('tablet') || n.includes('ipad')) return Tablet;
  if (n.includes('đồng hồ') || n.includes('watch')) return Watch;
  if (n.includes('tai nghe') || n.includes('âm thanh') || n.includes('loa')) return Headphones;
  if (n.includes('màn hình') || n.includes('phụ kiện')) return Monitor;
  return LayoutGrid;
}

function checkIsAdminRoute() {
  if (typeof window === 'undefined') return false;
  const pathname = window.location.pathname || '/';
  return pathname === '/quan-tri' || pathname.startsWith('/quan-tri/');
}

export default function App() {
  const [isAdminRoute, setIsAdminRoute] = useState(checkIsAdminRoute);

  useEffect(() => {
    const onPopState = () => setIsAdminRoute(checkIsAdminRoute());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateToStore = useCallback(() => {
    window.history.pushState({}, '', '/');
    setIsAdminRoute(false);
  }, []);

  if (isAdminRoute) {
    return <AdminPortal onNavigateStore={navigateToStore} />;
  }

  return <StorefrontApp />;
}

function StorefrontApp() {
  const [activeView, setActiveView] = useState('shop'); // shop | orders
  const [user, setUser] = useState(null);
  const [categories, setCategories] = useState([]);
  const [products, setProducts] = useState([]);
  const [allCatalogProducts, setAllCatalogProducts] = useState([]);
  const [loadingProducts, setLoadingProducts] = useState(true);

  const [selectedCategory, setSelectedCategory] = useState('all');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('newest');

  const [cartItems, setCartItems] = useState(loadGuestCart);
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [authNotice, setAuthNotice] = useState('');
  const [pendingCheckout, setPendingCheckout] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [toast, setToast] = useState(null);

  // Tết 2027 · Vòng Quay Lì Xì, Ví Voucher & Hoa Mai
  const [clientId] = useState(getOrCreateClientId);
  const [promoConfig, setPromoConfig] = useState(null);
  const [wheelOpen, setWheelOpen] = useState(false);
  const [activeVoucherCode, setActiveVoucherCode] = useState(() => {
    try {
      return localStorage.getItem(ACTIVE_VOUCHER_KEY) || '';
    } catch {
      return '';
    }
  });
  const [petalsEnabled, setPetalsEnabled] = useState(loadPetalsPreference);

  // Hiệu ứng thanh tiến trình cuộn & parallax nhẹ ở hero
  const [scrollProgress, setScrollProgress] = useState(0);
  const [heroTilt, setHeroTilt] = useState({ x: 0, y: 0 });
  const railRef = useRef(null);
  const dragState = useRef({ active: false, startX: 0, scrollLeft: 0, moved: false });

  const showToast = useCallback((message, isError = false) => {
    setToast({ message, isError });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2800);
    return () => clearTimeout(t);
  }, [toast]);

  // Thanh tiến trình cuộn trang
  useEffect(() => {
    let rafId = null;
    const updateProgress = () => {
      rafId = null;
      const doc = document.documentElement;
      const maxScroll = doc.scrollHeight - window.innerHeight;
      setScrollProgress(maxScroll > 0 ? Math.min(1, Math.max(0, window.scrollY / maxScroll)) : 0);
    };
    const onScroll = () => {
      if (!rafId) rafId = window.requestAnimationFrame(updateProgress);
    };
    updateProgress();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  // Scroll-reveal mượt mà bằng IntersectionObserver
  useEffect(() => {
    if (activeView !== 'shop') return;
    const elements = Array.from(document.querySelectorAll('[data-reveal]'));
    if (!elements.length) return;

    if (typeof IntersectionObserver === 'undefined') {
      elements.forEach((el) => el.classList.add('is-visible'));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08, rootMargin: '0px 0px -36px 0px' }
    );

    elements.forEach((el) => {
      const rect = el.getBoundingClientRect();
      if (rect.top < window.innerHeight * 0.96) {
        el.classList.add('is-visible');
      } else {
        observer.observe(el);
      }
    });

    return () => observer.disconnect();
  }, [activeView, products, loadingProducts, selectedCategory, search]);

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

  // Tải danh mục & danh sách tổng cho dải nổi bật
  useEffect(() => {
    api
      .getCategories()
      .then((res) => setCategories(res.categories || []))
      .catch(() => {});

    api
      .getProducts({ category: 'all', sort: 'newest' })
      .then((res) => setAllCatalogProducts(res.products || []))
      .catch(() => {});
  }, []);

  // Tải cấu hình khuyến mãi Tết 2027 & số lượt quay còn lại
  const fetchPromoConfig = useCallback(async () => {
    try {
      const data = await api.getPromoConfig(clientId);
      setPromoConfig(data);
    } catch {
      // Giữ giao diện hoạt động mượt nếu promo endpoint tạm lỗi
    }
  }, [clientId]);

  useEffect(() => {
    fetchPromoConfig();
  }, [fetchPromoConfig]);

  // Lưu voucher & trạng thái cánh hoa mai vào localStorage
  useEffect(() => {
    try {
      if (activeVoucherCode) localStorage.setItem(ACTIVE_VOUCHER_KEY, activeVoucherCode);
      else localStorage.removeItem(ACTIVE_VOUCHER_KEY);
    } catch {
      // ignore storage errors
    }
  }, [activeVoucherCode]);

  useEffect(() => {
    try {
      localStorage.setItem(PETALS_ENABLED_KEY, String(petalsEnabled));
    } catch {
      // ignore storage errors
    }
  }, [petalsEnabled]);

  // Tải danh sách sản phẩm theo bộ lọc
  const fetchProducts = useCallback(async () => {
    setLoadingProducts(true);
    try {
      const res = await api.getProducts({
        category: selectedCategory,
        search,
        sort,
      });
      const list = res.products || [];
      setProducts(list);
      if (selectedCategory === 'all' && !search.trim()) {
        setAllCatalogProducts(list);
      }
    } catch (err) {
      showToast(err.message, true);
    } finally {
      setLoadingProducts(false);
    }
  }, [selectedCategory, search, sort, showToast]);

  useEffect(() => {
    const timer = setTimeout(fetchProducts, 160);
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
    const guestCart = cartItems.length ? cartItems : loadGuestCart();
    try {
      const res = guestCart.length
        ? await api.syncCart(guestCart.map((i) => ({ product_id: i.product_id, quantity: i.quantity })))
        : await api.getCart();
      setCartItems(res.items || []);
      localStorage.removeItem(LOCAL_CART_KEY);
    } catch {
      // ignore sync error
    }
    setAuthNotice('');
    if (pendingCheckout) {
      setPendingCheckout(false);
      setCheckoutOpen(true);
    }
  }

  function requireLoginForCheckout() {
    setCartOpen(false);
    setCheckoutOpen(false);
    setPendingCheckout(true);
    setAuthNotice('Vui lòng đăng nhập hoặc đăng ký tài khoản NDTech để tiến hành đặt hàng.');
    setAuthOpen(true);
    showToast('Vui lòng đăng nhập tài khoản để đặt hàng.');
  }

  function handleRequestCheckout() {
    if (!user) {
      requireLoginForCheckout();
      return;
    }
    setCartOpen(false);
    setCheckoutOpen(true);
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
    if (!user) {
      requireLoginForCheckout();
      return;
    }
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

  function handleOrderSuccess(order) {
    setCartItems([]);
    localStorage.removeItem(LOCAL_CART_KEY);
    if (order?.voucher_code && order.voucher_code === activeVoucherCode) {
      setActiveVoucherCode('');
    }
    fetchProducts();
    fetchPromoConfig();
    showToast('Đặt hàng thành công!');
  }

  function handleSpinComplete(spinResult) {
    setPromoConfig((prev) => {
      if (!prev) return prev;
      const nextSpins =
        spinResult?.remaining_spins !== undefined
          ? Number(spinResult.remaining_spins)
          : Math.max(0, Number(prev.remaining_spins || 0) - 1);
      const prevMine = Array.isArray(prev.my_vouchers) ? prev.my_vouchers : [];
      const newVoucher = spinResult?.voucher;
      const nextMine =
        newVoucher && newVoucher.code && !prevMine.some((v) => v.code === newVoucher.code)
          ? [newVoucher, ...prevMine]
          : prevMine;
      return { ...prev, remaining_spins: nextSpins, my_vouchers: nextMine };
    });
    fetchPromoConfig();
  }

  function handleApplyVoucher(code, openCartAfter = false) {
    const clean = String(code || '').trim().toUpperCase();
    setActiveVoucherCode(clean);
    if (clean) {
      showToast(`Đã chọn mã lì xì ${clean} cho đơn hàng của bạn!`);
      if (openCartAfter) {
        setWheelOpen(false);
        setCartOpen(true);
      }
    }
  }

  function handlePickEnvelope(voucher) {
    const code = String(voucher?.code || '').trim().toUpperCase();
    if (!code) return;
    setActiveVoucherCode(code);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(code).catch(() => {});
    }
    showToast(`Khai xuân phát lộc! Đã sao chép & áp dụng mã ${code}.`);
  }

  const remainingSpins = Number(promoConfig?.remaining_spins ?? 0);

  const envelopeVouchers = useMemo(() => {
    const list = promoConfig?.public_vouchers;
    if (Array.isArray(list) && list.length > 0) return list.slice(0, 3);
    return DEFAULT_PUBLIC_ENVELOPES;
  }, [promoConfig]);

  const availableVouchers = useMemo(() => {
    const map = new Map();
    const myList = Array.isArray(promoConfig?.my_vouchers) ? promoConfig.my_vouchers : [];
    const pubList = Array.isArray(promoConfig?.public_vouchers) ? promoConfig.public_vouchers : [];

    myList.forEach((v) => {
      const isUsed = Boolean(v?.is_used || v?.used || v?.status === 'used');
      if (!isUsed && v?.code && !map.has(v.code)) map.set(v.code, v);
    });
    pubList.forEach((v) => {
      if (v?.code && !map.has(v.code)) map.set(v.code, v);
    });
    return Array.from(map.values());
  }, [promoConfig]);

  // Chọn sản phẩm flagship cho thẻ nổi trên hero & dải trượt ngang
  const spotlightProduct = useMemo(() => {
    if (!allCatalogProducts.length) return null;
    return (
      allCatalogProducts.find((p) => /macbook pro|iphone 16 pro/i.test(p.name)) ||
      allCatalogProducts[0]
    );
  }, [allCatalogProducts]);

  const featuredProducts = useMemo(() => {
    if (!allCatalogProducts.length) return [];
    const scored = [...allCatalogProducts].sort((a, b) => {
      const discA =
        a.original_price && Number(a.original_price) > Number(a.price)
          ? (Number(a.original_price) - Number(a.price)) / Number(a.original_price)
          : 0;
      const discB =
        b.original_price && Number(b.original_price) > Number(b.price)
          ? (Number(b.original_price) - Number(b.price)) / Number(b.original_price)
          : 0;
      return discB - discA;
    });
    return scored.slice(0, 8);
  }, [allCatalogProducts]);

  const activeCategoryName = useMemo(() => {
    if (selectedCategory === 'all') return 'Tất cả sản phẩm';
    const found = categories.find((c) => String(c.id) === String(selectedCategory));
    return found ? found.name : 'Danh mục sản phẩm';
  }, [categories, selectedCategory]);

  function jumpToCategoryByKeyword(keyword) {
    const found = categories.find((c) => c.name.toLowerCase().includes(keyword.toLowerCase()));
    if (found) {
      setSelectedCategory(String(found.id));
    } else {
      setSelectedCategory('all');
    }
    setActiveView('shop');
    requestAnimationFrame(() => {
      document.getElementById('catalog')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  function scrollRail(direction) {
    if (!railRef.current) return;
    const distance = Math.max(300, railRef.current.clientWidth * 0.72);
    railRef.current.scrollBy({ left: direction * distance, behavior: 'smooth' });
  }

  function handleRailMouseDown(e) {
    if (!railRef.current) return;
    dragState.current = {
      active: true,
      startX: e.pageX - railRef.current.offsetLeft,
      scrollLeft: railRef.current.scrollLeft,
      moved: false,
    };
  }

  function handleRailMouseMove(e) {
    if (!dragState.current.active || !railRef.current) return;
    const x = e.pageX - railRef.current.offsetLeft;
    const walk = (x - dragState.current.startX) * 1.25;
    if (Math.abs(walk) > 6) dragState.current.moved = true;
    railRef.current.scrollLeft = dragState.current.scrollLeft - walk;
  }

  function handleRailMouseUp() {
    dragState.current.active = false;
  }

  function handleHeroMouseMove(e) {
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    setHeroTilt({ x: nx * 16, y: ny * 12 });
  }

  function handleHeroMouseLeave() {
    setHeroTilt({ x: 0, y: 0 });
  }

  const cartCount = cartItems.reduce((sum, item) => sum + Number(item.quantity), 0);
  const showEditorialSections = selectedCategory === 'all' && !search.trim();

  return (
    <div className="app-shell">
      <div
        className="scroll-progress"
        style={{ transform: `scaleX(${scrollProgress})` }}
        aria-hidden="true"
      />

      <TetPetals enabled={petalsEnabled} />

      {activeView === 'shop' && (
        <div className="ticker-bar" aria-label="Thông tin ưu đãi Tết 2027">
          <div className="ticker-scroll-window">
            <div className="ticker-track">
              {[...TICKER_ITEMS, ...TICKER_ITEMS].map((item, idx) => (
                <span key={idx} className="ticker-item">
                  <span className="ticker-dot" aria-hidden="true" />
                  {item}
                </span>
              ))}
            </div>
          </div>
          <button
            type="button"
            className={`ticker-petal-toggle ${petalsEnabled ? 'is-on' : ''}`}
            onClick={() => setPetalsEnabled((prev) => !prev)}
            aria-pressed={petalsEnabled}
          >
            <Flower2 size={13} />
            <span>Hoa mai: {petalsEnabled ? 'Bật' : 'Tắt'}</span>
          </button>
        </div>
      )}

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
        onOpenWheel={() => setWheelOpen(true)}
        remainingSpins={remainingSpins}
        petalsEnabled={petalsEnabled}
        onTogglePetals={() => setPetalsEnabled((prev) => !prev)}
      />

      <main style={{ flex: 1 }}>
        {activeView === 'orders' && user && <MyOrdersView />}

        {activeView === 'shop' && (
          <div className="container">
            {/* HERO EDITORIAL BẤT ĐỐI XỨNG */}
            {showEditorialSections && (
              <section
                className="hero-editorial"
                onMouseMove={handleHeroMouseMove}
                onMouseLeave={handleHeroMouseLeave}
              >
                <div className="hero-copy">
                  {/* Cành hoa mai vector SVG tinh xảo mờ nhẹ góc hero */}
                  <svg
                    className="hero-blossom-accent"
                    viewBox="0 0 260 180"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path
                      d="M258 14C212 36 178 44 132 76C98 99 66 106 32 132"
                      stroke="#a6813e"
                      strokeWidth="2.2"
                      strokeLinecap="round"
                    />
                    <path
                      d="M196 42C184 26 172 16 150 12"
                      stroke="#a6813e"
                      strokeWidth="1.4"
                      strokeLinecap="round"
                    />
                    <path
                      d="M138 72C122 60 112 42 98 30"
                      stroke="#a6813e"
                      strokeWidth="1.4"
                      strokeLinecap="round"
                    />
                    <path
                      d="M90 102C94 122 86 142 74 156"
                      stroke="#a6813e"
                      strokeWidth="1.2"
                      strokeLinecap="round"
                    />
                    {/* Hoa mai 1 */}
                    <g transform="translate(198,38) scale(1.05)">
                      <circle cx="0" cy="-9" r="6" fill="#e8cb7f" />
                      <circle cx="8.5" cy="-2.8" r="6" fill="#efd897" />
                      <circle cx="5.2" cy="7.2" r="6" fill="#e8cb7f" />
                      <circle cx="-5.2" cy="7.2" r="6" fill="#efd897" />
                      <circle cx="-8.5" cy="-2.8" r="6" fill="#e8cb7f" />
                      <circle cx="0" cy="0" r="3" fill="#991b1b" />
                    </g>
                    {/* Hoa mai 2 */}
                    <g transform="translate(148,14) scale(0.75)">
                      <circle cx="0" cy="-9" r="6" fill="#f0d998" />
                      <circle cx="8.5" cy="-2.8" r="6" fill="#e6c46d" />
                      <circle cx="5.2" cy="7.2" r="6" fill="#f0d998" />
                      <circle cx="-5.2" cy="7.2" r="6" fill="#e6c46d" />
                      <circle cx="-8.5" cy="-2.8" r="6" fill="#f0d998" />
                      <circle cx="0" cy="0" r="2.8" fill="#b4832c" />
                    </g>
                    {/* Hoa mai 3 */}
                    <g transform="translate(99,31) scale(0.85)">
                      <circle cx="0" cy="-9" r="6" fill="#ebd084" />
                      <circle cx="8.5" cy="-2.8" r="6" fill="#f3e0ab" />
                      <circle cx="5.2" cy="7.2" r="6" fill="#ebd084" />
                      <circle cx="-5.2" cy="7.2" r="6" fill="#f3e0ab" />
                      <circle cx="-8.5" cy="-2.8" r="6" fill="#ebd084" />
                      <circle cx="0" cy="0" r="2.8" fill="#991b1b" />
                    </g>
                    {/* Hoa mai 4 */}
                    <g transform="translate(128,78) scale(0.7)">
                      <circle cx="0" cy="-9" r="6" fill="#eed58e" />
                      <circle cx="8.5" cy="-2.8" r="6" fill="#e5c36b" />
                      <circle cx="5.2" cy="7.2" r="6" fill="#eed58e" />
                      <circle cx="-5.2" cy="7.2" r="6" fill="#e5c36b" />
                      <circle cx="-8.5" cy="-2.8" r="6" fill="#eed58e" />
                      <circle cx="0" cy="0" r="2.8" fill="#b4832c" />
                    </g>
                    {/* Nụ mai */}
                    <circle cx="74" cy="155" r="4" fill="#d9b45b" />
                    <circle cx="34" cy="131" r="3.5" fill="#e3c270" />
                    <circle cx="174" cy="54" r="3" fill="#e3c270" />
                  </svg>

                  <div className="hero-kicker hero-kicker-tet">
                    <span className="kicker-pulse kicker-pulse-tet" aria-hidden="true" />
                    <span>KHAI XUÂN ĐINH MÙI · 2027</span>
                  </div>

                  <h1>
                    Thiết bị chuẩn mực cho <em>nhịp sống số</em> hiện đại.
                  </h1>

                  <p className="hero-lead">
                    Tuyển chọn điện thoại flagship, laptop hiệu năng cao, tai nghe chống ồn và phụ
                    kiện tinh giản. Chính hãng VN/A, giao tận tay nội thành trong 2 giờ.
                  </p>

                  <div className="hero-cta-row">
                    <a href="#catalog" className="btn btn-primary btn-lg hero-cta-main">
                      <span>Khám phá bộ sưu tập</span>
                      <ArrowRight size={17} />
                    </a>
                    <button
                      type="button"
                      className="btn btn-lg hero-cta-tet"
                      onClick={() => setWheelOpen(true)}
                    >
                      <Gift size={17} />
                      <span>Quay Lì Xì Đầu Năm</span>
                    </button>
                  </div>

                  <div className="hero-metrics">
                    <div className="hero-metric">
                      <strong>2 giờ</strong>
                      <span>Giao nhanh nội thành</span>
                    </div>
                    <div className="hero-metric">
                      <strong>12 tháng</strong>
                      <span>Bảo hành 1 đổi 1</span>
                    </div>
                    <div className="hero-metric">
                      <strong>30 ngày</strong>
                      <span>Đổi trả miễn phí</span>
                    </div>
                  </div>
                </div>

                <div className="hero-visual-stage">
                  <div className="hero-photo-frame">
                    <img
                      src="/images/hero-studio.jpg"
                      alt="Không gian thiết bị công nghệ NDTech"
                      className="hero-photo"
                      style={{
                        transform: `scale(1.05) translate3d(${heroTilt.x * -0.55}px, ${heroTilt.y * -0.55}px, 0)`,
                      }}
                    />
                    <div className="hero-photo-vignette" aria-hidden="true" />
                  </div>

                  {spotlightProduct && (
                    <button
                      type="button"
                      className="hero-spotlight-card"
                      onClick={() => setSelectedProduct(spotlightProduct)}
                      style={{
                        transform: `translate3d(${heroTilt.x * 0.4}px, ${heroTilt.y * 0.4}px, 0)`,
                      }}
                    >
                      <div className="spotlight-thumb">
                        <img
                          src={spotlightProduct.image_url || '/images/product-default.svg'}
                          alt={spotlightProduct.name}
                        />
                      </div>
                      <div className="spotlight-meta">
                        <span className="spotlight-eyebrow">Nổi bật hôm nay</span>
                        <strong className="spotlight-name">{spotlightProduct.name}</strong>
                        <span className="spotlight-price">{formatVND(spotlightProduct.price)}</span>
                      </div>
                      <span className="spotlight-arrow" aria-hidden="true">
                        <ArrowUpRight size={17} />
                      </span>
                    </button>
                  )}
                </div>
              </section>
            )}

            {/* TẾT 2027 · VÒNG QUAY LÌ XÌ & BAO LÌ XÌ ƯU ĐÃI */}
            {showEditorialSections && (
              <section className="tet-promo-section" data-reveal>
                <div className="tet-promo-head">
                  <span className="section-index tet-section-index">
                    TẾT 2027 · VÒNG QUAY LÌ XÌ &amp; BAO LÌ XÌ ƯU ĐÃI
                  </span>
                  <h2 className="section-heading">Khai Xuân Đinh Mùi — Rinh lộc công nghệ</h2>
                </div>

                <div className="tet-promo-grid">
                  {/* Card trái: Vòng quay lì xì */}
                  <div className="tet-wheel-banner">
                    <div className="tet-wheel-banner-copy">
                      <span className="tet-banner-pill">
                        <Sparkles size={13} />
                        <span>100% Trúng Quà · Giới Hạn Mỗi Ngày</span>
                      </span>
                      <h3>Vòng Quay Lì Xì Công Nghệ</h3>
                      <p>
                        Xoay lộc đầu năm nhận ngay mã giảm trực tiếp đến <strong>500.000₫</strong>{' '}
                        hoặc ưu đãi phần trăm áp dụng cho toàn bộ thiết bị chính hãng tại NDTech.
                      </p>

                      <div className="tet-banner-meta">
                        <span className="tet-spin-count">
                          <Gift size={14} />
                          <span>
                            {remainingSpins > 0
                              ? `Còn ${remainingSpins} lượt quay miễn phí hôm nay`
                              : 'Hết lượt miễn phí · Quay lại vào ngày mai'}
                          </span>
                        </span>
                      </div>

                      <button
                        type="button"
                        className="btn btn-lg tet-banner-cta"
                        onClick={() => setWheelOpen(true)}
                      >
                        <span>Mở Vòng Quay May Mắn</span>
                        <ArrowRight size={17} />
                      </button>
                    </div>

                    <button
                      type="button"
                      className="tet-mini-wheel-wrap"
                      onClick={() => setWheelOpen(true)}
                      aria-label="Mở vòng quay lì xì may mắn"
                    >
                      <svg
                        className="tet-mini-wheel-svg"
                        viewBox="0 0 180 180"
                        fill="none"
                        aria-hidden="true"
                      >
                        <defs>
                          <linearGradient id="miniGold" x1="0%" y1="0%" x2="100%" y2="100%">
                            <stop offset="0%" stopColor="#f3dea2" />
                            <stop offset="50%" stopColor="#c59a45" />
                            <stop offset="100%" stopColor="#8f651d" />
                          </linearGradient>
                        </defs>
                        <circle cx="90" cy="90" r="84" stroke="url(#miniGold)" strokeWidth="4" fill="#2c080b" />
                        <path d="M90 90 L90 12 A78 78 0 0 1 145 35 Z" fill="#991b1b" stroke="#e8c97e" strokeWidth="1" />
                        <path d="M90 90 L145 35 A78 78 0 0 1 168 90 Z" fill="#18181b" stroke="#e8c97e" strokeWidth="1" />
                        <path d="M90 90 L168 90 A78 78 0 0 1 145 145 Z" fill="#a87d2e" stroke="#e8c97e" strokeWidth="1" />
                        <path d="M90 90 L145 145 A78 78 0 0 1 90 168 Z" fill="#7f1419" stroke="#e8c97e" strokeWidth="1" />
                        <path d="M90 90 L90 168 A78 78 0 0 1 35 145 Z" fill="#201f1d" stroke="#e8c97e" strokeWidth="1" />
                        <path d="M90 90 L35 145 A78 78 0 0 1 12 90 Z" fill="#b91c1c" stroke="#e8c97e" strokeWidth="1" />
                        <path d="M90 90 L12 90 A78 78 0 0 1 35 35 Z" fill="#966b22" stroke="#e8c97e" strokeWidth="1" />
                        <path d="M90 90 L35 35 A78 78 0 0 1 90 12 Z" fill="#18181b" stroke="#e8c97e" strokeWidth="1" />
                        <circle cx="90" cy="90" r="22" fill="url(#miniGold)" />
                        <circle cx="90" cy="90" r="18" fill="#18181b" />
                        <text
                          x="90"
                          y="94"
                          textAnchor="middle"
                          fill="#f0d58e"
                          fontSize="9"
                          fontWeight="800"
                          letterSpacing="0.08em"
                        >
                          LỘC
                        </text>
                      </svg>
                    </button>
                  </div>

                  {/* Card phải: 3 Bao Lì Xì Khai Xuân */}
                  <div className="tet-envelopes-panel">
                    <div className="tet-envelopes-head">
                      <div>
                        <h3>Bao Lì Xì Khai Xuân</h3>
                        <p>Chạm 1 lần để sao chép &amp; áp mã ngay vào giỏ hàng</p>
                      </div>
                      <button
                        type="button"
                        className="tet-wallet-link"
                        onClick={() => setWheelOpen(true)}
                      >
                        <Ticket size={14} />
                        <span>Ví lì xì</span>
                      </button>
                    </div>

                    <div className="tet-envelopes-list">
                      {envelopeVouchers.map((v) => {
                        const isActive = activeVoucherCode === v.code;
                        return (
                          <button
                            key={v.code}
                            type="button"
                            className={`lixi-card ${isActive ? 'is-active' : ''}`}
                            onClick={() => handlePickEnvelope(v)}
                          >
                            <div className="lixi-card-seal">
                              <strong>{formatEnvelopeShort(v)}</strong>
                            </div>
                            <div className="lixi-card-body">
                              <div className="lixi-card-top">
                                <span className="lixi-code">{v.code}</span>
                                <span className={`lixi-status ${isActive ? 'selected' : ''}`}>
                                  {isActive ? (
                                    <>
                                      <Check size={12} />
                                      <span>Đã chọn</span>
                                    </>
                                  ) : (
                                    <span>Áp mã</span>
                                  )}
                                </span>
                              </div>
                              <p className="lixi-desc">{formatEnvelopeDesc(v)}</p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </section>
            )}

            {/* DẢI TRƯỢT NGANG SẢN PHẨM NỔI BẬT (HIỆU ỨNG LƯỚT) */}
            {showEditorialSections && featuredProducts.length > 0 && (
              <section id="featured" className="featured-section" data-reveal>
                <div className="section-head-row">
                  <div>
                    <span className="section-index">01 / ĐÁNG CHÚ Ý TUẦN NÀY</span>
                    <h2 className="section-heading">Ưu đãi &amp; Flagship tuyển chọn</h2>
                  </div>
                  <div className="rail-controls">
                    <button
                      type="button"
                      className="rail-nav-btn"
                      onClick={() => scrollRail(-1)}
                      aria-label="Trượt sang trái"
                    >
                      <ChevronLeft size={19} />
                    </button>
                    <button
                      type="button"
                      className="rail-nav-btn"
                      onClick={() => scrollRail(1)}
                      aria-label="Trượt sang phải"
                    >
                      <ChevronRight size={19} />
                    </button>
                  </div>
                </div>

                <div
                  ref={railRef}
                  className="featured-rail"
                  onMouseDown={handleRailMouseDown}
                  onMouseMove={handleRailMouseMove}
                  onMouseUp={handleRailMouseUp}
                  onMouseLeave={handleRailMouseUp}
                >
                  {featuredProducts.map((item) => {
                    const disc =
                      item.original_price && Number(item.original_price) > Number(item.price)
                        ? Math.round(
                            ((Number(item.original_price) - Number(item.price)) /
                              Number(item.original_price)) *
                              100
                          )
                        : 0;
                    return (
                      <article
                        key={item.id}
                        className="rail-card"
                        onClick={() => {
                          if (!dragState.current.moved) setSelectedProduct(item);
                        }}
                      >
                        <div className="rail-card-media">
                          {disc > 0 && <span className="discount-chip">−{disc}%</span>}
                          <img
                            src={item.image_url || '/images/product-default.svg'}
                            alt={item.name}
                            draggable={false}
                          />
                        </div>
                        <div className="rail-card-info">
                          <span className="rail-card-cat">{item.category_name}</span>
                          <h3 className="rail-card-title">{item.name}</h3>
                          <div className="rail-card-footer">
                            <div>
                              <strong className="rail-card-price">{formatVND(item.price)}</strong>
                              {disc > 0 && (
                                <span className="rail-card-old">{formatVND(item.original_price)}</span>
                              )}
                            </div>
                            <button
                              type="button"
                              className="rail-add-btn"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleAddToCart(item, 1);
                              }}
                              aria-label={`Thêm ${item.name} vào giỏ`}
                            >
                              <Plus size={16} />
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            )}

            {/* BỘ ĐÔI ẢNH BIÊN TẬP BENTO (LOOKBOOK CÔNG NGHỆ) */}
            {showEditorialSections && (
              <section className="editorial-grid" data-reveal>
                <div
                  className="editorial-card"
                  onClick={() => jumpToCategoryByKeyword('laptop')}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === 'Enter' && jumpToCategoryByKeyword('laptop')}
                >
                  <img
                    src="/images/editorial-workspace.jpg"
                    alt="Không gian làm việc tối giản với màn hình 4K và laptop"
                    className="editorial-bg"
                  />
                  <div className="editorial-scrim" />
                  <div className="editorial-content">
                    <span className="editorial-tag">02 · KHÔNG GIAN SÁNG TẠO</span>
                    <h3>Góc làm việc chuẩn màu &amp; hiệu năng</h3>
                    <p>MacBook M4, ASUS OLED 3K, màn hình Dell 4K và chuột công thái học.</p>
                    <span className="editorial-link">
                      <span>Khám phá Laptop</span>
                      <ArrowUpRight size={16} />
                    </span>
                  </div>
                </div>

                <div
                  className="editorial-card"
                  onClick={() => jumpToCategoryByKeyword('âm thanh')}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === 'Enter' && jumpToCategoryByKeyword('âm thanh')}
                >
                  <img
                    src="/images/editorial-audio.jpg"
                    alt="Tai nghe chống ồn và loa không dây chuẩn phòng thu"
                    className="editorial-bg"
                  />
                  <div className="editorial-scrim" />
                  <div className="editorial-content">
                    <span className="editorial-tag">03 · ÂM THANH TINH KHIẾT</span>
                    <h3>Chống ồn chủ động, đắm chìm từng chi tiết</h3>
                    <p>Sony WH-1000XM5, AirPods Pro 2 USB-C và loa di động JBL chống nước.</p>
                    <span className="editorial-link">
                      <span>Xem Tai nghe &amp; Âm thanh</span>
                      <ArrowUpRight size={16} />
                    </span>
                  </div>
                </div>
              </section>
            )}

            {/* DANH MỤC SẢN PHẨM CHÍNH */}
            <section id="catalog" className="catalog-section">
              <div className="catalog-header" data-reveal>
                <div>
                  <span className="section-index">
                    {showEditorialSections ? '04 / DANH MỤC SẢN PHẨM' : 'KẾT QUẢ LỌC SẢN PHẨM'}
                  </span>
                  <div className="catalog-title-row">
                    <h2 className="section-heading">{activeCategoryName}</h2>
                    {!loadingProducts && (
                      <span className="catalog-count-badge">{products.length} thiết bị</span>
                    )}
                  </div>
                </div>

                <div className="sort-wrap">
                  <label htmlFor="catalog-sort" className="sr-only">
                    Sắp xếp sản phẩm
                  </label>
                  <select
                    id="catalog-sort"
                    className="sort-select"
                    value={sort}
                    onChange={(e) => setSort(e.target.value)}
                  >
                    <option value="newest">Sắp xếp: Mới nhất</option>
                    <option value="price_asc">Giá: Thấp đến cao</option>
                    <option value="price_desc">Giá: Cao đến thấp</option>
                    <option value="name_asc">Tên: A → Z</option>
                  </select>
                </div>
              </div>

              <div className="category-rail-wrap">
                <div className="category-pills">
                  <button
                    className={`pill ${selectedCategory === 'all' ? 'active' : ''}`}
                    onClick={() => setSelectedCategory('all')}
                  >
                    <LayoutGrid size={15} />
                    <span>Tất cả</span>
                  </button>
                  {categories.map((cat) => {
                    const Icon = getCategoryIcon(cat.name);
                    return (
                      <button
                        key={cat.id}
                        className={`pill ${String(selectedCategory) === String(cat.id) ? 'active' : ''}`}
                        onClick={() => setSelectedCategory(String(cat.id))}
                      >
                        <Icon size={15} />
                        <span>{cat.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {loadingProducts ? (
                <div className="product-grid">
                  {Array.from({ length: 8 }).map((_, i) => (
                    <div key={i} className="product-skeleton" />
                  ))}
                </div>
              ) : products.length === 0 ? (
                <div className="card-box empty-state">
                  <p className="empty-title">Không tìm thấy sản phẩm phù hợp</p>
                  <p className="empty-sub">
                    Thử đổi từ khóa tìm kiếm hoặc xem lại toàn bộ danh mục của NDTech.
                  </p>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    style={{ marginTop: 14 }}
                    onClick={() => {
                      setSearch('');
                      setSelectedCategory('all');
                    }}
                  >
                    Xem tất cả sản phẩm
                  </button>
                </div>
              ) : (
                <div className="product-grid">
                  {products.map((product, index) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      index={index}
                      isAdmin={false}
                      onSelect={setSelectedProduct}
                      onAddToCart={handleAddToCart}
                    />
                  ))}
                </div>
              )}
            </section>

            {/* CAM KẾT DỊCH VỤ TINH GỌN */}
            {showEditorialSections && (
              <section className="service-strip" data-reveal>
                <div className="service-item">
                  <div className="service-icon">
                    <Truck size={20} />
                  </div>
                  <div>
                    <h4>Giao nhanh nội thành 2h</h4>
                    <p>Miễn phí vận chuyển toàn quốc cho mọi đơn hàng đặt trực tuyến.</p>
                  </div>
                </div>
                <div className="service-item">
                  <div className="service-icon">
                    <ShieldCheck size={20} />
                  </div>
                  <div>
                    <h4>Chính hãng 100% · VAT đầy đủ</h4>
                    <p>Nguyên seal, kích hoạt bảo hành điện tử chính hãng 12 tháng.</p>
                  </div>
                </div>
                <div className="service-item">
                  <div className="service-icon">
                    <RotateCcw size={20} />
                  </div>
                  <div>
                    <h4>1 đổi 1 trong 30 ngày</h4>
                    <p>Hỗ trợ kiểm tra, cài đặt phần mềm và chuyển dữ liệu miễn phí.</p>
                  </div>
                </div>
                <div className="service-item">
                  <div className="service-icon">
                    <Sparkles size={20} />
                  </div>
                  <div>
                    <h4>Thu cũ đổi mới trợ giá</h4>
                    <p>Định giá minh bạch tại cửa hàng, hỗ trợ trả góp 0% nhanh gọn.</p>
                  </div>
                </div>
              </section>
            )}
          </div>
        )}
      </main>

      <footer className="footer">
        <div className="container footer-grid">
          <div className="footer-brand-col">
            <div className="footer-brand">
              <span className="brand-mark brand-mark-dark" aria-hidden="true">
                <span className="brand-mark-dot" />
              </span>
              <span className="brand-wordmark">
                ND<span className="brand-wordmark-thin">Tech</span>
              </span>
            </div>
            <p>
              Không gian trải nghiệm và mua sắm thiết bị công nghệ chính hãng — tinh tuyển từ điện
              thoại, máy tính đến âm thanh và góc làm việc hiện đại.
            </p>
          </div>

          <div className="footer-col">
            <h5>Danh mục</h5>
            <ul>
              {categories.slice(0, 6).map((cat) => (
                <li key={cat.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCategory(String(cat.id));
                      setActiveView('shop');
                      document
                        .getElementById('catalog')
                        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }}
                  >
                    {cat.name}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className="footer-col">
            <h5>Chính sách</h5>
            <ul>
              <li><span>Bảo hành chính hãng 12 tháng</span></li>
              <li><span>Giao nhanh nội thành 2 giờ</span></li>
              <li><span>Đổi mới miễn phí 30 ngày</span></li>
              <li><span>Trả góp 0% · Thu cũ đổi mới</span></li>
            </ul>
          </div>

          <div className="footer-col">
            <h5>Liên hệ &amp; Showroom</h5>
            <ul className="footer-contact-list">
              <li>
                <Phone size={14} />
                <span>1900 6868 (8:00 – 21:30)</span>
              </li>
              <li>
                <Mail size={14} />
                <span>support@ndtech.vn</span>
              </li>
              <li>
                <MapPin size={14} />
                <span>128 Lê Lợi, Quận 1, TP. Hồ Chí Minh</span>
              </li>
            </ul>
          </div>
        </div>

        <div className="container footer-bottom">
          <span>© 2027 NDTech. Bảo lưu mọi quyền.</span>
          <span>Xuân Đinh Mùi An Khang · Thiết bị công nghệ chính hãng</span>
        </div>
      </footer>

      <ProductDetailModal
        product={selectedProduct}
        isAdmin={false}
        onClose={() => setSelectedProduct(null)}
        onAddToCart={handleAddToCart}
        onBuyNow={handleBuyNow}
      />

      <CartDrawer
        open={cartOpen}
        items={cartItems}
        user={user}
        onClose={() => setCartOpen(false)}
        onUpdateQty={handleUpdateCartQty}
        onRemove={handleRemoveCartItem}
        onCheckout={handleRequestCheckout}
        activeVoucherCode={activeVoucherCode}
        onOpenWheel={() => {
          setCartOpen(false);
          setWheelOpen(true);
        }}
      />

      <CheckoutModal
        open={checkoutOpen}
        items={cartItems}
        user={user}
        onClose={() => setCheckoutOpen(false)}
        onRequireAuth={requireLoginForCheckout}
        onOrderSuccess={handleOrderSuccess}
        activeVoucherCode={activeVoucherCode}
        onVoucherApplied={setActiveVoucherCode}
        availableVouchers={availableVouchers}
      />

      <LuckyWheelModal
        open={wheelOpen}
        onClose={() => setWheelOpen(false)}
        promoConfig={promoConfig}
        clientId={clientId}
        onSpinComplete={handleSpinComplete}
        onApplyVoucher={handleApplyVoucher}
        activeVoucherCode={activeVoucherCode}
        showToast={showToast}
      />

      <AuthModal
        open={authOpen}
        notice={authNotice}
        onClose={() => {
          setAuthOpen(false);
          setAuthNotice('');
          setPendingCheckout(false);
        }}
        onAuthSuccess={handleAuthSuccess}
      />

      <ThaoChatbot
        categories={categories}
        onSelectProduct={setSelectedProduct}
        onAddToCart={handleAddToCart}
      />

      {toast && <div className={`toast ${toast.isError ? 'error' : ''}`}>{toast.message}</div>}
    </div>
  );
}
