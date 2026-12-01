# ProblemPain

- **Mục đích:** Gợi sự đồng cảm nhẹ nhàng với 1–3 vấn đề thực tế của người xem.
- **Khi nào dùng:** Sau cảnh mở đầu trước khi giới thiệu sản phẩm.
- **Slots & Giới hạn:**
  - `title`: ≤ 40 ký tự (grapheme).
  - `points`: 1–3 mục, mỗi mục ≤ 36 ký tự.
  - `icons` (tùy chọn): tên icon trong `_shared/icons.js`.
  - `productAssetId` / `productAssetIds` (tùy chọn): ảnh sản phẩm hiển thị ở góc giải pháp (`inset`/`side`) hoặc nền mờ (`backdrop`).
  - `productPlacement` (tùy chọn): `'inset' | 'side' | 'hero' | 'backdrop'` (mặc định `'inset'`).
  - `productFit` (tùy chọn): `'auto' | 'cutout' | 'photo'`.
