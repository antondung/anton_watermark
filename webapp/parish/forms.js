import { dateField } from './dates.js';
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
  plain,
  shortDate,
  longDate,
  massInfo,
  today,
} from './views.js';

const text = (label, key, value = '', placeholder = '', max = 200, required = false) =>
  `<label>${label}<input name="${key}" value="${esc(value)}" placeholder="${placeholder}" maxlength="${max}" ${required ? 'required' : ''}></label>`;
const date = (value, required = false) => dateField({
  id: 'assignment-date', name: 'date', label: required ? 'Ngày lễ' : 'Thời hạn',
  value, required, min: '1900-01-01', max: '2200-12-31',
});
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
  const everyone = r.id ? r.everyone : filter === 'everyone';
  const done = (r.status ?? status) === 'done';
  return `<form id="taskForm">
<div class="sheet">
 ${text('Tên công việc', 'title', r.title, 'Việc cần thực hiện', 150, true)}
 <div class="task-audience">
   <label><input type="checkbox" name="everyone" ${everyone ? 'checked' : ''}><span>Giao cho toàn giới trẻ
   <small>Khi giao việc, mọi thành viên đã duyệt sẽ nhận thông báo qua chuông trên web và các thiết bị đã bật thông báo đẩy.</small></span></label>
   <label id="pinOption" ${everyone && !done ? '' : 'hidden'}><input type="checkbox" name="pinned" ${r.pinned ? 'checked' : ''}>
     ${icon('pin')}Ghim lên đầu đến khi hoàn thành</label>
 </div>
 <fieldset class="team-select"><legend>Ban phụ trách <small id="teamHint">${everyone ? 'Không bắt buộc' : 'Chọn một hoặc nhiều ban'}</small></legend>
 ${Object.entries(teams)
   .map(
     ([id, [name, symbol]]) =>
       `<label class="${id}"><input type="checkbox" name="teams" value="${id}" ${(r.teams ?? [filter]).includes(id) ? 'checked' : ''}>${icon(symbol)}${name}${icon('check')}</label>`,
   )
   .join('')}</fieldset>
 <section class="assign-people">
 <b>Giao cho thành viên</b>
 <small>Có thể chọn nhiều người phụ trách. Hồ sơ chưa gắn tài khoản chưa thể nhận thông báo.</small>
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
  const selected = accounts.find((p) => p.id === r.links?.[key]);
  return `<div class="role-field">
    <label>${label}<input name="${key}" value="${esc(selected?.name ?? r[key])}" maxlength="300"
      placeholder="Gõ tên hoặc @tài khoản" autocomplete="off" role="combobox" aria-autocomplete="list"
      aria-expanded="false" aria-controls="choices_${key}" aria-describedby="status_${key}"></label>
    <input type="hidden" name="link_${key}" value="${esc(selected?.id)}">
    <div id="choices_${key}" class="role-choices" role="listbox" aria-label="Gợi ý cho ${label}" hidden></div>
    <small id="status_${key}" role="status"></small>
  </div>`;
}

// Match at word boundaries so "ha" finds Hà ahead of Hạnh and skips Thanh.
export function assignmentMatches(people, value, key) {
  const term = plain(value.trim()).replace(/\s+/g, ' ');
  if (!term || term === '@') return [];
  const query = term.replace(/^@/, '');
  const matches = [];
  for (const person of people) {
    const name = ' ' + plain(person.name).replace(/\s+/g, ' ') + ' ';
    const username = plain(person.username || '');
    let rank;
    if (!term.startsWith('@') && name.includes(' ' + term + ' ')) rank = 0;
    else if (!term.startsWith('@') && name.includes(' ' + term)) rank = 1;
    else if (username.startsWith(query)) rank = 2;
    else continue;
    matches.push({ person, rank });
  }
  return matches.sort((a, b) => a.rank - b.rank ||
    (key === 'service' && Number(!!b.person.musician) - Number(!!a.person.musician)) ||
    a.person.name.localeCompare(b.person.name, 'vi')
  ).slice(0, 6).map((match) => match.person);
}

export function bindAssignments(form, people) {
  for (const [key] of roles) {
    const input = form.elements[key];
    const link = form.elements['link_' + key];
    const list = form.querySelector('#choices_' + key);
    const status = form.querySelector('#status_' + key);
    let matches = [];
    let active = -1;
    function close() {
      active = -1;
      matches = [];
      list.hidden = true;
      list.replaceChildren();
      input.setAttribute('aria-expanded', 'false');
      input.removeAttribute('aria-activedescendant');
      const person = link.value && people.find((p) => p.id === link.value);
      status.textContent = person
        ? (person.username ? 'Đã gắn @' + person.username : 'Đã gắn hồ sơ · Chưa liên kết tài khoản')
        : input.value.trim() ? 'Tên nhập tay · Chưa gắn hồ sơ' : '';
    }
    function search() {
      close();
      if (link.value || !input.value.trim()) return;
      matches = assignmentMatches(people, input.value, key);
      if (!matches.length) {
        status.textContent = 'Chưa có kết quả. Tên nhập tay sẽ không nhận thông báo.';
        return;
      }
      status.textContent = '';
      list.innerHTML = matches.map((p, i) =>
        `<div role="option" id="${list.id}_${i}" data-index="${i}" aria-selected="false">
          <span>${esc(p.name)}</span><small>${p.username ? '@' + esc(p.username) : 'Chưa liên kết'}</small>
        </div>`
      ).join('');
      list.scrollTop = 0;
      list.hidden = false;
      input.setAttribute('aria-expanded', 'true');
    }
    function pick(index) {
      const p = matches[index];
      if (!p) return;
      input.value = p.name;
      link.value = p.id;
      close();
    }
    close();
    input.oninput = () => {
      link.value = '';
      search();
    };
    input.onfocus = search;
    input.onblur = close;
    // Keep focus on the input until the selection click, including touch taps.
    list.onmousedown = (event) => event.preventDefault();
    list.onclick = (event) => pick(event.target.closest('[role=option]')?.dataset.index);
    input.onkeydown = (event) => {
      if (event.isComposing) return;
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        if (list.hidden) search();
        if (!matches.length) return;
        event.preventDefault();
        list.children[active]?.setAttribute('aria-selected', 'false');
        const last = matches.length - 1;
        active = event.key === 'ArrowDown' ? (active + 1) % matches.length : active <= 0 ? last : active - 1;
        const option = list.children[active];
        option.setAttribute('aria-selected', 'true');
        input.setAttribute('aria-activedescendant', option.id);
        option.scrollIntoView({ block: 'nearest' });
      } else if (event.key === 'Escape' && !list.hidden) {
        event.preventDefault();
        close();
      } else if (event.key === 'Enter' && !list.hidden) {
        event.preventDefault();
        if (active !== -1 || matches.length === 1) pick(active === -1 ? 0 : active);
      }
    };
  }
}
export const formMass = (r = {}, day = today(), accounts = []) => `<form id="massForm">
<div class="sheet">
 ${text('Tên thánh lễ', 'title', r.title, 'Ví dụ, Thánh lễ Chúa nhật', 150, true)}
 <div class="pair">${date(r.date || day, true)}<label>Giờ lễ<input name="time" type="time" value="${r.time || ''}"></label></div>
 ${text('Địa điểm', 'place', r.place ?? '', 'Nhà thờ hoặc nhà nguyện', 300)}
 <label>Phân loại<select name="solemn"><option value="">Theo ngày trong tuần</option><option value="yes" ${r.solemn ? 'selected' : ''}>Lễ trọng (kể cả lễ vọng)</option></select></label>
 <fieldset class="assignment"><legend>${icon('users-round')}Phân công phục vụ</legend><small class="link-hint">Gõ tên có dấu hoặc không dấu rồi chọn người bên dưới. Chọn tên có @tài khoản để gửi thông báo cho Đàn, Bài đọc 1, Bài đọc 2 và Hát đáp ca. Tên nhập tay chỉ hiển thị.</small>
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
    item.everyone = data.has('everyone');
    item.pinned = item.everyone && item.status !== 'done' && data.has('pinned');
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
    (r.time || 'Chưa có giờ lễ') + ' · ' + shortDate(r.date),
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
 ${icon(r.kind === 'task' ? 'square-check-big' : 'church')}<span><strong>${esc(r.title)}</strong><small>${shortDate(r.date)} · ${r.kind === 'task' ? (r.everyone ? 'Toàn giới trẻ' : r.teams.map((t) => teams[t][0]).join(', ')) : (r.time || 'Chưa có giờ') + ' ' + esc(r.place)}</small></span>${icon('chevron-right')}</button>`,
      )
      .join('') || '<p class="void">Không tìm thấy kết quả.</p>'
  );
}
