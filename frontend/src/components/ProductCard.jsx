import React from 'react';
import { ShoppingCart } from 'lucide-react';
import { formatVND } from '../utils/format';

export default function ProductCard({ product, isAdmin, onSelect, onAddToCart }) {
  const discount =
    product.original_price && Number(product.original_price) > Number(product.price)
      ? Math.round(
          ((Number(product.original_price) - Number(product.price)) / Number(product.original_price)) * 100
        )
      : 0;

  const outOfStock =
    product.in_stock === false || (product.stock !== undefined && Number(product.stock) <= 0);

  return (
    <article className="product-card">
      <div className="product-thumb" onClick={() => onSelect(product)}>
        {product.badge && <span className="product-badge">{product.badge}</span>}
        {discount > 0 && <span className="discount-chip">-{discount}%</span>}
        <img src={product.image_url || '/images/product-default.svg'} alt={product.name} />
      </div>

      <div className="product-body">
        <div className="product-cat">{product.category_name}</div>
        <h3 className="product-title" onClick={() => onSelect(product)}>
          {product.name}
        </h3>
        <p className="product-desc">{product.description}</p>

        <div className="price-row">
          <span className="price-current">{formatVND(product.price)}</span>
          {discount > 0 && <span className="price-old">{formatVND(product.original_price)}</span>}
        </div>

        <div
          className="product-footer"
          style={{ justifyContent: isAdmin || outOfStock ? 'space-between' : 'flex-end' }}
        >
          {isAdmin ? (
            <span className={`stock-text ${outOfStock ? 'out' : ''}`}>
              {outOfStock ? 'Hết hàng' : `Còn ${product.stock} sp`}
            </span>
          ) : outOfStock ? (
            <span className="stock-text out">Hết hàng</span>
          ) : null}
          <button
            className="btn btn-primary btn-sm"
            disabled={outOfStock}
            onClick={() => onAddToCart(product, 1)}
          >
            <ShoppingCart size={15} />
            <span>Thêm giỏ</span>
          </button>
        </div>
      </div>
    </article>
  );
}
