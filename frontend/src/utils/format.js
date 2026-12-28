export function formatVND(amount) {
  return new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
    maximumFractionDigits: 0,
  }).format(Number(amount || 0));
}

export function formatDots(value) {
  if (value === '' || value === null || value === undefined) return '';
  const digits = String(value).replace(/\D/g, '');
  if (!digits) return '';
  return String(Number(digits)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export function parseDots(value) {
  const digits = String(value ?? '').replace(/\D/g, '');
  if (!digits) return '';
  return Number(digits);
}

export function formatDateTime(dateStr) {
  if (!dateStr) return '';
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(dateStr));
}

export const ORDER_STATUS_MAP = {
  pending: { label: 'Chờ xác nhận', className: 'badge-amber' },
  confirmed: { label: 'Đã xác nhận', className: 'badge-blue' },
  shipping: { label: 'Đang giao hàng', className: 'badge-indigo' },
  completed: { label: 'Hoàn thành', className: 'badge-green' },
  cancelled: { label: 'Đã hủy', className: 'badge-red' },
};

export const PAYMENT_METHOD_MAP = {
  cod: 'Thanh toán khi nhận hàng (COD)',
  bank_transfer: 'Chuyển khoản ngân hàng',
  ewallet: 'Ví điện tử (MoMo / ZaloPay)',
};

export const IMAGE_PRESETS = [
  { label: 'Laptop', value: '/images/laptop.svg' },
  { label: 'Mini PC', value: '/images/minipc.svg' },
  { label: 'Tai nghe chụp tai', value: '/images/headphone.svg' },
  { label: 'Loa Bluetooth', value: '/images/speaker.svg' },
  { label: 'Tai nghe TWS', value: '/images/earbuds.svg' },
  { label: 'Bàn phím cơ', value: '/images/keyboard.svg' },
  { label: 'Chuột không dây', value: '/images/mouse.svg' },
  { label: 'Đồng hồ thông minh', value: '/images/watch.svg' },
  { label: 'Củ sạc GaN', value: '/images/charger.svg' },
  { label: 'Hub USB-C', value: '/images/hub.svg' },
  { label: 'Màn hình 4K', value: '/images/monitor.svg' },
  { label: 'Đèn treo màn hình', value: '/images/lamp.svg' },
];
