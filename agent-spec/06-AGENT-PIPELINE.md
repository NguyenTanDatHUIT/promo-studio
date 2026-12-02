# 06 — PIPELINE AGENT VÀ CỔNG DUYỆT

Schema: `templates/schemas/*.ts`. Prompt thật: `prompts/*.md`. Kiến thức nạp kèm: `knowledge/*.md`.

## 1. Tổng quan
```
ingest → strategy → script → script_review ─┬─(đạt)→ script_approval ⛔ → storyboard → storyboard_review ─┬─(đạt)→ storyboard_approval ⛔ → voice → align → compose → render → visual_qa → done
                                │ (không đạt, ≤2 lần) ↩ script          │ (không đạt, ≤2 lần) ↩ storyboard
```
⛔ = cổng người dùng. Không thể đi qua nếu chưa duyệt.

## 2. Agent và hợp đồng vào/ra
| Node | Vào | Ra | Prompt | Knowledge nạp kèm |
|---|---|---|---|---|
| `strategy` | `ProjectInput` | `CreativeBrief` | `prompts/strategist.md` | frameworks, hooks-library, brand-voice |
| `script` | `ProjectInput` + `CreativeBrief` (+ `ReviewReport` lần trước nếu viết lại) | `Script` (status=draft) | `prompts/scriptwriter.md` | video-structures, plain-language, banned-phrases, hooks-library, brand-voice |
| `script_review` | `Script` + `ProjectInput` | `ReviewReport` | `prompts/critic.md` **và** `prompts/read-aloud-reviewer.md` | plain-language, banned-phrases, từ điển phát âm |
| `storyboard` | `Script` (approved) + `scene-catalog.md` + theme + assets | `Storyboard` | `prompts/storyboarder.md` | scene-catalog (tự sinh), video-structures |
| `storyboard_review` | `Storyboard` + `Script` | `ReviewReport` | `prompts/critic.md` | scene-catalog |
| `visual_qa` | ảnh chụp khung giữa mỗi cảnh | `ReviewReport` (target=visual) | `prompts/visual-qa.md` | – |

## 3. `script_review` gồm HAI lớp, chạy nối tiếp
**Lớp 1 — Guard thuần code (không dùng LLM), chạy trước, nhanh:**
- Số từ mỗi câu ≤ 20 khi đọc (đếm sau chuẩn hóa); tổng thời lượng ước tính trong ±15% mục tiêu (tốc độ đọc vi ≈ 3,2 từ/giây ở `rate=normal`; en ≈ 2,6).
- Cụm từ cấm (`knowledge/banned-phrases.md`) và khẳng định không căn cứ (số 1, tốt nhất, cam kết 100%, "duy nhất") không có trong `facts`.
- Số liệu/giá/tên trong lời thoại phải khớp `ProjectInput.facts`/`offer` (so khớp chuỗi sau chuẩn hóa). Không khớp → `blocker` `FACT_NOT_IN_INPUT`.
- Câu đầu (hook) ≤ 12 từ và là beat `hook`; câu cuối là beat `cta` và chứa CTA của người dùng.
- Từ viết tắt/tiếng Anh/số chưa có cách đọc sau chuẩn hóa → `unresolvedTerms`.
- Thẻ `pause/emphasis/rate` hợp lệ: ≤ 2 emphasis mỗi câu; `pause` ≤ 1500ms; hook không có `rate=slow`.
**Lớp 2 — Hai agent LLM:**
- `critic`: chấm độ dễ hiểu (plainLanguage), hook, cta; chỉ ra từ khó và đề xuất từ dễ (bảng trong `plain-language.md`).
- `read-aloud-reviewer`: đóng vai người nghe: có chỗ nào đọc vấp, dài hơi, trùng âm, ngắt sai, từ viết tắt đọc sai; đề xuất `tags` nhấn nhá; xác nhận cách đọc cho `unresolvedTerms`.
Tổng hợp thành một `ReviewReport`: `passed = không còn blocker/major` **và** `plainLanguage ≥ 7` **và** `readAloud ≥ 7`.
Đạt → `script.status = 'reviewed'`, node `script_approval` chuyển `waiting`.
Không đạt → kèm `issues` đưa lại cho `script` (tối đa 2 lần tự sửa); quá 2 lần → dừng, hiển thị cho người dùng các vấn đề còn lại và để họ sửa tay hoặc bấm "Viết lại".

## 4. Cổng `script_approval` (người dùng)
- UI hiện lời thoại từng câu cạnh bản "đọc thế nào" (sau chuẩn hóa), nút ▶ nghe thử từng câu (`voice:preview`), cảnh báo `unresolvedTerms`, điểm số, danh sách vấn đề nhỏ còn lại.
- Hành động: **Duyệt** → ghi `Approval{decision:'approved', version}`, `script.status='approved'`, `approvedVersion=version`. **Yêu cầu sửa** (có ô ghi chú) → `script` chạy lại với ghi chú; **Sửa trực tiếp** → lưu thành `version+1`, `status='draft'`, tự chạy lại `script_review`.
- Người dùng có thể sửa cách đọc (từ điển phát âm của dự án) mà không đổi `version` lời thoại; thay đổi này chỉ làm mất cache giọng đọc của câu liên quan.

