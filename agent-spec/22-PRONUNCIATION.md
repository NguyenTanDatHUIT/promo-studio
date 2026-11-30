# 22 — PHÁT ÂM TIẾNG VIỆT (chuẩn hóa văn bản trước khi đọc)

Mục tiêu: máy đọc tiếng Việt phải đọc **đúng từ viết tắt, từ tiếng Anh, số, tiền, ngày giờ, đường dẫn**, như một người Việt đọc tự nhiên. Chạy trước mọi lần TTS tiếng Việt. Tiếng Anh dùng engine mặc định, chỉ áp dụng từ điển nhỏ cho thương hiệu.

Tái dùng/mở rộng `new_project/src/media/viPronunciation.ts`: giữ ý tưởng **tách "chữ đọc" và "chữ hiển thị"** (`ViTtsPreparedText{spokenText, displayTokens, spokenWordCounts}`) để phụ đề giữ nguyên chính tả gốc. Thay phần từ điển cứng (nghiêng về thuật ngữ lập trình) bằng từ điển JSON dùng cho marketing (`templates/pronunciation/*.json`), thêm chuẩn hóa số/tiền/ngày, thêm nhận biết ngữ cảnh.

## 1. Đầu vào/đầu ra
```ts
normalizeVi(text: string, ctx: { dict: PronDict; lang:'vi' }): {
  spokenText: string;                 // chuỗi đưa cho TTS
  displayTokens: string[];            // token hiển thị (để phụ đề)
  spokenWordCounts: number[];         // mỗi token hiển thị ứng với bao nhiêu từ đọc
  unresolved: { term: string; index: number }[];   // từ chưa biết cách đọc
  trace: { from: string; to: string; rule: string }[];   // để UI giải thích "vì sao đọc thế"
}
```
Hàm **thuần**, xác định (cùng đầu vào → cùng đầu ra), có test.

