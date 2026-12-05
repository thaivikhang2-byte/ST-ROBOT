# ST-Robot

Bản giao diện đồng bộ theo `frontend.rar`: thanh điều hướng, trang chủ, giới thiệu, bộ kit, danh mục khóa học, quiz và không gian tự học. Giữ các chức năng học, lab và AI Tutor của ST-ROBOT; bổ sung backend tài khoản, PostgreSQL, phân quyền, đồng bộ tiến độ và agent từ mã nguồn được gửi. Không thêm video hoặc liên kết YouTube vào giao diện.

## Mở website

Cần Node.js 22 trở lên. Tại thư mục dự án, chạy:

```sh
node start-web.cjs
```

Trên Windows có thể nhấp đúp `MO-WEB.bat`. Mở địa chỉ hiển thị trong cửa sổ lệnh; giữ cửa sổ đó mở khi sử dụng web. Không cần `npm install` cho frontend. Không mở trực tiếp HTML bằng `file://` vì các module JavaScript cần HTTP.

Một cách khác, khi có Python 3:

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

Các trang HTML ở thư mục gốc chuyển về `frontend/public/` và giữ tham số khóa học/bài học. Có thể tiếp tục phục vụ thư mục dự án bằng GitHub Pages; đường dẫn tài nguyên hỗ trợ cả đường dẫn dự án con.

## Chức năng được giữ

- 5 khóa × 6 bài: Arduino Uno, VEX IQ, Micro:bit, LEGO SPIKE Prime và VEXcode VR.
- Lý thuyết, code mẫu, bài tập, quiz, nhật ký, điều kiện hoàn thành và tải PDF.
- Các lab gồm CircuitJS, AVR8js, micro:bit Python Editor, GearsBot, Wokwi, PhET, Scratch và MakeCode Arcade. micro:bit dùng trình soạn thảo Python nhúng; các nền tảng còn lại giữ lựa chọn mặc định hiện có.
- Nội dung 30 bài có mục tiêu, kiến thức theo bước, ví dụ có đơn vị, lỗi thường gặp, tự kiểm tra và nguồn chính thức.
- micro:bit nạp sẵn mã MicroPython vào editor trong khung; có thêm biến thể MakeCode JavaScript và chương trình gửi/nhận radio riêng.
- Tìm/lọc bộ kit, thông số chi tiết, quiz ôn tập và chọn khóa từ trang đăng ký.
- Chat chữ và ảnh đã đăng nhập dùng agent của backend khi đã kết nối, cùng hạn mức tài khoản và chế độ tiết kiệm. Ảnh cần model được quản trị viên bật khả năng đọc ảnh; xem [cấu hình ảnh AI](docs/tutor-images.md). Agent đọc tiến độ, nhật ký, lịch sử học và đúng danh sách lab được cấp quyền; khóa bí mật giữ trên máy chủ. Bản không cấu hình backend tài khoản vẫn có dịch vụ AI riêng `st-robot-1.onrender.com`.
- Chế độ sáng/tối và menu điện thoại.

Người học khách vẫn lưu tiến độ và nhật ký trong trình duyệt. Trong chế độ nhà trường, học sinh **tự đăng ký → admin duyệt → đăng nhập để học**. Màn hình cá nhân có bài gần nhất, tiến độ năm khóa và dữ liệu đồng bộ giữa thiết bị. Admin có danh sách học sinh, duyệt yêu cầu, cấp tài khoản và xem tiến độ tổng hợp. Cấu hình AI chỉ xuất hiện khi admin chủ động mở Cài đặt; học sinh dùng agent chung, không nhập API key. Dữ liệu khách được giữ riêng; người học chủ động chọn nhập vào tài khoản. Xem [tài khoản nhà trường](docs/managed-accounts.md) và [lưu bài lab theo tài khoản](docs/lab-account-integration.md).

## Backend tài khoản và database

Mã nguồn ở `backend/`; cấu hình chạy local bằng Docker ở `docker-compose.yml`. Với một bản local mới, chạy `node scripts/init-backend.cjs`, rồi `docker compose up --build -d`. Không ghi đè `.env` đã có hoặc xóa volume database để cập nhật.

**GitHub Pages chỉ chạy frontend.** Tài khoản/database dùng backend HTTPS, PostgreSQL và Redis; SMTP chỉ cần cho luồng xác minh/khôi phục qua email, không cần cho chế độ admin duyệt. API công khai được đặt trong `frontend/src/config/backend.config.js`. Khi chưa kết nối, giao diện báo rõ tình trạng và nội dung học công khai vẫn hiển thị. Render Free có thể mất thời gian khởi động sau khi ngủ; bộ nhớ kết nối ngắn hạn và khởi tạo database theo phiên bản giảm các yêu cầu lặp nhưng không loại bỏ giới hạn hạ tầng đó.

