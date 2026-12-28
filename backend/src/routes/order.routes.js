const express = require('express');
const { pool } = require('../config/db');
const { requireAuth, optionalAuth, requireAdmin } = require('../middleware/auth');

const router = express.Router();

function generateOrderCode() {
  const now = new Date();
  const y = now.getFullYear().toString().slice(-2);
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `AT${y}${m}${d}-${rand}`;
}

async function attachOrderItems(orders) {
  if (orders.length === 0) return [];
  const ids = orders.map((o) => o.id);
  const [items] = await pool.query(
    `SELECT oi.*, p.image_url
     FROM order_items oi
     LEFT JOIN products p ON p.id = oi.product_id
     WHERE oi.order_id IN (?)`,
    [ids]
  );

  const map = new Map();
  for (const item of items) {
    if (!map.has(item.order_id)) map.set(item.order_id, []);
    map.get(item.order_id).push(item);
  }

  return orders.map((o) => ({
    ...o,
    items: map.get(o.id) || [],
  }));
}

// POST /api/orders (Guest hoặc User đã đăng nhập đều đặt hàng được)
router.post('/', optionalAuth, async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    const {
      customer_name,
      customer_phone,
      shipping_address,
      note = '',
      payment_method = 'cod',
      items = [],
    } = req.body;

    if (!customer_name || !customer_phone || !shipping_address) {
      return res.status(400).json({ message: 'Vui lòng điền đầy đủ họ tên, số điện thoại và địa chỉ giao hàng.' });
    }
    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ message: 'Giỏ hàng đang trống.' });
    }

    const allowedPayments = ['cod', 'bank_transfer', 'ewallet'];
    const payment = allowedPayments.includes(payment_method) ? payment_method : 'cod';

    await conn.beginTransaction();

    let totalAmount = 0;
    const verifiedItems = [];

    for (const item of items) {
      const productId = Number(item.product_id);
      const quantity = Math.max(1, Number(item.quantity) || 1);

      const [rows] = await conn.query(
        'SELECT id, name, price, stock FROM products WHERE id = ? FOR UPDATE',
        [productId]
      );
      if (rows.length === 0) {
        await conn.rollback();
        return res.status(404).json({ message: `Sản phẩm #${productId} không tồn tại.` });
      }

      const product = rows[0];
      if (product.stock < quantity) {
        await conn.rollback();
        return res.status(400).json({
          message: `Sản phẩm "${product.name}" chỉ còn ${product.stock} chiếc trong kho.`,
        });
      }

      const subtotal = Number(product.price) * quantity;
      totalAmount += subtotal;
      verifiedItems.push({
        product_id: product.id,
        product_name: product.name,
        product_price: Number(product.price),
        quantity,
        subtotal,
      });

      await conn.query('UPDATE products SET stock = stock - ? WHERE id = ?', [quantity, product.id]);
    }

    const orderCode = generateOrderCode();
    const userId = req.user ? req.user.id : null;

    const [orderResult] = await conn.query(
      `INSERT INTO orders (order_code, user_id, customer_name, customer_phone, shipping_address, note, payment_method, status, total_amount)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
      [
        orderCode,
        userId,
        customer_name.trim(),
        customer_phone.trim(),
        shipping_address.trim(),
        note.trim(),
        payment,
        totalAmount,
      ]
    );

    const orderId = orderResult.insertId;

    for (const vi of verifiedItems) {
      await conn.query(
        `INSERT INTO order_items (order_id, product_id, product_name, product_price, quantity, subtotal)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [orderId, vi.product_id, vi.product_name, vi.product_price, vi.quantity, vi.subtotal]
      );
    }

    if (userId) {
      await conn.query('DELETE FROM cart_items WHERE user_id = ?', [userId]);
    }

    await conn.commit();

    const [createdRows] = await pool.query('SELECT * FROM orders WHERE id = ?', [orderId]);
    const [orderWithItems] = await attachOrderItems(createdRows);

    return res.status(201).json({
      message: 'Đặt hàng thành công!',
      order: orderWithItems,
    });
  } catch (err) {
    await conn.rollback();
    return next(err);
  } finally {
    conn.release();
  }
});