## 2. Thứ tự các bước (BẮT BUỘC đúng thứ tự)
1. **Chuẩn hóa Unicode** NFC; đổi ký tự lạ (dấu nháy cong, `…`, `–`, `—`, khoảng trắng đặc biệt) về dạng chuẩn; gom khoảng trắng.
2. **Bảo vệ vùng đặc biệt:** URL, email, số điện thoại, giá, ngày giờ, phần trăm, số có đơn vị được **nhận diện trước** (bước 3–7) để không bị tách nhầm bởi dấu `.` và `/`.
3. **URL/Email:** `https://shop.aqua.vn/may-loc` → "sốp chấm a-qua chấm vê en gạch ngang…". Quy tắc: bỏ `https://`/`www.` (không đọc); `.` → "chấm"; `/` → "gạch chéo" (hoặc bỏ nếu cuối); `-` → "gạch ngang"; `_` → "gạch dưới"; `@` → "a còng"; domain phổ biến: `.com` → "chấm com", `.vn` → "chấm vê en", `.net` → "chấm nét", `.org` → "chấm o rờ gờ"... Phần tên miền chữ thường đọc như từ nếu là từ có trong từ điển, nếu không **đánh vần từng chữ** (xem mục 6). Khuyến nghị cho scriptwriter: tránh đưa URL dài vào lời đọc; hiển thị trên màn hình, đọc ngắn ("truy cập website của chúng tôi").
4. **Số điện thoại:** chuỗi 9–11 chữ số (có thể có dấu cách/chấm/gạch) → đọc **từng chữ số**, nhóm 3–4 số với ngắt nhẹ: `0901 234 567` → "không chín không một, hai ba bốn, năm sáu bảy". `1900 xxxx`, `1800` → "một chín không không…". Số `+84` → "cộng tám mươi tư"; ưu tiên đọc dạng đầy đủ như người dùng viết.
5. **Tiền tệ:** `3.990.000đ|₫|VND|đồng` → "ba triệu chín trăm chín mươi nghìn đồng". `$99` → "chín mươi chín đô la". `99k`/`99K` → "chín mươi chín nghìn". `1,5 triệu` → "một phẩy năm triệu"; `1tr5` → "một triệu rưỡi" (quy tắc `tr` + chữ số). `2 tỷ` → "hai tỷ". Phân tách hàng nghìn bằng `.` (kiểu Việt) và `,` (kiểu Anh) **theo ngữ cảnh**: dạng `d{1,3}(\.d{3})+` là nghìn; `d+,d+` với ≤ 2 chữ số sau dấu phẩy là thập phân kiểu Việt.
6. **Phần trăm, đơn vị, thông số:** `20%` → "hai mươi phần trăm"; `5.000 mAh` → "năm nghìn mi-li-am-pe giờ"; `220V` → "hai trăm hai mươi vôn"; `15 kg` → "mười lăm ki-lô-gam"; `2 m²` → "hai mét vuông"; `1080p` → "một nghìn không trăm tám mươi pi"; bảng đơn vị `templates/pronunciation/vi-units.json`. Kích thước `30x40 cm` → "ba mươi nhân bốn mươi xen-ti-mét"; khoảng `10-20` → "mười đến hai mươi" (khi giữa hai số và ngữ cảnh là khoảng).
7. **Ngày giờ:** `30/11/2026` → "ngày ba mươi tháng mười một năm hai nghìn không trăm hai mươi sáu"; `30/11` → "ngày ba mươi tháng mười một"; `11/2026` → "tháng mười một năm hai nghìn không trăm hai mươi sáu"; `8h30` / `8:30` → "tám giờ ba mươi"; `20h` → "hai mươi giờ"; `24/7` → "hai mươi bốn trên bảy"; khoảng giờ `8h-17h` → "từ tám giờ đến mười bảy giờ". Năm 4 chữ số đứng sau "năm" → đọc theo "hai nghìn không trăm hai mươi sáu"; năm trước 2000 → "một nghìn chín trăm chín mươi chín".
8. **Số thường:** số nguyên → chữ Việt đúng quy tắc (xem mục 4). Số thập phân `3,5` (kiểu Việt) / `3.5` (khi rõ là thập phân) → "ba phẩy năm". Số thứ tự: "thứ 2" → "thứ hai"; "lần 1" → "lần một"; "top 10" → "tốp mười"; "số 1" → "số một".
9. **Từ viết tắt/thương hiệu/tiếng Anh theo từ điển** (mục 3): khớp cụm dài trước, từ ngắn sau; phân biệt chữ hoa/thường nếu mục yêu cầu `caseSensitive`.
10. **Từ chưa có trong từ điển:** theo mục 6 (đánh vần hoặc đánh dấu `unresolved`).
11. **Dấu câu → nhịp:** chuẩn hóa `...` → `…`; thay `/` còn lại giữa hai từ bằng " hoặc " hoặc " trên " theo ngữ cảnh (mặc định "hoặc"); bỏ ký tự trang trí (`★ ✓ ➜ •`); `&` → "và"; `+` giữa từ → "cộng"; `#tag` → "hát-tách tag" hoặc bỏ (tùy chọn dự án); emoji → bỏ.
12. **Hợp nhất & kiểm:** ghép lại, đếm `spokenWordCounts`, dọn khoảng trắng; kiểm không còn chữ số/ký hiệu lạ trong `spokenText` (trừ khi provider hỗ trợ).

