const express = require('express');
const { pool } = require('../config/db');
const { requireAuth, requireAdmin } = require('../middleware/auth');

const router = express.Router();

// Toàn bộ API /api/admin chỉ dành cho Quản trị viên
router.use(requireAuth, requireAdmin);

function normalizePhone(raw) {
  let cleaned = String(raw || '')
    .trim()
    .replace(/[\s.\-()]/g, '');
  if (cleaned.startsWith('+84')) {
    cleaned = `0${cleaned.slice(3)}`;
  }
  return cleaned;
}

function normalizeSearchText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

function getTimestamp(value) {
  if (!value) return 0;
  const ts = new Date(value).getTime();
  return Number.isNaN(ts) ? 0 : ts;
}

function escapeCsvCell(value) {
  let str = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

function formatDateTimeVi(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

function formatExportDateStamp(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const year = parts.find((p) => p.type === 'year')?.value || String(date.getFullYear());
  const month =
    parts.find((p) => p.type === 'month')?.value || String(date.getMonth() + 1).padStart(2, '0');
  const day =
    parts.find((p) => p.type === 'day')?.value || String(date.getDate()).padStart(2, '0');
  return `${year}${month}${day}`;
}

async function buildCustomersDataset({ search = '', sort = 'spent_desc' } = {}) {
  const [orders] = await pool.query(`
    SELECT
      o.id,
      o.order_code,
      o.user_id,
      o.customer_name,
      o.customer_phone,
      o.shipping_address,
      o.note,
      o.payment_method,
      o.status,
      o.total_amount,
      o.voucher_code,
      o.discount_amount,
      o.created_at,
      u.email,
      u.full_name AS account_name,
      u.phone AS account_phone,
      u.address AS account_address,
      u.role AS account_role
    FROM orders o
    LEFT JOIN users u ON u.id = o.user_id
    ORDER BY o.created_at DESC, o.id DESC
  `);

  const itemsByOrderId = new Map();
  if (orders.length > 0) {
    const [orderItems] = await pool.query(`
      SELECT
        oi.id,
        oi.order_id,
        oi.product_id,
        oi.product_name,
        oi.product_price,
        oi.quantity,
        oi.subtotal,
        p.image_url
      FROM order_items oi
      LEFT JOIN products p ON p.id = oi.product_id
      ORDER BY oi.id ASC
    `);

    for (const item of orderItems) {
      if (!itemsByOrderId.has(item.order_id)) {
        itemsByOrderId.set(item.order_id, []);
      }
      itemsByOrderId.get(item.order_id).push({
        id: item.id,
        order_id: item.order_id,
        product_id: item.product_id,
        product_name: item.product_name,
        product_price: Number(item.product_price || 0),
        quantity: Number(item.quantity || 0),
        subtotal: Number(item.subtotal || 0),
        image_url: item.image_url || null,
      });
    }
  }

  const customerMap = new Map();

  for (const order of orders) {
    const normalizedPhone = normalizePhone(order.customer_phone);
    let customerKey;
    if (normalizedPhone) {
      customerKey = normalizedPhone;
    } else if (order.user_id !== null && order.user_id !== undefined) {
      customerKey = `user:${order.user_id}`;
    } else {
      customerKey = `order:${order.id}`;
    }

    const orderItems = itemsByOrderId.get(order.id) || [];
    const orderTotalAmount = Number(order.total_amount || 0);
    const orderDiscountAmount = Number(order.discount_amount || 0);
    const isValidOrder = order.status !== 'cancelled';
    const orderAddress = String(order.shipping_address || '').trim();
    const orderName = String(order.customer_name || '').trim();
    const orderPhone = String(order.customer_phone || '').trim();
    const accountName = String(order.account_name || '').trim();
    const accountPhone = String(order.account_phone || '').trim();
    const accountAddress = String(order.account_address || '').trim();
    const orderTs = getTimestamp(order.created_at);

    let group = customerMap.get(customerKey);
    if (!group) {
      group = {
        customer_key: customerKey,
        full_name: orderName || accountName || '',
        phone: orderPhone || accountPhone || '',
        email: order.email || null,
        is_registered: Boolean(order.user_id !== null && order.user_id !== undefined),
        latest_address: orderAddress || accountAddress || '',
        addresses: [],
        _addressSet: new Set(),
        order_count: 0,
        valid_order_count: 0,
        cancelled_order_count: 0,
        total_items: 0,
        total_spent: 0,
        first_order_at: order.created_at,
        last_order_at: order.created_at,
        _productMap: new Map(),
        orders: [],
      };
      customerMap.set(customerKey, group);
    } else {
      if (!group.full_name && (orderName || accountName)) {
        group.full_name = orderName || accountName;
      }
      if (!group.phone && (orderPhone || accountPhone)) {
        group.phone = orderPhone || accountPhone;
      }
      if (!group.email && order.email) {
        group.email = order.email;
      }
      if (!group.is_registered && order.user_id !== null && order.user_id !== undefined) {
        group.is_registered = true;
      }
      if (!group.latest_address && (orderAddress || accountAddress)) {
        group.latest_address = orderAddress || accountAddress;
      }
    }

    if (orderAddress) {
      const addressKey = normalizeSearchText(orderAddress);
      if (!group._addressSet.has(addressKey)) {
        group._addressSet.add(addressKey);
        group.addresses.push(orderAddress);
      }
    }

    group.order_count += 1;
    if (isValidOrder) {
      group.valid_order_count += 1;
      group.total_spent += orderTotalAmount;
    } else {
      group.cancelled_order_count += 1;
    }

    if (orderTs > 0 && (getTimestamp(group.first_order_at) === 0 || orderTs < getTimestamp(group.first_order_at))) {
      group.first_order_at = order.created_at;
    }
    if (orderTs > 0 && orderTs > getTimestamp(group.last_order_at)) {
      group.last_order_at = order.created_at;
    }

    if (isValidOrder) {
      for (const item of orderItems) {
        const qty = Number(item.quantity || 0);
        const subtotal = Number(
          item.subtotal !== undefined && item.subtotal !== null
            ? item.subtotal
            : Number(item.product_price || 0) * qty
        );
        group.total_items += qty;

        const productKey =
          item.product_id !== null && item.product_id !== undefined
            ? `id:${item.product_id}`
            : `name:${normalizeSearchText(item.product_name)}`;
        const existingProduct = group._productMap.get(productKey);
        if (!existingProduct) {
          group._productMap.set(productKey, {
            product_id: item.product_id,
            product_name: item.product_name,
            image_url: item.image_url || null,
            total_qty: qty,
            total_amount: subtotal,
            last_bought_at: order.created_at,
          });
        } else {
          existingProduct.total_qty += qty;
          existingProduct.total_amount += subtotal;
          if (!existingProduct.image_url && item.image_url) {
            existingProduct.image_url = item.image_url;
          }
          if (orderTs > getTimestamp(existingProduct.last_bought_at)) {
            existingProduct.last_bought_at = order.created_at;
          }
        }
      }
    }

    group.orders.push({
      id: order.id,
      order_code: order.order_code,
      status: order.status,
      payment_method: order.payment_method,
      voucher_code: order.voucher_code || null,
      discount_amount: orderDiscountAmount,
      total_amount: orderTotalAmount,
      shipping_address: order.shipping_address || '',
      note: order.note || '',
      created_at: order.created_at,
      items: orderItems,
    });
  }

  let customers = [...customerMap.values()].map((group) => {
    const purchasedProducts = [...group._productMap.values()].sort(
      (a, b) => b.total_qty - a.total_qty || b.total_amount - a.total_amount
    );

    return {
      customer_key: group.customer_key,
      full_name: group.full_name || 'Khách hàng',
      phone: group.phone,
      email: group.email,
      is_registered: group.is_registered,
      latest_address: group.latest_address,
      addresses: group.addresses,
      order_count: group.order_count,
      valid_order_count: group.valid_order_count,
      cancelled_order_count: group.cancelled_order_count,
      total_items: group.total_items,
      total_spent: group.total_spent,
      first_order_at: group.first_order_at,
      last_order_at: group.last_order_at,
      purchased_products: purchasedProducts,
      orders: group.orders,
    };
  });

  const normalizedSearch = normalizeSearchText(search);
  const normalizedSearchPhone = normalizePhone(search);
  if (normalizedSearch) {
    customers = customers.filter((c) => {
      if (normalizeSearchText(c.full_name).includes(normalizedSearch)) return true;
      if (normalizeSearchText(c.phone).includes(normalizedSearch)) return true;
      if (
        normalizedSearchPhone &&
        /\d/.test(normalizedSearchPhone) &&
        normalizePhone(c.phone).includes(normalizedSearchPhone)
      ) {
        return true;
      }
      if (c.email && normalizeSearchText(c.email).includes(normalizedSearch)) return true;
      if (normalizeSearchText(c.latest_address).includes(normalizedSearch)) return true;
      if (
        c.purchased_products.some((p) =>
          normalizeSearchText(p.product_name).includes(normalizedSearch)
        )
      ) {
        return true;
      }
      return false;
    });
  }

  const sortMode = ['spent_desc', 'orders_desc', 'recent_desc', 'name_asc'].includes(sort)
    ? sort
    : 'spent_desc';

  customers.sort((a, b) => {
    switch (sortMode) {
      case 'orders_desc':
        return (
          b.valid_order_count - a.valid_order_count ||
          b.total_spent - a.total_spent ||
          getTimestamp(b.last_order_at) - getTimestamp(a.last_order_at)
        );
      case 'recent_desc':
        return getTimestamp(b.last_order_at) - getTimestamp(a.last_order_at) || b.total_spent - a.total_spent;
      case 'name_asc':
        return a.full_name.localeCompare(b.full_name, 'vi', { sensitivity: 'base' });
      case 'spent_desc':
      default:
        return (
          b.total_spent - a.total_spent ||
          b.valid_order_count - a.valid_order_count ||
          getTimestamp(b.last_order_at) - getTimestamp(a.last_order_at)
        );
    }
  });

  const totalCustomers = customers.length;
  const registeredCustomers = customers.filter((c) => c.is_registered).length;
  const totalValidOrders = customers.reduce((sum, c) => sum + c.valid_order_count, 0);
  const totalRevenue = customers.reduce((sum, c) => sum + c.total_spent, 0);

  const summary = {
    total_customers: totalCustomers,
    registered_customers: registeredCustomers,
    total_valid_orders: totalValidOrders,
    total_revenue: totalRevenue,
    avg_spent_per_customer: totalCustomers > 0 ? Math.round(totalRevenue / totalCustomers) : 0,
  };

  return { summary, customers };
}

// GET /api/admin/customers
router.get('/customers', async (req, res, next) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search : '';
    const sort = typeof req.query.sort === 'string' ? req.query.sort : 'spent_desc';
    const dataset = await buildCustomersDataset({ search, sort });
    return res.json(dataset);
  } catch (err) {
    return next(err);
  }
});

