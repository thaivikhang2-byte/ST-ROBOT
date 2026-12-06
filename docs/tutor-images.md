# Ảnh trong trợ lý học tập

Ảnh từ mục Tự học được gửi qua `/api/v1/ai/agent/chat` bằng tài khoản đang đăng nhập. Không chuyển ảnh sang dịch vụ chat công khai. Hạn mức tài khoản, chế độ tiết kiệm và kiểm soát chi phí vẫn áp dụng.

## Bật một model đã có

1. Đăng nhập admin, mở **Tài khoản → Cấu hình AI của hệ thống**.
2. Chọn đúng nhà cung cấp. Trong **Gửi ảnh cho trợ lý**, bấm **Cấu hình đọc ảnh** cạnh đúng ID đã lưu. Form mở model đó và giữ các giới hạn token đã lưu; API key để trống để dùng lại khóa hiện có. Khi nhà cung cấp có nhiều model, form ưu tiên model mặc định đang bật.
3. Kiểm tra nhà cung cấp thực sự hỗ trợ ảnh cho đúng ID đó. Tên chứa Gemini/Claude/GPT không tự chứng minh endpoint nhận ảnh.
4. Đánh dấu **Cho phép model này đọc ảnh**, kiểm tra giới hạn token theo model thật, đồng ý lưu rồi bấm **Lưu kết nối / mô hình**. Để trống API key nếu dùng lại khóa đã lưu.
5. Khi backend và frontend đã triển khai bản mới, mở Tự học, thêm ảnh và gửi một câu hỏi. Việc tra model hoặc chọn ảnh không tự gọi AI trả phí.

Khai báo `vision` nằm ở từng model. Endpoint của nhà cung cấp cũng cần hỗ trợ giao thức ảnh. Woku/OpenAI-compatible, OpenAI, OpenRouter, Anthropic và Gemini có bộ chuyển đổi ảnh trong bản này. Hệ thống không tự thay model hoặc bật khả năng chưa được quản trị viên xác nhận. Nếu nhà cung cấp từ chối ảnh, ảnh vẫn được giữ trong bản nháp để người học sửa hoặc thử lại.

Lỗi `AI_IMAGE_UNSUPPORTED` tại bước `startup` nghĩa là web chưa tìm thấy cấu hình ảnh phù hợp trước khi gửi câu hỏi. Đây chưa phải kết quả kiểm tra ảnh tại nhà cung cấp. Mục **Gửi ảnh cho trợ lý** hiển thị trạng thái khai báo của từng model; khai báo model và giới hạn token chỉ được cập nhật khi quản trị viên bấm lưu.

Trạng thái tài khoản được đọc lại khi bấm gửi ảnh và không được lưu trong bộ nhớ đệm HTTP. Chi tiết lỗi có `imageReason` để phân biệt model chưa bật `vision`, model chưa khớp kết nối, khóa chưa được bật và endpoint chưa nhận ảnh. Phản hồi trạng thái thiếu trường `supportsImages` được báo là backend cần cập nhật, không kết luận model không hỗ trợ ảnh. Một phản hồi trạng thái thành công không tạo mã lỗi backend giả.

Khi bị chặn ở bước cấu hình, admin có liên kết **Mở Cấu hình đọc ảnh** mở trong tab mới; câu hỏi và ảnh ở tab học vẫn được giữ. Sau khi lưu cấu hình, quay lại tab học rồi bấm gửi lại. Lượt ảnh chỉ chọn endpoint đã khai báo `chat` và `vision`, được máy chủ cho phép và liên kết với khóa đang bật; không chuyển ảnh sang đường chỉ nhận văn bản. Các kiểm tra cấu hình không tự gọi AI hoặc gửi ảnh thử.

## Giới hạn và dữ liệu

- Tối đa 2 ảnh PNG, JPEG hoặc WebP mỗi lượt. Trình duyệt thu nhỏ tối đa 1600 pixel mỗi chiều và nén JPEG; mỗi ảnh đã chuẩn bị tối đa 512 KiB, tổng 1 MiB. Ảnh gốc đầu vào tối đa 8 MiB.
- Backend kiểm tra MIME, base64, kích thước ảnh và kích thước yêu cầu. Chỉ các route chat/response hỗ trợ ảnh có JSON body limit 1536 KiB; các API khác giữ giới hạn cũ.
- Ảnh chỉ gắn vào câu hỏi hiện tại. Backend không lưu ảnh gốc/base64 vào lịch sử hội thoại, không dùng bộ nhớ đệm văn bản cho lượt ảnh và không gửi lại ảnh cũ trong lượt hỏi sau.
- Lượt ảnh dùng một lần gọi model, không lặp công cụ hay tự thử model dự phòng. Gateway dự trù thêm 4096 input token mỗi ảnh trước khi xét hạn mức; số sử dụng do nhà cung cấp trả về được xử lý theo cơ chế quota hiện có. Giới hạn đầu vào quá thấp có thể từ chối cả ảnh lẫn ngữ cảnh bài học.
- Khả năng đọc ảnh trong status là thông tin cấu hình, không phải kết quả gọi thử nhà cung cấp. Kiểm thử repository dùng nhà cung cấp mô phỏng và không tiêu credit Woku.
