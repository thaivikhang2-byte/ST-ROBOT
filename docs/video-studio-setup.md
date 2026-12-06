# Bật công cụ tạo video bài giảng ST-Robot

## Bản đầu làm được gì?

Trang mới là `frontend/public/video-studio.html`, có liên kết **Tạo video** trên thanh điều hướng và trong trang Học liệu.

- Tạo và xem trước bài giảng có sơ đồ chuyển động cho ba chủ đề đã biên soạn: LED Arduino Uno, cảm biến khoảng cách HC-SR04 và màn hình LED micro:bit.
- Chọn thời lượng 30/60/90 giây, trình độ và cách trình bày; sửa lời giảng từng cảnh.
- Tải kịch bản, phụ đề và bản dự án để giữ riêng. Bản video do trình duyệt xuất được ghi rõ định dạng và khả năng có âm thanh.
- Khi đăng nhập và có cấu hình AI phù hợp, nhờ model đang có viết lại lời giảng. Lượt gọi này vẫn đi qua hạn mức và ngân sách AI của hệ thống.
- Khi kết nối dịch vụ dựng riêng, tạo MP4 có giọng đọc tiếng Việt hệ thống và phụ đề. Giọng đọc bản đầu dùng eSpeak NG ngoại tuyến; không cần mua khóa TTS mới. Đây không phải giọng người hoặc giọng nhân bản.

Chế độ mẫu không tự dùng credit AI. Ba bài đã chọn là phạm vi nội dung của bản đầu; mô tả dùng để điều chỉnh cách giảng, không tự tạo bài kỹ thuật bất kỳ ngoài danh mục. Sơ đồ và mã kỹ thuật được giữ theo nội dung đã kiểm chứng.

## 1. Cập nhật web và backend

