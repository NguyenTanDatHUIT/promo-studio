# ScreenshotShowcase

- **Mục đích:** Hiển thị ảnh chụp trang web/ứng dụng trong khung `browser`, `phone`, hoặc `none` với cuộn nhẹ và vùng nhấn mạnh.
- **Khi nào dùng:** Khi có ảnh chụp màn hình từ bước nhập URL hoặc ảnh giao diện người dùng tải lên.
- **Slots & Giới hạn:**
  - `assetId`: ID ảnh chụp màn hình (bắt buộc).
  - `caption` (tùy chọn): ≤ 44 ký tự (grapheme).
  - `device`: `'browser' | 'phone' | 'none'`.
  - `highlight` (tùy chọn): `{ x, y, w, h }` trong khoảng `0..1`.
