# Nạp chương trình vào Arduino và micro:bit

Trang **Thực hành → Nạp vào bộ kit thật** dùng bộ nạp riêng của ST-Robot. Người học vẫn có thể dùng lab nhúng hoặc mở lab ở tab khác, sau đó chuyển mã sang khung này. Kết nối USB không cần API key và không gọi AI.

## Phạm vi hỗ trợ

| Bo | Mã nguồn | Chuẩn bị chương trình | Kết nối |
| --- | --- | --- | --- |
| Arduino Uno, ATmega328P, bootloader Uno Optiboot | Arduino C++ `.ino` | 16 mã mẫu hiện có dùng firmware biên dịch sẵn; mã đã sửa dùng dịch vụ biên dịch riêng | Web Serial, 115200 baud khi nạp |
| micro:bit V1 | MicroPython `.py`, tối đa 20 KiB UTF-8 | Đóng gói trong trình duyệt với MicroPython 1.1.1 | WebUSB / DAPLink |
| micro:bit V2 | MicroPython `.py`, tối đa 20 KiB UTF-8 | Đóng gói trong trình duyệt với MicroPython 2.1.2 | WebUSB / DAPLink |

Trong giao diện, chọn **Arduino Uno** cho Uno R1/R2/R3 và các bo tương thích dùng **ATmega328P, bootloader Uno Optiboot, 16 MHz**. Bo có thể chỉ in chữ **UNO**; không cần có chữ R3 trên mạch. Tên chip và bộ nạp quyết định khả năng tương thích, không phải chữ in trên bo. Bộ nạp kiểm tra chữ ký chip trước khi ghi và đọc đối chiếu chương trình sau khi ghi. Chưa có thử nghiệm với bo vật lý trong môi trường phát triển này; cần kiểm tra từng bo thực tế trước buổi thi.

**Uno R4 dùng chip khác và cần bộ nạp riêng.** Arduino Mega, Nano, ESP và bo khác cũng chưa được hỗ trợ bởi lựa chọn Arduino Uno này. Mã MakeCode JavaScript, Scratch hoặc khối lệnh không phải mã MicroPython. Bộ nạp micro:bit chỉ nhận HEX từ các runtime MicroPython đã kiểm tra trong bản này; không nhận mọi HEX của MakeCode hoặc phần mềm khác. Lần đầu dùng micro:bit cần tải runtime tĩnh, sau đó trình duyệt có thể dùng bộ nhớ đệm.

Dùng **Chrome hoặc Edge trên máy tính**, truy cập bằng HTTPS và cáp USB truyền dữ liệu. Firefox, Safari, điện thoại hoặc chính sách máy trường có thể không cho truy cập thiết bị. Nút **Tải tệp HEX** vẫn cho phép lấy tệp để nạp bằng công cụ tương thích. Với micro:bit có thể chép HEX vào ổ `MICROBIT`; với Uno cần công cụ nạp Uno, chẳng hạn Arduino IDE/avrdude. Một số máy Windows cần driver DAPLink hoặc driver USB-to-serial do nhà sản xuất bo cung cấp.

## Thao tác của người học

1. Đăng nhập, mở bài thực hành Arduino hoặc micro:bit, rồi mở **Nạp vào bộ kit thật**.
2. Chọn đúng bo. Bấm **Dùng mã của bài**, **Mở tệp mã**, hoặc dán mã vào khung. Đối chiếu chân nối trong mã với bộ kit thật trước khi nạp.
3. Bấm **Lưu mã vào bài** để giữ mã trong tài khoản. Bản lưu thuộc khóa học, bài học và loại bo; không ghi đè sơ đồ, tệp hoặc ghi chú của lab. Khi dùng máy khác, mở đúng bài, chọn đúng bo và bấm **Lấy mã đã lưu**.
4. Bấm **Chuẩn bị chương trình**. Sửa lỗi theo dòng/cột nếu có. MicroPython được đóng gói cùng runtime; lỗi cú pháp hoặc lỗi khi chạy vẫn cần kiểm tra trên bo.
5. Cắm bo, đóng chương trình khác đang dùng cổng, bấm **Kết nối USB** và chọn đúng thiết bị trong hộp thoại trình duyệt. Website không tự xin quyền kết nối.
6. Bấm **Nạp vào bo** và giữ cáp trong suốt quá trình. Sửa mã hoặc đổi bo thì phải chuẩn bị lại. Có thể bấm **Hủy thao tác**; nếu đang ghi thì nạp lại toàn bộ chương trình trước khi sử dụng.
7. Kiểm tra kết quả trên bộ kit. Với Uno có `Serial.begin(9600)` hoặc `Serial.begin(115200)`, mở **Serial Monitor**, chọn cùng tốc độ và bấm **Đọc Serial**. Dừng đọc trước khi nạp lại.

