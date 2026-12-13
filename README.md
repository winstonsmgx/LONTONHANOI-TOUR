# LontonHanoi: Đi bộ & ăn Hà Nội

Ứng dụng lên kế hoạch và dẫn food tour đi bộ ở Hà Nội: lịch trình có giờ đến, quãng đi bộ theo đường thật, chi phí, check list khi đang đi, gợi ý quán gần nhất theo vị trí GPS, và thư viện tour mẫu.

Trang tĩnh, không cần bước build. Mở `index.html` qua một máy chủ web bất kỳ là chạy.

## Cấu trúc

```
index.html              Trang chính (giao diện, bản đồ, tìm đường, lõi đường phố trung tâm nhúng sẵn)
js/claude-shim.js       Lớp dữ liệu: đọc data/*.json, lưu lịch trình cá nhân vào localStorage
js/leaflet.js           Leaflet 1.9.4 (thư viện bản đồ, giấy phép BSD-2 trong LEAFLET-LICENSE.txt)
data/places.json        Địa điểm (quán ăn, cà phê, chay, món lạ, tham quan, điểm tự tạo)
data/categories.json    12 danh mục
data/tours.json         Tour trong thư viện (mẫu và tùy chỉnh)
data/rankings.json      Bảng xếp hạng Top lựa chọn (theo "all" và từng danh mục)
assets/                 Logo LontonHanoi (lonton-mark.png, lonton-icon.png, lonton-logo.png)
roads/urban.json        Đường đi bộ nội đô có tên phố và mặt hồ (OpenStreetMap)
roads/outer-major.json  Đường chính ngoại thành
roads/outer-minor.json  Đường nhỏ ngoại thành (chỉ tải khi kéo bản đồ ra ngoại thành)
```

## Chạy thử trên máy

```bash
python3 -m http.server 8000
# mở http://localhost:8000
```

Không mở trực tiếp bằng `file://`: trình duyệt sẽ chặn việc tải `data/*.json` và `roads/*.json`.
Vị trí GPS chỉ hoạt động trên `https://` hoặc `localhost`.

## Deploy

**Cloudflare Pages:** Workers & Pages → Create → Pages → kết nối repository. Framework preset: *None*, build command: để trống, output directory: `/`.

**Vercel:** Import repository, Framework preset: *Other*, không cần build command.

**Netlify / GitHub Pages:** trỏ vào thư mục gốc của repository.

## Dữ liệu

Bản này **chỉ đọc** với dữ liệu chung: tab Dữ liệu và nút sửa tour bị ẩn. Lịch trình, check list và lựa chọn của từng người được lưu trong trình duyệt của họ.

Bản gốc trên claude.ai vẫn là nơi soạn và sửa dữ liệu. Sau khi sửa ở đó, xuất lại ba file trong `data/` rồi commit.

Định dạng: mỗi file là một object `{ "<id>": { ...trường... } }`. Một địa điểm gồm `name`, `lat`, `lng`, `cat` (id danh mục), `kind`, `pmin`/`pmax` (giá mỗi người, đồng), `mins` (phút dừng), `full` (độ no 0–3), `when` (`am`/`mid`/`pm`/`all`/`day`), `veg`, `meat`, `pork` (0–2), `alcohol`, `hidden`, `url`, `note`, `addr`.

### Chuyển sang backend thật (Firebase, Supabase…)

Toàn bộ việc đọc/ghi dữ liệu đi qua `js/claude-shim.js`. Thay file này bằng một bản gọi Firestore (hoặc Supabase) với cùng các hàm `collection(path).onSnapshot(...)`, `doc(path).get/set/update/delete` là trang dùng được dữ liệu sửa trực tiếp, không cần đụng tới `index.html`.

## Giấy phép dữ liệu

Dữ liệu đường phố và mặt nước © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), giấy phép ODbL. Dòng ghi công trên bản đồ phải được giữ lại.