Web chuẩn bị kết nối ở nền sau khi trang hiển thị, chỉ tải controller cần dùng, gộp yêu cầu trùng và tránh tải lại toàn bộ tiến độ trước câu hỏi AI khi không có thay đổi. Xem [phạm vi tối ưu và giới hạn Render Free](docs/performance.md).

Xem [hướng dẫn chạy, quản trị viên và triển khai](docs/backend-deployment.md) và [cấu hình agent](docs/backend-agent.md). Không có tài khoản quản trị mặc định; các tệp `.env`, khóa và dữ liệu riêng không được đưa lên GitHub.

## AI server

API nằm trong `ai-server/server.mjs`; giáo trình AI và giáo trình hiển thị được đồng bộ từ `ai-server/curriculum.json`. Để chạy riêng: `cd ai-server` rồi `npm start` (Node >=22). Mặc định dùng Woku: cấu hình `WOKU_API_KEY` an toàn ở phía máy chủ, `AI_MODEL` đúng ID được tài khoản nhà cung cấp hỗ trợ và `ALLOWED_ORIGIN` phù hợp với website. Có thể chủ động chọn kết nối Google bằng khóa riêng; xem [cấu hình nhà cung cấp AI](docs/ai-providers.md). Frontend dùng dịch vụ triển khai nêu trên; khởi động server local không tự đổi endpoint đó.

Chat tự thử lại tối đa một lần khi nhà cung cấp gặp lỗi tạm thời, trong tổng thời gian 55 giây. Lỗi khóa, model và hạn mức được phân loại riêng; khung chat giữ câu hỏi, hỗ trợ thử lại mà không nhân đôi hội thoại. Xem [cách kiểm tra lỗi AI đang triển khai](docs/ai-troubleshooting.md). Kiểm thử `node tests/chat-upstream.mjs` và `python3 tests/chat-recovery-smoke.py --base http://127.0.0.1:5500` dùng upstream giả lập, không xác nhận tài khoản AI thật đang hoạt động.

Máy chủ chuẩn hóa `ALLOWED_ORIGIN` khi người triển khai dán URL GitHub Pages có đường dẫn, dấu `/` cuối hoặc khoảng trắng; vẫn chỉ cấp quyền cho đúng origin. Mở `https://st-robot-1.onrender.com/health` để xem commit và các cờ có/thiếu cấu hình mà không phải vào bảng điều khiển Render. Các cờ này không thay thế kiểm tra phản hồi AI thật. Chạy `node tests/origin-policy.mjs` để kiểm tra CORS bằng HTTP tại chỗ.

Chat và tutor dùng `frontend/src/services/AiService.js` để tách thời gian khởi động Render Free (tối đa 90 giây, chỉ gọi `/health`) khỏi thời gian chờ câu trả lời (65 giây). Khi lỗi, mục **Chi tiết lỗi** có thể sao chép mã lỗi và trạng thái HTTP an toàn ngay trên web. Kiểm tra bằng `node tests/ai-readiness.mjs`; giai đoạn readiness không gọi AI, không tiêu hạn mức hỏi và không chạy ping giữ máy chủ thức định kỳ.

Câu trả lời AI dùng chung `AiMessageRenderer.js` để hiển thị Markdown và công thức LaTeX bằng markdown-it/KaTeX lưu ngay trong website. Phân số, chỉ số và ký hiệu toán được dựng thành công thức; nội dung trong code giữ nguyên. HTML thô và ảnh ngoài từ câu trả lời không được thực thi/tải tự động. Công thức sai hoặc vượt giới hạn được giữ dạng văn bản an toàn. Thay đổi chỉ nằm ở hiển thị, giữ nguyên yêu cầu API và lịch sử gửi cho AI. Kiểm tra bằng `node tests/ai-message-renderer.mjs` và `python3 tests/ai-formatting-smoke.py --base http://127.0.0.1:5500` khi frontend đang chạy; API trong bài kiểm tra trình duyệt được giả lập.

