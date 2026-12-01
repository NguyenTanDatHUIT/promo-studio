# 18 — KIỂM THỬ

Quy tắc: không tick một phase ở `19-PHASE-CHECKLIST.md` khi test của phase đó chưa xanh. Báo cáo kèm lệnh đã chạy và kết quả.

## 1. Lệnh (agent tạo trong `package.json`)
| Lệnh | Việc |
|---|---|
| `npm run typecheck` | `tsc --noEmit` cho main/preload/renderer/shared |
| `npm run lint` | ESLint (không cảnh báo) |
| `npm run test` | vitest: unit + integration không cần CLI/mạng thật |
| `npm run check` | gộp: `typecheck`, `lint`, `check-i18n`, `check-theme-contrast`, `gen-scene-catalog --check`, `license-check` |
| `npm run verify:agents` | chạy pipeline agent với brief mẫu trên mỗi CLI **có mặt** (đặt `REAL_CLI=1`); CLI vắng mặt → bỏ qua và ghi rõ |
| `npm run verify:render` | render mẫu 15s hai khổ bằng TTS mock + kiểm bằng `ffprobe` |
| `npm run verify:gallery` | chụp mọi cảnh × khổ × theme vào `tests/gallery/` + kiểm hộp chữ |
| `npm run e2e` | Playwright cho Electron (bản dev) |
| `npm run e2e:packaged` | như trên nhưng trên bản `npm run make` đã cài |

## 2. Tháp kiểm thử
1. **Unit (nhiều nhất, nhanh):** hàm thuần — `extractJson`, `generateJson` (retry), guard script, guard storyboard, `normalizeVi`, `ssml mapping`, tính thời lượng/khung, schema zod, `assertApproved`, cache hash, chặn URL nội bộ, i18n `t`.
2. **Integration:** DB + migration, pipeline orchestrator với agent giả, IPC có kiểm schema, ingest với fixture, compose ra thư mục HTML hợp lệ.
3. **Render:** `verify:render`, `verify:gallery`.
4. **E2E:** luồng người dùng trên UI.
5. **Thủ công có hướng dẫn:** nghe thử giọng, xem video, kiểm cảm quan đồ họa (danh sách ở mục 9).

