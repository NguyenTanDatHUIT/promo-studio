# ProductHero

- **Mục đích:** Giới thiệu sản phẩm nổi bật với ảnh lớn (tự nhận diện cutout/ảnh chụp) và tagline ngắn.
- **Khi nào dùng:** Ở phần giải pháp ngay sau hook hoặc vấn đề.
- **Slots & Giới hạn:**
  - `productName`: ≤ 28 ký tự (grapheme).
  - `tagline` (tùy chọn): ≤ 44 ký tự.
  - `badge` (tùy chọn): ≤ 16 ký tự.
  - `productAssetId` / `productAssetIds` / `assetId`: ID ảnh sản phẩm (hỗ trợ nhiều ảnh chuyển mờ chéo).
  - `productPlacement` (tùy chọn): `'hero' | 'side' | 'inset' | 'backdrop'` (mặc định `'hero'`).
  - `productFit` (tùy chọn): `'auto' | 'cutout' | 'photo'` (mặc định `'auto'`).