// GET /api/orders/my (Đơn hàng của khách hàng đang đăng nhập)
router.get('/my', requireAuth, async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      'SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC',
      [req.user.id]
    );
    const orders = await attachOrderItems(rows);
    return res.json({ orders });
  } catch (err) {
    return next(err);
  }
});

// GET /api/orders/stats/summary (Thống kê tổng quan Admin)
router.get('/stats/summary', requireAuth, requireAdmin, async (_req, res, next) => {
  try {
    const [[revRow]] = await pool.query(
      "SELECT COALESCE(SUM(total_amount), 0) AS total_revenue FROM orders WHERE status != 'cancelled'"
    );
    const [[orderRow]] = await pool.query('SELECT COUNT(*) AS total_orders FROM orders');
    const [[pendingRow]] = await pool.query(
      "SELECT COUNT(*) AS pending_orders FROM orders WHERE status = 'pending'"
    );
    const [[invRow]] = await pool.query(`
      SELECT
        COUNT(*) AS total_products,
        COALESCE(SUM(stock), 0) AS total_stock_units,
        SUM(CASE WHEN stock = 0 THEN 1 ELSE 0 END) AS out_of_stock_products,
        SUM(CASE WHEN stock > 0 AND stock <= 10 THEN 1 ELSE 0 END) AS low_stock_products,
        COALESCE(SUM(cost_price * stock), 0) AS inventory_cost_value,
        COALESCE(SUM(price * stock), 0) AS inventory_retail_value,
        COALESCE(SUM((price - cost_price) * stock), 0) AS inventory_expected_profit
      FROM products
    `);
    const [[userRow]] = await pool.query("SELECT COUNT(*) AS total_customers FROM users WHERE role = 'customer'");

    return res.json({
      stats: {
        total_revenue: Number(revRow.total_revenue),
        total_orders: orderRow.total_orders,
        pending_orders: pendingRow.pending_orders,
        total_products: Number(invRow.total_products || 0),
        total_stock_units: Number(invRow.total_stock_units || 0),
        out_of_stock_products: Number(invRow.out_of_stock_products || 0),
        low_stock_products: Number(invRow.low_stock_products || 0),
        inventory_cost_value: Number(invRow.inventory_cost_value || 0),
        inventory_retail_value: Number(invRow.inventory_retail_value || 0),
        inventory_expected_profit: Number(invRow.inventory_expected_profit || 0),
        total_customers: userRow.total_customers,
      },
    });
  } catch (err) {
    return next(err);
  }
});

// GET /api/orders (Admin xem tất cả đơn hàng)
router.get('/', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const { status = '' } = req.query;
    const where = status && status !== 'all' ? 'WHERE status = ?' : '';
    const params = status && status !== 'all' ? [status] : [];

    const [rows] = await pool.query(
      `SELECT * FROM orders ${where} ORDER BY created_at DESC`,
      params
    );
    const orders = await attachOrderItems(rows);
    return res.json({ orders });
  } catch (err) {
    return next(err);
  }
});

// PATCH /api/orders/:id/status (Admin cập nhật trạng thái đơn)
router.patch('/:id/status', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const { status } = req.body;
    const allowed = ['pending', 'confirmed', 'shipping', 'completed', 'cancelled'];
    if (!allowed.includes(status)) {
      return res.status(400).json({ message: 'Trạng thái đơn hàng không hợp lệ.' });
    }

    const [result] = await pool.query('UPDATE orders SET status = ? WHERE id = ?', [
      status,
      Number(req.params.id),
    ]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Không tìm thấy đơn hàng.' });
    }

    const [rows] = await pool.query('SELECT * FROM orders WHERE id = ?', [Number(req.params.id)]);
    const [order] = await attachOrderItems(rows);
    return res.json({
      message: 'Cập nhật trạng thái đơn hàng thành công.',
      order,
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
