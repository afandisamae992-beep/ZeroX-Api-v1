ZeroX Api — Full Stack Starter (Web UI + Node.js API + Universal Lua Loader)

1. วิธีรันเซิร์ฟเวอร์ในเครื่องหรือบนโฮสต์:
   npm install
   npm start

2. เปิดเว็บผ่านลิงก์เซิร์ฟเวอร์ (เช่น http://localhost:3000 หรือโดเมน HTTPS จริงของคุณ):
   - แอดมินเริ่มต้น: ชื่อ ZeroX | รหัส 081461
   - หรือสมัครบัญชีใหม่ด้วยอีเมล + ชื่อที่แสดง + รหัสบัญชี

3. เมื่อสร้างโปรเจกต์และกดคัดลอก Loader:
   - ลิงก์จะชี้ไปที่ /v1/loader/<token>.lua?sig=<sig> ของเซิร์ฟเวอร์โดยตรง
   - ตัวสคริปต์ Loader จะลองเรียก request / http_request / http.request / syn.request และ game:HttpGet อัตโนมัติ
   - หากต้องการรันติดจริงในตัวรันของเกม ให้นำเซิร์ฟเวอร์นี้ขึ้นโฮสต์ออนไลน์ (HTTPS) เช่น Render / Railway / VPS
