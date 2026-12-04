// 4kanálový dálkový ovladač 433 MHz – bez knihoven
// Přijímač SRX882S: DATA -> D4, CS -> 5V, VCC -> 5V, GND -> GND
// Relé K1–K4 (přes Q1–Q4) na pinech D9, D10, D11, D12
// Pro ovladače s čipem EV1527 / HS1527 / PT2262
#include <EEPROM.h>   // součást Arduino IDE, nic se neinstaluje

const byte RX_PIN = 4;
const byte RELE[4] = {9, 10, 11, 12};
const byte LED = 13;

unsigned long kody[4];   // naučené kódy tlačítek
bool stav[4];            // relé zapnuto / vypnuto
byte uceni = 0;          // 0 = provoz, 1–4 = čekám na tlačítko pro K1–K4

// ---------- dekodér signálu
byte posledniUroven = LOW;
unsigned long posledniHrana = 0, delkaPulzu = 0;
unsigned long T = 0;     // základní délka pulzu (µs), 0 = čekám na synchronizaci
byte bitu = 0;
unsigned long kod = 0;

bool blizko(unsigned long a, unsigned long b) {   // shoda ±40 %
  return a * 10 > b * 6 && a * 10 < b * 14;
}

// hlídá pin DATA; po přijetí celého kódu (24 bitů) ho vrátí, jinak vrací 0
unsigned long ctiKod() {
  byte u = digitalRead(RX_PIN);
  if (u == posledniUroven) return 0;
  unsigned long ted = micros(), d = ted - posledniHrana;
  posledniHrana = ted;
  posledniUroven = u;

  if (u == LOW) { delkaPulzu = d; return 0; }    // skončil puls HIGH

  // skončila mezera LOW délky d, před ní byl puls délky h
  unsigned long h = delkaPulzu;
  if (d > 4000 && d < 20000 && blizko(d, h * 31)) {   // synchronizace 1T + 31T
    T = d / 31; bitu = 0; kod = 0;
    return 0;
  }
  if (T == 0) return 0;
  if (blizko(h, T) && blizko(d, 3 * T)) kod = kod << 1;             // bit 0
  else if (blizko(h, 3 * T) && blizko(d, T)) kod = (kod << 1) | 1;  // bit 1
  else { T = 0; return 0; }                                          // šum
  bitu++;
  if (bitu < 24) return 0;
  T = 0;
  return kod;
}

// ---------- obsluha
unsigned long minulyKod = 0, casMinuleho = 0;   // kontrola opakování
unsigned long drzenyKod = 0, casDrzeni = 0;     // tlačítko se drží

void zacniUceni() {
  uceni = 1;
  Serial.println("UCENI: stiskni na ovladaci tlacitko pro K1");
}

void setup() {
  Serial.begin(9600);
  pinMode(RX_PIN, INPUT);
  pinMode(LED, OUTPUT);
  for (byte i = 0; i < 4; i++) {
    pinMode(RELE[i], OUTPUT);
    digitalWrite(RELE[i], LOW);
  }
  EEPROM.get(0, kody);
  if (kody[0] == 0xFFFFFFFF) zacniUceni();          // první spuštění – nic nenaučeno
  else Serial.println("Pripraveno. Nove uceni: posli 'u'.");
}

void prijato(unsigned long k) {
  Serial.print("Kod: 0x");
  Serial.println(k, HEX);
  if (uceni > 0) {
    for (byte i = 0; i + 1 < uceni; i++) {
      if (kody[i] == k) return;                      // tlačítko už je použité
    }
    kody[uceni - 1] = k;
    digitalWrite(RELE[uceni - 1], HIGH);             // cvaknutí = potvrzení
    delay(300);
    digitalWrite(RELE[uceni - 1], LOW);
    uceni++;
    if (uceni > 4) {
      uceni = 0;
      EEPROM.put(0, kody);
      digitalWrite(LED, LOW);
      Serial.println("Nauceno a ulozeno.");
    } else {
      Serial.print("Stiskni tlacitko pro K");
      Serial.println(uceni);
    }
    return;
  }
  for (byte i = 0; i < 4; i++) {
    if (kody[i] == k) {
      stav[i] = !stav[i];                            // každý stisk přepne relé
      digitalWrite(RELE[i], stav[i] ? HIGH : LOW);
      Serial.print("K");
      Serial.print(i + 1);
      Serial.println(stav[i] ? " ZAP" : " VYP");
    }
  }
}

void loop() {
  unsigned long k = ctiKod();
  unsigned long ms = millis();
  if (k != 0) {
    if (k == minulyKod && ms - casMinuleho < 200) {  // stejný kód 2× po sobě = platný
      if (k != drzenyKod) {
        drzenyKod = k;
        prijato(k);
      }
      casDrzeni = ms;
    }
    minulyKod = k;
    casMinuleho = ms;
  }
  if (drzenyKod != 0 && ms - casDrzeni > 300) drzenyKod = 0;  // tlačítko puštěno
  if (uceni > 0) digitalWrite(LED, (ms / 150) & 1);           // při učení bliká LED „L“
  if (Serial.available() > 0) {
    char c = Serial.read();
    if (c == 'u' || c == 'U') zacniUceni();
  }
}
