# ⛽ LINE Official Account Fuel Tracker Bot

บอท LINE Official Account สำหรับบันทึกทริปการเดินทาง ติดตามการเติมน้ำมันแต่ละรอบ อ่านสลิปเติมน้ำมันหรือภาพหน้าจอแอป **Max Me** อัตโนมัติด้วย **Gemini AI (OCR)** และคำนวณอัตราสิ้นเปลืองน้ำมัน (**กม./ลิตร**) กับค่าน้ำมันเฉลี่ย (**บาท/กม.**) อย่างแม่นยำ แสดงผลผ่าน **LINE Flex Message** โทนสีเขียว-เหลือง-ขาว อ่านง่ายบนมือถือ พร้อมบันทึกข้อมูลลงฐานข้อมูล **SQLite**

---

## ✨ ภาพรวมฟีเจอร์

- **ตั้งค่ารถยนต์ (Vehicle Setup)** — กำหนดชื่อรถ ความจุถังน้ำมัน (ลิตร) และจำนวนขีดเกจน้ำมัน (เช่น 10 ขีด)
- **เริ่มทริป & จบทริป (Trip Lifecycle)** — บันทึกชื่อทริป เลขไมล์เริ่มต้น/จบ และปริมาณน้ำมันที่เหลือ รองรับทั้งแบบ `เต็มถัง`, ขีดเกจ (`6/10`, `6 ขีด`) หรือระบุเป็นลิตร (`24 ลิตร`)
- **บันทึกการเติมน้ำมันหลายรอบ (Multi-Refill Tracking)** — รองรับการเติมน้ำมันหลายครั้งภายในทริปเดียว พร้อมเก็บสาขาปั๊ม ยอดเงิน ราคา/ลิตร จำนวนลิตร และแต้มสะสม
- **อ่านสลิป / หน้าจอ Max Me ด้วย Gemini OCR** — ส่งรูปสลิปเติมน้ำมันเข้าแชทระหว่างทริป AI จะดึงข้อมูลให้อัตโนมัติ พร้อมปุ่ม Quick Reply ให้ **ยืนยันบันทึก / แก้ไขตัวเลข / ยกเลิก** ก่อนลงฐานข้อมูล
- **สรุปผลทริปด้วย Flex Message** — แสดงค่า KPI เด่นชัด (`กม./ลิตร`, `บาท/กม.`), ระยะทางรวม, น้ำมันที่ใช้จริง, ค่าน้ำมันที่ใช้จริง และรายการเติมน้ำมันทุกรอบ
- **ดูประวัติ 5 ทริปล่าสุด** — แสดงผลแบบ Carousel เลื่อนดูย้อนหลังได้ทันที
- **รองรับ Multi-User** — แยกข้อมูลรถ ทริป และการเติมน้ำมันตาม `lineUserId` พร้อมบันทึกสถานะการสนทนาลง SQLite

---

## 🗂️ โครงสร้างโปรเจกต์

