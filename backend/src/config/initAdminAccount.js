const bcrypt = require('bcryptjs');
const { pool } = require('./db');

const DEFAULT_ADMIN_EMAIL = 'admin@ndtech.vn';
const DEFAULT_ADMIN_FULL_NAME = 'Quản trị viên NDTech';

async function ensureAdminAccount() {
  const normalizedEmail = String(process.env.ADMIN_EMAIL || DEFAULT_ADMIN_EMAIL)
    .trim()
    .toLowerCase() || DEFAULT_ADMIN_EMAIL;
  const fullName = String(process.env.ADMIN_FULL_NAME || DEFAULT_ADMIN_FULL_NAME)
    .trim() || DEFAULT_ADMIN_FULL_NAME;
  const rawPassword = String(process.env.ADMIN_PASSWORD || '').trim();

  if (!rawPassword) {
    console.log(
      `[Admin] Chưa điền ADMIN_PASSWORD trong backend/.env — hãy thêm mật khẩu riêng cho ${normalizedEmail} để kích hoạt.`
    );
    return { synced: false, email: normalizedEmail, reason: 'missing_password' };
  }

  if (rawPassword.length < 6) {
    console.warn(
      `[Admin] ADMIN_PASSWORD phải có ít nhất 6 ký tự — bỏ qua đồng bộ tài khoản ${normalizedEmail}.`
    );
    return { synced: false, email: normalizedEmail, reason: 'password_too_short' };
  }

  const passwordHash = await bcrypt.hash(rawPassword, 10);
  const [existing] = await pool.query('SELECT id FROM users WHERE email = ? LIMIT 1', [
    normalizedEmail,
  ]);

  if (existing.length > 0) {
    await pool.query(
      "UPDATE users SET full_name = ?, password_hash = ?, role = 'admin' WHERE id = ?",
      [fullName, passwordHash, existing[0].id]
    );
  } else {
    await pool.query(
      "INSERT INTO users (full_name, email, password_hash, phone, address, role) VALUES (?, ?, ?, '', '', 'admin')",
      [fullName, normalizedEmail, passwordHash]
    );
  }

  console.log(`[Admin] Đã đồng bộ tài khoản quản trị ${normalizedEmail} từ cấu hình .env.`);
  return { synced: true, email: normalizedEmail };
}

module.exports = { ensureAdminAccount };
