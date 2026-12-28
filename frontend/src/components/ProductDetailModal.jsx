import React, { useState } from 'react';
import { X, ShoppingCart, CheckCircle2 } from 'lucide-react';
import { formatVND } from '../utils/format';

export default function ProductDetailModal({ product, isAdmin, onClose, onAddToCart, onBuyNow }) {
  const [qty, setQty] = useState(1);

  if (!product) return null;

  const outOfStock =
    product.in_stock === false || (product.stock !== undefined && Number(product.stock) <= 0);
  const maxQty = product.stock !== undefined ? Math.max(1, Number(product.stock)) : 99;

  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Chi tiết sản phẩm</h2>
          <button className="btn btn-ghost btn-icon" onClick={onClose}>
            <X size={20} />
          </button>
        </div>

        <div className="modal-body">
          <div className="detail-grid">
            <div className="detail-img-box">
              <img src={product.image_url || '/images/product-default.svg'} alt={product.name} />
            </div>

            <div>
              <div className="product-cat" style={{ marginBottom: 8 }}>
                {product.category_name}
              </div>
              <h2 style={{ margin: '0 0 12px', fontSize: '1.35rem', lineHeight: 1.3 }}>
                {product.name}
              </h2>

              <div className="price-row" style={{ marginBottom: 16 }}>
                <span className="price-current" style={{ fontSize: '1.45rem' }}>
                  {formatVND(product.price)}
                </span>
                {product.original_price && Number(product.original_price) > Number(product.price) && (
                  <span className="price-old" style={{ fontSize: '1rem' }}>
                    {formatVND(product.original_price)}
                  </span>
                )}
              </div>

              <p style={{ margin: '0 0 18px', color: 'var(--text-muted)', fontSize: '0.94rem' }}>
                {product.description}
              </p>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  fontSize: '0.88rem',
                  color: outOfStock ? 'var(--danger)' : 'var(--success)',
                  fontWeight: 600,
                  marginBottom: 18,
                }}
              >
                <CheckCircle2 size={16} />
                <span>
                  {outOfStock
                    ? 'Hiện tạm hết hàng'
                    : isAdmin && product.stock !== undefined
                      ? `Còn sẵn ${product.stock} sản phẩm — Giao nhanh 2h`
                      : 'Giao nhanh 2h · Bảo hành chính hãng 12 tháng'}
                </span>
              </div>

              {!outOfStock && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 20 }}>
                  <span style={{ fontSize: '0.9rem', fontWeight: 600 }}>Số lượng:</span>
                  <div className="qty-control">
                    <button onClick={() => setQty((q) => Math.max(1, q - 1))}>-</button>
                    <span>{qty}</span>
                    <button onClick={() => setQty((q) => Math.min(maxQty, q + 1))}>+</button>
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                <button
                  className="btn btn-secondary"
                  style={{ flex: 1 }}
                  disabled={outOfStock}
                  onClick={() => {
                    onAddToCart(product, qty);
                    onClose();
                  }}
                >
                  <ShoppingCart size={17} />
                  <span>Thêm vào giỏ</span>
                </button>
                <button
                  className="btn btn-primary"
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
