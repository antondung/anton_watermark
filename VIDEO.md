# Edit video trong ứng dụng Thượng Thụy

Mở `chay-app-tren-may-tinh.bat` hoặc chạy `node server.mjs` rồi vào [ứng dụng trên máy](http://localhost:3456/). Cài thư viện bằng `npm ci --ignore-scripts --prefix parish-push` trước khi chạy Node lần đầu. Đăng nhập tài khoản **Truyền thông** rồi chọn **Khu vực làm việc Ban Truyền thông → Dựng video**. Xem [phân quyền](GIAO-XU.md). Có thể chuyển từ thanh công cụ ảnh sang video và quay lại bằng mũi tên góc trái. Phiên ảnh được giữ trong trang.

Nên dùng Chrome hoặc Edge trên máy tính qua localhost hoặc HTTPS. Chế độ xem nhẹ giảm kích thước khung xem trước. Độ phân giải xuất đặt riêng trong hộp thoại **Xuất video**.

Để bật AI, xem [Hướng dẫn cài AI cho localhost và anton.duwn.id.vn](VIDEO-AI.md). Các chức năng dựng, chỉnh màu, nhập SRT và xuất video vẫn dùng được khi chưa cài mô hình.

## Dựng nhanh

1. Bấm **Nhập tệp** hoặc thả video, ảnh, âm thanh, phụ đề SRT vào cửa sổ. Clip hình được nối ở rãnh chính. Âm thanh được đặt từ vạch phát. SRT giữ thời gian trong tệp. Kéo lại từ thư viện để đặt một bản sao vào rãnh khác.
2. Chọn clip rồi kéo hai mép để cắt. Kéo giữa clip để di chuyển. Giữ Shift để chọn thêm và Ctrl khi kéo để nhân đôi. Dùng **Dòng 1 → Thêm dòng** để tạo phiên bản khác cùng thư viện.
3. Chọn **Cơ bản** để chỉnh vị trí, tỉ lệ, tốc độ, lật, đảo chiều, hòa trộn và mặt nạ cắt. Kéo trực tiếp trong khung xem trước để đặt vị trí lớp đã chọn. Chọn hình thoi bên cạnh thông số để ghi mốc, chuyển tới thời gian khác rồi sửa tiếp. Mở **Chuyển động** để đi đến từng mốc hoặc tạo hiệu ứng vào, ra và hòa tan.
4. Chọn **Video → Làm mịn** để chỉnh da trong lúc xem trước. Trong **Màu** có 148 LUT, 370 màu Meitu, HSL, đường cong Y/R/G/B và vòng màu. Nút chấm màu phóng to vùng dưới con trỏ và chọn dải HSL gần nhất trên hình tổng hợp. Dùng hình thoi ở các trục vòng màu để ghi mốc. **Mặt nạ chỉnh màu** có chữ nhật, elip, chữ, cọ và bút đa giác. Vẽ trên khung nhỏ của lớp đã chọn, điều chỉnh viền mềm hoặc đảo vùng. Mặt nạ cắt hình hoạt động độc lập.
5. Thêm chữ, đồ họa hoặc **Logo GX**. Khi chỉnh chữ, chọn **Đọc phông trên máy** và cấp quyền nếu trình duyệt hỗ trợ [Local Font Access](https://developer.mozilla.org/en-US/docs/Web/API/Window/queryLocalFonts). Khi quyền còn hiệu lực, trình dựng quét lại khi trở về cửa sổ và mỗi 5 giây lúc bảng chữ đang hiện. Danh sách **Máy tính** tách riêng với **Kho chữ ứng dụng**. Thời điểm nhận phông vừa cài còn tùy bộ nhớ đệm của trình duyệt và hệ điều hành.
6. Ở **Âm thanh**, chỉnh âm lượng, tách âm thanh khỏi video, giảm nhiễu lúc ngắt lời hoặc cân mức RMS. Giữ Shift chọn nhiều clip có âm thanh để giảm nhiễu hay cân âm lượng cùng lúc. Nút **Giảm nhiễu AI** tạo rãnh lời nói mono riêng. Hai tùy chọn kênh giữa và kênh bên dùng phép cộng trừ stereo. Với nguồn mono, phần chênh lệch bằng 0. Đổi tốc độ cũng đổi cao độ.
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

Bấm đúp clip ghép để sửa bên trong. **Thoát nhóm** trở về dòng chính. Lớp hình, chữ, đồ họa và các hiệu ứng, màu, chuyển cảnh gắn với clip con đi cùng nhóm. Chọn nhóm để chỉnh **Màu** hoặc **Chuyển động → Vào / Ra / Kết hợp** cho cả nhóm. Rã nhóm giữ các clip con trong phạm vi đã cắt và bỏ hiệu ứng đặt trên cả nhóm. Hỗ trợ một cấp nhóm.

Thả WebM có kênh alpha vào rãnh **Lớp phủ** phía trên video nền. Trình dựng ghép độ trong suốt của nguồn vào hình khi xem và xuất. Video xuất có nền của dự án. Trên thanh thời gian, bật tắt hút về cuối rãnh chính, bám mốc và xem theo con trỏ. Có thể kéo hai mép I/O hoặc kéo dải xanh giữa hai mốc để dời cả vùng.

### AI âm thanh và phụ đề

- Chọn clip có tiếng, mở **AI âm thanh → Tách giọng**. Nghe trước giọng và nhạc, tải WAV hoặc chọn rãnh phát. **Giữ phần còn lại ở rãnh tắt tiếng** cho phép bật lại sau. Chỉ khi thêm kết quả vào dòng thời gian thì clip gốc mới tắt tiếng. Ctrl+Z hoàn tác thay đổi.
- **Phụ đề tự động** nhận giọng từ clip, cả dòng hoặc vùng I/O. Chọn ngôn ngữ, độ dài mỗi câu và chế độ tô sáng từ. Có thể sửa câu, tải SRT/TXT và đưa vào rãnh chữ trống. Câu đã sửa hiển thị nguyên câu để tránh tô nhầm từ.
- **Giọng Việt** tạo thuyết minh từ văn bản. **Nhân bản giọng** lấy mẫu 3–8 giây từ clip, tệp hoặc micrô. Hãy dùng giọng của chính mình hoặc có sự đồng ý của người nói. Chọn đoạn rõ, một người, ít nhạc. Nghe thử trước khi thêm tại vạch phát. Tối đa 800 ký tự mỗi lượt.
- **Giảm nhiễu** trong cửa sổ AI lọc giọng nói cả khi đang nói. Tác vụ này có thể làm mất nhạc và không gian stereo. Giữ bản gốc để đối chiếu. Kiểm tra lời, tên riêng, âm sắc và thời gian sau khi dùng AI.

### Dữ liệu và khả năng tương thích

- Dựng và kết xuất chạy trong trình duyệt. **AI âm thanh** trên web gửi phần âm thanh đã chọn và nội dung cần đọc đến máy chủ cùng tên miền qua HTTPS. Chế độ localhost chạy AI trên máy này.
- **Menu** cho phép mở lại và xóa dự án khác. Kéo thanh phân cách trên máy tính để lưu bố cục riêng theo dự án. Dùng **Menu → Bố cục** để đặt lại. Dữ liệu và bản sao tệp nguồn nằm trong IndexedDB, riêng từng trình duyệt, hồ sơ và địa chỉ truy cập. Đợi **Đã lưu trên máy** trước khi đóng. Xóa dữ liệu trang web, dùng chế độ riêng tư hoặc hết hạn mức lưu trữ có thể làm mất dự án. Hãy giữ tệp gốc.
- Trang kiểm tra phiên Truyền thông khi mở trình dựng. **Menu → Bộ nhớ đệm** cho phép xóa thủ công hoặc giữ tài nguyên bổ sung 1, 7, 30, 90 ngày hoặc vô thời hạn. Dọn khi kích hoạt, thay cài đặt hoặc mở lại trang sau một giờ. Tệp dự án và mô hình AI nằm ngoài bộ đệm này. Khi mở lại dự án, cần kết nối để xác minh phiên và tải tài nguyên.
- Cần WebCodecs cho video và WebGL 2 để chỉnh màu. Trình duyệt và thiết bị quyết định codec, alpha WebM, mức phân giải, fps và dung lượng thực tế. 4K và 60 fps là tùy chọn cấu hình. Đã kiểm tra xuất video ngắn trên Chrome Windows, chưa kiểm chứng 4K/60 fps hoặc phần cứng di động.
- Không có watermark bắt buộc. Hãy dùng tư liệu, phông và âm thanh mà bạn có quyền sử dụng.

## Đối chiếu với CatCut

Đã kiểm tra [cây tệp tại tag v1.0.4](https://github.com/datnvpnp/CatCut/tree/e7dfb7b32ab0958757003c8987336f2dbe0d1f45) và [ghi chú phát hành](https://github.com/datnvpnp/CatCut/releases/tag/v1.0.4). Tag chỉ có hai README và tám hình minh họa. README tiếng Việt tại tag vẫn nhắc v1.0.3 ở mục tải về. Mốc tính năng ở đây lấy theo ghi chú v1.0.4. [Tác giả công bố phần mềm nguồn đóng](https://github.com/datnvpnp/CatCut#license). Phần web được triển khai độc lập theo các thao tác công khai, không chứa trình cài đặt, mã nội bộ hay tài nguyên CatCut. Không có thông tin công khai đủ để khẳng định thuật toán bên trong hai ứng dụng giống nhau.

| Nhóm chức năng công khai | Cách thực hiện trong ứng dụng |
| --- | --- |
| Timeline nhiều rãnh, nhiều dòng, clip ghép, keyframe, I/O | Mô hình thời gian theo giây trong `timeline.js`. Khi tách, nội suy giá trị ở điểm cắt và tính lại vị trí nguồn theo chiều phát. Bố cục kéo chỉnh trên máy tính được lưu cùng dự án. |
| Xem trước và xuất | `media.js` giải mã khung theo thời gian nguồn. `render.js` dùng chung phép ghép Canvas 2D cho xem và xuất. `export.js` mã hóa từng khung theo fps và phối âm stereo 48 kHz từng đoạn. |
| Màu và da | Bộ xử lý WebGL 2 của ứng dụng ảnh, HSL 8 dải, vòng màu theo vùng sáng, Log thu hẹp vùng tác động, đường cong Hermite, mặt nạ hình và mặt nạ vẽ bằng Canvas. |
| Xử lý tiếng | Tách rãnh, giảm nhiễu khi nghỉ, cân RMS, HTDemucs tách giọng và phần nền, bộ lọc giọng ONNX. |
| Thư viện, phụ đề và AI | Tài nguyên ứng dụng, nhập và xuất SRT, faster-whisper, đọc tiếng Việt và nhân bản bằng VieNeu. Chưa có kho hiệu ứng, bốn giọng gốc, Footage Finder hay khả năng mở tệp dự án riêng của CatCut. |

### Thành phần bên thứ ba

- [Mediabunny 1.66.8](https://www.npmjs.com/package/mediabunny/v/1.66.8), bản trình duyệt nguyên gốc trong `webapp/vendor/mediabunny`. [Mã nguồn cùng phiên bản](https://registry.npmjs.org/mediabunny/-/mediabunny-1.66.8.tgz) và [giấy phép MPL 2.0](webapp/vendor/mediabunny/LICENSE).
- [Lucide Static 0.544.0](https://www.npmjs.com/package/lucide-static/v/0.544.0), các biểu tượng SVG đã ghép thành sprite. [Giấy phép](webapp/video/LUCIDE-LICENSE).

### Kiểm thử

Chạy `node test-engine.mjs` và `node test-video.mjs`. Bài thử trên Chrome cần Chrome cài sẵn và tự chạy máy chủ cục bộ với tài khoản tạm. Mở PowerShell trong thư mục dự án rồi chạy các lệnh sau.

```powershell
npm ci --prefix parish-push --ignore-scripts
npm install --prefix .tmp-video --no-audit --no-fund --ignore-scripts playwright-core@1.61.1
$env:NODE_PATH = (Resolve-Path .tmp-video/node_modules).Path
node test-video-browser.mjs
node test-video-tools.mjs
node test-video-ai.mjs
# Các bài thử sau cần cài mô hình AI trước
node test-video-ai-browser.mjs
node test-video-ai-web.mjs
```

Bài thử tạo video và tín hiệu âm thanh trong trình duyệt tạm, cắt và hoàn tác, chỉnh màu, thêm chữ và logo, xuất đoạn WebM, đọc lại kích thước, thời lượng, màu và biên độ âm thanh rồi kiểm tra quyền khi mất kết nối và mở lại dự án khi có mạng.

Các bài thử bổ sung kiểm tra điểm ảnh WebM VP9 có alpha, mặt nạ cọ và bút, phông ứng dụng, clip ghép, dọn đệm, chuyển dự án, phụ đề tiếng Việt, lọc nhiễu, tách giọng, tạo giọng mẫu và đọc lại MP4. Bài thử web mô phỏng proxy HTTPS trên máy và truyền nhiều phần qua API. Toàn bộ dùng dữ liệu tổng hợp.
