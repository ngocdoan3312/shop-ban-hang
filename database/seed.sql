-- ============================================================
-- Dữ liệu sản phẩm thực tế (Tham khảo giá & ảnh từ CellphoneS / Thế Giới Di Động)
-- AuraTech Store — 6 danh mục & 22 thiết bị chính hãng
-- ============================================================

USE shop_ban_hang;

-- 6 Danh mục chính
INSERT INTO categories (id, name, slug, description) VALUES
  (1, 'Điện thoại', 'dien-thoai', 'Smartphone chính hãng Apple, Samsung, Xiaomi, OPPO'),
  (2, 'Laptop', 'laptop', 'MacBook, Ultrabook mỏng nhẹ và Laptop Gaming hiệu năng cao'),
  (3, 'Máy tính bảng', 'may-tinh-bang', 'iPad và Tablet màn hình lớn cho học tập, giải trí'),
  (4, 'Đồng hồ thông minh', 'dong-ho-thong-minh', 'Apple Watch, Huawei Watch, đồng hồ thể thao GPS Garmin'),
  (5, 'Tai nghe & Âm thanh', 'am-thanh', 'Tai nghe chống ồn cao cấp và loa Bluetooth di động'),
  (6, 'Phụ kiện & Màn hình', 'phu-kien-man-hinh', 'Màn hình 4K chuẩn màu, chuột công thái học, bàn phím cơ')
ON DUPLICATE KEY UPDATE
  name = VALUES(name),
  slug = VALUES(slug),
  description = VALUES(description);

