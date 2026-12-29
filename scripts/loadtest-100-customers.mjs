import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const require = createRequire(import.meta.url);

// Nạp biến môi trường từ backend/.env trước khi require config/db.js
const dotenv = require(path.resolve(__dirname, '../backend/node_modules/dotenv'));
dotenv.config({ path: path.resolve(__dirname, '../backend/.env') });

const { pool, testConnection } = require(path.resolve(__dirname, '../backend/src/config/db'));

const BACKEND_URL = (process.env.BACKEND_URL || 'http://localhost:5000').replace(/\/+$/, '');
const KEEP_DATA = process.argv.includes('--keep-data');
const TOTAL_CUSTOMERS = 100;
const BURST_COUNT = 20;
const CONCURRENCY = 10;
const REQUEST_TIMEOUT_MS = 25000;
const REPORT_PATH = path.resolve(__dirname, 'loadtest-100-report.json');
const PUBLIC_VOUCHER_CODES = ['NDTET2027', 'LIXI500', 'XUAN5PT'];

const SURNAMES = [
  'Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Huỳnh', 'Phan', 'Vũ',
  'Võ', 'Đặng', 'Bùi', 'Đỗ', 'Hồ', 'Ngô', 'Dương', 'Lý',
];
const MIDDLE_NAMES = [
  'Văn', 'Thị', 'Minh', 'Quốc', 'Anh', 'Ngọc', 'Thanh', 'Hoàng',
  'Đức', 'Gia', 'Bảo', 'Hữu', 'Phương', 'Khánh',
];
const GIVEN_NAMES = [
  'An', 'Bình', 'Châu', 'Dũng', 'Dương', 'Giang', 'Hà', 'Hải', 'Hân', 'Hiếu',
  'Hòa', 'Hùng', 'Huy', 'Huyền', 'Khang', 'Khánh', 'Khoa', 'Lâm', 'Lan', 'Linh',
  'Long', 'Mai', 'Minh', 'Nam', 'Ngân', 'Ngọc', 'Nhi', 'Nhung', 'Phong', 'Phúc',
  'Quân', 'Quang', 'Sơn', 'Tâm', 'Tân', 'Thảo', 'Thắng', 'Thành', 'Thịnh', 'Thu',
  'Toàn', 'Trang', 'Trí', 'Trung', 'Tú', 'Tuấn', 'Tùng', 'Vân', 'Vinh', 'Yến',
];

const ADDRESS_TEMPLATES = [
  { city: 'TP.HCM', districts: ['Quận 1', 'Quận 3', 'Quận 7', 'Bình Thạnh', 'Tân Bình', 'TP. Thủ Đức'], streets: ['Nguyễn Huệ', 'Lê Lợi', 'Hai Bà Trưng', 'Nguyễn Thị Minh Khai', 'Cách Mạng Tháng 8', 'Phạm Văn Đồng'] },
  { city: 'Hà Nội', districts: ['Cầu Giấy', 'Đống Đa', 'Hoàn Kiếm', 'Hai Bà Trưng', 'Thanh Xuân', 'Tây Hồ'], streets: ['Trần Duy Hưng', 'Láng Hạ', 'Phố Huế', 'Nguyễn Trãi', 'Xuân Thủy', 'Kim Mã'] },
  { city: 'Đà Nẵng', districts: ['Hải Châu', 'Thanh Khê', 'Sơn Trà', 'Ngũ Hành Sơn'], streets: ['Nguyễn Văn Linh', 'Bạch Đằng', 'Lê Duẩn', 'Võ Nguyên Giáp', 'Điện Biên Phủ'] },
];

const CHAT_PURPOSES = ['office', 'gaming', 'photo', 'audio', 'fitness', 'workspace', 'gift'];
const CHAT_BUDGETS = ['under_5', '5_15', '15_25', 'over_25'];
const CHAT_CATEGORIES = ['all', '1', '2', '3', '4', '5', '6'];
const CHAT_QUESTIONS = [
  'tìm tai nghe chống ồn dưới 7 triệu',
  'laptop học tập 20 triệu',
  'điện thoại chụp ảnh đẹp',
  'chính sách bảo hành',
  'đồng hồ chạy bộ pin trâu đo nhịp tim',
  'màn hình 4k làm đồ họa dưới 15 triệu',
  'chương trình lì xì tết 2027 có mã gì',
  'chuột không dây văn phòng êm ái',
];

const PAYMENT_METHODS = ['cod', 'bank_transfer', 'ewallet'];

const metrics = [];
const unexpectedErrors = [];
const outOfStockEvents = [];

