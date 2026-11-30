# 11 — SƠ ĐỒ WORKFLOW ĐỘNG

Màn hình chính khi chạy dự án. Hiển thị **đang ở bước nào, bước nào xong, bước nào chờ bạn, bước nào lỗi**, với chuyển động. Bản mẫu chạy được: `templates/workflow-visualizer-demo.html` (mở bằng trình duyệt; agent phải bám cảm giác và hành vi của bản này).

## 0. Phong cách: đơn giản, phẳng, rõ ràng
Bản mẫu `workflow-visualizer-demo.html` là chuẩn thị giác. Thẻ phẳng bo góc, viền đổi màu theo trạng thái, hoạt họa nhẹ (xoay, thở, xung nhịp, nét đứt chảy). **Không** làm hiệu ứng 3D, nghiêng theo chuột, hạt bay hay nền động. Ưu tiên dễ đọc, nhẹ, chạy tốt trên máy yếu. Chỉ animate `transform`/`opacity`/`stroke-dashoffset`; lấy tọa độ dây từ `offsetLeft/offsetTop`; tạm dừng hoạt họa khi cửa sổ ẩn.

## 1. Nguồn dữ liệu
Chỉ vẽ từ `WorkflowEvent` (xem `03-ARCHITECTURE.md` mục 4) + trạng thái nạp từ DB khi mở dự án. **Không giả lập** tiến độ. Mất kết nối sự kiện → hiện biểu tượng "đang đồng bộ" và nạp lại từ DB.

## 2. Bố cục
- 14 node chia 4 làn (nhóm) từ trái sang phải; làn nối nhau bằng cạnh:
  1. **Chuẩn bị**: `ingest`, `strategy`
  2. **Lời thoại**: `script`, `script_review`, `script_approval` ⛔
  3. **Các cảnh**: `storyboard`, `storyboard_review`, `storyboard_approval` ⛔
  4. **Sản xuất**: `voice`, `align`, `compose`, `render`, `visual_qa`, `done`
- Rộng ≥ 1100px: bố cục ngang, tự xuống hàng theo làn (làn 1–2 trên, 3–4 dưới) nếu hẹp. Hẹp hơn: dọc.
- Cạnh chính nối node kế tiếp. Cạnh **quay vòng** (script_review → script, storyboard_review → storyboard, các cổng → bước trước) vẽ bằng đường cong đứt nét phía trên/dưới, chỉ sáng khi đang dùng.
- Node `storyboard_approval` bị tắt trong cài đặt → hiện `skipped` (mờ, đường nối đi vòng qua).

## 3. Cấu tạo một node
```
┌──────────────────┐
│ ◉ icon   Viết lời │  ← tên ngắn (i18n: workflow.node.script)
│ thoại      2/3    │  ← chú thích phụ: "lần thử 2/3" hoặc kết quả ngắn
│ ▓▓▓▓░░ 62%        │  ← thanh tiến độ khi biết, hoặc chấm nhảy khi không biết
└──────────────────┘
```
Kích thước 148×76px (rộng) / 120×64px (hẹp). Biểu tượng riêng cho mỗi node. Dưới nút có chữ trạng thái ngắn cho trình đọc màn hình.

## 4. Sáu trạng thái và hình ảnh
| Trạng thái | Màu | Biểu tượng | Chuyển động (bình thường) | Chuyển động (reduced-motion) |
|---|---|---|---|---|
| `idle` | xám nhạt | vòng rỗng | không | không |
| `running` | `--wf-running` | vòng quay | viền chạy quanh, nền "thở" nhẹ 1,6s; cạnh vào có dòng chảy | viền đặc + biểu tượng tĩnh + chữ "Đang chạy" |
| `waiting` (chờ bạn) | `--wf-waiting` vàng | bàn tay/chuông | **xung nhịp**: vòng sáng nở ra rồi tan mỗi 1,8s, node hơi nổi lên; banner nhấp | viền vàng dày + nhãn "Chờ bạn duyệt" |
| `done` | `--wf-done` xanh | dấu ✓ | dấu ✓ được vẽ (stroke) 0,3s, một lần; cạnh ra thành màu xanh liền | ✓ hiện ngay |
| `error` | `--wf-error` đỏ | dấu ! | rung nhẹ 1 lần (≤ 0,4s), viền đỏ | viền đỏ + biểu tượng |
| `skipped` | xám, gạch chéo | dấu – | không | không |
Mọi trạng thái đều có **biểu tượng + chữ**, không chỉ màu.

