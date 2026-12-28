const express = require('express');
const { pool } = require('../config/db');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();

async function getUserCart(userId, isAdmin = false) {
  const [rows] = await pool.query(
    `SELECT ci.product_id, ci.quantity, p.name, p.price, p.original_price, p.stock, p.image_url, c.name AS category_name
     FROM cart_items ci
     JOIN products p ON p.id = ci.product_id
     JOIN categories c ON c.id = p.category_id
     WHERE ci.user_id = ?
     ORDER BY ci.created_at DESC`,
    [userId]
  );
  if (isAdmin) return rows;
  return rows.map(({ stock, ...rest }) => ({ ...rest, in_stock: Number(stock) > 0 }));
}

// GET /api/cart
router.get('/', requireAuth, async (req, res, next) => {
  try {
    const items = await getUserCart(req.user.id, req.user.role === 'admin');
    return res.json({ items });
  } catch (err) {
    return next(err);
  }
});

// POST /api/cart  { product_id, quantity }
router.post('/', requireAuth, async (req, res, next) => {
  try {
    const productId = Number(req.body.product_id);
    const quantity = Math.max(1, Number(req.body.quantity) || 1);

    const [products] = await pool.query('SELECT id, stock FROM products WHERE id = ?', [productId]);
    if (products.length === 0) {
      return res.status(404).json({ message: 'Sản phẩm không tồn tại.' });
    }
    if (products[0].stock <= 0) {
      return res.status(400).json({ message: 'Sản phẩm hiện đã hết hàng.' });
    }

    await pool.query(
      `INSERT INTO cart_items (user_id, product_id, quantity)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE quantity = LEAST(quantity + VALUES(quantity), ?)`,
      [req.user.id, productId, Math.min(quantity, products[0].stock), products[0].stock]
    );

    const items = await getUserCart(req.user.id, req.user.role === 'admin');
    return res.json({ items });
  } catch (err) {
    return next(err);
  }
});

// POST /api/cart/sync  { items: [{ product_id, quantity }] }
router.post('/sync', requireAuth, async (req, res, next) => {
  try {
    const incoming = Array.isArray(req.body.items) ? req.body.items : [];
    for (const item of incoming) {
      const productId = Number(item.product_id);
      const quantity = Math.max(1, Number(item.quantity) || 1);
      if (!productId) continue;

      const [products] = await pool.query('SELECT stock FROM products WHERE id = ?', [productId]);
      if (products.length === 0 || products[0].stock <= 0) continue;

      await pool.query(
        `INSERT INTO cart_items (user_id, product_id, quantity)
         VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE quantity = LEAST(GREATEST(quantity, VALUES(quantity)), ?)`,
        [req.user.id, productId, Math.min(quantity, products[0].stock), products[0].stock]
      );
    }
    const items = await getUserCart(req.user.id, req.user.role === 'admin');
    return res.json({ items });
  } catch (err) {
    return next(err);
  }
});

// PUT /api/cart/:productId  { quantity }
router.put('/:productId', requireAuth, async (req, res, next) => {
  try {
    const productId = Number(req.params.productId);
    const quantity = Number(req.body.quantity);

    if (quantity <= 0) {
      await pool.query('DELETE FROM cart_items WHERE user_id = ? AND product_id = ?', [req.user.id, productId]);
    } else {
      const [products] = await pool.query('SELECT stock FROM products WHERE id = ?', [productId]);
      if (products.length === 0) {
        return res.status(404).json({ message: 'Sản phẩm không tồn tại.' });
      }
      const clamped = Math.min(quantity, Math.max(1, products[0].stock));
      await pool.query(
        'UPDATE cart_items SET quantity = ? WHERE user_id = ? AND product_id = ?',
        [clamped, req.user.id, productId]
      );
    }

    const items = await getUserCart(req.user.id, req.user.role === 'admin');
    return res.json({ items });
  } catch (err) {
    return next(err);
  }
});

// DELETE /api/cart/:productId
router.delete('/:productId', requireAuth, async (req, res, next) => {
  try {
    await pool.query('DELETE FROM cart_items WHERE user_id = ? AND product_id = ?', [
      req.user.id,
      Number(req.params.productId),
    ]);
    const items = await getUserCart(req.user.id, req.user.role === 'admin');
    return res.json({ items });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
