const crypto = require('crypto');
const express = require('express');
const { pool } = require('../config/db');
const { requireAuth, requireAdmin } = require('../middleware/auth');
const { ensurePromoSchema } = require('../config/initPromoTables');
const { calculateVoucherDiscount } = require('./promo.routes');

const router = express.Router();

const PHONE_REGEX = /^[0-9+\-\s().]{8,16}$/;
const ALLOWED_PAYMENTS = ['cod', 'bank_transfer', 'ewallet'];
const ALLOWED_STATUSES = ['pending', 'confirmed', 'shipping', 'completed', 'cancelled'];
const ALLOWED_STATUS_TRANSITIONS = {
  pending: ['confirmed', 'shipping', 'completed', 'cancelled'],
  confirmed: ['shipping', 'completed', 'cancelled'],
  shipping: ['completed', 'cancelled'],
  completed: [],
  cancelled: [],
};
const STATUS_LABELS = {
  pending: 'chờ xác nhận',
  confirmed: 'đã xác nhận',
  shipping: 'đang giao hàng',
  completed: 'hoàn thành',
  cancelled: 'đã hủy',
};

function formatVND(amount) {
  return new Intl.NumberFormat('vi-VN').format(Number(amount || 0)) + '₫';
}

function generateOrderCode() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `NDT-${y}${m}${d}-${rand}`;
}

function isStrictPositiveInt(value) {
  if (typeof value === 'boolean' || value === null || value === undefined || value === '') {
    return false;
  }
  const num = Number(value);
  return Number.isInteger(num) && num >= 1;
}

async function attachOrderItems(orders, executor = pool) {
  if (orders.length === 0) return [];
  const ids = orders.map((o) => o.id);
  const [items] = await executor.query(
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
    total_amount: Number(o.total_amount || 0),
    discount_amount: Number(o.discount_amount || 0),
    voucher_code: o.voucher_code || null,
    items: map.get(o.id) || [],
  }));
}

