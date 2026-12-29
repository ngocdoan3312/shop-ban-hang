import React, { useEffect, useState } from 'react';
import {
  Search,
  ShoppingBag,
  User,
  ShieldCheck,
  Package,
  LogOut,
  X,
  ArrowUpRight,
  Gift,
} from 'lucide-react';

export default function Navbar({
  search,
  onSearchChange,
  cartCount,
  onOpenCart,
  onOpenWheel,
  remainingSpins = 0,
  user,
  onOpenAuth,
  onLogout,
  activeView,
  onNavigate,
}) {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <header className={`navbar ${scrolled ? 'scrolled' : ''}`}>
      <div className="container navbar-inner">
        <button className="brand" onClick={() => onNavigate('shop')} aria-label="NDTech Trang chủ">
          <span className="brand-mark" aria-hidden="true">
            <span className="brand-mark-dot" />
          </span>
          <span className="brand-wordmark">
            ND<span className="brand-wordmark-thin">Tech</span>
          </span>
        </button>

        {activeView === 'shop' && (
          <div className="search-box">
            <Search size={17} className="search-icon" />
            <input
              type="text"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Tìm iPhone 16, MacBook M4, Sony XM5, màn hình 4K..."
            />
            {search && (
              <button
                type="button"
                className="search-clear"
                onClick={() => onSearchChange('')}
                aria-label="Xóa từ khóa"
              >
                <X size={14} />
              </button>
            )}
          </div>
        )}

        <div className="nav-actions" style={{ marginLeft: activeView !== 'shop' ? 'auto' : 0 }}>
          {activeView !== 'shop' && (
            <button className="btn btn-secondary btn-sm" onClick={() => onNavigate('shop')}>
              <span>Cửa hàng</span>
              <ArrowUpRight size={14} />
            </button>
          )}

          {user?.role === 'admin' && (
            <button
              className={`btn btn-sm ${activeView === 'admin' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => onNavigate('admin')}
            >
              <ShieldCheck size={15} />
              <span>Quản trị</span>
            </button>
          )}

          {user && (
            <button
              className={`btn btn-sm ${activeView === 'orders' ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => onNavigate('orders')}
              title="Đơn hàng của tôi"
            >
              <Package size={15} />
              <span>Đơn hàng</span>
            </button>
          )}

          {onOpenWheel && (
            <button
              type="button"
              className="nav-wheel-btn"
              onClick={onOpenWheel}
              title="Vòng Quay Lì Xì Tết 2027"
            >
              <Gift size={16} />
              <span className="nav-wheel-label">Quay Lì Xì</span>
              {remainingSpins > 0 && <span className="nav-wheel-badge">{remainingSpins}</span>}
            </button>
          )}

          <button className="cart-trigger" onClick={onOpenCart} title="Giỏ hàng">
            <ShoppingBag size={18} />
            <span className="cart-trigger-label">Giỏ hàng</span>
            <span className={`cart-count-pill ${cartCount > 0 ? 'has-items' : ''}`}>{cartCount}</span>
          </button>

          {user ? (
            <div className="nav-user">
              <span className="nav-user-avatar" aria-hidden="true">
                {(user.full_name || user.email || 'U').charAt(0).toUpperCase()}
              </span>
              <span className="nav-user-name" title={user.email}>
                {user.full_name}
              </span>
              <button className="btn btn-ghost btn-icon btn-sm" onClick={onLogout} title="Đăng xuất">
                <LogOut size={16} />
              </button>
            </div>
          ) : (
            <button className="btn btn-primary btn-sm nav-login-btn" onClick={onOpenAuth}>
              <User size={15} />
              <span>Đăng nhập</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