### Đọc lại cảm biến sau khi rút và cắm USB

Chương trình nằm trong bộ nhớ của Uno sau khi rút cáp. Để xem lại số đo, mở **Serial Monitor · Arduino**, chọn tốc độ trùng `Serial.begin(...)`, rồi bấm **Kết nối và đọc Serial** và chọn đúng cổng. Không cần bấm Chuẩn bị chương trình hoặc Nạp vào bo khi chỉ muốn đọc lại chương trình đang có. Đóng Serial Monitor của Arduino IDE hoặc tab khác trước khi dùng cổng trên web. Mở cổng có thể làm Uno chạy lại từ đầu.

Nếu rút cáp hoặc cổng báo lỗi, web bỏ kết nối cũ để bạn chọn lại cổng. Nếu chưa có dữ liệu sau 8 giây, kiểm tra tốc độ, `Serial.print/println`, dây nguồn và cảm biến; có thể bấm RESET để chạy lại chương trình. Các lựa chọn tốc độ gồm 9600, 19200, 38400, 57600 và 115200 baud.

Thông báo **“Bộ biên dịch Arduino chưa được kết nối”** chỉ nói về bước tạo firmware mới từ mã đã sửa. Nó không cho biết chương trình cũ trên bo đã mất. Nút **Đọc chương trình đang có** mở phần Serial mà không gửi yêu cầu biên dịch, nạp lại hoặc chọn cổng thay người dùng.

Uno báo hoàn tất sau khi đọc lại và đối chiếu toàn bộ trang flash đã ghi. micro:bit báo DAPLink đã nhận tệp sau phản hồi đóng tệp của thiết bị; đây không phải phép đo hoạt động của mạch hay đọc lại toàn bộ flash. Bài học chỉ được đánh dấu theo quy trình thực hành hiện có, không tự hoàn thành vì đã nạp USB.

## Bật biên dịch mã Arduino đã chỉnh sửa

Đây là bước quản trị triển khai một lần, dùng chung cho mọi tài khoản. Luồng mặc định của người học là **dán mã → Chuẩn bị chương trình → Kết nối USB → Nạp vào bo**; tệp HEX được truyền giữa web và máy chủ, không cần người học tải về hay mở tệp riêng. Tải/mở HEX vẫn là lựa chọn bổ sung.

Backend chính không chạy trình biên dịch. Cần triển khai thư mục [`hardware-compiler`](../hardware-compiler/README.md) thành một Docker Web Service riêng. Bộ biên dịch WebAssembly dùng GCC 7.3.0 và Arduino AVR core 1.8.8 cho Uno ATmega328P, 16 MHz; hỗ trợ EEPROM, Wire, SPI, SoftwareSerial, Servo, Adafruit NeoPixel, HCSR04 và các header C/AVR có sẵn. Hàm thông thường được bổ sung khai báo trước; C++ phức tạp có thể cần tự viết prototype. Thư viện ngoài cần được cài thêm; giao diện sẽ chỉ rõ header hoặc thư viện còn thiếu. Macro, include có điều kiện, pragma và hợp ngữ AVR được xử lý bởi GCC trong môi trường ảo, không bị chặn bằng cách dò từ khóa. Mã định danh nội bộ `arduino-uno-r3` được giữ để tương thích với các bản mã và dữ liệu đã lưu; nó không yêu cầu bo phải có chữ R3.

Trên Render:

