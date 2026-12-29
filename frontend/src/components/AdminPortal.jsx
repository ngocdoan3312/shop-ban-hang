import React, { useEffect, useState, useCallback } from 'react';
import {
  ShieldCheck,
  Lock,
  Mail,
  Eye,
  EyeOff,
  ArrowLeft,
  ExternalLink,
  LogOut,
  Loader2,
} from 'lucide-react';
import { api, getAdminToken, setAdminToken } from '../api';
import AdminDashboard from './AdminDashboard';

export default function AdminPortal({ onNavigateStore }) {
  const [adminUser, setAdminUser] = useState(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [categories, setCategories] = useState([]);

  // Trạng thái form đăng nhập nội bộ
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Toast riêng cho Cổng Quản Trị
  const [toast, setToast] = useState(null);

  const showToast = useCallback((message, isError = false) => {
    setToast({ message, isError });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3000);
    return () => clearTimeout(t);
  }, [toast]);

  // Đặt tiêu đề tab trình duyệt cho khu vực quản trị
  useEffect(() => {
    const prevTitle = document.title;
    document.title = 'NDTech · Quản trị nội bộ';
    return () => {
      document.title = prevTitle;
    };
  }, []);

  // Kiểm tra phiên đăng nhập Admin bằng token tách biệt (ndtech_admin_token)
  useEffect(() => {
    let active = true;
    const token = getAdminToken();
    if (!token) {
      setCheckingSession(false);
      return;
    }

    api
      .adminMe()
      .then((res) => {
        if (!active) return;
        const account = res.user || res.admin;
        if (account && (!account.role || account.role === 'admin')) {
          setAdminUser(account);
        } else {
          setAdminToken('');
          setAdminUser(null);
        }
      })
      .catch(() => {
        if (!active) return;
        setAdminToken('');
        setAdminUser(null);
      })
      .finally(() => {
        if (active) setCheckingSession(false);
      });

    return () => {
      active = false;
    };
  }, []);

  // Tải danh mục khi đã đăng nhập quản trị
  useEffect(() => {
    if (!adminUser) return;
    api
      .getCategories()
      .then((res) => setCategories(res.categories || []))
      .catch(() => {});
  }, [adminUser]);

  async function handleLoginSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await api.adminLogin({
        email: email.trim(),
        password,
      });
      const token = res.token || '';
      const account = res.user || res.admin;
      if (!token || !account) {
        throw new Error('Phản hồi xác thực không hợp lệ.');
      }
      setAdminToken(token);
      setAdminUser(account);
      setPassword('');
      showToast(`Chào mừng quản trị viên ${account.full_name || account.email}!`);
    } catch (err) {
      setError(err.message || 'Đăng nhập quản trị thất bại. Vui lòng kiểm tra lại thông tin.');
    } finally {
      setSubmitting(false);
    }
  }

  function handleLogout() {
    setAdminToken('');
    setAdminUser(null);
    setEmail('');
    setPassword('');
    setError('');
    showToast('Đã đăng xuất khỏi cổng quản trị.');
  }

  function handleBackToStore(e) {
    if (onNavigateStore) {
      e.preventDefault();
      onNavigateStore();
    }
  }

  if (checkingSession) {
    return (
      <div className="admin-portal-shell admin-auth-bg">
        <div className="admin-session-loader">
          <div className="admin-loader-mark">
            <span className="brand-mark-dot" />
          </div>
          <Loader2 size={20} className="admin-spin" />
          <span>Đang kiểm tra phiên quản trị...</span>
        </div>
      </div>
    );
  }

  if (!adminUser) {
    return (
      <div className="admin-portal-shell admin-auth-bg">
        <div className="admin-auth-accent-bar" aria-hidden="true" />

        <div className="admin-auth-container">
          <div className="admin-auth-brand">
            <span className="brand-mark admin-brand-mark" aria-hidden="true">
              <span className="brand-mark-dot" />
            </span>
            <div className="admin-auth-brand-text">
              <span className="brand-wordmark">
                ND<span className="brand-wordmark-thin">Tech</span>
              </span>
              <span className="admin-portal-tag">
                <ShieldCheck size={12} />
                <span>QUẢN TRỊ NỘI BỘ</span>
              </span>
            </div>
          </div>

          <div className="admin-auth-card">
            <div className="admin-auth-card-head">
              <div className="admin-auth-shield" aria-hidden="true">
                <Lock size={20} />
              </div>
              <h1>Đăng nhập Cổng Quản Trị</h1>
              <p>Khu vực bảo mật dành riêng cho quản trị viên vận hành hệ thống NDTech.</p>
            </div>

            {error && <div className="alert-error admin-auth-error">{error}</div>}

            <form onSubmit={handleLoginSubmit} className="admin-auth-form">
              <div className="form-group">
                <label htmlFor="admin-email">Email quản trị</label>
                <div className="admin-input-wrap">
                  <Mail size={16} className="admin-input-icon" aria-hidden="true" />
                  <input
                    id="admin-email"
                    type="email"
                    className="form-control admin-input-field"
                    required
                    autoComplete="username"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@ndtech.vn"
                  />
                </div>
              </div>

              <div className="form-group">
                <label htmlFor="admin-password">Mật khẩu</label>
                <div className="admin-input-wrap">
                  <Lock size={16} className="admin-input-icon" aria-hidden="true" />
                  <input
                    id="admin-password"
                    type={showPassword ? 'text' : 'password'}
                    className="form-control admin-input-field admin-input-has-toggle"
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Nhập mật khẩu quản trị"
                  />
                  <button
                    type="button"
                    className="admin-pw-toggle"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                className="btn admin-auth-submit"
                disabled={submitting}
              >
                {submitting ? (
                  <>
                    <Loader2 size={16} className="admin-spin" />
                    <span>Đang xác thực...</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck size={17} />
                    <span>Đăng nhập Quản trị</span>
                  </>
                )}
              </button>
            </form>

            <div className="admin-auth-foot">
              <a href="/" className="admin-back-link" onClick={handleBackToStore}>
                <ArrowLeft size={14} />
                <span>Quay lại cửa hàng NDTech</span>
              </a>
            </div>
          </div>

          <p className="admin-auth-copyright">© 2027 NDTech · Hệ thống điều hành nội bộ</p>
        </div>

        {toast && (
          <div className={`toast ${toast.isError ? 'error' : ''}`}>{toast.message}</div>
        )}
      </div>
    );
  }

  return (
    <div className="admin-portal-shell admin-workspace-bg">
      <header className="admin-header">
        <div className="container admin-header-inner">
          <div className="admin-header-brand">
            <span className="brand-mark brand-mark-dark" aria-hidden="true">
              <span className="brand-mark-dot" />
            </span>
            <span className="admin-header-wordmark">
              ND<span className="admin-header-wordmark-light">Tech</span>
            </span>
            <span className="admin-header-pill">ADMIN</span>
          </div>

          <div className="admin-header-right">
            <div className="admin-account-info" title={adminUser.email}>
              <span className="admin-account-avatar" aria-hidden="true">
                {(adminUser.full_name || adminUser.email || 'A').charAt(0).toUpperCase()}
              </span>
              <div className="admin-account-meta">
                <strong>{adminUser.full_name || 'Quản trị viên'}</strong>
                <span>{adminUser.email}</span>
              </div>
            </div>

            <a
              href="/"
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-sm admin-header-link"
              title="Mở trang cửa hàng trong tab mới"
            >
              <ExternalLink size={14} />
              <span>Cửa hàng</span>
            </a>

            <button
              type="button"
              className="btn btn-sm admin-header-logout"
              onClick={handleLogout}
              title="Đăng xuất cổng quản trị"
            >
              <LogOut size={14} />
              <span>Đăng xuất</span>
            </button>
          </div>
        </div>
      </header>

      <main className="admin-portal-main">
        <AdminDashboard
          categories={categories}
          onDataChanged={() => {}}
          showToast={showToast}
        />
      </main>

      {toast && (
        <div className={`toast ${toast.isError ? 'error' : ''}`}>{toast.message}</div>
      )}
    </div>
  );
}
