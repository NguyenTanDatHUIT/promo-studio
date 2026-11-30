# Cụm từ cấm / hạn chế

Guard bằng code dùng danh sách này (so khớp không phân biệt hoa thường, không dấu). `BLOCK` = lỗi `major`; `CLAIM` = khẳng định tuyệt đối, `blocker` nếu không có căn cứ trong `facts`.

## Tiếng Việt
**BLOCK (sáo rỗng):** "trong thời đại công nghệ 4.0", "trong thế giới hiện đại ngày nay", "không thể phủ nhận", "như chúng ta đều biết", "giải pháp toàn diện", "giải pháp tối ưu", "mang đến trải nghiệm đỉnh cao", "nâng tầm cuộc sống", "nâng tầm thương hiệu", "vượt xa mong đợi", "đẳng cấp thượng lưu", "tinh hoa hội tụ", "kiến tạo giá trị", "đồng hành cùng bạn trên mọi nẻo đường", "bứt phá giới hạn", "khẳng định vị thế", "cuộc cách mạng", "xin chào quý khách", "hôm nay chúng tôi xin giới thiệu", "sản phẩm tuyệt vời", "chất lượng tuyệt hảo", "độc đáo và sáng tạo", "đừng bỏ lỡ cơ hội vàng", "cơ hội có một không hai".

**CLAIM (cần căn cứ):** "số 1", "số một", "tốt nhất", "rẻ nhất", "duy nhất", "hàng đầu", "đứng đầu", "uy tín nhất", "chất lượng nhất", "cam kết 100%", "100% hiệu quả", "hiệu quả tức thì", "không tác dụng phụ", "an toàn tuyệt đối", "chữa khỏi", "khỏi hẳn", "đảm bảo thành công", "không thể thiếu", "ai cũng cần", "chưa từng có", "đầu tiên tại Việt Nam", "giảm cân nhanh", "trị dứt điểm".

**Y tế / tài chính (luôn blocker nếu không có giấy phép/tài liệu người dùng cung cấp):** tuyên bố chữa bệnh, cam kết lợi nhuận, "lãi suất đảm bảo", "làm giàu nhanh".

## English
**BLOCK:** "in today's fast-paced world", "cutting-edge", "game-changing", "revolutionary", "world-class", "next-generation", "state-of-the-art", "seamless experience", "unlock the power of", "take it to the next level", "elevate your", "leverage", "synergy", "best-in-class", "one-stop shop", "look no further", "you won't believe", "don't miss out", "limited time only!!!" (khi không có hạn thật).
**CLAIM:** "#1", "the best", "the only", "guaranteed", "100%", "instant results", "no side effects", "cure", "risk-free" (nếu không có chính sách thật), "number one".

## Dấu hiệu khác
- Nhiều dấu chấm than (`!!`), toàn chữ in hoa quá 2 từ.
- Câu hỏi tu từ rỗng liên tiếp.
- "Bạn có muốn…?" lặp lại > 1 lần.
- Hứa hẹn thời gian/kết quả cụ thể không nằm trong `facts`.

## Cách xử lý
- BLOCK → critic yêu cầu viết lại bằng chi tiết cụ thể.
- CLAIM → kiểm `facts`; có thì giữ nguyên văn như trong dữ liệu, không có thì `blocker` `FACT_NOT_IN_INPUT`.
- Thêm mục mới: ghi thêm vào file, tăng `promptVersion` của prompt có nạp file này.
