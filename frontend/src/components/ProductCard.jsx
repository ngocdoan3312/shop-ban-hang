import React from 'react';
import { ShoppingBag, Eye, Plus } from 'lucide-react';
import { formatVND } from '../utils/format';

export default function ProductCard({ product, isAdmin, onSelect, onAddToCart, index = 0 }) {
  const discount =
    product.original_price && Number(product.original_price) > Number(product.price)
      ? Math.round(
          ((Number(product.original_price) - Number(product.price)) / Number(product.original_price)) * 100
        )
      : 0;

  const outOfStock =
    product.in_stock === false || (product.stock !== undefined && Number(product.stock) <= 0);

  return (
    <article
      className="product-card"
      data-reveal
      style={{ '--reveal-delay': `${Math.min(index % 4, 3) * 65}ms` }}
    >
      <div className="product-thumb" onClick={() => onSelect(product)}>
        <div className="product-thumb-glow" aria-hidden="true" />
        <div className="product-thumb-tags">
          {product.badge ? <span className="product-badge">{product.badge}</span> : <span />}
          {discount > 0 && <span className="discount-chip">−{discount}%</span>}
        </div>

        <img
          src={product.image_url || '/images/product-default.svg'}
          alt={product.name}
          loading="lazy"
        />

        <div className="card-quick-actions" onClick={(e) => e.stopPropagation()}>
          <button
            type="button"
            className="quick-btn quick-btn-view"
            onClick={() => onSelect(product)}
          >
            <Eye size={14} />
            <span>Xem nhanh</span>
          </button>
          <button
            type="button"
            className="quick-btn quick-btn-add"
            disabled={outOfStock}
            onClick={() => onAddToCart(product, 1)}
          >
            <Plus size={14} />
            <span>{outOfStock ? 'Hết hàng' : 'Thêm giỏ'}</span>
          </button>
        </div>
      </div>

      <div className="product-body">
        <div className="product-meta-row">
          <span className="product-cat">{product.category_name}</span>
          {isAdmin ? (
            <span className={`stock-dot ${outOfStock ? 'out' : ''}`}>
              {outOfStock ? 'Hết hàng' : `Kho: ${product.stock}`}
            </span>
          ) : outOfStock ? (
            <span className="stock-dot out">Tạm hết</span>
          ) : null}
        </div>

        <h3 className="product-title" onClick={() => onSelect(product)}>
          {product.name}
        </h3>
        <p className="product-desc">{product.description}</p>

        <div className="product-bottom">
          <div className="price-stack">
            <span className="price-current">{formatVND(product.price)}</span>
            {discount > 0 && <span className="price-old">{formatVND(product.original_price)}</span>}
          </div>

          <button
            type="button"
            className="card-add-icon"
            disabled={outOfStock}
            onClick={() => onAddToCart(product, 1)}
            title={outOfStock ? 'Hết hàng' : 'Thêm vào giỏ hàng'}
            aria-label={`Thêm ${product.name} vào giỏ hàng`}
          >
            <ShoppingBag size={16} />
          </button>
        </div>
      </div>
    </article>
  );
}
