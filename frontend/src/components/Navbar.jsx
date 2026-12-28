import React from 'react';
import {
  Search,
  ShoppingCart,
  User,
  ShieldCheck,
  Package,
  LogOut,
  Zap,
} from 'lucide-react';

export default function Navbar({
  search,
  onSearchChange,
  cartCount,
  onOpenCart,
  user,
  onOpenAuth,
  onLogout,
  activeView,
  onNavigate,
}) {
  return (
    <header className="navbar">
      <div className="container navbar-inner">
        <button className="brand" onClick={() => onNavigate('shop')}>
          <span className="brand-icon">
            <Zap size={20} />
          </span>
          <span>AuraTech</span>
        </button>

        {activeView === 'shop' && (
          <div className="search-box">
            <Search size={18} className="search-icon" />
            <input
              type="text"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Tìm laptop, tai nghe, bàn phím cơ, màn hình..."
            />
          </div>
        )}

        <div className="nav-actions" style={{ marginLeft: activeView !== 'shop' ? 'auto' : 0 }}>
          {activeView !== 'shop' && (
            <button className="btn btn-secondary btn-sm" onClick={() => onNavigate('shop')}>
              Cửa hàng
            </button>
          )}

          {user?.role === 'admin' && (
            <button
              className={`btn btn-sm ${activeView === 'admin' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => onNavigate('admin')}
            >
              <ShieldCheck size={16} />
              <span>Quản trị</span>
            </button>
          )}

          {user && (
            <button
              className={`btn btn-sm ${activeView === 'orders' ? 'btn-primary' : 'btn-ghost'}`}
              onClick={() => onNavigate('orders')}
              title="Đơn hàng của tôi"
            >
              <Package size={16} />
              <span>Đơn hàng</span>
            </button>
          )}

          <button className="btn btn-secondary btn-icon cart-btn" onClick={onOpenCart} title="Giỏ hàng">
            <ShoppingCart size={18} />
            {cartCount > 0 && <span className="cart-badge">{cartCount}</span>}
          </button>

          {user ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span
                style={{
                  fontSize: '0.86rem',
                  fontWeight: 600,
                  maxWidth: 130,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
                title={user.email}
              >
                {user.full_name}
              </span>
              <button className="btn btn-ghost btn-icon" onClick={onLogout} title="Đăng xuất">
                <LogOut size={17} />
              </button>
            </div>
          ) : (
            <button className="btn btn-primary btn-sm" onClick={onOpenAuth}>
              <User size={16} />
              <span>Đăng nhập</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