function buildCustomerProfile(index) {
  const pad3 = String(index).padStart(3, '0');
  const surname = SURNAMES[(index * 3) % SURNAMES.length];
  const middle = MIDDLE_NAMES[(index * 5 + 1) % MIDDLE_NAMES.length];
  const given = GIVEN_NAMES[(index * 7 + 2) % GIVEN_NAMES.length];
  const cityBlock = ADDRESS_TEMPLATES[index % ADDRESS_TEMPLATES.length];
  const district = cityBlock.districts[index % cityBlock.districts.length];
  const street = cityBlock.streets[(index * 3) % cityBlock.streets.length];
  const houseNo = 10 + ((index * 17) % 280);

  return {
    index,
    pad3,
    full_name: `${surname} ${middle} ${given}`,
    email: `loadtest_${pad3}@ndtech.test`,
    password: 'TestPass@123',
    phone: `0988000${pad3}`,
    address: `Số ${houseNo} ${street}, ${district}, ${cityBlock.city}`,
    client_id: `loadtest_client_${pad3}`,
  };
}

function isOutOfStockMessage(msg = '') {
  const text = String(msg).toLowerCase();
  return text.includes('hết hàng') || text.includes('chỉ còn');
}

function isPromoIneligibleMessage(msg = '') {
  const text = String(msg).toLowerCase();
  return (
    text.includes('tối thiểu') ||
    text.includes('hết hạn') ||
    text.includes('hết lượt')
  );
}

