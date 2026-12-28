import React, { useEffect, useState } from 'react';
import { Package } from 'lucide-react';
import { api } from '../api';
import { formatVND, formatDateTime, ORDER_STATUS_MAP, PAYMENT_METHOD_MAP } from '../utils/format';

export default function MyOrdersView() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .getMyOrders()
      .then((res) => setOrders(res.orders || []))
      .catch(() => setOrders([]))
      .finally(() => setLoading(false));
  }, []);

  return (
    <section className="container page-section">
      <div className="section-header">
        <h1>Đơn hàng của tôi</h1>
      </div>

      {loading ? (
        <div className="empty-state">Đang tải danh sách đơn hàng...</div>
      ) : orders.length === 0 ? (
        <div className="card-box empty-state">
          <Package size={44} style={{ margin: '0 auto 10px', opacity: 0.35 }} />
          <p style={{ margin: 0, fontWeight: 600, color: 'var(--text)' }}>Bạn chưa có đơn hàng nào</p>
        </div>
      ) : (
        orders.map((order) => {
          const statusInfo = ORDER_STATUS_MAP[order.status] || { label: order.status, className: 'badge-blue' };
          return (
            <div key={order.id} className="order-card">
              <div className="order-card-head">
                <div>
                  <strong style={{ fontSize: '1rem' }}>Mã đơn: {order.order_code}</strong>
                  <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                    Ngày đặt: {formatDateTime(order.created_at)} · {PAYMENT_METHOD_MAP[order.payment_method] || order.payment_method}
                  </div>
                </div>
                <span className={`badge ${statusInfo.className}`}>{statusInfo.label}</span>
              </div>

              <div style={{ marginBottom: 12 }}>
                {(order.items || []).map((item) => (
                  <div
                    key={item.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '6px 0',
                      fontSize: '0.92rem',
                    }}
                  >
                    <span>
                      {item.product_name} <span style={{ color: 'var(--text-muted)' }}>× {item.quantity}</span>
                    </span>
                    <strong>{formatVND(item.subtotal)}</strong>
                  </div>
                ))}
              </div>

              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                  paddingTop: 10,
                  borderTop: '1px solid var(--surface-alt)',
                }}
              >
                <span style={{ fontSize: '0.86rem', color: 'var(--text-muted)' }}>
                  Giao đến: {order.shipping_address} ({order.customer_phone})
                </span>
                <span style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--primary)' }}>
                  Tổng: {formatVND(order.total_amount)}
                </span>
              </div>
            </div>
          );
        })
      )}
    </section>
  );
}