```text
line-fuel-tracker/
├── src/
│   ├── index.ts                       # Express app, /health, LINE signature middleware & /webhook
│   ├── config.ts                      # โหลดค่าตัวแปรสภาพแวดล้อม (.env)
│   ├── types/
│   │   └── index.ts                   # TypeScript interfaces & conversation states
│   ├── controllers/
│   │   └── webhookController.ts       # จัดการ LINE webhook events (follow, text, image, postback)
│   ├── services/
│   │   ├── stateMachine.ts            # ระบบจัดการลำดับบทสนทนา (Conversation State Machine)
│   │   ├── ocrService.ts              # เรียก Gemini API อ่านข้อมูลสลิป/หน้าจอ Max Me เป็น JSON
│   │   └── lineContentService.ts      # ดาวน์โหลดไฟล์รูปภาพจาก LINE Messaging Content API
│   ├── utils/
│   │   └── fuelCalculator.ts          # เครื่องมือแปลงขีดน้ำมันและคำนวณอัตราสิ้นเปลือง
│   ├── flex-messages/
│   │   ├── theme.ts                   # ชุดสีหลัก เขียว-เหลือง-ขาว และ helper สร้าง Flex
│   │   ├── mainMenuFlex.ts            # การ์ดเมนูหลักและสถานะทริปปัจจุบัน
│   │   ├── refillReceiptFlex.ts       # การ์ดใบเสร็จการเติมน้ำมันแต่ละรอบ + ยอดสะสม
│   │   ├── tripSummaryFlex.ts         # การ์ดสรุปผลทริปเมื่อจบทริป
│   │   ├── historyFlex.ts             # Carousel ประวัติ 5 ทริปล่าสุด
│   │   ├── ocrConfirmFlex.ts          # การ์ดตรวจสอบและยืนยันข้อมูลที่ได้จาก AI OCR
│   │   └── index.ts                   # Export Flex builders ทั้งหมด
│   └── db/
│       ├── database.ts                # สร้างการเชื่อมต่อและตาราง SQLite (better-sqlite3)
│       └── repositories.ts            # Repository สำหรับ CRUD ข้อมูลผู้ใช้ รถ ทริป และการเติมน้ำมัน
├── tests/
│   ├── fuelCalculator.test.ts         # ทดสอบสูตรคำนวณอัตราสิ้นเปลืองและ parser
│   ├── stateMachine.test.ts           # ทดสอบ flow การสนทนาครบทุกสถานะ
│   ├── flexMessages.test.ts           # ทดสอบโครงสร้าง LINE Flex Message JSON
│   ├── ocrService.test.ts             # ทดสอบการ parse JSON จาก Gemini OCR และโหลดรูป
│   └── webhookController.test.ts      # Integration tests สำหรับ webhook events และ OCR flow
├── Dockerfile                         # Multi-stage Docker image (Node 22 Slim)
├── .dockerignore
├── render.yaml                        # Render Blueprint (Docker + Persistent Disk /app/data)
├── railway.json                       # Railway deployment config
├── .env.example                       # ตัวอย่างไฟล์ Environment Variables
├── package.json
├── tsconfig.json
└── vitest.config.ts
```

---

## 🧮 สูตรการคำนวณอัตราสิ้นเปลืองน้ำมัน

ระบบคำนวณจาก **ปริมาณน้ำมันที่ใช้จริง** โดยอ้างอิงปริมาณน้ำมันตอนเริ่มทริป น้ำมันที่เติมเพิ่มระหว่างทริป และน้ำมันที่เหลือตอนจบทริป:

1. **แปลงขีดเกจเป็นลิตร**
   $$\text{น้ำมัน (ลิตร)} = \frac{\text{จำนวนขีดปัจจุบัน}}{\text{จำนวนขีดเต็มถัง}} \times \text{ความจุถัง (ลิตร)}$$
2. **ระยะทางรวม (กม.)**
   $$\text{ระยะทางรวม} = \text{เลขไมล์จบ} - \text{เลขไมล์เริ่ม}$$
3. **จำนวนลิตรที่เติมในแต่ละรอบ** (กรณีไม่ได้กรอกลิตรตรงๆ)
   $$\text{ลิตรที่เติม} = \frac{\text{ยอดเงิน (บาท)}}{\text{ราคาต่อลิตร (บาท/ลิตร)}}$$
4. **น้ำมันที่มีทั้งหมดในทริป (ลิตร)**
   $$\text{น้ำมันทั้งหมด} = \text{น้ำมันเริ่มต้น} + \sum \text{ลิตรที่เติมทุกรอบ}$$
5. **น้ำมันที่ใช้จริง (ลิตร)**
   $$\text{น้ำมันที่ใช้จริง} = \text{น้ำมันทั้งหมด} - \text{น้ำมันที่เหลือตอนจบ}$$