async function timedFetch(endpointLabel, pathOrUrl, options = {}) {
  const url = pathOrUrl.startsWith('http') ? pathOrUrl : `${BACKEND_URL}${pathOrUrl}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const start = performance.now();

  let status = 0;
  let data = null;
  let rawBuffer = null;
  let fetchError = null;

  try {
    const res = await fetch(url, {
      ...options,
      signal: controller.signal,
    });
    status = res.status;

    const contentType = res.headers.get('content-type') || '';
    if (options.rawBytes) {
      rawBuffer = Buffer.from(await res.arrayBuffer());
    } else if (contentType.includes('application/json')) {
      data = await res.json().catch(() => null);
    } else {
      const text = await res.text().catch(() => '');
      try {
        data = JSON.parse(text);
      } catch {
        data = { raw: text };
      }
    }
  } catch (err) {
    fetchError = err?.name === 'AbortError' ? `TIMEOUT_${REQUEST_TIMEOUT_MS}ms` : err.message;
  } finally {
    clearTimeout(timer);
  }

  const durationMs = Number((performance.now() - start).toFixed(2));
  metrics.push({
    endpoint: endpointLabel,
    status,
    durationMs,
    error: fetchError,
  });

  return { status, data, rawBuffer, durationMs, error: fetchError };
}

function recordError(customerLabel, step, res, detail = '') {
  unexpectedErrors.push({
    customer: customerLabel,
    step,
    status: res?.status ?? 0,
    error: res?.error || res?.data?.message || detail || 'Unknown error',
  });
}

async function runSecurityChecks(customer, token) {
  const results = [];

  // 1. Token khách gọi GET /api/admin/customers -> 403
  const r1 = await timedFetch('RBAC GET /api/admin/customers', '/api/admin/customers', {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });
  results.push({
    check: 'customer_token_admin_customers',
    expected: 403,
    actual: r1.status,
    passed: r1.status === 403,
  });

  // 2. Token khách gọi GET /api/admin/customers/export -> 403
  const r2 = await timedFetch('RBAC GET /api/admin/customers/export', '/api/admin/customers/export', {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });
  results.push({
    check: 'customer_token_admin_export',
    expected: 403,
    actual: r2.status,
    passed: r2.status === 403,
  });

  // 3. Email/pass khách gọi POST /api/auth/admin/login -> 401
  const r3 = await timedFetch('RBAC POST /api/auth/admin/login', '/api/auth/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: customer.email, password: customer.password }),
  });
  results.push({
    check: 'customer_creds_admin_login',
    expected: 401,
    actual: r3.status,
    passed: r3.status === 401,
  });

  // 4. Gọi POST /api/orders không có token -> 401
  const r4 = await timedFetch('RBAC POST /api/orders (no token)', '/api/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({}),
  });
  results.push({
    check: 'unauthenticated_create_order',
    expected: 401,
    actual: r4.status,
    passed: r4.status === 401,
  });

  for (const item of results) {
    if (!item.passed) {
      unexpectedErrors.push({
        customer: customer.email,
        step: `RBAC:${item.check}`,
        status: item.actual,
        error: `Expected HTTP ${item.expected}, got ${item.actual}`,
      });
    }
  }

  return results;
}

async function runSingleCustomer(profile) {
  const outcome = {
    index: profile.index,
    email: profile.email,
    registered: false,
    ordered: false,
    outOfStock: false,
    orderCode: null,
    orderedProductId: null,
    orderedQty: 0,
    voucherUsed: null,
    verifiedInMyOrders: false,
    rbacChecks: [],
  };

  // 1. POST /api/auth/register
  const regRes = await timedFetch('POST /api/auth/register', '/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      full_name: profile.full_name,
      email: profile.email,
      password: profile.password,
      phone: profile.phone,
      address: profile.address,
    }),
  });

  if (regRes.status !== 201 || !regRes.data?.token) {
    recordError(profile.email, 'POST /api/auth/register', regRes);
    return outcome;
  }

  outcome.registered = true;
  const token = regRes.data.token;
  const authHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };

  // Kiểm tra bảo mật phân quyền trên 10 khách đầu tiên
  if (profile.index <= 10) {
    outcome.rbacChecks = await runSecurityChecks(profile, token);
  }

  // 2. GET /api/products?category=all&sort=newest
  const prodRes = await timedFetch(
    'GET /api/products',
    '/api/products?category=all&sort=newest',
    { method: 'GET' }
  );

  if (prodRes.status !== 200 || !Array.isArray(prodRes.data?.products)) {
    recordError(profile.email, 'GET /api/products', prodRes);
    return outcome;
  }

  const inStockProducts = prodRes.data.products.filter((p) => p.in_stock);
  if (inStockProducts.length === 0) {
    outcome.outOfStock = true;
    outOfStockEvents.push({ customer: profile.email, step: 'GET /api/products', message: 'Không còn sản phẩm nào còn hàng.' });
    return outcome;
  }

  // 3. POST /api/chat (50% Phần 1 chọn nhu cầu nhanh, 50% Phần 2 câu hỏi tiếng Việt)
  const useQuickNeeds = profile.index % 2 === 1;
  const chatPayload = useQuickNeeds
    ? {
        message: '',
        needs: {
          purpose: CHAT_PURPOSES[profile.index % CHAT_PURPOSES.length],
          category_id: CHAT_CATEGORIES[profile.index % CHAT_CATEGORIES.length],
          budget: CHAT_BUDGETS[profile.index % CHAT_BUDGETS.length],
        },
      }
    : {
        message: CHAT_QUESTIONS[Math.floor(profile.index / 2) % CHAT_QUESTIONS.length],
        needs: {},
      };

  const chatRes = await timedFetch('POST /api/chat', '/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(chatPayload),
  });

  if (chatRes.status !== 200 || !chatRes.data?.reply) {
    recordError(profile.email, 'POST /api/chat', chatRes);
  }

  // 4. POST /api/promo/spin
  const spinRes = await timedFetch('POST /api/promo/spin', '/api/promo/spin', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({ client_id: profile.client_id }),
  });

  let candidateVoucherCode = null;
  if (spinRes.status !== 200) {
    recordError(profile.email, 'POST /api/promo/spin', spinRes);
  } else if (spinRes.data?.voucher?.code) {
    candidateVoucherCode = spinRes.data.voucher.code;
  } else if (spinRes.data?.segment?.type === 'extra_spin') {
    candidateVoucherCode = profile.index % 2 === 0 ? 'NDTET2027' : 'XUAN5PT';
  }

  // 5. POST /api/cart (20 khách đầu tập trung top 3 sản phẩm để tạo tranh chấp khóa thật; 80 khách sau xoay vòng đều)
  let selectedProduct;
  if (profile.index <= BURST_COUNT) {
    const top3 = inStockProducts.slice(0, Math.min(3, inStockProducts.length));
    selectedProduct = top3[(profile.index - 1) % top3.length];
  } else {
    selectedProduct = inStockProducts[(profile.index - 1) % inStockProducts.length];
  }

  const cartRes = await timedFetch('POST /api/cart', '/api/cart', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({ product_id: selectedProduct.id, quantity: 1 }),
  });

  if (cartRes.status === 400 && isOutOfStockMessage(cartRes.data?.message)) {
    outcome.outOfStock = true;
    outOfStockEvents.push({
      customer: profile.email,
      step: 'POST /api/cart',
      product_id: selectedProduct.id,
      message: cartRes.data?.message,
    });
    return outcome;
  }
  if (cartRes.status !== 200) {
    recordError(profile.email, 'POST /api/cart', cartRes);
    return outcome;
  }

  // 6. POST /api/promo/validate
  let validVoucherCode = null;
  if (candidateVoucherCode) {
    const validateRes = await timedFetch('POST /api/promo/validate', '/api/promo/validate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: candidateVoucherCode,
        subtotal: Number(selectedProduct.price),
      }),
    });

    if (validateRes.status === 200 && validateRes.data?.valid) {
      validVoucherCode = validateRes.data.voucher?.code || candidateVoucherCode;
    } else if (
      validateRes.status === 400 &&
      isPromoIneligibleMessage(validateRes.data?.message)
    ) {
      // Kỳ vọng hợp lệ khi đơn hàng chưa đạt ngưỡng tối thiểu của voucher
      validVoucherCode = null;
    } else {
      recordError(profile.email, 'POST /api/promo/validate', validateRes);
    }
  }

  // 7. POST /api/orders
  const orderBody = {
    customer_name: profile.full_name,
    customer_phone: profile.phone,
    shipping_address: profile.address,
    note: `Loadtest khách #${profile.pad3}`,
    payment_method: PAYMENT_METHODS[profile.index % PAYMENT_METHODS.length],
    items: [{ product_id: selectedProduct.id, quantity: 1 }],
  };
  if (validVoucherCode) {
    orderBody.voucher_code = validVoucherCode;
  }

  const orderRes = await timedFetch('POST /api/orders', '/api/orders', {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify(orderBody),
  });

  if (orderRes.status === 400 && isOutOfStockMessage(orderRes.data?.message)) {
    outcome.outOfStock = true;
    outOfStockEvents.push({
      customer: profile.email,
      step: 'POST /api/orders',
      product_id: selectedProduct.id,
      message: orderRes.data?.message,
    });
    return outcome;
  }

  if (orderRes.status !== 201 || !orderRes.data?.order?.order_code) {
    recordError(profile.email, 'POST /api/orders', orderRes);
    return outcome;
  }

  outcome.ordered = true;
  outcome.orderCode = orderRes.data.order.order_code;
  outcome.orderedProductId = selectedProduct.id;
  outcome.orderedQty = 1;
  outcome.voucherUsed = orderRes.data.order.voucher_code || null;

  // 8. GET /api/orders/my
  const myOrdersRes = await timedFetch('GET /api/orders/my', '/api/orders/my', {
    method: 'GET',
    headers: { Authorization: `Bearer ${token}` },
  });

  if (myOrdersRes.status !== 200 || !Array.isArray(myOrdersRes.data?.orders)) {
    recordError(profile.email, 'GET /api/orders/my', myOrdersRes);
    return outcome;
  }

  const found = myOrdersRes.data.orders.some((o) => o.order_code === outcome.orderCode);
  outcome.verifiedInMyOrders = found;
  if (!found) {
    recordError(
      profile.email,
      'GET /api/orders/my',
      myOrdersRes,
      `Không tìm thấy đơn ${outcome.orderCode} trong lịch sử khách hàng`
    );
  }

  return outcome;
}

