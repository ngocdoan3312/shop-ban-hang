const express = require('express');
const fs = require('fs');
const path = require('path');
const multer = require('multer');
const { pool } = require('../config/db');
const { requireAuth, optionalAuth, requireAdmin } = require('../middleware/auth');

const router = express.Router();

const uploadsDir = path.resolve(__dirname, '../../uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

const ALLOWED_MIME = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/svg+xml',
]);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadsDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase() || '.png';
    const safeExt = /^\.[a-z0-9]+$/.test(ext) ? ext : '.png';
    const unique = `${Date.now()}-${Math.round(Math.random() * 1e6)}`;
    cb(null, `product-${unique}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Chỉ hỗ trợ file ảnh định dạng JPG, PNG, WebP, GIF hoặc SVG.'));
    }
  },
});

function toSlug(str) {
  return String(str)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

function sanitizeForPublic(rows, isAdmin) {
  return rows.map((row) => {
    const in_stock = Number(row.stock) > 0;
    if (isAdmin) {
      return { ...row, in_stock };
    }
    const { cost_price, stock, ...rest } = row;
    return { ...rest, in_stock };
  });
}

// GET /api/products?search=&category=&sort=&featured=&stock_filter=&page=&limit=
router.get('/', optionalAuth, async (req, res, next) => {
  try {
    const {
      search = '',
      category = '',
      sort = 'newest',
      featured = '',
      stock_filter = '',
      page = 1,
      limit = 24,
    } = req.query;

    const isAdmin = req.user?.role === 'admin';
    const conditions = [];
    const params = [];

    if (search && String(search).trim()) {
      conditions.push('(p.name LIKE ? OR p.description LIKE ? OR c.name LIKE ?)');
      const keyword = `%${String(search).trim()}%`;
      params.push(keyword, keyword, keyword);
    }

    if (category && category !== 'all') {
      if (/^\d+$/.test(String(category))) {
        conditions.push('p.category_id = ?');
        params.push(Number(category));
      } else {
        conditions.push('c.slug = ?');
        params.push(String(category));
      }
    }

    if (featured === '1' || featured === 'true') {
      conditions.push('p.is_featured = 1');
    }

    if (stock_filter === 'low') {
      conditions.push('p.stock > 0 AND p.stock <= 10');
    } else if (stock_filter === 'out') {
      conditions.push('p.stock = 0');
    } else if (stock_filter === 'in') {
      conditions.push('p.stock > 0');
    }

    const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

    let orderBy = 'p.created_at DESC, p.id DESC';
    if (sort === 'price_asc') orderBy = 'p.price ASC';
    else if (sort === 'price_desc') orderBy = 'p.price DESC';
    else if (sort === 'name_asc') orderBy = 'p.name ASC';
    else if (sort === 'stock_asc') orderBy = 'p.stock ASC';
    else if (sort === 'stock_desc') orderBy = 'p.stock DESC';

    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(200, Math.max(1, Number(limit) || 24));
    const offset = (pageNum - 1) * limitNum;

    const [countRows] = await pool.query(
      `SELECT COUNT(*) AS total
       FROM products p
       JOIN categories c ON c.id = p.category_id
       ${whereClause}`,
      params
    );

    const [rows] = await pool.query(
      `SELECT p.*, c.name AS category_name, c.slug AS category_slug
       FROM products p
       JOIN categories c ON c.id = p.category_id
       ${whereClause}
       ORDER BY ${orderBy}
       LIMIT ? OFFSET ?`,
      [...params, limitNum, offset]
    );

    return res.json({
      products: sanitizeForPublic(rows, isAdmin),
      pagination: {
        total: countRows[0].total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(countRows[0].total / limitNum),
      },
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/products/upload-image (Admin - tải ảnh từ máy tính)
router.post('/upload-image', requireAuth, requireAdmin, (req, res, next) => {
  upload.single('image')(req, res, (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(400).json({ message: 'Ảnh vượt quá dung lượng tối đa 5MB.' });
      }
      return res.status(400).json({ message: err.message || 'Không thể tải ảnh lên.' });
    }
    if (!req.file) {
      return res.status(400).json({ message: 'Vui lòng chọn một file ảnh.' });
    }
    return res.status(201).json({
      message: 'Tải ảnh lên thành công.',
      image_url: `/api/uploads/${req.file.filename}`,
    });
  });
});

// GET /api/products/:id
router.get('/:id', optionalAuth, async (req, res, next) => {
  try {
    const idOrSlug = req.params.id;
    const isId = /^\d+$/.test(idOrSlug);
    const isAdmin = req.user?.role === 'admin';
    const [rows] = await pool.query(
      `SELECT p.*, c.name AS category_name, c.slug AS category_slug
       FROM products p
       JOIN categories c ON c.id = p.category_id
       WHERE ${isId ? 'p.id = ?' : 'p.slug = ?'}`,
      [isId ? Number(idOrSlug) : idOrSlug]
    );

    if (rows.length === 0) {
      return res.status(404).json({ message: 'Không tìm thấy sản phẩm.' });
    }

    const [product] = sanitizeForPublic(rows, isAdmin);
    return res.json({ product });
  } catch (err) {
    return next(err);
  }
});

// POST /api/products (Admin)
router.post('/', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const {
      category_id,
      name,
      description = '',
      cost_price = 0,
      price,
      original_price = null,
      stock = 0,
      image_url = '/images/product-default.svg',
      badge = null,
      is_featured = 0,
    } = req.body;

    if (!name || !category_id || price === undefined || Number(price) < 0) {
      return res.status(400).json({ message: 'Vui lòng nhập đầy đủ tên, danh mục và giá bán hợp lệ.' });
    }

    const baseSlug = toSlug(name) || 'san-pham';
    const slug = `${baseSlug}-${Date.now().toString().slice(-4)}`;

    const [result] = await pool.query(
      `INSERT INTO products (category_id, name, slug, description, cost_price, price, original_price, stock, image_url, badge, is_featured)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        Number(category_id),
        name.trim(),
        slug,
        description.trim(),
        Math.max(0, Number(cost_price) || 0),
        Number(price),
        original_price ? Number(original_price) : null,
        Math.max(0, Number(stock) || 0),
        image_url || '/images/product-default.svg',
        badge ? String(badge).trim() : null,
        is_featured ? 1 : 0,
      ]
    );

    const [rows] = await pool.query(
      `SELECT p.*, c.name AS category_name, c.slug AS category_slug
       FROM products p
       JOIN categories c ON c.id = p.category_id
       WHERE p.id = ?`,
      [result.insertId]
    );

    return res.status(201).json({
      message: 'Đã thêm sản phẩm mới.',
      product: rows[0],
    });
  } catch (err) {
    return next(err);
  }
});

