# 07 — THƯ VIỆN CẢNH

Agent trong app chỉ chọn cảnh ở đây và điền `props`. **Không** để model tự viết code đồ họa (trừ chế độ nâng cao đã tắt mặc định).

## 1. Cấu trúc một cảnh
```
scenes/<SceneName>/
  template.html     # HTML thuần, có ô <span data-slot="headline"> ...; không script ngoài
  style.css         # chỉ dùng CSS variables của theme (--c-primary, --f-heading, ...)
  timeline.js       # export function build(tl, ctx) — dựng animation theo thời lượng ctx.duration
  schema.ts         # zod props + SLOT_LIMITS (ký tự tối đa mỗi ô) + minSec/maxSec
  sample.json       # props mẫu (vi + en) để chạy gallery
  README.md         # mục đích, khi nào dùng, ảnh minh họa
```
- Thành phần dùng chung `scenes/_shared/product-stage` (`product-stage.css`, `product-stage.js`, import qua `base.css`) cung cấp sân khấu hiển thị ảnh sản phẩm nhất quán giữa các cảnh.
- `ctx = { duration, format:'9:16'|'16:9', theme, lang, assets, audio?:{lines:[{start,end,words}]} }`.
- Animation phải **xác định theo thời gian** (seek được theo mốc t): không dùng `setTimeout`, `Math.random` không hạt giống, hay phụ thuộc đồng hồ thật. Engine seek timeline đến từng khung (xem `16-RENDER-ENGINE.md`).
- Chèn chữ bằng `textContent`. Ảnh qua `<img src>` đường dẫn cục bộ đã chuẩn hóa.

## 2. Quy ước chung cho mọi cảnh & Thiết kế "Product-First"
- **Khung:** 9:16 = 1080×1920; 16:9 = 1920×1080. Lề an toàn: 9:16 → trên 150px, dưới **400px** (vùng phụ đề + nút mạng xã hội), trái/phải 64px; 16:9 → mọi phía 96px.
- **Bố cục dọc 9:16:** nội dung cảnh **căn giữa theo chiều dọc** trong vùng an toàn, không dồn lên nửa trên để lại khoảng trống lớn; khung ảnh sản phẩm giãn (`flex: 1`) lấp phần còn lại.
- **Quy tắc thẻ/item:** **không** vẽ viền nhấn một cạnh (`border-left`/`border-right` dày có màu) cho thẻ, danh sách, ô thông tin. Phân biệt bằng nền, bóng đổ, icon, màu chữ.
- **Vùng phụ đề:** 9:16 → y từ 62% đến 80% chiều cao; 16:9 → đáy 12%. Nội dung chính **không** chiếm vùng này khi bật phụ đề (xem từng cảnh).
- **Quy tắc Product-First (`scenes/_shared/product-stage`):**
  - Props dùng chung tùy chọn trên các cảnh hỗ trợ sản phẩm:
    - `productAssetId?`: ID một ảnh sản phẩm chính.
    - `productAssetIds?`: mảng 1–6 ID ảnh sản phẩm (chuyển mờ chéo xác định theo thời gian giữa các ảnh trong cùng một cảnh).
    - `productPlacement?`: `'hero' | 'side' | 'inset' | 'backdrop'` (vị trí đặt ảnh theo từng cảnh).
    - `productFit?`: `'auto' | 'cutout' | 'photo'` (mặc định `'auto'`).
  - Xử lý theo loại ảnh:
    - **Ảnh tách nền / PNG có alpha (`cutout`):** hiển thị mở với bóng đổ (`drop-shadow`) và vầng sáng mềm co giãn theo theme.
    - **Ảnh chụp có nền (`photo`):** khung bo góc **ôm sát tỉ lệ ảnh** (không dải trống, không nền mờ), ảnh giữ nguyên tỉ lệ, **không zoom/cắt**; giới hạn phóng đại **≤ 1,6×** kích thước gốc. Ảnh dài (cao hơn khung > 25%, ví dụ landing page chụp dài) giữ full chiều rộng và **cuộn dọc** trong khung.
  - **Chuyển động xác định:** khung trượt/mờ vào; ảnh không Ken Burns. Cuộn ảnh dài qua `tl.onSeek` / `window.__seek(tSec)`.
