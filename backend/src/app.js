const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const { testConnection } = require('./config/db');
const { ensurePromoSchema } = require('./config/initPromoTables');

const authRoutes = require('./routes/auth.routes');
const categoryRoutes = require('./routes/category.routes');
const productRoutes = require('./routes/product.routes');
const cartRoutes = require('./routes/cart.routes');
const orderRoutes = require('./routes/order.routes');
const chatRoutes = require('./routes/chat.routes');
const promoRoutes = require('./routes/promo.routes');
const adminRoutes = require('./routes/admin.routes');

const app = express();

// Đảm bảo schema khuyến mãi Tết (vouchers, lucky_spins, cột voucher trên orders) tồn tại (idempotent)
ensurePromoSchema().catch((err) => {
  console.warn('[Promo Schema] Chưa khởi tạo được bảng khuyến mãi:', err.message);
});

app.use(
  cors({
    origin: process.env.CLIENT_URL ? process.env.CLIENT_URL.split(',') : true,
    credentials: true,
  })
);
app.use(express.json({ limit: '2mb' }));

// Phục vụ ảnh sản phẩm được tải lên từ máy tính
const uploadsDir = path.resolve(__dirname, '../uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}
app.use('/api/uploads', express.static(uploadsDir));
app.use('/uploads', express.static(uploadsDir));

// Health check
app.get('/api/health', async (_req, res) => {
  try {
    await testConnection();
    res.json({ status: 'ok', database: 'connected', timestamp: new Date().toISOString() });
  } catch (err) {
    res.status(503).json({
      status: 'error',
      database: 'disconnected',
      message: err.message,
    });
  }
});

// REST API routes
app.use('/api/auth', authRoutes);
app.use('/api/categories', categoryRoutes);
app.use('/api/products', productRoutes);
app.use('/api/cart', cartRoutes);
app.use('/api/orders', orderRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/promo', promoRoutes);
app.use('/api/admin', adminRoutes);

// Phục vụ bản build của Frontend nếu đã build (`frontend/dist`)
const frontendDist = path.resolve(__dirname, '../../frontend/dist');
if (fs.existsSync(frontendDist)) {
  app.use(express.static(frontendDist));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    return res.sendFile(path.join(frontendDist, 'index.html'));
  });
}

// 404 API handler
app.use('/api/*', (_req, res) => {
  res.status(404).json({ message: 'API endpoint không tồn tại.' });
});

// Global error handler
app.use((err, _req, res, _next) => {
  console.error('[API Error]', err);
  res.status(err.status || 500).json({
    message: err.message || 'Đã có lỗi xảy ra phía máy chủ.',
  });
});

module.exports = app;