// GET /api/admin/customers/export
router.get('/customers/export', async (req, res, next) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search : '';
    const sort = typeof req.query.sort === 'string' ? req.query.sort : 'spent_desc';
    const { customers } = await buildCustomersDataset({ search, sort });

    const headers = [
      'STT',
      'Họ và tên',
      'Số điện thoại',
      'Email',
      'Phân loại',
      'Địa chỉ giao hàng',
      'Số đơn hợp lệ',
      'Tổng sản phẩm',
      'Tổng chi tiêu (VNĐ)',
      'Sản phẩm đã mua',
      'Lần mua gần nhất',
    ];

    const lines = [headers.map(escapeCsvCell).join(',')];

    customers.forEach((c, idx) => {
      const productsSummary = c.purchased_products
        .map((p) => `${p.product_name} (x${p.total_qty})`)
        .join('; ');

      const row = [
        idx + 1,
        c.full_name,
        c.phone,
        c.email || '',
        c.is_registered ? 'Có tài khoản' : 'Khách vãng lai',
        c.latest_address,
        c.valid_order_count,
        c.total_items,
        c.total_spent,
        productsSummary,
        formatDateTimeVi(c.last_order_at),
      ];

      lines.push(row.map(escapeCsvCell).join(','));
    });

    const dateStamp = formatExportDateStamp();
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="ndtech-khach-hang-${dateStamp}.csv"`
    );
    return res.send(`\uFEFF${lines.join('\r\n')}`);
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