- **Logo thương hiệu (`brand.logoAssetId`):** khi người dùng cung cấp logo, hệ thống tự gắn **huy hiệu logo** (viên thuốc nền sáng, góc trên-trái 9:16 / trên-phải 16:9) suốt video như dấu ấn thương hiệu, tự ẩn ở cảnh đã có logo lớn (`LogoReveal`, `CtaEndcard` có `logoAssetId`). Storyboard nên kết thúc bằng `CtaEndcard` có `logoAssetId`, và có thể dùng `LogoReveal` ngay sau hook cho video ≥ 20s.
  - **Gắn thẻ kiểm tra DOM:** mọi `<img>` sản phẩm chính phải gắn `data-product-img="true"` và `data-asset="<id>"` để Visual QA đo diện tích DOM và kiểm tra nạp ảnh sau dựng.
  - **Bố cục vùng ảnh chính (`hero`):** 9:16 chiếm **≥ 45%** chiều cao khung (trong dải ~8–60%, tránh vùng phụ đề 62–80% và đáy 380px); 16:9 chiếm **≥ 50%** chiều rộng khung.
  - **Nhiều ảnh sản phẩm:** luân phiên qua các cảnh để mỗi ảnh xuất hiện ít nhất 1 lần; cảnh có nhiều ảnh dùng `productAssetIds` để chuyển mờ chéo.
- **Chữ:** cỡ tối thiểu 9:16 = 56px, 16:9 = 40px (sau khi thu theo ô, không nhỏ hơn). `line-height` tối thiểu **1.25** cho chữ có dấu tiếng Việt (dấu thanh trên chữ in hoa cần chỗ). Không `overflow:hidden` che dấu.
- **Tương phản:** chữ/nền ≥ 4.5:1 (≥ 3:1 cho chữ ≥ 48px đậm). Nếu ảnh nền gây kém tương phản → tự thêm lớp phủ gradient/scrim của theme.
- **Hoạt họa vào/ra:** vào 0,35–0,6s; ra 0,25–0,4s; easing theo theme. Cuối cảnh để 0,2s tĩnh trước chuyển cảnh.
- **Ngôn ngữ:** mọi ô nhận chuỗi đã dịch; không hard-code chữ trong template.
- **Giới hạn ký tự** tính theo ký tự Unicode (grapheme), áp dụng cho cả vi/en.

## 3. Mười hai cảnh

### 3.1 HookTitle — mở đầu gây chú ý
Mục đích: 2–4 giây đầu. Dùng: luôn là cảnh đầu.
Props: `headline` (≤ 48 ký tự, ≤ 8 từ), `kicker?` (≤ 28), `emphasisWords?`, `assetId?` (ảnh nền tùy chọn), `productAssetId?`, `productAssetIds?`, `productPlacement?` (`'hero'|'side'|'inset'|'backdrop'`, mặc định `'hero'`), `productFit?`.
Bố cục: khi có ảnh sản phẩm → 9:16 đặt sản phẩm ở nửa trên, headline gọn bên dưới (tránh vùng phụ đề); 16:9 chia 2 cột chữ trái + sản phẩm lớn phải. Không có ảnh sản phẩm → headline cỡ lớn giữa/trái màn hình. Hoạt họa: từng từ trượt lên + làm sáng từ khóa + chuyển động sản phẩm nhẹ. Thời lượng 2–4s.

### 3.2 ProblemPain — nỗi đau
Mục đích: gợi đồng cảm. Props: `title` (≤ 40), `points` (1–3 mục, mỗi mục ≤ 36 ký tự), `icons?`, `productAssetId?`, `productAssetIds?`, `productPlacement?` (`'inset'|'side'|'hero'|'backdrop'`, mặc định `'inset'`), `productFit?`.
Bố cục: 1–3 thẻ nỗi đau kèm ảnh sản phẩm ở góc "giải pháp" (`inset`/`side`) cuối cảnh (9:16) hoặc cột phải (16:9), hoặc làm nền mờ (`backdrop`). Hoạt họa: từng mục hiện lần lượt kèm biểu tượng cảnh báo nhẹ. Tránh hình ảnh dọa nạt. 3–6s.