## 3. Từ điển phát âm
Tệp: `templates/pronunciation/vi-acronyms.json` (có sẵn, đọc-chỉ), `vi-letters.json` (tên chữ cái), `vi-units.json` (đơn vị).
```json
{ "term": "CRM", "spoken": "xi a em", "caseSensitive": true, "pos": "noun", "notes": "Quản lý khách hàng" }
```
- Hợp nhất theo thứ tự ưu tiên tăng dần: **có sẵn < người dùng (global) < dự án**. Mục sau ghi đè mục trước cùng `term` (theo `caseSensitive`).
- Khớp theo **ranh giới từ**, không phân biệt dấu cho nhận diện nhưng **phân biệt chữ hoa khi `caseSensitive:true`** (ví dụ "AI" ≠ "ai"; "ai" là từ tiếng Việt nghĩa "who" — giữ nguyên).
- Cụm nhiều từ ("Wi-Fi", "Big Data", "Google Ads") khớp trước từ đơn.
- Số nhiều/hậu tố: `APIs`, `CRMs` → đọc như số ít; `-ing/-ed` không tự suy.
- UI cho người dùng thêm/sửa (Cài đặt → Từ điển phát âm; và ở màn duyệt lời thoại cạnh từ chưa rõ), phạm vi `global`/`project`. Lưu ở bảng `pronunciation_overrides`.
- Khi đổi từ điển: chỉ vô hiệu cache của các câu có chứa `term` đó.

## 4. Đọc số tiếng Việt (quy tắc chuẩn hóa)
- 0 "không"; 1–9; 10 "mười"; 11–19 "mười một…"; 20 "hai mươi"; 21 "hai mươi mốt"; 15 "mười lăm"; 25 "hai mươi lăm".
- Số 4: sau "mươi" đọc **"tư"** theo mặc định (24 → "hai mươi tư", 34 → "ba mươi tư"); còn lại đọc "bốn" (4, 14 "mười bốn", 40 "bốn mươi", 104 "một trăm linh bốn"). Tùy chọn `settings.voice.numberStyle.four = 'tu'|'bon'` đổi 24/34… sang "hai mươi bốn".
- Số 0 ở hàng chục trong số có hàng trăm: 105 → "một trăm **linh** năm" (mặc định "linh", tùy chọn "lẻ").
- 1.000 → "một **nghìn**" (mặc định "nghìn", tùy chọn "ngàn"); 1.000.000 "một triệu"; 1.000.000.000 "một tỷ".
- 1 ở hàng đơn vị sau "mươi" → "mốt" (21, 31…), trừ 11 ("mười một") và 101 ("một trăm linh một"). 5 sau "mươi" hoặc "mười" → "lăm" (15, 25…), đơn vị `5` đứng riêng "năm".
- 1.500.000 → "một triệu năm trăm nghìn"; 2.050 → "hai nghìn không trăm năm mươi"; 10.001 → "mười nghìn không trăm linh một".
- Hỗ trợ đến 999 tỷ; lớn hơn → đọc từng chữ số.

## 5. Nhận biết ngữ cảnh (tối thiểu)
| Mẫu | Xử lý |
|---|---|
| "ai" chữ thường | từ tiếng Việt, **không** đổi |
| "AI" chữ hoa (không nằm trong câu viết toàn chữ hoa) | "ây ai" |
| Câu toàn chữ hoa (≥ 70% chữ cái hoa) | chuyển về chữ thường trước khi áp từ điển (trừ token trong từ điển caseSensitive) và ghi `trace` |
| "app", "online", "video" | từ điển: "áp", "on-lai", "vi-đê-ô" (cách đọc quen thuộc) |
| Số đứng sau "số", "thứ", "lần", "tầng", "phòng" | số thứ tự/đọc từng chữ số tùy loại (phòng 302 → "ba không hai") |
| Mã sản phẩm kiểu `A12-B` | đánh vần từng ký tự (chữ theo `vi-letters`, số từng chữ số) |

