# 15 — GIỌNG ĐỌC VÀ ÂM THANH

Chuẩn hóa văn bản và từ điển: xem `22-PRONUNCIATION.md`. File này nói về nhà cung cấp giọng, nhấn nhá, căn thời gian và trộn âm.

## 1. Giao diện nhà cung cấp (provider)
```ts
interface TtsProvider {
  id: 'vieneu' | 'edge' | 'elevenlabs' | 'mock';
  capabilities: { ssml: boolean; wordTimestamps: boolean; voices(lang): VoiceInfo[]; offline: boolean };
  prepare(): Promise<void>;                         // kiểm tra / tải mô hình / khởi chạy server cục bộ
  synthesize(req: {
    spokenText: string;                             // ĐÃ chuẩn hóa phát âm (từ 22)
    displayText: string;                            // chữ hiển thị (cho phụ đề)
    tags: SpeechTag[];                              // pause/emphasis/rate trung lập
    voice: string; lang: 'vi'|'en'; rate: number;   // rate 0.8–1.2
    outPath: string;
  }, signal): Promise<{ durationMs: number; words?: WordTiming[]; audioPath: string }>;
}
```
Mô hình tái dùng từ app cũ: `ttsTypes.ts` (`TtsSynthesisInput/Result`), `ttsService.ts` (chọn provider, cache theo file hợp lệ). **Khác app cũ:** đơn vị là *câu* (`ScriptLine`), không phải cảnh; có `tags`; có cache theo `text_hash`.

## 2. Các nhà cung cấp
| Provider | Chi phí | Chất lượng vi | Ghi chú triển khai |
|---|---|---|---|
| **vieneu** (VieNeu-TTS **v3**, Apache-2.0) | 0đ, chạy trên máy (CPU/ONNX) | tốt, có nhiều giọng | Chạy server cục bộ (OpenAI-compatible `/v1/audio/speech`) trong tiến trình con, cổng ngẫu nhiên, chỉ lắng nghe `127.0.0.1`; tải mô hình sau khi người dùng đồng ý; không dùng v4 (bản đóng). Không có SSML → dùng dấu câu + chia đoạn (mục 4). Không có mốc từng chữ → dùng whisper (mục 5). |
| **edge** (`msedge-tts`) | 0đ, cần mạng | tốt (`vi-VN-HoaiMyNeural`, `vi-VN-NamMinhNeural`) | Điểm cuối không chính thức, **có thể hỏng bất cứ lúc nào** → không làm mặc định; luôn có dự phòng. Hỗ trợ SSML (`<break>`, `<prosody>`, `<emphasis>` ở mức cho phép) và WordBoundary. Tái dùng `ttsEdge.ts` của app cũ: lấy mốc từ, chia theo câu khi lỗi, đo thời lượng bằng ffmpeg. |
| **elevenlabs** | trả phí, khóa của người dùng | tốt | Dùng endpoint có `with-timestamps` (tái dùng `aggregateCharactersToWords`). Hiện ước tính ký tự/chi phí trước khi chạy. |
| **mock** | 0đ | sóng âm giả | Chỉ để test/CI; WAV theo độ dài chữ; mốc từ giả. |
Provider mặc định: `vieneu` nếu đã cài mô hình, nếu không thì `edge`; người dùng đổi trong Cài đặt. Tự chuyển dự phòng **chỉ khi người dùng cho phép** (`settings.voice.autoFallback`), vì giọng đổi giữa chừng làm hỏng độ thống nhất.

## 3. Quy trình `voice` (từng câu)
```
ScriptLine(approved) → normalizeVi(text) → spokenText
                     → mapTags (SSML | dấu câu)
                     → cache? (key = sha256(spokenText + tags + voice + rate + provider + modelVer))
                     → synthesize → file câu (<audio>/<scriptVersion>/<lineId>-<hash>.mp3|wav)
```
- Cache theo câu: sửa một câu chỉ tạo lại câu đó. Xóa cache khi đổi provider/voice/từ điển liên quan.
- Chạy tuần tự (tránh quá tải máy); tiến độ `n/N câu`.
- Sau khi có tất cả câu: nối thành **track giọng theo cảnh** (ghép bằng ffmpeg, khoảng lặng giữa câu 250ms mặc định hoặc theo `pause` tag) và tính thời lượng từng cảnh.
- **Nghe thử** (`voice:preview`): cùng đường đi nhưng ghi vào thư mục tạm, không đổi trạng thái pipeline; không cần `assertApproved` (xem trước kịch bản chưa duyệt là hợp lệ).

