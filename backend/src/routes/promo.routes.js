const crypto = require('crypto');
const express = require('express');
const { pool } = require('../config/db');
const { optionalAuth } = require('../middleware/auth');
const { ensurePromoSchema } = require('../config/initPromoTables');

const router = express.Router();

const MAX_DAILY_SPINS = 3;
const VOUCHER_CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

const WHEEL_SEGMENTS = [
  { id: 1, label: 'Lì xì 100K', short_label: '100K', type: 'fixed', value: 100000, min_order: 1000000, max_discount: 100000, color: '#b91c1c', weight: 22 },
  { id: 2, label: 'Giảm 5%', short_label: '-5%', type: 'percent', value: 5, min_order: 2000000, max_discount: 500000, color: '#18181b', weight: 18 },
  { id: 3, label: 'Lì xì 200K', short_label: '200K', type: 'fixed', value: 200000, min_order: 3000000, max_discount: 200000, color: '#991b1b', weight: 16 },
  { id: 4, label: 'Thêm 1 lượt', short_label: '+1 Lượt', type: 'extra_spin', value: 1, min_order: 0, max_discount: 0, color: '#b4832c', weight: 14 },
  { id: 5, label: 'Giảm 8%', short_label: '-8%', type: 'percent', value: 8, min_order: 5000000, max_discount: 1000000, color: '#18181b', weight: 6 },
  { id: 6, label: 'Lì xì 500K', short_label: '500K', type: 'fixed', value: 500000, min_order: 15000000, max_discount: 500000, color: '#b91c1c', weight: 4 },
  { id: 7, label: 'Giảm 3%', short_label: '-3%', type: 'percent', value: 3, min_order: 0, max_discount: 300000, color: '#27272a', weight: 12 },
  { id: 8, label: 'Lì xì 150K', short_label: '150K', type: 'fixed', value: 150000, min_order: 2000000, max_discount: 150000, color: '#991b1b', weight: 8 },
];

const CAMPAIGN_INFO = {
  name: 'Khai Xuân Đinh Mùi 2027',
  subtitle: 'Vòng Quay May Mắn · Lì Xì Công Nghệ đến 500.000₫',
  year: 2027,
  end_date: '2027-03-31 23:59:59',
  rules: [
    'Mỗi khách hàng có tối đa 3 lượt quay miễn phí mỗi ngày.',
    'Trúng ô +1 Lượt sẽ được cộng thêm 1 lượt quay ngay trong ngày.',
    'Mã lì xì quay trúng có hiệu lực 30 ngày, sử dụng 1 lần khi đặt hàng.',
    'Có thể áp dụng trực tiếp các mã công khai NDTET2027, LIXI500, XUAN5PT.',
  ],
};

function formatVND(amount) {
  return new Intl.NumberFormat('vi-VN').format(Number(amount || 0)) + '₫';
}

function normalizeClientId(raw) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || !/^[a-zA-Z0-9_.:-]{1,80}$/.test(trimmed)) return '';
  return trimmed;
}

function generateVoucherCode() {
  let suffix = '';
  for (let i = 0; i < 6; i += 1) {
    suffix += VOUCHER_CODE_ALPHABET[crypto.randomInt(0, VOUCHER_CODE_ALPHABET.length)];
  }
  return `TET27-${suffix}`;
}

function pickWeightedSegmentIndex() {
  const totalWeight = WHEEL_SEGMENTS.reduce((sum, seg) => sum + seg.weight, 0);
  let target = crypto.randomInt(0, totalWeight);
  for (let i = 0; i < WHEEL_SEGMENTS.length; i += 1) {
    target -= WHEEL_SEGMENTS[i].weight;
    if (target < 0) return i;
  }
  return 0;
}

