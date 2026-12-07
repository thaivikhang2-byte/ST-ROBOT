# Bộ dựng video bài giảng ST‑Robot

Worker riêng tạo **MP4 H.264/AAC thật** từ kịch bản đã kiểm tra, hình minh họa Canvas và giọng tiếng Việt tổng hợp bằng mạng nơ-ron **Piper VAIS1000 medium INT8**, chạy ngoại tuyến qua Sherpa ONNX. Mô hình được tải và kiểm tra SHA-256 khi dựng ảnh Docker; mỗi lần tạo video không cần tải lại mô hình, không gọi API giọng đọc và không tốn credit AI cho phần âm thanh. Đây là giọng tổng hợp, không phải bản thu của giáo viên.

Bộ đọc đổi cách phát âm các nhãn như LED, GND, TRIG, ECHO và đơn vị đo; nội dung hiển thị và phụ đề vẫn giữ nguyên. Sóng âm được giới hạn đỉnh trước khi ghi WAV; bộ dựng lọc dải âm và giới hạn âm lượng trước khi mã hóa AAC để giảm tiếng rè do quá tải. Nguồn mô hình, giấy phép CC BY 4.0 và ghi công nằm trong [VOICE-NOTICE.md](VOICE-NOTICE.md). Worker không chạy mã nguồn trong bài giảng.

AI viết kịch bản là chức năng của backend tài khoản. Worker chỉ nhận kế hoạch có cấu trúc; sơ đồ và mã kỹ thuật được cố định theo ba chủ đề đã hỗ trợ trong phiên bản đầu. Mỗi video có phụ đề vẽ vào hình, thêm bản WebVTT có thể tải riêng.

## Chạy

Từ gốc repository:

```sh
docker build -f video-studio-worker/Dockerfile -t strobot-video-studio .
docker run --rm -p 8090:8090 --env VIDEO_STUDIO_WORKER_SECRET strobot-video-studio
```

Đặt `VIDEO_STUDIO_WORKER_SECRET` là chuỗi ngẫu nhiên ít nhất 32 ký tự trước khi chạy. Không đưa khóa vào mã nguồn, URL, ảnh chụp hoặc trình duyệt học sinh. Backend dùng cùng giá trị để gọi worker qua HTTPS.

Blueprint tùy chọn là `video-studio-worker/render.yaml`; Docker context là gốc repository. Không dùng file này để thay thế `render.yaml` đang quản lý bộ biên dịch Arduino. Worker dựng video là dịch vụ độc lập; việc xuất video không chiếm hàng đợi biên dịch Arduino.

## Giao thức

- `GET /health`: metadata công khai, không nhận nội dung và không gọi AI.
- Các route còn lại yêu cầu `Authorization: Bearer …`.
- `POST /jobs`, JSON `{ "plan": … }`: trả `202` và ID UUID ngẫu nhiên.
- `GET /jobs/:id`: trạng thái, giai đoạn, phần trăm, thời hạn; khi xong có thời lượng thật, SHA‑256 và dung lượng.
- `GET /jobs/:id/plan`: kế hoạch với thời lượng cảnh đã điều chỉnh theo giọng đọc, chỉ sau khi video sẵn sàng.
- `GET /jobs/:id/video`: tệp MP4, có hỗ trợ byte range.
- `GET /jobs/:id/captions`: phụ đề WebVTT khớp thời lượng xuất thực tế.
- `DELETE /jobs/:id`: hủy công việc hoặc xóa tệp kết quả tạm.

Backend phải kiểm tra tài khoản và quyền sở hữu trước mọi lần chuyển tiếp; không đưa worker secret cho frontend.

## Giới hạn

Một công việc chạy tại một thời điểm, tối đa ba công việc đang chạy/chờ; tối đa 20 yêu cầu trong một giờ trên một worker. JSON tối đa 64 KiB. Video tối đa 180 giây thực tế, 50 MiB mỗi tệp; giữ tối đa 20 bản hoặc 200 MiB kết quả. Công việc có deadline tám phút. Hình xuất 960×540, 12 fps; kiểm tra codec, âm thanh và thời lượng bằng `ffprobe` trước khi công bố sẵn sàng.

Video được giữ ở thư mục tạm tối đa một giờ. Worker khởi động lại hoặc Render thu hồi ổ đĩa tạm có thể làm mất video trước thời hạn; khi đó route trả `410 VIDEO_STUDIO_JOB_EXPIRED`, không báo giả là video còn tồn tại. Kịch bản được backend lưu riêng để người học tạo lại. Người dùng cần tải MP4 nếu muốn lưu lâu dài. Nên dùng lưu trữ đối tượng trước khi mở rộng số lượng hoặc cam kết lưu video bền vững.

Giọng đọc có thể dài hơn thời lượng người dùng chọn; worker tăng thời gian cảnh để không cắt lời giảng và trả thời lượng thực tế. Kịch bản quá dài bị từ chối thay vì tăng tài nguyên vô hạn.

## Kiểm thử

```sh
cd video-studio-worker
npm ci
npm test
npm run test:render
```

`test:render` cần FFmpeg, ffprobe, thư viện Sherpa ONNX và mô hình tại `/opt/strobot-voice`; chạy trong ảnh Docker để có cùng môi trường. Có thể đặt `VIDEO_STUDIO_VOICE_MODEL_DIR` đến thư mục mô hình tương ứng khi kiểm thử cục bộ. `node test/real-speech.mjs` kiểm tra thêm khả năng tạo WAV thật, tốc độ mẫu, tín hiệu hữu hạn và biên độ không chạm mức clipping. Kiểm thử chỉ dùng kịch bản học liệu mẫu và không gọi AI trả phí. Artifact mẫu được ghi ra thư mục do biến `VIDEO_STUDIO_TEST_OUTPUT` chỉ định, mặc định `/tmp/strobot-video-studio-demo`.