async function runWithConcurrency(items, concurrency, workerFn) {
  const results = new Array(items.length);
  let cursor = 0;

  async function worker() {
    while (true) {
      const idx = cursor;
      cursor += 1;
      if (idx >= items.length) return;
      results[idx] = await workerFn(items[idx]);
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, items.length) }, () => worker());
  await Promise.all(workers);
  return results;
}

async function loginAdmin() {
  const candidates = [];
  if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
    candidates.push({
      email: process.env.ADMIN_EMAIL.trim(),
      password: process.env.ADMIN_PASSWORD.trim(),
    });
  }
  candidates.push({ email: 'admin@auratech.vn', password: 'Admin@123' });

  let lastRes = null;
  for (const creds of candidates) {
    const res = await timedFetch('POST /api/auth/admin/login', '/api/auth/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(creds),
    });
    lastRes = res;
    if (res.status === 200 && res.data?.token) {
      return { token: res.data.token, email: creds.email, loginMs: res.durationMs };
    }
  }

  throw new Error(
    `Đăng nhập Admin thất bại (HTTP ${lastRes?.status || 0}: ${lastRes?.data?.message || lastRes?.error || 'unknown'}).`
  );
}

async function cleanupLoadtestData({
  restoreStocks = false,
  initialStocks = new Map(),
  initialPublicVoucherUses = new Map(),
} = {}) {
  const conn = await pool.getConnection();
  let inTx = false;

  try {
    await conn.beginTransaction();
    inTx = true;

    const [userRows] = await conn.query(
      "SELECT id FROM users WHERE email LIKE 'loadtest_%@ndtech.test'"
    );
    const userIds = userRows.map((u) => u.id);

    let orderRows = [];
    if (userIds.length > 0) {
      const [rows] = await conn.query(
        `SELECT id, status, voucher_code
         FROM orders
         WHERE user_id IN (?)
            OR (user_id IS NULL AND customer_phone REGEXP '^0988000(0[0-9]{2}|100)$')`,
        [userIds]
      );
      orderRows = rows;
    } else {
      const [rows] = await conn.query(
        `SELECT id, status, voucher_code
         FROM orders
         WHERE user_id IS NULL AND customer_phone REGEXP '^0988000(0[0-9]{2}|100)$'`
      );
      orderRows = rows;
    }

    const orderIds = orderRows.map((o) => o.id);

    // Nếu là dọn dữ liệu sót trước test, hoàn trả stock & public voucher của các đơn sót chưa hủy
    if (!restoreStocks && orderIds.length > 0) {
      const nonCancelledIds = orderRows
        .filter((o) => o.status !== 'cancelled')
        .map((o) => o.id);

      if (nonCancelledIds.length > 0) {
        const [itemRows] = await conn.query(
          `SELECT product_id, SUM(quantity) AS qty
           FROM order_items
           WHERE order_id IN (?) AND product_id IS NOT NULL
           GROUP BY product_id`,
          [nonCancelledIds]
        );
        for (const item of itemRows) {
          await conn.query('UPDATE products SET stock = stock + ? WHERE id = ?', [
            Number(item.qty),
            Number(item.product_id),
          ]);
        }

        for (const code of PUBLIC_VOUCHER_CODES) {
          const usedCount = orderRows.filter(
            (o) => o.status !== 'cancelled' && o.voucher_code === code
          ).length;
          if (usedCount > 0) {
            await conn.query(
              'UPDATE vouchers SET used_count = GREATEST(0, used_count - ?) WHERE code = ?',
              [usedCount, code]
            );
          }
        }
      }
    }

    if (orderIds.length > 0) {
      await conn.query('DELETE FROM orders WHERE id IN (?)', [orderIds]);
    }

    if (userIds.length > 0) {
      await conn.query('DELETE FROM cart_items WHERE user_id IN (?)', [userIds]);
    }

    await conn.query("DELETE FROM lucky_spins WHERE client_id LIKE 'loadtest_%'");
    await conn.query("DELETE FROM vouchers WHERE owner_client_id LIKE 'loadtest_%'");

    if (userIds.length > 0) {
      await conn.query('DELETE FROM users WHERE id IN (?)', [userIds]);
    }

    if (restoreStocks) {
      for (const [productId, snap] of initialStocks.entries()) {
        await conn.query('UPDATE products SET stock = ? WHERE id = ?', [snap.stock, productId]);
      }
      for (const [code, usedCount] of initialPublicVoucherUses.entries()) {
        await conn.query('UPDATE vouchers SET used_count = ? WHERE code = ?', [usedCount, code]);
      }
    }

    await conn.commit();
    inTx = false;

    return {
      deletedUsers: userIds.length,
      deletedOrders: orderIds.length,
    };
  } catch (err) {
    if (inTx) {
      await conn.rollback().catch(() => {});
    }
    throw err;
  } finally {
    conn.release();
  }
}