## 5. Cạnh (edge)
- Cạnh idle: đường mảnh `--wf-edge`.
- Cạnh active (node nguồn xong, node đích đang chạy): nét đứt **chảy** theo hướng (`stroke-dashoffset` hoạt họa, `--dur-flow`) + vài hạt sáng chạy dọc đường (≤ 3 hạt).
- Cạnh done: liền, màu `--wf-done`.
- Cạnh quay vòng đang dùng: sáng nét đứt màu `--wf-waiting` (yêu cầu sửa) hoặc `--wf-error` (kiểm tra không đạt), kèm nhãn nhỏ "Viết lại lần 2".
- Khi chuyển bước: 250ms "chuyền" — hạt sáng đi từ node cũ sang node mới, node mới phóng nhẹ 1.04× rồi về.

## 6. Hành vi tương tác
- Di chuột/focus: tooltip (tên đầy đủ, mô tả, thời gian đã chạy).
- Bấm/Enter: mở **ngăn kéo chi tiết** (phải): đầu vào/ra tóm tắt, nhật ký riêng của bước, các lần thử, nút **Chạy lại bước này**, nút **Mở màn duyệt** (với cổng).
- Phím: mũi tên di chuyển giữa node, Enter mở, `Esc` đóng ngăn kéo.
- Node đang chờ bạn: bấm vào mở thẳng màn duyệt.
- Toàn sơ đồ có thể phóng/thu (Ctrl + lăn) và kéo khi tràn; nút "Về giữa".
- Khi có node mới chạy mà ngoài khung nhìn → tự cuộn mượt để node đó vào giữa (chỉ khi người dùng không đang kéo).

## 7. Thanh tiêu đề sơ đồ
`● Đang làm: Viết lời thoại — lần thử 2/3` + thời gian đã chạy + tổng tiến độ `5/14` + nút Hủy. Khi `waiting`: nền vàng nhạt, chữ "Đang chờ bạn duyệt lời thoại" + nút lớn "Mở màn duyệt".

## 8. Triển khai gợi ý
- SVG (hoặc HTML + SVG cho cạnh) với CSS variables từ `ui-tokens.css`; hoạt họa bằng CSS (`@keyframes`) và `stroke-dashoffset`; không cần thư viện nặng. Dùng `requestAnimationFrame` chỉ khi thật sự cần (hạt chạy).
- Vị trí node tính từ `workflow.ts` (mảng node + làn); đường cạnh là Bezier giữa các cổng; layout tính một lần theo kích thước container (ResizeObserver).
- Component thuần theo props: `<WorkflowDiagram nodes={Record<NodeId,{state,message,progress}>} activeEdges={...} onSelect />`; store nhận sự kiện IPC.
- Hiệu năng: tối đa 14 node, 1 vòng lặp hoạt họa; tạm dừng hoạt họa khi cửa sổ ẩn (`document.hidden`).
- Dùng `will-change: transform` hạn chế; không blur lớn trên toàn sơ đồ.

## 9. Khả năng truy cập
- Cạnh trên sơ đồ có `aria-hidden`; kèm danh sách `<ol>` ẩn trực quan liệt kê 14 bước + trạng thái (`aria-live="polite"` thông báo khi trạng thái đổi: "Viết lời thoại: đã xong").
- Node là `button` có `aria-label="Viết lời thoại, đang chạy, lần thử 2 trên 3"`.
- Chuyển trạng thái không dựa vào chuyển động.

## 10. Kiểm thử
| Test | Mong đợi |
|---|---|
| Phát lần lượt sự kiện mẫu | mỗi node đổi đúng trạng thái và đúng hình |
| `waiting` | có xung nhịp; khi reduced-motion thì viền dày + nhãn |
| Vòng quay lại (review fail) | cạnh quay vòng sáng, nhãn "lần 2" |
| `storyboard_approval` tắt | node `skipped`, đường nối đi vòng |
| Thu hẹp cửa sổ | đổi bố cục không chồng node |
| Chuyển sáng/tối | đủ tương phản, không mất nét cạnh |
| Mở lại dự án đang dở | trạng thái dựng lại từ DB, không hoạt họa nhảy |
| Bàn phím | đi hết 14 node, Enter mở ngăn kéo |
| Ảnh chụp (Playwright) | khớp ảnh mẫu trong `tests/e2e/__snapshots__` |
