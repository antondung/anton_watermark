# Tài khoản, công việc và lịch lễ

## Dùng thử tại máy

Chạy `chay-thu-giao-xu.bat`, giữ cửa sổ mở và vào [bản thử](http://127.0.0.1:4780/). Đã có dữ liệu lịch 2027 trên máy. Lần chạy lại giữ nguyên tài khoản và nội dung đã nhập.

1. Khi máy chủ chưa có tài khoản, bấm **Khởi tạo** ở góc phải. Nhập họ tên, tên đăng nhập không dấu và mật khẩu từ 10 ký tự để tạo tài khoản Điều hành đầu tiên. Chỉ máy chủ cục bộ có thể khởi tạo khi chưa có tài khoản.
2. Mở **Thành viên**, tìm theo họ tên hoặc tên đăng nhập, bấm vào hồ sơ. Chọn tài khoản theo tên đăng nhập hoặc tạo tài khoản ngay trong hồ sơ. Chọn **Thành viên** hoặc **Ban Điều hành**, kiểm tra thông tin rồi bấm **Lưu hồ sơ**. Cũng có thể đặt lại mật khẩu hoặc khóa tài khoản đã gắn tại đây.
3. Bấm chữ cái tên mình để đổi mật khẩu hoặc đăng xuất. Để thử hai ban cùng lúc, mở một cửa sổ riêng tư cho tài khoản thứ hai. Các tab trong cùng hồ sơ trình duyệt dùng chung phiên.

## Quyền truy cập

Mọi người có thể xem **Tổng quan** và **Lịch lễ**. Tên người được phân công và ghi chú trên lịch lễ được hiển thị công khai. Khách không thấy công việc trong điều hướng, trang tổng quan, kết quả tìm kiếm hay dữ liệu API.

| Thao tác | Khách | Thành viên | Ban Điều hành | Ban Điều hành thuộc Truyền thông |
|---|---|---|---|---|
| Xem lịch lễ, thánh ca | Có | Có | Có | Có |
| Xem công việc | Không | Có | Có | Có |
| Xem hộp thư đề xuất và khiếu nại ẩn danh | Không | Không | Có | Có |
| Thêm, sửa, xóa việc hoặc lễ, phân công, duyệt đổi lịch | Không | Không | Có | Có |
| Quản lý thành viên, phân quyền và khóa tài khoản | Không | Không | Có | Có |
| Bảng tin, gửi thư ẩn danh, đăng ký đổi lịch, nhắc lịch | Không | Có | Có | Có |
| Sử dụng công cụ ảnh, video và AI | Không | Không | Không | Có |

Bấm **Đăng ký** trên thanh đầu trang hoặc mở [trang đăng ký](https://anton.duwn.id.vn/#register). Điền họ tên, tên đăng nhập, mật khẩu và xác nhận mật khẩu. Đăng ký thành công sẽ đăng nhập vào tài khoản **Thành viên**. Chỉ Điều hành có thể phân quyền. Các ban có cùng quyền khi được chọn **Ban Điều hành**. Hồ sơ thuộc Truyền thông có thêm quyền truy cập công cụ ảnh và video khi được cấp quyền này. Tài khoản Điều hành đầu tiên luôn giữ quyền quản lý. Chỉ chủ tài khoản này có thể thay đổi liên kết của chính nó. Khi có tên trong danh sách, báo tên đăng nhập cho Điều hành để liên kết đúng hồ sơ nhận nhắc lịch. Hệ thống không tự liên kết theo họ tên.

Trang kiểm tra thay đổi mỗi 20 giây và khi quay lại cửa sổ. Nếu hai người cùng sửa một mục, lần lưu sau sẽ bị chặn để giữ nội dung đã lưu trước. Sao chép phần vừa nhập trước khi đóng và mở lại mục đó.

## Danh sách thành viên

- Chỉ Điều hành xem được danh sách. Ô **Sơ đồng hành** nằm trên cùng, tiếp theo là **Ban Điều hành**, **Thành viên đàn** và **Thành viên**. Mỗi người có thể tham gia nhiều ban. Những người đã xuất hiện ở các ô trên được loại khỏi danh sách **Thành viên**.
- Hồ sơ đã có thể được chọn khi giao việc hoặc xếp lịch lễ. Muốn nhận thông báo và thấy lịch của mình, người được phân công cần có tài khoản liên kết. Trước khi lưu liên kết, đối chiếu đúng tên đăng nhập. Liên kết sẽ chuyển các việc đang mở và lịch từ hôm nay sang tài khoản được chọn. Chức vụ ghi trên hồ sơ không tự cấp quyền.
- Danh sách được lưu riêng trong `member-directory.json` ở thư mục dữ liệu máy chủ. Tên đã sửa, quyền và liên kết tài khoản nằm trong kho dữ liệu của từng môi trường. Quyền của hồ sơ chuyển theo liên kết. Khi gỡ liên kết, tài khoản thông thường trở về quyền Thành viên. Khi máy chủ chưa có danh sách, đăng nhập bằng tài khoản Điều hành, mở **Thành viên → Nhập danh sách** và chọn tệp `member-directory.json` từ máy đã nhập Excel. Hệ thống chỉ nhận hồ sơ và không ghi đè danh sách hiện có. File Excel gốc và danh sách này được loại khỏi Git. Trên máy nhập, có thể chạy lại `py -3 parish-data/import-members.py` để đọc lại tệp gốc đúng cấu trúc. Cần Python và openpyxl. Kiểm tra lại các liên kết nếu sửa tên trong nguồn.

## Lịch hát và phân công

**Tất cả lễ** giữ 497 dòng của 365 ngày từ hai bản Lịch hát 2027 trùng khớp. Mỗi dòng là một mẫu lễ hoặc chỉ dẫn trong lịch. Các mẫu tùy chọn trong cùng ngày có thể có bài hát riêng. **Chúa nhật & lễ trọng** lấy 56 dòng Chúa nhật và 20 dòng lễ trọng kể cả lễ vọng, loại 24 dòng lễ kính của trang tính rút gọn. Con số trên mỗi tab tính theo tháng đang xem.

- Bấm ngày trên lịch tháng hoặc dùng **Danh sách** để xem tên bài, số bài, lời dẫn và tác giả theo sáu phần. Dùng **Ctrl + K** để tìm cả năm, kể cả khi gõ tiếng Việt không dấu.
- Chọn đúng mẫu, bấm **Phân công** để nhập giờ, địa điểm, người phụng vụ, hai bài đọc, hát đáp ca, lời nguyện và hát lễ. Có thể ghi nhiều tên vào mỗi ô. Giờ và người phục vụ ban đầu đều trống. Chỉ lễ có giờ mới được tính vào số lễ đã ấn định giờ trên trang tổng quan.
- Mở **Chi tiết** để sao chép nội dung. **Nhân bản** tạo bản sao sang tuần sau để chỉnh trước khi lưu. Lễ mới vào tab rút gọn nếu ngày là Chúa nhật hoặc được đánh dấu lễ trọng.
- Theo trang Tra cứu của Excel, từ 28/11 đến 31/12/2027 cần đối chiếu thêm lịch riêng của Hà Nội. Các dòng có dấu * hiển thị cảnh báo. Một số mục đáp ca và tung hô là gợi ý theo tài liệu gốc.

## Bảng tin và đổi lịch

- Sau khi đăng nhập, vào **Bảng tin chung** để đăng bài, phản hồi và đổi lịch. Bài viết thường hiển thị tên.
- **Đề xuất ẩn danh** và **Khiếu nại ẩn danh** đi thẳng vào hai thẻ riêng của Ban Điều hành. Ứng dụng chỉ xác minh phiên khi gửi. Bản ghi không chứa tên hay mã người gửi. Chỉ Điều hành đọc, ghi chú và đóng thư, kể cả người gửi thường cũng không xem lại được. Tránh tự ghi thông tin nhận dạng trong nội dung. Dữ liệu cũ được bỏ trường tên và mã người gửi khi máy chủ đọc kho dữ liệu. Các bản sao lưu cũ và nhật ký proxy có thể vẫn chứa thông tin nhận dạng.
- Trong **Công việc → Giao cho thành viên**, tìm theo tên, tài khoản hoặc ban và chọn một hay nhiều người. Chỉ những người được chọn nhận thông báo. Tên nhập thủ công chỉ hiển thị trên công việc.
- Trong **Lịch lễ → Phân công**, chọn tài khoản dưới từng vai trò để liên kết với **Lịch của tôi**. Mỗi ô có thể liên kết với một tài khoản. Sửa tên bằng tay sẽ chuyển ô về nhập thủ công.
- Mở lễ cần đổi hoặc vào **Bảng tin chung → Đăng ký đổi lịch**. Lịch đã liên kết chỉ cho phép chính người được phân công hoặc Điều hành mở yêu cầu. Nếu tên được nhập thủ công, Điều hành cần kiểm tra người đăng khi duyệt.
- Thành viên khác bấm **Nhận thay** và có thể đề nghị đổi bằng một buổi đã liên kết với tài khoản của mình. **Điều hành** chọn **Duyệt đổi lịch** hoặc **Từ chối**. Hệ thống kiểm tra lại cả hai phần phân công trước khi cập nhật để tránh ghi đè lịch vừa thay đổi.

## Nhắc lịch qua chuông và thông báo đẩy

- Khi lưu phân công **Bài đọc 1** hoặc **Bài đọc 2**, tài khoản mới được chọn nhận thông báo ngay qua chuông và các thiết bị đã bật Web Push. Nếu đúng lúc có lời nhắc định kỳ, hai thông báo được gộp lại. Sửa ghi chú mà giữ nguyên người đọc không gửi lại. Tên nhập tay hoặc hồ sơ chưa liên kết chưa thể nhận thông báo.
- Máy chủ kiểm tra lịch mỗi phút. Chuông và Web Push chỉ nhắc tài khoản đã liên kết, kể cả khi nhiều thành viên có cùng tên. Mỗi người nhận một lời nhắc cho các vai trò của mình trong cùng lễ ở mỗi mốc trước 6 ngày, trước 3 ngày và trong ngày lễ. Khi duyệt đổi lịch, lời nhắc chuyển sang người nhận thay. Công việc có thông báo khi giao, đồng thời được nhắc theo ba mốc trên nếu có thời hạn và chưa hoàn thành. Giờ mặc định là 06 giờ theo giờ Việt Nam. Nếu lễ sớm hơn 07 giờ thì lời nhắc trong ngày đến trước lễ một giờ, sớm nhất là đầu ngày.
- Chuông trên web lưu lịch sử 30 ngày. Để nhận thêm trên từng thiết bị, đăng nhập, bấm **chuông → Bật thông báo trên thiết bị** rồi cho phép thông báo. Mở cùng mục để tắt. Đăng xuất sẽ hủy nhận tin trên trình duyệt đó. Mở một thông báo để xem chi tiết lễ.
- Dùng HTTPS hoặc địa chỉ cục bộ. Trên iPhone, thêm vào Màn hình chính rồi mở ứng dụng từ đó. Cần giữ tiến trình Node hoạt động và cho phép kết nối ra dịch vụ Web Push của trình duyệt. Nếu máy chủ chạy lại trong ngày nhắc, hệ thống kiểm tra lại các mốc còn hiệu lực. Lời nhắc trong ngày dừng khi đến giờ lễ đã nhập.
- Khóa VAPID được tạo một lần. Sao lưu riêng tệp `reminders.json` cùng dữ liệu ứng dụng, tránh để lộ khóa và địa chỉ đăng ký thiết bị. Bản thử dùng `trial-reminders.json`. Có thể cấu hình `PARISH_PUSH_SUBJECT` bằng địa chỉ HTTPS hoặc mailto của quản trị viên.

## Dữ liệu và máy chủ

- `import-parish.py` đọc hai tệp Excel gốc ở thư mục dự án bằng Python 3, kiểm tra hai lịch và ghi `parish-data/calendar-2027.json`. Mã phân loại màu áp dụng riêng cho hai tệp này. Việc nhập không sửa Excel và không tạo tên người, giờ lễ hay đầu việc. Repo đã có lịch gốc trích xuất với các ô giờ lễ và người phục vụ để trống. Khi dùng `PARISH_DATA_DIR` riêng, sao chép tệp `calendar-2027.json` vào thư mục đó trước khi khởi động.
- Lịch được nhập một lần vào kho làm việc. Chạy lại công cụ trích xuất không ghi đè các chỉnh sửa, thêm hoặc xóa đã lưu. Bản chạy thử dùng `trial.json` và `trial-users.json`. Dữ liệu không gắn nhãn mẫu của bản thử cũ được giữ khi khởi tạo. Bản thường dùng `parish.json` và `users.json`. Trong `parish-data`, chỉ `calendar-2027.json` được đưa lên Git. Tài khoản, bài viết, phân công, khóa thông báo, dữ liệu thử và hai tệp Excel được lưu riêng.
- Bản Git đã đóng gói Web Push trong `parish-push/vendor`. Dùng một tiến trình `node server.mjs` hoặc `npm start`, bỏ `LOCAL_PREVIEW`, đặt `PARISH_DATA_DIR` ở thư mục ghi được ngoài `webapp` và sao lưu riêng. Tạo tài khoản Điều hành đầu tiên trực tiếp qua localhost trên máy chủ. Dữ liệu thử và tài khoản thử không tự chuyển sang dịch vụ thật.
- Khi cập nhật thư viện Web Push, chạy `npm ci --ignore-scripts --prefix parish-push` rồi `npm run build --prefix parish-push` trên máy phát triển. Đưa bản đóng gói mới và giấy phép lên Git. Workflow Anton CI kiểm tra khởi động và API lịch trên bản sao sạch.
- Chuyển tiếp `/api/parish/events` về Node và tắt bộ đệm phản hồi của proxy cho đường dẫn này để trình duyệt nhận tín hiệu cập nhật chuông ngay.
- Cấu hình HTTPS và chuyển toàn bộ tên miền về Node, kể cả HTML, tập lệnh, tài nguyên, `/api/parish` và `/api/video-ai`. Cần giữ nguyên Host, Origin, Cookie, Set-Cookie, Content-Type và X-Parish-Revision. Proxy tin cậy đặt X-Forwarded-Proto thành https, hạn chế cổng gốc và tắt cache cho API. Phiên đăng nhập hết hạn sau 12 giờ hoặc khi máy chủ khởi động lại.
- Khi tải hoặc mở lại công cụ ảnh và video, máy chủ kiểm tra quyền Điều hành và hồ sơ Truyền thông đã liên kết. Tránh phục vụ trực tiếp các tệp trong `webapp` qua hosting tĩnh vì sẽ bỏ qua kiểm tra. Xem [hướng dẫn video AI](VIDEO-AI.md).