## 6. Từ chưa có trong từ điển
1. Token toàn chữ hoa 2–5 chữ cái, không phải từ tiếng Việt thường gặp → **đánh vần từng chữ** bằng `vi-letters.json` ("KPI" → "cây pi ai"), ghi vào `unresolved` (mức *đoán*), để reviewer/người dùng xác nhận.
2. Token có chữ hoa lẫn chữ thường dạng từ tiếng Anh (`Aqua`, `Starbucks`) → **không đoán**: đánh `unresolved`, `suggestedSpoken` do `read-aloud-reviewer` đề xuất; **bắt buộc có cách đọc** trước khi duyệt (hoặc người dùng chọn "đọc nguyên văn").
3. Từ không dấu giống tiếng Việt nhưng không có nghĩa (tên thương hiệu viết không dấu như "Viettel", "Vinamilk") → giữ nguyên, TTS tiếng Việt tự đọc; nếu có thể gây hiểu nhầm, từ điển thêm mục.
4. Bảng chữ cái đọc: A "ây", B "bi", C "xi", D "đi", E "i", F "ép", G "gi", H "hát"/"ếch" (mặc định **"ếch"**, đồng bộ app cũ), I "ai", J "dây", K "cây", L "eo", M "em", N "en", O "âu", P "pi", Q "kiu", R "a", S "ét", T "ti", U "diu", V "vi", W "đớp-bồ-liu"/"vê kép" (mặc định **"vê kép"**), X "ích", Y "oai", Z "dét".
5. Chữ số trong chuỗi ký tự được đánh vần: "4G" → "bốn gi"; "5G" → "năm gi"; "H2O" → "ếch hai âu"; "B2B" → "bi tu bi" (mục từ điển).

## 7. Xem trước và ghi đè trong UI
Màn duyệt lời thoại (cột phải) hiện `spokenText`; di chuột vào một cụm hiện `trace` ("AI → ây ai, rule: dict-acronym"). Từ `unresolved` được tô vàng với ô nhập "Cách đọc" + nút ▶ nghe thử; lưu → thêm vào từ điển **dự án** (hoặc "áp dụng cho mọi dự án"). Nghe thử không cần duyệt.

## 8. Phối hợp với agent
- `scriptwriter` được dặn viết số bằng chữ số, hạn chế viết tắt lạ, và **không** tự viết cách đọc (xem prompt).
- `read-aloud-reviewer` nhận `normalizeVi` output (+`unresolved`) và đề xuất `suggestedSpoken`; code **không** tự chấp nhận đề xuất — người dùng xác nhận.
- Guard của `script_review`: còn `unresolved` mức *đoán/chưa biết* chưa được xác nhận → `blocker` `PRON_UNRESOLVED`.

## 9. Bộ test bắt buộc (`tests/unit/normalizeVi.test.ts`)
Mỗi dòng: đầu vào → `spokenText` mong đợi (so khớp sau khi gom khoảng trắng, không phân biệt hoa thường).