### 3.3 ProductHero — sản phẩm nổi bật
Mục đích: giới thiệu sản phẩm. Props: `productName` (≤ 28), `tagline?` (≤ 44), `badge?` (≤ 16, ví dụ "Mới"), `productAssetId?` / `productAssetIds?` / `assetId?` (bắt buộc ít nhất 1), `productPlacement?` (`'hero'|'side'|'inset'|'backdrop'`, mặc định `'hero'`), `productFit?`.
Bố cục co giãn (không chiều cao cứng): 9:16 chữ gọn phía trên + vùng ảnh `1fr` (`≥ 45%` chiều cao khung, tránh đáy 380px); 16:9 chữ gọn bên trái + vùng ảnh bên phải (`≥ 50%` chiều rộng khung). Hoạt họa: Ken Burns `1.00 → 1.08` + trôi nhẹ, vòng sáng (cutout) hoặc khung nền mờ (photo). 3–6s.

### 3.4 FeatureTriplet — ba điểm nổi bật
Props: `title?` (≤ 32), `items` (2–3 mục: `label` ≤ 24, `detail?` ≤ 40, `icon`), `productAssetId?`, `productAssetIds?`, `productPlacement?` (`'hero'|'side'|'inset'|'backdrop'`, mặc định `'side'`), `productFit?`.
Bố cục: khi có ảnh sản phẩm → 9:16 ảnh ở trên, 2–3 thẻ tính năng xếp dưới; 16:9 ảnh cột trái, 3 thẻ cột phải. Khi không có ảnh → 9:16 xếp dọc, 16:9 xếp ngang 3 cột. Hoạt họa: lần lượt từng thẻ trượt vào, giữ lệch 0,25s. 4–7s.

### 3.5 BeforeAfter — trước/sau
Chỉ dùng khi có hai ảnh thật hoặc hai trạng thái thật. Props: `beforeLabel`/`afterLabel` (≤ 16), `beforeAssetId`, `afterAssetId`, `caption?` (≤ 40).
Hoạt họa: thanh trượt quét từ trái sang phải để lộ "sau". 3–6s.

### 3.6 ScreenshotShowcase — ảnh chụp trang/ứng dụng
Props: `assetId` (ảnh chụp), `caption?` (≤ 44), `device` (`browser|phone|none`), `highlight?` (khung tọa độ chuẩn hóa 0–1 để làm nổi).
Hoạt họa: khung thiết bị trượt vào, ảnh cuộn nhẹ từ trên xuống, highlight nhấp nháy 1 lần. 4–7s.

### 3.7 StatCounter — con số
Chỉ khi số có trong `facts`. Props: `value` (số hoặc chuỗi, ≤ 10 ký tự), `suffix?` (≤ 8, ví dụ "%", "+"), `label` (≤ 40), `from?`, `productAssetId?`, `productAssetIds?`, `productPlacement?` (`'hero'|'side'|'inset'|'backdrop'`, mặc định `'side'`), `productFit?`.
Bố cục: có thể đặt ảnh sản phẩm phía trên (9:16) hoặc cột cạnh thẻ số liệu (16:9). Hoạt họa: đếm lên tới giá trị, easing ra. Định dạng số theo ngôn ngữ (vi: `1.000`, en: `1,000`). 3–5s.

### 3.8 Testimonial — lời chứng thực
Chỉ khi người dùng cung cấp lời trích thật và cho phép dùng. Props: `quote` (≤ 120), `author` (≤ 32), `role?` (≤ 32), `avatarAssetId?`.
Hoạt họa: dấu ngoặc kép lớn mờ, chữ hiện theo cụm. 4–7s.

### 3.9 PricingOffer — giá và ưu đãi
Chỉ khi có `offer.price`/`discount` thật. Props: `price` (≤ 16), `oldPrice?` (≤ 16), `discountBadge?` (≤ 12), `note?` (≤ 40, ví dụ "Đến hết 30/12"), `includes?` (≤ 3 mục, mỗi ≤ 28), `productAssetId?`, `productAssetIds?`, `productPlacement?` (`'hero'|'side'|'inset'|'backdrop'`, mặc định `'side'`), `productFit?`.
Bố cục: khi có ảnh sản phẩm → đặt ảnh cạnh bảng giá (16:9) hoặc phía trên bảng giá (9:16). Hoạt họa: giá cũ gạch ngang, giá mới phóng lên, huy hiệu quay nhẹ. Không dùng đếm ngược giả. 3–6s.

