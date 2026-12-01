# FeatureTriplet

- **Mục đích:** Trình bày 2–3 tính năng hoặc lợi ích nổi bật nhất kèm icon.
- **Khi nào dùng:** Sau ProductHero để chứng minh giá trị cốt lõi.
- **Slots & Giới hạn:**
  - `title` (tùy chọn): ≤ 32 ký tự (grapheme).
  - `items`: 2–3 mục, mỗi mục gồm `label` (≤ 24 ký tự), `detail` (tùy chọn, ≤ 40 ký tự), `icon`.
  - `productAssetId` / `productAssetIds` (tùy chọn): ảnh sản phẩm đặt cùng các thẻ tính năng.
  - `productPlacement` (tùy chọn): `'hero' | 'side' | 'inset' | 'backdrop'` (mặc định `'side'`).
  - `productFit` (tùy chọn): `'auto' | 'cutout' | 'photo'`.