1. Mở [repository ST-ROBOT](https://github.com/thaivikhang2-byte/ST-ROBOT), kiểm tra nhánh **main** đã có thư mục `video-studio-worker` và trang `frontend/public/video-studio.html`.
2. Cập nhật nơi đang xuất bản giao diện từ nhánh **main** theo cách đang dùng. Nếu giao diện tự triển khai khi GitHub cập nhật, chờ lần triển khai mới hoàn tất.
3. Mở [Render Dashboard](https://dashboard.render.com/), chọn dịch vụ **strobot-backend**.
4. Chọn **Manual Deploy → Deploy latest commit**. Chờ trạng thái **Live**. Quy trình khởi động hiện có sẽ áp dụng migration bổ sung bảng công việc video; dữ liệu tài khoản và bài học được giữ lại.
5. Mở web, nhấn **Ctrl + F5**, chọn **Tạo video** trên thanh điều hướng.
6. Thử chế độ nội dung mẫu trước. Có thể tạo kịch bản và xem trước trong khi chưa nối dịch vụ dựng MP4.

## 2. Tạo dịch vụ dựng MP4 riêng trên Render

Thực hiện một lần bằng chính tài khoản Render đang dùng.

1. Tại [Render Dashboard](https://dashboard.render.com/), bấm **New + → Blueprint**.
2. Chọn repository **thaivikhang2-byte/ST-ROBOT**. Nếu chưa thấy, kiểm tra quyền truy cập GitHub của Render cho repository này.
3. Ở **Blueprint Name**, nhập `strobot-video-studio`.
4. Ở **Branch**, giữ `main`.
5. Ở **Blueprint Path**, nhập đúng:

   ```text
   video-studio-worker/render.yaml
   ```

6. Kiểm tra phần xem trước chỉ tạo dịch vụ **strobot-video-studio**, dùng **Docker**, gói **Free** trong file này. Kiểm tra giá Render hiển thị trước khi bấm triển khai; không chọn nâng gói nếu chưa có nhu cầu.
7. Bấm nút tạo/triển khai Blueprint và chờ dịch vụ dựng xong. Lần đầu cần cài công cụ dựng video, giọng đọc và phông chữ nên có thể lâu hơn cập nhật web thông thường.
8. Mở dịch vụ **strobot-video-studio**, chờ **Live**.
9. Sao chép URL HTTPS được Render hiển thị ở đầu trang. Thông thường dạng:

   ```text
   https://strobot-video-studio.onrender.com
   ```

   Nếu Render thêm hậu tố vào tên, dùng đúng URL Render cấp. Không tự gõ lại dựa vào ví dụ.

10. Mở URL đó rồi thêm `/health`, ví dụ `https://strobot-video-studio.onrender.com/health`. Kết quả cần có `status: "ok"` và `service: "strobot-video-studio"`. Trang gốc có thể không phải trang giao diện; người học dùng công cụ trên web ST-Robot.

## 3. Lấy khóa kết nối của dịch vụ dựng

1. Trong dịch vụ **strobot-video-studio**, bấm **Environment** ở menu trái.
2. Tìm dòng **VIDEO_STUDIO_WORKER_SECRET**. Blueprint đã yêu cầu Render tạo ngẫu nhiên giá trị này.
3. Bấm nút hiện giá trị hoặc sao chép của dòng đó. Sao chép **toàn bộ giá trị**, không phải tên `VIDEO_STUDIO_WORKER_SECRET`.
4. Giữ khóa để dán sang backend ở bước kế tiếp. Không gửi khóa trong tin nhắn, không đưa vào mã frontend hoặc ảnh chụp công khai.

## 4. Nối backend với dịch vụ dựng

1. Quay lại Render Dashboard, mở **strobot-backend**.
2. Chọn **Environment → Edit/Add Environment Variable**.
3. Thêm hai dòng:

   | Key | Value |
   | --- | --- |
   | `VIDEO_STUDIO_WORKER_URL` | URL HTTPS sao chép ở bước 2, ví dụ `https://strobot-video-studio.onrender.com` |
   | `VIDEO_STUDIO_WORKER_SECRET` | Toàn bộ giá trị bí mật sao chép từ dịch vụ dựng ở bước 3 |

4. URL không cần thêm `/health`, `/jobs` hoặc `/api`. Giá trị khóa không có chữ `Bearer`, không thêm dấu ngoặc kép hay xuống dòng.
5. Bấm **Save, rebuild, and deploy** hoặc nút lưu/triển khai tương ứng trên giao diện Render. Nếu chỉ lưu mà chưa tự triển khai, chọn **Manual Deploy → Deploy latest commit**.
6. Chờ backend **Live**. Giữ nguyên các biến môi trường AI, database và Arduino đang hoạt động.
7. Quay lại web, tải lại trang **Tạo video**, đăng nhập bằng tài khoản đã xác nhận.

Hai giá trị bí mật ở hai dịch vụ phải giống hệt nhau. Chúng dùng cho kết nối nội bộ của backend; người học không nhập khóa khi tạo video.

## 5. Thử một video đầu tiên

1. Mở **Tạo video** trên ST-Robot.
2. Chọn bài **LED Arduino Uno**, chế độ nội dung mẫu, 30 giây và trình độ người mới.
3. Tạo kịch bản, xem trước các cảnh và kiểm tra lời giảng. Có thể sửa lời giảng trước khi xuất.
4. Chọn chức năng xuất **MP4 có giọng đọc**. Giữ nguyên trang trong khi dịch vụ khởi động và dựng video; không bấm tạo lặp nhiều lần.
5. Theo dõi trạng thái công việc. Khi hoàn tất, tải MP4 và mở bằng trình phát video để kiểm tra hình, âm thanh và phụ đề.
6. Trong **Video đã tạo**, nút **Mở kịch bản** mở lại bản của công việc đó. Với video còn trên dịch vụ dựng, thời gian phụ đề được lấy theo giọng đọc thực tế; từ đây có thể tải lại hồ sơ và phụ đề.
7. Thử lại bài HC-SR04 sau khi video đầu đã chạy đúng.

Giọng đọc có thể làm thời lượng thực tế dài hơn thời lượng chọn; hệ thống trả lại thời lượng thực tế và thời gian các cảnh. Video tạm trên dịch vụ dựng có thời hạn; nên tải xuống để lưu lâu dài. Lịch sử công việc trong tài khoản không đồng nghĩa tệp MP4 được giữ vĩnh viễn.

## 6. Bật AI viết lời giảng bằng kết nối đã có

1. Đăng nhập admin, vào **Tài khoản → Cấu hình AI của hệ thống**.
2. Kiểm tra model và kết nối chat đang dùng vẫn bật, agent/gateway đã sẵn sàng và hạn mức còn đủ.
3. Không cần thêm khóa API sinh video hoặc TTS cho cách dựng MP4 này. Model chat hỗ trợ soạn lời giảng; dịch vụ dựng tạo hình, ghép giọng đọc và xuất MP4.
4. Trở lại công cụ video, chọn chế độ AI, mô tả cách muốn giảng rồi chủ động bấm tạo.
5. Kiểm tra kịch bản trước khi xuất. Nếu AI chưa được cấu hình hoặc hết hạn mức, dùng chế độ mẫu và chỉnh lời giảng thủ công; hệ thống không tự đổi sang model khác hoặc giả nhận nội dung mẫu là AI tạo.

## Xử lý tình huống thường gặp

- **Xem trước được nhưng chưa xuất MP4:** kiểm tra hai biến kết nối ở backend và trạng thái Live của dịch vụ dựng.
- **Báo không được phép kết nối dịch vụ dựng:** sao chép lại giá trị secret từ worker sang backend, lưu và triển khai backend.
- **Báo chưa khởi động kịp:** đợi dịch vụ Live rồi thử lại. Render Free có thể ngủ khi không dùng; công cụ không ping liên tục để giữ máy chủ thức.
- **Video đã hết hạn:** mở lại kịch bản và chủ động xuất một công việc mới; tệp tạm có thể mất sau khi worker khởi động lại.
- **Giọng đọc chưa tự nhiên:** bản đầu dùng giọng hệ thống ngoại tuyến. Có thể tích hợp dịch vụ TTS chất lượng cao ở bước sau khi đã kiểm tra ngân sách và quyền API.
- **AI từ chối yêu cầu:** kiểm tra phạm vi ba bài hiện có, cấu hình model và hạn mức. Các yêu cầu ngoài STEM Robotics hoặc thay đổi quy tắc hệ thống không nằm trong phạm vi công cụ.

## Những phần chưa được xác nhận bởi kiểm thử tự động

Kiểm thử repository không dùng credit AI thật, không thay đổi tài khoản Render và không tự nâng gói. Việc bật dịch vụ trên Render cần người sở hữu tài khoản thực hiện các bước trên. Giọng đọc hệ thống, chất lượng bài giảng và thời gian dựng trên hạ tầng thực tế cần được xem lại bằng video thử đầu tiên.