## 5. Thực thi cổng ở main process (BẮT BUỘC)
```ts
function assertApproved(projectId): void {
  const s = scripts.latest(projectId);
  const a = approvals.latest(projectId, 'script_approval');
  if (!(s.status==='approved' && a?.decision==='approved' && a.version===s.version && s.approvedVersion===s.version))
    throw new AppError('GATE_SCRIPT_NOT_APPROVED');
}
```
Gọi ở đầu `voice`, `align`, `compose`, `render` và ở handler IPC `pipeline:start|resume|retryNode` khi node đích ≥ `voice`. Storyboard còn phải có `scriptVersion === script.version`. Nếu storyboard_approval bật: kiểm tương tự với storyboard.
Test bắt buộc: gọi thẳng IPC khi `draft`, `reviewed`, hoặc khi `version` bị sửa sau duyệt → đều bị từ chối.

## 6. `storyboard` và `storyboard_review`
- `storyboarder` (`prompts/storyboarder.md`, v5) chỉ chọn `sceneType` có trong `scene-catalog.md` và điền `props`. Mỗi `ScriptLine` thuộc đúng một cảnh; thứ tự giữ nguyên; không sửa lời thoại. Cần sửa lời thoại → trả `needsScriptChange` → quay `script`. Khi `ProjectInput.assets` có ảnh sản phẩm (`kind === 'product_image'`), áp dụng quy tắc **product-first**: cảnh đầu phải có ảnh sản phẩm (trừ khi có `noProductReason`), dùng ảnh ở mọi cảnh phù hợp, phủ đủ mọi ảnh sản phẩm, và chọn `productPlacement` (`hero` | `side` | `inset` | `backdrop`) + `productFit` (`auto` | `cutout` | `photo`) hợp lý.
- Guard thuần code (`evaluateStoryboardGuard`): parse `props` bằng schema của từng cảnh; giới hạn ký tự từng ô; kiểm `themeId` hợp lệ (`THEME_UNKNOWN` blocker); asset tồn tại (`MISSING_ASSET`); `HookTitle` đứng đầu, `CtaEndcard` đứng cuối; không dùng `Testimonial`/`StatCounter`/`PricingOffer` nếu thiếu dữ kiện thật; không lặp cùng `sceneType` ≥ 3 lần liên tiếp; chuyển cảnh không quá 2 kiểu liền nhau trùng; thời lượng từng cảnh ≥ `minSec` và đủ cho phần lời thoại; và guard **`PRODUCT_COVERAGE`** mức `blocker` khi input có `product_image` mà:
  1. Có bất kỳ ID ảnh sản phẩm nào không được dùng trong cảnh nào (`props.assetId`, `props.productAssetId`, `props.productAssetIds`, `scene.assetIds`).
  2. (`PRODUCT_OFF_TOPIC`, major) Ảnh sản phẩm bị gắn vào cảnh `ProblemPain`/`StatCounter`/`Testimonial` — lời thoại ở đó không nói về sản phẩm.
  Không còn luật bắt buộc ảnh ở cảnh đầu hay tỷ lệ thời lượng tối thiểu: ảnh chỉ đặt ở cảnh có lời thoại liên quan (Relevance-First, prompt storyboarder v5).
- LLM `critic` (target=storyboard): nhịp, đa dạng hình ảnh, ảnh có hợp nội dung.

## 7. `visual_qa` (tùy chọn)
Sau `render` (hoặc trước, từ ảnh chụp `compose`): chụp khung giữa mỗi cảnh ở mỗi khổ kèm số liệu đo DOM `[data-product-img]` (`productAreaRatio` và `productImages` từ `stills.ts`) → agent có thể đọc ảnh chấm: chữ tràn/che, tương phản, logo méo, ảnh vỡ, sản phẩm không thấy rõ/quá nhỏ (`PRODUCT_NOT_VISIBLE`) hoặc chất lượng kém (`PRODUCT_LOW_QUALITY`). Có vấn đề `major` → đề xuất sửa `props` (không tự đổi lời) → `storyboard` bản mới → quay `storyboard_review`; vẫn phải qua cổng nếu bật. Tối đa 1 vòng tự sửa. CLI không đọc được ảnh → node `skipped`.

## 8. Fallback khi mọi CLI lỗi
Không bịa kịch bản. Hiện lỗi `LLM_UNAVAILABLE` kèm hướng dẫn (đăng nhập CLI/đổi CLI) và cho phép người dùng **tự viết lời thoại** trong ô soạn (vẫn qua guard + cổng). Có kịch bản mẫu theo cấu trúc `video-structures.md` để điền chỗ trống (người dùng điền, không tự sinh).

## 9. Cache và phiên bản
Hash bước = hash(đầu vào + `promptVersion` + CLI/model + schemaVersion). Mỗi file prompt có dòng đầu `<!-- promptVersion: N -->`; tăng khi sửa. Giữ mọi `Script`/`Storyboard` version trong DB để so sánh/khôi phục.

## 10. Sự kiện phát ra cho sơ đồ workflow
Mỗi node phát `node{state:'running', progress?}` khi bắt đầu, `done|error|waiting|skipped` khi kết thúc; `edge{active:true}` từ node trước sang node sau lúc chuyển; `gate{...}` khi chờ người dùng; `log` cho mỗi lần gọi CLI/thử lại ("Lần 2/3: sửa lỗi cấu trúc"). Khi quay ngược (viết lại), `edge` ngược được bật để UI vẽ vòng lặp.

## 11. Ngân sách và giới hạn
- Prompt tổng ≤ ~30k ký tự; nội dung URL/PDF được tóm tắt ở `ingest` thành `facts` (≤ 40 mục, mỗi mục ≤ 400 ký tự) thay vì đưa nguyên văn.
- Mỗi lần gọi có timeout 300s (storyboard 420s). Tổng số lần gọi CLI mỗi video bình thường: ~6–9.
- Song song: không. Tuần tự để dễ theo dõi và tránh vượt hạn mức của người dùng.
