# 09 — HỆ THỐNG THIẾT KẾ GIAO DIỆN APP

Token thật: `templates/ui-tokens.css` (copy nguyên, mở rộng khi cần). Không viết cứng màu/khoảng cách.

## 1. Chế độ giao diện
- Ba chế độ: **Sáng**, **Tối**, **Theo hệ thống** (mặc định). Lưu trong `settings.theme`.
- Áp dụng bằng `document.documentElement.dataset.theme = 'light'|'dark'|'system'`; đổi tức thì, không tải lại, không nhấp nháy khi mở (đặt thuộc tính ở preload trước khi vẽ).
- Ảnh/biểu tượng phải đọc được ở cả hai chế độ (dùng `currentColor` cho SVG).

## 2. Chữ
- Font app: Inter + Be Vietnam Pro (có Vietnamese subset), đóng kèm. Cỡ nền 14px; tiêu đề 20/24/32px. `line-height ≥ 1.25` (dấu tiếng Việt).
- Độ dài dòng ≤ 75 ký tự cho đoạn văn. Không in nghiêng cho đoạn dài tiếng Việt.
- Số liệu thời gian/tiến độ dùng số cố định độ rộng (`font-variant-numeric: tabular-nums`).

## 3. Khoảng cách, bo góc, đổ bóng
Thang 4px (`--space-1…8`). Thẻ `--radius-lg`, nút/ô nhập `--radius-md`, huy hiệu `--radius-pill`. Bóng nhẹ `--shadow-1` cho thẻ, `--shadow-2` cho hộp thoại/ngăn kéo.

## 4. Màu theo nghĩa
`--c-primary` hành động chính; `--c-accent` nhấn (đang chờ bạn); `success/warning/danger/info` cho trạng thái. **Không bao giờ chỉ dùng màu** để truyền nghĩa: luôn kèm biểu tượng + chữ.
Tương phản tối thiểu 4.5:1 chữ thường; 3:1 cho thành phần UI lớn/viền. Kiểm bằng script cho cả hai chế độ.

## 5. Chuyển động
| Dùng cho | Thời gian | Easing |
|---|---|---|
| hover, nhấn | `--dur-fast` 120ms | `--ease-out` |
| mở/đóng ngăn kéo, tab | `--dur-base` 220ms | `--ease-in-out` |
| xuất hiện thẻ, toast | `--dur-slow` 420ms | `--ease-out` |
| dòng chảy trên sơ đồ | `--dur-flow` 1600ms lặp | linear |
- `prefers-reduced-motion: reduce` → token thời gian về 0; sơ đồ workflow dùng bản tĩnh (chỉ đổi màu + biểu tượng + chữ).
- Cài đặt có công tắc "Giảm hiệu ứng chuyển động" (mặc định theo hệ điều hành).
- Không dùng chuyển động nhấp nháy > 3 lần/giây.

## 6. Bố cục chính
```
┌───────────────────────────────────────────────────────────┐
│ topbar 56px: tên dự án · trạng thái · [Sáng/Tối] [Vi/En]   │
├──────────┬────────────────────────────────────────────────┤
│ sidebar  │  nội dung (tối đa 1280px, căn giữa khi rộng)     │
│ 248px    │                                                │
│ Thư viện │                                                │
│ Dự án mới│                                                │
│ Cài đặt  │                                                │
└──────────┴────────────────────────────────────────────────┘
```
Cửa sổ tối thiểu 1100×700. Dưới 1100px chiều rộng: sidebar thu thành biểu tượng.

## 7. Danh sách component (mỗi cái có đủ trạng thái)
| Component | Trạng thái bắt buộc |
|---|---|
| Button (primary/secondary/danger/ghost/icon) | default, hover, active, focus-visible, disabled, loading |
| Input, Textarea, Select, Switch, Checkbox, Radio, Slider | default, focus, invalid (kèm thông báo), disabled |
| FileDrop (kéo thả) | idle, dragover, uploading (tiến độ), error |
| Card, ProjectCard | default, hover, selected |
| Badge/StatusPill | success, warning, danger, info, neutral |
| Tabs, Segmented control | active, focus, disabled |
| Stepper (ngang) | hoàn thành, hiện tại, chờ |
| Drawer (ngăn kéo phải) | mở/đóng, giữ focus, ESC đóng |
| Modal | focus trap, ESC, nút chính rõ |
| Toast | info, success, error; tự đóng 5s, có nút đóng, vùng `aria-live` |
| Tooltip | trễ 400ms, có thể bằng bàn phím |
| ProgressBar/Ring | xác định, không xác định |
| AudioPlayer mini | play/pause, tiến trình, lỗi |
| VideoPlayer | điều khiển bàn phím, tốc độ |
| WorkflowDiagram | xem `11-WORKFLOW-VISUALIZER.md` |
| Empty state | biểu tượng + 1 câu + 1 nút hành động |
| Banner lỗi/cảnh báo | có mã lỗi nhỏ để hỗ trợ, nút hành động |

## 8. Biểu tượng
Bộ SVG đơn sắc, nét 1.75px, 20/24px (ví dụ Lucide, ISC — kiểm license Phase 1). `aria-hidden` khi đi kèm chữ; có `aria-label` khi đứng một mình.

## 9. Khả năng truy cập
- Điều hướng hoàn toàn bằng bàn phím; thứ tự Tab hợp lý; focus nhìn thấy rõ (`--focus-ring`).
- Vai trò ARIA đúng (`role="dialog"`, `aria-live` cho tiến độ/ lỗi, `aria-current="step"` cho bước hiện tại).
- Vùng bấm tối thiểu 40×40px.
- Phóng chữ hệ thống 125–150% không vỡ bố cục.
- Mọi hình/biểu đồ quan trọng có mô tả chữ (sơ đồ workflow có danh sách bước dạng chữ cho trình đọc màn hình).

## 10. Phát triển component
- Mỗi component có file story/preview đơn giản (trang `/dev/components` chỉ trong chế độ dev) hiện mọi trạng thái ở sáng + tối + vi + en.
- Không dùng thư viện UI nặng; nếu cần (Radix primitives) phải đúng allowlist và kiểm license.
- Chữ trong component luôn qua `t('key')`.
