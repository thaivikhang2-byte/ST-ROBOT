// Guided experiments for the fixed, in-page teaching models.
// Controls and expected results correspond to the lesson benches; no learner code is executed.
const step = ([title, instruction, check], index) => ({ id: `s${index + 1}`, title, instruction, check });
const test = ([action, expected], index) => ({ id: `c${index + 1}`, action, expected });
const fault = ([symptom, fix]) => ({ symptom, fix });

function path(title, intro, projects) {
    return {
        title, intro,
        projects: projects.map((project, index) => ({
            id: `p${index + 1}`,
            difficulty: index < 2 ? 'Cơ bản' : index < 4 ? 'Trung bình' : 'Nâng cao',
            minutes: [20, 25, 30, 35, 40][index],
            prerequisites: index === 0
                ? ['Biết mở đúng bài và đọc đơn vị cạnh ô nhập. Chưa cần có bộ kit hoặc tài khoản của nền tảng ngoài.']
                : [`Đã làm và lưu kết quả bài “${projects[index - 1].title}”. Đọc lại kết luận trước khi bắt đầu bài này.`],
            materials: ['Bàn thí nghiệm trong bài, dùng ngay trên trình duyệt.', 'Phiếu ghi đầu vào, dự đoán, kết quả và lý do khác biệt.'],
            ...project,
            steps: project.steps.map(step),
            checks: project.checks.map(test),
            troubleshooting: project.troubleshooting.map(fault)
        }))
    };
}

