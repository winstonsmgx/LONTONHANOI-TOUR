# Bot Telegram cho chế độ "Đang đi"

Trong tab **Đang đi** của LontonHanoi có nút **Gửi lên Telegram**. Bấm nút đó, app gửi tour đang mở (các điểm, giờ đến, giá, ghi chú, điểm nào đã xong, ngôn ngữ đang dùng) sang bot. Mở trong Telegram là bot chạy tiếp tour ngay trong chat:

- Mỗi điểm là một thẻ: vị trí trên bản đồ, tên quán (bản EN có thêm dòng dịch nghĩa), loại món, giá, thời gian dừng, ghi chú, quãng đi bộ hoặc đi xe từ điểm trước.
- Nút **✅ Xong**, **⏭ Bỏ qua**, **🧭 Chỉ đường** (Google Maps), **📋 Lịch trình**.
- Một tin nhắn tiến độ được ghim: các ô đã đi, độ no, điểm tiếp theo.
- Gửi vị trí (hoặc chia sẻ vị trí trực tiếp): bot báo còn bao xa tới điểm tiếp theo, và nhắc khi đã tới nơi.
- Gửi vào một nhóm được, để cả đoàn cùng xem.
- Lệnh: `/tour` (tiến độ + điểm tiếp theo), `/list` (lịch trình, chạm để đánh dấu), `/lang` (đổi Việt / English), `/end` (kết thúc tour trong chat).

Tour gửi lên được giữ 2 ngày để mở. Tour đang chạy trong một chat được giữ 7 ngày kể từ lần bấm cuối.
Đây là chiều app → Telegram: đánh dấu trong Telegram không tự đổi lại trong app.

## Cài đặt (khoảng 15 phút, miễn phí)

Bot chạy trên **Cloudflare Workers**, gói miễn phí là đủ.

1. **Tạo bot.** Trong Telegram, nhắn **@BotFather**, gửi `/newbot`, đặt tên. BotFather trả về một token: giữ như mật khẩu, không dán vào file nào trong repo hay vào chat.
2. **Cài công cụ.** Cần Node.js 18+. Trong thư mục `telegram-bot`:
   ```sh
   npm install
   npx wrangler login
   ```
3. **Tạo kho lưu tạm (KV):**
   ```sh
   npx wrangler kv namespace create LONTON
   ```
   Chép `id` nó in ra vào `wrangler.toml` (chỗ `PASTE_KV_NAMESPACE_ID`). Sửa `BOT_USERNAME` thành tên bot của bạn (không có @).
4. **Thêm bí mật:**
   ```sh
   npx wrangler secret put BOT_TOKEN        # dán token từ BotFather
   npx wrangler secret put WEBHOOK_SECRET   # tự đặt một chuỗi dài ngẫu nhiên, chỉ chữ, số, _ và -
   ```
5. **Deploy:** `npx wrangler deploy`. Nó in ra địa chỉ, ví dụ `https://lonton-telegram.ten-ban.workers.dev`.
6. **Nối bot với Worker:** mở trong trình duyệt
   `https://lonton-telegram.ten-ban.workers.dev/setup?key=WEBHOOK_SECRET_CỦA_BẠN`
   Thấy "Webhook set. Your bot is ready." là xong.
7. **Bật nút trong app:**
   - Bản deploy (repo này): ghi địa chỉ Worker vào `js/firebase-config.js` › `telegram.worker`, rồi deploy lại trang.
   - Bản trên claude.ai: gửi địa chỉ Worker cho Claude để lưu vào `settings/telegram` của app.

Kiểm tra: mở app › Đang đi › **Gửi lên Telegram** › **Mở trong chat của tôi** › bấm Start.

## Gửi vào nhóm

Chọn **Gửi vào một nhóm** rồi chọn nhóm. Muốn bot ghim được tin tiến độ trong nhóm thì đặt bot làm admin (chỉ cần quyền ghim tin).
Bot nhận vị trí trong nhóm khi có người gửi vị trí vào nhóm.

## Kiểm thử offline

`npm test` chạy bot với KV và API Telegram giả, không cần mạng.

## Quyền riêng tư

Worker chỉ lưu những gì app gửi lên (tên quán, toạ độ, giờ, giá, ghi chú) và trạng thái tour trong từng chat, rồi tự xoá theo thời hạn ở trên. Vị trí bạn gửi chỉ dùng để tính khoảng cách, không được lưu.
