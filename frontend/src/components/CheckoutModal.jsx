import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { X, CheckCircle2, Ticket, Tag, Sparkles } from 'lucide-react';
import { api } from '../api';
import { formatVND } from '../utils/format';

const PHONE_REGEX = /^[0-9+\-\s().]{8,16}$/;

function getVoucherChipLabel(v) {
  if (!v) return '';
  const val = Number(v.discount_value || 0);
  if (v.discount_type === 'percent' && val > 0) return `−${val}%`;
  if (val >= 1000) return `−${Math.round(val / 1000)}K`;
  return v.short_label || v.title || v.label || 'Lì xì';
}

export default function CheckoutModal({
  open,
  items,
  user,
  onClose,
  onRequireAuth,
  onOrderSuccess,
  activeVoucherCode,
  onVoucherApplied,
  availableVouchers = [],
}) {
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [shippingAddress, setShippingAddress] = useState('');
  const [note, setNote] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('cod');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [createdOrder, setCreatedOrder] = useState(null);

  const [voucherInput, setVoucherInput] = useState('');
  const [appliedVoucher, setAppliedVoucher] = useState(null);
  const [discountAmount, setDiscountAmount] = useState(0);
  const [voucherLoading, setVoucherLoading] = useState(false);
  const [voucherError, setVoucherError] = useState('');

  const reqSeqRef = useRef(0);

  const subtotal = useMemo(
    () => items.reduce((s, i) => s + Number(i.price) * Number(i.quantity), 0),
    [items]
  );

  const validateCode = useCallback(
    async (rawCode, currentSubtotal, syncParent = false) => {
      const code = String(rawCode || '').trim().toUpperCase();
      if (!code) {
        setVoucherError('Vui lòng nhập mã lì xì hoặc voucher.');
        return;
      }
      if (currentSubtotal <= 0) {
        setVoucherError('Giỏ hàng đang trống nên chưa thể áp dụng mã.');
        return;
      }

      const seq = ++reqSeqRef.current;
      setVoucherLoading(true);
      setVoucherError('');
      try {
        const res = await api.validateVoucher(code, currentSubtotal);
        if (seq !== reqSeqRef.current) return;

        if (res.valid === false) {
          setAppliedVoucher(null);
          setDiscountAmount(0);
          setVoucherError(res.message || 'Mã giảm giá không hợp lệ cho đơn hàng này.');
          return;
        }

        const voucherObj = res.voucher || { code, title: res.title || res.message };
        const disc = Math.max(0, Math.min(currentSubtotal, Number(res.discount_amount || 0)));

        setVoucherInput(voucherObj.code || code);
        setAppliedVoucher({ ...voucherObj, code: voucherObj.code || code });
        setDiscountAmount(disc);
        setVoucherError('');
        if (syncParent) onVoucherApplied?.(voucherObj.code || code);
      } catch (err) {
        if (seq !== reqSeqRef.current) return;
        setAppliedVoucher(null);
        setDiscountAmount(0);
        setVoucherError(err.message || 'Không thể áp dụng mã giảm giá này.');
      } finally {
        if (seq === reqSeqRef.current) setVoucherLoading(false);
      }
    },
    [onVoucherApplied]
  );

  const prevOpenRef = useRef(false);
  useEffect(() => {
    const justOpened = open && !prevOpenRef.current;
    prevOpenRef.current = open;
    if (!justOpened) return;

    setError('');
    setCreatedOrder(null);
    setPaymentMethod('cod');
    setCustomerName(user?.full_name || '');
    setCustomerPhone(user?.phone || '');
    setShippingAddress(user?.address || '');
    setNote('');
    setVoucherError('');
    setAppliedVoucher(null);
    setDiscountAmount(0);
    setVoucherInput(activeVoucherCode || '');

    if (activeVoucherCode && subtotal > 0) {
      validateCode(activeVoucherCode, subtotal, false);
    }
  }, [open, user, activeVoucherCode, subtotal, validateCode]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !loading) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, loading, onClose]);

  if (!open) return null;

  const finalTotal = Math.max(0, subtotal - discountAmount);

  function handleSafeClose() {
    if (loading) return;
    onClose();
  }

  function handleRemoveVoucher() {
    reqSeqRef.current += 1;
    setAppliedVoucher(null);
    setDiscountAmount(0);
    setVoucherInput('');
    setVoucherError('');
    onVoucherApplied?.('');
  }

  function handlePickChip(code) {
    setVoucherInput(code);
    validateCode(code, subtotal, true);
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    if (!user) {
      onClose();
      onRequireAuth?.();
      return;
    }

    if (items.length === 0) {
      setError('Giỏ hàng đang trống. Vui lòng thêm sản phẩm trước khi đặt hàng.');
      return;
    }

    const trimmedName = customerName.trim();
    const trimmedPhone = customerPhone.trim();
    const trimmedAddress = shippingAddress.trim();
    const trimmedNote = note.trim();

    if (!trimmedName) {
      setError('Vui lòng nhập họ và tên người nhận.');
      return;
    }
    if (!PHONE_REGEX.test(trimmedPhone)) {
      setError('Số điện thoại không hợp lệ (8–16 ký tự số).');
      return;
    }
    if (!trimmedAddress) {
      setError('Vui lòng nhập địa chỉ giao hàng đầy đủ.');
      return;
    }

    setLoading(true);
    try {
      const payload = {
        customer_name: trimmedName,
        customer_phone: trimmedPhone,
        shipping_address: trimmedAddress,
        note: trimmedNote,
        payment_method: paymentMethod,
        items: items.map((i) => ({ product_id: i.product_id, quantity: i.quantity })),
        ...(appliedVoucher?.code ? { voucher_code: appliedVoucher.code } : {}),
      };
      const data = await api.createOrder(payload);
      setCreatedOrder(data.order);
      onOrderSuccess(data.order);
    } catch (err) {
      setError(err.message || 'Không thể tạo đơn hàng lúc này.');
    } finally {
      setLoading(false);
    }
  }

  const orderDiscount = Number(createdOrder?.discount_amount || 0);
  const orderVoucherCode = createdOrder?.voucher_code || appliedVoucher?.code || '';

  return (
    <div className="overlay" onClick={handleSafeClose}>
      <div
        className="modal checkout-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="checkout-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id="checkout-modal-title">
            {createdOrder ? 'Đặt hàng thành công' : 'Thanh toán đơn hàng'}
          </h2>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={handleSafeClose}
            disabled={loading}
            aria-label="Đóng thanh toán"
          >
            <X size={20} />
          </button>
        </div>

        <div className="modal-body">
          {createdOrder ? (
            <div className="checkout-success">
              <CheckCircle2 size={54} color="#15803d" style={{ margin: '0 auto 12px' }} />
              <h3>Cảm ơn bạn đã đặt hàng!</h3>
              <p className="checkout-success-sub">
                Mã đơn hàng của bạn là <strong>{createdOrder.order_code}</strong>. Tổng thanh toán:{' '}
                <strong className="text-lacquer">{formatVND(createdOrder.total_amount)}</strong>.
              </p>

              {orderDiscount > 0 && (
                <div className="checkout-saved-pill">
                  <Sparkles size={15} />
                  <span>
                    Bạn đã tiết kiệm <strong>{formatVND(orderDiscount)}</strong>
                    {orderVoucherCode ? ` với mã ${orderVoucherCode}` : ''}
                  </span>
                </div>
              )}

              <button type="button" className="btn btn-primary" onClick={onClose}>
                Tiếp tục mua sắm
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} noValidate>
              {error && <div className="alert-error">{error}</div>}

              <div className="form-grid">
                <div className="form-group">
                  <label htmlFor="checkout-name">Họ và tên người nhận *</label>
                  <input
                    id="checkout-name"
                    className="form-control"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Nguyễn Văn A"
                    disabled={loading}
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="checkout-phone">Số điện thoại *</label>
                  <input
                    id="checkout-phone"
                    className="form-control"
                    required
                    type="tel"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="0901234567"
                    disabled={loading}
                  />
                </div>
              </div>

              <div className="form-group">
                <label htmlFor="checkout-address">Địa chỉ giao hàng *</label>
                <input
                  id="checkout-address"
                  className="form-control"
                  required
                  value={shippingAddress}
                  onChange={(e) => setShippingAddress(e.target.value)}
                  placeholder="Số nhà, đường, phường/xã, quận/huyện, tỉnh/thành phố"
                  disabled={loading}
                />
              </div>

              <div className="form-grid">
                <div className="form-group">
                  <label htmlFor="checkout-payment">Phương thức thanh toán</label>
                  <select
                    id="checkout-payment"
                    className="form-control"
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    disabled={loading}
                  >
                    <option value="cod">Thanh toán khi nhận hàng (COD)</option>
                    <option value="bank_transfer">Chuyển khoản ngân hàng</option>
                    <option value="ewallet">Ví điện tử (MoMo / ZaloPay)</option>
                  </select>
                </div>
                <div className="form-group">
                  <label htmlFor="checkout-note">Ghi chú đơn hàng</label>
                  <input
                    id="checkout-note"
                    className="form-control"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Giao giờ hành chính..."
                    disabled={loading}
                  />
                </div>
              </div>

              {/* KHU VỰC MÃ LÌ XÌ / VOUCHER TẾT */}
              <div className="checkout-voucher-box">
                <div className="checkout-voucher-head">
                  <Ticket size={15} />
                  <span>Mã Lì Xì / Voucher Tết 2027</span>
                </div>

                <div className="checkout-voucher-row">
                  <input
                    type="text"
                    className="form-control checkout-voucher-input"
                    value={voucherInput}
                    onChange={(e) => setVoucherInput(e.target.value.toUpperCase())}
                    placeholder="Nhập mã ví dụ NDTET2027..."
                    disabled={loading || voucherLoading}
                  />
                  {appliedVoucher ? (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm checkout-voucher-btn"
                      onClick={handleRemoveVoucher}
                      disabled={loading}
                    >
                      Gỡ mã
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-sm checkout-voucher-apply"
                      onClick={() => validateCode(voucherInput, subtotal, true)}
                      disabled={loading || voucherLoading || !voucherInput.trim()}
                    >
                      {voucherLoading ? 'Đang kiểm tra...' : 'Áp dụng'}
                    </button>
                  )}
                </div>

                {voucherError && <div className="checkout-voucher-msg error">{voucherError}</div>}
                {appliedVoucher && !voucherError && (
                  <div className="checkout-voucher-msg success">
                    Đã áp dụng mã <strong>{appliedVoucher.code}</strong> — tiết kiệm{' '}
                    <strong>{formatVND(discountAmount)}</strong>!
                  </div>
                )}

                {availableVouchers.length > 0 && (
                  <div className="checkout-voucher-chips">
                    {availableVouchers.map((v) => {
                      const isSelected = appliedVoucher?.code === v.code;
                      return (
                        <button
                          key={v.code}
                          type="button"
                          className={`voucher-quick-chip ${isSelected ? 'active' : ''}`}
                          onClick={() => handlePickChip(v.code)}
                          disabled={loading || voucherLoading}
                          title={v.title || v.label || v.description || v.code}
                        >
                          <Tag size={12} />
                          <span>{v.code}</span>
                          <em>{getVoucherChipLabel(v)}</em>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="checkout-summary-box">
                <div className="checkout-summary-title">
                  Tóm tắt đơn hàng ({items.length} mặt hàng)
                </div>

                {items.map((item) => (
                  <div key={item.product_id} className="checkout-summary-item">
                    <span>
                      {item.name} × {item.quantity}
                    </span>
                    <strong>{formatVND(item.price * item.quantity)}</strong>
                  </div>
                ))}

                <div className="checkout-summary-divider" />

                <div className="checkout-summary-meta">
                  <span>Tạm tính</span>
                  <span>{formatVND(subtotal)}</span>
                </div>

                {appliedVoucher && discountAmount > 0 && (
                  <div className="checkout-summary-meta discount">
                    <span>Lì xì Tết ({appliedVoucher.code})</span>
                    <strong>−{formatVND(discountAmount)}</strong>
                  </div>
                )}

                <div className="checkout-summary-meta">
                  <span>Phí vận chuyển</span>
                  <span className="text-success">Miễn phí</span>
                </div>

                <div className="checkout-summary-total">
                  <span>Tổng thanh toán</span>
                  <span>{formatVND(finalTotal)}</span>
                </div>
              </div>

              <button
                type="submit"
                className="btn btn-primary"
                style={{ width: '100%', height: 46 }}
                disabled={loading || items.length === 0}
              >
                {loading
                  ? 'Đang xử lý đơn hàng...'
                  : `Xác nhận đặt hàng (${formatVND(finalTotal)})`}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
