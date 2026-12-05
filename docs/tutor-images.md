# Ảnh trong trợ lý học tập

Ảnh từ mục Tự học được gửi qua `/api/v1/ai/agent/chat` bằng tài khoản đang đăng nhập. Không chuyển ảnh sang dịch vụ chat công khai. Hạn mức tài khoản, chế độ tiết kiệm và kiểm soát chi phí vẫn áp dụng.

## Bật một model đã có

1. Đăng nhập admin, mở **Tài khoản → Cấu hình AI của hệ thống**.
2. Chọn đúng nhà cung cấp. Chọn ID model đã lưu hoặc tra ID từ nhà cung cấp. Nếu chỉ có một model của nhà cung cấp, form điền ID đã lưu để tránh nhập nhầm tên.
3. Kiểm tra nhà cung cấp thực sự hỗ trợ ảnh cho đúng ID đó. Tên chứa Gemini/Claude/GPT không tự chứng minh endpoint nhận ảnh.
4. Đánh dấu **Cho phép model này đọc ảnh**, kiểm tra giới hạn token theo model thật, đồng ý lưu rồi bấm **Lưu kết nối / mô hình**. Để trống API key nếu dùng lại khóa đã lưu.
5. Khi backend và frontend đã triển khai bản mới, mở Tự học, thêm ảnh và gửi một câu hỏi. Việc tra model hoặc chọn ảnh không tự gọi AI trả phí.

Khai báo `vision` nằm ở từng model. Endpoint của nhà cung cấp cũng cần hỗ trợ giao thức ảnh. Woku/OpenAI-compatible, OpenAI, OpenRouter, Anthropic và Gemini có bộ chuyển đổi ảnh trong bản này. Hệ thống không tự thay model hoặc bật khả năng chưa được quản trị viên xác nhận. Nếu nhà cung cấp từ chối ảnh, ảnh vẫn được giữ trong bản nháp để người học sửa hoặc thử lại.

## Giới hạn và dữ liệu

- Tối đa 2 ảnh PNG, JPEG hoặc WebP mỗi lượt. Trình duyệt thu nhỏ tối đa 1600 pixel mỗi chiều và nén JPEG; mỗi ảnh đã chuẩn bị tối đa 512 KiB, tổng 1 MiB. Ảnh gốc đầu vào tối đa 8 MiB.
- Backend kiểm tra MIME, base64, kích thước ảnh và kích thước yêu cầu. Chỉ các route chat/response hỗ trợ ảnh có JSON body limit 1536 KiB; các API khác giữ giới hạn cũ.
- Ảnh chỉ gắn vào câu hỏi hiện tại. Backend không lưu ảnh gốc/base64 vào lịch sử hội thoại, không dùng bộ nhớ đệm văn bản cho lượt ảnh và không gửi lại ảnh cũ trong lượt hỏi sau.
- Lượt ảnh dùng một lần gọi model, không lặp công cụ hay tự thử model dự phòng. Gateway dự trù thêm 4096 input token mỗi ảnh trước khi xét hạn mức; số sử dụng do nhà cung cấp trả về được xử lý theo cơ chế quota hiện có. Giới hạn đầu vào quá thấp có thể từ chối cả ảnh lẫn ngữ cảnh bài học.
- Khả năng đọc ảnh trong status là thông tin cấu hình, không phải kết quả gọi thử nhà cung cấp. Kiểm thử repository dùng nhà cung cấp mô phỏng và không tiêu credit Woku.
