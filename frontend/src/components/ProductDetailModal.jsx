import React, { useState, useEffect } from 'react';
import { X, ShoppingBag, CheckCircle2, Truck, ShieldCheck, RotateCcw } from 'lucide-react';
import { formatVND } from '../utils/format';

export default function ProductDetailModal({ product, isAdmin, onClose, onAddToCart, onBuyNow }) {
  const [qty, setQty] = useState(1);

  useEffect(() => {
    setQty(1);
  }, [product?.id]);

  if (!product) return null;

  const outOfStock =
    product.in_stock === false || (product.stock !== undefined && Number(product.stock) <= 0);
  const maxQty = product.stock !== undefined ? Math.max(1, Number(product.stock)) : 99;
  const discount =
    product.original_price && Number(product.original_price) > Number(product.price)
      ? Math.round(
          ((Number(product.original_price) - Number(product.price)) / Number(product.original_price)) * 100
        )
      : 0;

  return (
    <div className="overlay" onClick={onClose}>
      <div
        className="modal modal-detail"
        role="dialog"
        aria-modal="true"
        aria-label={product.name}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <div className="modal-header-kicker">
            <span className="kicker-dot" />
            <span>{product.category_name || 'Sản phẩm chính hãng'}</span>
          </div>
          <button className="btn btn-ghost btn-icon" onClick={onClose} aria-label="Đóng">
            <X size={20} />
          </button>
        </div>

        <div className="modal-body">
          <div className="detail-grid">
            <div className="detail-img-box">
              {product.badge && <span className="product-badge">{product.badge}</span>}
              {discount > 0 && <span className="discount-chip">−{discount}%</span>}
              <img src={product.image_url || '/images/product-default.svg'} alt={product.name} />
            </div>

            <div className="detail-info">
              <h2 className="detail-title">{product.name}</h2>

              <div className="price-row" style={{ marginBottom: 16 }}>
                <span className="price-current" style={{ fontSize: '1.65rem' }}>
                  {formatVND(product.price)}
                </span>
                {discount > 0 && (
                  <span className="price-old" style={{ fontSize: '1rem' }}>
                    {formatVND(product.original_price)}
                  </span>
                )}
              </div>

              <p className="detail-desc">{product.description}</p>

              <div className={`detail-availability ${outOfStock ? 'out' : ''}`}>
                <CheckCircle2 size={16} />
                <span>
                  {outOfStock
                    ? 'Hiện tạm hết hàng'
                    : isAdmin && product.stock !== undefined
                      ? `Còn sẵn ${product.stock} sản phẩm tại kho`
                      : 'Sẵn hàng · Giao nhanh nội thành trong 2 giờ'}
                </span>
              </div>

              <div className="detail-perks">
                <div>
                  <Truck size={15} />
                  <span>Freeship toàn quốc</span>
                </div>
                <div>
                  <ShieldCheck size={15} />
                  <span>Bảo hành 12 tháng</span>
                </div>
                <div>
                  <RotateCcw size={15} />
                  <span>Đổi mới 30 ngày</span>
                </div>
              </div>

              {!outOfStock && (
                <div className="detail-qty-row">
                  <span>Số lượng</span>
                  <div className="qty-control">
                    <button type="button" onClick={() => setQty((q) => Math.max(1, q - 1))}>−</button>
                    <span>{qty}</span>
                    <button type="button" onClick={() => setQty((q) => Math.min(maxQty, q + 1))}>+</button>
                  </div>
                </div>
              )}

              <div className="detail-actions">
                <button
                  className="btn btn-secondary"
                  style={{ flex: 1 }}
                  disabled={outOfStock}
                  onClick={() => {
                    onAddToCart(product, qty);
                    onClose();
                  }}
                >
                  <ShoppingBag size={16} />
                  <span>Thêm vào giỏ</span>
                </button>
                <button
                  className="btn btn-accent"
                  style={{ flex: 1 }}
                  disabled={outOfStock}
                  onClick={() => {
                    onBuyNow(product, qty);
                    onClose();
                  }}
                >
                  Mua ngay
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