function formatVoucher(row) {
  const maxUses = Number(row.max_uses || 0);
  const usedCount = Number(row.used_count || 0);
  return {
    id: row.id,
    code: row.code,
    title: row.title,
    description: row.description || '',
    discount_type: row.discount_type,
    discount_value: Number(row.discount_value || 0),
    min_order_amount: Number(row.min_order_amount || 0),
    max_discount: Number(row.max_discount || 0),
    max_uses: maxUses,
    used_count: usedCount,
    is_public: Boolean(row.is_public),
    is_used: usedCount >= maxUses,
    expires_at: row.expires_at,
    created_at: row.created_at,
  };
}

function calculateVoucherDiscount(voucher, subtotal) {
  const safeSubtotal = Math.max(0, Math.round(Number(subtotal) || 0));
  if (!voucher || safeSubtotal <= 0) return 0;

  const discountValue = Number(voucher.discount_value) || 0;
  const maxDiscount = Number(voucher.max_discount) || 0;

  let discount = 0;
  if (voucher.discount_type === 'percent') {
    discount = Math.round((safeSubtotal * discountValue) / 100);
    if (maxDiscount > 0) {
      discount = Math.min(discount, maxDiscount);
    }
  } else {
    discount = Math.round(discountValue);
    if (maxDiscount > 0) {
      discount = Math.min(discount, maxDiscount);
    }
  }

  return Math.max(0, Math.min(discount, safeSubtotal));
}

function buildIdentityWhere(userId, clientId, userCol, clientCol) {
  const clauses = [];
  const params = [];
  if (userId) {
    clauses.push(`${userCol} = ?`);
    params.push(userId);
  }
  if (clientId) {
    clauses.push(`${clientCol} = ?`);
    params.push(clientId);
  }
  if (clauses.length === 0) return null;
  return { sql: `(${clauses.join(' OR ')})`, params };
}

async function getRemainingSpins(executor, userId, clientId) {
  const identity = buildIdentityWhere(userId, clientId, 'user_id', 'client_id');
  if (!identity) return MAX_DAILY_SPINS;

  const [rows] = await executor.query(
    `SELECT
       COUNT(*) AS total_spins,
       COALESCE(SUM(CASE WHEN is_bonus_grant = 1 THEN 1 ELSE 0 END), 0) AS bonus_spins
     FROM lucky_spins
     WHERE spin_date = CURDATE() AND ${identity.sql}`,
    identity.params
  );

  const totalSpins = Number(rows[0]?.total_spins || 0);
  const bonusSpins = Number(rows[0]?.bonus_spins || 0);
  return Math.max(0, MAX_DAILY_SPINS + bonusSpins - totalSpins);
}

