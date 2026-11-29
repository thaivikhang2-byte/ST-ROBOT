# Lộ trình thực hành theo nền tảng

Mỗi lựa chọn lab có năm dự án từ cơ bản đến nâng cao: 13 lựa chọn theo khóa học, tổng cộng 65 bài thực hành. Bài học bổ trợ thứ sáu của khóa vẫn được giữ. Lộ trình nằm trong trang Thực hành; đổi nền tảng sẽ đổi cả nhiệm vụ, thao tác, mã và ca thử theo khả năng của công cụ.

| Công cụ | Nội dung lộ trình |
| --- | --- |
| Wokwi | LED rời có điện trở → hai LED → HC-SR04 → cảnh báo ngưỡng → hệ thống hai ngưỡng, trạng thái và lỗi |
| AVR8js | Nhịp LED → chu kỳ/tỷ lệ bật → mã hóa bộ dữ liệu → quyết định ngưỡng → bộ điều khiển có trạng thái. Cấu hình này có LED cố định, không giả khả năng lắp cảm biến |
| CircuitJS | Mạch LED → thời gian RC → chia áp → transistor điều khiển LED → ghép các nhánh điều khiển |
| PhET | Đèn và công tắc → nối tiếp → song song → đo bộ chia áp → hệ thống chiếu sáng nhiều nhánh |
| micro:bit Python | Màn hình LED → bốn trạng thái A/B → ngưỡng ánh sáng → đếm có giới hạn → bộ hẹn giờ có hủy |
| GearsBot, khóa robot di chuyển | Chọn profile và đi thẳng → hình vuông → vật cản → lập tuyến BFS rồi thực thi → so hai tuyến cùng đích |
| GearsBot, khóa cơ cấu | Tay chắn Cage Bot → đọc màu có hiện diện → chốt chống lặp → máy trạng thái → bộ vật kiểm thử cố định |
| Bàn mô hình trong bài | Năm thí nghiệm riêng cho từng khóa, dùng đúng đầu vào và quy tắc hiện có; không được mô tả như chạy mã hoặc đo phần cứng |

## Cách học và xác nhận kết quả

Mỗi bài có điều kiện chuẩn bị, linh kiện/công cụ, tối thiểu bảy bước cụ thể, dấu hiệu cần kiểm tra sau từng bước, ít nhất ba ca chạy thử, lỗi thường gặp, sản phẩm phải lưu và câu hỏi giải thích. Khung hướng dẫn mỗi lần hiển thị một bước: chọn trực tiếp trong danh sách hoặc dùng nút Trước/Sau. Đánh dấu đã thực hiện sẽ chuyển sang bước kế tiếp; chỉ xem hoặc chuyển bước không đánh dấu và không thay tiến độ. Giới thiệu lộ trình, chuẩn bị, xử lý lỗi và sản phẩm cần lưu được thu gọn, mở ra để đọc đầy đủ khi cần. Người học vẫn có thể xem lại bất kỳ bước hoặc bài nào.

Ca thử có yêu cầu thao tác và kết quả mong đợi. Ô quan sát bắt đầu trống, không tự sao chép đáp án hoặc đánh dấu đạt. Hoàn thành cần đủ bước, kết quả từng ca, lời giải thích và ít nhất một bản ghi/mã/liên kết/tệp được lưu ở bước 3. Kiểm tra này xác nhận hồ sơ thực hành đã đủ thành phần, không chứng nhận kết quả mô phỏng đúng. Sau khi người học tự xác nhận, nút chuyển sang bài tiếp theo giữ nguyên nền tảng.

Mã mới được kiểm tra bằng các đầu vào khai báo. Giá trị mô phỏng, số đo GPS, tọa độ logic và dữ liệu giả định được phân biệt trong hướng dẫn. Các ca không tạo được chính xác trên simulator phải được ghi là chưa kiểm chứng; không thay bằng một dấu tích đạt. Phiên bản cuối và các ca hồi quy cần được lưu để người khác mở lại và chạy cùng quy trình.

## Dữ liệu và triển khai

Tiến độ nằm tại `[courseId][lessonId].labPractice[platformKey]` trong snapshot tài khoản hiện có. Bài làm và tệp vẫn dùng `labWork` và kho tệp riêng; không đổi tên phạm vi hoặc xóa bài cũ. Mỗi bản tiến độ có mã dự án, các bước đã làm, kết quả từng ca, phần giải thích và thời điểm tự xác nhận. Đổi tài khoản hoặc đăng xuất xóa dữ liệu riêng khỏi màn hình. Tài khoản học sinh có tổng số bài lab và liên kết tiếp tục đúng nền tảng; số bài lab không được cộng thành điểm lý thuyết hay điểm do giảng viên chấm.

Backend và frontend đều kiểm tra ánh xạ khóa/bài/nền tảng/dự án, trường cho phép, giới hạn chuỗi và thời gian. Sao lưu JSON giữ trường mới cùng hồ sơ cũ. Không cần migration, nhưng backend phải cập nhật cùng phiên bản để nhận `labPractice`. Nếu Render tắt tự triển khai, chọn **strobot-backend → Manual Deploy → Deploy latest commit**, chờ Live rồi kiểm tra đồng bộ.

`scripts/build-lab-snapshot.py` xuất metadata/mã lộ trình sang catalog backend cho trợ lý. Ngữ cảnh trợ lý chọn mã đúng lab; mạch không chạy mã không nhận nhầm sketch Arduino. Metadata không gọi API sinh AI và không đọc tệp nhị phân của người học.

## Kiểm chứng

- `tests/lab-learning-paths.mjs`: 13 lộ trình, 65 phạm vi bài; cấu trúc từng bước/ca thử, cú pháp Python, chạy mười sketch Arduino và năm chương trình micro:bit với đầu vào xác định.
- `tests/lab-practice-progress.mjs` và policy backend: giới hạn dữ liệu, phạm vi, dữ liệu sai, bản sao và dữ liệu cũ.
- `tests/lab-learning-path-smoke.py`: đủ thành phần trước hoàn thành, chuyển bài, mở lại, tách nền tảng/tài khoản, đăng xuất và bố cục điện thoại.
- Bộ workspace và product journey: tệp ảnh/tệp khác, database thật, mở lại trên trình duyệt thứ hai và quyền sở hữu.

Kiểm thử trình duyệt dùng khung nhà cung cấp thay thế tại chỗ. Chúng kiểm tra tích hợp và lưu bài, không xác nhận nhà cung cấp đang hoạt động, mọi điều khiển 3D hay hành vi kit thật. Giới hạn truy cập mạng đối với nhà cung cấp vẫn như bản trước.
