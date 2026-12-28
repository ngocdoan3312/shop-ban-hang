const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

async function initDatabase() {
  const host = process.env.DB_HOST || 'localhost';
  const port = Number(process.env.DB_PORT || 3306);
  const user = process.env.DB_USER || 'root';
  const password = process.env.DB_PASSWORD || '';
  const dbName = process.env.DB_NAME || 'shop_ban_hang';

  console.log(`[db:init] Đang kết nối MySQL (${user}@${host}:${port})...`);

  const connection = await mysql.createConnection({
    host,
    port,
    user,
    password,
    multipleStatements: true,
    charset: 'utf8mb4',
    allowPublicKeyRetrieval: true,
  });

  try {
    const schemaPath = path.resolve(__dirname, '../../../database/schema.sql');
    const seedPath = path.resolve(__dirname, '../../../database/seed.sql');

    const schemaSql = fs.readFileSync(schemaPath, 'utf8').replaceAll('shop_ban_hang', dbName);
    console.log('[db:init] Đang tạo database & các bảng từ database/schema.sql...');
    await connection.query(schemaSql);

    await connection.query(`USE \`${dbName}\``);

    // Migration an toàn: thêm cột cost_price nếu bảng products đã tồn tại từ bản cũ
    const [cols] = await connection.query(
      `SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS
       WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'products' AND COLUMN_NAME = 'cost_price'`,
      [dbName]
    );
    if (cols.length === 0) {
      console.log('[db:init] Đang thêm cột cost_price (giá gốc/giá nhập) vào bảng products...');
      await connection.query(
        'ALTER TABLE products ADD COLUMN cost_price DECIMAL(15, 0) NOT NULL DEFAULT 0 AFTER description'
      );
    }

    const seedSql = fs.readFileSync(seedPath, 'utf8').replaceAll('shop_ban_hang', dbName);
    console.log('[db:init] Đang thêm danh mục & sản phẩm mẫu từ database/seed.sql...');
    await connection.query(seedSql);

    // Tạo tài khoản Admin & Khách hàng mẫu
    const adminHash = await bcrypt.hash('Admin@123', 10);
    const customerHash = await bcrypt.hash('Khach@123', 10);

    await connection.query(
      `INSERT INTO users (full_name, email, password_hash, phone, address, role)
       VALUES (?, ?, ?, ?, ?, 'admin')
       ON DUPLICATE KEY UPDATE full_name = VALUES(full_name), role = 'admin'`,
      ['Quản trị viên AuraTech', 'admin@auratech.vn', adminHash, '0901234567', '123 Nguyễn Huệ, Quận 1, TP.HCM']
    );

    await connection.query(
      `INSERT INTO users (full_name, email, password_hash, phone, address, role)
       VALUES (?, ?, ?, ?, ?, 'customer')
       ON DUPLICATE KEY UPDATE full_name = VALUES(full_name)`,
      ['Nguyễn Minh Khang', 'khach@auratech.vn', customerHash, '0912345678', '45 Lê Lợi, Quận 1, TP.HCM']
    );

    console.log('[db:init] Khởi tạo database thành công!');
    console.log('  - Tài khoản Admin : admin@auratech.vn / Admin@123');
    console.log('  - Tài khoản Khách : khach@auratech.vn / Khach@123');
  } finally {
    await connection.end();
  }
}

initDatabase().catch((err) => {
  console.error('[db:init] Lỗi khởi tạo MySQL:', err.message);
  console.error('Gợi ý: Kiểm tra lại DB_USER / DB_PASSWORD trong backend/.env và đảm bảo dịch vụ MySQL đang chạy.');
  process.exit(1);
});
