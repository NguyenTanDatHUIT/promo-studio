# PROMPT SỬA: VIDEO KHÔNG TẬP TRUNG VÀO ẢNH SẢN PHẨM (copy khối bên dưới giao agent)

```
Bạn là kỹ sư trưởng của Promo Video Studio (C:\CongViec\video\promo-studio). Đọc agent-spec/00-START-HERE.md và 02-RULES.md nếu chưa đọc, rồi SỬA lỗi dưới đây. Làm tuần tự P0 → P1 → P2; chạy kiểm thử thật sau mỗi phần; ghi quyết định vào DECISIONS.md; cập nhật agent-spec cho khớp code (xem mục "Cập nhật spec").

# VẤN ĐỀ NGƯỜI DÙNG BÁO
Video render ra không tập trung vào ảnh sản phẩm mà người dùng đã cung cấp.

# BẰNG CHỨNG (dự án thật, đã kiểm tra)
Thư mục: C:\Users\tsmda\Documents\PromoStudio\Projects\gioi-thieu-may-pha-ca-phe-cam-tay-aerobr-wndt6n
- assets\ có 2 ảnh: ảnh sản phẩm 01M8QTJQC6PC9V1V5ZMJ9W573Q.jpg (447×447, máy pha cà phê cầm tay trên bàn bếp) và logo 01M8QTKDC7CY20C31HMFGW7V4T.png.
- renders\…-9x16-v1.mp4 (60s, 1080×1920). Tách 10 khung hình đều nhau: KHÔNG khung nào hiện ảnh sản phẩm. Ở cảnh ProductHero (giây ~37–49) chỉ có một vòng tròn mờ trống ở giữa màn hình; cảnh CtaEndcard cũng không hiện logo.
- cache\compose\9c8cc6b228ef\9x16: thư mục assets\ RỖNG; trong <script id="scene-data"> bảng "assets" chỉ chứa các ảnh MẪU (./scenes/_shared/samples/product-bottle.png…), KHÔNG có id ảnh của người dùng. Storyboard thì đúng (sc4 ProductHero props.assetId = 01M8QTJQ…, sc5 CtaEndcard logoAssetId = 01M8QTKD…).
- Nửa dưới màn hình 9:16 của hầu hết cảnh để trống; chỉ 1/5 cảnh (ProductHero) có chỗ cho ảnh sản phẩm.

# NGUYÊN NHÂN GỐC (đã xác định bằng đọc code)
1. LỖI CHÍNH: src/main/ingest/images.ts:171 lưu AssetRef.path là đường dẫn TƯƠNG ĐỐI trong thư mục dự án ("assets/xxx.jpg"). src/main/pipeline/orchestrator.ts:991 truyền input.assets nguyên trạng cho ComposeRequest. src/main/render/composeHtml.ts:229-236 (copyProjectAssets) gọi existsSync(asset.path) → tính theo thư mục làm việc của tiến trình chứ không theo thư mục dự án → false → `return` IM LẶNG → ảnh không được chép, không có trong assetsMap → <img data-asset="assetId"> không có nguồn → trống. (Cũng là lý do logo không hiện.) Không có kiểm tra nào bắt được vì không ai kiểm ảnh đã nạp.
2. THIẾT KẾ: chỉ cảnh ProductHero (và HookTitle làm nền) nhận ảnh sản phẩm; FeatureTriplet, ProblemPain, StepsHowItWorks, PricingOffer, StatCounter, CtaEndcard không có chỗ cho ảnh. Prompt storyboarder (agent-spec/prompts/storyboarder.md mục 6) chỉ nói "ưu tiên ProductHero" nên mỗi video chỉ có ~1 cảnh có sản phẩm. scenes/ProductHero/style.css: vùng ảnh cố định 540px (≈28% chiều cao 1920) bên dưới khối chữ lớn nên sản phẩm nhỏ.
3. storyboard.themeId = "midnight-indigo" không có trong themes/ (chỉ có clean-blue, fresh-mint, midnight-gold, mono-paper, vivid-pop, warm-coral); loadThemeById lặng lẽ rơi về clean-blue (scene-data.theme.id = "clean-blue").

# P0 — SỬA LỖI MẤT ẢNH (bắt buộc, làm trước)
a. Quy ước: AssetRef.path luôn tương đối với thư mục dự án; chỉ chuyển thành tuyệt đối tại một hàm duy nhất resolveProjectPath(projectFolder, rel) (chặn thoát thư mục: không chấp nhận ".." ra ngoài). Dùng hàm này ở orchestrator.ts (trước khi tạo ComposeRequest), stills.ts, visual QA và mọi nơi đọc ảnh dự án. Ghi quy ước vào agent-spec/templates/schemas/common.ts (chú thích), 03-ARCHITECTURE.md và 13-DATA-MODEL.md.
b. composeHtml.ts copyProjectAssets: nếu asset tham chiếu bởi storyboard/brand mà file không tồn tại → ném AppError('ASSET_MISSING', {id, path}) (thêm mã vào 17-ERRORS-LOGGING.md + i18n vi/en, thông điệp dễ hiểu). KHÔNG còn `return` im lặng. Chỉ nạp ảnh MẪU (_shared/samples) khi chạy gallery/test, KHÔNG nạp trong pipeline thật (để id thiếu không bị che bằng ảnh mẫu).
c. Kiểm sau dựng: sau khi nạp trang compose, duyệt mọi <img data-asset>: nếu src rỗng hoặc naturalWidth === 0 → lỗi 'ASSET_NOT_LOADED' (render dừng, báo rõ cảnh nào, ảnh nào). Áp dụng cả trong stills.ts (Visual QA) và verify:gallery.
d. Theme: storyboard.themeId không hợp lệ → guard storyboard_review báo blocker THEME_UNKNOWN; storyboarder prompt nhận danh sách themeId hợp lệ; loadThemeById không còn rơi âm thầm (cảnh báo + ghi log nếu dùng dự phòng).
e. Test hồi quy (tests/unit hoặc integration): dự án giả với assets[].path = "assets/a.jpg" (tương đối) + file thật → engine.compose tạo assets/ có file, scene-data.assets có id đó, ảnh nạp được (naturalWidth > 0). Thêm ca file thiếu → ASSET_MISSING.
f. Kiểm lại ngay bằng dự án thật trên: render lại từ node compose (retryNode('compose')) cho dự án gioi-thieu-may-pha-ca-phe-cam-tay-aerobr-wndt6n; tách khung hình bằng ffmpeg (resources/bin/ffmpeg) tại giây 38 và 52 → phải thấy ảnh máy pha cà phê ở cảnh ProductHero và logo ở cảnh CTA. Đính kèm đường dẫn ảnh làm bằng chứng.

# P1 — LÀM ẢNH SẢN PHẨM LÀ NHÂN VẬT CHÍNH (thiết kế "product-first")
Nguyên tắc: khi người dùng có ≥ 1 ảnh sản phẩm, ảnh đó phải xuất hiện LỚN, nhiều lần, ngay từ đầu video.
1. Lớp hiển thị sản phẩm dùng chung: tạo scenes/_shared/product-stage (HTML + CSS + timeline) nhận productAssetId, productPlacement ('hero' | 'side' | 'inset' | 'backdrop') và productFit ('auto'|'cutout'|'photo'). Xử lý theo loại ảnh:
   - Ảnh nền trong suốt (PNG có alpha, hoặc đã tách nền): nổi lên với bóng đổ + vầng sáng co giãn theo ảnh.
   - Ảnh chụp có nền (như ảnh máy pha cà phê trên bàn bếp): đặt trong khung bo góc; nền = chính ảnh đó phóng to + làm mờ (cover) để KHÔNG có dải trống, ảnh nét ở trên (contain). Không phóng quá 1,6× kích thước gốc; ảnh < 800px dùng khung nhỏ hơn + viền mềm để khỏi vỡ hạt.
   - Chuyển động nhẹ: phóng chậm 1.00→1.08 (Ken Burns) và trôi nhẹ; xác định theo thời gian (seek được), theo quy tắc 07 mục 1 và 16 mục 2.
2. Thêm props tùy chọn productAssetId/productPlacement vào schema các cảnh: HookTitle (nửa trên là ảnh sản phẩm, chữ phía dưới hoặc đè mờ), ProblemPain (ảnh làm nền mờ hoặc "đáp án" thu nhỏ ở cuối), StepsHowItWorks (ảnh ở nửa trên, các bước phía dưới), FeatureTriplet (ảnh giữa, 3 ý quanh/hàng dưới), StatCounter, PricingOffer (ảnh cạnh giá), CtaEndcard (ảnh + nút CTA + logo). LogoReveal/Testimonial/BeforeAfter giữ nguyên. Cập nhật schema.ts, template.html, style.css, sample.json của từng cảnh và chạy lại gen-scene-catalog.
3. Bố cục 9:16: vùng ảnh sản phẩm chiếm ≥ 45% chiều cao khung ở cảnh "hero" (từ khoảng 8% đến 60%, tránh vùng phụ đề 62–80% và đáy 380px); 16:9: ≥ 50% chiều rộng. Bỏ chiều cao cố định 540px trong scenes/ProductHero/style.css; dùng bố cục co giãn (grid 1fr cho ảnh, chữ gọn phía trên/dưới). Tận dụng nửa dưới đang trống ở các cảnh khác.
4. Nhiều ảnh sản phẩm: luân phiên các ảnh qua các cảnh; mỗi ảnh xuất hiện ít nhất 1 lần; nhiều ảnh trong 1 cảnh → chuyển mờ chéo.
5. Storyboarder (prompts/storyboarder.md, tăng promptVersion): thêm quy tắc "ảnh sản phẩm là nhân vật chính": cảnh đầu tiên phải có ảnh sản phẩm (nếu có); dùng ảnh ở mọi cảnh có thể (trừ cảnh chỉ để nêu nỗi đau nếu không hợp); không để cảnh chỉ có chữ khi còn ảnh chưa dùng; dùng đủ mọi ảnh; chọn productPlacement hợp từng cảnh. scene-catalog.md (tự sinh) phải liệt kê cảnh nào nhận ảnh.
6. Guard mới PRODUCT_COVERAGE (guards.ts, storyboard_review), mức blocker nếu input có ảnh sản phẩm mà: (i) có ảnh không được dùng, (ii) tỷ lệ thời lượng cảnh có ảnh sản phẩm < 60% (không tính cảnh CTA/LogoReveal), (iii) cảnh đầu không có ảnh sản phẩm và không có lý do. Thông điệp dễ hiểu bằng i18n; gợi ý cách sửa cụ thể. Cập nhật agent-spec/06-AGENT-PIPELINE.md mục 6.
7. visual_qa (prompts/visual-qa.md, tăng promptVersion): thêm mã PRODUCT_NOT_VISIBLE (sản phẩm không thấy rõ/quá nhỏ) và PRODUCT_LOW_QUALITY; stills.ts đo thêm bằng DOM: diện tích phần tử [data-product-img] / diện tích khung, ghi vào báo cáo.
8. Màn "Duyệt các cảnh": hiện hình thu nhỏ sản phẩm trên từng cảnh + chọn kiểu đặt ảnh (đầy khung / bên cạnh / góc / nền mờ) bằng lựa chọn dễ hiểu; chuỗi i18n vi/en; không làm đổi lời đọc.

# P2 — QUAN SÁT THÊM TRONG VIDEO NÀY (CHƯA SỬA, chỉ làm khi người dùng yêu cầu; người dùng đã biết lỗi giọng đọc chưa fix)
- Phụ đề karaoke đang hiện chữ ĐỌC (respelling) thay vì chữ gốc: "e-rô-bờ-ru pờ-rô" thay cho "AeroBrew Pro", "cờ-re-ma" thay cho "crema" (captions.json). Theo 22-PRONUNCIATION.md phụ đề phải giữ chính tả gốc (displayTokens).
- Số điện thoại 0909 888 999 bị đọc thành "không chín không chín, tám tám tám, chín chín chín" theo nhóm; kiểm tra nhịp/ngắt.
- Chỉ ghi nhận vào OUTSTANDING-ISSUES.md; không sửa trong lần này.

# NGHIỆM THU
1. npm run check, npm run test, npm run verify:gallery xanh; verify:gallery phải thất bại nếu có <img> không nạp được.
2. Dự án thật gioi-thieu-may-pha-ca-phe-cam-tay-aerobr-wndt6n render lại 9:16: tách khung tại các giây 2, 8, 14, 20, 26, 32, 38, 44, 50, 57: ảnh sản phẩm xuất hiện ở ≥ 4/5 cảnh không phải CTA, kích thước đạt mục P1.3, cảnh đầu có sản phẩm, logo hiện ở CTA. Lưu ảnh ghép (contact sheet) làm bằng chứng.
3. Ca thử: (a) 1 ảnh có alpha, (b) 1 ảnh chụp có nền, (c) ảnh nhỏ 400px, (d) 3 ảnh sản phẩm → mỗi ca ra video đạt PRODUCT_COVERAGE.
4. Báo cáo ngắn: nguyên nhân, thay đổi (file:dòng), bằng chứng (lệnh + kết quả + đường dẫn ảnh), rủi ro còn lại.

# CẬP NHẬT SPEC (bắt buộc, để spec luôn là nguồn sự thật)
07-SCENE-LIBRARY.md (props mới, quy tắc product-first, layout), 06-AGENT-PIPELINE.md (guard PRODUCT_COVERAGE), 17-ERRORS-LOGGING.md (ASSET_MISSING, ASSET_NOT_LOADED, THEME_UNKNOWN), 14-INGESTION.md + 13-DATA-MODEL.md + templates/schemas/common.ts (quy ước đường dẫn tương đối), prompts/storyboarder.md, prompts/visual-qa.md, 18-TESTING.md (test hồi quy), 19-PHASE-CHECKLIST.md.
```
