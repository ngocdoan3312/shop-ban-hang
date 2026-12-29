const express = require('express');
const bcrypt = require('bcryptjs');
const { pool } = require('../config/db');
const { signToken, requireAuth, requireAdmin } = require('../middleware/auth');

const router = express.Router();

// POST /api/auth/register
router.post('/register', async (req, res, next) => {
  try {
    const { full_name, email, password, phone = '', address = '' } = req.body;
    if (!full_name || !email || !password) {
      return res.status(400).json({ message: 'Vui lòng nhập đầy đủ họ tên, email và mật khẩu.' });
    }
    if (String(password).length < 6) {
      return res.status(400).json({ message: 'Mật khẩu phải có ít nhất 6 ký tự.' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();
    const [existing] = await pool.query('SELECT id FROM users WHERE email = ?', [normalizedEmail]);
    if (existing.length > 0) {
      return res.status(409).json({ message: 'Email này đã được đăng ký.' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const [result] = await pool.query(
      'INSERT INTO users (full_name, email, password_hash, phone, address, role) VALUES (?, ?, ?, ?, ?, ?)',
      [full_name.trim(), normalizedEmail, passwordHash, phone.trim(), address.trim(), 'customer']
    );

    const user = {
      id: result.insertId,
      full_name: full_name.trim(),
      email: normalizedEmail,
      phone: phone.trim(),
      address: address.trim(),
      role: 'customer',
    };

    return res.status(201).json({
      message: 'Đăng ký tài khoản thành công.',
      token: signToken(user),
      user,
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/auth/login (Cổng khách hàng — từ chối tài khoản admin)
router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password || typeof email !== 'string' || typeof password !== 'string') {
      return res.status(400).json({ message: 'Vui lòng nhập email và mật khẩu.' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const [rows] = await pool.query(
      'SELECT id, full_name, email, password_hash, phone, address, role FROM users WHERE email = ?',
      [normalizedEmail]
    );
    if (rows.length === 0) {
      return res.status(401).json({ message: 'Email hoặc mật khẩu không chính xác.' });
    }

    const row = rows[0];
    const valid = await bcrypt.compare(password, row.password_hash);
    if (!valid || row.role === 'admin') {
      return res.status(401).json({ message: 'Email hoặc mật khẩu không chính xác.' });
    }

    const user = {
      id: row.id,
      full_name: row.full_name,
      email: row.email,
      phone: row.phone,
      address: row.address,
      role: row.role,
    };

    return res.json({
      message: 'Đăng nhập thành công.',
      token: signToken(user),
      user,
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/auth/admin/login (Cổng quản trị /quan-tri)
router.post('/admin/login', async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password || typeof email !== 'string' || typeof password !== 'string') {
      return res.status(400).json({ message: 'Vui lòng nhập email và mật khẩu.' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const [rows] = await pool.query(
      'SELECT id, full_name, email, password_hash, phone, address, role FROM users WHERE email = ?',
      [normalizedEmail]
    );
    if (rows.length === 0) {
      return res.status(401).json({ message: 'Thông tin đăng nhập quản trị không chính xác.' });
    }

    const row = rows[0];
    const valid = await bcrypt.compare(password, row.password_hash);
    if (!valid || row.role !== 'admin') {
      return res.status(401).json({ message: 'Thông tin đăng nhập quản trị không chính xác.' });
    }

    const user = {
      id: row.id,
      full_name: row.full_name,
      email: row.email,
      phone: row.phone,
      address: row.address,
      role: row.role,
    };

    return res.json({
      message: 'Đăng nhập quản trị thành công.',
      token: signToken(user),
      user,
    });
  } catch (err) {
    return next(err);
  }
});

// GET /api/auth/admin/me
router.get('/admin/me', requireAuth, requireAdmin, async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      'SELECT id, full_name, email, phone, address, role, created_at FROM users WHERE id = ?',
      [req.user.id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ message: 'Không tìm thấy tài khoản quản trị.' });
    }
    if (rows[0].role !== 'admin') {
      return res.status(403).json({ message: 'Bạn không có quyền quản trị viên.' });
    }
    return res.json({ user: rows[0] });
  } catch (err) {
    return next(err);
  }
});

// GET /api/auth/me
router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      'SELECT id, full_name, email, phone, address, role, created_at FROM users WHERE id = ?',
      [req.user.id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ message: 'Không tìm thấy tài khoản.' });
    }
    return res.json({ user: rows[0] });
  } catch (err) {
    return next(err);
  }
});

// PUT /api/auth/profile
router.put('/profile', requireAuth, async (req, res, next) => {
  try {
    const { full_name, phone = '', address = '' } = req.body;
    if (!full_name || !full_name.trim()) {
      return res.status(400).json({ message: 'Họ tên không được để trống.' });
    }

    await pool.query(
      'UPDATE users SET full_name = ?, phone = ?, address = ? WHERE id = ?',
      [full_name.trim(), phone.trim(), address.trim(), req.user.id]
    );

    const [rows] = await pool.query(
      'SELECT id, full_name, email, phone, address, role FROM users WHERE id = ?',
      [req.user.id]
    );

    return res.json({
      message: 'Cập nhật thông tin thành công.',
      user: rows[0],
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