Khi model Gemini trả 5xx hoặc bị báo không hợp lệ, máy chủ đối chiếu ID cấu hình với catalog rồi có thể dùng lần thử thứ hai để gọi một ID sửa cách ghi không mơ hồ hoặc Gemini Flash text được catalog liệt kê. Bộ chọn hỗ trợ tiền tố và phiên bản mới; ba tên dự phòng cũ là ưu tiên, không phải giới hạn duy nhất. Tổng số POST vẫn tối đa hai lần và deadline tổng 55 giây; không đổi model khi lỗi khóa, quota hoặc provider yêu cầu chờ. Xem giới hạn tại [hướng dẫn kết nối AI](docs/ai-troubleshooting.md); kiểm tra bằng `node tests/model-selection.mjs`, `node tests/model-fallback.mjs` và `node tests/chat-model-recovery.mjs`.

## Kiểm tra giao diện

Bộ smoke test dùng Python, Playwright, pypdf và Chromium. Sau khi phục vụ thư mục dự án qua Python như trên:

```sh
python3 tests/ui-smoke.py --base http://127.0.0.1:8000 --chromium /usr/bin/chromium
```

Đổi `--chromium` theo nơi cài trình duyệt nếu cần. Test chặn kết nối ngoài và giả lập cả hai API AI; không gọi dịch vụ AI trả phí. Test kiểm tra giao diện, danh mục, đường dẫn cũ, kit, quiz, đăng ký, 30 bài học, lab nội bộ, lưu nhật ký, tải PDF, AI, menu và bố cục điện thoại. Các simulator bên ngoài và phản hồi AI thật phụ thuộc dịch vụ đang triển khai, không được xác nhận bởi test giả lập.

## Phòng lab trong website

Arduino mở AVR8js (có thêm CircuitJS); micro:bit mở Python Editor chính thức; các khóa robot mở GearsBot. Bàn thí nghiệm nội bộ vẫn ở cuối danh sách.

Python Editor cho phép sửa mã ngay trong khung, có mô phỏng, tài liệu API và xuất HEX. Website dùng giao thức controller chính thức để nạp mã theo bài và nhận dự án đã chỉnh sửa. Mỗi bài micro:bit giữ một bản riêng trên trình duyệt; chờ thông báo “Đã lưu” trước khi đổi bài. Có tải mã Python đã lưu và nạp lại mã mẫu sau khi xác nhận. Mã MakeCode JavaScript dùng trong MakeCode, còn mã MicroPython dùng trong Python Editor. Bài radio thử bên nhận bằng bảng Radio; truyền giữa hai thiết bị cần hai bo micro:bit cùng giao thức.

Mã robot đã thay giả mã bằng Python có thể chạy. Các đoạn điều khiển mô phỏng ghi rõ GearsBot/ev3dev2 và cấu hình robot: VEX IQ/VEXcode VR dùng Single Sensor Line Follower, LEGO SPIKE dùng Cage Bot. Các bài tính toán, BFS/DFS và so sánh chi phí dùng Python 3. Chọn robot theo hướng dẫn của bài trước khi chạy; mã mô phỏng và API firmware của kit là các môi trường khác nhau.

Các mục mới dùng endpoint nhúng chính thức: Wokwi Uno, PhET mạch DC, Scratch Maze Starter và MakeCode Arcade. Công cụ chỉ có editor mở ngoài không được thêm. Mỗi lab có nút “Mở riêng ở tab ngoài” tùy chọn; không có phần hướng dẫn nền tảng trong giao diện. Nút mở editor/toàn trang tương ứng với lab đang chọn, còn bàn thí nghiệm nội bộ mở đúng khóa/bài hiện tại trong một tab mới. Bản bổ sung có lỗi tải sẽ quay về lab gốc; không xóa/ẩn các nền tảng gốc chỉ vì môi trường kiểm tra không truy cập được chúng.

Lý thuyết 30 bài, code mẫu, quiz, nhật ký, PDF và AI được giữ nguyên. Nguồn xác nhận các đường nhúng và giới hạn kiểm thử: [docs/lab-platforms.md](docs/lab-platforms.md).

## Cập nhật nội dung và PDF cùng lúc

Chỉ sửa giáo trình gốc ở `ai-server/curriculum.json`, giữ nguyên ID khóa/bài để bảo toàn link và tiến độ. Tạo lại dữ liệu trình duyệt, thẻ khóa học và 5 PDF bằng:

```sh
python3 -m pip install -r scripts/requirements-content.txt
python3 scripts/build-learning-content.py
python3 tests/content-validation.py
```

Kiểm tra mã mẫu và tích hợp micro:bit:

```sh
python3 tests/lesson-code-validation.py
python3 tests/robot-lesson-programs.py
python3 tests/spike-lesson-programs.py
node tests/microbit-editor-bridge.mjs
```

