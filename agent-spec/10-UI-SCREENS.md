# 10 — CÁC MÀN HÌNH

Mọi chuỗi chữ lấy từ `templates/i18n/*.json` (key ghi trong ngoặc khi quan trọng). Viết cho người không rành kỹ thuật. Mọi màn có đủ 4 trạng thái: **bình thường, đang tải, rỗng, lỗi**.

## Sơ đồ điều hướng
```
Lần đầu mở → Onboarding → Thư viện ⇄ Dự án mới (wizard) → Workflow ──┬→ Duyệt lời thoại ⛔
                              │                                      ├→ Duyệt các cảnh ⛔
                              │                                      └→ Xuất & xem video
                              └→ Cài đặt · Giới thiệu/Giấy phép
```

## 1. Onboarding (lần đầu) — xem thêm `21-SETTINGS-ONBOARDING.md`
```
┌───────────── Chào mừng đến Promo Studio ─────────────┐
│ ● ○ ○ ○        Bước 1/4: Chọn ngôn ngữ và giao diện  │
│  [Tiếng Việt ▾]   ( Sáng | Tối | Theo hệ thống )      │
│                                         [Tiếp tục →]  │
└──────────────────────────────────────────────────────┘
```
4 bước: ngôn ngữ/giao diện → trợ lý AI trên máy (tự dò, nút "Thử kết nối") → giọng đọc → thư mục lưu video.
Rỗng/lỗi: không thấy trợ lý nào → hướng dẫn cài + nút "Dò lại" + liên kết "Bỏ qua, làm sau".

## 2. Thư viện dự án (trang chủ)
```
┌ Thư viện ─────────────────────────── [+ Dự án mới] ┐
│ [Tìm kiếm…]   Lọc: Tất cả ▾   Sắp xếp: Mới nhất ▾  │
│ ┌────────┐ ┌────────┐ ┌────────┐                    │
│ │ ▶ ảnh  │ │ ▶ ảnh  │ │ ▶ ảnh  │   ProjectCard:      │
│ │ Máy lọc│ │ Khai   │ │ Tuyển  │   tên, khổ, thời    │
│ │ ● Chờ  │ │ ✓ Xong │ │ ⚠ Lỗi  │   lượng, trạng thái │
│ └────────┘ └────────┘ └────────┘                    │
└────────────────────────────────────────────────────┘
```
- Trạng thái thẻ: `Đang làm` (vòng quay), `Chờ bạn duyệt` (nhấn vàng), `Xong`, `Lỗi`.
- Menu ⋯: Mở, Nhân đôi, Mở thư mục, Xuất dự án, Xóa (xác nhận).
- Rỗng: "Chưa có dự án nào" + nút "Tạo video đầu tiên".

## 3. Dự án mới (wizard 5 bước)
Thanh bước ở trên: `1 Thông tin · 2 Nội dung · 3 Hình ảnh · 4 Kiểu video · 5 Xem lại`.
**Bước 1 – Thông tin:** tên dự án, mục đích (chọn thẻ: Giới thiệu sản phẩm, Khuyến mãi, Giới thiệu thương hiệu, Hướng dẫn/giải thích, Sự kiện, Tuyển dụng), ngôn ngữ lời thoại (Việt/Anh), khán giả (tùy chọn).
**Bước 2 – Nội dung:** ô văn bản lớn ("Mô tả sản phẩm, điểm nổi bật, ưu đãi…"), ô dán link website, vùng kéo thả PDF/DOCX. Mỗi nguồn hiện **thẻ xem trước** (đã đọc được gì, bao nhiêu ý chính) và cảnh báo ("Không tìm thấy giá").
**Bước 3 – Hình ảnh:** kéo thả logo + ảnh sản phẩm; hiện màu thương hiệu tìm được (có thể sửa); công tắc "Tự tách nền ảnh sản phẩm".
**Bước 4 – Kiểu video:** khung (☑ Dọc 9:16 ☑ Ngang 16:9), độ dài (15/30/60/90 giây), giọng điệu (5 thẻ), giao diện video (6 theme, xem trước 3 giây), giọng đọc (chọn + nghe thử), phụ đề (bật/tắt), nhạc nền (không/có sẵn nếu có/chọn file).
**Bước 5 – Xem lại:** tóm tắt, ước tính thời gian, danh sách cảnh báo; nút **[Bắt đầu tạo]**.
Lỗi: ô sai hiện thông báo ngay dưới ô; không cho qua bước khi thiếu bắt buộc (tên, ngôn ngữ, ít nhất một nguồn nội dung).

## 4. Workflow (màn chính khi đang chạy) — xem `11-WORKFLOW-VISUALIZER.md`
```
┌ Máy lọc nước Aqua ── ● Đang làm: Viết lời thoại ── [Hủy] ┐
│ [ SƠ ĐỒ WORKFLOW ĐỘNG – chiếm ~55% chiều cao ]            │
│  (Đọc nội dung)→(Lên ý)→(Viết lời)→(Kiểm tra)→[Bạn duyệt]… │
├───────────────────────────────────────────────────────────┤
│ Tab: Nhật ký | Kết quả từng bước | Ảnh chụp cảnh           │
│ 12:03 Đã đọc 3 nguồn · 14 ý chính                          │
│ 12:04 Lần 1/3: viết lời thoại…                             │
└───────────────────────────────────────────────────────────┘
```
Bấm một nút trên sơ đồ → ngăn kéo bên phải: đầu vào/đầu ra bước đó, nhật ký, nút **Chạy lại bước này**.
Khi chờ bạn: banner nổi "Lời thoại đã sẵn sàng — hãy xem và duyệt" + nút **Mở màn duyệt**.