6. **ราคาน้ำมันเฉลี่ย (บาท/ลิตร)**
   $$\text{ราคาเฉลี่ย} = \frac{\sum \text{ยอดเงินที่เติมทุกรอบ}}{\sum \text{ลิตรที่เติมทุกรอบ}}$$
7. **ค่าน้ำมันที่ใช้จริง (บาท)**
   $$\text{ค่าน้ำมันที่ใช้จริง} = \text{น้ำมันที่ใช้จริง} \times \text{ราคาเฉลี่ย}$$
8. **อัตราสิ้นเปลืองน้ำมัน (กม./ลิตร)**
   $$\text{อัตราสิ้นเปลือง} = \frac{\text{ระยะทางรวม}}{\text{น้ำมันที่ใช้จริง}}$$
9. **ค่าน้ำมันเฉลี่ยต่อกิโลเมตร (บาท/กม.)**
   $$\text{ค่าน้ำมันเฉลี่ย} = \frac{\text{ค่าน้ำมันที่ใช้จริง}}{\text{ระยะทางรวม}}$$

### ตัวอย่างการคำนวณจริง

สมมติรถยนต์ถังน้ำมันความจุ **40 ลิตร** (เกจ **10 ขีด**):
- **เริ่มทริป:** เลขไมล์ `143,240` กม. | น้ำมัน `เต็มถัง` (`40.00` ลิตร)
- **เติมน้ำมันรอบที่ 1:** `650` บาท ที่ราคา `30.07` บาท/ลิตร ≈ `21.62` ลิตร
- **เติมน้ำมันรอบที่ 2:** `900` บาท ที่ราคา `30.07` บาท/ลิตร ≈ `29.93` ลิตร
- **จบทริป:** เลขไมล์ `144,932` กม. | เหลือน้ำมัน `6/10` ขีด = `(6 / 10) × 40` = `24.00` ลิตร

| รายการ | ผลลัพธ์ |
| --- | --- |
| ระยะทางรวม | **1,692 กม.** (`144,932 - 143,240`) |
| น้ำมันที่เติมเพิ่มรวม | **51.55 ลิตร** (`1,550.00 บาท`) |
| น้ำมันที่มีทั้งหมด | **91.55 ลิตร** (`40 + 51.55`) |
| น้ำมันที่ใช้จริง | **67.55 ลิตร** (`91.55 - 24`) |
| ราคาน้ำมันเฉลี่ย | **30.07 บาท/ลิตร** |
| ค่าน้ำมันที่ใช้จริง | **2,031.12 บาท** |
| **อัตราสิ้นเปลือง** | **25.05 กม./ลิตร** |
| **ค่าน้ำมันเฉลี่ย** | **1.20 บาท/กม.** |

---

## 💻 วิธีติดตั้งและรันในเครื่อง (Local Development)

### ข้อกำหนดเบื้องต้น
- **Node.js** เวอร์ชัน `20` ขึ้นไป (แนะนำ `Node.js 22 LTS`)
- **npm**
- บัญชี **LINE Official Account** (Messaging API Channel)
- **Gemini API Key** จาก Google AI Studio (สำหรับฟีเจอร์อ่านสลิป OCR)

### 1. ติดตั้ง Dependencies

```bash
git clone <repository-url>
cd line-fuel-tracker
npm install
```

### 2. สร้างไฟล์ `.env`

คัดลอกจากไฟล์ตัวอย่าง:

```bash
cp .env.example .env
```

จากนั้นเปิดไฟล์ `.env` และกรอกค่าให้ครบถ้วน:

```env
CHANNEL_ACCESS_TOKEN=your_line_channel_access_token
CHANNEL_SECRET=your_line_channel_secret
GEMINI_API_KEY=your_gemini_api_key
PORT=3000
DB_PATH=./data/fuel-tracker.sqlite
```

