require('dotenv').config();
const app = require('./app');
const { testConnection } = require('./config/db');
const { ensurePromoSchema } = require('./config/initPromoTables');
const { ensureAdminAccount } = require('./config/initAdminAccount');

const PORT = Number(process.env.PORT || 5000);

async function start() {
  try {
    await testConnection();
    console.log(`[MySQL] Kết nối thành công tới database "${process.env.DB_NAME || 'shop_ban_hang'}"`);
    await ensurePromoSchema();
    console.log('[Promo] Đã kiểm tra/khởi tạo bảng vouchers, lucky_spins & mã Tết 2027.');
    await ensureAdminAccount();
  } catch (err) {
    console.warn(`[MySQL] Cảnh báo: Chưa kết nối được MySQL (${err.message}). Hãy kiểm tra .env và chạy "npm run db:init".`);
  }

  app.listen(PORT, () => {
    console.log(`[Backend] Server đang chạy tại http://localhost:${PORT}`);
  });
}

start();
