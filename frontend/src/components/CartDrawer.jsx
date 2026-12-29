import React from 'react';
import { X, Trash2, ShoppingBag, ArrowRight, Truck, Gift, Ticket, Lock } from 'lucide-react';
import { formatVND } from '../utils/format';

export default function CartDrawer({
  open,
  items,
  user,
  onClose,
  onUpdateQty,
  onRemove,
  onCheckout,
  activeVoucherCode,
  onOpenWheel,
}) {
  if (!open) return null;

  const totalCount = items.reduce((s, i) => s + Number(i.quantity), 0);
  const subtotal = items.reduce((sum, item) => sum + Number(item.price) * Number(item.quantity), 0);

  return (
    <div className="drawer-overlay" onClick={onClose}>
      <aside className="drawer" onClick={(e) => e.stopPropagation()}>
        <div className="drawer-header">
          <div>
            <h2>Giỏ hàng</h2>
            <span className="drawer-subtitle">{totalCount} sản phẩm đã chọn</span>
          </div>
          <button className="btn btn-ghost btn-icon" onClick={onClose} aria-label="Đóng giỏ hàng">
            <X size={20} />
          </button>
        </div>

        {items.length > 0 && (
          <div className="drawer-shipping-bar">
            <Truck size={15} />
            <span>Đơn hàng của bạn được <strong>miễn phí giao nhanh 2h</strong></span>
          </div>
        )}

        {activeVoucherCode ? (
          <div className="drawer-voucher-bar active">
            <div className="drawer-voucher-info">
              <Ticket size={15} />
              <span>
                Đang chọn mã: <strong>{activeVoucherCode}</strong>
              </span>
            </div>
            <button
              type="button"
              className="drawer-voucher-action"
              onClick={onOpenWheel}
            >
              Đổi mã
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="drawer-voucher-nudge"
            onClick={onOpenWheel}
          >
            <Gift size={15} />
            <span>Chưa có mã giảm giá? Quay Lì Xì Tết nhận tới 500K →</span>
          </button>
        )}

        <div className="drawer-body">
          {items.length === 0 ? (
            <div className="empty-state">
              <div className="empty-icon-ring">
                <ShoppingBag size={28} />
              </div>
              <p className="empty-title">Giỏ hàng đang trống</p>
              <p className="empty-sub">
                Chọn thêm thiết bị công nghệ bạn yêu thích để trải nghiệm giao nhanh 2h.
              </p>
            </div>
          ) : (
            items.map((item) => (
              <div key={item.product_id} className="cart-item">
                <div className="cart-item-img-wrap">
                  <img
                    className="cart-item-img"
                    src={item.image_url || '/images/product-default.svg'}
                    alt={item.name}
                  />
                </div>
                <div className="cart-item-info">
                  <div className="cart-item-name">{item.name}</div>
                  <div className="cart-item-price">{formatVND(item.price)}</div>
                  <div className="cart-item-controls">
                    <div className="qty-control">
                      <button
                        type="button"
                        onClick={() => onUpdateQty(item.product_id, item.quantity - 1)}
                      >
                        −
                      </button>
                      <span>{item.quantity}</span>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateQty(item.product_id, Math.min(item.stock || 99, item.quantity + 1))
                        }
                      >
                        +
                      </button>
                    </div>
                    <button
                      type="button"
                      className="cart-remove-btn"
                      onClick={() => onRemove(item.product_id)}
                      aria-label={`Xóa ${item.name}`}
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
            <div className="drawer-summary-row">
              <span>Phí vận chuyển</span>
              <span className="text-success">Miễn phí</span>
            </div>
            <div className="drawer-summary-total">
              <span>Tổng thanh toán</span>
              <strong>{formatVND(subtotal)}</strong>
            </div>
            <button className="btn btn-primary drawer-checkout-btn" onClick={onCheckout}>
              {user ? (
                <>
                  <span>Tiến hành đặt hàng</span>
                  <ArrowRight size={16} />
                </>
              ) : (
                <>
                  <Lock size={15} />
                  <span>Đăng nhập để đặt hàng</span>
                </>
              )}
            </button>
            {!user && (
              <p className="drawer-auth-note">
                Cần đăng nhập hoặc đăng ký tài khoản NDTech để xác nhận đơn hàng &amp; tích điểm bảo hành.
              </p>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}