| # | Đầu vào | Đầu ra mong đợi |
|---|---|---|
| 1 | AI | ây ai |
| 2 | Ai đó đã gọi | ai đó đã gọi |
| 3 | Chúng tôi dùng AI để tối ưu | chúng tôi dùng ây ai để tối ưu |
| 4 | CRM | xi a em |
| 5 | KPI | cây pi ai |
| 6 | ROI | a âu ai |
| 7 | SEO | ét i âu |
| 8 | SaaS | xát |
| 9 | API | ây pi ai |
| 10 | QR | kiu a |
| 11 | USB | diu ét bi |
| 12 | VAT | vi ây ti |
| 13 | CEO | xi i âu |
| 14 | HR | ếch a |
| 15 | B2B | bi tu bi |
| 16 | 4G | bốn gi |
| 17 | 5G | năm gi |
| 18 | Wi-Fi | oai phai |
| 19 | app | áp |
| 20 | online | on-lai |
| 21 | video | vi-đê-ô |
| 22 | marketing | mác-két-ting |
| 23 | 3.990.000đ | ba triệu chín trăm chín mươi nghìn đồng |
| 24 | 3.990.000 đồng | ba triệu chín trăm chín mươi nghìn đồng |
| 25 | 99k | chín mươi chín nghìn |
| 26 | 1,5 triệu | một phẩy năm triệu |
| 27 | 1tr5 | một triệu rưỡi |
| 28 | $99 | chín mươi chín đô la |
| 29 | 20% | hai mươi phần trăm |
| 30 | giảm 50% | giảm năm mươi phần trăm |
| 31 | 15 | mười lăm |
| 32 | 21 | hai mươi mốt |
| 33 | 24 | hai mươi tư |
| 34 | 105 | một trăm linh năm |
| 35 | 2.050 | hai nghìn không trăm năm mươi |
| 36 | 1.500.000 | một triệu năm trăm nghìn |
| 37 | 30/11/2026 | ngày ba mươi tháng mười một năm hai nghìn không trăm hai mươi sáu |
| 38 | 30/11 | ngày ba mươi tháng mười một |
| 39 | 8h30 | tám giờ ba mươi |
| 40 | 20h | hai mươi giờ |
| 41 | 24/7 | hai mươi tư trên bảy |
| 42 | 0901 234 567 | không chín không một hai ba bốn năm sáu bảy |
| 43 | 1900 1234 | một chín không không một hai ba bốn |
| 44 | 220V | hai trăm hai mươi vôn |
| 45 | 5.000 mAh | năm nghìn mi-li-am-pe giờ |
| 46 | 15 kg | mười lăm ki-lô-gam |
| 47 | 2 m² | hai mét vuông |
| 48 | 1080p | một nghìn không trăm tám mươi pi |
| 49 | 30x40 cm | ba mươi nhân bốn mươi xen-ti-mét |
| 50 | www.aqua.vn | a-qua chấm vê en |
| 51 | https://aqua.vn/may-loc | a-qua chấm vê en gạch chéo may gạch ngang loc |
| 52 | info@aqua.vn | in-phô a còng a-qua chấm vê en |
| 53 | Top 10 | tốp mười |
| 54 | thứ 2 | thứ hai |
| 55 | phòng 302 | phòng ba không hai |
| 56 | Q&A | kiu và ây |
| 57 | R&D | a và đi |
| 58 | A/B | ây bi |
| 59 | H2O | ếch hai âu |
| 60 | ƯU ĐÃI HÔM NAY | ưu đãi hôm nay |
| 61 | Tải app ngay! | tải áp ngay |
| 62 | Giảm 20% đến hết 30/12 | giảm hai mươi phần trăm đến hết ngày ba mươi tháng mười hai |
| 63 | ✓ Bảo hành 24 tháng | bảo hành hai mươi tư tháng |
| 64 | Máy lọc Aqua giá 3.990.000đ | máy lọc [unresolved: Aqua] giá ba triệu chín trăm chín mươi nghìn đồng |
Ghi chú: ở dòng 50–52 phần tên thương hiệu "aqua" nằm trong từ điển dự án ("a-qua") nên được đọc; nếu chưa có thì `unresolved`. Dòng 64 phải trả `unresolved:[{term:'Aqua'}]`.
**Cách đọc số 4 sau "mươi" ("tư"/"bốn"), "linh/lẻ", "nghìn/ngàn" là tùy chọn trong `settings.voice.numberStyle`; bộ test dùng mặc định ghi ở mục 4 (tư, linh, nghìn).** Đã chọn một kiểu thì phải nhất quán trong cả video.

## 10. Chất lượng và vòng cải tiến
- Mỗi lần người dùng sửa cách đọc trong UI, ghi `event` ẩn danh cục bộ (không gửi đi) để có thể xuất danh sách "những từ hay bị sửa" làm cơ sở mở rộng từ điển có sẵn.
- Khi thêm mục vào từ điển có sẵn: thêm test tương ứng.
- Với tiếng Anh: bỏ qua hầu hết bước; áp dụng từ điển thương hiệu nhỏ (`en-brands.json`, tạo khi cần) và chuẩn hóa số/tiền theo tiếng Anh ("$99" → "ninety-nine dollars").
