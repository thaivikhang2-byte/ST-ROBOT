const int led1 = 7;
const int led2 = 6;

void setup() {
  pinMode(led1, OUTPUT);
  pinMode(led2, OUTPUT);
}

// Hàm tự tạo hiệu ứng sáng/tối mượt cho cả chân thường (không cần PWM)
void crossFade(int cycles) {
  for (int c = 0; c < cycles; c++) {
    // LED 7 sáng dần, LED 6 tối dần
    for (int duty = 1; duty < 100; duty++) {
      for (int r = 0; r < 6; r++) {
        digitalWrite(led1, HIGH);
        digitalWrite(led2, LOW);
        delayMicroseconds(duty * 15);
        digitalWrite(led1, LOW);
        digitalWrite(led2, HIGH);
        delayMicroseconds((100 - duty) * 15);
      }
    }
    // Đảo ngược: LED 6 sáng dần, LED 7 tối dần
    for (int duty = 99; duty > 0; duty--) {
      for (int r = 0; r < 6; r++) {
        digitalWrite(led1, HIGH);
        digitalWrite(led2, LOW);
        delayMicroseconds(duty * 15);
        digitalWrite(led1, LOW);
        digitalWrite(led2, HIGH);
        delayMicroseconds((100 - duty) * 15);
      }
    }
  }
}

void loop() {
  // HIỆU ỨNG 1: Sóng thở mượt mà (1 đèn sáng dần, 1 đèn tắt dần)
  crossFade(3);

  // HIỆU ỨNG 2: Tăng tốc dần từ chậm đến siêu nhanh
  for (int speed = 250; speed >= 30; speed -= 25) {
    digitalWrite(led1, HIGH); digitalWrite(led2, LOW);  delay(speed);
    digitalWrite(led1, LOW);  digitalWrite(led2, HIGH); delay(speed);
  }

  // HIỆU ỨNG 3: Chớp gắt kiểu đèn cảnh sát (nháy 3 cái mỗi bên)
  for (int i = 0; i < 4; i++) {
    for (int j = 0; j < 3; j++) {
      digitalWrite(led1, HIGH); delay(50);
      digitalWrite(led1, LOW);  delay(50);
    }
    for (int j = 0; j < 3; j++) {
      digitalWrite(led2, HIGH); delay(50);
      digitalWrite(led2, LOW);  delay(50);
    }
  }

  // HIỆU ỨNG 4: Nhịp tim (thình-thịch... nghỉ)
  for (int i = 0; i < 4; i++) {
    digitalWrite(led1, HIGH); digitalWrite(led2, HIGH); delay(80);
    digitalWrite(led1, LOW);  digitalWrite(led2, LOW);  delay(80);
    digitalWrite(led1, HIGH); digitalWrite(led2, HIGH); delay(80);
    digitalWrite(led1, LOW);  digitalWrite(led2, LOW);  delay(450);
  }

  // HIỆU ỨNG 5: Lấp lánh ngẫu nhiên như cây thông Noel
  for (int i = 0; i < 25; i++) {
    digitalWrite(led1, random(0, 2));
    digitalWrite(led2, random(0, 2));
    delay(random(40, 140));
  }
}