## 4. Nhấn nhá: ánh xạ thẻ trung lập → từng provider
Thẻ: `pause{ms}`, `emphasis{word,level}`, `rate{slow|normal|fast}`.

| Thẻ | Edge (SSML) | VieNeu (không SSML) | ElevenLabs |
|---|---|---|---|
| pause 300 | `<break time="300ms"/>` | dấu phẩy/chấm câu + ghép khoảng lặng bằng ffmpeg đúng `ms` (cắt câu ở vị trí pause, synthesize hai đoạn, nối) | `<break time="0.3s"/>` hoặc ghép |
| emphasis moderate | `<emphasis level="moderate">từ</emphasis>` (nếu giọng hỗ trợ) hoặc `<prosody pitch="+8%">` | tách từ thành đoạn riêng + tốc độ −8% | tăng `stability` thấp cho đoạn / chia đoạn |
| emphasis strong | `<prosody rate="-12%" pitch="+12%" volume="+3dB">` | tách đoạn, tốc độ −12% | như trên |
| rate slow/normal/fast | `<prosody rate="-15%/0%/+12%">` (đặt ở cấp câu) | tham số tốc độ của server (0,87/1,0/1,12) | `speed` |
- Nếu provider không hỗ trợ chức năng nào, **bỏ qua im lặng** nhưng ghi `log` ("VieNeu: emphasis bị bỏ qua").
- Giới hạn an toàn: tổng thay đổi tốc độ trong khoảng 0,85–1,15 so với `settings.voice.rate`; pitch ±15%.
- Quy tắc nhịp mặc định (nếu thẻ không nói gì): dấu `,` ≈ 150ms, `.` ≈ 300ms, `?` ≈ 400ms; hook `normal/fast`, giá/ưu đãi `normal`, CTA `slow`.
- Kịch bản ví dụ → SSML (Edge): `<speak version="1.0" xml:lang="vi-VN"><voice name="vi-VN-HoaiMyNeural"><prosody rate="0%">Giá chỉ <emphasis level="moderate">ba triệu chín trăm chín mươi nghìn đồng</emphasis><break time="300ms"/>, bảo hành hai mươi bốn tháng.</prosody></voice></speak>`. Mọi văn bản chèn vào SSML phải **escape XML** (`& < > " '`).

## 5. Mốc thời gian từng chữ (`align`)
Cần để phụ đề karaoke chạy đúng chữ.
1. Provider có mốc từ (Edge WordBoundary, ElevenLabs) → ánh xạ từ **chữ đọc** về **chữ hiển thị** (tái dùng ý tưởng `alignSpokenBoundariesToDisplay` ở app cũ: số từ đọc của mỗi token hiển thị, ví dụ "AI" → 2 từ "ây ai" gộp lại một token).
2. Không có (VieNeu, mock) → chạy **whisper.cpp** (mô hình `small` hoặc `base` đa ngôn ngữ, ggml) trên file câu → mốc từ theo chữ nhận dạng → **căn chỉnh với chữ đọc** bằng thuật toán so khớp chuỗi (Needleman–Wunsch/đường đi ngắn nhất trên từ không dấu) rồi gán lại cho token hiển thị.
3. Thất bại hoặc độ tin cậy thấp → dự phòng chia đều theo số ký tự trong khoảng thời gian câu (đánh dấu `approx:true`, UI hiện cảnh báo nhẹ).
4. Kết quả: `WordTiming{ text, startMs, endMs, approx? }[]` theo từng câu, cộng độ lệch bắt đầu của câu trong cảnh. Lưu ở `voice_clips.words_json`.
5. Mô hình whisper tải một lần **sau khi người dùng đồng ý**; chạy trong tiến trình con; hủy được.