## 5. Duyệt lời thoại ⛔ (cổng bắt buộc)
```
┌ Duyệt lời thoại · phiên bản 2 ───────────── điểm: Dễ hiểu 8/10 · Dễ đọc 8/10 ┐
│ ┌ Lời thoại (sửa được) ──────────────┐ ┌ Máy sẽ đọc như thế này ───────────┐ │
│ │ s1 Nước bạn uống từ đâu?   [▶]     │ │ nước bạn uống từ đâu?  ⏸          │ │
│ │ s2 Máy lọc AI giá 3.990.000đ [▶]   │ │ máy lọc ây-ai giá ba triệu chín…  │ │
│ │ …                                  │ │ ⚠ "Aqua" chưa có cách đọc [Sửa]   │ │
│ └────────────────────────────────────┘ └──────────────────────────────────┘ │
│ Vấn đề còn lại (2):  ◻ nhỏ: Câu s4 hơi dài — gợi ý: tách đôi [Áp dụng]       │
│ Ghi chú cho trợ lý (tùy chọn): [………………………………………………]                     │
│ [Yêu cầu viết lại]   [Lưu chỉnh sửa]                    [✔ Duyệt, làm tiếp] │
└──────────────────────────────────────────────────────────────────────────┘
```
- Cột trái: lời thoại gốc, sửa trực tiếp; cột phải: văn bản sau chuẩn hóa phát âm + nút ▶ nghe thử từng câu (và "Nghe cả bài"), từ chưa rõ cách đọc hiện cảnh báo vàng với ô nhập cách đọc (lưu vào từ điển dự án).
- Nút **Duyệt** bị khóa khi còn `unresolvedTerms` hoặc `blocker`. Có lời nhắc rõ lý do.
- Sửa lời thoại → tự chạy lại bước "Kiểm tra", phiên bản +1; nút Duyệt chỉ sáng lên khi kiểm tra đạt.
- Rỗng/lỗi: nếu trợ lý AI lỗi → hộp thông báo `LLM_UNAVAILABLE` + cho tự viết lời thoại.

## 6. Duyệt các cảnh ⛔ (tắt được trong Cài đặt)
```
┌ Duyệt các cảnh ─────────────────────────────────────────────────┐
│ Dải cảnh:  [1 HookTitle][2 Pain][3 Hero][4 Features][5 CTA]       │
│ ┌ xem trước cảnh 3 (9:16)┐  Chữ trên màn hình: [Máy lọc Aqua ] 28  │
│ │   (ảnh chụp khung)     │  Ảnh: [aqua.png ▾]   Chuyển cảnh: [fade▾]│
│ └────────────────────────┘  Lời đọc: s3 "Máy lọc nước Aqua…"        │
│ Kiểu: (Dọc 9:16 | Ngang 16:9)   Giao diện: [Clean Blue ▾]           │
│ [Đổi cảnh khác ▾]  [Xóa cảnh]  [Thêm cảnh]            [✔ Duyệt]    │
└──────────────────────────────────────────────────────────────────┘
```
Giới hạn ký tự hiện số đếm; vượt → viền đỏ. Sửa **lời đọc** ở đây không được phép (phải quay lại màn Duyệt lời thoại).

## 7. Xuất & xem video
```
┌ Kết quả ───────────────────────────────────────────┐
│ [▶ video 9:16 ]  [▶ video 16:9 ]                    │
│ 9:16 · 0:30 · 18 MB  [Mở thư mục] [Sao chép đường dẫn]│
│ Soát hình ảnh: ✓ Không thấy lỗi   (hoặc: ⚠ 2 gợi ý)  │
│ [Làm lại với kiểu khác]  [Tạo bản mới từ dự án này]   │
└────────────────────────────────────────────────────┘
```
Khi đang xuất: thanh tiến độ theo khổ + thời gian còn lại ước tính + nút Hủy.
Lỗi: thông báo dễ hiểu + "Thử lại" + "Xem chi tiết" (mã lỗi, gói chẩn đoán).

## 8. Cài đặt
Xem `21-SETTINGS-ONBOARDING.md`. Tab: Chung · Trợ lý AI · Giọng đọc · Từ điển phát âm · Video · Lưu trữ · Nâng cao.

## 9. Giới thiệu / Giấy phép
Phiên bản, liên kết hỗ trợ (do hệ thống bán hàng cấu hình), danh sách thư viện + license (đọc từ `THIRD_PARTY_LICENSES`), nút "Xuất gói chẩn đoán".

## 10. Quy tắc nội dung giao diện
- Nút dùng động từ cụ thể: "Duyệt, làm tiếp", "Yêu cầu viết lại", "Nghe thử".
- Thông báo lỗi: **chuyện gì xảy ra + vì sao + bạn làm gì** (≤ 2 câu), mã lỗi nhỏ ở cuối.
- Không dùng từ kỹ thuật (xem bảng `plain-language.md` mục 5).
- Hành động nguy hiểm (xóa, ghi đè) có xác nhận và nêu hậu quả.
- Đang chờ > 3 giây phải hiện tiến độ hoặc bước đang làm.
