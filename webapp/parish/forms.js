import {
  teams,
  canManageTasks,
  groups,
  states,
  roles,
  parts,
  songLabel,
  action,
  icon,
  esc,
  findText,
  shortDate,
  longDate,
  massInfo,
  today,
} from './views.js';

const text = (label, key, value = '', placeholder = '', max = 200, required = false) =>
  `<label>${label}<input name="${key}" value="${esc(value)}" placeholder="${placeholder}" maxlength="${max}" ${required ? 'required' : ''}></label>`;
const date = (val = '', required = false) =>
  `<label>${required ? 'Ngày lễ' : 'Thời hạn'}<input type="date" min="1900-01-01" max="2200-12-31" name="date" value="${val}" ${required ? 'required' : ''}></label>`;
const note = (val = '') =>
  `<label>Ghi chú<textarea rows="3" maxlength="3000" name="note" placeholder="Thông tin cần lưu ý…">${esc(val)}</textarea></label>`;
function footer(id, save) {
  return `<footer>${id ? action('remove', 'Xóa', 'trash-2', 'danger-link', `data-id="${id}"`) : ''}<span class="flex-space"></span>
 ${action('close', 'Hủy', '', 'white-btn')}<button class="solid" type="submit">${save}</button></footer>`;
}
export function formTask(r = {}, filter = '', status = 'todo', user, accounts = []) {
  if (!canManageTasks(user)) return '';
  const available = accounts.filter((u) => !u.disabled);
  const selected = available.filter((u) => r.assignees?.includes(u.id));
  const missing = selected.length < (r.assignees?.length || 0);
  const owner = missing ? selected.map((u) => u.name).join(', ') : r.owner;
  return `<form id="taskForm">
<div class="sheet">
 ${text('Tên công việc', 'title', r.title, 'Việc cần thực hiện', 150, true)}
 <fieldset class="team-select"><legend>Ban phụ trách <small>Chọn một hoặc nhiều ban</small></legend>
 ${Object.entries(teams)
   .map(
     ([id, [name, symbol]]) =>
       `<label class="${id}"><input type="checkbox" name="teams" value="${id}" ${(r.teams ?? [filter]).includes(id) ? 'checked' : ''}>${icon(symbol)}${name}${icon('check')}</label>`,
   )
   .join('')}</fieldset>
 <section class="assign-people">
 <b>Giao cho thành viên</b>
 <small>Có thể chọn nhiều người. Chỉ hồ sơ đã liên kết tài khoản mới nhận được thông báo.</small>
 ${
   available.length
     ? `<input id="findAssignee" type="search" placeholder="Tìm tên, tài khoản hoặc ban" aria-label="Tìm người phụ trách">
 <div class="assignee-options">${available
   .map(
     (u) =>
       `<label><input type="checkbox" name="assignees" value="${u.id}" ${r.assignees?.includes(u.id) ? 'checked' : ''}><span>${esc(u.name)} <small>${u.username ? '@' + esc(u.username) + ' · ' + groups[u.team][0] : esc(u.description) + ' · Chưa liên kết'}</small></span></label>`,
   )
   .join('')}</div>`
     : ''
 }
 ${missing ? `<p class="notice">Một số người từng được giao việc hiện không còn trong danh sách lựa chọn. Khi lưu, chỉ những người đang chọn được giữ lại. Phân công trước đây gồm ${esc(r.owner)}.</p>` : ''}
 <label>Người phụ trách<input name="owner" maxlength="200" placeholder="Nhập thủ công nếu chưa có tài khoản" value="${esc(owner)}" ${selected.length ? 'readonly' : ''}></label>
 </section>
 <div class="pair">${date(r.date)}
 <label>Trạng thái<select name="status">${Object.entries(states)
   .map(
     ([key, label]) =>
       `<option value="${key}" ${(r.status ?? status) === key ? 'selected' : ''}>${label}</option>`,
   )
   .join('')}</select></label></div>
 ${note(r.note)}
 </div>${footer(r.id, r.id ? 'Lưu thay đổi' : 'Tạo công việc')}</form>`;
}
function assignment(r, key, label, accounts) {
  const music = key === 'service';
  const field = music
    ? `<label>Đàn<input name="service" value="${esc(r.service)}" maxlength="300" placeholder="Tìm tên hoặc @tài khoản" autocomplete="off" aria-controls="musicChoices"></label>`
    : text(label, key, r[key], 'Nhập tay nếu chưa có hồ sơ', 300);
  const options = (list) => list.map((u) =>
    `<option value="${u.id}" data-name="${esc(u.name)}" ${r.links?.[key] === u.id ? 'selected' : ''}>${esc(u.name)} · ${u.username ? '@' + esc(u.username) : 'Chưa liên kết'}</option>`
  ).join('');
  const musicians = music ? accounts.filter((u) => u.musician) : [];
  const choices = musicians.length
    ? `<optgroup label="Thành viên đàn">${options(musicians)}</optgroup><optgroup label="Thành viên khác">${options(accounts.filter((u) => !u.musician))}</optgroup>`
    : options(accounts);
  return `<div class="role-field">${field}
    ${music ? '<div id="musicChoices" aria-live="polite" hidden></div>' : ''}
    <select data-link="${key}" name="link_${key}" aria-label="Liên kết tài khoản ${label}"><option value="">Chọn thành viên</option>${choices}</select></div>`;
}
export function suggestMusicians(form, people) {
  const box = form.querySelector('#musicChoices');
  const query = form.elements.service.value.trim();
  const linked = form.elements.link_service.value;
  const matches = linked ? [] : people.filter((u) =>
    query ? findText(u.name + (u.username ? ' @' + u.username : ''), query) : u.musician
  );
  matches.sort((a, b) => Number(b.musician) - Number(a.musician) || a.name.localeCompare(b.name, 'vi'));
  box.hidden = !matches.length && (!query || !!linked);
  if (box.hidden) {
    box.replaceChildren();
    return;
  }
  const title = !matches.length
    ? 'Không tìm thấy thành viên. Tên nhập tay sẽ không nhận thông báo.'
    : query ? 'Chọn người để gắn tên' : 'Gợi ý từ Thành viên đàn';
  box.innerHTML = `<small>${title}</small><div>${matches.slice(0, 6).map((u) =>
    action('pick-musician', `<span>${esc(u.name)}</span><small>${u.username ? '@' + esc(u.username) : 'Chưa liên kết'}</small>`,
      '', 'music-choice', `data-account="${u.id}"`)
  ).join('')}</div>`;
}
export const formMass = (r = {}, day = today(), accounts = []) => `<form id="massForm">
<div class="sheet">
 ${text('Tên thánh lễ', 'title', r.title, 'Ví dụ, Thánh lễ Chúa nhật', 150, true)}
 <div class="pair">${date(r.date || day, true)}<label>Giờ lễ<input name="time" type="time" value="${r.time || ''}"></label></div>
 ${text('Địa điểm', 'place', r.place ?? '', 'Nhà thờ hoặc nhà nguyện', 300)}
 <label>Phân loại<select name="solemn"><option value="">Theo ngày trong tuần</option><option value="yes" ${r.solemn ? 'selected' : ''}>Lễ trọng (kể cả lễ vọng)</option></select></label>
 <fieldset class="assignment"><legend>${icon('users-round')}Phân công phục vụ</legend><small class="link-hint">Chọn tên có @tài khoản cho Đàn, Bài đọc 1, Bài đọc 2 và Hát đáp ca để gửi thông báo khi lưu. Tên nhập tay chỉ hiển thị. Hồ sơ chưa gắn sẽ nhận lịch khi được liên kết.</small>
 ${roles.map(([key, label]) => assignment(r, key, label, accounts)).join('')}</fieldset>
 <fieldset class="song-entries"><legend>${icon('list-music')}Thánh ca</legend>
 ${parts.map((label, i) => `<label>${label}<textarea name="song" rows="3" maxlength="500" placeholder="Tên bài hát">${esc(r.songs?.[i])}</textarea></label>`).join('')}</fieldset>
 ${note(r.note)}
 </div>${footer(r.id, r.id ? 'Lưu thay đổi' : 'Lưu lịch lễ')}</form>`;

