import { esc, icon } from './views.js';
import { displayTimestamp } from './dates.js';

const endpoint = '/api/parish/fanpage/settings';
function progress(state) {
  const { count, checked, lastSync, syncing, scanned, lastError } = state;
  if (lastError) return lastError;
  if (syncing) return `Đang đọc lịch sử Fanpage… Đã kiểm tra ${scanned} bài. Bạn có thể đóng cửa sổ này.`;
  if (!lastSync) return '';
  const when = displayTimestamp(lastSync, { seconds: true });
  return `Cập nhật lúc ${when}. Đang hiển thị ${count} bài công khai trong ${checked} bài đã kiểm tra.`;
}
function panel(state) {
  const { connected, name, page, webhook, verified, verifyToken } =
    state;
  return `<form id="fanpageForm" autocomplete="off"><div class="sheet">
    <section class="fb-summary">
      <strong>${connected ? esc(name) : 'Chưa kết nối'} · ID Trang trên Graph API ${esc(page)}</strong>
      <p>${
        connected
          ? webhook
            ? 'Nhận cập nhật từ Meta và kiểm tra mỗi 5 phút.'
            : 'Tự kiểm tra mỗi 5 phút.'
          : 'Chỉ lấy bài công khai của Trang. Website không đăng bài ngược lên Facebook.'
      }</p>
      <p id="fbProgress" role="${state.lastError ? 'alert' : 'status'}">${esc(progress(state))}</p>
      ${connected ? '<button class="white-btn" type="submit" value="sync" formnovalidate>Đồng bộ ngay</button>' : ''}
    </section>
    <details ${connected ? '' : 'open'}><summary>${connected ? 'Cập nhật mã kết nối' : 'Cấp quyền đọc bài viết'}</summary>
      <p>Dùng tài khoản quản lý Trang để chọn ứng dụng của nhóm trong
        <a href="https://developers.facebook.com/tools/explorer/" target="_blank" rel="noopener noreferrer">Graph API Explorer ${icon('arrow-up-right')}</a>.
        Cấp pages_show_list, pages_read_engagement và pages_manage_metadata nếu dùng Webhook.
        Trong “Người dùng hoặc Trang”, chọn Fanpage Giới trẻ Thượng Thụy. Chạy <code>me?fields=id,name</code> để kiểm tra ID Trang trước khi sao chép mã.</p>
      <label>Page Access Token<input name="token" type="password" autocomplete="new-password" maxlength="4096"
        placeholder="${connected ? 'Để trống để giữ mã hiện tại' : 'Dán mã truy cập Trang'}" ${connected ? '' : 'required'}></label>
      <label>App Secret · dùng cho Webhook<input name="secret" type="password" autocomplete="new-password" maxlength="32"
        placeholder="${verifyToken ? 'Đã lưu, để trống để giữ nguyên' : 'Không bắt buộc khi kiểm tra định kỳ'}"></label>
      <p>Chỉ nhập mã do Meta cấp tại đây. Không dùng mật khẩu Facebook. Mã được lưu riêng trên máy chủ.</p>
      <button type="submit" class="solid" value="connect">${connected ? 'Kiểm tra và lưu' : 'Kết nối và đồng bộ'}</button>
    </details>
    ${
      verifyToken
        ? `<details ${webhook ? '' : 'open'}><summary>Cập nhật tức thì qua Webhook</summary>
      <p>Trong Meta for Developers, chọn Webhooks → Page. Nhập hai giá trị dưới đây, xác minh rồi đăng ký trường <b>feed</b>.</p>
      <label>Callback URL<input readonly value="${esc(state.callback)}"></label>
      <label>Verify token<input readonly value="${esc(verifyToken)}"></label>
      <p>${webhook ? 'Đã đăng ký feed.' : verified ? 'Meta đã xác minh địa chỉ. Bấm nút dưới để đăng ký Trang.' : 'Sau khi Meta xác minh, bấm nút dưới để đăng ký Trang.'}</p>
      <button type="submit" value="subscribe" class="soft" formnovalidate>${webhook ? 'Đăng ký lại' : 'Bật cập nhật tức thì'}</button>
    </details>`
        : '<p>Để cập nhật ngay khi có bài mới, lưu thêm App Secret của ứng dụng rồi thiết lập Webhook.</p>'
    }
    <p>Website lấy các bài công khai mà Meta cung cấp, bao gồm cả bài cũ. Bấm Đồng bộ ngay để đối chiếu lại toàn bộ lịch sử.</p>
    <p id="fbStatus" role="status"></p>
    </div>${connected ? '<footer><button type="submit" value="disconnect" class="danger-link" formnovalidate>Ngắt kết nối</button></footer>' : ''}</form>`;
}

export function manageFanpage(actor, dialog, modal, showError, changed) {
  modal('Kết nối Fanpage', '<div class="sheet" id="fbStatus" role="status">Đang kiểm tra kết nối…</div>');
  async function request(cmd) {
    const status = dialog.querySelector('#fbStatus');
    const form = dialog.querySelector('#fanpageForm');
    if (form) {
      form.inert = true;
      status.textContent = 'Đang xử lý…';
      dialog.querySelector('#formError').hidden = true;
    }
    try {
      const response = await fetch(endpoint, {
        cache: 'no-store',
        method: cmd ? 'POST' : 'GET',
        headers: { 'Content-Type': 'application/json' },
        body: cmd ? JSON.stringify({ ...cmd, actor }) : undefined,
      });
      const state = await response.json();
      if (response.ok && cmd) changed();
      if (!status.isConnected || !dialog.open) return;
      if (!response.ok) {
        status.textContent = '';
        showError(state.error || 'Không kết nối được Fanpage.');
        return;
      }
      modal('Kết nối Fanpage', panel(state));
      const next = dialog.querySelector('#fanpageForm');
      if (state.syncing) {
        const update = async () => {
          if (!next.isConnected || !dialog.open) return;
          try {
            const response = await fetch(endpoint, { cache: 'no-store' });
            if (!response.ok) return;
            const info = await response.json();
            if (!next.isConnected || !dialog.open) return;
            next.querySelector('#fbProgress').textContent = progress(info);
            if (info.syncing) setTimeout(update, 2500);
            else changed();
          } catch {
            if (next.isConnected) next.querySelector('#fbProgress').textContent = 'Mở lại để kiểm tra tiến độ đồng bộ.';
          }
        };
        setTimeout(update, 2500);
      }
      next.querySelectorAll('input[readonly]').forEach((input) => (input.onclick = () => input.select()));
      next.onsubmit = (event) => {
        event.stopPropagation();
        event.preventDefault();
        const op = event.submitter?.value;
        if (!op || next.inert) return;
        if (
          op === 'disconnect' &&
          !confirm(
            'Xóa mã kết nối và gỡ các bài Fanpage khỏi web? Bài trên Facebook và bài do nhóm đăng trực tiếp trên web vẫn được giữ.',
          )
        )
          return;
        const command = { op };
        if (op === 'connect') {
          for (const key of ['token', 'secret']) {
            const input = next.elements.namedItem(key);
            command[key] = input.value.trim();
            input.value = '';
          }
        }
        request(command);
      };
    } catch {
      if (status.isConnected)
        status.textContent = 'Không liên lạc được với máy chủ. Đóng và mở lại để kiểm tra.';
    } finally {
      if (form) form.inert = false;
    }
  }
  request();
}
