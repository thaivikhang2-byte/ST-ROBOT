// Projects use the hardware/editor actually available in each selected lab.
// AVR8js here is the fixed Arduino LED demo, not a component-and-wire editor.
const sketch = source => ({language: 'Arduino C++', extension: 'ino', source});
const project = value => ({
    ...value,
    steps: value.steps.map(([title, instruction, check], i) => ({id: `s${i + 1}`, title, instruction, check})),
    checks: value.checks.map(([action, expected], i) => ({id: `c${i + 1}`, action, expected}))
});

const RANGE_READER = `const byte TRIG_PIN = 9;
const byte ECHO_PIN = 10;
// Approximate round-trip conversion, rounded to the nearest whole cm.
const unsigned long US_PER_CM = 58;

bool readDistance(unsigned int &cm) {
  digitalWrite(TRIG_PIN, LOW);
  delayMicroseconds(2);
  digitalWrite(TRIG_PIN, HIGH);
  delayMicroseconds(10);
  digitalWrite(TRIG_PIN, LOW);
  const unsigned long echoUs = pulseIn(ECHO_PIN, HIGH, 30000UL);
  if (echoUs == 0) return false;
  cm = (unsigned int)((echoUs + US_PER_CM / 2) / US_PER_CM);
  return true;
}
`;