Kiểm tra chỉnh sửa trong iframe bằng bản dựng editor chính thức: `python3 tests/microbit-lab-smoke.py --base http://127.0.0.1:5500 --chromium /usr/bin/chromium --editor-build /duong/dan/python-editor-v3/build`. Bộ kiểm tra này xác minh soạn thảo, lưu, khôi phục và cách ly bài; mô phỏng và khả dụng của máy chủ bên ngoài được ghi nhận riêng trong [phạm vi kiểm chứng](docs/lab-platforms.md).

Công cụ tạo PDF cần phông DejaVu Sans (`fonts-dejavu-core` trên Debian/Ubuntu), hoặc truyền `--symbol-font /duong/dan/DejaVuSans.ttf`. Font hỗ trợ ký hiệu khoa học, bên cạnh Be Vietnam Pro có sẵn trong dự án. Các file JS sinh ra đã được commit; người dùng website không cần Python hoặc công cụ build.

`python3 scripts/build-learning-content.py --check` phát hiện dữ liệu/PDF chưa cập nhật. Kiểm thử nội dung đọc PDF thật, đối chiếu đủ 30 bài và kiểm tra dữ liệu AI trùng dữ liệu frontend. Kiểm thử trình duyệt chặn các dịch vụ ngoài, xác nhận luồng chọn lab/ẩn nền tảng bị chặn và không mở tab ngoài, không khẳng định máy chủ ngoài đang hoạt động hoặc cho phép nhúng ở mọi thời điểm.

### Tránh lệch phiên bản danh sách lab

Danh sách lab được chèn trực tiếp vào trang học cùng mã hiển thị, thay vì tải một bản `lab-platforms.js` có thể còn trong cache cũ. Khi sửa `frontend/src/data/lab-platforms.js`, chạy:

```sh
python3 scripts/build-lab-snapshot.py
python3 scripts/build-lab-snapshot.py --check
```

Bộ kiểm thử giả lập máy chủ trả danh sách lab cũ và xác nhận trang mới không tải file rời đó, đồng thời vẫn hiện đủ 5 lựa chọn Arduino và tự mở AVR8js.

## Kiểm tra kiến thức theo khóa học

Trang Kiểm tra chỉ cần chọn khóa, bài, mức **Dễ / Vừa / Khó** và số câu. Hệ thống tự phối ngân hàng 90 câu với bộ sinh đã kiểm tra; người học không cần chọn nguồn hoặc bật AI. Đề cả khóa có 6/12/18 câu chia đều sáu bài; đề một bài có 3/6/9/12 câu. Xác nhận đáp án để xem giải thích; kết quả có điểm, thống kê theo bài và liên kết ôn đúng nội dung. Lịch sử và công cụ xuất/xóa nằm trong **Tiến độ và dữ liệu**; mỗi phạm vi hiện ba lượt gần nhất, gồm cả lịch sử cũ.

30 câu gốc lấy từ giáo trình đã duyệt. 60 câu bổ sung nằm trong `frontend/src/data/quiz-extra.json`; không chỉnh trực tiếp file sinh `frontend/src/data/quiz.js`. Khi cập nhật ngân hàng câu hỏi:

```sh
python3 scripts/build-quiz-bank.py
python3 scripts/build-quiz-bank.py --check
node tests/quiz-service.mjs
```

Bộ kiểm thử xác nhận câu hỏi không lẫn khóa/bài, phân bổ đề đều, chấm điểm không cộng lặp, khóa câu đã xác nhận, xem lại lời giải và lưu kết quả theo đúng phạm vi. Các module giao diện quiz dùng cùng mã phiên bản trên URL để tránh tải lẫn phiên bản cũ sau triển khai.

## Ôn tập theo lỗi

60 dạng bài tạo 23.399 biến thể số liệu/tình huống cho đủ 30 bài, kèm tính đáp án và kiểm tra phương án trùng. Dễ chọn nhóm nhiệm vụ nền tảng của từng bài; Vừa phối các nhóm; Khó chọn nhóm yêu cầu cao hơn. Dễ/Khó chọn mẫu tại chỗ; mức Vừa tự nhận gợi ý AI theo phạm vi và bài cần ôn. Chương trình vẫn tính đáp án và chia đều khi làm cả khóa. Phần lập kế hoạch có giới hạn phụ để dành lượt và chỗ xử lý cho chat, đồng thời hủy công việc khi trình duyệt bỏ yêu cầu. Khi AI gián đoạn, bộ chọn tại chỗ tiếp tục chuẩn bị đề. Xem [cách sinh, kiểm tra và triển khai](docs/generated-practice.md).