// GET /api/promo/config?client_id=...
router.get('/config', optionalAuth, async (req, res, next) => {
  try {
    await ensurePromoSchema();

    const userId = req.user ? Number(req.user.id) : null;
    const clientId = normalizeClientId(req.query.client_id);

    const remainingSpins = await getRemainingSpins(pool, userId, clientId);

    const [publicRows] = await pool.query(
      `SELECT * FROM vouchers
       WHERE is_public = 1 AND (expires_at IS NULL OR expires_at > NOW())
       ORDER BY min_order_amount ASC, id ASC`
    );

    let myRows = [];
    const ownerWhere = buildIdentityWhere(userId, clientId, 'owner_user_id', 'owner_client_id');
    if (ownerWhere) {
      const [rows] = await pool.query(
        `SELECT * FROM vouchers
         WHERE is_public = 0
           AND (expires_at IS NULL OR expires_at > NOW())
           AND ${ownerWhere.sql}
         ORDER BY created_at DESC, id DESC`,
        ownerWhere.params
      );
      myRows = rows;
    }

    return res.json({
      campaign: CAMPAIGN_INFO,
      max_daily_spins: MAX_DAILY_SPINS,
      remaining_spins: remainingSpins,
      segments: WHEEL_SEGMENTS,
      public_vouchers: publicRows.map(formatVoucher),
      my_vouchers: myRows.map(formatVoucher),
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/promo/spin
router.post('/spin', optionalAuth, async (req, res, next) => {
  let conn;
  let lockName = null;
  let lockAcquired = false;
  let inTransaction = false;

  try {
    await ensurePromoSchema();

    const userId = req.user ? Number(req.user.id) : null;
    const rawClientId = normalizeClientId(req.body?.client_id);
    const clientId = rawClientId || (userId ? `user-${userId}` : '');

    if (!clientId) {
      return res.status(400).json({
        message: 'Thiếu mã định danh lượt quay (client_id). Vui lòng tải lại trang và thử lại.',
      });
    }

    const lockKey = userId ? `user:${userId}` : `client:${clientId}`;
    lockName = `ndtech_spin_${crypto.createHash('sha1').update(lockKey).digest('hex').slice(0, 32)}`;

    conn = await pool.getConnection();
    const [[lockRow]] = await conn.query('SELECT GET_LOCK(?, 5) AS acquired', [lockName]);
    if (Number(lockRow?.acquired) !== 1) {
      return res.status(429).json({
        message: 'Hệ thống đang xử lý lượt quay trước đó của bạn. Vui lòng thử lại sau giây lát.',
      });
    }
    lockAcquired = true;

    await conn.beginTransaction();
    inTransaction = true;

    const currentRemaining = await getRemainingSpins(conn, userId, clientId);
    if (currentRemaining <= 0) {
      await conn.rollback();
      inTransaction = false;
      return res.status(400).json({
        message: 'Bạn đã sử dụng hết lượt quay may mắn hôm nay. Hẹn gặp lại bạn vào ngày mai nhé!',
      });
    }

    const segmentIndex = pickWeightedSegmentIndex();
    const segment = WHEEL_SEGMENTS[segmentIndex];

    if (segment.type === 'extra_spin') {
      await conn.query(
        `INSERT INTO lucky_spins (client_id, user_id, segment_id, prize_label, voucher_code, is_bonus_grant, spin_date)
         VALUES (?, ?, ?, ?, NULL, 1, CURDATE())`,
        [clientId, userId, segment.id, segment.label]
      );

      const remainingSpins = await getRemainingSpins(conn, userId, clientId);
      await conn.commit();
      inTransaction = false;

      return res.json({
        segment_index: segmentIndex,
        segment,
        remaining_spins: remainingSpins,
        voucher: null,
        message: 'Chúc mừng bạn trúng thêm 1 lượt quay may mắn hôm nay!',
      });
    }

    // Trúng voucher: sinh mã TET27-XXXXXX duy nhất, hạn 30 ngày, max_uses = 1
    const title =
      segment.type === 'percent'
        ? `Lộc Xuân ${segment.label}`
        : `Lì xì Khai Xuân ${segment.short_label}`;
    const minOrderText =
      segment.min_order > 0 ? `cho đơn từ ${formatVND(segment.min_order)}` : 'cho mọi đơn hàng';
    const description =
      segment.type === 'percent'
        ? `Giảm ${segment.value}% (tối đa ${formatVND(segment.max_discount)}) ${minOrderText}.`
        : `Giảm ngay ${formatVND(segment.value)} ${minOrderText}.`;

    let voucherCode = '';
    let voucherId = null;

    for (let attempt = 0; attempt < 5; attempt += 1) {
      const candidate = generateVoucherCode();
      try {
        const [insertRes] = await conn.query(
          `INSERT INTO vouchers
            (code, title, description, discount_type, discount_value, min_order_amount, max_discount, max_uses, used_count, is_public, owner_client_id, owner_user_id, expires_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 1, 0, 0, ?, ?, DATE_ADD(NOW(), INTERVAL 30 DAY))`,
          [
            candidate,
            title,
            description,
            segment.type,
            segment.value,
            segment.min_order,
            segment.max_discount,
            clientId,
            userId,
          ]
        );
        voucherCode = candidate;
        voucherId = insertRes.insertId;
        break;
      } catch (insertErr) {
        if (insertErr.code !== 'ER_DUP_ENTRY' || attempt === 4) {
          throw insertErr;
        }
      }
    }

    await conn.query(
      `INSERT INTO lucky_spins (client_id, user_id, segment_id, prize_label, voucher_code, is_bonus_grant, spin_date)
       VALUES (?, ?, ?, ?, ?, 0, CURDATE())`,
      [clientId, userId, segment.id, segment.label, voucherCode]
    );

    const [voucherRows] = await conn.query('SELECT * FROM vouchers WHERE id = ?', [voucherId]);
    const remainingSpins = await getRemainingSpins(conn, userId, clientId);

    await conn.commit();
    inTransaction = false;

    const voucher = formatVoucher(voucherRows[0]);

    return res.json({
      segment_index: segmentIndex,
      segment,
      remaining_spins: remainingSpins,
      voucher,
      message: `Chúc mừng bạn trúng ${segment.label}! Mã ${voucher.code} đã được lưu vào ví ưu đãi.`,
    });
  } catch (err) {
    if (conn && inTransaction) {
      await conn.rollback().catch(() => {});
    }
    return next(err);
  } finally {
    if (conn) {
      if (lockAcquired && lockName) {
        await conn.query('SELECT RELEASE_LOCK(?)', [lockName]).catch(() => {});
      }
      conn.release();
    }
  }
});

// POST /api/promo/validate
router.post('/validate', async (req, res, next) => {
  try {
    await ensurePromoSchema();

    const rawCode = req.body?.code;
    if (typeof rawCode !== 'string' || !rawCode.trim()) {
      return res.status(400).json({ message: 'Vui lòng nhập mã ưu đãi.' });
    }
    const code = rawCode.trim().toUpperCase();
    if (code.length > 40) {
      return res.status(400).json({ message: 'Mã ưu đãi không hợp lệ.' });
    }

    const rawSubtotal = req.body?.subtotal;
    const subtotal = Number(rawSubtotal);
    if (rawSubtotal === undefined || rawSubtotal === null || rawSubtotal === '' || !Number.isFinite(subtotal) || subtotal < 0) {
      return res.status(400).json({ message: 'Giá trị tạm tính đơn hàng không hợp lệ.' });
    }
    const safeSubtotal = Math.round(subtotal);

    const [rows] = await pool.query(
      `SELECT *,
         CASE WHEN expires_at IS NOT NULL AND expires_at <= NOW() THEN 1 ELSE 0 END AS is_expired
       FROM vouchers
       WHERE code = ?
       LIMIT 1`,
      [code]
    );

    if (rows.length === 0) {
      return res.status(400).json({ message: `Mã ưu đãi "${code}" không tồn tại.` });
    }

    const voucher = rows[0];
    if (Number(voucher.is_expired) === 1) {
      return res.status(400).json({ message: `Mã ưu đãi "${voucher.code}" đã hết hạn sử dụng.` });
    }

    if (Number(voucher.used_count) >= Number(voucher.max_uses)) {
      return res.status(400).json({ message: `Mã ưu đãi "${voucher.code}" đã hết lượt sử dụng.` });
    }

    const minOrderAmount = Number(voucher.min_order_amount || 0);
    if (safeSubtotal < minOrderAmount) {
      return res.status(400).json({
        message: `Đơn hàng tối thiểu ${formatVND(minOrderAmount)} để áp dụng mã ${voucher.code}.`,
      });
    }

    const discountAmount = calculateVoucherDiscount(voucher, safeSubtotal);
    const finalTotal = Math.max(0, safeSubtotal - discountAmount);

    return res.json({
      valid: true,
      voucher: formatVoucher(voucher),
      subtotal: safeSubtotal,
      discount_amount: discountAmount,
      final_total: finalTotal,
    });
  } catch (err) {
    return next(err);
  }
});

router.calculateVoucherDiscount = calculateVoucherDiscount;
router.WHEEL_SEGMENTS = WHEEL_SEGMENTS;

module.exports = router;