const WOKWI = {
    title: 'Arduino Uno · Từ LED đến hệ thống cảnh báo',
    intro: 'Năm dự án nối tiếp nhau: lắp một LED, điều khiển hai LED, đọc cảm biến, đặt ngưỡng và hoàn thiện cảnh báo có nhớ trạng thái. Làm trong editor Wokwi; mỗi lần thêm linh kiện đều dừng mô phỏng, kiểm tra dây rồi mới chạy. Dự án sau dùng lại những phần đã lắp đúng ở dự án trước.',
    projects: [
        project({
            id: 'p1', lessonId: 'led', title: 'Lắp một LED có điện trở bảo vệ', difficulty: 'Cơ bản', minutes: 20,
            goal: 'Tự nối kín mạch LED rời với Uno và giải thích được vai trò của điện trở, cực A và cực C.',
            prerequisites: ['Biết tìm sketch.ino, nút Start Simulation và Stop trong Wokwi. Chưa cần dùng breadboard.'],
            materials: ['Arduino Uno', '1 LED đỏ', '1 điện trở 330 Ω', '3 dây nối'],
            steps: [
                ['Giữ một bản dự án riêng', 'Mở Wokwi, bấm Stop nếu mô phỏng đang chạy. Giữ lại Uno trong dự án mẫu. Nếu mẫu thuộc người khác, dùng Save a copy trước khi sửa; giữ tên gợi nhớ như LED-D8.', 'Trong sơ đồ có Uno; bạn biết dự án đang sửa là bản nào.'],
                ['Thêm linh kiện', 'Bấm dấu + ở vùng sơ đồ, tìm LED và Resistor để thêm mỗi loại một chiếc. Chọn điện trở và đặt giá trị 330 Ω. Kéo chúng ra cạnh Uno để nhìn rõ chân nối.', 'Có đúng một LED và một điện trở; giá trị điện trở là 330 Ω.'],
                ['Xác định cực LED', 'Rê chuột lên hai chân LED để đọc nhãn A và C. A là anode, C là cathode. Đặt LED sao cho bạn còn nhìn được cả hai chân; không đoán cực chỉ từ hình vẽ.', 'Bạn chỉ được chân A và chân C trước khi nối dây.'],
                ['Nối đường tín hiệu', 'Nhấp chân D8 của Uno rồi nhấp một chân điện trở. Nối chân còn lại của điện trở tới chân A của LED. Điện trở không có chiều; LED có chiều.', 'Đường đi liên tục là D8 → điện trở 330 Ω → A.'],
                ['Nối đường về', 'Nối chân C của LED về một chân GND của Uno. Chỉ dùng GND làm đường về; không nối C vào 5V. Rê từng đầu dây để kiểm tra đúng nhãn chân.', 'Mạch kín có đủ ba đoạn D8 → R → A, C → GND; không có dây nối tắt qua điện trở.'],
                ['Nạp chương trình', 'Mở sketch.ino, chọn toàn bộ rồi dán mã của dự án này. Kiểm tra LED_PIN = 8 khớp dây D8. Đây là LED rời; LED L trên Uno không phải đối tượng đang quan sát.', 'Sketch có setup, loop và pinMode(LED_PIN, OUTPUT).'],
                ['Chạy lần đầu', 'Bấm Start Simulation. Quan sát LED đỏ qua ít nhất năm chu kỳ. Sau đó Stop, đổi hai thời gian 500 thành 250 và 750 theo thứ tự sáng/tắt, chạy lại.', 'Lần đầu sáng và tắt bằng nhau; lần sau sáng ngắn hơn tắt nhưng tổng chu kỳ theo mã vẫn là 1 giây.'],
                ['Thử lỗi và khôi phục', 'Stop, xóa riêng dây C → GND rồi chạy để quan sát mạch hở. Stop lần nữa, nối lại đúng dây và chạy lại. Không bỏ điện trở hoặc cố nối LED trực tiếp vào 5V.', 'Mạch hở làm LED rời tắt; nối lại đường về khôi phục nhịp nháy.'],
                ['Lưu bản hoàn chỉnh', 'Trả thời gian về 500/500 nếu cần bản gốc. Save dự án, mở menu cạnh Save → Download project ZIP; thêm ZIP và ảnh sơ đồ ở phần Lưu bài thực hành. Ghi D8, 330 Ω, hai thời gian và lỗi mạch hở đã thử.', 'Tệp đã tải lên hoàn tất; ảnh thấy được cả D8, điện trở và GND.']
            ],
            checks: [
                ['Chạy mã 500 ms sáng, 500 ms tắt.', 'LED rời sáng/tắt đều; chu kỳ đặt trong chương trình là 1000 ms.'],
                ['Đổi riêng thời gian thành 250 ms sáng, 750 ms tắt.', 'Chu kỳ theo mã vẫn 1000 ms, tỷ lệ bật đổi từ 50% thành 25%.'],
                ['Stop, ngắt dây C → GND; chạy, rồi Stop và nối lại.', 'Ngắt đường về làm LED tắt; phục hồi dây làm LED nháy lại.']
            ],
            troubleshooting: [
                {symptom: 'LED rời không sáng nhưng mô phỏng vẫn chạy.', fix: 'Stop rồi kiểm tra đủ D8 → R → A và C → GND; đối chiếu LED_PIN = 8. Kiểm tra từng đầu dây, không chỉ đoạn dây chạy ngang chân.'},
                {symptom: 'Chỉ thấy LED L trên Uno nháy.', fix: 'Bạn có thể vẫn chạy sketch mẫu dùng LED_BUILTIN. Thay toàn bộ sketch bằng mã của dự án này rồi chạy lại.'},
                {symptom: 'Muốn kết luận dòng điện từ độ sáng LED.', fix: 'Ảnh LED trong Wokwi không phải ampe kế. Dùng CircuitJS hoặc phép tính với giả thiết điện áp LED được nêu rõ nếu cần khảo sát dòng.'}
            ],
            deliverables: ['ZIP dự án gồm sketch.ino và diagram.json.', 'Ảnh sơ đồ thấy nhãn chân và điện trở.', 'Bảng 500/500, 250/750 và kết quả mạch hở.'],
            reflection: 'Nếu đổi LED_PIN thành 7 mà không chuyển dây khỏi D8, điều gì xảy ra? Giải thích bằng đường nối giữa mã và mạch.',
            next: 'Giữ lại Uno và LED D8 đã chạy đúng. Dự án 2 thêm một nhánh LED riêng ở D7 để tạo hai tín hiệu luân phiên.',
            code: sketch(`const byte LED_PIN = 8;
const unsigned long ON_MS = 500;
const unsigned long OFF_MS = 500;
void setup() {
  pinMode(LED_PIN, OUTPUT);
}
void loop() {
  digitalWrite(LED_PIN, HIGH);
  delay(ON_MS);
  digitalWrite(LED_PIN, LOW);
  delay(OFF_MS);
}
`)
        }),
        project({
            id: 'p2', lessonId: 'timing', title: 'Lắp hai LED và điều khiển luân phiên', difficulty: 'Cơ bản', minutes: 25,
            goal: 'Tạo hai nhánh LED độc lập, đọc được thứ tự lệnh và tính chu kỳ của một lượt điều khiển.',
            prerequisites: ['Đã chạy được LED rời D8 ở dự án 1.', 'Đã biết Save a copy và xuất ZIP.'],
            materials: ['Mạch Uno + LED đỏ D8 từ dự án 1', '1 LED xanh', '1 điện trở 330 Ω riêng cho LED xanh', '3 dây bổ sung'],
            steps: [
                ['Tạo bản kế tiếp', 'Mở bản LED-D8, Stop và Save a copy với tên Hai-LED. Không ghi đè bản dự án 1 nếu bạn muốn giữ kết quả để so sánh.', 'Bản mới vẫn chạy được LED đỏ trước khi thêm nhánh.'],
                ['Thêm nhánh xanh', 'Bấm + để thêm LED xanh và một điện trở 330 Ω. Đọc nhãn A/C của LED xanh. Đặt nhánh xanh tách khỏi nhánh đỏ để không nối nhầm.', 'Có hai LED, mỗi LED có một điện trở 330 Ω riêng.'],
                ['Nối D7 tới LED xanh', 'Nối D7 Uno → điện trở mới → A của LED xanh. Nối C của LED xanh → GND. Giữ nhánh cũ D8 → R → A đỏ, C đỏ → GND.', 'Hai nhánh chỉ dùng chung GND; không nối chung A hoặc dùng chung một điện trở cho cả hai LED.'],
                ['Đối chiếu mã và dây', 'Dán toàn bộ mã Hai LED vào sketch.ino. Đọc RED_PIN = 8, GREEN_PIN = 7, RED_MS = 1000 và GREEN_MS = 500. Lập bảng dự đoán gồm hai hàng: đỏ bật/xanh tắt, đỏ tắt/xanh bật.', 'Số chân trong hai hằng số khớp đúng hai dây tín hiệu.'],
                ['Chạy hai trạng thái', 'Start Simulation và quan sát ít nhất bốn lượt. Mỗi lượt bắt đầu đỏ sáng 1000 ms, tiếp theo xanh sáng 500 ms; mã tắt nhánh kia trước khi bật nhánh mới.', 'Không có một khoảng được lập trình để cả hai LED cùng sáng.'],
                ['Đổi một tham số', 'Stop, đổi GREEN_MS từ 500 thành 1000, giữ RED_MS = 1000. Chạy lại và ghi chu kỳ đặt trong mã: từ 1500 ms thành 2000 ms.', 'Hai pha bây giờ dài bằng nhau; bạn giải thích được vì sao chu kỳ tăng.'],
                ['Kiểm tra độc lập hai nhánh', 'Stop, ngắt riêng dây C của LED xanh về GND rồi chạy. Quan sát nhánh đỏ vẫn hoạt động. Stop và nối lại đúng dây trước khi tiếp tục.', 'Hỏng đường về của nhánh xanh không làm nhánh đỏ mất nhịp theo chương trình.'],
                ['Lưu và chuẩn bị phần cảm biến', 'Khôi phục mạch kín, chọn bộ thời gian bạn muốn giữ, Save và xuất ZIP. Ghi bảng trạng thái và hai chu kỳ. Giữ cả hai nhánh LED: dự án sau dùng Uno, và dự án cuối sẽ dùng lại cả hai màu.', 'Bản lưu có hai điện trở, sơ đồ đọc được và ghi rõ phiên bản thời gian.']
            ],
            checks: [
                ['Chạy RED_MS = 1000, GREEN_MS = 500.', 'Đỏ bật/xanh tắt rồi đỏ tắt/xanh bật; chu kỳ chương trình 1500 ms.'],
                ['Đổi riêng GREEN_MS thành 1000.', 'Chu kỳ chương trình tăng thành 2000 ms, hai pha bằng nhau.'],
                ['Stop, ngắt riêng đường về của LED xanh rồi chạy.', 'Xanh tắt ở pha của nó; đỏ vẫn sáng đúng pha. Nối lại khôi phục cả hai nhánh.']
            ],
            troubleshooting: [
                {symptom: 'Hai màu chạy ngược bảng dự đoán.', fix: 'Kiểm tra LED đỏ thực sự nối D8, LED xanh nối D7. Sửa dây hoặc tên hằng số cho thống nhất rồi chạy lại từ đầu.'},
                {symptom: 'Hai LED sáng cùng lúc.', fix: 'Đối chiếu cả bốn lệnh digitalWrite trong loop và kiểm tra không nối chung hai chân A. Dùng đúng mã luân phiên trước khi tự mở rộng.'},
                {symptom: 'Nhịp theo đồng hồ thật chậm hơn dự đoán.', fix: 'Tốc độ mô phỏng có thể giảm trên máy yếu. Phân biệt thời gian đặt trong chương trình với thời gian thực; không sửa số liệu để chúng trùng nhau.'}
            ],
            deliverables: ['ZIP chứa hai nhánh LED.', 'Bảng hai trạng thái và chu kỳ 1500/2000 ms.', 'Kết quả thử ngắt riêng nhánh xanh.'],
            reflection: 'Vì sao mỗi LED cần điện trở riêng? Nếu bỏ lệnh tắt màu đỏ trước khi bật màu xanh, bảng trạng thái sẽ thay đổi ở đâu?',
            next: 'Dự án 3 bổ sung HC-SR04 để có đầu vào. Hai LED có thể để nguyên nhưng chưa được điều khiển bởi mã đo khoảng cách.',
            code: sketch(`const byte RED_PIN = 8;
const byte GREEN_PIN = 7;
const unsigned long RED_MS = 1000;
const unsigned long GREEN_MS = 500;
void setup() {
  pinMode(RED_PIN, OUTPUT);
  pinMode(GREEN_PIN, OUTPUT);
  digitalWrite(RED_PIN, LOW);
  digitalWrite(GREEN_PIN, LOW);
}
void loop() {
  digitalWrite(GREEN_PIN, LOW);
  digitalWrite(RED_PIN, HIGH);
  delay(RED_MS);
  digitalWrite(RED_PIN, LOW);
  digitalWrite(GREEN_PIN, HIGH);
  delay(GREEN_MS);
}
`)
        }),
        project({
            id: 'p3', lessonId: 'distance', title: 'Lắp HC-SR04 và đọc khoảng cách', difficulty: 'Trung bình', minutes: 30,
            goal: 'Nối đúng bốn chân HC-SR04, đọc khoảng cách có đơn vị và nhận biết timeout thay vì coi lỗi là 0 cm.',
            prerequisites: ['Đã tìm được chân D9, D10, 5V và GND trên Uno.', 'Biết mở Serial Monitor của Wokwi.'],
            materials: ['Arduino Uno', '1 HC-SR04', '4 dây nối', '1 điện trở 10 kΩ chỉ dùng khi thử lỗi Echo'],
            steps: [
                ['Tạo bản có cảm biến', 'Stop dự án trước và Save a copy với tên Do-khoang-cach. Có thể giữ các LED đã lắp; sketch đo ở dự án này không điều khiển chúng.', 'Bạn không nhầm LED đang tắt với việc cảm biến bị lỗi.'],
                ['Thêm HC-SR04', 'Bấm +, tìm HC-SR04 và thêm vào sơ đồ. Rê chuột từng chân để đọc VCC, TRIG, ECHO, GND. Xếp cảm biến cạnh Uno sao cho cả bốn nhãn đều dễ kiểm tra.', 'Có đúng cảm biến HC-SR04; bạn xác định được bốn chân theo nhãn.'],
                ['Cấp nguồn', 'Nối VCC của cảm biến → 5V Uno; GND cảm biến → GND Uno. Đối chiếu theo nhãn, không theo thứ tự hình học của các chân.', 'Cảm biến và Uno chung GND; VCC không nối nhầm vào chân tín hiệu.'],
                ['Nối hai tín hiệu', 'Nối TRIG → D9 và ECHO → D10. Rê lại mỗi đầu dây để xác nhận; TRIG và ECHO không được đổi chỗ.', 'Sơ đồ có đúng VCC→5V, GND→GND, TRIG→9, ECHO→10.'],
                ['Nạp mã và mở đầu ra', 'Dán toàn bộ mã đo vào sketch.ino. Tìm pulseIn(ECHO_PIN, HIGH, 30000UL): 30000 µs là thời gian chờ tối đa. Start Simulation rồi mở Serial Monitor; chương trình dùng Serial.begin(9600).', 'Serial có nhãn Distance cm hoặc SENSOR_ERROR, không phải chỉ một số thiếu đơn vị.'],
                ['Đo ba giá trị', 'Nhấp HC-SR04 khi mô phỏng chạy, đặt Distance(cm) lần lượt 10, 20 và 30. Đợi ít nhất ba dòng ở mỗi giá trị rồi ghi số đặt và số in ra. Mã dùng quy đổi xấp xỉ 58 µs/cm và làm tròn tới cm nguyên.', 'Ba nhóm số đọc tăng theo 10 → 20 → 30 cm; không gọi số cm nguyên là phép đo chính xác đến milimét.'],
                ['Tạo lỗi Echo có kiểm soát', 'Stop trước khi sửa dây. Ngắt riêng dây ECHO cảm biến → D10. Thêm điện trở 10 kΩ nối D10 → GND để chân vào không bị trôi; giữ nguyên nguồn và TRIG. Run lại, quan sát SENSOR_ERROR.', 'Không có xung Echo hợp lệ nên chương trình báo lỗi sau thời gian chờ, không in Distance cm: 0.'],
                ['Phục hồi và chạy lại', 'Stop, bỏ nhánh điện trở thử lỗi, nối ECHO → D10 như ban đầu. Run lại với Distance 20 cm. Kiểm tra lỗi đã hết trước khi sang dự án tiếp theo.', 'Các dòng Distance cm xuất hiện lại; sơ đồ cuối không còn ngắt Echo.'],
                ['Lưu hồ sơ đo', 'Save, tải ZIP và lưu vào tài khoản ST-Robot. Thêm ảnh sơ đồ, bảng 10/20/30 cm và mô tả cách tạo SENSOR_ERROR. Ghi rõ đây là khoảng cách đặt trong mô phỏng, không phải đo vật ngoài đời.', 'Bài lưu giữ cả dây nối, mã và một ca lỗi có thể làm lại.']
            ],
            checks: [
                ['Đặt HC-SR04 ở 10, 20 và 30 cm; chờ đầu ra ổn định sau mỗi lần đổi.', 'Serial lần lượt xấp xỉ 10, 20 và 30 cm theo cách làm tròn của mã.'],
                ['Stop, ngắt Echo khỏi D10 và kéo D10 xuống GND qua 10 kΩ; chạy lại.', 'Serial báo SENSOR_ERROR; không thay timeout bằng khoảng cách 0 cm.'],
                ['Stop, phục hồi Echo → D10, bỏ điện trở thử lỗi; chạy ở 20 cm.', 'Đọc được khoảng cách trở lại mà không cần bỏ kiểm tra timeout.']
            ],
            troubleshooting: [
                {symptom: 'Serial trống.', fix: 'Kiểm tra đã Start Simulation, mở Serial Monitor và thay đúng sketch. Chương trình đo in lặp lại; không dùng mã LED của dự án trước.'},
                {symptom: 'Luôn báo SENSOR_ERROR.', fix: 'Stop rồi kiểm tra nguồn 5V/GND, TRIG D9, ECHO D10. Nếu vừa thử lỗi, bỏ nhánh kéo D10 xuống GND và nối lại Echo.'},
                {symptom: 'Số in có sai khác nhỏ so với giá trị đặt.', fix: 'Mã dùng vận tốc âm quy đổi xấp xỉ và độ phân giải cm nguyên. Ghi cả số đặt lẫn số đọc; không tự đổi đơn vị hoặc xóa sai khác.'}
            ],
            deliverables: ['ZIP với HC-SR04 nối đúng bốn chân.', 'Bảng số đặt/số đọc/đơn vị cho ba khoảng cách.', 'Ảnh hoặc bản ghi Serial của lỗi Echo và lần phục hồi.'],
            reflection: 'Vì sao ECHO = 0 trong kết quả pulseIn phải đi vào nhánh lỗi, thay vì kết luận vật đang ở 0 cm?',
            next: 'Giữ HC-SR04 D9/D10 và nhánh LED đỏ D8. Dự án 4 dùng số đo làm điều kiện bật đèn cảnh báo.',
            code: sketch(`${RANGE_READER}
void setup() {
  pinMode(TRIG_PIN, OUTPUT);
  pinMode(ECHO_PIN, INPUT);
  digitalWrite(TRIG_PIN, LOW);
  Serial.begin(9600);
}
void loop() {
  unsigned int cm = 0;
  if (readDistance(cm)) {
    Serial.print("Distance cm: ");
    Serial.println(cm);
  } else {
    Serial.println("SENSOR_ERROR");
  }
  delay(200);
}
`)
        }),
        project({
            id: 'p4', lessonId: 'alarm', title: 'Cảnh báo khoảng cách bằng LED', difficulty: 'Trung bình', minutes: 30,
            goal: 'Ghép đầu vào HC-SR04 với LED đỏ, phân biệt dưới ngưỡng, đúng ngưỡng, trên ngưỡng và lỗi cảm biến.',
            prerequisites: ['Dự án 3 đọc được khoảng cách và có thể phục hồi sau lỗi Echo.', 'Đã lắp LED đỏ D8 với điện trở 330 Ω.'],
            materials: ['Uno + HC-SR04 D9/D10', 'LED đỏ tại D8, điện trở 330 Ω, đường về GND', 'Điện trở 10 kΩ để tạo ca lỗi'],
            steps: [
                ['Giữ bản đo làm mốc', 'Stop và Save a copy bản đo thành Canh-bao-20cm. Kiểm tra bản gốc vẫn được giữ để đối chiếu khi gặp lỗi ở hệ thống mới.', 'Bản mới kế thừa cảm biến đang nối đúng, chưa đổi chân D9/D10.'],
                ['Ghép nhánh đầu ra', 'Nếu chưa có LED đỏ, thêm LED và điện trở 330 Ω. Nối D8 → R → A đỏ, C đỏ → GND. Nếu đã có, kiểm tra lại từng đầu dây; không dùng LED L làm thay nhánh D8.', 'Một đường tín hiệu riêng đi từ D8 tới LED đỏ qua điện trở.'],
                ['Viết bảng quyết định', 'Trước khi chạy, ghi ba ca 19, 20, 21 cm. Quy tắc là cm < 20: 19 bật; 20 và 21 tắt. Dòng lỗi được ghi riêng: SENSOR_ERROR bật LED để người dùng chú ý.', 'Bảng tách bốn trường hợp; lỗi không bị gộp thành khoảng cách gần.'],
                ['Nạp mã cảnh báo', 'Mở thẻ sketch.ino, thay toàn bộ bằng mã của dự án này rồi đọc NEAR_CM = 20 và hai nhánh hợp lệ/lỗi. Dòng Distance cm dùng giá trị cm nguyên đã làm tròn; chính sách ngưỡng áp dụng lên giá trị đó.', 'Điều kiện cm < NEAR_CM và chân LED_PIN = 8 khớp bảng, sơ đồ.'],
                ['Thử ca biên', 'Run, mở Serial và lần lượt đặt cảm biến 19, 20, 21 cm. Đợi số đọc đúng mức rồi ghi đồng thời cm, nhãn NEAR/FAR và trạng thái LED.', '19 → NEAR/sáng; 20 và 21 → FAR/tắt theo số đọc cm nguyên.'],
                ['Thay đổi yêu cầu', 'Stop, đổi riêng NEAR_CM từ 20 thành 30. Run với 29, 30, 31 cm và lập lại bảng. Không đổi dây, công thức đo hoặc chính sách lỗi trong lượt so sánh này.', 'Ca đúng 30 vẫn là FAR vì điều kiện dùng dấu <.'],
                ['Kiểm tra mất tín hiệu', 'Stop, ngắt Echo khỏi D10 và kéo D10 về GND qua 10 kΩ như dự án 3. Run: LED đỏ sáng và Serial ghi SENSOR_ERROR. Màu đèn giống NEAR, nhưng nguyên nhân phải đọc từ nhãn lỗi.', 'Bạn ghi riêng trạng thái cảnh báo lỗi; không ghi sai rằng cảm biến đã đo được một vật gần.'],
                ['Khôi phục trước khi lưu', 'Stop, phục hồi Echo, bỏ nhánh thử lỗi và chọn ngưỡng muốn giữ; ghi rõ 20 hay 30 trong tên/ghi chú. Chạy lại đủ dưới/đúng/trên ngưỡng, Save và lưu ZIP, ảnh, bảng kiểm thử vào ST-Robot.', 'Bản lưu cuối chạy lại được cả ba ca và không còn dây thử lỗi bị bỏ quên.']
            ],
            checks: [
                ['Với NEAR_CM = 20, đặt số đọc lần lượt 19, 20 và 21 cm.', '19 → NEAR, LED đỏ sáng; 20/21 → FAR, LED đỏ tắt.'],
                ['Đổi riêng NEAR_CM thành 30 rồi thử 29, 30, 31 cm.', '29 → NEAR; 30/31 → FAR. Quy tắc đúng biên vẫn nhất quán.'],
                ['Tạo timeout bằng cách ngắt Echo và kéo D10 xuống GND qua 10 kΩ.', 'LED đỏ sáng để báo lỗi; Serial ghi SENSOR_ERROR thay vì NEAR hoặc Distance cm: 0.'],
                ['Phục hồi dây và chạy lại toàn bộ ca ở ngưỡng đã chọn.', 'Các kết quả hợp lệ trở lại; không cần xóa nhánh xử lý lỗi.']
            ],
            troubleshooting: [
                {symptom: 'Serial đúng nhưng LED đỏ không đổi.', fix: 'Stop rồi kiểm tra nhánh D8, cực A/C và điện trở. Đối chiếu LED_PIN với chân đang nối.'},
                {symptom: 'Tại ngưỡng thấy nhãn không như dự đoán.', fix: 'Đọc giá trị cm chương trình thực sự in, không chỉ thanh đặt cảm biến. Mẫu dùng cm nguyên; nếu bạn đổi sang số thực, phải thiết kế lại phép thử sát biên theo độ phân giải mới.'},
                {symptom: 'Sau sửa lỗi, chỉ chạy một ca dễ rồi kết luận xong.', fix: 'Chạy lại cả ca dưới, đúng, trên ngưỡng và ca timeout. Một lần đèn sáng chưa chứng minh toàn bộ quy tắc đúng.'}
            ],
            deliverables: ['ZIP hệ thống cảm biến + LED đỏ.', 'Bảng cm/nhãn/LED của hai ngưỡng 20 và 30.', 'Ca timeout, thao tác phục hồi và kết quả chạy lại.'],
            reflection: 'Khi vật dao động 19 ↔ 20 cm, đèn đổi trạng thái ra sao? Đề xuất cách tránh bật/tắt liên tục quanh một ngưỡng.',
            next: 'Dự án 5 giữ ngưỡng bật 20 cm, thêm ngưỡng tắt 25 cm và LED xanh. Bạn sẽ kiểm tra trạng thái có nhớ, không chỉ một phép if.',
            code: sketch(`${RANGE_READER}
const byte LED_PIN = 8;
const unsigned int NEAR_CM = 20;
void setup() {
  pinMode(TRIG_PIN, OUTPUT);
  pinMode(ECHO_PIN, INPUT);
  pinMode(LED_PIN, OUTPUT);
  digitalWrite(TRIG_PIN, LOW);
  digitalWrite(LED_PIN, LOW);
  Serial.begin(9600);
}
void loop() {
  unsigned int cm = 0;
  if (!readDistance(cm)) {
    digitalWrite(LED_PIN, HIGH);
    Serial.println("SENSOR_ERROR");
  } else {
    const bool near = cm < NEAR_CM;
    digitalWrite(LED_PIN, near ? HIGH : LOW);
    Serial.print("Distance cm: ");
    Serial.print(cm);
    Serial.println(near ? " NEAR" : " FAR");
  }
  delay(200);
}
`)
        }),
        project({
            id: 'p5', lessonId: 'project', title: 'Hoàn thiện cảnh báo hai ngưỡng', difficulty: 'Nâng cao', minutes: 45,
            goal: 'Lắp đủ hai đèn, dùng ngưỡng bật/tắt khác nhau và kiểm thử trạng thái lưu qua vùng giữa lẫn ca lỗi.',
            prerequisites: ['Đã hoàn thành các ca biên và timeout ở dự án 4.', 'Biết biến bool có thể giữ giá trị giữa các vòng loop.'],
            materials: ['Uno + HC-SR04 TRIG D9/ECHO D10', 'LED đỏ D8 + 330 Ω', 'LED xanh D7 + 330 Ω riêng', 'Điện trở 10 kΩ dùng khi kiểm tra Echo mất tín hiệu'],
            steps: [
                ['Tạo bản cuối', 'Stop và Save a copy dự án cảnh báo thành Canh-bao-hai-nguong. Ghi yêu cầu: dưới 20 cm bật cảnh báo, trên 25 cm tắt, từ 20 đến 25 cm giữ trạng thái trước.', 'Bạn có thể giải thích vì sao 22 cm chưa xác định đầu ra nếu chưa biết lịch sử.'],
                ['Hoàn thiện hai nhánh đèn', 'Giữ đỏ D8 → 330 Ω → A đỏ, C đỏ → GND. Thêm hoặc kiểm tra xanh D7 → 330 Ω → A xanh, C xanh → GND. Mỗi LED dùng điện trở riêng; không đổi TRIG D9/ECHO D10.', 'Có đúng hai nhánh LED và bốn dây cảm biến, nhãn chân không trùng chức năng.'],
                ['Đọc hai chế độ thử', 'Mở sketch.ino và thay toàn bộ bằng mã dự án. Để USE_TEST_SEQUENCE = false khi thử cảm biến. true là bộ dữ liệu khai báo trong mã, không phải số đo HC-SR04; nhãn SENSOR và TEST trong Serial giúp phân biệt hai nguồn.', 'Bản chuẩn ban đầu dùng SENSOR, alarm khởi tạo false khi Run.'],
                ['Kiểm tra lắp ráp', 'Run với cảm biến 30 cm: xanh sáng, đỏ tắt. Đặt 19 cm: đỏ sáng, xanh tắt. Sau đó lần lượt đặt 20, 22, 25 rồi 26 cm và ghi trạng thái sau mỗi lần.', 'Từ 19 lên 20/22/25 vẫn ON; tới 26 chuyển OFF.'],
                ['Kiểm tra cùng đầu vào, khác lịch sử', 'Từ trạng thái OFF ở 30 cm, đặt 22 cm và ghi OFF. Đặt 19 để bật, rồi lại 22 và ghi ON. Không Stop giữa chuỗi vì Stop/Run khởi động lại biến.', 'Cùng 22 cm cho hai trạng thái phù hợp hai lịch sử, không phải chương trình ngẫu nhiên.'],
                ['Thử lỗi trên đường tín hiệu', 'Stop, ngắt Echo và kéo D10 xuống GND qua 10 kΩ. Run: đỏ sáng/xanh tắt, Serial báo SENSOR_ERROR; stored=OFF là trạng thái khởi động của lượt mới. Stop và phục hồi Echo. Ca này kiểm tra dây và chính sách lỗi, chưa chứng minh giữ ON từ lượt trước.', 'Bạn không dùng một lần Run mới để kết luận đã giữ biến của lần chạy trước.'],
                ['Thử logic lỗi trong cùng lượt', 'Stop, đổi USE_TEST_SEQUENCE = true rồi Run. Đọc tám hàng lặp lại: 30,19,20,22,ERROR,25,26,22. Ghi rõ đây là dữ liệu thử khai báo. Sau ERROR, stored vẫn ON và ca 25 vẫn ON; ca 26 mới tắt.', 'Đầu ra lỗi đỏ sáng/xanh tắt được tách khỏi biến alarm đang lưu; dòng TEST phân biệt với cảm biến.'],
                ['Phát hiện và sửa một lỗi có chủ đích', 'Giữ ZIP bản đúng. Ở bản sao thử lỗi, thêm alarm = false; trong nhánh inputCm < 0, chạy chuỗi TEST rồi xem ca 25. Ghi khác biệt, xóa dòng lỗi và chạy lại đủ tám ca; không để bản lỗi là bản nộp cuối.', 'Bản lỗi làm ca 25 sau ERROR tắt; bản sửa đưa ca đó về ON.'],
                ['Trở lại hệ thống hoàn chỉnh', 'Đổi USE_TEST_SEQUENCE = false, kiểm tra Echo đã phục hồi rồi Run lại chuỗi cảm biến 30→19→22→26. Đối chiếu cả hai màu và nhãn SENSOR trước khi lưu.', 'Bản cuối dùng số đo cảm biến; không vô tình nộp bộ dữ liệu giả định như hệ thống đo.'],
                ['Lưu bản có thể trình diễn lại', 'Save và xuất ZIP. Thêm ZIP, ảnh toàn mạch, bảng ca SENSOR, bảng TEST và bản ghi lỗi/sửa vào ST-Robot. Ghi thứ tự thao tác để người khác mở lại dự án và chạy cùng các ca mà không cần bạn giải thích miệng.', 'Bản lưu có mã, sơ đồ, chế độ cuối false và quy trình kiểm thử tái hiện được.']
            ],
            checks: [
                ['Chế độ SENSOR: bắt đầu 30 cm rồi 19→20→22→25→26 cm, không Stop giữa chuỗi.', 'OFF→ON→ON→ON→ON→OFF; OFF là xanh sáng, ON là đỏ sáng.'],
                ['Chế độ SENSOR: 30→22 cm, sau đó 19→22 cm.', '22 từ OFF giữ OFF; 22 sau 19 giữ ON.'],
                ['Chế độ TEST: chạy tám mẫu 30,19,20,22,-1,25,26,22.', 'Biến lưu lần lượt OFF,ON,ON,ON,ON,ON,OFF,OFF; -1 báo SENSOR_ERROR và đầu ra đỏ sáng.'],
                ['Trong bản sao thử lỗi, đặt alarm=false ở nhánh lỗi, rồi chạy TEST; sau đó xóa dòng đó.', 'Bản lỗi thất bại tại 25 sau ERROR; bản sửa phải chạy lại và đạt đủ tám ca.'],
                ['Chuyển lại false, phục hồi Echo và chạy với cảm biến.', 'Serial mang nhãn SENSOR; hệ thống đáp ứng đầu vào cảm biến chứ không chạy mảng TEST.']
            ],
            troubleshooting: [
                {symptom: '22 cm lúc sáng, lúc tắt nên tưởng là lỗi.', fix: 'Đọc trạng thái trước đó. Vùng 20..25 cm được thiết kế để giữ trạng thái; chỉ so hai lượt khi cùng lịch sử đầu vào.'},
                {symptom: 'Nhấp cảm biến nhưng số trong Serial vẫn chạy theo danh sách.', fix: 'USE_TEST_SEQUENCE đang true. Stop, đổi về false và Run lại; giữ bảng TEST riêng khỏi số đo SENSOR.'},
                {symptom: 'Sau thử dây lỗi, chương trình luôn báo SENSOR_ERROR.', fix: 'Stop rồi nối lại Echo → D10, bỏ nhánh kéo D10 xuống GND và kiểm tra 5V/GND. Chạy lại cả chuỗi hợp lệ.'},
                {symptom: 'Đã Stop/Run nhưng muốn giữ trạng thái ON cũ.', fix: 'Run mới khởi tạo alarm=false theo thiết kế. Muốn chứng minh giữ biến qua lỗi trong cùng phiên, dùng chuỗi TEST có đánh dấu nguồn dữ liệu.'}
            ],
            deliverables: ['ZIP cuối cùng: đủ mã, sơ đồ và USE_TEST_SEQUENCE = false.', 'Bảng ca cảm biến và bảng dữ liệu thử được ghi riêng.', 'Một lỗi tái hiện được, cách sửa và kết quả chạy lại.', 'Hướng dẫn mở lại, đặt đầu vào và đọc hai LED/Serial.'],
            reflection: 'Giải thích khác nhau giữa trạng thái được nhớ, tín hiệu LED khi lỗi và trạng thái sau khởi động lại. Hai ngưỡng giúp gì, và chưa giải quyết được loại lỗi nào?',
            next: 'Tự trình diễn trọn quy trình: mở bản đã lưu, kiểm tra dây, chạy ca thường, ca biên, ca lỗi và phục hồi. Khi thay thuật toán, chạy lại bộ ca này trước khi công nhận bản mới.',
            code: sketch(`${RANGE_READER}
const byte RED_PIN = 8;
const byte GREEN_PIN = 7;
const bool USE_TEST_SEQUENCE = false;
const int TEST_CM[] = {30, 19, 20, 22, -1, 25, 26, 22};
byte testIndex = 0;
bool alarm = false;

void setup() {
  pinMode(TRIG_PIN, OUTPUT);
  pinMode(ECHO_PIN, INPUT);
  pinMode(RED_PIN, OUTPUT);
  pinMode(GREEN_PIN, OUTPUT);
  digitalWrite(TRIG_PIN, LOW);
  digitalWrite(RED_PIN, LOW);
  digitalWrite(GREEN_PIN, HIGH);
  Serial.begin(9600);
}
void loop() {
  int inputCm = -1;
  if (USE_TEST_SEQUENCE) {
    if (testIndex == 0) alarm = false;
    inputCm = TEST_CM[testIndex];
    testIndex = (testIndex + 1) % (sizeof(TEST_CM) / sizeof(TEST_CM[0]));
    Serial.print("TEST ");
  } else {
    unsigned int measuredCm = 0;
    if (readDistance(measuredCm)) inputCm = measuredCm;
    Serial.print("SENSOR ");
  }
  if (inputCm < 0) {
    // Signal an error without overwriting the remembered alarm state.
    digitalWrite(RED_PIN, HIGH);
    digitalWrite(GREEN_PIN, LOW);
    Serial.print("SENSOR_ERROR; stored=");
    Serial.println(alarm ? "ON" : "OFF");
  } else {
    if (inputCm < 20) alarm = true;
    else if (inputCm > 25) alarm = false;
    digitalWrite(RED_PIN, alarm ? HIGH : LOW);
    digitalWrite(GREEN_PIN, alarm ? LOW : HIGH);
    Serial.print("cm=");
    Serial.print(inputCm);
    Serial.println(alarm ? " ON" : " OFF");
  }
  delay(USE_TEST_SEQUENCE ? 1200 : 200);
}
`)
        })
    ]
};