## 3. Fixture AI CLI
`tests/fixtures/cli/<agy|claude|codex>/`: `success.json|txt`, `fenced.txt` (JSON trong ```), `chatty.txt` (văn bản thừa quanh JSON), `bad-json.txt`, `schema-mismatch.json`, `timeout.sh` (không in gì), `not-logged-in.txt`, `quota.txt`, `huge.txt` (>5 MB).
Dùng **tiến trình giả** (script Node nhận đối số giống CLI thật, in fixture) để kiểm: tham số truyền đúng (mảng, không shell), prompt đi qua stdin, timeout + kill cây, hủy bằng `AbortSignal`, giới hạn stdout, xóa file tạm. Test "thật" (`REAL_CLI=1`) chỉ kiểm hợp đồng JSON với brief nhỏ.

## 4. Test cổng duyệt (bắt buộc, không được bỏ)
| Test | Kỳ vọng |
|---|---|
| Gọi IPC `pipeline:start` tới `voice` khi script `draft` | từ chối `GATE_SCRIPT_NOT_APPROVED` |
| Khi script `reviewed` (chưa duyệt) | từ chối |
| Đã duyệt v2, sau đó sửa thành v3 rồi gọi `voice` | từ chối `GATE_VERSION_MISMATCH` |
| Duyệt giả (ghi thẳng `approvals` với version sai) | từ chối |
| `retryNode('render')` khi chưa duyệt | từ chối |
| Storyboard `scriptVersion` ≠ script đã duyệt | từ chối |
| Duyệt đúng → chạy được | thành công |
| Tắt `storyboard_approval` trong Cài đặt | vẫn **không** thể tắt `script_approval` (kiểm cả UI lẫn cấu hình tay) |
| Duyệt khi còn `unresolvedTerms`/`blocker` | nút bị khóa và IPC từ chối |

## 5. Test nội dung/giọng
- `normalizeVi`: bộ 64 ca ở `22-PRONUNCIATION.md` mục 9 + test thuộc tính (cùng đầu vào → cùng đầu ra; không còn chữ số trong `spokenText`).
- Guard script: câu > 20 từ; cụm từ cấm; khẳng định tuyệt đối không có trong `facts`; số/giá không khớp `facts`; hook dài; thiếu CTA cuối; > 2 emphasis/câu; pause > 1500ms.
- Mapping SSML: so chuỗi chính xác; escape XML (`&`, `<`, `"`); thẻ không hợp lệ bị bỏ.
- Align: fixture mốc từ → token hiển thị giữ nguyên chính tả ("AI" gồm 2 từ đọc → một token).
- Thời lượng: `ceil(ms×fps/1000)`; tổng khung khớp audio ±1 khung.

## 6. Test render/đồ họa
- **Gallery:** mỗi `sceneType` × {9:16, 16:9} × {6 theme} × {vi, en} dùng `sample.json`. Kiểm tự động: không phần tử chữ nào có `scrollWidth > clientWidth` hoặc `scrollHeight > clientHeight`; cỡ chữ ≥ tối thiểu; không chữ nằm ngoài vùng an toàn; mọi font nạp xong (`document.fonts.check`); tương phản ≥ 4.5:1 (đo từ ảnh hoặc từ màu đã tính).
- **Chuỗi Việt dài nhất:** thêm mẫu "stress" (chữ có nhiều dấu: "Nguyễn Thị Thương, Phường Phước Hưng") để kiểm dấu không bị cắt.
- **ffprobe:** codec h264, `yuv420p`, kích thước/ fps/ thời lượng đúng, có audio AAC, `faststart`.
- **Xác định:** render hai lần → băm khung giống nhau.
- **Âm thanh:** `ebur128` trong ngưỡng (−16 ± 1,5 LUFS cho giọng; tổng −14…−16).
- **Không có mạng ngoài:** chặn mạng, render vẫn xong; ghi lại mọi request bị chặn → không có.
- **Kiểm ảnh nạp thật (`<img data-asset>` & hồi quy P0):**
  - `verify:gallery` kiểm mọi `<img>` sau khi nạp trang; thất bại ngay nếu có ảnh `naturalWidth === 0` hoặc thiếu `src`.
  - Test hồi quy (`tests/unit/render/p0AssetsAndThemes.test.ts`): dự án có `AssetRef.path` tương đối (`assets/a.jpg`) + file thật → `engine.compose` chép vào `assets/`, `scene-data.assets` chứa ID, `<img data-asset>` nạp được (`naturalWidth > 0`), không trộn `_shared/samples`; tệp thiếu → `ASSET_MISSING`; ảnh hỏng sau nạp trang → `ASSET_NOT_LOADED`; `themeId` không hợp lệ → blocker `THEME_UNKNOWN`.

## 7. Test giao diện/E2E (Playwright cho Electron)
| Luồng | Kiểm |
|---|---|
| Onboarding | đủ 4 bước; bỏ qua được; chọn ngôn ngữ/giao diện áp dụng ngay |
| Dự án mới → bắt đầu | wizard kiểm bắt buộc; tạo dự án; mở màn Workflow |
| Workflow động | phát chuỗi sự kiện mẫu → đúng trạng thái/hình ảnh từng node (ảnh chụp so khớp); `waiting` có banner; reduced-motion tắt hiệu ứng |
| Duyệt lời thoại | sửa câu → tự kiểm lại → nút Duyệt chỉ sáng khi đạt; nghe thử không cần duyệt; đặt cách đọc từ chưa rõ |
| Duyệt cảnh | đếm ký tự, viền đỏ khi vượt; không sửa được lời đọc |
| Xuất & xem | tiến độ, hủy, mở thư mục |
| Sáng/Tối/Hệ thống, vi/en | đổi tức thì; không chữ viết cứng (quét DOM tìm chuỗi không qua `t`) |
| Bàn phím | đi hết các màn bằng Tab/Enter/Esc; focus nhìn thấy |
| Truy cập | kiểm `axe-core` không có lỗi nghiêm trọng ở mọi màn (sáng + tối) |
| Khôi phục | kill app giữa lúc chạy → mở lại thấy nút Tiếp tục |

## 8. Kiểm license
`scripts/license-check.ts`:
- Liệt kê dependency production (cây đầy đủ) + nhị phân đóng kèm (`resources/bin`, mô hình, font, nhạc) từ `assets/ATTRIBUTION.md`.
- **Allowlist:** MIT, ISC, BSD-2/3-Clause, Apache-2.0, 0BSD, Unlicense, CC0, OFL-1.1 (font), LGPL (chỉ khi đánh dấu "tiến trình riêng/liên kết động" trong `licenses.allow-lgpl.json`).
- **Denylist** (fail build): `remotion`, `@remotion/*`, bất kỳ GPL/AGPL/SSPL/BUSL/"non-commercial", `imgly/*`, BRIA RMBG.
- Gói không rõ license → fail, phải ghi tay vào `licenses.manual.json` kèm nguồn và lý do.
- Sinh `THIRD_PARTY_LICENSES` (tên, phiên bản, license, URL) và nhúng vào app (màn Giới thiệu).
- GSAP và các nhị phân (ffmpeg, chrome headless) có mục tay.

## 9. Danh sách kiểm thủ công (mỗi phase quan trọng)
- [ ] Nghe thử 10 câu mẫu có từ viết tắt/giá/ngày giờ: đúng và tự nhiên (không đọc ngắt cụt, không đọc ký hiệu).
- [ ] Xem 3 video mẫu (sản phẩm điện tử, mỹ phẩm, dịch vụ) ở cả hai khổ: chữ rõ, bố cục cân, màu hài hòa, chuyển cảnh mượt, không chữ tràn.
- [ ] Video ở TikTok/Reels: vùng an toàn không bị che.
- [ ] Giọng đọc không bị lệch so với phụ đề quá 150ms.
- [ ] Thử với 3 trợ lý AI (agy/claude/codex) nếu có: kịch bản dễ hiểu, không bịa số liệu.
- [ ] Thử nội dung xấu: URL nội bộ, trang chứa chỉ dẫn lừa AI, PDF scan, ảnh lỗi → không sập, thông báo dễ hiểu.
- [ ] Cài lên máy Windows sạch: chạy được, gỡ cài đặt sạch.

## 10. CI
Lệnh tối thiểu mỗi lần đẩy mã: `npm ci && npm run check && npm run test && npm run verify:render`. Gallery/E2E chạy khi đổi thư mục `scenes/`, `themes/`, `src/renderer/` hoặc theo lịch. Artifact lưu: ảnh gallery, video mẫu, báo cáo license.