async function runIntegrityAudit(initialStocks, expectedOrderedByProduct) {
  const [negativeRows] = await pool.query(
    'SELECT id, name, stock FROM products WHERE stock < 0'
  );

  const [currentProductRows] = await pool.query(
    'SELECT id, name, stock FROM products ORDER BY id ASC'
  );

  const [dbOrderItems] = await pool.query(
    `SELECT oi.product_id, COALESCE(SUM(oi.quantity), 0) AS qty
     FROM order_items oi
     JOIN orders o ON o.id = oi.order_id
     JOIN users u ON u.id = o.user_id
     WHERE u.email LIKE 'loadtest_%@ndtech.test'
       AND o.status != 'cancelled'
     GROUP BY oi.product_id`
  );

  const dbOrderedMap = new Map(
    dbOrderItems.map((r) => [Number(r.product_id), Number(r.qty)])
  );

  const stockMismatches = [];
  for (const row of currentProductRows) {
    const pid = Number(row.id);
    const snap = initialStocks.get(pid);
    if (!snap) continue;
    const dbQty = dbOrderedMap.get(pid) || 0;
    const scriptQty = expectedOrderedByProduct.get(pid) || 0;
    const expectedFinal = snap.stock - dbQty;

    if (Number(row.stock) !== expectedFinal || dbQty !== scriptQty) {
      stockMismatches.push({
        product_id: pid,
        name: row.name,
        initial_stock: snap.stock,
        db_ordered_qty: dbQty,
        script_ordered_qty: scriptQty,
        expected_final_stock: expectedFinal,
        actual_final_stock: Number(row.stock),
      });
    }
  }

  const [overusedVouchers] = await pool.query(
    `SELECT code, used_count, max_uses
     FROM vouchers
     WHERE owner_client_id LIKE 'loadtest_%'
       AND used_count > max_uses`
  );

  const [duplicateOrderCodes] = await pool.query(
    `SELECT order_code, COUNT(*) AS cnt
     FROM orders
     GROUP BY order_code
     HAVING cnt > 1`
  );

  return {
    negative_stock_count: negativeRows.length,
    negative_stock_rows: negativeRows,
    stock_conservation_passed: stockMismatches.length === 0,
    checked_products: currentProductRows.length,
    stock_mismatches: stockMismatches,
    overused_voucher_count: overusedVouchers.length,
    overused_vouchers: overusedVouchers,
    duplicate_order_code_count: duplicateOrderCodes.length,
    duplicate_order_codes: duplicateOrderCodes,
  };
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Number(sorted[idx].toFixed(2));
}