// POST /api/orders (Bắt buộc đăng nhập tài khoản mới được đặt hàng)
router.post('/', requireAuth, async (req, res, next) => {
  let conn;
  let inTransaction = false;

  try {
    await ensurePromoSchema();

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const {
      customer_name,
      customer_phone,
      shipping_address,
      note,
      payment_method = 'cod',
      voucher_code,
      items,
    } = body;

    if (
      typeof customer_name !== 'string' ||
      typeof customer_phone !== 'string' ||
      typeof shipping_address !== 'string'
    ) {
      return res.status(400).json({
        message: 'Vui lòng điền đầy đủ họ tên, số điện thoại và địa chỉ giao hàng hợp lệ.',
      });
    }

    const cleanName = customer_name.trim();
    const cleanPhone = customer_phone.trim();
    const cleanAddress = shipping_address.trim();

    if (!cleanName || !cleanPhone || !cleanAddress) {
      return res.status(400).json({
        message: 'Vui lòng điền đầy đủ họ tên, số điện thoại và địa chỉ giao hàng.',
      });
    }
    if (cleanName.length > 120) {
      return res.status(400).json({ message: 'Họ tên không được vượt quá 120 ký tự.' });
    }
    if (!PHONE_REGEX.test(cleanPhone)) {
      return res.status(400).json({
        message: 'Số điện thoại không hợp lệ (8-16 ký tự số, có thể gồm +, -, khoảng trắng).',
      });
    }
    if (cleanAddress.length > 255) {
      return res.status(400).json({ message: 'Địa chỉ giao hàng không được vượt quá 255 ký tự.' });
    }

    let cleanNote = '';
    if (note !== undefined && note !== null) {
      if (typeof note !== 'string') {
        return res.status(400).json({ message: 'Ghi chú đơn hàng phải là chuỗi ký tự.' });
      }
      cleanNote = note.trim();
      if (cleanNote.length > 255) {
        return res.status(400).json({ message: 'Ghi chú không được vượt quá 255 ký tự.' });
      }
    }

    let cleanVoucherCode = '';
    if (voucher_code !== undefined && voucher_code !== null && voucher_code !== '') {
      if (typeof voucher_code !== 'string') {
        return res.status(400).json({ message: 'Mã ưu đãi phải là chuỗi ký tự.' });
      }
      cleanVoucherCode = voucher_code.trim().toUpperCase();
      if (cleanVoucherCode.length > 40) {
        return res.status(400).json({ message: 'Mã ưu đãi không hợp lệ.' });
      }
    }

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ message: 'Giỏ hàng đang trống.' });
    }

    // Kiểm tra và gom số lượng theo product_id, sau đó sắp xếp tăng dần để tránh deadlock
    const qtyByProductId = new Map();
    for (const item of items) {
      if (!item || typeof item !== 'object') {
        return res.status(400).json({ message: 'Dữ liệu sản phẩm trong giỏ hàng không hợp lệ.' });
      }
      if (!isStrictPositiveInt(item.product_id)) {
        return res.status(400).json({ message: 'Mã sản phẩm không hợp lệ.' });
      }
      if (!isStrictPositiveInt(item.quantity)) {
        return res.status(400).json({ message: 'Số lượng sản phẩm phải là số nguyên dương.' });
      }
      const productId = Number(item.product_id);
      const quantity = Number(item.quantity);
      qtyByProductId.set(productId, (qtyByProductId.get(productId) || 0) + quantity);
    }

    const sortedItems = [...qtyByProductId.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([product_id, quantity]) => ({ product_id, quantity }));

    const payment = ALLOWED_PAYMENTS.includes(payment_method) ? payment_method : 'cod';

    conn = await pool.getConnection();
    await conn.beginTransaction();
    inTransaction = true;

    let subtotal = 0;
    const verifiedItems = [];

    for (const item of sortedItems) {
      const [rows] = await conn.query(
        'SELECT id, name, price, stock FROM products WHERE id = ? FOR UPDATE',
        [item.product_id]
      );
      if (rows.length === 0) {
        await conn.rollback();
        inTransaction = false;
        return res.status(404).json({ message: `Sản phẩm #${item.product_id} không tồn tại.` });
      }

      const product = rows[0];
      if (product.stock < item.quantity) {
        await conn.rollback();
        inTransaction = false;
        return res.status(400).json({
          message: `Sản phẩm "${product.name}" chỉ còn ${product.stock} chiếc trong kho.`,
        });
      }

      const lineSubtotal = Number(product.price) * item.quantity;
      subtotal += lineSubtotal;
      verifiedItems.push({
        product_id: product.id,
        product_name: product.name,
        product_price: Number(product.price),
        quantity: item.quantity,
        subtotal: lineSubtotal,
      });

      await conn.query('UPDATE products SET stock = stock - ? WHERE id = ?', [
        item.quantity,
        product.id,
      ]);
    }

    // Kiểm tra và áp dụng voucher trong cùng transaction (không tin giá giảm từ client)
    let appliedVoucherCode = null;
    let discountAmount = 0;

    if (cleanVoucherCode) {
      const [voucherRows] = await conn.query(
        `SELECT *,
           CASE WHEN expires_at IS NOT NULL AND expires_at <= NOW() THEN 1 ELSE 0 END AS is_expired
         FROM vouchers
         WHERE code = ?
         FOR UPDATE`,
        [cleanVoucherCode]
      );

      if (voucherRows.length === 0) {
        await conn.rollback();
        inTransaction = false;
        return res.status(400).json({ message: `Mã ưu đãi "${cleanVoucherCode}" không tồn tại.` });
      }

      const voucher = voucherRows[0];
      if (Number(voucher.is_expired) === 1) {
        await conn.rollback();
        inTransaction = false;
        return res.status(400).json({ message: `Mã ưu đãi "${voucher.code}" đã hết hạn sử dụng.` });
      }
      if (Number(voucher.used_count) >= Number(voucher.max_uses)) {
        await conn.rollback();
        inTransaction = false;
        return res.status(400).json({ message: `Mã ưu đãi "${voucher.code}" đã hết lượt sử dụng.` });
      }
      const minOrderAmount = Number(voucher.min_order_amount || 0);
      if (subtotal < minOrderAmount) {
        await conn.rollback();
        inTransaction = false;
        return res.status(400).json({
          message: `Đơn hàng tối thiểu ${formatVND(minOrderAmount)} để áp dụng mã ${voucher.code}.`,
        });
      }

      discountAmount = calculateVoucherDiscount(voucher, subtotal);
      appliedVoucherCode = voucher.code;

      await conn.query('UPDATE vouchers SET used_count = used_count + 1 WHERE id = ?', [voucher.id]);
    }

    const totalAmount = Math.max(0, subtotal - discountAmount);
    const userId = req.user ? req.user.id : null;

    let orderId = null;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const orderCode = generateOrderCode();
      try {
        const [orderResult] = await conn.query(
          `INSERT INTO orders
             (order_code, user_id, customer_name, customer_phone, shipping_address, note, payment_method, status, total_amount, voucher_code, discount_amount)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`,
          [
            orderCode,
            userId,
            cleanName,
            cleanPhone,
            cleanAddress,
            cleanNote,
            payment,
            totalAmount,
            appliedVoucherCode,
            discountAmount,
          ]
        );
        orderId = orderResult.insertId;
        break;
      } catch (insertErr) {
        if (insertErr.code !== 'ER_DUP_ENTRY' || attempt === 4) {
          throw insertErr;
        }
      }
    }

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
    inTransaction = false;
    conn.release();
    conn = null;

    const [createdRows] = await pool.query('SELECT * FROM orders WHERE id = ?', [orderId]);
    const [orderWithItems] = await attachOrderItems(createdRows, pool);

    return res.status(201).json({
      message: 'Đặt hàng thành công!',
      order: orderWithItems,
    });
  } catch (err) {
    if (conn && inTransaction) {
      await conn.rollback().catch(() => {});
    }
    return next(err);
  } finally {
    if (conn) {
      conn.release();
      conn = null;
    }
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
  let conn;
  let inTransaction = false;

  try {
    await ensurePromoSchema();

    const orderId = Number(req.params.id);
    if (!Number.isInteger(orderId) || orderId < 1) {
      return res.status(400).json({ message: 'Mã đơn hàng không hợp lệ.' });
    }

    const { status } = req.body || {};
    if (typeof status !== 'string' || !ALLOWED_STATUSES.includes(status)) {
      return res.status(400).json({ message: 'Trạng thái đơn hàng không hợp lệ.' });
    }

    conn = await pool.getConnection();
    await conn.beginTransaction();
    inTransaction = true;

    const [orderRows] = await conn.query('SELECT * FROM orders WHERE id = ? FOR UPDATE', [orderId]);
    if (orderRows.length === 0) {
      await conn.rollback();
      inTransaction = false;
      return res.status(404).json({ message: 'Không tìm thấy đơn hàng.' });
    }

    const existingOrder = orderRows[0];
    const currentStatus = existingOrder.status;

    if (currentStatus === status) {
      await conn.commit();
      inTransaction = false;
      conn.release();
      conn = null;
      const [sameOrder] = await attachOrderItems([existingOrder], pool);
      return res.json({
        message: 'Đơn hàng đã ở trạng thái này.',
        order: sameOrder,
      });
    }

    const allowedNext = ALLOWED_STATUS_TRANSITIONS[currentStatus] || [];
    if (!allowedNext.includes(status)) {
      await conn.rollback();
      inTransaction = false;
      return res.status(400).json({
        message: `Không thể chuyển đơn hàng từ trạng thái "${STATUS_LABELS[currentStatus] || currentStatus}" sang "${STATUS_LABELS[status] || status}".`,
      });
    }

    // Khi hủy đơn: hoàn lại tồn kho và hoàn lượt sử dụng voucher (nếu có)
    if (status === 'cancelled') {
      const [orderItems] = await conn.query(
        'SELECT product_id, quantity FROM order_items WHERE order_id = ? ORDER BY product_id ASC',
        [orderId]
      );

      for (const item of orderItems) {
        if (item.product_id !== null && item.product_id !== undefined) {
          await conn.query('UPDATE products SET stock = stock + ? WHERE id = ?', [
            Number(item.quantity),
            Number(item.product_id),
          ]);
        }
      }

      if (existingOrder.voucher_code) {
        await conn.query(
          'UPDATE vouchers SET used_count = GREATEST(0, used_count - 1) WHERE code = ?',
          [existingOrder.voucher_code]
        );
      }
    }

    await conn.query('UPDATE orders SET status = ? WHERE id = ?', [status, orderId]);
    await conn.commit();
    inTransaction = false;
    conn.release();
    conn = null;

    const [rows] = await pool.query('SELECT * FROM orders WHERE id = ?', [orderId]);
    const [order] = await attachOrderItems(rows, pool);
    return res.json({
      message:
        status === 'cancelled'
          ? 'Đã hủy đơn hàng, hoàn lại tồn kho và lượt sử dụng mã ưu đãi.'
          : 'Cập nhật trạng thái đơn hàng thành công.',
      order,
    });
  } catch (err) {
    if (conn && inTransaction) {
      await conn.rollback().catch(() => {});
    }
    return next(err);
  } finally {
    if (conn) {
      conn.release();
      conn = null;
    }
  }
});

module.exports = router;
