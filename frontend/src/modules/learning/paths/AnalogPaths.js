const makeSteps = rows => rows.map(([title, instruction, check], index) => ({ id: `s${index + 1}`, title, instruction, check }));
const makeChecks = rows => rows.map(([action, expected], index) => ({ id: `c${index + 1}`, action, expected }));

const circuit = {
    title: 'CircuitJS · Từ mạch LED đến mạch điều khiển',
    intro: 'Năm bài xây dựng nối tiếp: nhận biết vòng mạch, quan sát thời gian nạp, đo điện áp rồi điều khiển tải bằng transistor. CircuitJS mô phỏng linh kiện điện; các bài này không thực thi Arduino C++ và không đo khoảng cách siêu âm.',
    projects: [
        {
            id: 'p1', lessonId: 'led', title: 'Lắp mạch LED có công tắc', difficulty: 'Cơ bản', minutes: 20,
            goal: 'Tự dựng một vòng mạch kín, xác định chiều LED và kiểm tra tác dụng của điện trở nối tiếp.',
            prerequisites: ['Phân biệt cực dương và cực âm của nguồn.', 'Biết điện trở cần mắc nối tiếp với LED.'],
            materials: ['Nguồn DC 5 V', 'Một điện trở 330 Ω', 'Một LED', 'Một công tắc', 'Ground và dây nối'],
            steps: makeSteps([
                ['Tạo trang mạch trắng', 'Chọn File → New Blank Circuit. Dừng mô phỏng bằng Run/Stop trước khi thêm linh kiện.', 'Vùng vẽ trống; chưa có dòng điện chạy.'],
                ['Đặt nguồn điện', 'Trong Draw, thêm nguồn điện áp DC hai cực. Nhấp phải nguồn → Edit; chọn DC và đặt 5 V. Đặt cực dương ở phía trên, cực âm ở phía dưới để dễ theo dõi.', 'Nguồn có hai đầu nối riêng; giá trị hiển thị là 5 V.'],
                ['Tạo đường về nguồn', 'Thêm Ground vào đầu âm của nguồn. Nút này là mốc 0 V; các điểm cùng nối vào nó thuộc cùng một đường về.', 'Ground chạm đúng đầu âm, không chạm đồng thời hai cực nguồn.'],
                ['Thêm điện trở và công tắc', 'Đặt công tắc rồi điện trở trên nhánh đi từ cực dương. Edit điện trở thành 330 Ω. Nối nguồn dương → công tắc → điện trở.', 'Một đầu điện trở còn để trống cho LED; công tắc đang mở.'],
                ['Đặt LED đúng chiều', 'Thêm LED. Nối đầu điện trở còn lại tới anode của LED; nối cathode về Ground. Trên ký hiệu diode, phía có vạch chặn là cathode.', 'Đường đi hoàn chỉnh là +5 V → công tắc → 330 Ω → LED → cực âm.'],
                ['Soát từng điểm nối', 'Phóng to đầu dây nếu cần. Kiểm tra dây thực sự kết thúc tại chân linh kiện; không vẽ dây tắt từ cực dương về cực âm hoặc vòng qua điện trở.', 'Mọi dòng đi qua LED đều phải đi qua điện trở 330 Ω.'],
                ['Chạy lần đầu', 'Bấm Run, sau đó đóng công tắc. Rê chuột lên LED và điện trở để đọc dòng, điện áp. Ghi số đọc kèm đơn vị mA hoặc A.', 'LED sáng; mở công tắc làm LED tắt và dòng về gần 0.'],
                ['Đổi đúng một yếu tố', 'Dừng mô phỏng. Chỉ đổi 330 Ω thành 1000 Ω, giữ nguồn và dây nối. Chạy lại với công tắc đóng rồi ghi dòng mới.', 'Dòng LED giảm. Không suy ra số mA chỉ từ độ sáng hình vẽ.'],
                ['Giữ bản mạch hoàn chỉnh', 'Chọn File → Save As… để tải tệp mạch .txt. Ở Lưu bài thực hành, thêm tệp đó và ghi cả hai giá trị điện trở cùng hai số đo.', 'Bài có tệp mạch mở lại được và bảng so sánh 330 Ω/1000 Ω.']
            ]),
            checks: makeChecks([
                ['Đóng rồi mở công tắc ở nguồn 5 V, R = 330 Ω.', 'Đóng: LED sáng và có dòng; mở: LED tắt, dòng gần 0.'],
                ['So dòng khi R tăng từ 330 Ω lên 1000 Ω.', 'Dòng giảm với cùng nguồn và cùng LED. Giá trị cụ thể phụ thuộc mô hình LED.'],
                ['Dừng, đảo riêng chiều LED rồi chạy; sau đó dừng và phục hồi.', 'LED không sáng như chiều thuận. Tệp cuối phải dùng chiều thuận và điện trở nối tiếp.']
            ]),
            troubleshooting: [
                { symptom: 'Đóng công tắc nhưng LED không sáng.', fix: 'Dừng mạch; kiểm tra cathode, đầu dây và đường về Ground. Đừng nối tắt điện trở để thử.' },
                { symptom: 'Số dòng khác công thức dùng điện áp LED cố định 2 V.', fix: 'Đọc điện áp LED thực trong mô hình rồi tính lại. CircuitJS không cố định mọi LED ở 2 V.' }
            ],
            deliverables: ['Tệp mạch .txt.', 'Ảnh mạch có nhãn nguồn, điện trở và chiều LED.', 'Bảng dòng ở 330 Ω và 1000 Ω; trạng thái khi công tắc mở.'],
            reflection: 'Vì sao mở công tắc và đảo LED đều có thể làm đèn tắt nhưng là hai nguyên nhân khác nhau?',
            next: 'Khi đã tự giải thích được đường đi của dòng, chuyển sang bài 2 để quan sát một đại lượng thay đổi theo thời gian.'
        },
        {
            id: 'p2', lessonId: 'timing', title: 'Quan sát tụ điện nạp và xả', difficulty: 'Cơ bản', minutes: 25,
            goal: 'Lắp mạch RC và đo ảnh hưởng của điện trở tới tốc độ tăng điện áp trên tụ; không dùng độ trễ giao diện làm thời gian đo.',
            prerequisites: ['Hoàn thành mạch kín ở bài 1.', 'Biết đọc V và Ω; biết 1000 µF = 0,001 F.'],
            materials: ['Nguồn DC chỉnh được 0/5 V', 'Điện trở 1 kΩ', 'Tụ 1000 µF', 'Ground và dây nối', 'Đồ thị điện áp của CircuitJS'],
            steps: makeSteps([
                ['Giữ bài cũ rồi tạo mạch mới', 'Tải tệp bài 1 nếu chưa giữ bản riêng. Chọn File → New Blank Circuit và dừng mô phỏng.', 'Không dùng mạch LED đang chạy làm nền cho phép đo RC.'],
                ['Đặt nguồn và mốc đo', 'Thêm nguồn DC hai cực, đặt 0 V để bắt đầu. Nối cực âm tới Ground.', 'Nguồn đang bằng 0 V; đầu dương dành cho nhánh RC.'],
                ['Đặt điện trở', 'Thêm điện trở 1 kΩ và nối một đầu tới cực dương nguồn. Đầu còn lại sẽ là điểm đo Vc.', 'Chỉ có một điện trở nối tiếp từ nguồn tới Vc.'],
                ['Nối tụ về nguồn âm', 'Thêm tụ, Edit thành 1000 µF. Nối một đầu tụ tới Vc, đầu kia tới Ground. Kiểm tra vòng nguồn → R → C → nguồn âm.', 'Không có dây nối tắt hai đầu tụ; Vc là đầu tụ nối với điện trở.'],
                ['Mở đồ thị đúng đại lượng', 'Nhấp phải tụ → View in Scope. Rê chuột lên tụ để đối chiếu điện áp đang đọc; chọn hiển thị điện áp nếu đồ thị đang cho đại lượng khác.', 'Đồ thị theo dõi điện áp hai đầu tụ, không phải điện áp riêng trên điện trở.'],
                ['Đưa về cùng trạng thái đầu', 'Chạy với nguồn 0 V cho tới khi điện áp tụ gần 0. Dừng lại và ghi thời gian mô phỏng hiện tại làm mốc.', 'Tụ bắt đầu phép thử từ gần 0 V. Không lấy thời điểm bấm đồng hồ điện thoại làm mốc mô phỏng.'],
                ['Tạo bước điện áp', 'Khi đang dừng, Edit nguồn thành 5 V rồi Run. Quan sát Vc tăng; dùng trục thời gian đồ thị hoặc thời gian mô phỏng để đọc tại khoảng 1 s và 5 s sau mốc.', 'Vc tăng dần: khoảng 3,2 V sau 1 s và gần 5 V sau 5 s với R = 1 kΩ, C = 1000 µF.'],
                ['Kiểm tra pha xả', 'Dừng, đổi nguồn về 0 V rồi chạy tiếp. Giữ nguyên R và C; ghi điện áp sau khoảng 1 s kể từ lúc đổi nguồn.', 'Nếu trước đó tụ gần 5 V, sau 1 s điện áp còn khoảng 1,8 V và tiếp tục giảm.'],
                ['So sánh một mạch chậm hơn', 'Dừng, đổi R thành 2 kΩ. Để nguồn 0 V cho tụ xả gần hết, rồi lặp bước chuyển lên 5 V. So thời gian đạt khoảng 3,2 V.', 'Mốc khoảng 3,2 V chuyển từ gần 1 s sang gần 2 s; không phải điện áp cuối tăng gấp đôi.'],
                ['Lưu cả mạch lẫn số liệu', 'Xuất tệp mạch .txt. Thêm ảnh đồ thị có trục thời gian và bảng R/thời gian/điện áp vào bài đã lưu.', 'Người đọc phân biệt được thời gian mô phỏng, giá trị đã đặt và giá trị quan sát.']
            ]),
            checks: makeChecks([
                ['Ở 1 kΩ, chuyển nguồn 0 → 5 V khi tụ đã xả gần 0.', 'Vc tăng liên tục tới gần 5 V; tại một hằng số thời gian 1 s đạt khoảng 63% điện áp cuối.'],
                ['Đổi riêng R từ 1 kΩ thành 2 kΩ và làm lại từ cùng trạng thái đầu.', 'Đường tăng chậm hơn; hằng số thời gian khoảng 2 s, điện áp cuối vẫn gần 5 V.'],
                ['Dừng và mắc thêm dây nối tắt hai đầu tụ, rồi Run; sau phép thử phải bỏ dây đó.', 'Vc gần 0 V và mạch không còn nạp như trước. Điện trở vẫn giới hạn dòng từ nguồn.']
            ]),
            troubleshooting: [
                { symptom: 'Vừa chạy đã thấy tụ gần 5 V.', fix: 'Chuyển nguồn về 0 V và chờ tụ xả. Giảm tốc độ mô phỏng hoặc chỉnh thang thời gian đồ thị trước khi thử lại.' },
                { symptom: 'Hai lượt cho đường cong không so được.', fix: 'Đưa tụ về cùng điện áp đầu, ghi mốc thời gian mới và chỉ đổi R. Giữ C và điện áp nguồn như cũ.' }
            ],
            deliverables: ['Tệp mạch RC .txt.', 'Hai đồ thị hoặc bảng số đo cho 1 kΩ/2 kΩ.', 'Một dòng phân biệt thời gian nạp RC với delay trong Arduino.'],
            reflection: 'Tăng R làm thay đổi tốc độ hay điện áp cuối? Dùng số đo của hai lượt để trả lời.',
            next: 'Sau khi đọc được đồ thị và đơn vị thời gian, chuyển sang bài 3 để đo điện áp tại một điểm trong mạch.'
        },
        {
            id: 'p3', lessonId: 'distance', title: 'Lắp bộ chia điện áp và chọn điểm đo', difficulty: 'Trung bình', minutes: 25,
            goal: 'Tạo điện áp ra từ tỷ số hai điện trở và phân biệt tín hiệu điện áp với phép đo khoảng cách.',
            prerequisites: ['Biết nối nguồn và Ground.', 'Biết vôn kế luôn so điện thế của hai điểm.'],
            materials: ['Nguồn DC 5 V', 'R1 = 1 kΩ', 'R2 = 1 kΩ, sau đó 2 kΩ', 'Ground và dây nối'],
            steps: makeSteps([
                ['Tạo sơ đồ mới', 'Giữ tệp RC rồi mở mạch trắng và dừng mô phỏng. Đặt nguồn DC 5 V, cực âm nối Ground.', 'Mốc đo là cực âm nguồn; sơ đồ không có tụ hoặc LED từ bài cũ.'],
                ['Đặt R1 ở nhánh trên', 'Đặt R1 = 1 kΩ. Nối cực dương nguồn tới đầu trên R1.', 'Đầu dưới R1 chưa nối trực tiếp xuống Ground.'],
                ['Đặt R2 ở nhánh dưới', 'Đặt R2 = 1 kΩ bên dưới R1. Nối đầu dưới R1 với đầu trên R2, rồi nối đầu dưới R2 về Ground.', 'Vòng kín: +5 V → R1 → R2 → Ground → nguồn âm.'],
                ['Đánh dấu đầu ra', 'Gọi điểm chung giữa R1 và R2 là Vout. Đây là điểm đo; không thêm dây từ Vout về Ground vì dây đó sẽ nối tắt R2.', 'Vout chỉ nối với hai điện trở và dụng cụ đo có trở kháng cao nếu dùng.'],
                ['Dự đoán trước khi chạy', 'Tính Vout = 5 × R2/(R1 + R2). Với hai điện trở bằng nhau, ghi dự đoán 2,5 V và dòng 2,5 mA.', 'Biết điện áp ra được tính so với Ground, không phải so với cực dương.'],
                ['Đọc và đối chiếu', 'Run, rê chuột lên dây tại Vout để đọc điện áp so Ground. Đọc điện áp trên từng điện trở và dòng trong nhánh.', 'Vout gần 2,5 V; hai sụt áp cộng lại gần 5 V; dòng qua R1 và R2 bằng nhau.'],
                ['Thay đổi tỷ số', 'Dừng, chỉ đổi R2 thành 2 kΩ rồi chạy. Tính lại trước khi đọc: Vout ≈ 3,33 V, dòng ≈ 1,67 mA.', 'Tăng R2 làm Vout tăng dù tổng dòng giảm.'],
                ['Phát hiện lỗi nối tắt', 'Dừng và tạm nối Vout xuống Ground bằng một dây. Chạy, đọc Vout và dòng R1; sau đó dừng và bỏ dây thử.', 'Vout gần 0 V vì R2 bị nối tắt; đây là lỗi dây, không phải công thức chia áp sai.'],
                ['Lưu sơ đồ đo', 'Khôi phục mạch không nối tắt. Xuất .txt và ghi rõ R1, R2, điểm Vout, dự đoán và số đọc ở từng lượt.', 'Bản cuối có hai điện trở đúng vị trí, không giữ dây lỗi.']
            ]),
            checks: makeChecks([
                ['Chạy với nguồn 5 V và R1 = R2 = 1 kΩ.', 'Vout gần 2,5 V; dòng nhánh gần 2,5 mA.'],
                ['Đổi R2 thành 2 kΩ, giữ R1 và nguồn.', 'Vout gần 3,33 V; dòng nhánh gần 1,67 mA.'],
                ['Nối tắt riêng R2 rồi đo lại; phục hồi sau thử.', 'Vout gần 0 V; R1 còn nối giữa 5 V và Ground nên dòng gần 5 mA.']
            ]),
            troubleshooting: [
                { symptom: 'Đầu ra luôn bằng 5 V hoặc 0 V.', fix: 'Kiểm tra đang đọc đúng điểm giữa hai điện trở. Tìm dây nối tắt, đầu dây hở hoặc R2 đặt nhầm trên cùng một nút.' },
                { symptom: 'Muốn đổi số V thành khoảng cách cm.', fix: 'Mạch này chỉ tạo tỷ số điện áp. Chưa có cảm biến, thời gian Echo hoặc đường hiệu chuẩn nên không đổi trực tiếp V thành cm.' }
            ],
            deliverables: ['Tệp mạch có điểm Vout.', 'Bảng hai tỷ số điện trở và phép thử nối tắt.', 'Giải thích điện áp ra thay đổi thế nào khi đổi R2.'],
            reflection: 'Vì sao mạch vẫn có dòng nhưng Vout bằng 0 khi R2 bị nối tắt?',
            next: 'Khi đã tìm đúng điểm đo và lỗi nối tắt, chuyển sang bài 4 để dùng một nhánh điều khiển đóng/ngắt tải.'
        },
        {
            id: 'p4', lessonId: 'alarm', title: 'Điều khiển LED bằng transistor NPN', difficulty: 'Trung bình', minutes: 35,
            goal: 'Tách đường cấp điện cho LED khỏi nhánh điều khiển, kiểm tra hai mức điều khiển 0/5 V.',
            prerequisites: ['Lắp được LED nối tiếp điện trở.', 'Phân biệt một nút mạch chung với hai dây chỉ đi ngang nhau.'],
            materials: ['Nguồn cấp DC 5 V', 'Nguồn điều khiển DC chỉnh 0/5 V', 'Một NPN transistor', 'LED và điện trở 330 Ω', 'Điện trở base 10 kΩ và kéo xuống 100 kΩ', 'Một công tắc, Ground và dây nối'],
            steps: makeSteps([
                ['Bắt đầu khi mạch dừng', 'Tạo mạch trắng, đặt nguồn cấp 5 V và nối cực âm tới Ground. Thêm NPN transistor từ Draw.', 'Chọn NPN, không chọn PNP hoặc MOSFET.'],
                ['Nhận diện ba chân', 'Tìm emitter E là nhánh có mũi tên hướng ra ngoài; chân base B nối vào vạch giữa; chân còn lại là collector C. Xoay linh kiện nếu cần để E hướng về dưới.', 'Xác định được B, C, E trước khi kéo dây; không đoán theo vị trí màn hình sau khi xoay.'],
                ['Nối emitter về mốc chung', 'Nối emitter E xuống Ground. Đặt LED và R = 330 Ω trên nhánh cấp điện cho collector.', 'Emitter cùng mốc 0 V với nguồn cấp.'],
                ['Hoàn thiện nhánh LED', 'Nối +5 V → công tắc → 330 Ω → anode LED; cathode LED nối collector C. Để công tắc mở trong lúc kiểm tra dây.', 'Dòng LED phải đi qua 330 Ω rồi qua collector–emitter để về nguồn âm.'],
                ['Tạo nguồn điều khiển riêng', 'Thêm nguồn DC hai cực thứ hai, đặt 0 V. Nối cực âm của nguồn này vào cùng Ground; nối cực dương qua điện trở 10 kΩ tới base B.', 'Hai nguồn dùng chung mốc âm; cực dương điều khiển không nối thẳng với base hoặc với cực dương nguồn cấp.'],
                ['Giữ trạng thái tắt rõ ràng', 'Thêm điện trở 100 kΩ từ base B xuống Ground. Soát lại base chỉ gặp R = 10 kΩ, R = 100 kΩ và chân B.', 'Base không bị nối tắt với collector; có đường kéo xuống khi nhánh điều khiển hở.'],
                ['Thử mức điều khiển thấp', 'Đóng công tắc nguồn LED rồi Run với nguồn điều khiển 0 V. Đọc dòng LED và điện áp base so Ground.', 'LED tắt hoặc dòng rất nhỏ; nhánh điều khiển đang ở mức thấp.'],
                ['Thử mức điều khiển cao', 'Dừng, đổi riêng nguồn điều khiển thành 5 V rồi Run. Đọc dòng LED; điện trở base vẫn giữ 10 kΩ.', 'LED sáng. Điện áp base không cần bằng 5 V vì có sụt áp trên R = 10 kΩ và tiếp giáp base–emitter.'],
                ['Tách lỗi nguồn khỏi lỗi điều khiển', 'Giữ điều khiển 5 V nhưng mở công tắc ở nhánh LED. Quan sát, rồi đóng lại để phục hồi.', 'LED tắt khi đường cấp tải hở dù tín hiệu điều khiển vẫn cao.'],
                ['Lưu mạch có đủ nhãn', 'Xuất .txt và lưu ảnh chỉ rõ nguồn cấp, nguồn điều khiển, B/C/E, ba điện trở. Ghi bảng 0 V/5 V và ca mở công tắc.', 'Bản nộp cho thấy cả hai nhánh, không chỉ ảnh LED sáng.']
            ]),
            checks: makeChecks([
                ['Đóng công tắc tải, đặt điều khiển 0 V.', 'LED tắt; dòng LED rất nhỏ so với khi điều khiển 5 V.'],
                ['Đổi điều khiển 0 → 5 → 0 V, dừng trước mỗi lần chỉnh.', 'LED theo chuỗi tắt → sáng → tắt; nhánh điều khiển có điện trở giới hạn dòng base.'],
                ['Ở điều khiển 5 V, mở công tắc tải rồi đóng lại.', 'LED tắt khi công tắc mở và sáng lại khi đóng. Mức điều khiển cao không sửa được đường tải bị hở.']
            ]),
            troubleshooting: [
                { symptom: 'Điều khiển 5 V mà LED vẫn tắt.', fix: 'Kiểm tra chiều LED, đúng NPN, chân C/E và hai cực âm đã chung Ground. Giữ điện trở base; không nối thẳng base vào nguồn.' },
                { symptom: 'LED luôn sáng ở cả 0 V và 5 V.', fix: 'Tìm dây nối tắt collector–emitter hoặc LED vô tình mắc trực tiếp về Ground. Dừng rồi kiểm tra lại sơ đồ từng nhánh.' }
            ],
            deliverables: ['Tệp .txt của mạch NPN.', 'Ảnh hoặc bản chú thích vị trí B/C/E và đường dòng LED.', 'Bảng kết quả điều khiển 0/5 V và lỗi công tắc tải.'],
            reflection: 'LED sáng cho biết điều gì về nhánh điều khiển và đường cấp tải? Vì sao phải kiểm tra cả hai?',
            next: 'Sau khi phân biệt được hai nhánh, chuyển sang bài 5 để ghép hai lối kích hoạt vào một mạch báo.'
        },
        {
            id: 'p5', lessonId: 'project', title: 'Thiết kế đèn báo với hai lối kích hoạt', difficulty: 'Nâng cao', minutes: 40,
            goal: 'Lắp mạch OR bằng hai công tắc và transistor; kiểm tra đủ bốn tổ hợp đầu vào và chẩn đoán một lỗi dây.',
            prerequisites: ['Hoàn thành mạch NPN ở bài 4.', 'Đọc được bảng trạng thái hai đầu vào A/B.'],
            materials: ['Nguồn DC 5 V', 'NPN transistor', 'LED, điện trở tải 330 Ω', 'Hai công tắc A/B và hai điện trở base 10 kΩ', 'Điện trở kéo base 100 kΩ', 'Ground và dây nối'],
            steps: makeSteps([
                ['Dùng bản sao bài 4', 'Mở tệp mạch NPN bằng File → Open File… rồi dừng. Giữ nhánh +5 V → 330 Ω → LED → collector và emitter → Ground; đóng công tắc tải nếu còn giữ trong bản mạch.', 'Nhánh tải chạy đúng trước khi thay đầu vào.'],
                ['Bỏ nguồn điều khiển riêng', 'Xóa nguồn điều khiển thứ hai và dây nối của nó. Giữ điện trở kéo xuống 100 kΩ giữa base và Ground.', 'Base không còn nối với nguồn DC riêng của bài 4.'],
                ['Lắp đầu vào A', 'Từ cực dương nguồn cấp 5 V, kéo một nhánh qua công tắc A rồi điện trở RA = 10 kΩ tới base.', 'A có điện trở 10 kΩ riêng; mở A cắt được đường kích hoạt này.'],
                ['Lắp đầu vào B', 'Từ cùng cực dương 5 V, kéo nhánh thứ hai qua công tắc B rồi RB = 10 kΩ tới base. Hai nhánh chỉ gặp nhau sau RA/RB tại base.', 'Không mắc A nối tiếp B; không nối tắt hai điện trở 10 kΩ.'],
                ['Lập bảng dự đoán', 'Quy ước mở = 0, đóng = 1. Ghi bốn dòng A/B: 0/0, 1/0, 0/1, 1/1. Dự đoán đèn tắt chỉ ở 0/0.', 'Đã có đủ bốn tổ hợp trước lần Run đầu.'],
                ['Kiểm tra trạng thái nghỉ', 'Để A và B đều mở rồi Run. Đọc dòng LED; quan sát vai trò điện trở kéo xuống base.', 'LED tắt khi không có nhánh nào cấp dòng base.'],
                ['Thử từng lối kích hoạt', 'Đóng riêng A, ghi kết quả; mở A rồi đóng riêng B, ghi tiếp. Giữ nguyên nguồn, LED và các điện trở.', 'Mỗi công tắc có thể tự làm LED sáng; A không phụ thuộc B.'],
                ['Thử cả hai đầu vào', 'Đóng cả A và B. Ghi trạng thái LED, sau đó mở riêng A và rồi mở B.', 'Cả hai đóng: LED sáng. Mở một trong hai vẫn sáng; mở cả hai mới tắt. Không dùng độ sáng để đếm số đầu vào.'],
                ['Chẩn đoán một lỗi có kiểm soát', 'Dừng, ngắt một dây riêng trên nhánh B trước RB. Chạy lại bốn ca; dự đoán ca nào đổi. Dừng và phục hồi dây sau thử.', 'Chỉ B không còn kích hoạt được; A vẫn hoạt động. Dùng bảng ca để khoanh vùng lỗi ở nhánh B.'],
                ['Nộp bản cuối và báo cáo', 'Lưu mạch đã phục hồi thành tệp .txt mới. Đính kèm bảng bốn ca trước/sau tạo lỗi và ghi một cách mở rộng mà chưa cần lắp thêm.', 'Bản cuối vượt đủ bốn ca và có bằng chứng lỗi đã được sửa.']
            ]),
            checks: makeChecks([
                ['Thử A/B = 0/0 và 1/0.', '0/0: đèn tắt; 1/0: đèn sáng.'],
                ['Thử A/B = 0/1 và 1/1.', 'Cả hai ca đèn đều sáng; đây là OR, không phải AND.'],
                ['Từ 1/1, lần lượt mở riêng từng công tắc.', 'Còn bất kỳ một công tắc đóng thì đèn còn sáng; cả hai mở mới tắt.'],
                ['Ngắt riêng nhánh B rồi thử B-only và A-only; sau đó phục hồi.', 'B-only thất bại, A-only vẫn đúng. Sau phục hồi, chạy lại đủ bốn tổ hợp.']
            ]),
            troubleshooting: [
                { symptom: 'Chỉ khi cả hai công tắc đóng thì LED mới sáng.', fix: 'A và B có thể đang mắc nối tiếp. Tách thành hai nhánh +5 V → công tắc → 10 kΩ, cùng tới base.' },
                { symptom: 'Công cụ báo vòng nguồn/dây lý tưởng.', fix: 'Kiểm tra mỗi nhánh A/B đều có điện trở 10 kΩ trước điểm gặp nhau; bỏ dây nối tắt hai điện trở hoặc nối thẳng hai cực nguồn.' }
            ],
            deliverables: ['Tệp mạch cuối đã sửa lỗi.', 'Bảng đủ bốn tổ hợp A/B, dự đoán và kết quả.', 'Mô tả lỗi nhánh B, ca phát hiện lỗi và kết quả chạy lại sau sửa.'],
            reflection: 'Nếu đèn không sáng ở ca chỉ có B đóng nhưng vẫn sáng với A, bạn sẽ kiểm tra đoạn mạch nào trước? Nêu lý do từ bảng thử.',
            next: 'Hoàn thành chuỗi: mở lại tệp trên một phiên mới, chạy đủ bốn ca rồi tự trình bày nguồn cấp, đường điều khiển và bằng chứng sửa lỗi.'
        }
    ]
};

