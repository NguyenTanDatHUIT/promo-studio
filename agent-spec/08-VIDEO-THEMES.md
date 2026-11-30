# 08 — THEME VIDEO

Theme = bộ biến CSS + kiểu chuyển cảnh + gợi ý nhạc. Cảnh chỉ dùng biến, nên đổi theme là đổi toàn bộ diện mạo.

## 1. Định dạng `themes/<id>.json`
```json
{
  "id": "clean-blue",
  "name": { "vi": "Xanh gọn gàng", "en": "Clean Blue" },
  "vars": {
    "--c-bg": "#F5F8FF", "--c-bg-2": "#E6EEFF", "--c-surface": "#FFFFFF",
    "--c-text": "#0F1B33", "--c-muted": "#5B6785",
    "--c-primary": "#2563EB", "--c-secondary": "#0EA5E9", "--c-accent": "#F59E0B",
    "--c-on-primary": "#FFFFFF", "--c-danger": "#DC2626",
    "--f-heading": "'Be Vietnam Pro', sans-serif", "--f-body": "'Inter', sans-serif",
    "--fw-heading": "800", "--fw-body": "500",
    "--radius": "28px", "--shadow": "0 24px 60px rgba(15,27,51,.18)",
    "--ease": "cubic-bezier(.2,.8,.2,1)", "--dur-in": "0.5s", "--dur-out": "0.3s"
  },
  "caption": { "style": "pill", "fontSize9x16": 60, "fontSize16x9": 44, "highlight": "--c-accent" },
  "transitions": ["fade", "slide", "zoom"],
  "music": { "mood": "bright", "bpm": [100, 118] },
  "toneHint": ["friendly", "professional"]
}
```

## 2. Sáu theme có sẵn
| id | Tên (vi / en) | Màu chính | Nền | Font tiêu đề / nội dung | Hợp với |
|---|---|---|---|---|---|
| `clean-blue` | Xanh gọn gàng / Clean Blue | #2563EB | sáng #F5F8FF | Be Vietnam Pro / Inter | professional, công nghệ, dịch vụ |
| `warm-coral` | San hô ấm áp / Warm Coral | #F2594B | kem #FFF6F0 | Be Vietnam Pro / Nunito | friendly, bán lẻ, ẩm thực |
| `fresh-mint` | Xanh bạc hà / Fresh Mint | #10B981 | trắng xanh #F0FDF9 | Lexend / Inter | friendly/playful, sức khỏe, gia đình |
| `vivid-pop` | Rực rỡ / Vivid Pop | #7C3AED + #FF3D81 | tối #14102B | Montserrat / Inter | energetic, thời trang, sự kiện |
| `midnight-gold` | Đêm và vàng / Midnight Gold | #D4AF37 | tối #0B0F1A | Montserrat (nhẹ) / Inter | luxury, đồ cao cấp, bất động sản |
| `mono-paper` | Giấy đơn sắc / Mono Paper | #111111 | giấy #F7F5F0 | Lexend / Noto Sans | professional/tối giản, giáo dục, tuyển dụng |
Bảng màu đầy đủ (bg-2, surface, text, muted...) viết vào JSON; phải đạt tương phản mục 4.

## 3. Font tiếng Việt
Chỉ dùng font có **subset Vietnamese** và license OFL; đóng kèm file (`assets/fonts/`), không tải từ CDN: Be Vietnam Pro, Inter, Montserrat, Lexend, Nunito, Noto Sans. Khi build kiểm font có đủ ký tự `ăâđêôơưàảãáạằẳẵắặầẩẫấậèẻẽéẹềểễếệìỉĩíịòỏõóọồổỗốộờởỡớợùủũúụừửữứựỳỷỹýỵ` bằng test (đo glyph). Dự phòng: Noto Sans.

## 4. Quy tắc tương phản (WCAG AA)
- `--c-text` trên `--c-bg`/`--c-surface`: ≥ 7:1 (mục tiêu), tối thiểu 4.5:1.
- `--c-on-primary` trên `--c-primary`: ≥ 4.5:1.
- Chữ trong phụ đề: nền pill hoặc viền/bóng để đạt ≥ 4.5:1 trên mọi ảnh nền.
- Script `scripts/check-theme-contrast.ts` tính tỉ lệ cho mọi cặp bắt buộc; fail thì không build.

## 5. Ghi đè bằng thương hiệu (brand kit)
Người dùng có logo/màu → `brandKit.primary/secondary/accent` ghi đè `--c-primary/--c-secondary/--c-accent` **sau khi** kiểm tương phản:
1. Nếu `--c-on-primary` hiện tại không đạt 4.5:1 → tự chọn trắng hoặc gần-đen đạt chuẩn.
2. Nếu màu chính quá nhạt/đậm làm chữ khó đọc trên nền theme → điều chỉnh độ sáng (HSL L) tối thiểu cho đến khi đạt; ghi `warnings`.
3. Không bao giờ đổi `--c-bg` của theme tối thành sáng hay ngược lại tự động; người dùng chọn theme.
4. Font thương hiệu: chỉ nếu người dùng cung cấp file và license cho phép; mặc định giữ font theme.

## 6. Chuyển cảnh
| Tên | Mô tả | Dùng khi |
|---|---|---|
| `cut` | cắt thẳng | nhịp nhanh, đổi ý mạnh |
| `fade` | mờ chéo 0,3s | mặc định |
| `slide` | trượt ngang/dọc 0,4s (theo khổ) | chuyển ý liên tiếp |
| `zoom` | phóng vào 0,4s | nhấn mạnh |
| `wipe` | quét theo hình khối thương hiệu 0,45s | mở/kết |
Mỗi theme chọn tập con; `storyboard_review` kiểm không dùng quá 2 kiểu liền nhau trùng.

## 7. Nhạc và âm thanh
- Mỗi theme gắn mood (`bright|warm|upbeat|energetic|elegant|calm`) và dải BPM.
- **Chỉ** đóng kèm nhạc có license cho phép phân phối thương mại kèm phần mềm (ghi `assets/ATTRIBUTION.md`). Nếu chưa có gói nhạc hợp lệ → mặc định **không nhạc**, người dùng có thể chọn file nhạc riêng (họ chịu trách nhiệm bản quyền, hiện nhắc nhở).
- SFX nhẹ tự tạo (pop, whoosh) từ script sinh âm của app cũ (`scripts/generateSfx.ts`), âm lượng thấp.
- Mức trộn: xem `15-TTS-AUDIO.md`.

## 8. Vùng an toàn theo nền tảng
| Nền tảng | Khổ | Tránh |
|---|---|---|
| TikTok | 9:16 | đáy ~380px, phải ~120px (nút), trên ~160px |
| Instagram Reels | 9:16 | đáy ~340px, trên ~220px |
| YouTube Shorts | 9:16 | đáy ~320px, phải ~120px |
| YouTube / Facebook ngang | 16:9 | lề 5% mỗi phía |
Mặc định dùng cạnh an toàn nghiêm nhất (mục 2 của `07`). Người dùng có thể chọn "nền tảng đích" để nới lỏng.

## 9. Thêm theme
Tạo JSON mới, chạy `check-theme-contrast`, chụp gallery, thêm tên vi/en vào i18n (`theme.<id>`), cập nhật bảng mục 2.
