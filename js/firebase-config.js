/*
 * Cấu hình đăng nhập Google + lưu dữ liệu (Firebase).
 *
 * 1. Dán đối tượng firebaseConfig lấy ở Firebase console
 *    (Project settings › Your apps › Web app) vào "firebase" bên dưới.
 * 2. Ghi Gmail của quản trị viên vào "admins" (và ghi y hệt vào firestore.rules).
 *
 * Để "firebase: null" thì trang chạy ở chế độ chỉ xem: đọc dữ liệu từ data/*.json,
 * lịch trình của mỗi người lưu trong trình duyệt của họ.
 */
window.LONTON_CONFIG = {
  firebase: null,
  /* ví dụ:
  firebase: {
    apiKey: "AIza...",
    authDomain: "lontonhanoi.firebaseapp.com",
    projectId: "lontonhanoi",
    storageBucket: "lontonhanoi.appspot.com",
    messagingSenderId: "1234567890",
    appId: "1:1234567890:web:abcdef"
  },
  */
  admins: ["ADMIN_GMAIL@gmail.com"],
  /* Bot Telegram cho chế độ "Đang đi" (xem telegram-bot/README.md).
     Dán địa chỉ bot vào đây, vd "https://lonton-telegram.ten-ban.workers.dev" (Cloudflare)
     hoặc "https://ten-mien-cua-ban/api/bot" (Vercel).
     Để trống thì nút "Gửi lên Telegram" không hiện. */
  telegram: { worker: "" }
};