const phet = {
    title: 'PhET · Tự dựng và kiểm tra hệ thống mạch DC',
    intro: 'Năm bài đi từ một bóng đèn tới hệ thống có công tắc tổng và hai nhánh độc lập. Bạn tự kéo linh kiện, nối dây và đo điện áp trong màn hình Lab. Đây là mạch DC thao tác trực tiếp, không phải chương trình Arduino, cảm biến siêu âm hay đèn LED có cực tính.',
    projects: [
        {
            id: 'p1', lessonId: 'led', title: 'Lắp một bóng đèn có công tắc', difficulty: 'Cơ bản', minutes: 20,
            goal: 'Nhận biết vòng mạch kín/hở và tự điều khiển một tải bằng công tắc.',
            prerequisites: ['Biết pin có hai cực.', 'Biết bóng đèn trong PhET khác LED của Arduino.'],
            materials: ['Một pin 9 V', 'Một bóng đèn', 'Một công tắc', 'Dây nối', 'Vôn kế'],
            steps: makeSteps([
                ['Mở bàn linh kiện', 'Chọn màn hình Lab của PhET Mạch điện DC. Nếu còn mạch cũ, chụp lại trước rồi dùng Reset All để có vùng làm việc trống.', 'Nhìn thấy pin, bóng đèn, công tắc, dây và công cụ đo.'],
                ['Đặt nguồn', 'Kéo một pin ra bàn. Chọn pin để đặt 9 V; nhận diện dấu + và − trên hai đầu. Đặt pin ở bên trái sơ đồ.', 'Ghi được pin đang đặt bao nhiêu V; không thêm pin thứ hai.'],
                ['Đặt tải và công tắc', 'Kéo một công tắc lên phía trên và một bóng đèn sang bên phải. Để công tắc mở khi nối dây.', 'Có đúng một pin, một bóng, một công tắc.'],
                ['Nối nửa vòng đầu', 'Kéo dây từ cực dương pin tới một đầu công tắc. Nối đầu còn lại của công tắc tới một đầu bóng đèn.', 'Đầu dây bám vào điểm nối linh kiện, không chỉ nằm sát hình.'],
                ['Khép vòng qua tải', 'Nối đầu bóng còn lại về cực âm pin. Đi theo đường + pin → công tắc → bóng → − pin để soát cả vòng.', 'Không có dây đi tắt từ + sang − hoặc vòng qua bóng.'],
                ['Đóng và mở công tắc', 'Đóng công tắc để quan sát bóng sáng, sau đó mở để quan sát bóng tắt. Làm chậm từng lượt và ghi trạng thái.', 'Bóng sáng khi vòng kín; tắt khi công tắc ngắt đường dòng.'],
                ['Đo điện áp tải', 'Đóng công tắc. Kéo vôn kế ra; đặt que đỏ ở đầu bóng phía cực dương, que đen ở đầu bóng phía cực âm. Không mắc vôn kế thay cho một đoạn dây.', 'Vôn kế đọc gần điện áp pin trong mạch lý tưởng, khoảng 9 V.'],
                ['So một điện áp khác', 'Giữ nguyên dây, đổi pin thành 4,5 V rồi so độ sáng và điện áp hai đầu bóng. Sau đó đưa pin lại 9 V.', 'Điện áp đo giảm; bóng sáng yếu hơn. Đây là bóng đèn, không có thử đảo anode/cathode.'],
                ['Ghi cấu hình để mở lại', 'Chụp toàn mạch sao cho thấy giá trị pin và vị trí hai que đo. Ở Lưu bài thực hành, thêm ảnh và ghi đường nối cùng hai số đo.', 'Bài lưu đủ thông tin để tự dựng lại mạch; không chỉ ghi “đèn sáng”.']
            ]),
            checks: makeChecks([
                ['Đóng rồi mở công tắc ở pin 9 V.', 'Đóng: bóng sáng; mở: bóng tắt.'],
                ['Giữ vòng kín và giảm pin từ 9 V xuống 4,5 V.', 'Điện áp hai đầu bóng giảm tương ứng và bóng yếu hơn.'],
                ['Mở công tắc, rút một đầu dây khỏi bóng; đóng công tắc rồi phục hồi dây.', 'Bóng vẫn tắt khi dây bị hở. Sau khi nối lại đúng, bóng sáng.']
            ]),
            troubleshooting: [
                { symptom: 'Dây nhìn như chạm bóng nhưng bóng vẫn tắt.', fix: 'Kéo đầu dây tới đúng điểm nối để công cụ ghép nút. Kiểm tra cả hai đầu bóng và hai đầu công tắc.' },
                { symptom: 'Vôn kế hiện số âm.', fix: 'Hai que đang ngược chiều tham chiếu. Đổi vị trí đỏ/đen để đo từ phía gần + tới phía gần − của pin.' }
            ],
            deliverables: ['Ảnh mạch kín có vôn kế và giá trị pin.', 'Bảng đóng/mở công tắc, pin 9/4,5 V và số đo.', 'Ghi chú mô tả đúng đường dây để dựng lại.'],
            reflection: 'Vì sao bóng tắt khi một dây bị rút dù công tắc vẫn đang đóng?',
            next: 'Dựng lại được mạch từ ảnh của mình rồi chuyển sang bài 2: thêm bóng thứ hai trên cùng một đường dòng.'
        },
        {
            id: 'p2', lessonId: 'timing', title: 'Hai bóng đèn mắc nối tiếp', difficulty: 'Cơ bản', minutes: 25,
            goal: 'Xây dựng mạch có hai tải trên cùng một vòng, kiểm tra cách điện áp được phân chia và tác động của một điểm hở.',
            prerequisites: ['Tự dựng lại mạch một bóng ở bài 1.', 'Biết dùng vôn kế với hai que đo.'],
            materials: ['Một pin 9 V', 'Hai bóng đèn cùng loại, cùng thiết lập', 'Một công tắc', 'Dây nối và vôn kế'],
            steps: makeSteps([
                ['Giữ kết quả bài trước', 'Chụp mạch một bóng và ghi số đo 9 V trước khi thay. Mở công tắc để bắt đầu sửa sơ đồ.', 'Có bản đối chiếu cho mạch một bóng.'],
                ['Tạo vị trí cho bóng thứ hai', 'Tách dây đang nối bóng thứ nhất về cực âm pin. Kéo một bóng mới cùng loại vào khoảng trống đó.', 'Chưa nối lại trực tiếp bóng thứ nhất với cực âm.'],
                ['Nối đúng thứ tự', 'Nối + pin → công tắc → bóng 1 → bóng 2 → − pin. Không tạo đường rẽ đi vòng qua bóng nào.', 'Chỉ có một vòng dòng; dòng muốn về nguồn phải qua cả hai bóng.'],
                ['Giữ hai tải giống nhau', 'Kiểm tra hai bóng đều dùng thiết lập ban đầu giống nhau. Nếu đã đổi thông số một bóng, đưa về cùng giá trị hoặc dùng hai bóng mới.', 'Có cơ sở so điện áp và độ sáng hai bóng trong cùng điều kiện.'],
                ['Dự đoán điện áp chia', 'Ghi dự đoán điện áp toàn nguồn là 9 V; hai bóng giống nhau chia gần bằng nhau, khoảng 4,5 V mỗi bóng.', 'Dự đoán có số và đơn vị trước khi đo.'],
                ['Chạy và đo từng bóng', 'Đóng công tắc. Đặt hai que vôn kế lần lượt ở hai đầu bóng 1 rồi bóng 2; ghi V1 và V2. Đo lại hai đầu pin.', 'Hai bóng cùng sáng; V1 và V2 gần bằng nhau, V1 + V2 gần điện áp pin.'],
                ['So với mạch một bóng', 'So độ sáng với ảnh bài 1 khi vẫn dùng pin 9 V. Ghi nhận xét dựa trên cùng loại bóng; không tự gán số ampe từ độ sáng.', 'Mỗi bóng trong mạch nối tiếp thường yếu hơn bóng đơn được đặt toàn điện áp pin.'],
                ['Tạo một điểm hở', 'Mở công tắc, rút riêng một đầu dây ở bóng 2 rồi đóng lại. Ghi kết quả cả hai bóng; sau đó mở công tắc và phục hồi dây.', 'Một điểm hở làm cả hai bóng tắt vì không còn vòng kín.'],
                ['Lưu sơ đồ và phép đo', 'Chụp đủ hai bóng, công tắc và nguồn. Thêm ảnh vào bài; ghi bảng Vnguồn/V1/V2 cùng ca dây hở.', 'Có thể phân biệt mạch nối tiếp với một sơ đồ có hai nhánh riêng.']
            ]),
            checks: makeChecks([
                ['Đóng công tắc khi hai bóng giống nhau mắc nối tiếp.', 'Hai bóng cùng sáng và gần bằng nhau; mỗi bóng nhận gần một nửa điện áp nguồn.'],
                ['Giảm pin từ 9 V xuống 6 V rồi đo lại từng bóng.', 'Tổng điện áp hai bóng giảm theo nguồn; hai bóng vẫn chia gần bằng nhau, khoảng 3 V mỗi bóng lý tưởng.'],
                ['Tạo một điểm hở tại bóng 2, rồi thử đóng công tắc.', 'Cả hai bóng tắt. Sau khi phục hồi, cả hai sáng lại.']
            ]),
            troubleshooting: [
                { symptom: 'Một bóng sáng mạnh còn bóng kia tối hoàn toàn.', fix: 'Tìm dây nối tắt qua bóng tối; kiểm tra hai đầu bóng đó có vô tình nằm trên cùng một nút không.' },
                { symptom: 'Hai điện áp không bằng nhau.', fix: 'Kiểm tra hai bóng cùng thông số và hai que đo thực sự nằm ở hai đầu từng bóng. Ghi số đọc thực, không sửa số đo cho bằng nhau.' }
            ],
            deliverables: ['Ảnh sơ đồ nối tiếp.', 'Bảng điện áp ở nguồn 9 V và 6 V.', 'Kết quả khi một điểm nối bị hở.'],
            reflection: 'Nếu một bóng hỏng làm hở mạch, bóng còn lại có tiếp tục sáng không? Dùng đường đi của dòng để giải thích.',
            next: 'Khi đã giải thích được vì sao cả hai bóng cùng tắt, chuyển sang bài 3 để tạo hai đường dòng độc lập.'
        },
        {
            id: 'p3', lessonId: 'distance', title: 'Hai nhánh đèn song song độc lập', difficulty: 'Trung bình', minutes: 30,
            goal: 'Dựng hai nhánh dùng chung nguồn, đo điện áp từng nhánh và kiểm tra việc ngắt riêng một nhánh.',
            prerequisites: ['Phân biệt mắc nối tiếp với điểm rẽ nhánh.', 'Biết cực dương/cực âm và vị trí đặt vôn kế.'],
            materials: ['Một pin 9 V', 'Hai bóng cùng loại', 'Hai công tắc A/B', 'Dây nối và vôn kế'],
            steps: makeSteps([
                ['Tạo bố cục hai thanh nguồn', 'Giữ ảnh bài 2 rồi Reset All. Đặt pin 9 V bên trái; kéo một đường dây từ + tới vùng trên và một đường từ − tới vùng dưới.', 'Hai thanh nguồn chưa được nối tắt với nhau.'],
                ['Lắp nhánh A', 'Từ thanh dương, nối công tắc A → bóng A → thanh âm. Để A mở trong khi lắp nhánh còn lại.', 'Nhánh A tự tạo một đường từ + qua tải về −.'],
                ['Lắp nhánh B', 'Tạo đường thứ hai: thanh dương → công tắc B → bóng B → thanh âm. Hai nhánh chỉ chung hai thanh nguồn.', 'Dòng qua bóng B không phải đi qua bóng A.'],
                ['Soát hai điểm rẽ', 'Theo dây từ từng đầu pin tới cả hai nhánh. Kiểm tra mỗi bóng có hai đầu ở hai phía khác nhau của nhánh; không để dây đi tắt qua bóng.', 'Mạch có hai đường tải song song, không phải một vòng qua hai bóng.'],
                ['Thử riêng A', 'Đóng A, mở B; ghi bóng nào sáng. Đặt que đỏ/đen ở hai đầu bóng A để đo điện áp.', 'Chỉ A sáng; điện áp bóng A gần điện áp pin.'],
                ['Thử riêng B', 'Mở A, đóng B; chuyển vôn kế sang hai đầu bóng B. Ghi kết quả vào dòng khác.', 'Chỉ B sáng; B vẫn chạy dù A hở.'],
                ['Thử cả hai nhánh', 'Đóng A và B. Đo điện áp hai đầu mỗi bóng rồi đo pin, giữ nguyên thiết lập nguồn.', 'Hai bóng sáng; điện áp mỗi nhánh gần điện áp nguồn. Không cộng hai điện áp nhánh thành điện áp pin.'],
                ['Kiểm tra lỗi cục bộ', 'Mở hai công tắc, rút một dây riêng trên nhánh B rồi đóng cả hai. Ghi nhánh nào còn hoạt động; sau đó mở công tắc và nối lại dây.', 'A vẫn sáng, B tắt. Lỗi chỉ ở B không làm mất đường dòng của A.'],
                ['Lưu bằng chứng so sánh', 'Chụp cả điểm rẽ và bảng bốn trạng thái công tắc. Ghi một khác biệt với mạch nối tiếp ở bài 2.', 'Bản lưu thể hiện rõ hai nhánh và lý do chúng hoạt động độc lập.']
            ]),
            checks: makeChecks([
                ['Thử A/B lần lượt mở/mở, đóng/mở, mở/đóng, đóng/đóng.', 'Hai bóng theo trạng thái từng nhánh: tắt/tắt, sáng/tắt, tắt/sáng, sáng/sáng.'],
                ['Đo hai bóng khi cả hai nhánh đóng.', 'Mỗi điện áp gần điện áp pin; hai nhánh nối vào cùng một cặp nút nguồn.'],
                ['Làm hở một dây riêng nhánh B và đóng cả hai công tắc.', 'B tắt nhưng A vẫn sáng; phục hồi B phải đưa cả hai trở lại hoạt động.']
            ]),
            troubleshooting: [
                { symptom: 'Mở A làm cả hai bóng tắt.', fix: 'A có thể đang đặt trước điểm rẽ chung. Đưa A về riêng nhánh A nếu mục tiêu là hai nhánh độc lập.' },
                { symptom: 'Có nhiều dây nhưng không rõ nhánh nào song song.', fix: 'Dọn sơ đồ thành thanh dương ở trên, thanh âm ở dưới; mỗi nhánh đi riêng giữa hai thanh. Giữ nguyên quy tắc nối, không dựa vào hình dây giao nhau.' }
            ],
            deliverables: ['Ảnh hai nhánh song song và điểm rẽ.', 'Bảng bốn tổ hợp công tắc.', 'Số đo điện áp từng nhánh và phép thử hở nhánh B.'],
            reflection: 'Trong mạch song song, tại sao hỏng một nhánh không nhất thiết làm nhánh kia tắt? Điều gì xảy ra nếu lỗi nằm ở dây nguồn chung?',
            next: 'Khi phân biệt được điểm chung và nhánh riêng, chuyển sang bài 4 để đo một bộ chia điện áp bằng điện trở.'
        },
        {
            id: 'p4', lessonId: 'alarm', title: 'Đo bộ chia điện áp bằng hai điện trở', difficulty: 'Trung bình', minutes: 30,
            goal: 'Chọn đúng hai điểm đo, tính điện áp ra từ tỷ số điện trở và phát hiện phép đo đặt nhầm điểm.',
            prerequisites: ['Đặt được vôn kế lên hai đầu linh kiện.', 'Đọc được công thức Vout = Vnguồn × R2/(R1 + R2).'],
            materials: ['Một pin 9 V', 'Hai điện trở R1/R2 chỉnh được 30/60 Ω', 'Một công tắc', 'Dây nối và vôn kế'],
            steps: makeSteps([
                ['Chuẩn bị bàn mới', 'Giữ ảnh mạch song song rồi Reset All. Kéo pin, công tắc, hai điện trở và vôn kế ra bàn.', 'Chưa dùng bóng đèn trong mạch định lượng này.'],
                ['Đặt giá trị', 'Chọn pin đặt 9 V. Chọn từng điện trở và đặt R1 = 30 Ω, R2 = 30 Ω; ghi đúng giá trị công cụ hiển thị.', 'Hai điện trở có cùng giá trị và được gọi tên riêng R1/R2 trong ghi chú.'],
                ['Lắp chuỗi hai điện trở', 'Nối + pin → công tắc → R1 → R2 → − pin. Đặt R1 ở phía gần cực dương và R2 ở phía gần cực âm.', 'Có một điểm giữa hai điện trở, không có dây nối tắt qua chúng.'],
                ['Xác định điện áp ra', 'Gọi điểm giữa R1/R2 là Vout. Đặt que đỏ tại Vout, que đen tại cực âm pin. Giữ vôn kế là dụng cụ đo song song, không dùng nó thay dây nối.', 'Điện áp ra là điện áp trên R2, đo từ điểm giữa xuống cực âm.'],
                ['Tính trước khi đóng mạch', 'Ghi phép tính 9 × 30/(30 + 30) = 4,5 V. Đóng công tắc rồi đọc vôn kế.', 'Số đọc gần 4,5 V trong mô hình lý tưởng.'],
                ['Đối chiếu sụt áp', 'Chuyển hai que đo qua hai đầu R1 để đọc V1, rồi qua R2 để đọc V2. Đo lại hai đầu pin.', 'V1 + V2 gần 9 V; mỗi điện trở khoảng 4,5 V khi bằng nhau.'],
                ['Thay tỷ số', 'Mở công tắc, đổi riêng R2 thành 60 Ω rồi đóng lại. Tính dự đoán 9 × 60/(30 + 60) = 6 V và đo Vout.', 'Điện áp trên R2 tăng tới gần 6 V; phần trên R1 giảm tới gần 3 V.'],
                ['Thử sai vị trí que đo', 'Giữ mạch kín. Đặt tạm cả hai que lên cùng một điểm Vout rồi đọc; sau đó đưa que đen về cực âm.', 'Hai que cùng một nút đọc gần 0 V dù mạch vẫn có điện. Đặt lại đúng mới đo Vout được.'],
                ['Ghi lại mạch và giới hạn', 'Lưu ảnh hai cấu hình cùng bảng tính/số đọc. Ghi rõ đây là điện áp DC; mạch chưa có cảm biến, bộ so sánh ngưỡng hoặc chương trình báo động.', 'Không tự đổi số V thành cm, cũng không kết luận mạch đã tự quyết định bật/tắt.']
            ]),
            checks: makeChecks([
                ['Đặt R1/R2 = 30/30 Ω, nguồn 9 V.', 'Vout gần 4,5 V; hai sụt áp gần bằng nhau.'],
                ['Đổi riêng R2 thành 60 Ω.', 'Vout gần 6 V, điện áp trên R1 gần 3 V; tổng gần 9 V.'],
                ['Đặt hai que vôn kế vào cùng một nút rồi phục hồi.', 'Đọc gần 0 V là kết quả sai vị trí đo, không chứng minh nguồn đã hết điện.']
            ]),
            troubleshooting: [
                { symptom: 'Vout bằng 9 V trong cả hai cấu hình.', fix: 'Kiểm tra que đỏ có đang đặt ở cực dương thay vì điểm giữa không; tìm dây đi tắt qua R1.' },
                { symptom: 'Không đặt được đúng giá trị điện trở.', fix: 'Chọn đúng điện trở và mở phần chỉnh giá trị trong màn hình Lab. Nếu phiên bản chỉ cho một số mức, ghi giá trị thực rồi tính lại theo công thức, không ghi số liệu giả.' }
            ],
            deliverables: ['Ảnh bộ chia áp với vị trí hai que.', 'Bảng R1/R2, dự đoán, số đo và đơn vị.', 'Một lỗi đặt que đo và cách nhận biết.'],
            reflection: 'Khi vôn kế hiện 0 V, cần kiểm tra những điểm nào trước khi kết luận nguồn hoặc linh kiện bị hỏng?',
            next: 'Sau khi tự đo được và tìm được lỗi đặt que, chuyển sang bài 5 để thiết kế hệ thống đèn có công tắc tổng và điều khiển từng nhánh.'
        },
        {
            id: 'p5', lessonId: 'project', title: 'Thiết kế hệ thống đèn hai khu vực', difficulty: 'Nâng cao', minutes: 40,
            goal: 'Ghép điều khiển tổng với hai nhánh đèn, viết bảng kiểm thử và sửa một lỗi lắp sai vị trí công tắc.',
            prerequisites: ['Hoàn thành mạch song song và sử dụng vôn kế.', 'Biết đọc ba trạng thái công tắc tổng M, nhánh A và nhánh B.'],
            materials: ['Một pin 9 V', 'Hai bóng cùng loại', 'Ba công tắc M/A/B', 'Dây nối và vôn kế'],
            steps: makeSteps([
                ['Viết yêu cầu trước khi kéo dây', 'Ghi ba yêu cầu: M mở thì mọi đèn tắt; M đóng thì A chỉ điều khiển đèn A, B chỉ điều khiển đèn B; ngắt một nhánh không làm nhánh còn lại tắt.', 'Có yêu cầu rõ ràng để đối chiếu, không chỉ mục tiêu “lắp cho sáng”.'],
                ['Lắp nguồn và công tắc tổng', 'Tạo bàn mới. Nối + pin 9 V → công tắc M → điểm phân nhánh dương. Dựng thanh âm từ cực − pin. Giữ cả ba công tắc mở.', 'M nằm trước điểm rẽ nên có thể ngắt cả hệ thống.'],
                ['Lắp khu vực A', 'Từ điểm dương sau M, nối A → bóng A → thanh âm. Dọn dây để nhìn rõ đường riêng của nhánh.', 'Công tắc A chỉ nằm trên nhánh bóng A.'],
                ['Lắp khu vực B', 'Từ cùng điểm dương sau M, nối B → bóng B → thanh âm. Hai nhánh dùng chung nguồn nhưng không đi qua bóng hoặc công tắc của nhau.', 'B cũng nằm riêng trong nhánh của mình.'],
                ['Tự soát sơ đồ', 'Lần theo từng đường từ + qua M rồi qua A hoặc B về −. Tìm dây tắt từ điểm sau M về − và dây đi vòng qua công tắc.', 'Mọi đường cấp điện cho bóng đều phải qua M và công tắc riêng.'],
                ['Kiểm tra điều khiển tổng', 'Đóng A và B nhưng giữ M mở; ghi kết quả. Đóng M, rồi mở M lần nữa.', 'Hai đèn cùng tắt → cùng sáng → cùng tắt theo M.'],
                ['Kiểm tra điều khiển riêng', 'Đóng M. Thử lần lượt A/B = mở/mở, đóng/mở, mở/đóng, đóng/đóng. Ghi đèn A/B ở đủ bốn dòng.', 'Mỗi công tắc nhánh chỉ thay trạng thái bóng cùng tên.'],
                ['Đo ở trạng thái làm việc', 'Giữ M/A/B đều đóng; đo hai đầu từng bóng và hai đầu pin. Vẽ lại vị trí đo trong ghi chú.', 'Điện áp mỗi bóng gần điện áp nguồn; không cộng điện áp hai nhánh song song.'],
                ['Tạo lỗi và khoanh vùng', 'Mở M trước khi sửa. Tạm chuyển A từ nhánh riêng sang dây chung trước điểm rẽ; đóng M, đóng B rồi mở/đóng A. Ghi yêu cầu nào bị vi phạm.', 'A làm cả hai nhánh bị ảnh hưởng: lỗi nằm ở vị trí A, không phải bóng B. Mở M và đưa A về đúng nhánh.'],
                ['Chạy lại và nộp thiết kế', 'Sau sửa, lặp kiểm tra tổng và đủ bốn ca nhánh. Lưu ảnh sơ đồ cuối, bảng ca và mô tả lỗi/cách sửa vào tài khoản.', 'Bản cuối đáp ứng đủ ba yêu cầu ban đầu và có bằng chứng chạy lại sau sửa.']
            ]),
            checks: makeChecks([
                ['M mở, thử các trạng thái của A/B, kể cả cả hai đóng.', 'Hai đèn luôn tắt. Không công tắc nhánh nào vượt qua được M.'],
                ['M đóng, thử A/B = mở/mở và đóng/mở.', 'Lần lượt tắt/tắt và sáng/tắt.'],
                ['M đóng, thử A/B = mở/đóng và đóng/đóng.', 'Lần lượt tắt/sáng và sáng/sáng.'],
                ['Đặt sai A ở dây chung, tái hiện lỗi rồi sửa và chạy lại.', 'Phát hiện A vô tình ngắt cả B. Sau sửa, A không còn ảnh hưởng nhánh B.']
            ]),
            troubleshooting: [
                { symptom: 'M mở mà vẫn có bóng sáng.', fix: 'Có đường cấp điện đi vòng qua M. Lần theo dây từ + pin tới từng bóng và bỏ nhánh vòng đó khi M đang mở.' },
                { symptom: 'A và B luôn điều khiển chung cả hai bóng.', fix: 'Các công tắc đang nằm trước điểm rẽ hoặc hai bóng bị nối thành một vòng nối tiếp. Đặt mỗi công tắc trong nhánh tải riêng.' }
            ],
            deliverables: ['Ảnh thiết kế cuối có nhãn M/A/B và nguồn.', 'Bảng kiểm thử tổng và bốn tổ hợp nhánh.', 'Một lỗi chủ động tạo, bằng chứng xác định nguyên nhân và kết quả sau sửa.', 'Ghi chú đường dây và giá trị để dựng lại trên phiên mới.'],
            reflection: 'Nếu một dây chung bị hở, vì sao triệu chứng khác lỗi một nhánh? Dùng sơ đồ và bảng thử để bảo vệ kết luận.',
            next: 'Hoàn thành chuỗi: mở lại bài đã lưu, dựng lại mạch từ ghi chú và trình bày vì sao từng yêu cầu được đáp ứng bằng các ca thử cụ thể.'
        }
    ]
};

export function getAnalogPath(platformKey) {
    return platformKey === 'circuit' ? circuit : platformKey === 'phet' ? phet : null;
}
