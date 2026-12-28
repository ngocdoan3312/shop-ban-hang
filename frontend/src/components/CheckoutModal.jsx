import React, { useState, useEffect } from 'react';
import { X, CheckCircle2 } from 'lucide-react';
import { api } from '../api';
import { formatVND } from '../utils/format';

export default function CheckoutModal({ open, items, user, onClose, onOrderSuccess }) {
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [shippingAddress, setShippingAddress] = useState('');
  const [note, setNote] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('cod');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [createdOrder, setCreatedOrder] = useState(null);

  useEffect(() => {
    if (open) {
      setError('');
      setCreatedOrder(null);
      setCustomerName(user?.full_name || '');
      setCustomerPhone(user?.phone || '');
      setShippingAddress(user?.address || '');
      setNote('');
    }
  }, [open, user]);

  if (!open) return null;

  const total = items.reduce((s, i) => s + Number(i.price) * Number(i.quantity), 0);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await api.createOrder({
        customer_name: customerName,
        customer_phone: customerPhone,
        shipping_address: shippingAddress,
        note,
        payment_method: paymentMethod,
        items: items.map((i) => ({ product_id: i.product_id, quantity: i.quantity })),
      });
      setCreatedOrder(data.order);
      onOrderSuccess(data.order);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>{createdOrder ? 'Đặt hàng thành công' : 'Thanh toán đơn hàng'}</h2>
          <button className="btn btn-ghost btn-icon" onClick={onClose}>
            <X size={20} />
          </button>
        </div>

        <div className="modal-body">
          {createdOrder ? (
            <div style={{ textAlign: 'center', padding: '18px 8px' }}>
              <CheckCircle2 size={54} color="#16a34a" style={{ margin: '0 auto 12px' }} />
              <h3 style={{ margin: '0 0 8px' }}>Cảm ơn bạn đã đặt hàng!</h3>
              <p style={{ margin: '0 0 18px', color: 'var(--text-muted)' }}>
                Mã đơn hàng của bạn là <strong style={{ color: 'var(--text)' }}>{createdOrder.order_code}</strong>.
                Tổng tiền: <strong style={{ color: 'var(--primary)' }}>{formatVND(createdOrder.total_amount)}</strong>.
              </p>
              <button className="btn btn-primary" onClick={onClose}>
                Tiếp tục mua sắm
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit}>
              {error && <div className="alert-error">{error}</div>}

              <div className="form-grid">
                <div className="form-group">
                  <label>Họ và tên người nhận *</label>
                  <input
                    className="form-control"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="Nguyễn Văn A"
                  />
                </div>
                <div className="form-group">
                  <label>Số điện thoại *</label>
                  <input
                    className="form-control"
                    required
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    placeholder="0901234567"
                  />
                </div>
              </div>

              <div className="form-group">
                <label>Địa chỉ giao hàng *</label>
                <input
                  className="form-control"
                  required
                  value={shippingAddress}
                  onChange={(e) => setShippingAddress(e.target.value)}
                  placeholder="Số nhà, đường, phường/xã, quận/huyện, tỉnh/thành phố"
                />
              </div>

              <div className="form-grid">
                <div className="form-group">
                  <label>Phương thức thanh toán</label>
                  <select
                    className="form-control"
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                  >
                    <option value="cod">Thanh toán khi nhận hàng (COD)</option>
                    <option value="bank_transfer">Chuyển khoản ngân hàng</option>
                    <option value="ewallet">Ví điện tử (MoMo / ZaloPay)</option>
                  </select>
                </div>
                <div className="form-group">
                  <label>Ghi chú đơn hàng</label>
                  <input
                    className="form-control"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="Giao giờ hành chính..."
                  />
                </div>
              </div>

              <div
                style={{
                  background: 'var(--bg)',
                  border: '1px solid var(--border)',
                  borderRadius: 12,
                  padding: 14,
                  marginBottom: 18,
                }}
              >
                <div style={{ fontWeight: 700, marginBottom: 8, fontSize: '0.92rem' }}>
                  Tóm tắt đơn hàng ({items.length} mặt hàng)
                </div>
                {items.map((item) => (
                  <div
                    key={item.product_id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontSize: '0.88rem',
                      padding: '4px 0',
                    }}
                  >
                    <span>
                      {item.name} × {item.quantity}
                    </span>
                    <strong>{formatVND(item.price * item.quantity)}</strong>
                  </div>
                ))}
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    borderTop: '1px solid var(--border)',
                    marginTop: 10,
                    paddingTop: 10,
                    fontSize: '1.05rem',
                    fontWeight: 800,
                  }}
                >
                  <span>Tổng cộng</span>
                  <span style={{ color: 'var(--primary)' }}>{formatVND(total)}</span>
                </div>
              </div>

              <button className="btn btn-primary" style={{ width: '100%' }} disabled={loading}>
                {loading ? 'Đang xử lý đơn hàng...' : `Xác nhận đặt hàng (${formatVND(total)})`}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
