# Kết nối Fanpage với Bảng tin công khai

Website đọc bài một chiều từ [Fanpage Giới trẻ Thượng Thụy](https://www.facebook.com/profile.php?id=61576388163787) và ghép theo ngày đăng với bài do Ban Truyền thông viết trên web. Chỉ tài khoản quản trị cao nhất của website được cấu hình kết nối. Khách và thành viên không cần đăng nhập Facebook để đọc nội dung trên web.

## 1. Kiểm tra quyền trên Facebook

Dùng tài khoản Facebook của bạn có quyền quản lý Trang. Nếu cần kiểm tra, chuyển sang hồ sơ Trang, vào **Cài đặt & quyền riêng tư → Cài đặt → Thiết lập Trang → Quyền truy cập Trang**. Nếu không có quyền, nhờ người đang kiểm soát Trang cấp quyền phù hợp và chấp nhận lời mời bằng tài khoản của bạn. Với Trang thuộc doanh nghiệp, kiểm tra thêm quyền trong Meta Business Suite.

[Hướng dẫn về quyền truy cập Trang của Meta](https://vi-vn.facebook.com/business/learn/lessons/facebook-creator-page-roles) giải thích từng cấp độ. Dùng chính tài khoản quản lý Trang để cấp quyền ứng dụng. Không chia sẻ mật khẩu Facebook, mã xác thực hay quyền kiểm soát toàn bộ Trang với người hỗ trợ.

## 2. Lấy mã đọc bài cho đúng Trang

1. Vào [Meta for Developers](https://developers.facebook.com/apps/). Tạo ứng dụng riêng cho nhóm hoặc chọn ứng dụng đang dùng với Pages API. Chọn trường hợp sử dụng hỗ trợ quản lý Trang và cấp quyền cho ứng dụng. Tài khoản thiết lập nên có vai trò quản trị hoặc phát triển ứng dụng. Xem [các cấp độ truy cập và xét duyệt của Meta](https://developers.facebook.com/docs/graph-api/overview/access-levels/) nếu bảng điều khiển yêu cầu xác minh hoặc App Review.
2. Vào [Graph API Explorer](https://developers.facebook.com/tools/explorer/), chọn đúng ứng dụng vừa tạo và chọn **Get User Access Token**. Chọn `pages_show_list` để chọn Trang, `pages_read_engagement` để đọc bài của Trang và `pages_manage_metadata` nếu muốn nhận cập nhật qua Webhook. Đăng nhập, chọn đúng Fanpage và chấp thuận. Website không yêu cầu quyền đăng bài hoặc đọc tin nhắn.
3. Chạy `GET /me/accounts?fields=id,name` với mã người dùng để tìm Trang. Trong **Người dùng hoặc Trang**, chọn **Giới Trẻ Giáo xứ Thượng Thuỵ - TGP Hà Nội** để lấy **Page Access Token**. Chạy `GET /me?fields=id,name` với mã vừa chọn. Kết quả phải hiện tên Fanpage và ID Trang `580172608523614`. Số `61576388163787` nằm trong liên kết Facebook công khai của cùng Trang. Dùng ID do Graph API trả về khi kiểm tra mã. [Hướng dẫn của Meta về mã Trang và Webhook](https://developers.facebook.com/docs/graph-api/webhooks/getting-started/webhooks-for-pages/) có các bước dùng Explorer.
4. Để dùng lâu dài, hãy tạo mã Trang từ mã người dùng dài hạn theo [quy trình của Meta](https://developers.facebook.com/documentation/facebook-login/guides/access-tokens/get-long-lived). Khi có mã người dùng dài hạn, dùng mã đó trong Explorer để gọi `GET /me/accounts?fields=id,name,access_token` rồi lấy trường `access_token` đúng ID Trang. Mã thử ngắn hạn có thể hết hạn sau vài giờ.

## 3. Kết nối trên website

1. [Đăng nhập website](https://gioitrethuongthuy.duwn.id.vn/#auth) bằng tài khoản quản trị cao nhất rồi mở [Bảng tin → Công khai](https://gioitrethuongthuy.duwn.id.vn/bang-tin) và chọn **Kết nối Fanpage**.
2. Nhập **Page Access Token**. Để bật Webhook, lấy thêm **App Secret** trong phần cài đặt cơ bản của cùng ứng dụng trên Meta và nhập vào ô tương ứng. Nếu chỉ đồng bộ định kỳ và Meta không bắt buộc App Secret Proof, có thể để trống.
3. Bấm **Kết nối và đồng bộ**. Website kiểm tra đúng Trang và quyền đọc trước khi lưu. Kiểm tra tên Trang, số bài và thời điểm đồng bộ. Có thể bấm **Đồng bộ ngay** để thử lại. Bài hiện có trên Trang được kiểm tra ngay lần kết nối đầu tiên.
4. Khi cần thay mã, chọn **Cập nhật mã kết nối**. Chỉ nhập mã trên website HTTPS chính thức. Không gửi các mã qua tin nhắn, ảnh chụp màn hình hoặc GitHub.

## 4. Nhận cập nhật sớm qua Webhook

1. Sau khi lưu App Secret, mở **Cập nhật tức thì qua Webhook**. Sao chép **Callback URL** và **Verify token** từ website.
2. Trong ứng dụng Meta, mở **Webhooks**, chọn đối tượng **Page**, nhập hai giá trị trên, chọn **Verify and Save** rồi đăng ký trường **feed**. Địa chỉ nhận là `https://gioitrethuongthuy.duwn.id.vn/api/parish/fanpage/webhook`. Mã xác minh do website tạo, khác với mã truy cập Trang.
3. Quay lại website và bấm **Bật cập nhật tức thì**. Nút này thực hiện bước [đăng ký ứng dụng với Trang](https://developers.facebook.com/docs/graph-api/reference/page/subscribed_apps/). Bảo đảm ứng dụng đáp ứng điều kiện hoạt động của Meta để nhận sự kiện thật.
4. Kiểm tra bằng bài công khai tiếp theo. Website xác minh chữ ký rồi đọc lại bài từ Meta. Bảng tin đang mở thường kiểm tra cập nhật sau mỗi 20 giây. Nếu chậm nhận Webhook, máy chủ vẫn kiểm tra sau mỗi 5 phút.

## Phạm vi và xử lý sự cố

- Nếu ứng dụng Facebook trên điện thoại báo không hiển thị nội dung, chọn **Sao chép** cạnh liên kết bài viết và dán vào Safari hoặc Chrome. Kiểm tra quyền xem bài với tài khoản Facebook đang dùng trên điện thoại.

- Website lần lượt đọc các trang dữ liệu [bài đã đăng mà Meta cung cấp](https://developers.facebook.com/docs/graph-api/reference/page/published_posts/), không đặt giới hạn tổng số bài. Meta có thể giới hạn lịch sử trả về. Chỉ hiển thị bài do chính Trang đăng và được Meta xác nhận công khai, chưa ẩn và không giới hạn đối tượng.
- Bảng tin trộn bài Fanpage và bài web theo thời điểm đăng. Mỗi lần hiển thị thêm 10 bài khi cuộn gần cuối. Có thể dùng nút **Xem thêm bài viết** hoặc thử tải lại khi mất mạng. Nội dung cũ đang đọc vẫn ở trên màn hình.
- Máy chủ kiểm tra bài mới mỗi 5 phút và đối chiếu lại toàn bộ lịch sử mỗi giờ. Khi kết nối, nhận tín hiệu Webhook hoặc bấm **Đồng bộ ngay**, máy chủ cũng đọc lại lịch sử. Các trang cũ được xử lý ở chế độ nền. Mục **Kết nối Fanpage** hiển thị tiến độ và số bài công khai.
- Bài dài hiển thị trước 5 dòng. Bấm **Xem thêm** hoặc **Thu gọn** để thay đổi. Bảng tin xếp tối đa 5 ảnh xem trước, ô cuối cho biết còn bao nhiêu ảnh. Bấm ảnh để xem toàn màn hình, phóng to, chọn ảnh nhỏ, vuốt ngang hoặc dùng phím mũi tên.
- Máy chủ yêu cầu tối đa 100 ảnh con mỗi nhóm và dùng truy vấn mặc định nếu Meta từ chối phản hồi lớn. Trình xem chỉ có những ảnh Meta cung cấp. Liên kết bài gốc và video vẫn mở trên Facebook.
- Khi đồng bộ thành công, bài sửa được cập nhật theo ID. Bài bị ẩn hoặc đã xóa sẽ được gỡ khi đối chiếu. Nếu một trang dữ liệu lỗi giữa chừng, máy chủ không coi phần lịch sử còn thiếu là đã bị xóa. Bài trên web, Bảng tin nội bộ, bình luận và lượt thích không được gửi sang Meta.
- Nếu số bài hiển thị là 0, kiểm tra ID, phạm vi công khai của bài, quyền ứng dụng và hạn của mã. Nếu hết hạn, lấy lại mã và nhập trong **Cập nhật mã kết nối**. Khi mất kết nối tạm thời, máy chủ chỉ hiển thị bản đồng bộ gần nhất trong tối đa 30 phút.
- **Ngắt kết nối** xóa cấu hình và bài đồng bộ trên website. Nếu dừng hẳn, gỡ đăng ký Webhook và thu hồi quyền ứng dụng bên Meta. Bài trên Facebook được giữ nguyên.
- Người vận hành máy chủ cần giữ thư mục dữ liệu riêng `PARISH_DATA_DIR` qua các lần triển khai. Tệp `fanpage.json` chứa mã bí mật, cần bảo vệ như tệp tài khoản. Tệp `fanpage-posts.json` lưu nội dung công khai đã lọc, liên kết ảnh do Meta cung cấp và thời điểm đồng bộ. Bản chạy thử dùng tên tệp có tiền tố `trial-`. Không đưa những tệp này vào Git. Khi mã Trang mất hiệu lực, máy chủ ngừng hiển thị bài Fanpage cho đến khi kết nối lại.