const AVR = {
    title: 'AVR8js · Năm bài lập trình với LED',
    intro: 'Cấu hình AVR8js đang dùng có Arduino và LED hiển thị sẵn. Chuỗi này dạy nạp chương trình, thiết kế nhịp, mã hóa dữ liệu, kiểm thử nhánh và biến nhớ. Bạn không lắp thêm linh kiện ở đây; các giá trị Echo và khoảng cách dùng để thử là dữ liệu đã khai báo trong sketch. Chuyển Wokwi khi cần lắp HC-SR04 và dây nối trong mô phỏng.',
    projects: [
        project({
            id: 'p1', lessonId: 'led', title: 'Nạp chương trình và kiểm tra LED tích hợp', difficulty: 'Cơ bản', minutes: 15,
            goal: 'Thay được toàn bộ sketch, chạy lại từ đầu và phân biệt trạng thái HIGH/LOW của LED tích hợp.',
            prerequisites: ['Biết mở AVR8js và tìm vùng mã Arduino C++.'],
            materials: ['Editor AVR8js trong khung', 'LED tích hợp tương ứng LED_BUILTIN, chân 13', 'Bảng ghi sáng/tắt'],
            steps: [
                ['Xác định đúng công cụ', 'Chọn AVR8js · Arduino LED, tìm vùng sketch và nút Run/Stop. Đọc lưu ý rằng bảng LED hiện có không phải sơ đồ để thêm HC-SR04 hoặc điện trở.', 'Bạn biết đang sửa chương trình cho LED đã có, không tìm nút thêm cảm biến.'],
                ['Giữ bản đang có', 'Nếu vùng mã có bài riêng, sao chép toàn bộ vào tệp .ino hoặc Bản sao mã nguồn trong phần Lưu bài thực hành trước khi thay. Stop chương trình đang chạy.', 'Bản cũ đã được giữ; mô phỏng dừng trước khi đổi mã.'],
                ['Thay toàn bộ sketch', 'Chọn toàn bộ mã trong editor rồi dán mẫu của dự án. Không chỉ dán thêm một setup/loop mới bên dưới mã cũ. Tìm pinMode(LED_BUILTIN, OUTPUT).', 'Sketch chỉ có một setup và một loop.'],
                ['Dự đoán một chu kỳ', 'Ghi bốn lệnh trong loop theo thứ tự: HIGH, chờ 500 ms, LOW, chờ 500 ms. Tính tổng một chu kỳ và vẽ một đoạn thời gian sáng/tắt đơn giản.', 'Chu kỳ đặt trong mã là 1000 ms; thời gian sáng và tắt bằng nhau.'],
                ['Chạy và quan sát', 'Run, tìm LED tích hợp/chân 13 đang đổi trạng thái. Quan sát ít nhất năm chu kỳ. Tốc độ theo đồng hồ thật có thể chậm khi máy yếu; ghi rõ quan sát đó thay vì sửa thời gian đặt trong mã.', 'LED có hai trạng thái lặp lại, không chỉ đứng sáng hoặc đứng tắt.'],
                ['Chủ đích tạo một lỗi', 'Stop, đổi riêng lệnh digitalWrite thứ hai từ LOW thành HIGH. Run lại để kiểm tra đèn không còn pha tắt sau khi được bật. Sau đó Stop và khôi phục LOW.', 'Bạn tái hiện được lỗi và xác nhận bản sửa trở lại nhấp nháy.'],
                ['Kiểm tra khởi động lại', 'Run lại bản đúng từ đầu. Theo dõi ít nhất năm chu kỳ và đối chiếu với bảng dự đoán; không dùng ánh sáng hình vẽ để kết luận dòng điện qua LED.', 'Khởi động mới vẫn có cùng trình tự HIGH/LOW.'],
                ['Lưu sketch đã chạy', 'Sao chép mã thực sự đang trong AVR8js vào Bản sao mã nguồn, hoặc lưu thành .ino rồi thêm tệp bài làm. Ghi lỗi HIGH/HIGH và cách sửa, bấm Lưu bài thực hành, chờ đồng bộ.', 'Bản lưu là mã đã chạy, không chỉ mã mẫu chưa được thay trong editor.']
            ],
            checks: [
                ['Run bản HIGH/500/LOW/500.', 'LED tích hợp nhấp nháy với hai pha bằng nhau; chu kỳ chương trình 1000 ms.'],
                ['Đổi riêng LOW thành HIGH ở lệnh tắt.', 'Sau khi bật, LED giữ sáng; các delay không tự làm đèn tắt.'],
                ['Khôi phục LOW, Stop/Run lại.', 'Nhịp nháy trở lại; chương trình chỉ có một setup và một loop.']
            ],
            troubleshooting: [
                {symptom: 'Lỗi redefinition of setup hoặc loop.', fix: 'Bạn đã dán thêm vào sketch cũ. Chọn toàn bộ vùng mã, thay bằng đúng một bản chương trình.'},
                {symptom: 'Không thấy mã vừa sửa có tác dụng.', fix: 'Stop và Run lại sau khi sửa. Kiểm tra bạn sửa vùng editor AVR8js, không chỉ ô Bản sao mã nguồn của ST-Robot.'},
                {symptom: 'Muốn đổi điện trở hoặc lắp dây trong khung này.', fix: 'Bài này dùng cấu hình LED cố định. Chọn Wokwi hoặc CircuitJS nếu mục tiêu là lắp mạch.'}
            ],
            deliverables: ['Sketch .ino hoặc bản sao mã đã chạy.', 'Dòng thời gian 500/500 ms.', 'Mô tả lỗi HIGH/HIGH và kết quả sau sửa.'],
            reflection: 'delay(500) có tự đổi trạng thái LED không? Lệnh nào thực sự đổi đầu ra?',
            next: 'Dự án 2 tách thời gian sáng/tắt thành hai tham số và so tần số với tỷ lệ bật.',
            code: sketch(`void setup() {
  pinMode(LED_BUILTIN, OUTPUT);
}
void loop() {
  digitalWrite(LED_BUILTIN, HIGH);
  delay(500);
  digitalWrite(LED_BUILTIN, LOW);
  delay(500);
}
`)
        }),
        project({
            id: 'p2', lessonId: 'timing', title: 'Thiết kế ba nhịp LED có kiểm chứng', difficulty: 'Cơ bản', minutes: 20,
            goal: 'Tính và kiểm tra riêng chu kỳ, tần số và tỷ lệ bật; mỗi lần chỉ đổi một bộ tham số đã ghi trước.',
            prerequisites: ['Đã thay sketch và phục hồi lỗi HIGH/LOW ở dự án 1.'],
            materials: ['AVR8js Arduino LED', 'Ba hàng bảng ON_MS/OFF_MS/T/f/D', 'Sketch .ino của từng phiên bản hoặc bản ghi thay đổi'],
            steps: [
                ['Mở bản mới', 'Giữ sketch dự án 1 trong tài khoản. Stop, thay toàn bộ vùng mã bằng mẫu có ON_MS và OFF_MS của dự án 2.', 'Bạn chỉ sửa hai hằng số ở đầu sketch khi thử nhịp.'],
                ['Tính trước khi chạy', 'Với ON_MS=200 và OFF_MS=800, tính T=200+800=1000 ms, f=1000/T=1 Hz, D=200/1000=20%. Ghi cả đơn vị ms, Hz và %. ', 'Ba đại lượng có đủ tên, số và đơn vị; không gọi 20% là tần số.'],
                ['Kiểm tra nhịp đầu', 'Run và quan sát ít nhất năm chu kỳ. Đèn sáng ngắn, tắt dài. Nếu trang có chỉ số thời gian mô phỏng, dùng chỉ số đó để đối chiếu; thời gian đồng hồ thật chỉ là tham khảo khi máy chạy chậm.', 'Pha sáng ngắn hơn pha tắt, phù hợp tỷ lệ 20/80.'],
                ['Thử cùng chu kỳ, khác tỷ lệ bật', 'Stop, đổi cặp số thành 250/750. Tính lại T=1000 ms, f=1 Hz, D=25% rồi Run. Giữ nguyên toàn bộ các lệnh khác.', 'Chu kỳ chương trình không đổi; phần thời gian sáng tăng từ 20% lên 25%.'],
                ['Thử cùng tỷ lệ bật, khác nhịp', 'Stop, đổi cặp số thành 125/375. Tính T=500 ms, f=2 Hz, D=25% rồi Run. So với bản 250/750, trong cùng thời gian mô phỏng có nhiều chu kỳ gấp đôi.', 'Tỷ lệ bật giữ 25% nhưng nhịp nhanh hơn; hai khái niệm không bị lẫn.'],
                ['Kiểm tra một dự đoán sai', 'Tự ghi nhận định “cùng 25% thì nháy cùng tốc độ”, rồi dùng hai cặp 250/750 và 125/375 để bác bỏ bằng T, f và quan sát. Không cần tạo lỗi nối dây.', 'Bạn chỉ rõ dữ liệu nào làm nhận định sai.'],
                ['Trở lại bản muốn giữ', 'Chọn một cặp số, Stop/Run lại và kiểm tra mã thực tế trùng hàng đã chọn trong bảng. Nếu lưu nhiều phiên bản, dùng tên khác nhau thay vì ghi đè lẫn lộn.', 'Tên bản lưu và ON_MS/OFF_MS không mâu thuẫn.'],
                ['Lưu và rút kết luận', 'Giữ sketch, bảng đủ ba hàng và một câu kết luận về T/f/D trong phần Lưu bài thực hành. Chờ trạng thái đồng bộ trước khi chuyển thiết bị.', 'Người mở bản lưu biết phải chạy bộ tham số nào và mong đợi nhịp gì.']
            ],
            checks: [
                ['200/800 ms.', 'T=1000 ms, f=1 Hz, D=20%; sáng ngắn hơn tắt.'],
                ['250/750 ms.', 'T=1000 ms, f=1 Hz, D=25%; cùng chu kỳ với bản đầu, phần sáng dài hơn.'],
                ['125/375 ms.', 'T=500 ms, f=2 Hz, D=25%; cùng tỷ lệ bật với bản hai nhưng tần số gấp đôi.']
            ],
            troubleshooting: [
                {symptom: 'Viết f=1/T nhưng thay T=1000 rồi kết luận 0,001 Hz.', fix: 'Nếu T đang tính bằng ms thì f=1000/T. Hoặc đổi 1000 ms thành 1 s trước khi dùng f=1/T.'},
                {symptom: 'Nhìn một ảnh LED để so 20% với 25%.', fix: 'Một khung hình không cho tỷ lệ bật. Dùng bảng thời gian và theo dõi nhiều chu kỳ.'},
                {symptom: 'Run lại nhưng ON_MS vẫn là giá trị cũ.', fix: 'Đối chiếu trực tiếp vùng mã AVR8js; ô bản sao trong ST-Robot không tự nạp vào editor.'}
            ],
            deliverables: ['Bảng ba cặp thời gian/T/f/D.', 'Sketch có tên phiên bản rõ.', 'Một nhận định sai được sửa bằng số liệu.'],
            reflection: 'Muốn tăng tốc nháy gấp đôi nhưng giữ tỷ lệ bật, cần thay ON_MS và OFF_MS theo quy tắc nào?',
            next: 'Dự án 3 dùng nhịp dài/ngắn như một cách hiển thị dữ liệu, rồi bổ sung ký hiệu lỗi riêng.',
            code: sketch(`const unsigned long ON_MS = 200;
const unsigned long OFF_MS = 800;
void setup() {
  pinMode(LED_BUILTIN, OUTPUT);
}
void loop() {
  digitalWrite(LED_BUILTIN, HIGH);
  delay(ON_MS);
  digitalWrite(LED_BUILTIN, LOW);
  delay(OFF_MS);
}
`)
        }),
        project({
            id: 'p3', lessonId: 'distance', title: 'Mã hóa dữ liệu Echo giả định bằng xung LED', difficulty: 'Trung bình', minutes: 25,
            goal: 'Tính khoảng cách từ dữ liệu khứ hồi và dùng mẫu xung riêng để phân biệt dữ liệu hợp lệ với lỗi.',
            prerequisites: ['Phân biệt được pha sáng dài 500 ms và ngắn 100 ms.', 'Biết đọc một mảng số trong Arduino C++.'],
            materials: ['AVR8js LED tích hợp', 'Dữ liệu echoUs = {1000, 2000, 0} trong sketch', 'Bảng Echo/đường khứ hồi/khoảng cách/xung'],
            steps: [
                ['Xác định nguồn dữ liệu', 'Stop rồi nạp mẫu dự án 3. Tìm echoUs={1000,2000,0}. Đây là số khai báo trong sketch; mã không đọc chân Echo, không gọi pulseIn và không có HC-SR04 đang đo.', 'Bảng ghi của bạn mang nhãn dữ liệu thử giả định.'],
                ['Tính hai mẫu hợp lệ', 'Dùng d=t×0,034/2: 1000 µs cho 17 cm, 2000 µs cho 34 cm. Ghi rõ chia hai vì thời gian gồm đường đi và về.', 'Không ghi nhầm 34/68 cm là khoảng cách một chiều.'],
                ['Đọc quy tắc hiển thị', 'Một nhóm 17 cm được biểu diễn bằng một xung sáng 500 ms. Sau mỗi xung có 200 ms tắt. Mẫu t=0 không đi vào công thức mà phát ba xung ngắn 100 ms để báo lỗi.', 'Bạn phân biệt ba xung ngắn báo lỗi với ba xung dài biểu diễn 51 cm.'],
                ['Đánh dấu vị trí mỗi mẫu', 'Mỗi dữ liệu bắt đầu sau khoảng tắt 2 giây. Lập trước bảng hàng 1/2/3 theo thứ tự mảng để không dùng số nháy của hai mẫu cộng chung.', 'Bảng có ba hàng và khoảng nghỉ tách nhóm.'],
                ['Chạy bộ cơ bản', 'Run từ đầu, quan sát hai lượt toàn bộ mảng. Đếm lần lượt một xung dài, hai xung dài, ba xung ngắn. Đối chiếu với bảng tính, không gán ký hiệu lỗi thành 0 cm.', 'Cả hai lượt có cùng thứ tự và cùng loại xung.'],
                ['Thay một đầu vào', 'Stop, đổi riêng phần tử 2000 thành 3000. Tính 51 cm, dự đoán ba xung dài rồi Run lại. Phần tử 0 vẫn phải phát ba xung ngắn.', 'Cùng số lượng ba xung nhưng độ dài phân biệt dữ liệu 51 cm với lỗi.'],
                ['Kiểm tra nhánh xử lý lỗi', 'Đọc điều kiện t==0 trước phần tính khoảng cách. Giải thích vì sao bỏ nhánh đó có thể làm lỗi biến thành không có xung; không cần giả vờ rút một cảm biến không có trên lab này.', 'Bạn chỉ được nhánh lỗi và tác động của nó lên đầu ra.'],
                ['Lưu bộ thử', 'Giữ sketch bản 1000/3000/0, bảng tính và ký hiệu xung. Trong ghi chú, nêu rõ AVR8js kiểm thử số và logic; nếu muốn lắp cảm biến, thực hiện dự án Wokwi tương ứng.', 'Bài lưu không gọi các số trong mảng là số đo vật thật.']
            ],
            checks: [
                ['Dữ liệu 1000 µs.', 'Tính d=17 cm; LED phát một xung dài 500 ms sau khoảng nghỉ.'],
                ['Dữ liệu 2000 µs, rồi thay thành 3000 µs.', '34 cm cho hai xung dài; 51 cm cho ba xung dài.'],
                ['Dữ liệu 0 µs.', 'LED phát ba xung ngắn 100 ms; được ghi là lỗi, không phải khoảng cách bằng 0.']
            ],
            troubleshooting: [
                {symptom: 'Không phân biệt 51 cm với lỗi vì đều có ba xung.', fix: 'So độ dài: dữ liệu dùng 500 ms sáng, lỗi dùng 100 ms. Quan sát trọn nhóm sau khoảng nghỉ 2 giây.'},
                {symptom: 'Tính ra 34 cm cho 1000 µs.', fix: 'Bạn mới tính tổng đường khứ hồi. Chia hai để lấy khoảng cách một chiều.'},
                {symptom: 'Tìm cách kéo cảm biến trên sơ đồ AVR8js.', fix: 'Cấu hình này chỉ kiểm thử LED và số đã khai báo. Chuyển Wokwi nếu muốn lắp và tương tác HC-SR04.'}
            ],
            deliverables: ['Sketch với dữ liệu đầu vào được ghi rõ.', 'Bảng t/d/số xung/loại xung.', 'Giải thích nhánh t==0 và giới hạn của phép thử.'],
            reflection: 'Nếu chỉ dùng số lượng xung mà bỏ độ dài, bộ hiển thị sẽ gây nhầm lẫn ở trường hợp nào?',
            next: 'Dự án 4 chuyển từ biểu diễn số sang quyết định: gần, xa và lỗi phải là ba trường hợp được kiểm thử riêng.',
            code: sketch(`// Declared test data; no sensor is connected or read.
const unsigned long echoUs[] = {1000, 2000, 0};
void flash(unsigned long onMs) {
  digitalWrite(LED_BUILTIN, HIGH);
  delay(onMs);
  digitalWrite(LED_BUILTIN, LOW);
  delay(200);
}
void setup() {
  pinMode(LED_BUILTIN, OUTPUT);
  digitalWrite(LED_BUILTIN, LOW);
}
void loop() {
  for (byte i = 0; i < sizeof(echoUs) / sizeof(echoUs[0]); ++i) {
    digitalWrite(LED_BUILTIN, LOW);
    delay(2000);
    const unsigned long t = echoUs[i];
    if (t == 0) {
      for (byte n = 0; n < 3; ++n) flash(100);
    } else {
      const float cm = t * 0.034f / 2.0f;
      const int groups = (int)(cm / 17.0f + 0.5f);
      for (int n = 0; n < groups; ++n) flash(500);
    }
  }
}
`)
        }),
        project({
            id: 'p4', lessonId: 'alarm', title: 'Kiểm thử cảnh báo tại đúng biên', difficulty: 'Trung bình', minutes: 25,
            goal: 'Lập bảng quyết định và chứng minh khác biệt giữa < và <= bằng một ca nằm đúng ngưỡng.',
            prerequisites: ['Đã biết dùng khoảng nghỉ để nhận diện từng mẫu dữ liệu.', 'Biết -1 trong bộ thử là ký hiệu lỗi do người viết chọn.'],
            materials: ['AVR8js Arduino LED', 'Mảng samples={19,20,21,-1}', 'Bảng mẫu/điều kiện/kết quả mong đợi/LED quan sát'],
            steps: [
                ['Nạp bộ thử có thứ tự', 'Giữ bản Echo, Stop và thay toàn bộ sketch bằng mẫu ngưỡng. Đọc samples={19,20,21,-1}; đây là dữ liệu cm giả định, không có cảm biến đọc trực tiếp.', 'Bảng đầu vào có đúng bốn mẫu theo thứ tự.'],
                ['Lập bảng trước khi Run', 'Với cm < 20, ghi 19 → gần/LED sáng, 20 → xa/tắt, 21 → xa/tắt. Mẫu -1 đi vào nhánh lỗi trước phép so ngưỡng và nháy nhanh ba lần.', 'Ca đúng 20 được ghi riêng, không bỏ qua vì tưởng giống 21.'],
                ['Hiểu cách chia lượt', 'Mỗi mẫu có khoảng tắt 1 giây, sau đó cửa sổ quan sát khoảng 3 giây. Mẫu hợp lệ giữ đèn sáng hoặc tắt; mẫu lỗi có ba chớp nhanh rồi tắt cho hết cửa sổ.', 'Bạn biết hai cửa sổ tắt của 20 và 21 vẫn là hai ca khác nhau trong bảng.'],
                ['Chạy đủ bốn ca', 'Run từ đầu và theo dõi thứ tự 19,20,21,-1. Ghi từng hàng ngay trong lượt đầu, rồi theo dõi lượt thứ hai để xác nhận lặp lại.', 'Không kết luận chỉ từ lần LED sáng đầu tiên.'],
                ['Thay dấu so sánh', 'Stop, đổi duy nhất cm < 20 trong lệnh quyết định LED thành cm <= 20. Không đổi cm < 0 của nhánh lỗi. Viết dự đoán mới cho ca 20 trước khi Run.', 'Mẫu -1 vẫn được xử lý lỗi; chỉ ca 20 thay từ tắt sang sáng.'],
                ['Chạy lại và tìm khác biệt', 'Run bộ bốn mẫu với dấu <=. So hai bảng theo từng hàng: 19 không đổi, 20 đổi, 21 không đổi, lỗi không đổi. Giữ cả hai bảng để chứng minh tác động của một sửa đổi nhỏ.', 'Bạn khoanh được đúng một ca hợp lệ thay đổi bởi dấu bằng.'],
                ['Phục hồi yêu cầu ban đầu', 'Stop, đưa điều kiện về < 20 và chạy lại cả bốn mẫu. Nếu sản phẩm yêu cầu <= thì ghi rõ đó là yêu cầu khác; không để mã và mô tả mâu thuẫn.', 'Bản cuối khớp quy tắc đã công bố.'],
                ['Lưu bộ kiểm thử', 'Lưu sketch, hai bảng < và <=, cùng mô tả nhịp lỗi. Ghi rõ đây là kiểm thử logic bằng mảng, không phải quá trình lắp hoặc đo HC-SR04.', 'Người khác có thể chạy lại và nhận diện đủ bốn cửa sổ.']
            ],
            checks: [
                ['Chạy điều kiện < 20 với 19/20/21.', '19 sáng; 20 và 21 tắt trong cửa sổ của từng mẫu.'],
                ['Đổi riêng điều kiện hợp lệ thành <= 20.', 'Chỉ ca 20 đổi sang sáng; 19 và 21 giữ kết quả cũ.'],
                ['Theo dõi mẫu -1 với cả hai dấu so sánh.', 'Vẫn ba chớp nhanh báo lỗi; -1 không được coi là một khoảng cách gần hợp lệ.'],
                ['Khôi phục < 20, Run lại.', 'Bộ bốn ca trở lại đúng bảng gốc.']
            ],
            troubleshooting: [
                {symptom: '20 và 21 cùng tắt nên không biết đang ở ca nào.', fix: 'Theo dõi thứ tự từ khi Run và các cửa sổ có khoảng nghỉ 1 giây. Ghi chỉ số mẫu, không chỉ một ảnh đèn.'},
                {symptom: 'Sau sửa, -1 bị coi là gần.', fix: 'Bạn đã bỏ hoặc đổi sai nhánh cm < 0. Khôi phục nhánh lỗi trước khi so ngưỡng.'},
                {symptom: 'Kết luận cả chương trình đúng vì ca 19 sáng.', fix: 'Ca đúng biên 20 và ca lỗi -1 mới phân biệt được những cách viết dễ sai. Chạy đủ bộ thay vì chọn một ca thuận lợi.'}
            ],
            deliverables: ['Sketch cuối có yêu cầu ngưỡng rõ ràng.', 'Hai bảng kết quả < và <=.', 'Mẫu lỗi được ghi tách khỏi gần/xa.'],
            reflection: 'Bộ thử chỉ có 10 và 30 cm có phát hiện được lỗi đổi < thành <= không? Vì sao cần ca đúng biên?',
            next: 'Dự án 5 thêm biến nhớ. Kết quả khi đó phụ thuộc cả giá trị hiện tại lẫn chuỗi đầu vào trước nó.',
            code: sketch(`// Declared data in cm. -1 denotes an invalid sample.
const int samples[] = {19, 20, 21, -1};
void setup() {
  pinMode(LED_BUILTIN, OUTPUT);
  digitalWrite(LED_BUILTIN, LOW);
}
void loop() {
  for (byte i = 0; i < sizeof(samples) / sizeof(samples[0]); ++i) {
    digitalWrite(LED_BUILTIN, LOW);
    delay(1000);
    const int cm = samples[i];
    if (cm < 0) {
      for (byte n = 0; n < 3; ++n) {
        digitalWrite(LED_BUILTIN, HIGH); delay(100);
        digitalWrite(LED_BUILTIN, LOW); delay(100);
      }
      delay(2400);
    } else {
      digitalWrite(LED_BUILTIN, cm < 20 ? HIGH : LOW);
      delay(3000);
    }
  }
}
`)
        }),
        project({
            id: 'p5', lessonId: 'project', title: 'Kiểm thử bộ điều khiển có nhớ trạng thái', difficulty: 'Nâng cao', minutes: 35,
            goal: 'Theo dõi trạng thái trước/sau, giữ nó trong vùng hai ngưỡng và phát hiện lỗi làm mất trạng thái khi dữ liệu không hợp lệ.',
            prerequisites: ['Đã hoàn thành bảng ca biên ở dự án 4.', 'Biết bool alarm khác với lệnh bật/tắt LED tức thời.'],
            materials: ['AVR8js Arduino LED', 'Bộ dữ liệu 30,19,20,22,-1,25,26,22', 'Bảng chỉ số/mẫu/trạng thái trước/trạng thái sau/đầu ra LED'],
            steps: [
                ['Đọc yêu cầu có lịch sử', 'Stop và nạp mẫu dự án 5. Bật alarm khi cm < 20, tắt khi cm > 25, giữ khi 20 ≤ cm ≤ 25. Lỗi -1 không thay biến alarm nhưng dùng mẫu LED báo lỗi riêng.', 'Bạn tách được quy tắc cập nhật biến khỏi cách hiển thị lỗi.'],
                ['Viết bảng trạng thái', 'Bắt đầu alarm=OFF và đi theo mảng 30,19,20,22,-1,25,26,22. Ghi trạng thái sau từng mẫu: OFF,ON,ON,ON,ON,ON,OFF,OFF.', 'Ca lỗi giữ ON; ca 25 sau lỗi vẫn ON; ca 26 mới chuyển OFF.'],
                ['Nhận diện đầu và cuối lượt', 'Mỗi mẫu bắt đầu bằng khoảng tắt 1 giây rồi có cửa sổ 3 giây. Cuối toàn bộ tám mẫu, LED tắt 4 giây. Đầu lượt mới đặt alarm=false để thử lại từ OFF.', 'Bạn không dùng khoảng tắt phân cách làm bằng chứng rằng biến alarm đã bị xóa.'],
                ['Chạy và đối chiếu', 'Run từ đầu, theo dõi đủ tám cửa sổ. Mẫu -1 có ba chớp nhanh rồi LED sáng; trạng thái giữ ON được kiểm tra thêm qua ca 25 ngay sau nó.', 'Ca 25 vẫn sáng sau mẫu lỗi; toàn bộ thứ tự khớp bảng dự đoán.'],
                ['Thử cùng số, khác lịch sử', 'Quan sát 22 ở vị trí thứ tư sau 19: đèn sáng. Quan sát 22 cuối chuỗi sau 26: đèn tắt. Đây là hai ca khác nhau dù giá trị hiện tại cùng 22.', 'Bạn giải thích bằng trạng thái trước, không gọi là lỗi ngẫu nhiên.'],
                ['Tạo lỗi làm mất trạng thái', 'Giữ bản đúng. Stop, thêm alarm = false; ngay đầu nhánh cm < 0. Run lại đủ chuỗi; chú ý mẫu 25 sau lỗi thay vì chỉ nhìn các chớp báo lỗi.', 'Bản lỗi làm ca 25 tắt vì alarm đã bị xóa; quy tắc giữ trạng thái thất bại.'],
                ['Sửa và kiểm tra hồi quy', 'Stop, xóa dòng lỗi vừa thêm rồi Run lại cả tám ca. Xác nhận ca 25 trở lại sáng và ca 26 vẫn tắt; không chỉ chạy lại một mẫu 25 riêng lẻ.', 'Bản sửa đạt cả ca từng lỗi lẫn các ca đã đúng trước đó.'],
                ['Thử trạng thái đầu mới', 'Trong bản sao khác, đổi phần tử đầu từ 30 thành 22. Run từ đầu: 22 đầu lượt phải OFF vì chưa có mẫu dưới 20. So với 22 sau 19 để củng cố vai trò lịch sử.', '22 từ khởi động OFF không tự bật chỉ vì nằm trong vùng 20..25.'],
                ['Lưu bản trình diễn', 'Lưu sketch đúng, bảng tám ca, một bản ghi lỗi/sửa và kết quả thử 22 đầu lượt. Ghi rõ đầu vào là mảng giả định; không trình bày như phép thử cảm biến vật lý.', 'Người mở bài biết cách nhận diện lượt, ca lỗi và tiêu chí đúng/sai.']
            ],
            checks: [
                ['Chạy chuỗi gốc 30,19,20,22,-1,25,26,22 từ OFF.', 'Biến sau từng mẫu: OFF,ON,ON,ON,ON,ON,OFF,OFF; ca lỗi dùng nhịp báo riêng.'],
                ['So hai lần 22 trong chuỗi.', '22 sau 19 giữ ON; 22 sau 26 giữ OFF.'],
                ['Thêm alarm=false trong nhánh lỗi ở bản sao thử, rồi sửa lại.', 'Bản lỗi làm 25 sau -1 tắt; bản sửa đưa 25 về sáng và vẫn tắt tại 26.'],
                ['Đổi riêng phần tử đầu thành 22 rồi Run mới.', 'Mẫu 22 đầu lượt giữ OFF; không dùng trạng thái của lượt trước.']
            ],
            troubleshooting: [
                {symptom: 'Khoảng tắt 1 giây bị ghi là trạng thái OFF của thuật toán.', fix: 'Đó là dấu phân cách hiển thị; đọc trạng thái trong cửa sổ dữ liệu. Dùng bảng biến trước/sau để tách hai khái niệm.'},
                {symptom: 'Mẫu lỗi nhìn giống cảnh báo ON.', fix: 'Lỗi có ba chớp nhanh trước pha sáng; quan trọng hơn, ca 25 sau lỗi kiểm tra biến nhớ còn ON hay đã bị xóa.'},
                {symptom: 'Stop/Run làm mất ON nên tưởng phần giữ trạng thái sai.', fix: 'Khởi động mới và đầu mỗi lượt thử đều đặt alarm=false. Chỉ đánh giá giữ trạng thái giữa các mẫu trong cùng một lượt.'},
                {symptom: 'Muốn chứng minh thuật toán chống mọi nhiễu cảm biến.', fix: 'Bộ thử này chỉ kiểm chứng quy tắc với các số được khai báo. Muốn khảo sát tín hiệu cảm biến và lắp mạch, làm dự án Wokwi; vẫn phải ghi giới hạn mô phỏng.'}
            ],
            deliverables: ['Sketch đúng, không còn dòng lỗi có chủ đích.', 'Bảng trạng thái tám ca và hai lịch sử của 22.', 'Bản ghi lỗi/sửa/kiểm tra lại.', 'Một kết luận nêu được điều đã kiểm chứng và giới hạn dữ liệu giả định.'],
            reflection: 'Vì sao chỉ quan sát đèn sáng ở mẫu lỗi chưa đủ chứng minh biến alarm được giữ? Ca nào sau đó giúp phát hiện việc xóa nhầm biến?',
            next: 'Dùng bộ tám ca làm kiểm thử hồi quy cho mọi lần sửa. Sau đó chuyển Wokwi để ghép thuật toán với cảm biến và hai LED; không bỏ bước kiểm thử logic đã làm được ở đây.',
            code: sketch(`// Declared test samples, not measurements from a sensor.
const int samples[] = {30, 19, 20, 22, -1, 25, 26, 22};
bool alarm = false;
void setup() {
  pinMode(LED_BUILTIN, OUTPUT);
  digitalWrite(LED_BUILTIN, LOW);
}
void loop() {
  alarm = false;
  for (byte i = 0; i < sizeof(samples) / sizeof(samples[0]); ++i) {
    digitalWrite(LED_BUILTIN, LOW);
    delay(1000);
    const int cm = samples[i];
    if (cm < 0) {
      // Error indication must not overwrite the remembered alarm state.
      for (byte n = 0; n < 3; ++n) {
        digitalWrite(LED_BUILTIN, HIGH); delay(100);
        digitalWrite(LED_BUILTIN, LOW); delay(100);
      }
      digitalWrite(LED_BUILTIN, HIGH); delay(2400);
    } else {
      if (cm < 20) alarm = true;
      else if (cm > 25) alarm = false;
      digitalWrite(LED_BUILTIN, alarm ? HIGH : LOW);
      delay(3000);
    }
  }
  digitalWrite(LED_BUILTIN, LOW);
  delay(4000);
}
`)
        })
    ]
};

export function getArduinoPath(platformKey) {
    return platformKey === 'wokwi' ? WOKWI : platformKey === 'avr' ? AVR : null;
}