## 6. Thời lượng và khung hình
- FPS xuất mặc định **30** (tùy chọn 60). Công thức thời lượng cảnh: `sceneSec = max(minSec, Σ(clipSec) + gaps + 0.35 (vào) + 0.35 (ra))`; số khung = `ceil(sceneSec × fps)`. (Ý tưởng `calculateSceneFrames` của app cũ: `ceil((d + 0.2) × fps)`; ở đây đệm do theme quy định.)
- Tổng thời lượng video lệch mục tiêu > 15% → cảnh báo ở bước duyệt (không tự cắt lời).
- Cảnh cuối (CTA) giữ thêm ≥ 1,2s sau câu cuối để đọc kịp.

## 7. Nhạc nền
- **Không bắt buộc.** Chỉ đóng kèm nhạc có license cho phép phân phối thương mại kèm phần mềm; mỗi bản có mục trong `assets/ATTRIBUTION.md` (tên, tác giả, nguồn, license, URL, ngày lấy). Chưa có gói hợp lệ → để trống và dùng "Không dùng nhạc" / "Chọn file của bạn" (hiện nhắc về bản quyền).
- File người dùng chọn: nhận `mp3|wav|m4a|flac|ogg`; kiểm độ dài; lặp/cắt mượt (crossfade 1,2s) cho vừa video; fade-in 0,8s, fade-out 1,5s.
- Chọn theo `theme.music.mood` và BPM nếu có thư viện.

## 8. Hiệu ứng âm (SFX)
Bộ SFX tối giản tự tạo (script sinh sóng của app cũ `scripts/generateSfx.ts`: pop, whoosh, tick). Âm lượng thấp, gắn vào chuyển cảnh/đầu mục; tắt được. Không dùng SFX bên ngoài khi chưa có license.

## 9. Trộn và chuẩn hóa âm lượng (ffmpeg, bản LGPL)
| Lớp | Mức |
|---|---|
| Giọng | chuẩn hóa về **−16 LUFS** tích hợp (mono→stereo), true peak ≤ −1,5 dBTP |
| Nhạc | −28 LUFS khi có giọng; "ducking" xuống thêm ~8 dB khi giọng đang nói (sidechain nén, attack 50ms, release 400ms); lên −22 LUFS ở đoạn không lời |
| SFX | −24 LUFS đỉnh ngắn |
| Đầu ra | tổng ≈ **−14…−16 LUFS**, true peak ≤ −1 dBTP, AAC 192 kbps, 48 kHz |
- Đo bằng `loudnorm` hai lượt (đo → áp dụng) trên track giọng; kiểm lại bằng `ebur128` sau khi trộn; sai lệch > 1,5 LU → cảnh báo.
- Cắt khoảng lặng thừa ở đầu/cuối mỗi câu (ngưỡng −45 dB, giữ 60ms).
- Không có nhạc → chỉ giọng + SFX nhẹ.

## 10. Lỗi thường gặp và xử lý
| Tình huống | Xử lý |
|---|---|
| Edge trả lỗi mạng/429 | thử lại 2 lần (backoff 2s, 5s) → báo `TTS_PROVIDER_FAILED` và đề xuất đổi nguồn giọng |
| VieNeu server không khởi động | kiểm cổng/mô hình; hiện hướng dẫn tải lại; không tự chuyển sang Edge nếu chưa cho phép |
| Âm thanh dài/ngắn bất thường so với số từ (±50%) | đánh dấu câu nghi lỗi, đề nghị nghe thử |
| Câu quá dài cho provider (>~300 ký tự) | tự chia theo dấu câu, nối lại |
| Hủy giữa chừng | dừng tiến trình con, xóa file dở dang, giữ cache câu đã xong |

## 11. Kiểm thử
`mock` cho CI; test ánh xạ thẻ → SSML (so chuỗi chính xác, có escape); test chia/nối câu theo `pause`; test align (fixture mốc giả → đúng token hiển thị, "AI" gộp hai từ); test chuẩn hóa âm lượng trên file mẫu (đo `ebur128` trong ngưỡng); test cache (đổi một câu chỉ tạo lại một clip). Bộ test phát âm: `22-PRONUNCIATION.md`.