Có thể dùng [Deploy to Render](https://render.com/deploy?repo=https://github.com/thaivikhang2-byte/ST-ROBOT) để tạo riêng worker từ Blueprint `render.yaml`. Blueprint chọn gói Free và tạo khóa riêng; không thay cấu hình backend/database hiện có. Sau khi worker chạy, lấy URL và giá trị `HARDWARE_COMPILER_SECRET` trong Environment của worker rồi đặt cùng hai biến trên backend như bước 5 dưới đây. Không gửi khóa này qua chat. Cập nhật repository không tự tạo dịch vụ trong tài khoản Render hoặc tự thêm các biến đó.

1. Tạo **New → Web Service**, chọn cùng repository/nhánh đang triển khai ST-Robot. Chọn **Docker**.
2. Đặt **Root Directory** là `hardware-compiler`, **Dockerfile Path** là `./Dockerfile`, Docker build context là thư mục gốc của dịch vụ. Không dùng build/start command của backend NestJS.
3. Thêm biến riêng `HARDWARE_COMPILER_SECRET`: một chuỗi ngẫu nhiên ít nhất 32 ký tự. Không đặt giá trị này trong Git, cấu hình frontend hoặc ảnh chụp gửi công khai. Health Check Path là `/health`.
4. Cấp ít nhất 384 MiB RAM; 512 MiB có thêm dư địa. Dịch vụ mới chạy bằng WebAssembly với filesystem ảo riêng cho từng bước, không cần `mknod`, `chroot`, chuyển UID hoặc quyền Linux đặc biệt. Image chạy bằng tài khoản không phải root; khi khởi động, nó kiểm tra checksum và biên dịch một chương trình Uno nhỏ trước khi mở HTTP. Máy miễn phí có thể ngủ, làm lần biên dịch đầu chậm.
5. Sau khi worker triển khai thành công và `/health` trả `status: ok`, thêm vào **Environment** của backend hiện có:

   ```text
   HARDWARE_COMPILER_URL=https://<ten-dich-vu-bien-dich>.onrender.com
   HARDWARE_COMPILER_SECRET=<cung-chuoi-bi-mat-cua-worker>
   HARDWARE_COMPILER_ALLOW_LOCAL_HTTP=false
   ```

6. Triển khai backend và frontend cùng bản mã mới. Đăng nhập bằng học sinh đã được duyệt, sửa một dòng mã mẫu rồi bấm **Chuẩn bị chương trình**. Tệp HEX phải được tạo từ bản mã vừa sửa. Thử thêm một lỗi cú pháp để kiểm tra thông báo dòng lỗi.

GET `/api/v1/hardware/status` chỉ đọc cấu hình sau xác thực, không đánh thức worker. POST `/api/v1/hardware/prepare` chỉ được gọi khi người học chủ động chuẩn bị, kiểm tra quyền và đánh thức dịch vụ mà không gửi mã. POST `/api/v1/hardware/compile` kiểm tra tài khoản, giới hạn tần suất, rồi gọi worker bằng khóa riêng. Worker chỉ biên dịch một yêu cầu mỗi lượt, giới hạn thời gian/tài nguyên và hủy môi trường ảo sau từng bước; mã không được ghi thành dự án trên đĩa máy chủ. Khóa AI, dữ liệu học sinh và thông tin đăng nhập không được chuyển vào tiến trình biên dịch.

Khi người học bấm **Chuẩn bị chương trình**, web gọi bước chuẩn bị riêng: backend chờ worker Free khởi động tối đa 85 giây bằng GET `/health`, không gửi mã hoặc khóa qua probe. Bước API chuẩn bị có thời hạn 90 giây; trình duyệt chờ tối đa 100 giây. Sau khi sẵn sàng, web mới gửi một yêu cầu biên dịch. Worker có tối đa 60 giây xử lý; backend chờ tối đa 90 giây và trình duyệt tối đa 105 giây cho yêu cầu này. Việc tách hai bước tránh gộp thời gian đánh thức dịch vụ vào cùng thời hạn biên dịch. Không tự gửi lại POST biên dịch hoặc ping giữ máy chủ thức khi không dùng. Lỗi thiếu thư viện, lỗi C++, hết thời gian và lỗi nội bộ có thông báo riêng; mã đang nhập vẫn được giữ. Một dịch vụ chưa được tạo hoặc thiếu cấu hình vẫn cần quản trị viên thiết lập.

Chưa cấu hình worker thì micro:bit, 16 mã Arduino mẫu nguyên bản và chức năng mở HEX Uno vẫn dùng được. Biên dịch mã Arduino đã sửa sẽ báo chưa có dịch vụ, không nạp nhầm firmware mẫu. Triển khai worker thực tế trên Render là bước quản trị riêng, chưa được thực hiện chỉ bằng việc cập nhật repository.

`node tests/hardware-compiler-pipeline.mjs` kiểm tra code HC-SR04/9600 từ controller của web, qua gateway backend đến worker AVR thật, cùng bản sửa thời gian, lỗi cú pháp và khóa kết nối sai. Chạy sau build backend và build image `strobot-hardware-compiler:test`; fixture tự đóng container, không dùng USB thật hoặc API AI.

## Kiểm tra trước buổi thi

Các kiểm thử trong repository kiểm tra biên dịch AVR thật bằng WebAssembly trong container không có quyền đặc biệt, HEX/runtime, giao thức USB với thiết bị mô phỏng, thao tác trên trình duyệt và dữ liệu tài khoản. Chúng không thay thế thử nghiệm với bo vật lý. Cắm từng bo thực tế để kiểm tra quyền USB, driver, cáp, bootloader, nút reset nếu cần và hành vi mạch; thử rút cáp giữa lượt nạp rồi nạp lại. Giữ bản HEX đã kiểm tra làm phương án dự phòng.

Nguồn, phiên bản và giấy phép của runtime/thư viện được lưu tại `frontend/src/vendor/hardware/microbit` và `frontend/src/vendor/hardware/uno`. Không có mã firmware tải từ dịch vụ AI.