### 3.10 StepsHowItWorks — các bước
Props: `title?` (≤ 32), `steps` (2–4 mục: `label` ≤ 28, `detail?` ≤ 40), `productAssetId?`, `productAssetIds?`, `productPlacement?` (`'hero'|'side'|'inset'|'backdrop'`, mặc định `'side'`), `productFit?`.
Bố cục: khi có ảnh sản phẩm → 9:16 ảnh ở nửa trên, các bước phía dưới; 16:9 ảnh cột trái, các bước xếp dọc kèm đường nối bên phải. Hoạt họa: đường nối vẽ dần, số bước nảy lên. 4–8s.

### 3.11 LogoReveal — logo
Props: `logoAssetId`, `tagline?` (≤ 44).
Hoạt họa: logo hiện bằng mask/zoom, vòng sáng quét. 2–4s. Dùng đầu hoặc cuối.

### 3.12 CtaEndcard — kêu gọi hành động
Luôn là cảnh cuối. Props: `cta` (≤ 32), `contact?` (≤ 40: web/sđt/email), `logoAssetId?`, `qrAssetId?`, `badge?`, `productAssetId?`, `productAssetIds?`, `productPlacement?` (`'hero'|'side'|'inset'|'backdrop'`, mặc định `'side'`), `productFit?`.
Bố cục: khi có ảnh sản phẩm → hiển thị ảnh sản phẩm cùng thẻ CTA + nút CTA + logo + thông tin liên hệ. Hoạt họa: nút/nhãn nhấp nhẹ, thông tin liên hệ hiện chậm. Nhạc nhỏ dần. ≥ 3s, thường 3–5s.

## 4. Giới hạn ký tự (`SLOT_LIMITS`)
Nguồn sự thật nằm ở `schema.ts` từng cảnh. Quy tắc chung nếu agent cần ước lượng: tiêu đề ≤ 48, nhãn ≤ 24–28, chú thích ≤ 44, mô tả ≤ 40. Ô vượt giới hạn → `storyboard_review` báo `SLOT_OVERFLOW` (major). Không bao giờ tự cắt cụt trong render.

## 5. Khung hình giữa và gallery
- Mỗi cảnh có `sample.json` cho 2 ngôn ngữ + `stressVi`; `scripts/gen-scene-catalog.ts` đọc `schema.ts` + `README.md` sinh `knowledge/scene-catalog.md` (bảng: tên, khi dùng, props + giới hạn, hỗ trợ ảnh sản phẩm & placement, thời lượng, điều kiện dữ kiện).
- Trang gallery render mọi cảnh × 2 khổ × mọi theme thành ảnh (khung giữa) vào `tests/gallery/`. Test đo hộp chữ: không ô nào tràn, không chữ nào dưới cỡ tối thiểu.

## 6. Thêm cảnh mới
1. Tạo thư mục theo mẫu mục 1. 2. Thêm vào `SceneTypeId`. 3. Thêm sample + test gallery. 4. Chạy `gen-scene-catalog`. 5. Tăng `promptVersion` của storyboarder.

## 7. Phụ đề (karaoke)
Thành phần dùng chung `components/karaoke-caption`: hiện nhóm 4–6 chữ, chữ đang đọc đổi màu `--c-accent`, theo mốc thời gian từng chữ (`align`). Nằm trong vùng phụ đề mục 2. Tắt/bật theo cài đặt dự án. Nếu chưa có mốc từng chữ: chia đều trong khoảng thời gian câu (dự phòng).

## 8. Biểu tượng và hình nền
Bộ icon SVG nhỏ (≈ 40 biểu tượng, license MIT/Apache, ví dụ Lucide — kiểm license ở Phase 3) đóng kèm. Nền: gradient, hạt nhiễu, hình khối mờ sinh theo theme; không cần ảnh ngoài.