Trên trang **Kiểm tra**, hoàn thành một lượt rồi chọn **Ôn theo kết quả**. Mỗi lượt chọn tối đa 6 câu trong đúng khóa: ưu tiên câu có đáp án gần nhất chưa đúng, câu chưa làm trong bài đang có lỗi, rồi câu đã đến ngày ôn lại. Mỗi câu hiện lý do được chọn. Sau các lần đúng liên tiếp, lịch ôn lần lượt là 1, 3 và 7 ngày; trả lời sai thì ưu tiên ôn ngay.

Hồ sơ lưu đáp án từng câu của tối đa 120 lượt hoàn thành gần nhất. Lượt bỏ dở không được ghi nhận; lịch sử điểm cũ không tự chuyển thành dữ liệu lỗi từng câu. Có nút tải JSON và xóa dữ liệu kiểm tra, ôn tập riêng của khóa đã chọn. Nhật ký học, các khóa khác và dữ liệu đánh giá trước–sau được giữ lại.

Khi đăng nhập, hồ sơ ôn nằm trong không gian tài khoản và được đồng bộ giữa các máy. Khi chưa đăng nhập, hồ sơ thuộc trình duyệt đang dùng. Chờ trạng thái đã đồng bộ trước khi chuyển máy; học sinh khác không nhận hồ sơ này. Dữ liệu đánh giá nhiều người tham gia ở mục sau vẫn tách riêng khỏi hồ sơ cá nhân.

## Đánh giá trước và sau khi học

Mở liên kết **Đánh giá trước – sau** trên trang Kiểm tra, hoặc trang `assessment.html`. Chức năng này dành cho một đợt dùng thử sáu bài Arduino:

- Hai đề A/B có tổng cộng 24 câu riêng, mỗi đề 12 câu, hai câu cho mỗi bài; không đưa vào ngân hàng luyện tập.
- Mã người tham gia ẩn danh, nhóm học theo thứ tự/ôn theo lỗi và thứ tự A→B/B→A được chọn trước khi làm bài.
- Bài đang làm được lưu để tiếp tục sau khi tải lại trang. Chỉ làm bài sau học khi đã nộp bài trước học; không làm lại một giai đoạn dưới cùng mã.
- Không hiện điểm, đáp án hoặc lời giải trước khi hoàn thành cả hai giai đoạn.
- Báo cáo chỉ ghép các mã đủ hai bài, hiển thị số mã chưa đủ cặp, điểm trung bình và mức thay đổi theo điểm phần trăm. Có xuất CSV từng câu và bản sao JSON, xóa một mã hoặc toàn bộ dữ liệu đánh giá sau khi xác nhận.

Hai đề cân bằng phạm vi nội dung nhưng chưa được hiệu chuẩn độ khó. Điểm tăng không tự chứng minh tác dụng của chức năng; cần khảo sát thật với điều kiện học được kiểm soát. Xem [hướng dẫn tổ chức và đọc kết quả](docs/learning-evaluation.md) trước khi dùng cho đề tài.

Kiểm thử các chức năng mới:

```sh
node tests/adaptive-review.mjs
node tests/automatic-practice.mjs
node tests/assessment-service.mjs
python3 tests/learning-evidence-smoke.py --base http://127.0.0.1:5500 --chromium /usr/bin/chromium
```

Lệnh kiểm tra trình duyệt cần website đang chạy bằng `node start-web.cjs`. Các kiểm thử không gọi AI hoặc dịch vụ trả phí; kết quả ghi ngoài thư mục dự án.

## Chụp ảnh và cắt vùng hỏi AI

Trong AI Tutor, máy tính hỗ trợ chia sẻ màn hình có thể chọn tab/cửa sổ/màn hình, sau đó kéo chọn vùng cần hỏi như Snipping Tool. Trên điện thoại, chụp màn hình bằng thao tác của máy rồi bấm **Ảnh chụp màn hình** để chọn ảnh vừa chụp và cắt bằng cảm ứng ngay trong web. Trình duyệt điện thoại không cho website tự chụp màn hình hệ thống như máy tính; không yêu cầu cài thêm ứng dụng.

Có thể dùng toàn ảnh, chọn lại, di chuyển/kéo góc vùng chọn hoặc bấm **Cắt ảnh** ở ảnh xem trước. Ảnh chỉ gửi khi bấm **Gửi câu hỏi**. Phần API, giới hạn ảnh, lịch sử chat, khóa học, lab và quiz giữ nguyên. Kiểm thử với `python3 tests/image-crop-smoke.py --base http://127.0.0.1:5500`, `python3 tests/tutor-images-smoke.py --base http://127.0.0.1:5500` và `node tests/tutor-images.mjs`; nguồn màn hình và dịch vụ AI đều được giả lập.