// PUT /api/products/:id (Admin - cập nhật đầy đủ sản phẩm)
router.put('/:id', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const {
      category_id,
      name,
      description = '',
      cost_price = 0,
      price,
      original_price = null,
      stock = 0,
      image_url = '/images/product-default.svg',
      badge = null,
      is_featured = 0,
    } = req.body;

    if (!name || !category_id || price === undefined || Number(price) < 0) {
      return res.status(400).json({ message: 'Thông tin sản phẩm không hợp lệ.' });
    }

    const [result] = await pool.query(
      `UPDATE products
       SET category_id = ?, name = ?, description = ?, cost_price = ?, price = ?, original_price = ?, stock = ?, image_url = ?, badge = ?, is_featured = ?
       WHERE id = ?`,
      [
        Number(category_id),
        name.trim(),
        description.trim(),
        Math.max(0, Number(cost_price) || 0),
        Number(price),
        original_price ? Number(original_price) : null,
        Math.max(0, Number(stock) || 0),
        image_url || '/images/product-default.svg',
        badge ? String(badge).trim() : null,
        is_featured ? 1 : 0,
        Number(req.params.id),
      ]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Không tìm thấy sản phẩm để cập nhật.' });
    }

    const [rows] = await pool.query(
      `SELECT p.*, c.name AS category_name, c.slug AS category_slug
       FROM products p
       JOIN categories c ON c.id = p.category_id
       WHERE p.id = ?`,
      [Number(req.params.id)]
    );

    return res.json({
      message: 'Cập nhật sản phẩm thành công.',
      product: rows[0],
    });
  } catch (err) {
    return next(err);
  }
});

// PATCH /api/products/:id/pricing (Admin - điều chỉnh nhanh giá gốc, giá bán ra, tồn kho)
router.patch('/:id/pricing', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const { cost_price, price, original_price, stock } = req.body;
    const fields = [];
    const values = [];

    if (cost_price !== undefined) {
      if (Number(cost_price) < 0 || Number.isNaN(Number(cost_price))) {
        return res.status(400).json({ message: 'Giá gốc không hợp lệ.' });
      }
      fields.push('cost_price = ?');
      values.push(Number(cost_price));
    }

    if (price !== undefined) {
      if (Number(price) < 0 || Number.isNaN(Number(price))) {
        return res.status(400).json({ message: 'Giá bán ra không hợp lệ.' });
      }
      fields.push('price = ?');
      values.push(Number(price));
    }

    if (original_price !== undefined) {
      fields.push('original_price = ?');
      values.push(original_price === null || original_price === '' ? null : Math.max(0, Number(original_price)));
    }

    if (stock !== undefined) {
      if (Number(stock) < 0 || Number.isNaN(Number(stock))) {
        return res.status(400).json({ message: 'Số lượng tồn kho không hợp lệ.' });
      }
      fields.push('stock = ?');
      values.push(Math.floor(Number(stock)));
    }

    if (fields.length === 0) {
      return res.status(400).json({ message: 'Không có trường nào để cập nhật.' });
    }

    values.push(Number(req.params.id));
    const [result] = await pool.query(
      `UPDATE products SET ${fields.join(', ')} WHERE id = ?`,
      values
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Không tìm thấy sản phẩm.' });
    }

    const [rows] = await pool.query(
      `SELECT p.*, c.name AS category_name, c.slug AS category_slug
       FROM products p
       JOIN categories c ON c.id = p.category_id
       WHERE p.id = ?`,
      [Number(req.params.id)]
    );

    return res.json({
      message: 'Đã cập nhật giá và tồn kho.',
      product: rows[0],
    });
  } catch (err) {
    return next(err);
  }
});

// DELETE /api/products/:id (Admin)
router.delete('/:id', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const [result] = await pool.query('DELETE FROM products WHERE id = ?', [Number(req.params.id)]);
    if (result.affectedRows === 0) {
      return res.status(404).json({ message: 'Không tìm thấy sản phẩm.' });
    }
    return res.json({ message: 'Đã xóa sản phẩm.' });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