function summarizeMetrics() {
  const byEndpoint = new Map();
  for (const m of metrics) {
    if (!byEndpoint.has(m.endpoint)) byEndpoint.set(m.endpoint, []);
    byEndpoint.get(m.endpoint).push(m);
  }

  const summary = {};
  for (const [endpoint, list] of byEndpoint.entries()) {
    const durations = list.map((x) => x.durationMs).sort((a, b) => a - b);
    const sum = durations.reduce((acc, v) => acc + v, 0);
    const statuses = {};
    let serverErrors = 0;

    for (const item of list) {
      const key = String(item.status);
      statuses[key] = (statuses[key] || 0) + 1;
      if (item.status === 0 || item.status >= 500) {
        serverErrors += 1;
      }
    }

    summary[endpoint] = {
      count: list.length,
      statuses,
      server_errors: serverErrors,
      min_ms: Number(durations[0].toFixed(2)),
      avg_ms: Number((sum / durations.length).toFixed(2)),
      p50_ms: percentile(durations, 50),
      p95_ms: percentile(durations, 95),
      p99_ms: percentile(durations, 99),
      max_ms: Number(durations[durations.length - 1].toFixed(2)),
    };
  }
  return summary;
}

function printSummaryTable(report) {
  console.log('\n================================================================================');
  console.log('NDTech — BÁO CÁO LOAD TEST & E2E (100 KHÁCH HÀNG ĐỒNG THỜI)');
  console.log('================================================================================');
  console.log(`Backend URL        : ${report.config.backend_url}`);
  console.log(`Chế độ dữ liệu     : ${report.config.keep_data ? 'GIỮ LẠI (--keep-data)' : 'TỰ ĐỘNG DỌN SẠCH'}`);
  console.log(`Thời gian tổng     : ${report.overview.total_duration_ms} ms (${(report.overview.total_duration_ms / 1000).toFixed(2)}s)`);
  console.log(`Tổng HTTP request  : ${report.overview.total_requests} | RPS: ${report.overview.rps}`);
  console.log(`Khách đăng ký OK   : ${report.customers.registered_ok}/${TOTAL_CUSTOMERS}`);
  console.log(`Đơn đặt thành công : ${report.customers.orders_created} | Hết hàng kỳ vọng (400): ${report.customers.expected_out_of_stock}`);
  console.log(`Khớp GET /orders/my: ${report.customers.verified_in_my_orders}/${report.customers.orders_created}`);
  console.log(`Lỗi 5xx / Timeout  : ${report.errors.unexpected_count}`);

  console.log('\n--- Độ trễ theo từng Endpoint (ms) ---');
  console.table(
    Object.entries(report.endpoints).map(([endpoint, s]) => ({
      Endpoint: endpoint,
      Count: s.count,
      p50: s.p50_ms,
      p95: s.p95_ms,
      p99: s.p99_ms,
      Avg: s.avg_ms,
      Max: s.max_ms,
      Statuses: JSON.stringify(s.statuses),
    }))
  );

  console.log('--- Kiểm tra Bảo mật RBAC (10 khách đầu) ---');
  console.log(`Passed: ${report.security.passed}/${report.security.total}`);

  console.log('\n--- Hiệu năng Cổng Admin ---');
  console.log(
    `GET /api/admin/customers        : ${report.admin.customers.duration_ms} ms | HTTP ${report.admin.customers.status} | Loadtest customers: ${report.admin.customers.loadtest_customer_count}/${report.customers.orders_created} (Total in DB: ${report.admin.customers.total_customers})`
  );
  console.log(
    `GET /api/admin/customers/export : ${report.admin.export.duration_ms} ms | HTTP ${report.admin.export.status} | ${report.admin.export.bytes} bytes | BOM: ${report.admin.export.has_utf8_bom} | Rows: ${report.admin.export.csv_rows}`
  );
  console.log(
    `GET /api/orders/stats/summary   : ${report.admin.stats.duration_ms} ms | HTTP ${report.admin.stats.status}`
  );

  console.log('\n--- Kiểm toán Toàn vẹn MySQL ---');
  console.log(`Sản phẩm âm kho (stock < 0)     : ${report.audit.negative_stock_count}`);
  console.log(`Bảo toàn kho (initial - qty = cur): ${report.audit.stock_conservation_passed ? 'PASS (100%)' : 'FAIL'} (${report.audit.checked_products} sản phẩm)`);
  console.log(`Voucher cá nhân vượt max_uses   : ${report.audit.overused_voucher_count}`);
  console.log(`Trùng mã order_code             : ${report.audit.duplicate_order_code_count}`);
  console.log('================================================================================\n');
}

