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

## Cách A: Cloudflare Workers (miễn phí, khoảng 10 phút)

Bot chạy trên **Cloudflare Workers**, gói miễn phí là đủ.

1. **Tạo bot.** Trong Telegram, nhắn **@BotFather**, gửi `/newbot`, đặt tên. BotFather trả về một token: giữ như mật khẩu, không dán vào file nào trong repo hay vào chat.
2. **Cài công cụ.** Cần Node.js 18+. Trong thư mục `telegram-bot`:
   ```sh
   npm install
   npx wrangler login
   ```
3. **Ghi tên bot:** trong `wrangler.toml`, sửa `BOT_USERNAME` thành tên bot của bạn (không có @). Kho lưu tour (Durable Object) tự được tạo khi deploy, không phải làm gì thêm.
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

## Cách B: Vercel (chung chỗ với website, khoảng 10 phút)

Phần bot cho Vercel nằm ở `api/bot/` của repo này, nên deploy website là có luôn bot, không cần cài công cụ gì.

**Lưu ý về gói:** gói Hobby miễn phí của Vercel chỉ dành cho mục đích cá nhân, phi thương mại. Dùng cho tour có thu tiền thì cần gói Pro. Nếu muốn miễn phí, dùng Cách A; website vẫn có thể ở chỗ khác.

1. **Tạo bot** với **@BotFather** (`/newbot`). Giữ token như mật khẩu.
2. **Import repo** vào Vercel: Framework preset *Other*, không cần build command. (Đã có project rồi thì bỏ qua.)
3. **Thêm kho lưu:** trong project, mở **Storage**, tạo **Upstash for Redis** (gói Free là đủ) và nối vào project. Vercel tự thêm `KV_REST_API_URL` và `KV_REST_API_TOKEN`.
4. **Thêm biến:** **Settings › Environment Variables**:

   | Tên | Giá trị |
   |---|---|
   | `BOT_TOKEN` | token từ BotFather |
   | `BOT_USERNAME` | tên bot, không có @ |
   | `WEBHOOK_SECRET` | một chuỗi dài ngẫu nhiên, chỉ chữ, số, _ và - |

5. **Redeploy** để các biến có hiệu lực.
6. **Nối bot:** mở `https://TEN-MIEN-CUA-BAN/api/bot/setup?key=WEBHOOK_SECRET_CỦA_BẠN`. Thấy "Webhook set. Your bot is ready." là xong. Dùng tên miền chính (production), không dùng địa chỉ preview.
7. **Bật nút trong app:** địa chỉ bot là `https://TEN-MIEN-CUA-BAN/api/bot`. Ghi vào `js/firebase-config.js` › `telegram.worker` rồi deploy lại; với bản trên claude.ai thì gửi địa chỉ này cho Claude.

Chỉ chạy bot ở một chỗ: lần mở `/setup` cuối cùng quyết định Telegram gửi tin về đâu.

## Gửi vào nhóm

Chọn **Gửi vào một nhóm** rồi chọn nhóm. Muốn bot ghim được tin tiến độ trong nhóm thì đặt bot làm admin (chỉ cần quyền ghim tin).
Bot nhận vị trí trong nhóm khi có người gửi vị trí vào nhóm.

## Kiểm thử offline

`npm test` chạy bot với kho lưu và API Telegram giả, không cần mạng.

## Quyền riêng tư

Worker chỉ lưu những gì app gửi lên (tên quán, toạ độ, giờ, giá, ghi chú) và trạng thái tour trong từng chat, rồi tự xoá theo thời hạn ở trên. Vị trí bạn gửi chỉ dùng để tính khoảng cách, không được lưu.
