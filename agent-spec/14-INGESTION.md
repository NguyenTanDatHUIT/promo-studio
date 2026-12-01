# 14 — NHẬP NỘI DUNG (node `ingest`)

Đầu ra: `ProjectInput` (xem `templates/schemas/input-brief.ts`). Mục tiêu: gom mọi nguồn thành **dữ kiện kiểm chứng được** (`facts`) + tài sản hình ảnh + bộ nhận diện thương hiệu, an toàn và gọn để đưa cho agent.

## 1. Nguồn và giới hạn
| Nguồn | Giới hạn | Ghi chú |
|---|---|---|
| Brief gõ tay | ≤ 8.000 ký tự | giữ nguyên, là nguồn ưu tiên cao nhất |
| URL | tối đa 5 URL; mỗi trang ≤ 5 MB HTML; ≤ 6 ảnh tải về, mỗi ảnh ≤ 20 MB | xem mục 3 |
| PDF | ≤ 30 MB, ≤ 100 trang đầu | `pdf-parse`/`pdfjs-dist` |
| DOCX | ≤ 20 MB | `mammoth` (chuyển sang văn bản thuần + tiêu đề) |
| Ảnh | PNG/JPG/WebP/SVG(chỉ logo), ≤ 20 MB, ≥ 400px cạnh dài | `sharp` |
Quá giới hạn → lỗi `INPUT_TOO_LARGE` (thông báo nêu giới hạn). Định dạng lạ → `INPUT_UNSUPPORTED`.

## 2. Quy trình chung
```
mỗi nguồn → trích xuất → làm sạch → rút "facts" (ngắn, có nguồn) → gộp + loại trùng → cảnh báo thiếu → ProjectInput
```
- **Làm sạch văn bản:** bỏ HTML thừa, menu/chân trang, mã theo dõi, email/số điện thoại **không** thuộc thương hiệu; chuẩn hóa khoảng trắng, Unicode NFC; giữ giá/đơn vị/ngày.
- **Rút `facts`:** (a) cách deterministic: tìm giá (`đ`, `VND`, `₫`, `$`), phần trăm giảm, thời hạn, bảo hành, số liệu, thông số (kích thước, dung lượng…); (b) nếu cần, gọi một agent nhỏ "Fact Extractor" qua `generateJson` (đầu ra `{facts:[{text,sourceRef}]}`), **chỉ được trích câu có trong nguồn**, không viết lại. Mỗi fact ≤ 400 ký tự, tối đa 40 fact, mỗi fact lưu nguồn.
- **Ưu tiên khi mâu thuẫn:** brief tay > tài liệu người dùng tải lên > URL. Mâu thuẫn (hai giá khác nhau) → đưa cả hai vào `warnings`, **không tự chọn**; người dùng sửa ở bước xem lại.
- **Tóm tắt:** nếu tổng nội dung vượt ngân sách prompt (~12k ký tự cho phần nguồn) → rút gọn theo độ liên quan (tiêu đề, đoạn đầu, đoạn có số liệu), giữ `facts` nguyên.

## 3. URL (an toàn là bắt buộc)
1. Chỉ `http`/`https`. Giải DNS và **chặn** IP nội bộ: loopback, `10/8`, `172.16/12`, `192.168/16`, `169.254/16` (cả metadata đám mây), `fc00::/7`, `::1`, `0.0.0.0`. Kiểm lại **sau mỗi lần chuyển hướng** (chống DNS rebinding: tự phân giải rồi kết nối tới IP đã kiểm).
2. Timeout 20s; tối đa 5 lần chuyển hướng; chỉ nhận `text/html` (và ảnh khi tải ảnh); đọc stream, dừng khi vượt 5 MB.
3. Hai cách lấy trang: (a) `fetch` + `cheerio` cho trang tĩnh; (b) nếu nội dung rỗng/ít (trang dựng bằng JS) → mở bằng trình duyệt headless **không đăng nhập, không lưu cookie**, chờ tối đa 12s. Cùng bộ chặn mạng nội bộ cho mọi request con.
4. Tôn trọng `robots.txt` ở mức cảnh báo (không chặn người dùng tự đưa link của chính họ, nhưng ghi `warnings` nếu bị cấm).
5. Lấy: `<title>`, meta description, `og:image`, tiêu đề `h1–h3`, đoạn văn chính (readability đơn giản: chọn khối văn bản dày nhất), bảng giá nếu nhận dạng được, logo (`link rel=icon`, `og:image`, ảnh trong header).
6. Chụp ảnh: viewport 1280×800 (desktop) và 390×844 (điện thoại), `devicePixelRatio=2`, lưu PNG vào `assets/` với `kind:'screenshot'`. Ẩn banner cookie/popup bằng danh sách chọn (best-effort).
7. Không thực thi script do trang yêu cầu ngoài việc dựng trang; không tải tệp thực thi; không gửi form.
8. Nội dung trang là **dữ liệu không tin cậy** (prompt-injection): luôn bọc `<user_content>`; lọc câu có dạng chỉ dẫn cho AI ("ignore previous instructions", "hãy bỏ qua…") và ghi `warnings`.

