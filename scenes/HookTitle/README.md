# HookTitle

- **Mục đích:** Mở đầu gây chú ý trong 2–4 giây đầu.
- **Khi nào dùng:** Luôn là cảnh đầu tiên của video.
- **Slots & Giới hạn:**
  - `headline`: ≤ 48 ký tự (grapheme), ≤ 8 từ.
  - `kicker` (tùy chọn): ≤ 28 ký tự.
  - `emphasisWords` (tùy chọn): tối đa 4 từ nhấn mạnh.
  - `assetId` (tùy chọn): ảnh nền mờ dưới lớp phủ tương phản theme.
  - `productAssetId` / `productAssetIds` (tùy chọn): ảnh sản phẩm chính (hỗ trợ nhiều ảnh chuyển mờ chéo).
  - `productPlacement` (tùy chọn): `'hero' | 'side' | 'inset' | 'backdrop'` (mặc định `'hero'`).
  - `productFit` (tùy chọn): `'auto' | 'cutout' | 'photo'`.
