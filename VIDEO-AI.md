# Cài AI cho Edit video

Bản web dùng JavaScript để dựng phim trên thiết bị. Node.js nhận yêu cầu tại `/api/video-ai` và chạy mô hình CPU bằng Python trên cùng máy chủ. Có thể dùng localhost hoặc [anton.duwn.id.vn](https://anton.duwn.id.vn/). Chỉ đưa thư mục `webapp` lên hosting tĩnh sẽ thiếu API.

Cài phụ thuộc của máy chủ bằng `npm ci --ignore-scripts --prefix parish-push`. Chỉ tài khoản [Ban Truyền thông](GIAO-XU.md) được dùng phần này, kể cả khi API không yêu cầu thêm mã AI.

## Cài trên máy chạy Node

Dùng Node.js 22 hoặc 24, Python 3.11 x64 kèm venv và pip. Đã thử trên Windows với Node 24 và Python 3.11. Tải lần đầu cần mạng, khoảng 1,07 GB cho trọng số, thêm dung lượng cho thư viện và tệp tạm. Cấu hình tham khảo để bắt đầu thử là CPU 4 nhân, RAM 8 GB, trống 5 GB. Đo lại trên máy triển khai với thời lượng thực tế. Thời gian xử lý phụ thuộc CPU và độ dài clip.

- **Windows** chạy `cai-ai-video.bat` trong thư mục repo. Sau đó chạy `chay-app-tren-may-tinh.bat` hoặc `node server.mjs`.
- **Linux x86-64** chạy từ thư mục repo với Python 3.11 và gói venv đã cài. Dùng cùng tài khoản hệ thống chạy dịch vụ. Đã kiểm tra việc phân giải gói Linux, chưa chạy mô hình trên Linux.

```sh
sh cai-ai-video.sh
node server.mjs
```

Bộ cài tạo `.video-ai`, cài [thư viện](video-ai/requirements.txt), tải các phiên bản cố định trong [models.json](video-ai/models.json) và kiểm tra SHA-256. Chạy lại để sửa tệp thiếu hoặc hỏng. Giữ `models/video-ai` khi cập nhật ứng dụng. Tạo lại venv khi thay hệ điều hành hoặc đường dẫn cài đặt. Không đưa các thư mục này vào Git hoặc thư mục tĩnh. Thử tại [localhost](http://localhost:3456/) bằng **Dựng video → AI âm thanh → Giọng Việt**.

## Cấu hình anton.duwn.id.vn

1. Cập nhật cả repo, cài mô hình trên máy chạy dịch vụ, khởi động lại `server.mjs` từ thư mục gốc. Cổng HTTP mặc định là 3456, thay đổi bằng `PORT`. Dịch vụ có thêm HTTPS nội bộ ở 3443, thay đổi bằng `HTTPS_PORT`.
2. Đặt biến môi trường `VIDEO_AI_KEY` cho tiến trình Node bằng một mã dài ngẫu nhiên riêng. Nếu bỏ trống, máy chủ in mã mới khi khởi động. Giữ riêng nhật ký dịch vụ. Người dùng điền mã trong cửa sổ AI. Mã chỉ nằm trong phiên trang. Localhost trực tiếp không cần mã. Khi bỏ yêu cầu mã cho Ban Truyền thông bằng `VIDEO_AI_PUBLIC=1`, hãy giới hạn lưu lượng ở proxy và tính đến việc thành viên ban có thể dùng CPU và các giọng mà máy chủ cung cấp.
3. Chuyển HTTPS của tên miền đến Node qua proxy hoặc tunnel. Giữ `Host: anton.duwn.id.vn`, đặt `X-Forwarded-Proto: https` ở proxy tin cậy, chuyển tiếp Origin, Content-Type, X-Video-AI và X-AI-*. Hạn chế truy cập trực tiếp cổng gốc. Dùng một tiến trình Node cho API vì trạng thái tác vụ nằm trong bộ nhớ. Chuyển toàn bộ yêu cầu, kể cả tệp tĩnh và Cookie, qua Node để kiểm tra quyền. Tắt cache CDN cho API và làm mới `/sw.js`, HTML, JS và CSS khi phát hành.
4. Đăng nhập tài khoản Truyền thông, sau đó mở [trạng thái AI](https://anton.duwn.id.vn/api/video-ai) sau khi triển khai. Phản hồi cần có `"remote":true`, `"ready":true`, danh sách giọng và mặc định `"locked":true`. Nếu nhận HTML hay 404, kiểm tra tuyến proxy. Với 403 kiểm tra Host, HTTPS, Origin và mã AI. Với 413 kiểm tra giới hạn dung lượng. Nếu `ready` là false, chạy lại bộ cài và kiểm tra quyền đọc thư mục mô hình.
5. Thử tạo một câu bằng **Giọng Việt**, nghe thử, thêm vào dòng thời gian rồi tạo **Phụ đề tự động**. Tác vụ đã đăng nhập bằng mã không cần API của dịch vụ AI bên ngoài.

Ví dụ cho Nginx khi máy chủ web đã có TLS và phục vụ `webapp` riêng. Đặt khối sau bên trong `server` của tên miền và chỉnh cổng theo dịch vụ.

```nginx
location = /api/video-ai {
    client_max_body_size 10m;
    proxy_pass http://127.0.0.1:3456;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto https;
    proxy_cache off;
}
```

## Giọng đọc

Bộ VieNeu đã kiểm thử cung cấp 11 giọng. Bốn lựa chọn mặc định đầu tiên là Mỹ Duyên, Trúc Ly, Anh Khôi và Mai Anh. Đợt cài đặt tiếp theo tự lập lại danh sách từ preset của phiên bản VieNeu đã cài. Các giọng Quỳnh Vy, Thảo Chi, Đăng Khôi và Khánh Linh trong [CatCut v1.0.4](https://github.com/datnvpnp/CatCut/releases/tag/v1.0.4) không có trong gói này.

Có thể đưa giọng được phép dùng lên đầu danh sách bằng cách đặt một cặp tệp trong `models/video-ai/speakers/`. Dùng tên cơ sở giống nhau dài 1–64 ký tự gồm chữ Latin không dấu, số, dấu gạch ngang hoặc gạch dưới. Ví dụ `01-doc-truyen.wav` chứa 3–8 giây một người nói rõ và `01-doc-truyen.json` chứa thông tin sau khi đã được đồng ý cho dùng giọng trên dịch vụ.

```json
{"name":"Giọng đọc truyện","description":"Giọng riêng của nhóm","consent":true}
```

Đóng rồi mở lại cửa sổ AI để cập nhật. Các cặp được xếp theo tên tệp. Mẫu WAV được giữ trên máy chủ, người dùng có mã có thể tạo lời đọc theo mẫu. Tên và mô tả hiển thị trong danh sách công khai. Không đặt thông tin riêng tư ở đây. Kết quả tổng hợp có thể khác mẫu.

## Dữ liệu và giới hạn

- Clip gốc và dự án nằm trong trình duyệt. Khi bấm chạy AI, trình duyệt chỉ gửi âm thanh cần xử lý ở dạng PCM 48 kHz stereo hoặc văn bản và thông số tác vụ tới máy chủ cùng tên miền. Không ghi nội dung, mã hoặc các tiêu đề yêu cầu vào nhật ký proxy. Dữ liệu đi qua hạ tầng HTTPS của trang.
- Mỗi lượt xử lý tối đa 20 phút, một lượt tại một thời điểm. Trên web, âm thanh truyền từng phần tối đa 8 MiB và trình duyệt kiểm tra tiến độ từng giây. Một phút PCM chiếm khoảng 11,52 MB. Dùng I/O cho phụ đề hoặc tách clip để giảm thời gian gửi. Giữ trang mở khi chạy.
- Máy chủ dọn thư mục tạm sau khi nhận kết quả hoặc hủy. Phiên web không có hoạt động hết hạn sau 5 phút. Khi khởi động và mỗi ngày, máy chủ dọn thư mục tạm AI bỏ lại hơn 24 giờ. Tệp do người dùng thêm vào dự án tiếp tục nằm trong bộ nhớ trình duyệt của dự án.
- [HTDemucs](https://huggingface.co/StemSplitio/htdemucs-ft-vocals-onnx) ước lượng giọng trên các đoạn chồng lấn. Phần nền là tín hiệu gốc trừ giọng đã căn thời gian. [faster-whisper](https://github.com/SYSTRAN/faster-whisper) dùng mô hình [small](https://huggingface.co/Systran/faster-whisper-small), CPU int8 và thời gian theo từ. [VieNeu-TTS v3 Nano](https://huggingface.co/pnnbao-ump/VieNeu-TTS-v3-Nano) tạo giọng Việt và cung cấp mô hình ONNX lọc nhiễu giọng. Xem [cách dựng và các bài kiểm thử](VIDEO.md).
