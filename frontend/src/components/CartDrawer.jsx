import React from 'react';
import { X, Trash2, ShoppingBag } from 'lucide-react';
import { formatVND } from '../utils/format';

export default function CartDrawer({ open, items, onClose, onUpdateQty, onRemove, onCheckout }) {
  if (!open) return null;

  const subtotal = items.reduce((sum, item) => sum + Number(item.price) * Number(item.quantity), 0);

  return (
    <div className="drawer-overlay" onClick={onClose}>
      <aside className="drawer" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-header">
          <h2>Giỏ hàng ({items.reduce((s, i) => s + i.quantity, 0)})</h2>
          <button className="btn btn-ghost btn-icon" onClick={onClose}>
            <X size={20} />
          </button>
        </div>

        <div className="drawer-body">
          {items.length === 0 ? (
            <div className="empty-state">
              <ShoppingBag size={42} style={{ margin: '0 auto 12px', opacity: 0.35 }} />
              <p style={{ margin: 0, fontWeight: 600, color: 'var(--text)' }}>Giỏ hàng đang trống</p>
              <p style={{ margin: '6px 0 0', fontSize: '0.88rem' }}>
                Hãy chọn thêm sản phẩm công nghệ bạn yêu thích nhé.
              </p>
            </div>
          ) : (
            items.map((item) => (
              <div key={item.product_id} className="cart-item">
                <img
                  className="cart-item-img"
                  src={item.image_url || '/images/product-default.svg'}
                  alt={item.name}
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      fontWeight: 600,
                      fontSize: '0.92rem',
                      marginBottom: 4,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {item.name}
                  </div>
                  <div style={{ color: 'var(--primary)', fontWeight: 700, fontSize: '0.92rem', marginBottom: 8 }}>
                    {formatVND(item.price)}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div className="qty-control">
                      <button onClick={() => onUpdateQty(item.product_id, item.quantity - 1)}>-</button>
                      <span>{item.quantity}</span>
                      <button
                        onClick={() =>
                          onUpdateQty(item.product_id, Math.min(item.stock || 99, item.quantity + 1))
                        }
                      >
                        +
                      </button>
                    </div>
                    <button
                      className="btn btn-ghost btn-sm"
                      style={{ color: 'var(--danger)' }}
                      onClick={() => onRemove(item.product_id)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {items.length > 0 && (
          <div className="drawer-footer">
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6, fontSize: '0.9rem' }}>
              <span style={{ color: 'var(--text-muted)' }}>Phí vận chuyển</span>
              <span style={{ color: 'var(--success)', fontWeight: 600 }}>Miễn phí</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
              <span style={{ fontWeight: 700 }}>Tổng thanh toán</span>
              <span style={{ fontWeight: 800, fontSize: '1.15rem', color: 'var(--primary)' }}>
                {formatVND(subtotal)}
              </span>
            </div>
            <button className="btn btn-primary" style={{ width: '100%' }} onClick={onCheckout}>
              Tiến hành đặt hàng
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