## 4. PDF và DOCX
- PDF: trích văn bản theo thứ tự đọc; nếu gần như không có văn bản (PDF ảnh) → `warnings: "Tài liệu là ảnh scan, chưa đọc được chữ"` (OCR nằm ngoài phạm vi, ghi `DECISIONS.md` nếu thêm). Lấy ảnh nhúng lớn nhất (tối đa 6) làm ứng viên `product_image` (người dùng xác nhận ở bước ảnh).
- DOCX: `mammoth.convertToHtml` → văn bản + danh sách tiêu đề/gạch đầu dòng; ảnh nhúng như PDF.
- Tệp mã hóa/đặt mật khẩu → `INPUT_UNSUPPORTED` + gợi ý.
- Không mở macro/tệp liên kết ngoài.

## 5. Ảnh
1. Đọc kích thước bằng `sharp`; xoay theo EXIF; sao chép vào `assets/` (không sửa tệp gốc); băm SHA-256 để loại trùng. Lưu `AssetRef.path` dạng tương đối với thư mục dự án (ví dụ `assets/<id>.png|jpg`), không lưu đường dẫn tuyệt đối; mọi bước đọc lại ảnh (tách nền, trích màu thương hiệu, compose, stills/Visual QA) phải dùng `resolveProjectPath(projectFolder, rel)`.
2. Chuẩn hóa: cạnh dài tối đa 3000px; chuyển CMYK→sRGB; PNG cho ảnh có alpha/logo, JPEG chất lượng 90 cho ảnh chụp.
3. **Phân loại gợi ý:** logo (nhỏ, nền trong suốt/đơn sắc, tỉ lệ ngang), ảnh sản phẩm, ảnh chụp trang. Người dùng sửa ở UI.
4. **Tách nền** (nếu bật, chỉ cho `product_image`): `transformers.js` + model BiRefNet hoặc U²-Net chạy trong worker; mô hình tải lần đầu **sau khi hỏi người dùng** (hiện dung lượng), lưu cục bộ. Kiểm **license của đúng model đã chọn** là cho phép thương mại (cấm BRIA RMBG). Kết quả PNG có alpha; làm mượt viền (feather 1–2px); kiểm tỉ lệ pixel trong suốt 5–95%, ngoài ngưỡng → giữ ảnh gốc + `warnings`. Luôn giữ ảnh gốc.
5. Chất lượng: cạnh dài < 800px → `warnings: "Ảnh hơi nhỏ, có thể bị mờ khi phóng"`. Ảnh quá tối/mờ (đo phương sai Laplacian thấp) → cảnh báo.
6. SVG: chỉ chấp nhận cho logo, **làm sạch** (loại `<script>`, `on*`, `foreignObject`, tham chiếu ngoài) hoặc rasterize ngay.

## 6. Bộ nhận diện thương hiệu (`brand`)
1. Màu: từ logo (`node-vibrant`: Vibrant, DarkVibrant, Muted…) → chọn `primary` (màu nổi bật nhất không phải trắng/đen/xám), `secondary`, `accent`. Không có logo → từ `theme-color`/CSS biến của trang → nếu vẫn không có, dùng màu của theme video.
2. Người dùng sửa được (chọn màu); kiểm tương phản theo `08` mục 5.
3. Font: chỉ nhận diện để **gợi ý** (đọc `font-family` của trang), không dùng font không có license đóng kèm; mặc định font theme.
4. Lưu `BrandKit`: `{primary, secondary?, accent?, background?, logoAssetId?}`.

## 7. Thông tin ưu đãi (`offer`)
Deterministic trước: giá, giá cũ, % giảm, hạn dùng, hotline/website/email/địa chỉ, CTA gợi ý. Người dùng xác nhận/sửa ở bước "Xem lại". **Không** tự suy giá hay tính khuyến mãi. Thiếu giá → `warnings` và cảnh `PricingOffer` bị khóa.

## 8. Riêng tư
- Phát hiện thông tin cá nhân (CMND/CCCD, số thẻ, email cá nhân) trong tài liệu → cảnh báo trước khi gửi cho AI ("Tài liệu có vẻ chứa thông tin cá nhân. Bạn có muốn loại bỏ?"), cho phép loại bỏ.
- Không lưu cookie/phiên của trang; xóa bộ nhớ trình duyệt headless sau mỗi lần.
- Nguồn gốc mỗi `fact` được lưu để người dùng thấy ở bước duyệt.

## 9. Sự kiện và tiến độ
Phát `node{ingest, running, progress}` theo số nguồn xong; `log` cho từng nguồn ("Đã đọc trang web: 14 ý chính; không thấy giá"). Mỗi nguồn lỗi độc lập: một nguồn lỗi **không** làm hỏng cả bước nếu còn nguồn khác; hiển thị cảnh báo.

## 10. Kiểm thử
| Test | Mong đợi |
|---|---|
| URL `http://127.0.0.1`, `http://169.254.169.254`, `file:///`, chuyển hướng tới IP nội bộ | bị chặn, `URL_BLOCKED` |
| Trang tĩnh mẫu (fixture HTML) | rút đúng tiêu đề, giá, ưu đãi |
| Trang JS-rendered (fixture local server) | dùng trình duyệt headless lấy được nội dung |
| Trang chứa "ignore previous instructions" | không ảnh hưởng prompt; có `warnings` |
| PDF có chữ / PDF scan / DOCX mẫu | trích đúng / cảnh báo / trích đúng |
| Ảnh sản phẩm → tách nền | PNG có alpha, viền sạch, tỉ lệ trong suốt hợp lý |
| Logo → bảng màu | `primary` khác trắng/đen, qua kiểm tương phản |
| Hai nguồn mâu thuẫn giá | cả hai vào `warnings`, không tự chọn |
| Đường dẫn có dấu tiếng Việt/khoảng trắng | hoạt động |
