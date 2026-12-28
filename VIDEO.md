# Edit video trong ứng dụng Thượng Thụy

Mở `chay-app-tren-may-tinh.bat` hoặc chạy `node server.mjs` rồi vào [ứng dụng trên máy](http://localhost:3456/). Chọn **6. Edit video**. Có thể chuyển từ thanh công cụ ảnh sang video và quay lại bằng mũi tên góc trái. Phiên ảnh được giữ trong trang.

Nên dùng Chrome hoặc Edge trên máy tính qua localhost hoặc HTTPS. Chế độ xem nhẹ giảm kích thước khung xem trước. Độ phân giải xuất đặt riêng trong hộp thoại **Xuất video**.

## Dựng nhanh

1. Bấm **Nhập tệp** hoặc thả video, ảnh, âm thanh, phụ đề SRT vào cửa sổ. Clip hình được nối ở rãnh chính. Âm thanh được đặt từ vạch phát. SRT giữ thời gian trong tệp. Kéo lại từ thư viện để đặt một bản sao vào rãnh khác.
2. Chọn clip rồi kéo hai mép để cắt. Kéo giữa clip để di chuyển. Giữ Shift để chọn thêm và Ctrl khi kéo để nhân đôi. Dùng **Dòng 1 → Thêm dòng** để tạo phiên bản khác cùng thư viện.
3. Chọn **Cơ bản** để chỉnh vị trí, tỉ lệ, tốc độ, lật, đảo chiều, hòa trộn và mặt nạ cắt. Kéo trực tiếp trong khung xem trước để đặt vị trí lớp đã chọn. Chọn hình thoi bên cạnh thông số để ghi mốc, chuyển tới thời gian khác rồi sửa tiếp. Mở **Chuyển động** để đi đến từng mốc hoặc tạo hiệu ứng vào, ra và hòa tan.
4. Mở **Màu** để dùng 148 LUT và 370 màu Meitu của ứng dụng, làm mịn da, chỉnh HSL, đường cong và vòng màu. Mặt nạ chỉnh màu giới hạn hiệu ứng vào vùng chữ nhật hoặc elip và có thể làm mềm biên. Nút chấm màu chọn dải HSL gần nhất trên hình tổng hợp.
5. Thêm chữ, phụ đề, đồ họa hoặc **Logo GX** nếu cần. Logo là lớp riêng có thể di chuyển, cắt ngắn hoặc xóa. Trên trình duyệt hỗ trợ, nút đọc phông trên máy sẽ yêu cầu quyền truy cập.
6. Ở **Âm thanh**, chỉnh âm lượng, tách âm thanh khỏi video, giảm nhiễu lúc ngắt lời hoặc cân mức RMS. Nguồn stereo có thể nghe riêng kênh giữa và phần chênh lệch giữa hai kênh. Với nguồn mono, phần chênh lệch bằng 0. Đổi tốc độ cũng đổi cao độ.
7. Đặt I và O nếu chỉ muốn xuất một đoạn. Bỏ vùng bằng nút × bên cạnh. Chọn **Xuất video** khi ở dòng chính. MP4 dùng H.264 và AAC, MOV dùng H.264 và PCM, WebM dùng VP9 và Opus. Nếu máy thiếu bộ mã hóa, thử WebM, giảm độ phân giải hoặc tốc độ khung hình. Khi trình duyệt hỗ trợ, chọn **Ghi thẳng vào ổ đĩa** cho video dài để giảm lượng RAM giữ tệp kết quả. Nút máy ảnh lưu PNG theo kích thước xuất.

| Phím | Thao tác |
| --- | --- |
| Space, ←, → | Phát, dừng hoặc đi từng khung theo fps đang chọn |
| A, B, S | Chọn, dao cắt hoặc tách ở vạch phát |
| [ và ] | Chọn clip về bên trái hoặc bên phải |
| Ctrl+D, Delete | Nhân đôi hoặc xóa |
| L, Ctrl+G | Liên kết để kéo cùng nhau hoặc tạo clip ghép |
| I, O | Đặt đầu và cuối đoạn cần xuất |
| Ctrl+Z, Ctrl+Y | Hoàn tác, làm lại |

Bấm đúp clip ghép để sửa bên trong. **Thoát nhóm** trở về dòng chính. Rã nhóm giữ các clip con trong phạm vi đã cắt và bỏ hiệu ứng đặt trên cả nhóm. Chỉ hỗ trợ một cấp nhóm.

### Dữ liệu và khả năng tương thích

- Ứng dụng đọc tệp và kết xuất ngay trong trình duyệt. Dữ liệu dự án và bản sao tệp nguồn được lưu trong một bản nháp IndexedDB theo trình duyệt, hồ sơ và địa chỉ truy cập. Đợi **Đã lưu trên máy** trước khi đóng. Tạo dự án mới thay bản nháp. Xóa dữ liệu trang web, dùng chế độ riêng tư hoặc hết hạn mức lưu trữ có thể làm mất bản nháp. Hãy giữ các tệp gốc.
- Mở ứng dụng trực tuyến lần đầu để PWA lưu mã trình dựng. Màu LUT và đồ họa được lưu khi tải thành công lần đầu. Muốn dùng ngoại tuyến, mở trước những tài nguyên cần dùng.
- Cần WebCodecs cho video và WebGL 2 để chỉnh màu. Trình duyệt và thiết bị quyết định codec, alpha WebM, mức phân giải, fps và dung lượng thực tế. 4K và 60 fps là tùy chọn cấu hình. Đã kiểm tra xuất video ngắn trên Chrome Windows, chưa kiểm chứng 4K/60 fps hoặc phần cứng di động.
- Không có watermark bắt buộc. Hãy dùng tư liệu, phông và âm thanh mà bạn có quyền sử dụng.

## Đối chiếu với CatCut

Đã kiểm tra [cây tệp tại tag v1.0.4](https://github.com/datnvpnp/CatCut/tree/e7dfb7b32ab0958757003c8987336f2dbe0d1f45) và [ghi chú phát hành](https://github.com/datnvpnp/CatCut/releases/tag/v1.0.4). Tag chỉ có hai README và tám hình minh họa. README tiếng Việt tại tag vẫn nhắc v1.0.3 ở mục tải về. Mốc tính năng ở đây lấy theo ghi chú v1.0.4. [Tác giả công bố phần mềm nguồn đóng](https://github.com/datnvpnp/CatCut#license). Phần web được triển khai độc lập theo các thao tác công khai, không chứa trình cài đặt, mã nội bộ hay tài nguyên CatCut. Không có thông tin công khai đủ để khẳng định thuật toán bên trong hai ứng dụng giống nhau.

| Nhóm chức năng công khai | Cách thực hiện trong ứng dụng |
| --- | --- |
| Timeline nhiều rãnh, nhiều dòng, clip ghép, keyframe, I/O | Mô hình thời gian theo giây trong `timeline.js`. Khi tách, nội suy giá trị ở điểm cắt và tính lại vị trí nguồn theo chiều phát. Bố cục kéo chỉnh trên máy tính được lưu cùng dự án. |
| Xem trước và xuất | `media.js` giải mã khung theo thời gian nguồn. `render.js` dùng chung phép ghép Canvas 2D cho xem và xuất. `export.js` mã hóa từng khung theo fps và phối âm stereo 48 kHz từng đoạn. |
| Màu và da | Bộ xử lý WebGL 2 của ứng dụng ảnh, thêm shader HSL 8 dải, vòng màu theo vùng sáng, chế độ Log thu hẹp vùng tác động và đường cong Hermite cho độ sáng, R, G, B. Chưa có mặt nạ bút vẽ, cọ và chữ. |
| Xử lý tiếng | Tách rãnh, lọc mức thấp khi nghỉ, cân RMS, xử lý stereo giữa và bên. Chưa có mô hình AI tách giọng khỏi nhạc. |
| Thư viện, phụ đề và AI | Dùng tài nguyên sẵn có của ứng dụng, nhập và xuất SRT. Chưa có kho hiệu ứng, giọng đọc và mô hình độc quyền, nhân bản giọng, nhận diện phụ đề tự động, Footage Finder hoặc tương thích tệp dự án CatCut. |

### Thành phần bên thứ ba

- [Mediabunny 1.66.8](https://www.npmjs.com/package/mediabunny/v/1.66.8), bản trình duyệt nguyên gốc trong `webapp/vendor/mediabunny`. [Mã nguồn cùng phiên bản](https://registry.npmjs.org/mediabunny/-/mediabunny-1.66.8.tgz) và [giấy phép MPL 2.0](webapp/vendor/mediabunny/LICENSE).
- [Lucide Static 0.544.0](https://www.npmjs.com/package/lucide-static/v/0.544.0), các biểu tượng SVG đã ghép thành sprite. [Giấy phép](webapp/video/LUCIDE-LICENSE).

### Kiểm thử

Chạy `node test-engine.mjs` và `node test-video.mjs`. Bài thử trên Chrome cần một cửa sổ lệnh chạy `node server.mjs` và Chrome cài sẵn. Mở PowerShell thứ hai trong thư mục dự án rồi chạy các lệnh sau.

```powershell
npm install --prefix .tmp-video --no-audit --no-fund --ignore-scripts playwright-core@1.61.1
$env:NODE_PATH = (Resolve-Path .tmp-video/node_modules).Path
node test-video-browser.mjs
```

Bài thử tạo video và tín hiệu âm thanh trong trình duyệt tạm, cắt và hoàn tác, chỉnh màu, thêm chữ và logo, xuất đoạn WebM, đọc lại kích thước, thời lượng, màu và biên độ âm thanh rồi tải lại dự án khi ngoại tuyến.