export function formData(form) {
  const data = new FormData(form);
  const item = Object.fromEntries(data);
  if (form.id === 'taskForm') {
    item.kind = 'task';
    item.teams = data.getAll('teams');
    item.assignees = data.getAll('assignees');
  } else {
    item.kind = 'mass';
    item.links = {};
    for (const [f] of roles) {
      const linked = data.get('link_' + f);
      if (linked) item.links[f] = linked;
      delete item['link_' + f];
    }
    item.solemn = data.get('solemn') === 'yes';
    item.songs = data.getAll('song');
    delete item.song;
  }
  return item;
}

export function detail(r, write, user) {
  const canSwap =
    user?.verified &&
    Date.parse(r.date + 'T' + (r.time || '23:59') + ':00+07:00') > Date.now() &&
    ['readers', 'reader2', 'psalm'].some(
      (f) => r[f] && r.links?.[f] && (write ? !r.links[f].startsWith('person-') : r.links[f] === user.id),
    );
  return `<div class="sheet"><p class="detail-date">${icon('calendar-days')}${longDate(r.date)}</p>${massInfo(r, true)}</div>
 ${write ? `<div class="swap-detail">${action('read-section','Quản lý bài đọc và thánh ca','book-open','soft',`data-mass="${r.id}" data-section="readers"`)}</div>` : ''}
 ${canSwap ? `<div class="swap-detail">${action('compose', 'Đăng ký đổi lịch', 'calendar-clock', 'soft', `data-type="swap" data-mass="${r.id}"`)}</div>` : ''}
 <footer>${action('copy-text', 'Sao chép', 'copy', 'text-link')}${write ? action('duplicate', 'Nhân bản', 'calendar-plus', 'text-link', `data-id="${r.id}"`) : ''}
 <span class="flex-space"></span>${write ? action('edit-mass', 'Chỉnh sửa', 'pencil', 'solid', `data-id="${r.id}"`) : ''}</footer>`;
}
export function textMass(r) {
  return [
    r.title,
    (r.time || 'Chưa có giờ lễ') + ' · ' + r.date.split('-').reverse().join('/'),
    r.place,
    '',
    ...roles.map(([key, label]) => label + ' – ' + (r[key] || 'Chưa phân công')),
    '',
    'Thánh ca',
    ...parts.map((name, i) => name + ' – ' + songLabel(r, i)),
    '',
    r.note,
  ]
    .join('\n')
    .trim();
}
export function resultRows(items, write = false) {
  return (
    items
      .map(
        (
          r,
        ) => `<button type="button" data-action="${r.kind === 'task' ? (write ? 'edit-task' : 'view-task') : 'view-mass'}" data-id="${r.id}">
 ${icon(r.kind === 'task' ? 'square-check-big' : 'church')}<span><strong>${esc(r.title)}</strong><small>${shortDate(r.date)} · ${r.kind === 'task' ? r.teams.map((t) => teams[t][0]).join(', ') : (r.time || 'Chưa có giờ') + ' ' + esc(r.place)}</small></span>${icon('chevron-right')}</button>`,
      )
      .join('') || '<p class="void">Không tìm thấy kết quả.</p>'
  );
}
