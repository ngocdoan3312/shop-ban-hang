const { pool } = require('./db');

const PUBLIC_TET_VOUCHERS = [
  {
    code: 'NDTET2027',
    title: 'Lì xì Khai Xuân 300K',
    description: 'Giảm ngay 300.000₫ cho đơn hàng từ 5.000.000₫ dịp Tết Đinh Mùi 2027.',
    discount_type: 'fixed',
    discount_value: 300000,
    min_order_amount: 5000000,
    max_discount: 300000,
    max_uses: 9999,
    is_public: 1,
    expires_at: '2027-03-31 23:59:59',
  },
  {
    code: 'LIXI500',
    title: 'Đại Lộc Công Nghệ 500K',
    description: 'Giảm ngay 500.000₫ cho đơn hàng từ 15.000.000₫ dịp Tết Đinh Mùi 2027.',
    discount_type: 'fixed',
    discount_value: 500000,
    min_order_amount: 15000000,
    max_discount: 500000,
    max_uses: 9999,
    is_public: 1,
    expires_at: '2027-03-31 23:59:59',
  },
  {
    code: 'XUAN5PT',
    title: 'Lộc Xuân Giảm 5%',
    description: 'Giảm 5% (tối đa 700.000₫) cho đơn hàng từ 2.000.000₫ dịp Tết Đinh Mùi 2027.',
    discount_type: 'percent',
    discount_value: 5,
    min_order_amount: 2000000,
    max_discount: 700000,
    max_uses: 9999,
    is_public: 1,
    expires_at: '2027-03-31 23:59:59',
  },
];

let initPromise = null;

async function runEnsurePromoSchema() {
  const conn = await pool.getConnection();
  try {
    await conn.query(`
      CREATE TABLE IF NOT EXISTS vouchers (
        id INT AUTO_INCREMENT PRIMARY KEY,
        code VARCHAR(40) NOT NULL UNIQUE,
        title VARCHAR(140) NOT NULL,
        description VARCHAR(255) NOT NULL DEFAULT '',
        discount_type ENUM('fixed', 'percent') NOT NULL,
        discount_value DECIMAL(15,0) NOT NULL,
        min_order_amount DECIMAL(15,0) NOT NULL DEFAULT 0,
        max_discount DECIMAL(15,0) NOT NULL DEFAULT 0,
        max_uses INT NOT NULL DEFAULT 1,
        used_count INT NOT NULL DEFAULT 0,
        is_public TINYINT(1) NOT NULL DEFAULT 0,
        owner_client_id VARCHAR(80) NULL,
        owner_user_id INT NULL,
        expires_at DATETIME NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_vouchers_public (is_public),
        INDEX idx_vouchers_owner_client (owner_client_id),
        INDEX idx_vouchers_owner_user (owner_user_id),
        INDEX idx_vouchers_expires (expires_at)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS lucky_spins (
        id INT AUTO_INCREMENT PRIMARY KEY,
        client_id VARCHAR(80) NOT NULL,
        user_id INT NULL,
        segment_id INT NOT NULL,
        prize_label VARCHAR(120) NOT NULL,
        voucher_code VARCHAR(40) NULL,
        is_bonus_grant TINYINT(1) NOT NULL DEFAULT 0,
        spin_date DATE NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_lucky_spins_client_date (client_id, spin_date),
        INDEX idx_lucky_spins_user_date (user_id, spin_date)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    `);

    const [ordersTable] = await conn.query(
      `SELECT TABLE_NAME FROM INFORMATION_SCHEMA.TABLES
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'orders'`
    );

    if (ordersTable.length > 0) {
      const [cols] = await conn.query(
        `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
         WHERE TABLE_SCHEMA = DATABASE()
           AND TABLE_NAME = 'orders'
           AND COLUMN_NAME IN ('voucher_code', 'discount_amount')`
      );
      const existing = new Set(cols.map((c) => c.COLUMN_NAME));

      if (!existing.has('voucher_code')) {
        await conn.query('ALTER TABLE orders ADD COLUMN voucher_code VARCHAR(40) NULL');
      }
      if (!existing.has('discount_amount')) {
        await conn.query(
          'ALTER TABLE orders ADD COLUMN discount_amount DECIMAL(15,0) NOT NULL DEFAULT 0'
        );
      }
    }

    for (const v of PUBLIC_TET_VOUCHERS) {
      await conn.query(
        `INSERT IGNORE INTO vouchers
          (code, title, description, discount_type, discount_value, min_order_amount, max_discount, max_uses, used_count, is_public, expires_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
        [
          v.code,
          v.title,
          v.description,
          v.discount_type,
          v.discount_value,
          v.min_order_amount,
          v.max_discount,
          v.max_uses,
          v.is_public,
          v.expires_at,
        ]
      );
    }

    return true;
  } finally {
    conn.release();
  }
}

function ensurePromoSchema() {
  if (!initPromise) {
    initPromise = runEnsurePromoSchema().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

module.exports = { ensurePromoSchema, PUBLIC_TET_VOUCHERS };
