# AuraTech Store — Web Bán Hàng Fullstack (React + Node.js + MySQL)

Dự án web bán hàng hoàn chỉnh gồm **Frontend (React + Vite)**, **Backend (Node.js + Express)** và **Database (MySQL)**.

## Cấu trúc thư mục

```text
shop-ban-hang/
├── database/
│   ├── schema.sql          # Cấu trúc 6 bảng MySQL (users, categories, products, cart_items, orders, order_items)
│   └── seed.sql            # Dữ liệu danh mục & 12 sản phẩm mẫu
├── backend/
│   ├── .env                # Cấu hình kết nối MySQL & JWT
│   ├── .env.example
│   ├── package.json
│   └── src/
│       ├── config/db.js
│       ├── middleware/auth.js
│       ├── routes/         # auth, categories, products, cart, orders
│       ├── scripts/initDb.js
│       ├── app.js
│       └── server.js
└── frontend/
    ├── public/images/      # Hình minh họa SVG cho sản phẩm
    ├── src/
    │   ├── components/     # Navbar, ProductCard, CartDrawer, CheckoutModal, AuthModal, MyOrdersView, AdminDashboard
    │   ├── utils/format.js
    │   ├── api.js
    │   ├── App.jsx
    │   └── index.css
    ├── vite.config.js
    └── package.json
```

## Hướng dẫn cài đặt & chạy dự án

### Bước 1: Cấu hình MySQL
Mở file `backend/.env` và điền thông tin tài khoản MySQL trên máy bạn (nếu `root` có mật khẩu):
```env
PORT=5000
DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=mat_khau_mysql_cua_ban
DB_NAME=shop_ban_hang
JWT_SECRET=auratech_super_secret_jwt_key_2026
CLIENT_URL=http://localhost:5173
```

### Bước 2: Khởi tạo Database MySQL + Dữ liệu mẫu
Mở terminal tại thư mục `backend`:
```bash
cd backend
npm install
npm run db:init
```
Lệnh `npm run db:init` sẽ tự động tạo database `shop_ban_hang`, tạo toàn bộ bảng từ `database/schema.sql`, thêm dữ liệu sản phẩm mẫu và tạo sẵn 2 tài khoản dùng thử:
- **Admin:** `admin@auratech.vn` / `Admin@123`
- **Khách hàng:** `khach@auratech.vn` / `Khach@123`

*(Bạn cũng có thể import thủ công `database/schema.sql` và `database/seed.sql` bằng MySQL Workbench.)*

### Bước 3: Chạy Backend (Node.js)
```bash
cd backend
npm run dev
```
Backend chạy tại: `http://localhost:5000` (kiểm tra kết nối DB tại `http://localhost:5000/api/health`).

### Bước 4: Chạy Frontend (React + Vite)
Mở thêm 1 terminal mới tại thư mục `frontend`:
```bash
cd frontend
npm install
npm run dev
```
Truy cập website tại: `http://localhost:5173`

## Tính năng chính
- **Khách hàng:** Xem sản phẩm, tìm kiếm, lọc theo danh mục, sắp xếp theo giá/tên, xem chi tiết sản phẩm, giỏ hàng (lưu localStorage khi chưa đăng nhập và tự động đồng bộ MySQL khi đăng nhập), đặt hàng (tự động trừ tồn kho trong transaction MySQL), xem lịch sử đơn hàng.
- **Quản trị viên (Admin):** Thống kê doanh thu & đơn hàng, thêm/sửa/xóa sản phẩm, xem và cập nhật trạng thái đơn hàng (`Chờ xác nhận` → `Đã xác nhận` → `Đang giao` → `Hoàn thành` / `Đã hủy`).