#### วิธีขอรับคีย์ต่างๆ:
1. **`CHANNEL_SECRET`** และ **`CHANNEL_ACCESS_TOKEN`**:
   - เข้าไปที่ [LINE Developers Console](https://developers.line.biz/console/)
   - เลือก Provider และ Messaging API Channel ของคุณ
   - แท็บ **Basic settings** → คัดลอก **Channel secret** ไปใส่ใน `CHANNEL_SECRET`
   - แท็บ **Messaging API** → กด Issue ที่หัวข้อ **Channel access token (long-lived)** แล้วคัดลอกไปใส่ใน `CHANNEL_ACCESS_TOKEN`
2. **`GEMINI_API_KEY`**:
   - เข้าไปที่ [Google AI Studio](https://aistudio.google.com/apikey)
   - ล็อกอินด้วยบัญชี Google แล้วกด **Create API key**
   - คัดลอกคีย์ที่ได้มาใส่ใน `GEMINI_API_KEY` (ระบบใช้โมเดล `gemini-2.5-flash` เป็นค่าเริ่มต้น)

### 3. รันเซิร์ฟเวอร์สำหรับพัฒนา

```bash
npm run dev
```

ทดสอบว่าเซิร์ฟเวอร์ทำงานปกติ:

```bash
curl http://localhost:3000/health
```

ควรได้ผลลัพธ์ JSON:

```json
{
  "status": "ok",
  "service": "line-fuel-tracker",
  "timestamp": "2026-12-27T11:00:00.000Z"
}
```

---

## 🧪 วิธีรัน Unit Test และ TypeScript Check

| คำสั่ง | คำอธิบาย |
| --- | --- |
| `npm test` | รัน Unit Tests และ Integration Tests ทั้งหมดด้วย Vitest |
| `npm run typecheck` | ตรวจสอบ TypeScript types ทั้งโปรเจกต์ (`tsc --noEmit`) |
| `npm run build` | คอมไพล์ TypeScript เป็น JavaScript ที่โฟลเดอร์ `dist/` |
| `npm start` | รันแอปพลิเคชันจากไฟล์ที่ build แล้ว (`node dist/index.js`) |

ตัวอย่างการรันตรวจสอบทั้งหมดก่อน Deploy:

```bash
npm run typecheck && npm run build && npm test
```

---

## 🌐 วิธีเปิด Tunnel ด้วย ngrok สำหรับทดสอบในเครื่อง

LINE Webhook ต้องเรียกมายัง URL แบบ HTTPS สาธารณะ คุณสามารถใช้ **ngrok** เชื่อมต่อเครื่อง Local ได้ดังนี้:

1. ติดตั้ง [ngrok](https://ngrok.com/download) และตั้งค่า authtoken (`ngrok config add-authtoken <YOUR_TOKEN>`)
2. รันบอทในเครื่องก่อน (`npm run dev` ที่พอร์ต `3000`)
3. เปิดเทอร์มินัลใหม่แล้วรัน:

```bash
ngrok http 3000
```

4. คัดลอก URL ที่ขึ้นต้นด้วย `https://` จากหน้าจอ ngrok (เช่น `https://abcd-1234.ngrok-free.app`)

---

## 🔗 ขั้นตอนตั้งค่า Webhook URL บน LINE Developers Console

1. เข้าไปที่ [LINE Developers Console](https://developers.line.biz/console/) → เลือก **Messaging API Channel** ของคุณ
2. ไปที่แท็บ **Messaging API**
3. ในหัวข้อ **Webhook settings**:
   - กด **Edit** ที่ช่อง **Webhook URL**
   - ใส่ URL เป็น:
     ```text
     https://<ngrok-url>/webhook
     ```
     *(หรือ `https://<your-production-domain>/webhook` เมื่อ Deploy ขึ้นเซิร์ฟเวอร์จริงแล้ว)*
   - กด **Update**
   - กดปุ่ม **Verify** → ระบบควรแสดงผล **Success** (HTTP 200)
   - เปิดสวิตช์ **Use webhook** ให้เป็น **ON (สีเขียว)**
4. ในหัวข้อ **LINE Official Account features**:
   - กด **Edit** ข้าง **Auto-reply messages** (จะพาไปหน้า LINE Official Account Manager)
   - **ปิด (Disable) Auto-response / Auto-reply** เพื่อไม่ให้ข้อความตอบกลับอัตโนมัติของ LINE ตีกับข้อความจากบอท
   - ตรวจสอบว่าเปิด **Webhooks** ไว้ในหน้า Response settings ด้วย
5. สแกน QR Code เพิ่มเพื่อนบอทในแอป LINE แล้วลองพิมพ์ `เมนู` เพื่อเริ่มต้นใช้งาน!

---

## 💬 คำสั่งหลักที่รองรับในแชท LINE

- `เมนู` / `menu` / `สวัสดี` — แสดงการ์ดเมนูหลักพร้อมสถานะรถและทริปปัจจุบัน
- `ตั้งค่ารถ` — ตั้งชื่อรถ ความจุถัง (ลิตร) และจำนวนขีดเกจ
- `เริ่มทริป` — เริ่มทริปใหม่ กรอกชื่อทริป เลขไมล์เริ่ม และน้ำมันเริ่มต้น
- `เติมน้ำมัน` — บันทึกการเติมน้ำมันแบบกรอกเอง
- **ส่งรูปสลิป / หน้าจอ Max Me** (ขณะมีทริปที่กำลังเดินทาง) — ให้ Gemini AI อ่านข้อมูลแล้วกดยืนยันบันทึก
- `จบทริป` / `จบทริป & สรุปผล` — กรอกเลขไมล์จบและน้ำมันที่เหลือเพื่อรับการ์ดสรุปอัตราสิ้นเปลือง
- `ประวัติ` / `ดูประวัติ 5 ทริปล่าสุด` — ดูสรุปทริปย้อนหลัง 5 ทริปล่าสุด
- `ยกเลิก` — ยกเลิกขั้นตอนที่กำลังกรอกอยู่ / `ยกเลิกทริป` — ยกเลิกทริปที่กำลังเดินทาง

---

## 🚀 วิธี Deploy ขึ้น Production

โปรเจกต์เตรียมไฟล์พร้อมสำหรับการ Deploy ด้วย **Docker**, **Render** และ **Railway** ไว้ครบถ้วน

### 1. Deploy ด้วย Docker (เครื่องเซิร์ฟเวอร์ทั่วไป / VPS)

```bash
# Build Docker image
docker build -t line-fuel-tracker .

# รัน Container พร้อม Mount volume สำหรับเก็บฐานข้อมูล SQLite ถาวร
docker run -d \
  --name line-fuel-tracker \
  -p 3000:3000 \
  -v fuel-tracker-data:/app/data \
  -e CHANNEL_ACCESS_TOKEN="your_line_channel_access_token" \
  -e CHANNEL_SECRET="your_line_channel_secret" \
  -e GEMINI_API_KEY="your_gemini_api_key" \
  -e DB_PATH="/app/data/fuel-tracker.sqlite" \
  --restart unless-stopped \
  line-fuel-tracker
```

### 2. Deploy บน Render (แนะนำ — รองรับ Blueprint `render.yaml`)

ไฟล์ `render.yaml` ตั้งค่า Docker runtime, health check `/health`, และ Persistent Disk ที่ `/app/data` (1 GB) ไว้ให้แล้ว

1. Push โค้ดขึ้น GitHub Repository
2. เข้า [Render Dashboard](https://dashboard.render.com/) → กด **New +** → เลือก **Blueprint**
3. เชื่อมต่อ Repository ของคุณ แล้ว Render จะอ่านค่าจาก `render.yaml` อัตโนมัติ
4. กรอกค่า Environment Variables ที่ตั้ง `sync: false` ไว้:
   - `CHANNEL_ACCESS_TOKEN`
   - `CHANNEL_SECRET`
   - `GEMINI_API_KEY`
5. กด **Apply** เพื่อเริ่ม Build และ Deploy
6. เมื่อ Deploy สำเร็จ ให้นำ URL ที่ได้ไปตั้งเป็น Webhook URL บน LINE Developers Console:
   `https://<your-render-service>.onrender.com/webhook`

> 💡 **หมายเหตุ:** Persistent Disk บน Render ต้องใช้แพ็กเกจแบบ Starter ขึ้นไป เพื่อให้ไฟล์ SQLite (`/app/data/fuel-tracker.sqlite`) ไม่สูญหายเมื่อมีการรีสตาร์ทหรือ Deploy ใหม่

### 3. Deploy บน Railway (`railway.json`)

ไฟล์ `railway.json` ตั้งค่าให้ใช้ `Dockerfile`, Healthcheck `/health` และนโยบาย Restart อัตโนมัติเรียบร้อยแล้ว

1. Push โค้ดขึ้น GitHub Repository
2. เข้า [Railway Dashboard](https://railway.app/) → กด **New Project** → **Deploy from GitHub repo**
3. เพิ่ม **Volume** ให้กับ Service แล้วกำหนด Mount Path เป็น `/app/data`
4. ไปที่แท็บ **Variables** และตั้งค่า:
   - `CHANNEL_ACCESS_TOKEN`
   - `CHANNEL_SECRET`
   - `GEMINI_API_KEY`
   - `DB_PATH=/app/data/fuel-tracker.sqlite`
   - `PORT=3000`
5. ไปที่แท็บ **Settings → Networking** แล้วกด **Generate Domain**
6. นำ Domain ที่ได้ไปตั้งเป็น Webhook URL บน LINE Developers Console:
   `https://<your-app>.up.railway.app/webhook`

### 4. รันผ่าน Docker Compose ในเครื่อง (พร้อม Persistent Volume)

```bash
cp .env.example .env   # ใส่คีย์ให้ครบ
docker compose up -d --build
```

---

## 🛠️ เครื่องมือเสริมสำหรับการทดสอบและตั้งค่า LINE OA

### 1. ทดสอบบอทในเครื่องแบบไม่ต้องใช้ LINE Token (Local Simulator)

```bash
# รันเดโมอัตโนมัติครบทั้งโฟลว์ (ตั้งค่ารถ → เริ่มทริป → เติมน้ำมัน + OCR → จบทริป → ประวัติ)
npm run simulate -- --demo

# เปิดโหมดแชตโต้ตอบในเทอร์มินัล (พิมพ์ /ocr เพื่อจำลองการส่งรูปสลิป)
npm run simulate
```

### 2. สร้างและติดตั้ง LINE Rich Menu อัตโนมัติ (2×3 โทนสีเขียว-เหลือง-ขาว)

```bash
# ทดสอบสร้างเทมเพลต SVG (assets/rich-menu-template.svg) และดู JSON โดยยังไม่ยิง API
npm run setup:richmenu -- --dry-run

# หลังแปลง SVG เป็น PNG (2500x1686) และใส่ CHANNEL_ACCESS_TOKEN ใน .env แล้ว:
npm run setup:richmenu -- --image ./assets/rich-menu.png
```

### 3. GitHub Actions CI อัตโนมัติ

ไฟล์ `.github/workflows/ci.yml` จะทำงานอัตโนมัติทุกครั้งที่ push หรือเปิด PR เข้า `main` โดยตรวจสอบ:
- `npm run typecheck` (`tsc --noEmit`)
- `npm test` (Vitest ครบทุกชุดทดสอบ)
- `npm run build` (`tsc`)
- `npm run simulate -- --demo` และ `npm run setup:richmenu -- --dry-run`
- ทดสอบ `docker build` ให้แน่ใจว่าพร้อม Deploy บน Render / Railway เสมอ