-- 22 Thiết bị thực tế (cost_price = Giá gốc nhập chỉ Admin thấy)
INSERT INTO products (category_id, name, slug, description, cost_price, price, original_price, stock, image_url, badge, is_featured) VALUES
  -- 1. ĐIỆN THOẠI (7 sản phẩm)
  (1, 'iPhone 16 Pro Max 256GB | Chính hãng VN/A', 'iphone-16-pro-max-256gb', 'Màn hình Super Retina XDR 6.9 inch ProMotion 120Hz, chip Apple A18 Pro mạnh mẽ, khung viền Titan, camera 48MP zoom quang 5x và nút Camera Control.', 26800000, 30490000, 34990000, 18, '/api/uploads/catalog-iphone-16-pro-max.png', 'Bán chạy', 1),
  (1, 'iPhone 16 128GB | Chính hãng VN/A', 'iphone-16-128gb', 'Chip Apple A18 hỗ trợ Apple Intelligence, màn hình OLED 6.1 inch sắc nét, camera kép 48MP xếp dọc hỗ trợ quay video không gian, cổng sạc USB-C.', 19200000, 21990000, 24990000, 24, '/api/uploads/catalog-iphone-16.webp', 'Hot', 1),
  (1, 'iPhone 15 128GB | Chính hãng VN/A', 'iphone-15-128gb', 'Thiết kế mặt lưng kính pha màu sang trọng, Dynamic Island tiện lợi, camera chính 48MP sắc nét, chip A16 Bionic mượt mà bền bỉ.', 16500000, 18990000, 20990000, 30, '/api/uploads/catalog-iphone-15.png', 'Giá tốt', 0),
  (1, 'Samsung Galaxy S25 Ultra 12GB/256GB', 'samsung-galaxy-s25-ultra-256gb', 'Chip Snapdragon 8 Elite for Galaxy, bút S Pen tích hợp, camera chính 200MP + Galaxy AI toàn diện, khung viền Titan cao cấp và màn hình Dynamic AMOLED 2X 6.9 inch.', 21800000, 25490000, 33990000, 16, '/api/uploads/catalog-galaxy-s25-ultra.png', 'Giảm sâu', 1),
  (1, 'Samsung Galaxy S25 12GB/256GB', 'samsung-galaxy-s25-256gb', 'Thiết kế nhỏ gọn cầm nắm thoải mái, màn hình 6.2 inch 120Hz siêu sáng, chip Snapdragon 8 Elite mạnh mẽ cùng bộ tính năng Galaxy AI thông minh.', 16900000, 19990000, 22990000, 22, '/api/uploads/catalog-galaxy-s25.png', 'Mới', 0),
  (1, 'Xiaomi 15 5G 12GB/256GB', 'xiaomi-15-5g-256gb', 'Hợp tác ống kính Leica Summilux chuyên nghiệp, chip Snapdragon 8 Elite, màn hình AMOLED LTPO 120Hz viền siêu mỏng, sạc nhanh 90W.', 15800000, 18990000, 22990000, 20, '/api/uploads/catalog-xiaomi-15.png', 'Camera Leica', 1),
  (1, 'OPPO Find X8 5G 16GB/512GB', 'oppo-find-x8-5g-512gb', 'Cụm 3 camera 50MP tinh chỉnh bởi Hasselblad, chip Dimensity 9400, RAM 16GB / ROM 512GB cực lớn, pin Silicon-Carbon 5630mAh sạc nhanh 80W.', 16400000, 19490000, 22990000, 14, '/api/uploads/catalog-oppo-find-x8.png', 'RAM 16GB', 0),

  -- 2. LAPTOP (5 sản phẩm)
  (2, 'MacBook Pro 14 inch M4 16GB/512GB', 'macbook-pro-14-m4-16gb-512gb', 'Chip Apple M4 10 nhân CPU / 10 nhân GPU, màn hình Liquid Retina XDR 120Hz siêu nét, 3 cổng Thunderbolt 4, HDMI, khe thẻ SD và pin lên tới 24 giờ.', 35500000, 39990000, 41990000, 10, '/api/uploads/catalog-macbook-pro-14-m4.png', 'Flagship', 1),
  (2, 'MacBook Air M3 13 inch 16GB/256GB', 'macbook-air-m3-13-16gb-256gb', 'Thiết kế siêu mỏng nhẹ 1.24kg không quạt tản nhiệt êm ái, chip Apple M3 kèm sẵn 16GB RAM mặc định, hỗ trợ xuất 2 màn hình rời, pin 18 giờ.', 21600000, 24990000, 27990000, 18, '/api/uploads/catalog-macbook-air-m3.png', 'Bán chạy', 1),
  (2, 'MacBook Air M2 13 inch 16GB/256GB', 'macbook-air-m2-13-16gb-256gb', 'Lựa chọn quốc dân cho sinh viên & văn phòng: chip Apple M2, nâng cấp sẵn 16GB RAM đa nhiệm mượt mà, màn hình Liquid Retina 13.6 inch, sạc MagSafe 3.', 16800000, 19490000, 22990000, 25, '/api/uploads/catalog-macbook-air-m2.png', 'Giá tốt', 0),
  (2, 'Laptop ASUS Zenbook 14 OLED UX3405MA', 'asus-zenbook-14-oled-ux3405ma', 'Màn hình Lumina OLED 3K 120Hz chuẩn màu 100% DCI-P3, vi xử lý Intel Core Ultra tích hợp AI NPU, RAM 16GB, SSD 512GB, vỏ kim loại chỉ 1.2kg.', 21500000, 25490000, 28990000, 12, '/api/uploads/catalog-asus-zenbook-14.png', 'OLED 3K', 1),
  (2, 'Laptop Gaming Lenovo LOQ 15IAX9 RTX', 'lenovo-loq-15iax9-rtx', 'Hiệu năng chiến game & đồ họa mượt mà với Intel Core i5 HX, card rời NVIDIA GeForce RTX, màn hình 15.6 inch FHD 144Hz 100% sRGB, tản nhiệt buồng tối ưu.', 17800000, 20990000, 23990000, 15, '/api/uploads/catalog-lenovo-loq-15.png', 'Gaming', 0),

  -- 3. MÁY TÍNH BẢNG (2 sản phẩm)
  (3, 'iPad Air 6 M2 11 inch WiFi 128GB', 'ipad-air-6-m2-11-inch-128gb', 'Sức mạnh chip Apple M2 trong thân máy mỏng nhẹ, màn hình Liquid Retina 11 inch chống chói, camera trước đặt ngang, hỗ trợ Apple Pencil Pro.', 13400000, 15490000, 16990000, 20, '/api/uploads/catalog-ipad-air-6.jpg', 'Bán chạy', 1),
  (3, 'Xiaomi Pad 7 8GB/128GB Màn hình 3.2K', 'xiaomi-pad-7-128gb', 'Màn hình 11.2 inch độ phân giải 3.2K tần số quét 144Hz siêu mượt, 4 loa Dolby Atmos sống động, chip Snapdragon 7+ Gen 3, pin 8850mAh sạc nhanh 45W.', 7900000, 9490000, 10490000, 26, '/api/uploads/catalog-xiaomi-pad-7.png', 'Mới', 0),

  -- 4. ĐỒNG HỒ THÔNG MINH (3 sản phẩm)
  (4, 'Apple Watch Series 10 42mm Viền Nhôm GPS', 'apple-watch-series-10-42mm', 'Màn hình OLED góc nhìn rộng lớn nhất và thân máy mỏng nhất từ trước đến nay, cảm biến nhiệt độ & nhịp tim ECG, phát hiện ngưng thở khi ngủ, sạc nhanh 80% trong 30 phút.', 8900000, 10490000, 11490000, 22, '/api/uploads/catalog-apple-watch-s10.png', 'Mới', 1),
  (4, 'Đồng hồ thông minh Huawei Watch GT 5', 'huawei-watch-gt-5', 'Thiết kế viền thép góc cạnh cao cấp, hệ thống cảm biến TruSense đo sức khỏe chuẩn xác, định vị Sunflower chính xác, thời lượng pin ấn tượng lên tới 14 ngày.', 3850000, 4990000, 5490000, 30, '/api/uploads/catalog-huawei-watch-gt5.png', 'Pin 14 ngày', 0),
  (4, 'Đồng hồ thể thao Garmin Forerunner 165', 'garmin-forerunner-165', 'Chuyên dụng cho chạy bộ với màn hình AMOLED sắc nét, GPS đa vệ tinh, gợi ý bài tập thích ứng hàng ngày Garmin Coach, đo chỉ số Body Battery và nhịp tim liên tục.', 4450000, 5690000, 6690000, 18, '/api/uploads/catalog-garmin-165.png', 'Chạy bộ', 0),

  -- 5. TAI NGHE & ÂM THANH (2 sản phẩm)
  (5, 'Tai nghe chụp tai chống ồn Sony WH-1000XM5', 'sony-wh-1000xm5', 'Chống ồn chủ động đầu bảng với 8 micro và bộ xử lý kép V1 + QN1, chuẩn Hi-Res Audio LDAC, đệm tai da mềm nhẹ đeo cả ngày, thời lượng pin 30 giờ.', 4950000, 6290000, 9490000, 24, '/api/uploads/catalog-sony-xm5.webp', 'Giảm 34%', 1),
  (5, 'Loa Bluetooth JBL Charge 5 Chính hãng', 'jbl-charge-5', 'Âm thanh JBL Original Pro Sound công suất 40W bùng nổ, chuẩn kháng nước & bụi IP67 đi biển/dã ngoại, pin nghe nhạc 20 giờ kiêm sạc dự phòng cho điện thoại.', 2650000, 3490000, 3990000, 34, '/api/uploads/catalog-jbl-charge-5.png', 'Chống nước', 0),

  -- 6. PHỤ KIỆN & MÀN HÌNH (3 sản phẩm)
  (6, 'Màn hình Dell UltraSharp U2723QE 27 inch 4K', 'dell-ultrasharp-u2723qe-27-4k', 'Tấm nền IPS Black độ tương phản 2000:1 sâu vượt trội, độ phân giải 4K UHD chuẩn màu 98% DCI-P3, tích hợp Hub USB-C cấp nguồn 90W và cổng mạng LAN RJ45.', 11200000, 13490000, 15490000, 9, '/api/uploads/catalog-dell-u2723qe.jpg', 'Đồ họa 4K', 1),
  (6, 'Chuột không dây Logitech MX Master 3S', 'logitech-mx-master-3s', 'Chuột văn phòng/lập trình đỉnh cao: cảm biến Darkfield 8000 DPI di mượt trên mặt kính, phím Quiet Click giảm 90% tiếng ồn, con lăn điện từ MagSpeed cuộn 1000 dòng/giây.', 1650000, 2190000, 2790000, 42, '/api/uploads/catalog-logitech-mx-master-3s.png', 'Bán chạy', 1),
  (6, 'Bàn phím cơ Akko 3087 RF Black On White', 'akko-3087-rf-black-on-white', 'Layout TKL 87 phím gọn gàng, kết nối không dây 2.4GHz độ trễ thấp + dây USB-C, keycap PBT Double-shot bền màu không bóng, switch Akko Cream gõ cực êm.', 790000, 1090000, 1490000, 48, '/api/uploads/catalog-akko-3087.png', 'Cơ không dây', 0)
ON DUPLICATE KEY UPDATE
  category_id = VALUES(category_id),
  name = VALUES(name),
  description = VALUES(description),
  cost_price = VALUES(cost_price),
  price = VALUES(price),
  original_price = VALUES(original_price),
  stock = VALUES(stock),
  image_url = VALUES(image_url),
  badge = VALUES(badge),
  is_featured = VALUES(is_featured);