const PATHS = {
    arduino: path(
        'Năm thí nghiệm về tín hiệu và cảnh báo',
        'Bắt đầu từ dòng điện LED, sau đó kiểm tra thời gian, phép đo, ngưỡng và trạng thái nhớ. Đây là mô hình tính toán của từng bài; các thao tác không lắp linh kiện thật, tạo Echo hay chạy sketch Arduino.',
        [
            {
                lessonId: 'led', title: 'Chọn điện trở cho LED',
                goal: 'Chọn một điện trở đạt mục tiêu dòng không quá 10 mA và giải thích vai trò đường kín, cực tính.',
                steps: [
                    ['Đọc giả thiết', 'Ghi nguồn 5 V, điện áp rơi LED 2 V và mục tiêu I ≤ 10 mA vào phiếu. Dùng I = (5 − 2)/R để dự đoán.', 'Điện áp trên điện trở là 3 V; dùng Ω cho R và đổi A sang mA.'],
                    ['Về điều kiện đầu', 'Bấm Đặt lại mạch. Chọn Đường dẫn = Mạch kín và Cực LED = Thuận chiều.', 'LED chưa có kết quả thử mới; hai lựa chọn đúng điều kiện đã ghi.'],
                    ['Thử 330 Ω', 'Nhập Điện trở nối tiếp = 330, ghi dự đoán rồi bấm Thử mạch. Đọc cả dòng và công suất điện trở.', 'Dòng khoảng 9,09 mA; có thông báo đáp ứng mục tiêu.'],
                    ['Chỉ tăng điện trở', 'Giữ mạch kín, LED thuận; đổi riêng điện trở thành 1000 rồi bấm Thử mạch.', 'Dòng còn 3 mA. Không thay cực tính hay đường dẫn trong lượt so sánh này.'],
                    ['Thử giá trị thấp', 'Đổi điện trở thành 220 rồi bấm Thử mạch. Ghi kết quả ngay cả khi không đạt mục tiêu.', 'Dòng khoảng 13,64 mA và vượt 10 mA; hình LED sáng không có nghĩa thiết kế đã đạt.'],
                    ['Tạo một mạch hở', 'Đưa R về 330, chọn Đường dẫn = Mạch hở rồi Thử mạch. Sau đó trả về Mạch kín.', 'Mạch hở cho 0 mA trong mô hình; lượt kế tiếp đã phục hồi mạch kín.'],
                    ['Đổi riêng cực LED', 'Giữ R = 330 và mạch kín, chọn Cực LED = Ngược chiều rồi Thử mạch. Trả lại Thuận chiều để xác nhận mạch chạy lại.', 'LED ngược cho 0 mA; phục hồi cực tính cho khoảng 9,09 mA.'],
                    ['Chốt phương án', 'Tính R tối thiểu theo mục tiêu 10 mA, chọn 330 Ω hoặc lớn hơn. Lưu bảng ba điện trở và hai lỗi đường dẫn/cực tính.', 'R tối thiểu theo mô hình là 300 Ω; lựa chọn cuối có cơ sở bằng số.']
                ],
                checks: [
                    ['Mạch kín, LED thuận, R = 330 Ω; bấm Thử mạch.', 'I ≈ 9,09 mA; đạt I ≤ 10 mA.'],
                    ['Giữ các lựa chọn, đổi R = 1000 Ω rồi thử.', 'I = 3 mA; tăng điện trở làm dòng giảm.'],
                    ['Đổi R = 220 Ω rồi thử.', 'I ≈ 13,64 mA; vượt mục tiêu 10 mA.'],
                    ['R = 330 Ω; thử mạch hở rồi LED ngược ở hai lượt riêng.', 'Mỗi lượt cho 0 mA trong mô hình lý tưởng.']
                ],
                troubleshooting: [
                    ['Dòng bằng 0 dù R đúng.', 'Kiểm tra Mạch kín và Thuận chiều; sửa từng lựa chọn rồi bấm Thử mạch.'],
                    ['Kết quả trên phiếu lệch 1000 lần.', 'Công thức cho đơn vị A; nhân 1000 để ghi mA.'],
                    ['Muốn kết luận LED thật không hỏng.', 'Bàn này không mô phỏng đặc tuyến, dòng rò hay hỏng linh kiện; cần kiểm chứng bằng mạch thực hoặc simulator linh kiện.']
                ],
                deliverables: ['Bảng R = 220/330/1000 Ω gồm dự đoán, mA và đạt/chưa đạt.', 'Hai ca lỗi mạch hở, LED ngược và lựa chọn điện trở cuối cùng.'],
                reflection: 'Vì sao không chọn 220 Ω dù LED vẫn sáng trong mô hình? Giả thiết LED rơi áp 2 V giới hạn kết luận của bạn thế nào?',
                next: 'Bài tiếp theo giữ đầu ra LED nhưng thay điện trở bằng bài toán thời gian: tự tính chu kỳ và kiểm tra đúng thời điểm chuyển trạng thái.'
            },
            {
                lessonId: 'timing', title: 'Thiết kế và kiểm tra nhịp LED',
                goal: 'Phân biệt chu kỳ, tần số và tỷ lệ bật; kiểm tra trạng thái tại đúng biên thời gian.',
                steps: [
                    ['Tính trước khi chạy', 'Trên phiếu, tính T = 200 + 800 ms, f = 1000/T và D = 200/T × 100%.', 'Dự đoán T = 1000 ms, f = 1 Hz, D = 20%.'],
                    ['Nhập nhịp ban đầu', 'Nhập Thời gian bật = 200, Thời gian tắt = 800 và Mỗi bước thời gian = 100 ms.', 'Ba ô cùng dùng ms, không nhập 0,2 để thay cho 200 ms.'],
                    ['Bắt đầu từ mốc 0', 'Bấm Áp dụng nhịp từ t = 0; ghi trạng thái LED và ba chỉ số T, f, D.', 'Ở t = 0, pha = 0 và LED sáng.'],
                    ['Kiểm tra biên tắt', 'Bấm Bước thời gian hai lần, ghi riêng kết quả t = 100 rồi 200 ms.', '100 ms còn sáng; đúng 200 ms đã tắt vì pha không còn nhỏ hơn thời gian bật.'],
                    ['Kiểm tra chu kỳ mới', 'Tiếp tục bước tới 900 rồi 1000 ms. Không dùng đồng hồ điện thoại để thay thời gian đang hiển thị.', '900 ms tắt; 1000 ms có pha 0 và sáng lại.'],
                    ['Thay tỷ lệ bật', 'Đổi bật/tắt thành 250/750, Mỗi bước = 250. Bấm Áp dụng nhịp từ t = 0 rồi bước một lần.', 'T = 1000 ms, f = 1 Hz, D = 25%; ở 250 ms LED đã tắt.'],
                    ['Giữ tỷ lệ, tăng tần số', 'Đổi bật/tắt thành 125/375, Mỗi bước = 125 rồi Áp dụng từ t = 0. So với lượt trước.', 'T = 500 ms, f = 2 Hz, D vẫn 25%.'],
                    ['Giải thích và lưu', 'Lưu bảng ba nhịp, trạng thái hai biên và giải thích vì sao D bằng nhau không có nghĩa nhịp giống nhau.', 'Phiếu ghi đây là bước thời gian mô hình, không phải thời gian chạy hàm delay trên Uno.']
                ],
                checks: [
                    ['Áp dụng 200/800 ms, bước 100 ms hai lần.', 'T = 1000 ms, 1 Hz, 20%; t = 100 sáng, t = 200 tắt.'],
                    ['Áp dụng 250/750 ms.', 'T = 1000 ms, 1 Hz, 25%.'],
                    ['Áp dụng 125/375 ms rồi bước tới t = 500 ms.', 'T = 500 ms, 2 Hz, 25%; tại 500 ms bắt đầu chu kỳ mới và sáng.']
                ],
                troubleshooting: [
                    ['Đổi thời gian nhưng kết quả đang ở giữa chu kỳ.', 'Bấm Áp dụng nhịp từ t = 0 sau mỗi bộ thông số để so cùng mốc đầu.'],
                    ['Không tới được thời điểm cần kiểm tra.', 'Chọn Mỗi bước thời gian chia hết mốc cần quan sát; dùng 100, 250 hoặc 125 ms như từng lượt.']
                ],
                deliverables: ['Bảng bật/tắt/T/f/D của cả ba nhịp.', 'Kết quả tại 100/200/900/1000 ms và giải thích điều kiện ở biên.'],
                reflection: 'Hai chương trình cùng D = 25% nhưng một nhịp 1 Hz, một nhịp 2 Hz khác nhau ở điểm nào?',
                next: 'Bài tiếp theo dùng một khoảng thời gian khác: đổi độ rộng Echo thành khoảng cách và xử lý trường hợp không có Echo.'
            },
            {
                lessonId: 'distance', title: 'Đổi Echo thành khoảng cách hợp lệ',
                goal: 'Dùng đúng đơn vị và hệ số chia hai; tách kết quả đo hợp lệ khỏi timeout.',
                steps: [
                    ['Ghi quy tắc và đơn vị', 'Ghi d = Echo × 0,034/2, với Echo tính bằng µs và d tính bằng cm. Hai chặng âm thanh gồm đường đi và đường về.', 'Phiếu không dùng ms hoặc vận tốc m/s lẫn với hệ số cm/µs.'],
                    ['Đặt một mẫu chuẩn', 'Nhập Độ rộng Echo = 1000. Dự đoán khoảng cách trước khi bấm Đổi Echo thành khoảng cách.', 'Đầu vào là số bạn nhập, không phải xung từ cảm biến thật.'],
                    ['Đọc cả hai chặng', 'Ghi kết quả cho Echo 1000 µs và chiều dài hai chặng được hiển thị.', 'Khoảng cách một chiều 17 cm; tổng hai chặng 34 cm.'],
                    ['Tăng gấp đôi Echo', 'Đổi riêng Echo thành 2000 rồi bấm đổi. So tỷ số giữa hai kết quả.', 'Khoảng cách tăng gấp đôi thành 34 cm theo giả thiết vận tốc không đổi.'],
                    ['Tạo timeout', 'Nhập Echo = 0, dự đoán rồi bấm đổi. Ghi nguyên trạng thái báo lỗi.', 'Không có khoảng cách hợp lệ; không ghi 0 cm vào cột số đo.'],
                    ['Thử đúng cửa sổ', 'Nhập Echo = 30000 rồi đổi. Đây là biên cuối được quy tắc chấp nhận.', 'Kết quả là 510 cm trong mô hình số học; chưa khẳng định cảm biến thật đo được xa như vậy.'],
                    ['Vượt cửa sổ một đơn vị', 'Đổi Echo thành 30001 và chạy lại; đối chiếu với 30000.', 'Báo No echo / ngoài cửa sổ 30000 µs.'],
                    ['Lưu bảng đo có trạng thái', 'Tách cột Echo, dự đoán, số cm và hợp lệ/lỗi. Với mẫu lỗi để trống cột số cm và ghi lý do.', 'Bảng giữ cả 0 và 30001; không loại hai ca lỗi hoặc gán số đo giả.']
                ],
                checks: [
                    ['Đổi Echo 1000 rồi 2000 µs.', 'Lần lượt 17 và 34 cm; tăng tuyến tính theo Echo trong mô hình.'],
                    ['Đổi Echo = 0 µs.', 'Timeout/không có khoảng cách hợp lệ, không phải 0 cm.'],
                    ['So Echo = 30000 và 30001 µs.', '30000 được đổi thành 510 cm; 30001 bị loại do vượt cửa sổ.']
                ],
                troubleshooting: [
                    ['Kết quả gấp đôi giá trị mong đợi.', 'Kiểm tra đã chia 2 cho đường âm thanh đi và về chưa.'],
                    ['Định gọi kết quả 510 cm là tầm đo thực.', 'Đây chỉ là công thức với cửa sổ khai báo. Kiểm tra tài liệu và thí nghiệm cảm biến thật trước khi kết luận tầm đo.']
                ],
                deliverables: ['Bảng 1000/2000/0/30000/30001 µs có cột trạng thái hợp lệ.', 'Một phép tính có đủ đơn vị và sơ đồ giải thích hai chặng âm thanh.'],
                reflection: 'Vì sao timeout không nên biến thành khoảng cách 0 cm khi xây dựng cảnh báo vật gần?',
                next: 'Bài tiếp theo nhận khoảng cách cùng cờ hợp lệ để chọn nhánh gần, xa hoặc lỗi.'
            },
            {
                lessonId: 'alarm', title: 'Kiểm tra ngưỡng và chính sách báo lỗi',
                goal: 'Thiết kế bảng quyết định đủ ba ca quanh ngưỡng và một ca dữ liệu lỗi.',
                steps: [
                    ['Chốt bảng kỳ vọng', 'Trên phiếu, viết điều kiện d < 20 cm và ba đầu vào 19, 20, 21 cm. Dự đoán NEAR/FAR trước khi bấm.', 'Đúng 20 không thỏa dấu <.'],
                    ['Đặt cấu hình', 'Bấm Đặt lại; giữ Ngưỡng = 20, Điều kiện gần = < và Dữ liệu = Echo hợp lệ.', 'Cả ngưỡng và khoảng cách đều là cm.'],
                    ['Thử dưới ngưỡng', 'Nhập Khoảng cách = 19 và bấm Kiểm tra một mẫu.', 'NEAR, LED sáng.'],
                    ['Thử đúng ngưỡng', 'Đổi riêng Khoảng cách = 20 rồi bấm kiểm tra.', 'FAR, LED tắt. Không sửa dấu để ép đạt dự đoán sai.'],
                    ['Thử trên ngưỡng', 'Đổi riêng Khoảng cách = 21 rồi bấm kiểm tra; hoàn tất bảng ba ca.', 'Nhánh FAR được chọn và LED tắt ở đầu vào trên ngưỡng.'],
                    ['Đổi một quy tắc', 'Đưa khoảng cách về 20 rồi đổi Điều kiện gần thành <=; kiểm tra lại đúng ca biên.', '20 chuyển thành NEAR/sáng; lý do thay đổi là dấu so sánh.'],
                    ['Tạo lỗi dữ liệu', 'Chọn Dữ liệu = Timeout / mất Echo rồi bấm kiểm tra. Ghi nhánh và lý do LED sáng riêng.', 'SENSOR_ERROR, LED sáng theo chính sách báo lỗi; không kết luận đang có vật gần.'],
                    ['Lưu và chọn chính sách', 'Lưu bảng điều kiện, hợp lệ, nhánh và LED. Viết bạn chọn < hay <= cho bài toán và vì sao.', 'Phiếu phân biệt LED sáng do NEAR với LED sáng do SENSOR_ERROR.']
                ],
                checks: [
                    ['Giữ dấu <, T = 20, Echo hợp lệ; thử 19/20/21 cm.', 'NEAR/sáng; FAR/tắt; FAR/tắt.'],
                    ['Ở 20 cm, đổi dấu từ < sang <=.', 'Nhánh đổi từ FAR sang NEAR.'],
                    ['Chọn Timeout / mất Echo rồi kiểm tra.', 'SENSOR_ERROR và LED sáng; khoảng cách không còn được dùng để quyết định gần/xa.']
                ],
                troubleshooting: [
                    ['20 cm cho kết quả khác bảng dự đoán.', 'Đọc lại dấu < hay <= trong ô Điều kiện gần. Chỉ đổi một yếu tố để xác định nguyên nhân.'],
                    ['LED sáng nhưng không biết vì sao.', 'Đọc tên nhánh trong kết quả. Một đầu ra LED không đủ phân biệt vật gần với lỗi dữ liệu.']
                ],
                deliverables: ['Bảng 19/20/21 cm cho dấu < và ca biên cho <=.', 'Một ca timeout có giải thích chính sách LED báo lỗi.'],
                reflection: 'Nếu chỉ nhìn LED, bạn có phân biệt được NEAR và SENSOR_ERROR không? Cần bổ sung thông tin nào khi báo cáo?',
                next: 'Bài cuối thêm hai ngưỡng và trạng thái nhớ để tránh cảnh báo đổi liên tục khi dữ liệu dao động quanh một ngưỡng.'
            },
            {
                lessonId: 'project', title: 'Xây dựng cảnh báo hai ngưỡng có nhớ',
                goal: 'Theo dõi trạng thái trước/sau qua một chuỗi dữ liệu, kể cả biên và timeout.',
                steps: [
                    ['Viết quy tắc chuyển trạng thái', 'Ghi: d < 20 bật, d > 25 tắt; từ 20 tới 25 giữ trạng thái trước. Timeout làm LED báo lỗi nhưng giữ biến alarm.', 'Có hai cột riêng: trạng thái nhớ alarm và đầu ra LED.'],
                    ['Đặt chuỗi thử', 'Nhập Chuỗi mẫu = 30,19,20,22,X,25,26; X viết thay cho timeout. Bấm Đặt lại OFF và đầu chuỗi.', 'Trước mẫu đầu, trạng thái nhớ OFF, con trỏ ở đầu chuỗi.'],
                    ['Chốt dự đoán cả chuỗi', 'Viết bảy dòng dự đoán trên phiếu trước khi bấm bước. Mỗi dòng dùng trạng thái của dòng trước.', 'Không tính từng mẫu như một lượt khởi động độc lập.'],
                    ['Kiểm tra ba mẫu đầu', 'Bấm Bước chuỗi mẫu ba lần; sau mỗi lần ghi nhớ trước/sau và LED.', '30 → OFF; 19 → ON; đúng 20 vẫn ON.'],
                    ['Kiểm tra vùng giữ và lỗi', 'Bước tiếp 22 rồi X. Ghi tên nhánh cho X thay vì ghi khoảng cách 0.', '22 giữ ON; X báo SENSOR_ERROR, LED sáng và biến nhớ vẫn ON.'],
                    ['Kiểm tra biên tắt', 'Bước tiếp 25 rồi 26. Đọc lý do chỉ mẫu cuối làm đổi trạng thái.', 'Đúng 25 giữ ON; 26 > 25 mới chuyển OFF.'],
                    ['Chứng minh ảnh hưởng lịch sử', 'Bấm Đặt lại OFF và đầu chuỗi. Nhập Mẫu tiếp theo = 22, Dữ liệu = Hợp lệ rồi Nhận mẫu nhập; tiếp tục nhập 19 rồi 22.', '22 từ OFF giữ OFF; 22 sau 19 giữ ON. Cùng đầu vào có thể khác đầu ra vì trạng thái trước khác nhau.'],
                    ['Tự tạo ca kiểm thử mới', 'Thử 19 → timeout → 30 bằng Mẫu tiếp theo và Dữ liệu. Không đặt lại giữa ba mẫu.', 'Sau 19 nhớ ON; timeout không xóa nhớ; 30 hợp lệ chuyển OFF.'],
                    ['Hoàn tất báo cáo', 'Lưu bảng bảy mẫu và hai lịch sử của 22 cm. Nêu một giới hạn của mô hình trước khi chuyển sang chạy sketch.', 'Báo cáo không dùng lượt chạy mới để chứng minh biến được giữ từ lượt trước.']
                ],
                checks: [
                    ['Từ OFF, chạy 30,19,20,22,X,25,26.', 'Trạng thái nhớ OFF,ON,ON,ON,ON,ON,OFF; X có nhánh SENSOR_ERROR.'],
                    ['Từ OFF nhận 22; đặt lại rồi nhận 19,22.', '22 ở lịch sử đầu giữ OFF; ở lịch sử sau giữ ON.'],
                    ['Nhận 19, timeout, 30 trong cùng lượt.', 'Nhớ ON qua timeout rồi OFF ở 30; LED lỗi và biến nhớ được ghi riêng.']
                ],
                troubleshooting: [
                    ['Bước chuỗi báo đã hết mẫu.', 'Bấm Đặt lại OFF và đầu chuỗi để bắt đầu lượt mới; không coi bấm thêm là tự lặp chuỗi.'],
                    ['Mọi mẫu 22 đều cho cùng kết quả.', 'Kiểm tra có đặt lại giữa các mẫu không. Trạng thái phải được giữ trong cùng lượt mới kiểm tra được lịch sử.'],
                    ['Ghi timeout thành OFF.', 'Tách nhánh lỗi khỏi trạng thái nhớ; theo quy tắc này timeout giữ alarm, chỉ LED chuyển sang chính sách báo lỗi.']
                ],
                deliverables: ['Trace bảy mẫu với nhớ trước/sau, nhánh và LED.', 'Hai thí nghiệm 22 cm có lịch sử khác nhau và kết luận về hai ngưỡng.'],
                reflection: 'Hai ngưỡng giúp gì khi khoảng cách dao động 21–24 cm? Điều gì vẫn cần kiểm chứng khi chuyển sang cảm biến và mạch thật?',
                next: 'Đã hoàn thành chuỗi mô hình. Dùng cùng bộ ca kiểm thử ở Wokwi để kiểm tra sketch và sơ đồ thực hành; giữ riêng số nhập vào mô hình với số đọc từ cảm biến mô phỏng.'
            }
        ]
    ),

    microbit: path(
        'Năm thí nghiệm về hiển thị và sự kiện',
        'Tạo hình, nhận nút bấm, thử ngưỡng, lưu trạng thái và tìm lỗi. Bàn này thực hiện các quy tắc cố định; để chạy MicroPython do bạn viết, dùng Python Editor và giữ cùng các ca kiểm thử.',
        [
            {
                lessonId: 'matrix', title: 'Tạo hai hình trên ma trận 5 × 5',
                goal: 'Dùng tọa độ chính xác để tạo chữ thập và chữ L, kiểm tra tác dụng bật/tắt một điểm.',
                steps: [
                    ['Xác định gốc tọa độ', 'Đọc nhãn ma trận: (0,0) ở góc trên trái, x tăng sang phải, y tăng xuống dưới. Vẽ khung 5 × 5 trên phiếu.', 'Cột cuối có x = 4, hàng cuối có y = 4.'],
                    ['Xóa hình cũ', 'Bấm Xóa / đặt lại. Nhập Tọa độ x = 2 và y = 2.', '25 ô đều tắt trước khi tạo hình mới.'],
                    ['Đặt tâm chữ thập', 'Bấm Bật điểm cho (2,2), ghi số LED đang bật.', 'Tâm sáng và số điểm là 1.'],
                    ['Thêm bốn cánh', 'Lần lượt nhập (1,2), (3,2), (2,1), (2,3); bấm Bật điểm sau mỗi cặp.', 'Chữ thập có 5 điểm; các điểm đã bật không bị xóa khi thêm điểm mới.'],
                    ['Bật lại cùng điểm', 'Nhập lại (2,2) rồi bấm Bật điểm. Dự đoán số điểm trước khi đọc kết quả.', 'Số điểm vẫn 5 vì mỗi tọa độ chỉ có một LED.'],
                    ['Tắt riêng một điểm', 'Giữ (2,2), bấm Tắt điểm, kiểm tra rồi bấm Bật điểm để phục hồi.', 'Tắt tâm còn 4; phục hồi tâm trở lại 5.'],
                    ['Tạo chữ L', 'Bấm Xóa / đặt lại. Bật cả cột x = 0, y từ 0 đến 4; tiếp tục hàng y = 4, x từ 1 đến 4.', 'Có 9 điểm sáng; góc (0,4) không được đếm hai lần.'],
                    ['Lưu cách dựng hình', 'Lưu hai ảnh hoặc bảng tọa độ và giải thích vì sao chữ L có 9 điểm. Ghi phân biệt bấm trực tiếp ô với nút Bật điểm.', 'Bấm trực tiếp ô là đảo bật/tắt; Bật điểm giữ điểm đã sáng.']
                ],
                checks: [
                    ['Bật (2,2),(1,2),(3,2),(2,1),(2,3).', 'Chữ thập có đúng 5 điểm.'],
                    ['Bật lại (2,2), sau đó Tắt điểm (2,2).', 'Số điểm lần lượt vẫn 5 rồi còn 4.'],
                    ['Xóa; dựng cột x = 0 và hàng y = 4.', 'Hình chữ L có 9 điểm, không phải 10.']
                ],
                troubleshooting: [
                    ['Hình bị quay hoặc lật.', 'Kiểm tra x là cột và y là hàng; y tăng xuống dưới theo nhãn trên ma trận.'],
                    ['Điểm đang sáng bị tắt khi bấm lại.', 'Bấm trực tiếp ô có tác dụng đảo trạng thái. Dùng Bật điểm nếu muốn bảo đảm điểm sáng.']
                ],
                deliverables: ['Hai hình cùng danh sách tọa độ.', 'Kết quả bật lặp/tắt một điểm và phép đếm 5 + 5 − 1 = 9.'],
                reflection: 'Bật điểm và đảo trạng thái khác nhau thế nào khi thao tác lặp lại cùng tọa độ?',
                next: 'Bài tiếp theo thay thao tác từng điểm bằng hai sự kiện A/B điều khiển toàn bộ hình hiển thị.'
            },
            {
                lessonId: 'buttons', title: 'Điều khiển hình bằng sự kiện A và B',
                goal: 'Dự đoán trạng thái màn hình theo đúng thứ tự sự kiện, không nhầm một lần bấm với giữ nút.',
                steps: [
                    ['Viết hai quy tắc', 'Ghi A → hiện trái tim, B → xóa màn hình. Chuẩn bị bảng gồm lượt, nút bấm và hình sau lượt đó.', 'Bảng ghi trạng thái sau từng sự kiện, không chỉ hình cuối.'],
                    ['Khởi động sạch', 'Bấm Khởi động lại và quan sát màn hình trước khi gửi nút.', 'Màn hình trống, chưa có lịch sử A/B.'],
                    ['Phát một sự kiện A', 'Bấm Bấm A: hiện trái tim một lần rồi ghi kết quả.', 'Hiện một trái tim.'],
                    ['Lặp sự kiện A', 'Bấm A lần thứ hai; so hình trước và sau.', 'Vẫn một trái tim; không tạo thêm hai hình hoặc cộng số lượng.'],
                    ['Xóa bằng B', 'Bấm Bấm B: xóa rồi ghi dòng thứ ba của chuỗi A,A,B.', 'Màn hình trống, sự kiện cuối là B.'],
                    ['Đổi thứ tự', 'Khởi động lại rồi bấm B, A; chụp hoặc ghi hai trạng thái theo thứ tự.', 'B cho trống; A sau đó cho trái tim.'],
                    ['So hai chuỗi ngắn', 'Khởi động lại giữa hai lượt; thử A,B và B,A. Giải thích vì sao cùng hai nút nhưng hình cuối khác.', 'A,B kết thúc trống; B,A kết thúc trái tim.'],
                    ['Lưu và nêu giới hạn', 'Lưu hai bảng sự kiện. Ghi một lần bấm nút trên trang tạo một sự kiện rời, không kiểm tra thời gian giữ nút thật.', 'Kết luận dựa thứ tự sự kiện; không suy ra cơ chế thăm dò nút của chương trình MicroPython.']
                ],
                checks: [
                    ['Từ khởi động, bấm A,A,B.', 'Hình sau từng sự kiện: tim, tim, trống.'],
                    ['Từ khởi động, bấm B,A.', 'Lượt trước màn hình trống; lượt sau hiện hình tim.'],
                    ['So A,B với B,A sau khi khởi động lại mỗi lượt.', 'Hình cuối khác nhau vì sự kiện sau ghi đè trạng thái trước.']
                ],
                troubleshooting: [
                    ['Lịch sử còn sự kiện của lượt trước.', 'Bấm Khởi động lại trước mỗi chuỗi cần so sánh.'],
                    ['Định thử giữ nút hoặc hai nút cùng lúc.', 'Bài này chỉ có sự kiện rời A và B. Dùng bài Bộ đếm để kiểm tra A+B theo quy tắc ưu tiên có sẵn.']
                ],
                deliverables: ['Bảng A,A,B và B,A.', 'Kết luận có ví dụ về tác dụng thứ tự sự kiện.'],
                reflection: 'Vì sao A,A vẫn chỉ hiện một trái tim? Khác biệt nào giữa một đầu ra hiển thị và một biến đếm?',
                next: 'Bài tiếp theo dùng đầu vào số thay cho nút bấm và kiểm tra ba ca sát ngưỡng ánh sáng.'
            },
            {
                lessonId: 'light', title: 'Thiết kế quy tắc hiển thị khi trời tối',
                goal: 'Thử đầy đủ dưới ngưỡng, đúng ngưỡng và trên ngưỡng trên thang sáng tương đối.',
                steps: [
                    ['Xác định đại lượng', 'Ghi mức sáng là số nguyên 0..255, không phải lux và không đọc ánh sáng qua camera. Quy tắc là mức sáng < ngưỡng thì hiện tim.', 'Đơn vị trên phiếu là mức tương đối, không gắn nhãn lux.'],
                    ['Về cấu hình mẫu', 'Bấm Đặt lại, kiểm tra Ngưỡng = 80 và Mức sáng tương đối = 79.', 'Chưa có lượt đọc mới sau đặt lại.'],
                    ['Dự đoán ba ca', 'Ghi trước hình kỳ vọng cho 79, 80, 81 với ngưỡng 80.', 'Chỉ 79 nhỏ hơn 80.'],
                    ['Thử dưới ngưỡng', 'Bấm Thử ngưỡng − 1 và ghi giá trị thực được đưa vào ô Mức sáng.', '79 cho nhánh tối, hiện tim.'],
                    ['Thử đúng và trên ngưỡng', 'Bấm Thử đúng ngưỡng rồi Thử ngưỡng + 1; ghi riêng hai dòng.', '80 và 81 đều xóa màn hình.'],
                    ['Chuyển ngưỡng', 'Đổi Ngưỡng = 100 rồi thử lại cả ba nút biên. Không giữ nguyên bảng dự đoán của ngưỡng 80.', '99 hiện tim; 100 và 101 xóa.'],
                    ['Tự chọn một mẫu', 'Giữ ngưỡng 100, nhập Mức sáng = 0 rồi Đọc một mẫu; sau đó thử 255.', '0 hiện tim; 255 xóa; đây là hai đầu miền nhập hợp lệ.'],
                    ['Lưu hai bảng ngưỡng', 'Lưu sáu ca quanh 80/100 và hai đầu miền 0/255. Giải thích điều gì xảy ra ở đúng ngưỡng.', 'Mỗi kết quả có cả ngưỡng đang dùng, mức đọc và hình sau đọc.']
                ],
                checks: [
                    ['Ngưỡng 80; dùng ba nút thử biên.', '79 → tim; 80 → trống; 81 → trống.'],
                    ['Đổi ngưỡng 100; dùng lại ba nút.', '99 → tim; 100 → trống; 101 → trống.'],
                    ['Ngưỡng 100; đọc 0 rồi 255.', '0 → tim; 255 → trống trong miền 0..255.']
                ],
                troubleshooting: [
                    ['Mức sáng nhập bị từ chối.', 'Dùng số nguyên từ 0 đến 255. Đọc đúng tên ô để không nhập giá trị vào Ngưỡng.'],
                    ['Thử đúng ngưỡng nhưng hiện tim.', 'Đọc lại ngưỡng đang đặt và mức sáng hiện trong ô; các nút biên dùng ngưỡng hiện tại.']
                ],
                deliverables: ['Bảng hai bộ ngưỡng và hai ca đầu miền.', 'Lời giải thích dấu < và một giới hạn của đầu vào mô hình.'],
                reflection: 'Nếu muốn hiện tim cả khi mức sáng bằng ngưỡng thì quy tắc phải đổi ra sao? Bàn này đã cho sửa dấu đó chưa?',
                next: 'Bài tiếp theo cần nhớ các sự kiện cũ: A tăng biến đếm, B đặt lại và A+B có một chính sách ưu tiên rõ ràng.'
            },
            {
                lessonId: 'counter', title: 'Tạo bộ đếm có đặt lại và ưu tiên',
                goal: 'Lập bảng chuyển trạng thái và phân biệt tăng tích lũy với ghi đè giá trị.',
                steps: [
                    ['Chốt trạng thái đầu', 'Ghi count = 0 khi khởi động; A tăng một đơn vị; B đặt về 0. Chuẩn bị cột trước/sự kiện/sau.', 'Quy tắc cập nhật dùng count trước đó.'],
                    ['Khởi động lại', 'Bấm Khởi động lại và đọc dòng count = 0.', 'Không dùng số còn lại từ lượt thực hành trước.'],
                    ['Tăng hai lần', 'Bấm Bấm A (+1) hai lần; ghi 0→1 rồi 1→2.', 'Giá trị sau lần thứ hai là 2.'],
                    ['Đặt lại lặp', 'Bấm Bấm B (đặt 0) hai lần, ghi cả hai lượt.', '2→0 rồi 0→0; B không làm số âm.'],
                    ['Tăng sau reset', 'Bấm và nhả A một lần sau hai lần B; đối chiếu với giá trị vừa đặt lại.', '0→1, không trở về 3.'],
                    ['Thử sự kiện cùng lượt', 'Từ count = 1, bấm A+B cùng lượt (B ưu tiên). Ghi rõ đây là sự kiện đồng thời theo quy tắc mô hình.', 'Count trở về 0 vì B ưu tiên; không lần lượt cộng rồi giữ kết quả 1.'],
                    ['Đối chiếu hai khởi động', 'Bấm A ba lần, rồi Khởi động lại; thực hiện lại cùng ba A và so bảng.', 'Mỗi lượt từ khởi động đều đi 0,1,2,3.'],
                    ['Lưu bảng trạng thái', 'Lưu chuỗi A,A,B,B,A và ca A+B. Phân biệt số count với cách cuộn chữ LED trong editor thật.', 'Bảng không nhận kết quả này là lần thực thi MicroPython.']
                ],
                checks: [
                    ['Từ 0 bấm A,A,B,B,A.', 'Count sau từng lượt: 1,2,0,0,1.'],
                    ['Từ một giá trị dương bấm A+B cùng lượt.', 'Count = 0; reset có ưu tiên.'],
                    ['Bấm A ba lần, Khởi động lại rồi thử lại.', 'Mỗi lượt mới đều bắt đầu ở 0; ba A cho 3.']
                ],
                troubleshooting: [
                    ['A,A không ra 2 trong bài này.', 'Kiểm tra đang ở bài Bộ đếm, không ở bài dự án với quy tắc lỗi A→1; khởi động lại rồi thử hai A.'],
                    ['Nhầm bấm A rồi B với A+B.', 'Dùng đúng nút A+B cùng lượt để thử chính sách ưu tiên; hai nút riêng tạo hai sự kiện khác nhau.']
                ],
                deliverables: ['Bảng trước/sự kiện/sau của chuỗi chính.', 'Một ca ưu tiên A+B và một ca khởi động lại.'],
                reflection: 'Biến count giữ thông tin gì mà hình trái tim ở bài nút bấm không giữ? Vì sao cần thử B,B?',
                next: 'Bài cuối cố ý thay quy tắc tăng bằng phép gán để tìm chuỗi ngắn nhất làm lỗi xuất hiện, rồi kiểm tra lại sau sửa.'
            },
            {
                lessonId: 'project', title: 'Tìm lỗi và kiểm chứng bộ đếm',
                goal: 'Tái hiện lỗi bằng một chuỗi ngắn, phân biệt kết quả từng bước và kết quả cuối, chạy lại bộ kiểm thử sau sửa.',
                steps: [
                    ['Ghi tiêu chí đúng', 'Viết A phải tăng count thêm 1, B và khởi động đặt 0; A+B ưu tiên B. Dùng quy tắc này làm chuẩn trước khi chọn bản lỗi.', 'Chuẩn đánh giá được ghi trước khi nhìn kết quả.'],
                    ['Chạy bản đúng', 'Chọn Quy tắc mô hình = Quy tắc đúng: A → count + 1. Bấm Chạy 3 ca kiểm thử mô hình.', 'Cả ba ca đạt khi đối chiếu mọi trạng thái trung gian.'],
                    ['Đọc một hàng kiểm thử', 'Chọn hàng A,A,B,A, ghi kỳ vọng 1→2→0→1 và đối chiếu cột quan sát.', 'Không chỉ kiểm tra số cuối cùng bằng 1.'],
                    ['Tạo lỗi có chủ đích', 'Chọn Cố ý tạo lỗi: A → 1. Việc đổi quy tắc tự đưa bộ đếm về 0; bấm A hai lần.', 'Hai A cho 1→1, trái kỳ vọng 1→2.'],
                    ['Tìm ca ngắn nhất', 'Khởi động lại bản lỗi. Thử một A rồi hai A; ghi ca nào bắt đầu phân biệt đúng với sai.', 'Một A chưa phát hiện lỗi; hai A phát hiện lỗi tích lũy.'],
                    ['Chạy toàn bộ ca trên bản lỗi', 'Bấm Chạy 3 ca kiểm thử mô hình. Ghi từng ca đạt/chưa đạt và vị trí lệch đầu tiên.', 'Các ca chứa A liên tiếp cho trạng thái trung gian sai, kể cả khi số cuối trùng.'],
                    ['Sửa và kiểm tra lại', 'Đổi về Quy tắc đúng, bấm Khởi động lại rồi Chạy 3 ca kiểm thử mô hình.', 'Bộ ba ca trở lại 3/3 đạt; không chỉ chạy lại ca A,A.'],
                    ['Bổ sung kiểm thử riêng', 'Dùng nút sự kiện thử A+B,B,B; lưu số sau từng lượt và giải thích tại sao reset lặp vẫn cần kiểm tra.', 'Cả ba sự kiện cho 0 ở quy tắc đúng.'],
                    ['Lưu hồ sơ lỗi', 'Lưu quy tắc lỗi, chuỗi tái hiện ngắn nhất, kỳ vọng/thực tế và bộ ca sau sửa. Ghi rõ đây là kiểm thử quy tắc có sẵn.', 'Hồ sơ có đủ bước để người khác làm lại; chưa tự nhận đã chạy mã Python của bạn.']
                ],
                checks: [
                    ['Bản đúng: chạy bộ 3 ca.', '3/3 ca có mọi trạng thái trung gian khớp.'],
                    ['Bản lỗi A→1: từ 0 bấm A,A.', 'Quan sát 1,1; kỳ vọng 1,2; lỗi xuất hiện ở A thứ hai.'],
                    ['Đổi lại bản đúng và chạy toàn bộ 3 ca; thêm A+B,B,B.', 'Bộ ca đạt; chuỗi bổ sung luôn cho 0.']
                ],
                troubleshooting: [
                    ['Số cuối đúng nên tưởng ca đã đạt.', 'Đối chiếu mọi trạng thái trung gian. Chuỗi kết thúc bằng reset có thể che lỗi của các sự kiện trước.'],
                    ['Đã sửa mã Python nhưng bảng mô hình không đổi.', 'Bàn này chỉ dùng hai quy tắc trong ô chọn. Chạy mã tự viết và cùng bộ ca trong Python Editor.']
                ],
                deliverables: ['Phiếu lỗi có điều kiện đầu, chuỗi A,A, kỳ vọng và thực tế.', 'Kết quả cả ba ca trước/sau sửa và ca ưu tiên/reset lặp.'],
                reflection: 'Tại sao một ca kết thúc đúng chưa chứng minh toàn bộ quá trình đúng? Bạn sẽ chuyển bộ ca này sang Python Editor như thế nào?',
                next: 'Đã hoàn thành chuỗi mô hình micro:bit. Chuyển sang Python Editor, tự viết chương trình rồi dùng lại các bảng kiểm thử để đánh giá chương trình thật.'
            }
        ]
    ),

    'vex-iq': path(
        'Năm thí nghiệm về đường đi và điều khiển',
        'Từ một lệnh tiến tới tuyến có đích, ngưỡng dừng và phép tính phản hồi. Lưới dùng ô lý tưởng; bài phản hồi chỉ tính một lần, không mô phỏng motor, quãng hãm hay độ ổn định của robot thật.',
        [
            {
                lessonId: 'drive', title: 'Đi ba bước và kiểm tra hướng xuất phát',
                goal: 'Theo dõi tọa độ sau từng lệnh và hiểu một tuyến chỉ có nghĩa khi đã chốt hướng đầu.',
                steps: [
                    ['Đọc trục và ký hiệu', 'Xác định (0,0) ở trên trái, x tăng sang phải, y tăng xuống dưới. Ghi F là tiến một ô, không phải một số mm.', 'Đông làm tăng x; nam làm tăng y.'],
                    ['Chốt tuyến', 'Nhập Tuyến lệnh F, L, R = F,F,F và Hướng khởi đầu = đông.', 'Có đúng ba lệnh F, ngăn bằng dấu phẩy.'],
                    ['Về điểm đầu', 'Bấm Đặt lại điểm đầu, ghi trạng thái (0,0,đông) trước khi bước.', 'Mũi tên ở ô đầu hướng sang phải.'],
                    ['Bước thứ nhất', 'Dự đoán rồi bấm Bước một lệnh một lần; ghi tọa độ và hướng.', '(1,0,đông), một lệnh tiến.'],
                    ['Hoàn tất ba bước', 'Bấm thêm hai lần và ghi riêng mỗi dòng.', '(2,0,đông) rồi (3,0,đông); ba tiến, không rẽ.'],
                    ['Đổi riêng hướng đầu', 'Chọn Hướng khởi đầu = nam, bấm Đặt lại điểm đầu rồi bước lại cùng ba F.', '(0,1,nam), (0,2,nam), (0,3,nam).'],
                    ['Thử giới hạn sân', 'Giữ hướng nam, đổi tuyến thành F,F,F,F, đặt lại rồi Chạy hết từ đầu.', 'Lệnh thứ tư bị chặn vì ra ngoài biên y = 3; không thêm một ô ngoài sân.'],
                    ['Lưu hai trace và giới hạn', 'Lưu hai tuyến cùng lệnh khác hướng đầu và ca chạm biên. Vẽ chuỗi chương trình → bộ điều khiển → motor → bánh xe.', 'Không dùng ba ô để tự khẳng định robot thực đi được một quãng mm cụ thể.']
                ],
                checks: [
                    ['Hướng đông, F,F,F từ điểm đầu.', '(3,0,đông), 3 tiến/0 rẽ.'],
                    ['Hướng nam, cùng F,F,F từ điểm đầu.', '(0,3,nam), 3 tiến/0 rẽ.'],
                    ['Hướng nam, F,F,F,F từ điểm đầu.', 'Dừng ở biên sau ba lần tiến; lệnh thứ tư không chuyển ô.']
                ],
                troubleshooting: [
                    ['Đổi tuyến/hướng giữa lượt bị báo lỗi.', 'Bấm Đặt lại điểm đầu sau mỗi lần sửa để giữ điều kiện đầu nhất quán.'],
                    ['Nhầm x và y.', 'Đọc nhãn ô: x sang phải, y xuống dưới; ghi cả hướng bên cạnh tọa độ.']
                ],
                deliverables: ['Hai bảng sau từng F ở hướng đông và nam.', 'Ca chạm biên cùng sơ đồ chuỗi điều khiển.'],
                reflection: 'Vì sao cùng ba lệnh F có thể kết thúc ở hai vị trí? Cần bổ sung dữ liệu gì trước khi quy đổi ô thành quãng đường thật?',
                next: 'Bài tiếp theo thêm lệnh quay và kiểm tra cả hướng cuối, thay vì chỉ nhìn ô đích.'
            },
            {
                lessonId: 'turn', title: 'Ghép tiến và rẽ thành một góc đường',
                goal: 'Phân biệt lệnh đổi hướng với lệnh đổi vị trí và phát hiện tuyến ra ngoài sân.',
                steps: [
                    ['Ghi quy ước quay', 'Viết R là quay phải 90°, L là quay trái 90° tại chỗ. Cả hai không tự tiến thêm một ô.', 'Vị trí giữ nguyên sau R/L; chỉ mũi tên đổi.'],
                    ['Chuẩn bị lượt chuẩn', 'Nhập F,R,F, chọn hướng đông, bấm Đặt lại điểm đầu.', 'Trạng thái đầu (0,0,đông).'],
                    ['Tiến trước khi rẽ', 'Bấm Bước một lệnh cho F và ghi (1,0,đông).', 'Robot mới đi đúng một ô sang phải.'],
                    ['Quan sát riêng lệnh R', 'Bấm bước cho R; đối chiếu tọa độ trước/sau.', 'Vẫn (1,0), hướng đổi thành nam.'],
                    ['Hoàn tất góc', 'Bấm bước cho F cuối; ghi trạng thái và tổng số tiến/rẽ.', '(1,1,nam), 2 tiến/1 rẽ.'],
                    ['Đối chiếu rẽ trái ở biên', 'Đổi tuyến F,L,F, Đặt lại rồi Chạy hết từ đầu.', 'Sau L hướng bắc ở (1,0); F tiếp theo bị chặn, không đi đến y âm.'],
                    ['Quay một vòng tại chỗ', 'Nhập R,R,R,R, đặt lại hướng đông rồi chạy. Ghi tọa độ sau mỗi R.', 'Vị trí luôn (0,0); bốn R trở về đông, 0 tiến/4 rẽ.'],
                    ['Lưu và đọc trace', 'Lưu ba tuyến, trạng thái sau mỗi lệnh và dòng bị chặn. Chỉ ra vì sao một F sau rẽ có thể không thực hiện được.', 'Báo cáo kiểm tra cả hướng, vị trí và điều kiện biên.']
                ],
                checks: [
                    ['Từ (0,0,đông), chạy F,R,F.', '(1,1,nam), 2 tiến/1 rẽ.'],
                    ['Cùng điều kiện đầu, chạy F,L,F.', 'Lệnh cuối ra ngoài biên; giữ (1,0,bắc) và báo dừng.'],
                    ['Chạy R,R,R,R từ hướng đông.', 'Về hướng đông tại (0,0), không có bước tiến.']
                ],
                troubleshooting: [
                    ['Tưởng sau rẽ robot phải sang ô bên cạnh.', 'Bước riêng R/L và xem tọa độ giữ nguyên. Chỉ F thực hiện dịch chuyển.'],
                    ['Tuyến mới tiếp tục từ điểm cũ.', 'Bấm Đặt lại điểm đầu trước khi chạy tuyến khác.']
                ],
                deliverables: ['Ba trace tiến-rẽ, rẽ vào biên và quay tại chỗ.', 'Một hình hoặc bảng phân biệt vị trí và hướng.'],
                reflection: 'Nếu chỉ ghi ô cuối mà bỏ hướng, bạn có bỏ sót khác biệt nào khi nối sang tuyến tiếp theo?',
                next: 'Bài tiếp theo thay tuyến lệnh cố định bằng một quyết định dựa trên khoảng cách và cờ dữ liệu hợp lệ.'
            },
            {
                lessonId: 'detect', title: 'Kiểm tra quyết định dừng quanh vật cản',
                goal: 'Chọn nhánh nhất quán tại ngưỡng, đổi đơn vị đúng và có cách xử lý dữ liệu lỗi.',
                steps: [
                    ['Viết chuẩn an toàn của bài', 'Ghi T = 20 cm, điều kiện d < T thì DỪNG; còn lại TIẾN CHẬM khi dữ liệu hợp lệ.', 'Bảng kỳ vọng có ba khoảng cách 19/20/21 cm.'],
                    ['Về cấu hình chuẩn', 'Bấm Đặt lại, giữ Dữ liệu = Hợp lệ và Điều kiện dừng = <.', 'Ngưỡng T = 20 cm, khoảng cách đầu 19 cm.'],
                    ['Thử dưới ngưỡng', 'Nhập 19 rồi Kiểm tra quyết định; ghi cả cm và mm trong kết quả.', '19 cm = 190 mm; điều kiện đúng và chọn DỪNG.'],
                    ['Thử đúng ngưỡng', 'Nhập 20, giữ các ô khác rồi kiểm tra.', '20 cm = 200 mm; điều kiện < sai nên TIẾN CHẬM.'],
                    ['Thử trên ngưỡng', 'Nhập 21 rồi kiểm tra; hoàn tất bảng ba ca.', '21 cm = 210 mm; TIẾN CHẬM.'],
                    ['Đổi dấu để thử chính sách', 'Đưa khoảng cách về 20, đổi Điều kiện dừng thành <= rồi kiểm tra.', 'DỪNG ở đúng ngưỡng; thay đổi do quy tắc, không do đơn vị.'],
                    ['Tạo dữ liệu không hợp lệ', 'Chọn Dữ liệu = Không hợp lệ và Kiểm tra quyết định. Sau đó thử riêng d = 0 với lựa chọn Hợp lệ.', 'Cả hai đều DỪNG/BÁO LỖI; 0 không được xem là số đo khoảng cách dùng được trong quy tắc này.'],
                    ['Lưu quyết định và giới hạn', 'Lưu bảng đầu vào/đơn vị/dấu/nhánh. Viết một câu phân biệt lệnh dừng với quãng đường robot còn trôi sau lệnh.', 'Không khẳng định mô hình đã kiểm tra phanh, độ trễ hay khoảng cách an toàn vật lý.']
                ],
                checks: [
                    ['T = 20 cm, dấu <, dữ liệu hợp lệ; đọc 19/20/21.', 'DỪNG; TIẾN CHẬM; TIẾN CHẬM.'],
                    ['Ở 20 cm đổi dấu <=.', 'DỪNG; đổi cả hai vế sang mm vẫn giữ quyết định.'],
                    ['Dữ liệu Không hợp lệ; tiếp tục thử d = 0 với lựa chọn Hợp lệ.', 'Cả hai ca đều DỪNG/BÁO LỖI, không tạo khoảng cách giả.']
                ],
                troubleshooting: [
                    ['20 cm bị so với 20 mm.', 'Đổi cả khoảng cách và ngưỡng: 20 cm = 200 mm. Không chỉ đổi một vế.'],
                    ['Chọn Hợp lệ mà d = 0 vẫn báo lỗi.', 'Quy tắc bài yêu cầu d > 0; đọc nhánh lỗi, không ép dùng 0 làm số đo thật.']
                ],
                deliverables: ['Bảng ba ca biên và bảng quy đổi cm/mm.', 'Hai ca lỗi và một nhận xét về giới hạn quãng hãm.'],
                reflection: 'Tại sao quyết định DỪNG đúng trong mô hình chưa đủ chứng minh robot thật tránh được va chạm?',
                next: 'Bài tiếp theo ghép nhiều lệnh thành nhiệm vụ có điều kiện đầu, đích và tiêu chí hoàn thành được chốt trước.'
            },
            {
                lessonId: 'mission', title: 'Hoàn thành nhiệm vụ với hai tuyến khác nhau',
                goal: 'Đánh giá một tuyến bằng vị trí và hướng đích, sau đó so số lệnh cần dùng.',
                steps: [
                    ['Chốt nhiệm vụ', 'Ghi đầu (0,0,đông), đích (3,2,nam). Không sửa tiêu chí sau khi đã xem kết quả.', 'Tiêu chí gồm cả tọa độ và hướng.'],
                    ['Lập tuyến ngắn', 'Nhập F,F,F,R,F,F, chọn hướng đông và Đặt lại điểm đầu.', 'Có 5 lệnh tiến và 1 rẽ trước khi chạy.'],
                    ['Dự đoán theo từng lệnh', 'Tự lập bảng 6 dòng x,y,hướng rồi mới bấm Bước một lệnh.', 'Ba F đầu tới (3,0); R chuyển hướng nam mà không đổi ô.'],
                    ['Chạy tuyến thứ nhất', 'Bước đủ sáu lệnh hoặc dùng Chạy hết từ đầu để đối chiếu bảng dự đoán.', 'Kết thúc (3,2,nam), đạt tiêu chí đã chốt.'],
                    ['Lập tuyến thay thế', 'Nhập F,R,F,L,F,F,R,F, giữ hướng đông, Đặt lại rồi chạy từ đầu.', 'Cũng tới (3,2,nam), 5 tiến/3 rẽ.'],
                    ['So sánh có cùng điều kiện', 'Đặt hai trace cạnh nhau, so tiêu chí đích trước rồi mới so số rẽ.', 'Cả hai đạt nhiệm vụ; tuyến đầu ít hơn 2 rẽ trong mô hình.'],
                    ['Thử một tuyến chưa đạt', 'Nhập F,F,F,R,F, đặt lại rồi chạy. Ghi rõ tiêu chí nào thiếu.', 'Dừng ở (3,1,nam); thiếu một bước tiến nên chưa tới đích.'],
                    ['Lưu hồ sơ nhiệm vụ', 'Lưu điều kiện đầu, đích, hai tuyến đạt và tuyến chưa đạt. Nêu yếu tố thực tế chưa được mô hình xét.', 'Không đổi số rẽ thành số giây hoặc độ chính xác cơ khí nếu chưa có dữ liệu.']
                ],
                checks: [
                    ['Chạy F,F,F,R,F,F từ hướng đông.', '(3,2,nam); 5 tiến/1 rẽ; đạt nhiệm vụ.'],
                    ['Chạy F,R,F,L,F,F,R,F cùng điều kiện đầu.', '(3,2,nam); 5 tiến/3 rẽ; cũng đạt.'],
                    ['Bỏ F cuối khỏi tuyến thứ nhất và chạy lại.', '(3,1,nam); chưa đạt dù hướng đúng.']
                ],
                troubleshooting: [
                    ['Đã thấy ô (3,2) nên bỏ qua hướng cuối.', 'Đọc hướng trong kết quả và so với tiêu chí nam; vị trí đúng chưa đủ cho nhiệm vụ có yêu cầu hướng.'],
                    ['So hai tuyến chạy từ điều kiện đầu khác nhau.', 'Giữ hướng đông và Đặt lại trước từng tuyến; lưu cùng đầu, đích và quy tắc sân.']
                ],
                deliverables: ['Hai trace đạt cùng tiêu chí và số tiến/rẽ.', 'Một tuyến chưa đạt có giải thích tiêu chí bị thiếu.'],
                reflection: 'Khi hai tuyến cùng đạt đích, bạn còn cần dữ liệu gì để quyết định tuyến nào tốt hơn trên robot thật?',
                next: 'Bài cuối tính một lệnh phản hồi từ góc đo, kiểm tra dấu, góc qua ±180° và giới hạn lệnh bánh.'
            },
            {
                lessonId: 'control', title: 'Tính phản hồi góc và phát hiện bão hòa',
                goal: 'Giải thích dấu sai lệch và lệnh hai bánh; phân biệt một phép tính điều khiển với bằng chứng hệ kín ổn định.',
                steps: [
                    ['Ghi quy ước và công thức', 'Ghi góc dương ngược chiều kim đồng hồ; e là góc mục tiêu trừ góc đo đã bọc ngắn nhất; u = Kp × e.', 'Lệnh trái = tốc độ cơ sở − u, phải = tốc độ cơ sở + u.'],
                    ['Đặt ca đầu', 'Bấm Đặt lại; giữ mục tiêu 0°, góc đo 20°, tốc độ cơ sở 30% và Kp = 0,5.', 'Dự đoán e = −20°, u = −10 điểm %.'],
                    ['Tính lệnh sửa góc', 'Bấm Tính một lần phản hồi và ghi hai lệnh bánh.', 'Trái 40%, phải 20%; xu hướng lý tưởng rẽ phải.'],
                    ['Đảo dấu sai lệch', 'Chỉ đổi Góc đo thành −20° rồi tính lại.', 'e = 20°, trái 20%, phải 40%; xu hướng rẽ trái.'],
                    ['Kiểm tra không có sai lệch', 'Đưa mục tiêu và góc đo cùng về 0°, giữ các ô khác rồi tính.', 'e = 0, hai bánh 30%, xu hướng đi thẳng lý tưởng.'],
                    ['Qua đường nối góc', 'Nhập mục tiêu 179°, góc đo −179°, Kp = 0,5 rồi tính.', 'e ngắn nhất = −2°, không phải 358°; trái 31%, phải 29%.'],
                    ['Tạo bão hòa có chủ đích', 'Đưa mục tiêu 0°, góc đo 20°, tốc độ 30%; đổi Kp thành 10 rồi tính.', 'Lệnh bị chặn trong −100..100%; có cảnh báo bão hòa.'],
                    ['So sánh và kết luận', 'Lưu năm ca. Giải thích tăng Kp làm tăng độ lớn hiệu chỉnh nhưng không tự chứng minh đáp ứng tốt hơn.', 'Báo cáo ghi chưa xét độ trễ, động lực học, I/D hay kiểm thử ổn định theo thời gian.']
                ],
                checks: [
                    ['Mục tiêu 0°, đo +20°, cơ sở 30%, Kp = 0,5; rồi đổi đo −20°.', 'Lệnh 40/20% rồi 20/40%; hướng sửa đổi khi dấu sai lệch đổi.'],
                    ['Mục tiêu 179°, đo −179°, cơ sở 30%, Kp = 0,5.', 'e = −2°; lệnh trái/phải 31/29%.'],
                    ['Mục tiêu 0°, đo 20°, cơ sở 30%, Kp = 10.', 'Lệnh trái 100%, phải −100%; báo bão hòa, không kết luận hệ ổn định.']
                ],
                troubleshooting: [
                    ['Sai lệch tính thành 358°.', 'Dùng góc ngắn nhất qua ±180° theo kết quả mô hình; ghi cả quy ước chiều góc.'],
                    ['Lệnh bánh không bằng công thức chưa giới hạn.', 'Kiểm tra bão hòa: đầu ra cuối được chặn trong −100..100%. Ghi lệnh yêu cầu và lệnh sau giới hạn riêng.']
                ],
                deliverables: ['Bảng target/measured/e/Kp/u/trái/phải cho năm ca.', 'Kết luận về dấu điều khiển, bão hòa và điều chưa được kiểm chứng.'],
                reflection: 'Vì sao Kp lớn và có giới hạn lệnh vẫn có thể làm robot thật rung hoặc mất ổn định? Cần thu thêm chuỗi số đo nào?',
                next: 'Đã hoàn thành chuỗi mô hình. Chuyển sang GearsBot để thử chương trình và chuyển động; so lệnh tính với quan sát robot, không coi hai nguồn dữ liệu là một.'
            }
        ]
    ),

    'lego-spike': path(
        'Năm thí nghiệm xây dựng trạm phân loại',
        'Bắt đầu với tỷ số truyền, sau đó xây bảng màu, chống đếm lặp, máy trạng thái và bộ đánh giá. Các góc, nhãn và chu kỳ ở đây do quy tắc mô hình tạo ra; chúng không đo motor hoặc vật thật.',
        [
            {
                lessonId: 'mechanism', title: 'Tính góc tay gạt qua bộ truyền',
                goal: 'Liên hệ góc motor, tỷ số số răng và chiều quay của tay gạt.',
                steps: [
                    ['Vẽ chuỗi truyền động', 'Vẽ motor → bánh vào → bánh ra → tay gạt. Ghi hai bánh răng ngoài quay ngược chiều.', 'Tay gạt gắn trục ra; dấu góc thể hiện chiều tương đối với mốc đã chọn.'],
                    ['Đặt bộ truyền', 'Bấm Đặt lại, giữ Răng bánh vào = 12 và Răng bánh ra = 36.', 'Tỷ số góc ra/góc vào bằng −12/36 = −1/3.'],
                    ['Chọn mốc nghỉ', 'Nhập Góc motor = 0 rồi Tính và đối chiếu.', 'Góc tay gạt = 0°; đây là mốc giả định, chưa đo vị trí thật.'],
                    ['Thử hành trình 90°', 'Nhập Góc motor = 90, tính trước trên phiếu rồi bấm tính.', 'Góc trục ra theo công thức là −30°, ngược chiều motor.'],
                    ['Trở về mốc', 'Nhập lại Góc motor = 0, giữ số răng như cũ rồi bấm tính.', 'Góc ra trở về 0° theo công thức; chưa mô phỏng va chạm hoặc độ rơ.'],
                    ['Thử hành trình nhỏ hơn', 'Nhập Góc motor = 60, giữ số răng rồi tính.', 'Góc ra = −20°; chỉ thay góc motor.'],
                    ['Đảo bộ truyền', 'Giữ góc motor 60°, bấm Đảo hai bánh răng và đọc tỷ số mới.', '36:12 cho góc ra −180°; không phải −20° của bộ truyền cũ.'],
                    ['Chốt thiết kế mô hình', 'Phục hồi 12:36, tính góc motor để tay gạt +20°; thử −60°. Lưu cả dấu và số răng.', '−60° vào cho +20° ra; không tự coi hành trình này an toàn trên cơ cấu thật.']
                ],
                checks: [
                    ['12:36; thử góc motor 0°,90°,0°.', 'Góc ra 0°,−30°,0°.'],
                    ['12:36; thử 60° rồi −60°.', 'Góc ra −20° rồi +20°.'],
                    ['36:12; thử motor 60°.', 'Góc ra −180°; tỷ số đảo làm hành trình thay đổi.']
                ],
                troubleshooting: [
                    ['Góc ra đúng độ lớn nhưng sai dấu.', 'Hai bánh răng ngoài đảo chiều. Giữ dấu âm trong công thức và ghi mốc quay đã chọn.'],
                    ['Dùng kết quả để khẳng định tay gạt thật không kẹt.', 'Mô hình không có giới hạn cơ khí, tải hoặc độ rơ. Kiểm tra hành trình thực riêng trước khi chạy motor.']
                ],
                deliverables: ['Sơ đồ truyền động và bảng góc vào/ra.', 'Ca đảo bánh răng và phương án tạo đầu ra +20°.'],
                reflection: 'Tại sao đảo hai bánh răng không chỉ đổi hình vẽ mà làm góc đầu ra thay đổi? Giới hạn cơ khí nào chưa có trong phép tính?',
                next: 'Bài tiếp theo chưa điều khiển tay gạt: trước hết kiểm tra bảng nhãn màu và nhánh phân loại đúng.'
            },
            {
                lessonId: 'colors', title: 'Xây bảng màu và nhánh chưa biết',
                goal: 'Giữ riêng nhãn đầu vào và nhánh xử lý; không suy số vật từ số lần đọc.',
                steps: [
                    ['Chốt bảng phân loại', 'Ghi Đỏ → A, Xanh → B, Chưa biết → CHECK trước khi đọc.', 'CHECK là nhánh giữ lại kiểm tra, không ép về A hoặc B.'],
                    ['Xóa lượt cũ', 'Bấm Đặt lại bảng và chọn Nhãn cảm biến giả định = Đỏ.', 'Bảng chưa có dòng; đây là nhãn bạn chọn, không phải ảnh camera.'],
                    ['Đọc nhãn đỏ', 'Bấm Đọc một nhãn rồi ghi nhãn và nhánh ở hai cột riêng.', 'Dòng đầu ghi đỏ → Ngăn A.'],
                    ['Đọc nhãn xanh', 'Chọn Xanh, bấm Đọc một nhãn và ghi dòng tiếp theo.', 'Nhãn Xanh được quyết định đưa về Ngăn B theo bảng phân loại.'],
                    ['Giữ nhánh chưa biết', 'Chọn Chưa biết rồi bấm Đọc một nhãn, ghi nhánh quyết định và bộ đếm mẫu lạ.', 'CHECK: chờ kiểm tra; số mẫu chưa biết tăng.'],
                    ['Thử đọc lặp', 'Đặt lại bảng, chọn Đỏ và bấm Đọc một nhãn năm lần.', 'Có 5 mẫu đỏ, nhưng chưa có thông tin chứng minh đó là 5 vật khác nhau.'],
                    ['Thử chuỗi nhãn thay đổi', 'Đặt lại, lần lượt đọc Đỏ, Xanh, Chưa biết, Đỏ, Chưa biết.', '5 mẫu, 2 mẫu chưa biết; chuỗi nhánh A,B,CHECK,A,CHECK.'],
                    ['Lưu và đề xuất thêm dữ liệu', 'Lưu hai bảng. Ghi cần tín hiệu vật rời vùng đọc hoặc cơ chế khóa lượt để phân biệt một vật đọc nhiều lần.', 'Không biến tỷ lệ mẫu chưa biết thành tỷ lệ vật phân loại sai.']
                ],
                checks: [
                    ['Đọc Đỏ, Xanh, Chưa biết.', 'Nhánh A, B, CHECK theo đúng thứ tự.'],
                    ['Chọn Đỏ và đọc năm lần.', '5 mẫu; không đủ dữ liệu để kết luận 5 vật.'],
                    ['Đọc Đỏ, Xanh, Chưa biết, Đỏ, Chưa biết từ bảng trống.', '5 mẫu, 2 chưa biết; không bỏ hai mẫu CHECK khỏi bảng.']
                ],
                troubleshooting: [
                    ['Bảng có nhiều dòng hơn chuỗi đang thử.', 'Đặt lại bảng trước một bộ thử độc lập. Bảng giữ lịch sử mẫu trước đó.'],
                    ['Muốn đo vật thật bằng ô chọn nhãn.', 'Bàn này chỉ nhận nhãn giả định. Dùng cảm biến trong GearsBot hoặc bộ kit để thu dữ liệu đo riêng.']
                ],
                deliverables: ['Bảng ba nhánh và chuỗi năm nhãn.', 'Một nhận xét phân biệt số mẫu với số vật.'],
                reflection: 'Nếu một vật đỏ được đọc năm lần, hệ thống còn cần sự kiện nào để quyết định khi nào được nhận vật mới?',
                next: 'Bài tiếp theo thêm chốt chống nhận lặp và chỉ mở chốt khi đã xác nhận vùng đọc trống.'
            },
            {
                lessonId: 'sort', title: 'Chống nhận lặp một vật',
                goal: 'Nhận một chu kỳ cho một lần hiện diện, tách số nhận và số hoàn tất khi có lỗi cơ cấu.',
                steps: [
                    ['Chốt điều kiện mở lượt mới', 'Ghi: sau nhận vật phải chờ mẫu trống; mất nhãn màu không chứng minh vật đã rời đi.', 'Các nhãn Đỏ/Xanh/Chưa biết đều có nghĩa đang có vật; chỉ nhãn trống mở chốt.'],
                    ['Đặt bộ thử đơn giản', 'Bấm Đặt lại; chọn Số mẫu trống liên tiếp để mở chốt = 1 và Chu kỳ mới sẽ = Gạt và về mốc thành công.', 'Bộ đếm nhận và hoàn tất về 0.'],
                    ['Nhận vật đỏ đầu tiên', 'Chọn Có vật đỏ rồi bấm Đọc một mẫu; theo dõi cả bộ đếm nhận và bộ đếm hoàn tất.', 'Số nhận = 1, hoàn tất = 1; chuyển sang chờ vật rời.'],
                    ['Giữ vật trong vùng đọc', 'Giữ Có vật đỏ và đọc thêm hai lần; tiếp tục chọn Có vật, màu chưa biết và đọc.', 'Không tăng thêm số nhận/hoàn tất; chưa biết không mở chốt.'],
                    ['Xác nhận trống rồi nhận xanh', 'Chọn Xác nhận không có vật, đọc một mẫu; sau đó chọn Có vật xanh và đọc.', 'Chốt mở sau mẫu trống; vật xanh tạo chu kỳ thứ hai.'],
                    ['Kiểm tra lọc mẫu trống', 'Đặt lại, đổi số mẫu trống cần thiết thành 3; nhận đỏ rồi thử 1, 2, 3 mẫu trống liên tiếp.', 'Chỉ sau mẫu trống thứ ba mới có thể nhận vật mới.'],
                    ['Tạo chu kỳ lỗi', 'Đặt lại, chọn Chu kỳ mới sẽ = Bị kẹt/timeout, chọn Có vật đỏ rồi Đọc một mẫu.', 'Số nhận tăng; số hoàn tất không tăng; mô hình vào ERROR.'],
                    ['Lưu trace chống lặp', 'Lưu chuỗi đỏ, đỏ, chưa biết, trống, xanh và ca lỗi. Ghi riêng số nhận, số hoàn tất, điều kiện mở chốt.', 'Không gọi tăng số nhận là hoàn tất phân loại thành công.']
                ],
                checks: [
                    ['Từ đầu, đọc đỏ ba lần rồi Chưa biết, chưa đọc mẫu trống.', 'Chỉ nhận 1 và hoàn tất 1 trong cấu hình thành công.'],
                    ['Đọc mẫu trống rồi xanh khi yêu cầu trống = 1.', 'Nhận và hoàn tất tăng lên 2.'],
                    ['Yêu cầu 3 mẫu trống; thử vật mới sau 1, 2 rồi 3 mẫu trống liên tiếp.', 'Chưa mở chốt ở 1/2; đủ 3 mới cho phép nhận lượt mới.'],
                    ['Từ đầu, chọn chu kỳ Bị kẹt/timeout rồi đọc đỏ.', 'Nhận = 1, hoàn tất = 0, ERROR.']
                ],
                troubleshooting: [
                    ['Đọc lại đỏ mà không tăng bộ đếm.', 'Đây là tác dụng chốt chống lặp. Phải xác nhận đủ mẫu trống trước vật tiếp theo.'],
                    ['Đã có hai mẫu trống nhưng vật mới vẫn bị giữ.', 'Đọc yêu cầu số mẫu trống hiện tại; các mẫu phải liên tiếp, có vật xen giữa sẽ đặt lại chuỗi trống.']
                ],
                deliverables: ['Bảng nhãn/số nhận/số hoàn tất/trạng thái chốt.', 'Ca 3 mẫu trống và ca timeout có mẫu số nhận/hoàn tất riêng.'],
                reflection: 'Vì sao mất nhãn màu không được xem là vùng đọc trống? Nếu cơ cấu kẹt, bộ đếm nào được phép tăng?',
                next: 'Bài tiếp theo tách chu kỳ gạt thành từng pha để theo dõi đúng thời điểm tăng số hoàn tất và xử lý timeout.'
            },
            {
                lessonId: 'state', title: 'Theo dõi từng pha của máy trạng thái',
                goal: 'Giải thích WAIT, CLASSIFY, WAIT_CLEAR, ERROR và chỉ ghi hoàn tất sau khi cơ cấu đã về mốc.',
                steps: [
                    ['Vẽ sơ đồ trạng thái', 'Vẽ WAIT → CLASSIFY → WAIT_CLEAR → WAIT. Thêm đường timeout từ CLASSIFY sang ERROR.', 'Mỗi mũi tên có một sự kiện: nhận vật, tiến pha, trống hoặc timeout.'],
                    ['Đặt điều kiện đầu', 'Chọn Số mẫu trống liên tiếp = 1, bấm Đặt lại rồi đọc trạng thái WAIT.', 'Số nhận/hoàn tất = 0; chưa có pha cơ cấu.'],
                    ['Nhận một vật đỏ', 'Chọn Có vật đỏ rồi bấm Đọc một mẫu; ghi trạng thái trước và sau sự kiện.', 'WAIT → CLASSIFY, pha ACT, số nhận tăng 1 nhưng hoàn tất còn 0.'],
                    ['Hoàn tất pha gạt', 'Bấm Tiến một pha cơ cấu đúng một lần; ghi pha mới và bộ đếm hoàn tất.', 'Pha chuyển ACT → RETURN; chưa tăng số hoàn tất.'],
                    ['Xác nhận trở về mốc', 'Bấm Tiến một pha cơ cấu thêm một lần.', 'Chuyển WAIT_CLEAR và tăng số hoàn tất lên 1.'],
                    ['Thử chốt và mở chốt', 'Đọc đỏ lặp rồi Chưa biết: ghi vẫn chờ. Đọc Xác nhận không có vật để trở lại WAIT.', 'Chỉ mẫu trống đúng điều kiện mới cho về WAIT.'],
                    ['Tạo lỗi giữa chu kỳ', 'Nhận vật xanh để vào CLASSIFY; bấm Giả lập timeout cơ cấu trước khi hoàn tất cả hai pha.', 'Vào ERROR; số hoàn tất không tăng cho chu kỳ lỗi.'],
                    ['Kiểm tra điều kiện trống nhiều mẫu', 'Đặt lại, đổi yêu cầu trống = 3, hoàn tất một chu kỳ rồi đọc lần lượt ba mẫu trống.', 'WAIT_CLEAR giữ sau mẫu 1/2; mẫu thứ ba cho WAIT.'],
                    ['Lưu sơ đồ và trace', 'Lưu sơ đồ trạng thái, một chu kỳ thành công và một timeout. Ghi sự kiện chính xác làm tăng số hoàn tất.', 'Không tăng hoàn tất ở lúc nhận vật hoặc chỉ xong pha gạt.']
                ],
                checks: [
                    ['Từ WAIT nhận đỏ, bấm Tiến một pha hai lần.', 'CLASSIFY/ACT → CLASSIFY/RETURN → WAIT_CLEAR; hoàn tất chỉ tăng ở bước cuối.'],
                    ['Ở WAIT_CLEAR đọc đỏ/Chưa biết rồi trống, yêu cầu trống = 1.', 'Hai nhãn có vật giữ chốt; mẫu trống đưa về WAIT.'],
                    ['Trong CLASSIFY, bấm Giả lập timeout cơ cấu.', 'ERROR; số hoàn tất giữ nguyên cho chu kỳ đang lỗi.']
                ],
                troubleshooting: [
                    ['Bấm tiến pha nhưng báo chưa có chu kỳ.', 'Ở WAIT cần đọc một vật đỏ hoặc xanh để bắt đầu CLASSIFY; ở WAIT_CLEAR cần xác nhận trống trước.'],
                    ['ERROR không cho tiếp tục nhận vật.', 'Giữ bản ghi lỗi, kiểm tra nguyên nhân rồi Đặt lại để mở lượt thử độc lập; không bỏ qua trạng thái lỗi.']
                ],
                deliverables: ['Sơ đồ có nhãn sự kiện cho mỗi mũi tên.', 'Trace trạng thái/pha/số nhận/hoàn tất cho thành công, trống và timeout.'],
                reflection: 'Tại sao chỉ xong pha gạt chưa đủ để tăng số hoàn tất? Nếu tăng ở thời điểm nhận vật, báo cáo sẽ sai trong ca nào?',
                next: 'Bài cuối đánh giá toàn trạm theo số vật tới đúng ngăn, giữ cả kẹt và chưa hoàn tất trong mẫu số.'
            },
            {
                lessonId: 'project', title: 'Lập bộ thử và báo cáo tỷ lệ đúng toàn trạm',
                goal: 'Chốt tiêu chí trước, giữ mọi lượt thử trong mẫu số và không nhầm chu kỳ hoàn tất với vật tới đúng ngăn.',
                steps: [
                    ['Chốt ý nghĩa đúng', 'Ghi đúng nghĩa là vật tới đúng ngăn. Chốt bốn loại kết quả: đúng, sai, chưa xác định/chưa hoàn tất, kẹt/timeout.', 'Không đổi tiêu chí khi đã thấy tỷ lệ thấp.'],
                    ['Xóa bộ thử cũ', 'Bấm Đặt lại bộ thử. Chuẩn bị bảng thứ tự vật và loại kết quả.', 'Danh sách lượt trống trước bộ thử mới.'],
                    ['Thêm một lượt đúng', 'Chọn Kết quả giả định của một vật = Tới đúng ngăn, bấm Thêm kết quả một vật.', '1 đúng/1 lượt = 100%.'],
                    ['Thêm ba loại lỗi khác', 'Lần lượt chọn Tới sai ngăn, Chưa xác định / chưa hoàn tất, Kẹt / timeout; thêm mỗi loại một lượt.', 'Có 4 lượt, 1 đúng; tỷ lệ đúng = 25%.'],
                    ['Giữ mẫu số đầy đủ', 'Đếm lại cả bốn dòng và tính 1/4. Viết tỷ lệ sai nếu loại mất hai lượt chưa hoàn tất/kẹt.', 'Không báo 1/2 = 50% thay cho tỷ lệ toàn hệ thống 25%.'],
                    ['Chạy bộ mẫu có sẵn', 'Đặt lại bộ thử, bấm Thử bộ 12 vật trong đề và ghi toàn bộ kết quả.', 'Bộ mẫu có 9 đúng, 1 sai, 1 chưa xác định, 1 kẹt: 9/12 = 75%.'],
                    ['Phân biệt nguồn dữ liệu', 'Ghi rõ đây là bộ kết quả giả định. Đề xuất cột nhãn cảm biến, pha cơ cấu và ngăn đến khi thử trạm thật.', 'Tỷ lệ này không được trình bày như số đo tự động từ robot hoặc GearsBot.'],
                    ['Lưu báo cáo có thể kiểm lại', 'Lưu tiêu chí, từng lượt, mẫu số, phép tính và loại lỗi. Nêu một thay đổi sẽ thử trong lượt tiếp theo.', 'Người khác tính lại được tỷ lệ chỉ từ bảng đã lưu.']
                ],
                checks: [
                    ['Thêm một đúng, một sai, một chưa xác định, một kẹt.', '1/4 = 25%; đủ cả bốn lượt trong mẫu số.'],
                    ['Đặt lại, chạy Thử bộ 12 vật trong đề.', '9 đúng/12 lượt = 75%; ba lượt còn lại không bị loại.'],
                    ['Đặt lại rồi thêm hai lượt sai và một kẹt.', '0/3 = 0%; vẫn có bộ thử hợp lệ dù chưa có lượt đúng.']
                ],
                troubleshooting: [
                    ['Số lượt lớn hơn bộ thử mới dự kiến.', 'Đặt lại bộ thử trước một bộ độc lập; nút thêm giữ các kết quả đã có.'],
                    ['Tỷ lệ đẹp hơn sau khi bỏ lượt lỗi.', 'Giữ toàn bộ lượt đã thử trong mẫu số. Có thể báo thêm tỷ lệ phụ, nhưng đặt tên và mẫu số riêng.']
                ],
                deliverables: ['Bảng bốn lượt tự tạo và bộ mẫu 12 lượt.', 'Tiêu chí đúng, phép tính đầy đủ và đề xuất dữ liệu cần thu khi chạy trạm.'],
                reflection: 'Tại sao tỷ lệ nhận dạng màu, chu kỳ cơ cấu hoàn tất và vật tới đúng ngăn phải là ba chỉ số riêng?',
                next: 'Đã hoàn thành chuỗi mô hình trạm phân loại. Dùng cùng tiêu chí ở GearsBot hoặc bộ kit, ghi nhãn đo và ngăn thực đến để thay dữ liệu giả định bằng bằng chứng thực hành.'
            }
        ]
    ),

    'vex-vr': path(
        'Năm thí nghiệm từ tuyến lệnh tới so sánh thuật toán',
        'Học theo thứ tự: trace lệnh, phạm vi vòng lặp, luật tránh vật cản, BFS và thiết kế thực nghiệm. Các ô, tín hiệu 10/100 cm và chi phí giây đều là giá trị mô hình, không phải số đo chuyển động thật.',
        [
            {
                lessonId: 'sequence', title: 'Đọc và kiểm tra một tuyến lệnh',
                goal: 'Theo dõi tọa độ và hướng từng bước; phát hiện hai tuyến cùng vị trí nhưng khác hướng cuối.',
                steps: [
                    ['Đọc hệ trục', 'Ghi x tăng sang phải, y tăng xuống dưới, đầu (0,0,đông). F tiến một ô; L/R quay 90° tại chỗ.', 'Một lệnh rẽ không làm thay đổi tọa độ.'],
                    ['Nhập tuyến đầu', 'Nhập Tuyến lệnh F, L, R = F,F,R,F, chọn hướng đông rồi Đặt lại điểm đầu.', 'Có bốn lệnh, điểm đầu và hướng đúng.'],
                    ['Dự đoán hai lệnh tiến', 'Ghi trước kết quả của hai F đầu rồi bấm Bước một lệnh hai lần.', 'Lần lượt (1,0,đông) và (2,0,đông).'],
                    ['Đọc riêng lệnh rẽ', 'Bước thêm R, so tọa độ với dòng trước.', 'Vẫn (2,0), hướng nam.'],
                    ['Hoàn tất tuyến', 'Bước F cuối, ghi trạng thái cuối và tổng lệnh tiến/rẽ.', '(2,1,nam), 3 tiến/1 rẽ.'],
                    ['Thử tuyến thứ hai', 'Nhập F,R,F,L,F, giữ hướng đông, Đặt lại rồi chạy hết từ đầu.', '(2,1,đông); vị trí giống tuyến trước nhưng hướng khác.'],
                    ['Kiểm tra ca ra biên', 'Nhập L,F, Đặt lại từ đông rồi chạy. Ghi điểm dừng thay vì tự sửa tuyến giữa lượt.', 'Sau L hướng bắc; F bị chặn ở (0,0) do ra biên.'],
                    ['Lưu trace', 'Lưu ba tuyến với trạng thái từng lệnh. Viết một tiêu chí hoàn thành có cả tọa độ và hướng.', 'Không dùng riêng ảnh ô cuối để kết luận hai tuyến tương đương.']
                ],
                checks: [
                    ['Từ đầu hướng đông, chạy F,F,R,F.', '(2,1,nam), 3 tiến/1 rẽ.'],
                    ['Cùng điều kiện đầu, chạy F,R,F,L,F.', '(2,1,đông); cùng vị trí nhưng khác hướng.'],
                    ['Từ hướng đông, chạy L,F.', 'Dừng tại biên ở (0,0,bắc); không có bước tiến thành công.']
                ],
                troubleshooting: [
                    ['Tọa độ đúng nhưng nối đoạn sau lại sai.', 'Kiểm tra hướng cuối. Đoạn sau bắt đầu bằng hướng đó, không tự trở về đông.'],
                    ['Sửa tuyến giữa lượt bị từ chối.', 'Đặt lại điểm đầu sau mỗi sửa; giữ điều kiện đầu cho phép so sánh các tuyến.']
                ],
                deliverables: ['Hai trace có cùng ô cuối, khác hướng.', 'Ca chạm biên và tiêu chí kiểm tra tuyến.'],
                reflection: 'Khi robot tới đúng ô nhưng quay sai hướng, nhiệm vụ nào có thể vẫn thất bại?',
                next: 'Bài tiếp theo rút gọn lệnh thành vòng lặp và kiểm tra vị trí của lệnh rẽ trong hoặc ngoài thân lặp.'
            },
            {
                lessonId: 'loop', title: 'Tạo đường vuông bằng thân vòng lặp',
                goal: 'Khai triển đúng vòng lặp và giải thích vì sao đổi phạm vi lặp làm đổi đường đi.',
                steps: [
                    ['Khai triển trên phiếu', 'Viết (F,R) × 4 thành F,R,F,R,F,R,F,R trước khi chạy.', 'Có 8 lệnh, gồm 4 F và 4 R.'],
                    ['Đặt thân lặp', 'Nhập Thân vòng lặp = F,R, Số lần lặp = 4, để trống Lệnh sau vòng lặp và chọn hướng đông.', 'Không gõ R thêm vào ô lệnh sau vòng lặp ở lượt này.'],
                    ['Về điểm đầu', 'Bấm Đặt lại điểm đầu; ghi (0,0,đông).', 'Đầu vào được chốt trước lệnh đầu tiên.'],
                    ['Theo dõi một vòng', 'Bước một lệnh hai lần cho F rồi R; ghi trạng thái sau cả hai.', '(1,0,nam); đã thực hiện đúng một thân lặp.'],
                    ['Hoàn tất bốn vòng', 'Bước tiếp tới hết 8 lệnh hoặc Chạy hết từ đầu. Đọc cả vị trí và hướng cuối.', '(0,0,đông), 4 tiến/4 rẽ.'],
                    ['Đưa rẽ ra ngoài', 'Đổi Thân vòng lặp = F, Số lần lặp = 4 và Lệnh sau vòng lặp = R. Đặt lại rồi chạy.', '(4,0,nam), 4 tiến/1 rẽ; không tạo đường vuông.'],
                    ['Thử số lần lặp ít hơn', 'Đưa thân về F,R, xóa lệnh sau, đổi số lần lặp = 3; đặt lại rồi chạy.', '(0,1,bắc); chưa hoàn tất hình vuông.'],
                    ['Lưu và giải thích phạm vi', 'Lưu ba bộ cấu hình cùng trace. Khoanh phần nào được lặp và phần nào chỉ chạy một lần.', 'Kết luận dựa vào lệnh được khai triển; không suy ra độ chính xác quay của robot thật.']
                ],
                checks: [
                    ['Thân F,R; lặp 4; không có lệnh sau.', '(0,0,đông), 4 tiến/4 rẽ.'],
                    ['Thân F; lặp 4; lệnh sau R.', '(4,0,nam), 4 tiến/1 rẽ.'],
                    ['Thân F,R; lặp 3; không có lệnh sau.', '(0,1,bắc); còn thiếu một cạnh và một lần rẽ để trở về đầu.']
                ],
                troubleshooting: [
                    ['Có thêm một lần rẽ không dự kiến.', 'Kiểm tra ô Lệnh sau vòng lặp có R từ lượt trước không; xóa nếu bài yêu cầu trống.'],
                    ['Lưới báo đã đổi cấu hình giữa lượt.', 'Bấm Đặt lại điểm đầu sau sửa thân, số lần hoặc lệnh sau vòng lặp.']
                ],
                deliverables: ['Ba bộ thân lặp/số lần/lệnh sau và trạng thái cuối.', 'Bản khai triển lệnh và giải thích phạm vi vòng lặp.'],
                reflection: 'Vì sao (F,R)×4 khác F×4 rồi R dù cả hai đều có chữ F, R và số 4?',
                next: 'Bài tiếp theo không biết trước toàn tuyến: mỗi bước phải đo lại đầu vào mô hình rồi chọn tiến hoặc rẽ.'
            },
            {
                lessonId: 'avoid', title: 'Kiểm tra giới hạn của luật tránh vật cản',
                goal: 'Theo dõi quyết định theo từng mẫu và nhận ra luật cục bộ có thể lặp hoặc hết ngân sách.',
                steps: [
                    ['Đọc quy tắc và sân', 'Ghi d < 20 cm → R, ngược lại → F; lỗi dữ liệu → dừng. Sân mẫu có góc cụt, không cho chọn lại tường ở bài này.', '10/100 cm là tín hiệu giả định từ ô trước mặt; không phải khoảng cách đo ngoài đời.'],
                    ['Đặt điều kiện đầu', 'Chọn Cảm biến = Hợp lệ, bấm Đặt lại sân và ghi (1,1,đông).', 'Ô đích là (4,0); giới hạn 20 hành động.'],
                    ['Dự đoán ô phía trước', 'Trước mỗi bước, nhìn hướng mũi tên và ô phía trước; ghi dự đoán có tường/biên hay trống.', 'Không đọc kết quả rồi mới điền dự đoán.'],
                    ['Thực hiện một quyết định', 'Bấm Đo lại và bước quyết định; ghi d mô hình, lệnh F/R và trạng thái sau bước.', 'Bị chặn phía trước cho 10 cm và rẽ; ô trống cho 100 cm và tiến.'],
                    ['Lập trace nhiều bước', 'Lặp dự đoán rồi bước, đánh dấu lần xuất hiện lại cùng x,y,hướng.', 'Có thể gặp thông báo lặp trạng thái; không chỉ xét lặp vị trí mà bỏ hướng.'],
                    ['Theo tới điều kiện dừng', 'Tiếp tục tối đa 20 hành động hoặc tới đích; ghi lý do kết thúc và giữ lượt chưa hoàn thành.', 'Hết 20 hành động không được ghi là tới đích.'],
                    ['Tạo ca cảm biến lỗi', 'Đặt lại sân, chọn Cảm biến = Lỗi dữ liệu rồi bấm bước một lần.', 'SENSOR_ERROR; vị trí và hướng không được cập nhật.'],
                    ['Lưu và nêu cách cải tiến', 'Lưu trace, trạng thái lặp/lý do dừng và ca lỗi. Đề xuất thêm bộ nhớ ô đã thăm hoặc thuật toán lập đường.', 'Không tuyên bố luật rẽ phải luôn tìm được đích; cải tiến phải được thử trong công cụ phù hợp.']
                ],
                checks: [
                    ['Đặt lại, Cảm biến Hợp lệ; bước đầu từ (1,1,đông).', 'Ô (2,1) có tường; d mô hình 10 cm → R, vẫn (1,1), hướng nam.'],
                    ['Tiếp tục bước trên sân mẫu, theo dõi x,y,hướng.', 'Có thể lặp trong góc cụt; tới giới hạn phải ghi chưa hoàn thành thay vì bỏ lượt.'],
                    ['Đặt lại, chọn Lỗi dữ liệu rồi bước.', 'SENSOR_ERROR; không di chuyển hoặc đổi hướng.']
                ],
                troubleshooting: [
                    ['Cho rằng cứ tiếp tục sẽ chắc chắn tới đích.', 'Theo dõi bộ ba x,y,hướng và giới hạn hành động. Sân mẫu được dùng để chỉ ra giới hạn của luật không có bộ nhớ.'],
                    ['Nhầm 10/100 cm là chiều dài ô thật.', 'Hai số chỉ mã hóa ô trước mặt có chặn hay không; không dùng chúng để hiệu chuẩn cảm biến.']
                ],
                deliverables: ['Trace gồm dự đoán, d mô hình, lệnh và x,y,hướng.', 'Lý do dừng, ca lỗi và một đề xuất cải tiến có cơ sở.'],
                reflection: 'Nếu cùng vị trí và hướng lặp lại với cùng quy tắc, điều gì sẽ giúp hệ thống thoát lặp? Thông tin nào luật hiện tại chưa nhớ?',
                next: 'Bài tiếp theo dùng toàn bộ bản đồ và hàng đợi BFS để tìm đường, đồng thời phân biệt chưa tìm xong với không có đường.'
            },
            {
                lessonId: 'search', title: 'Tìm đường bằng BFS và thử vách kín',
                goal: 'Theo dõi hàng đợi FIFO, giải thích đường tìm được và tạo một bản đồ thật sự không có đường.',
                steps: [
                    ['Chốt bài toán', 'Ghi sân 4 × 3, đầu (0,0), đích (3,2), các cạnh kề có chi phí 1. Thứ tự xét láng giềng đông, nam, tây, bắc.', 'BFS ở đây tối ưu số bước, không tối ưu riêng số lần rẽ.'],
                    ['Phục hồi bản đồ chuẩn', 'Bấm Phục hồi sân mẫu, xác nhận tường tại (1,0) và (1,1).', 'Chừa ô (1,2) làm lối qua hàng dưới.'],
                    ['Dự đoán đường khả thi', 'Trên phiếu, vẽ một tuyến từ đầu tới đích không xuyên tường và đếm cạnh.', 'Có tuyến qua hàng dưới với 5 bước.'],
                    ['Lấy đầu hàng đợi', 'Bấm Bước BFS: lấy đầu hàng đợi. Ghi ô được lấy ra, số ô mở rộng và nội dung hàng đợi.', 'Mỗi bước xử lý đầu hàng đợi FIFO; ô được đánh dấu khi phát hiện.'],
                    ['Theo vài bước tìm kiếm', 'Tiếp tục bước 2–3 lần và ghi sự thay đổi hàng đợi; chưa kết luận NO_PATH khi mới xét một phần sân.', 'Báo Chưa kết luận khi còn ô cần xử lý.'],
                    ['Kết thúc lượt chuẩn', 'Bấm Tìm đến khi kết thúc rồi ghi đường, số bước và số ô mở rộng.', 'Tìm được đường 5 bước tới (3,2).'],
                    ['Tạo bản đồ không có đường', 'Bấm ô (1,2) để thêm tường, kiểm tra cả cột x = 1 kín ba hàng. Đặt lại tìm kiếm rồi tìm tới kết thúc.', 'NO_PATH vì đầu và đích bị vách kín ngăn cách.'],
                    ['Khôi phục để đối chứng', 'Bấm Phục hồi sân mẫu rồi tìm tới kết thúc lần nữa. Lưu cả hai bản đồ và kết quả.', 'Bỏ tường (1,2) phục hồi đường đi; khác biệt được giải thích bằng một thay đổi bản đồ.']
                ],
                checks: [
                    ['Phục hồi sân mẫu rồi tìm tới kết thúc.', 'Có đường từ (0,0) tới (3,2) dài 5 cạnh.'],
                    ['Từ sân mẫu, thêm tường (1,2), đặt lại tìm kiếm và chạy tới hết.', 'NO_PATH; không phải chỉ chưa xử lý hết hàng đợi.'],
                    ['Phục hồi sân mẫu sau ca vách kín rồi tìm lại.', 'Đường đi xuất hiện lại; lối qua (1,2) được mở.']
                ],
                troubleshooting: [
                    ['Bấm tìm nhưng mô hình báo đã kết thúc.', 'Bấm Đặt lại tìm kiếm để tạo hàng đợi mới; dùng Phục hồi sân mẫu nếu muốn cả bản đồ về chuẩn.'],
                    ['NO_PATH nhưng tưởng sân còn lối.', 'Đọc chính xác tọa độ ba ô tường x = 1; kiểm tra đã phục hồi sân mẫu trước khi đối chiếu chưa.']
                ],
                deliverables: ['Một đoạn trace hàng đợi và đường 5 bước.', 'Hai bản đồ có/không có lối, kết quả và lý do khác nhau.'],
                reflection: 'Vì sao BFS tìm được ít bước chưa có nghĩa đường đó ít rẽ hoặc rẻ nhất khi mỗi lần rẽ có chi phí riêng?',
                next: 'Bài cuối so BFS và DFS trên cùng nhiều sân, giữ cả thất bại và trường hợp hết ngân sách trong báo cáo.'
            },
            {
                lessonId: 'experiment', title: 'So sánh BFS và DFS bằng bộ thực nghiệm',
                goal: 'Thiết kế phép so công bằng, dùng đủ mẫu số và phân biệt không có đường với hết ngân sách tìm kiếm.',
                steps: [
                    ['Chốt tiêu chí trước', 'Ghi đầu (0,0,đông), đích (4,3), ba sân 5 × 4 và cùng thứ tự láng giềng. Chọn tỷ lệ hoàn thành, ô mở rộng, bước, rẽ và chi phí làm chỉ số.', 'Hai thuật toán được so trên cùng bài toán, không đổi sân riêng cho thuật toán nào.'],
                    ['Đặt chi phí và ngân sách', 'Bấm Đặt lại tiêu chí; giữ Chi phí tiến = 1 s, Chi phí rẽ = 0,5 s, Giới hạn số ô được mở rộng = 100.', 'Giây là chi phí bạn khai báo, không phải phép đo thời gian robot hoặc trình duyệt.'],
                    ['Chạy cùng bộ sân', 'Bấm Chạy BFS và DFS trên cùng ba sân. Ghi đủ 6 dòng, không chỉ chép các lượt tới đích.', 'Mỗi thuật toán có đúng 3 sân trong mẫu số.'],
                    ['Đọc lượt thành công', 'Chọn một dòng tới đích; tự tính chi phí = số tiến × 1 + số rẽ × 0,5 và đối chiếu kết quả.', 'Phép tính dùng cả bước tiến và lần rẽ; chưa gồm thời gian tìm kiếm.'],
                    ['Giữ trường hợp không có đường', 'Xem sân 3 có vách kín. Ghi NO_PATH cho cả hai thuật toán và để trống chi phí tuyến thành công.', 'Không xóa sân 3 để làm tỷ lệ hoàn thành thành 100%.'],
                    ['Tạo trường hợp hết ngân sách', 'Đổi riêng Giới hạn số ô được mở rộng = 2 rồi chạy lại cùng ba sân.', 'Có EXPANSION_LIMIT; đây là chưa đủ ngân sách, khác chứng minh không có đường.'],
                    ['Đổi chi phí có kiểm soát', 'Đưa ngân sách về 100, đổi riêng chi phí rẽ thành 2 s rồi chạy lại. So chi phí tuyến, giữ nguyên sân và thứ tự láng giềng.', 'Đường do thuật toán tìm kiếm không dùng chi phí rẽ để tối ưu; thay giá có thể đổi cách đánh giá tuyến.'],
                    ['Tính chỉ số đúng mẫu số', 'Tính tỷ lệ hoàn thành trên cả 3 sân mỗi thuật toán. Tính chi phí trung bình chỉ trên lượt có tuyến thành công, ghi rõ mẫu số đó.', 'Hai mẫu số được ghi riêng; không gán chi phí 0 cho NO_PATH hoặc hết ngân sách.'],
                    ['Lưu kết luận có giới hạn', 'Lưu cả ba cấu hình thử và 6 dòng của mỗi cấu hình. Kết luận dựa trên bộ sân này, nêu thêm thử nghiệm cần làm.', 'Không kết luận một thuật toán luôn tốt hơn chỉ từ ba sân hoặc từ chi phí giả định.']
                ],
                checks: [
                    ['Chi phí tiến/rẽ 1/0,5 s, ngân sách 100; chạy cùng ba sân.', 'Có đủ 6 dòng; sân 3 cho NO_PATH ở cả BFS/DFS; mỗi thuật toán giữ mẫu số 3 sân.'],
                    ['Giữ chi phí và sân, giảm ngân sách còn 2 rồi chạy.', 'EXPANSION_LIMIT được ghi riêng với NO_PATH; các lượt chưa tới đích vẫn giữ trong tỷ lệ.'],
                    ['Ngân sách về 100, tăng giá rẽ từ 0,5 lên 2 s.', 'Chi phí tính lại theo số rẽ; không tự tuyên bố thuật toán đã tìm tuyến tối ưu theo giá rẽ.']
                ],
                troubleshooting: [
                    ['Trung bình bị thấp do thêm chi phí 0 cho lượt thất bại.', 'Chỉ tính trung bình chi phí trên lượt có tuyến thành công và công bố mẫu số. Tỷ lệ hoàn thành vẫn dùng đủ 3 sân.'],
                    ['Gộp mọi kết quả chưa tới đích thành không có đường.', 'Đọc lý do dừng: NO_PATH khác EXPANSION_LIMIT. Tăng ngân sách rồi chạy cùng sân để kiểm tra.']
                ],
                deliverables: ['Bảng ba sân × hai thuật toán cho từng cấu hình chi phí/ngân sách.', 'Tỷ lệ hoàn thành, chi phí trung bình với mẫu số rõ và kết luận có giới hạn.'],
                reflection: 'Nếu BFS ít bước nhưng nhiều lần rẽ hơn DFS, bạn sẽ chọn dựa trên tiêu chí nào? Cần thay đổi thuật toán gì nếu muốn tối ưu chi phí rẽ ngay khi tìm đường?',
                next: 'Đã hoàn thành chuỗi mô hình. Chạy bộ thử tương ứng ở GearsBot, bổ sung thời gian, va chạm và sai lệch chuyển động thực tế thay vì dùng chi phí mô hình như số đo robot.'
            }
        ]
    )
};

/** Five progressive, account-record-compatible local projects for a known course. */
export function getLocalPath(courseId) {
    return Object.hasOwn(PATHS, courseId) ? PATHS[courseId] : null;
}