async function main() {
  const globalStart = performance.now();
  let initialStocks = new Map();
  let initialPublicVoucherUses = new Map();
  let cleanupResult = null;

  try {
    await testConnection();

    // Kiểm tra Backend HTTP sẵn sàng
    const healthRes = await timedFetch('GET /api/health', '/api/health', { method: 'GET' });
    if (healthRes.status !== 200) {
      throw new Error(`Backend chưa sẵn sàng tại ${BACKEND_URL} (status=${healthRes.status}, err=${healthRes.error || ''})`);
    }

    // Dọn sạch dữ liệu sót của prefix loadtest_ nếu có từ lần chạy trước
    const preCleanup = await cleanupLoadtestData({ restoreStocks: false });
    if (preCleanup.deletedOrders > 0 || preCleanup.deletedUsers > 0) {
      console.log(`[Pre-cleanup] Đã dọn dữ liệu sót: ${preCleanup.deletedUsers} users, ${preCleanup.deletedOrders} orders.`);
    }

    // Snapshot tồn kho ban đầu & lượt dùng voucher công khai ban đầu
    const [prodRows] = await pool.query('SELECT id, name, stock, price FROM products ORDER BY id ASC');
    initialStocks = new Map(
      prodRows.map((p) => [
        Number(p.id),
        { id: Number(p.id), name: p.name, stock: Number(p.stock), price: Number(p.price) },
      ])
    );

    const [pubVoucherRows] = await pool.query(
      'SELECT code, used_count FROM vouchers WHERE code IN (?)',
      [PUBLIC_VOUCHER_CODES]
    );
    initialPublicVoucherUses = new Map(
      pubVoucherRows.map((v) => [v.code, Number(v.used_count)])
    );

    const profiles = Array.from({ length: TOTAL_CUSTOMERS }, (_, i) => buildCustomerProfile(i + 1));

    // Giai đoạn 1: Burst 20 khách đầu tiên đồng thời tranh mua
    const burstProfiles = profiles.slice(0, BURST_COUNT);
    const burstResults = await Promise.all(burstProfiles.map((p) => runSingleCustomer(p)));

    // Giai đoạn 2: 80 khách còn lại chạy theo worker pool CONCURRENCY = 10
    const remainingProfiles = profiles.slice(BURST_COUNT);
    const remainingResults = await runWithConcurrency(remainingProfiles, CONCURRENCY, runSingleCustomer);

    const customerOutcomes = [...burstResults, ...remainingResults];

    const registeredOk = customerOutcomes.filter((c) => c.registered).length;
    const ordersCreated = customerOutcomes.filter((c) => c.ordered).length;
    const expectedOutOfStock = customerOutcomes.filter((c) => c.outOfStock).length;
    const verifiedInMyOrders = customerOutcomes.filter((c) => c.verifiedInMyOrders).length;

    const expectedOrderedByProduct = new Map();
    for (const c of customerOutcomes) {
      if (c.ordered && c.orderedProductId) {
        const pid = Number(c.orderedProductId);
        expectedOrderedByProduct.set(pid, (expectedOrderedByProduct.get(pid) || 0) + c.orderedQty);
      }
    }

    const rbacAll = customerOutcomes.flatMap((c) => c.rbacChecks);
    const rbacPassed = rbacAll.filter((r) => r.passed).length;

    // Kiểm tra hiệu năng Cổng Admin khi 100 khách đang nằm sống trong MySQL
    const adminSession = await loginAdmin();
    const adminHeaders = { Authorization: `Bearer ${adminSession.token}` };

    const adminCustomersRes = await timedFetch(
      'GET /api/admin/customers',
      '/api/admin/customers',
      { method: 'GET', headers: adminHeaders }
    );
    const adminCustomersList = Array.isArray(adminCustomersRes.data?.customers)
      ? adminCustomersRes.data.customers
      : [];
    const loadtestCustomersInAdmin = adminCustomersList.filter(
      (c) => typeof c.email === 'string' && /^loadtest_\d+@ndtech\.test$/i.test(c.email)
    ).length;
    const adminCustomersMatches =
      adminCustomersRes.status === 200 && loadtestCustomersInAdmin === ordersCreated;

    if (!adminCustomersMatches) {
      recordError(
        adminSession.email,
        'GET /api/admin/customers',
        adminCustomersRes,
        `Số khách loadtest (${loadtestCustomersInAdmin}) không khớp số đơn thành công (${ordersCreated})`
      );
    }

    const adminExportRes = await timedFetch(
      'GET /api/admin/customers/export',
      '/api/admin/customers/export',
      { method: 'GET', headers: adminHeaders, rawBytes: true }
    );
    const exportBuf = adminExportRes.rawBuffer || Buffer.alloc(0);
    const hasUtf8Bom =
      exportBuf.length >= 3 &&
      exportBuf[0] === 0xef &&
      exportBuf[1] === 0xbb &&
      exportBuf[2] === 0xbf;
    const csvText = (hasUtf8Bom ? exportBuf.subarray(3) : exportBuf).toString('utf8');
    const csvLines = csvText.split(/\r?\n/).filter((line) => line.length > 0);
    const expectedCsvRows = 1 + adminCustomersList.length;

    if (adminExportRes.status !== 200 || !hasUtf8Bom || csvLines.length !== expectedCsvRows) {
      recordError(
        adminSession.email,
        'GET /api/admin/customers/export',
        adminExportRes,
        `Export check failed: status=${adminExportRes.status}, BOM=${hasUtf8Bom}, rows=${csvLines.length}/${expectedCsvRows}`
      );
    }

    const adminStatsRes = await timedFetch(
      'GET /api/orders/stats/summary',
      '/api/orders/stats/summary',
      { method: 'GET', headers: adminHeaders }
    );
    if (adminStatsRes.status !== 200 || !adminStatsRes.data?.stats) {
      recordError(adminSession.email, 'GET /api/orders/stats/summary', adminStatsRes);
    }

    // Kiểm toán toàn vẹn MySQL trước khi dọn dẹp
    const audit = await runIntegrityAudit(initialStocks, expectedOrderedByProduct);

    // Dọn dẹp (trừ khi truyền --keep-data)
    if (!KEEP_DATA) {
      cleanupResult = await cleanupLoadtestData({
        restoreStocks: true,
        initialStocks,
        initialPublicVoucherUses,
      });
    }

    const totalDurationMs = Number((performance.now() - globalStart).toFixed(2));
    const totalRequests = metrics.length;
    const rps = totalDurationMs > 0 ? Number((totalRequests / (totalDurationMs / 1000)).toFixed(2)) : 0;

    const report = {
      timestamp: new Date().toISOString(),
      config: {
        backend_url: BACKEND_URL,
        total_customers: TOTAL_CUSTOMERS,
        burst_count: BURST_COUNT,
        concurrency: CONCURRENCY,
        keep_data: KEEP_DATA,
      },
      overview: {
        total_duration_ms: totalDurationMs,
        total_requests: totalRequests,
        rps,
      },
      customers: {
        registered_ok: registeredOk,
        orders_created: ordersCreated,
        expected_out_of_stock: expectedOutOfStock,
        verified_in_my_orders: verifiedInMyOrders,
      },
      security: {
        total: rbacAll.length,
        passed: rbacPassed,
        failed: rbacAll.length - rbacPassed,
      },
      admin: {
        admin_email: adminSession.email,
        login_ms: adminSession.loginMs,
        customers: {
          status: adminCustomersRes.status,
          duration_ms: adminCustomersRes.durationMs,
          total_customers: adminCustomersList.length,
          loadtest_customer_count: loadtestCustomersInAdmin,
          matches_successful_orders: adminCustomersMatches,
        },
        export: {
          status: adminExportRes.status,
          duration_ms: adminExportRes.durationMs,
          bytes: exportBuf.length,
          has_utf8_bom: hasUtf8Bom,
          csv_rows: csvLines.length,
          expected_csv_rows: expectedCsvRows,
        },
        stats: {
          status: adminStatsRes.status,
          duration_ms: adminStatsRes.durationMs,
        },
      },
      audit,
      cleanup: KEEP_DATA ? { skipped: true } : { skipped: false, ...cleanupResult },
      endpoints: summarizeMetrics(),
      out_of_stock_events: outOfStockEvents,
      errors: {
        unexpected_count: unexpectedErrors.length,
        items: unexpectedErrors,
      },
    };

    fs.writeFileSync(REPORT_PATH, JSON.stringify(report, null, 2), 'utf8');
    printSummaryTable(report);
    console.log('--- JSON REPORT ---');
    console.log(JSON.stringify(report, null, 2));
    console.log(`\nĐã lưu báo cáo JSON tại: ${REPORT_PATH}`);

    const hasAuditFail =
      audit.negative_stock_count > 0 ||
      !audit.stock_conservation_passed ||
      audit.overused_voucher_count > 0 ||
      audit.duplicate_order_code_count > 0;

    if (unexpectedErrors.length > 0 || hasAuditFail || rbacPassed !== rbacAll.length) {
      process.exitCode = 1;
    }
  } finally {
    await pool.end().catch(() => {});
  }
}

main().catch((err) => {
  console.error('[Loadtest Fatal Error]', err);
  process.exit(1);
});
