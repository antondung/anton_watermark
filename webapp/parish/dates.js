// Calendar days are ISO strings in storage and URLs. Never convert them to local time.
export const displayDate = (iso) => iso ? iso.split('-').reverse().join('/') : '';

export function parseDate(text, min = '0001-01-01', max = '9999-12-31') {
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
  if (!match) return '';
  const [, day, month, year] = match;
  const iso = year + '-' + month.padStart(2, '0') + '-' + day.padStart(2, '0');
  if (iso < min || iso > max || !Number.isFinite(Date.parse(iso))) return '';
  return new Date(iso).toISOString().slice(0, 10) === iso ? iso : '';
}

const clock = (timeZone) => new Intl.DateTimeFormat('vi-VN', {
  timeZone, hourCycle: 'h23', hour: '2-digit', minute: '2-digit',
  second: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric',
});
const parishClock = clock('Asia/Ho_Chi_Minh');
const localClock = clock();
export function displayTimestamp(value, { seconds = false, local = false } = {}) {
  const date = new Date(value);
  if (!Number.isFinite(+date)) return '';
  const formatter = local ? localClock : parishClock;
  const parts = Object.fromEntries(formatter.formatToParts(date).map((p) => [p.type, p.value]));
  return parts.hour + ':' + parts.minute + (seconds ? ':' + parts.second : '') +
    ' ' + parts.day + '/' + parts.month + '/' + parts.year;
}

// Only the calendar picker carries the ISO value submitted by the form. Its localized
// browser text is covered by a calendar icon. Typing always uses Vietnamese order.
export function dateField({ id, label, name, value = '', required = false, min = '0001-01-01',
  max = '9999-12-31', compact = false }) {
  const iso = /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : '';
  return `<div class="vn-date">
    ${compact ? '' : `<label for="${id}-text">${label} <span class="vn-format">DD/MM/YYYY</span></label>`}
    <div class="vn-entry">
      <input id="${id}-text" class="vn-text" type="text" inputmode="numeric" autocomplete="off"
        placeholder="DD/MM/YYYY" title="Ngày/tháng/năm" aria-label="${label}" aria-describedby="${id}-error"
        value="${displayDate(iso)}" ${required ? 'required' : ''}>
      <span class="vn-picker">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
          <rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18M8 14h1m5 0h1m-7 3h1"/>
        </svg>
        <input id="${id}" type="date" lang="vi" aria-label="Chọn ${label.toLowerCase()} trên lịch"
          ${name ? `name="${name}"` : ''} min="${min}" max="${max}" value="${iso}">
      </span>
    </div>
    <small id="${id}-error" role="alert" hidden></small>
  </div>`;
}

export function setDateField(picker, iso) {
  const box = picker.closest('.vn-date');
  const text = box.querySelector('.vn-text');
  if (picker.value !== iso) picker.value = iso || '';
  text.value = displayDate(picker.value);
  text.setCustomValidity('');
  text.removeAttribute('aria-invalid');
  box.querySelector('small').hidden = true;
}

export function bindDateFields(root) {
  for (const box of root.querySelectorAll('.vn-date')) {
    const text = box.querySelector('.vn-text');
    const picker = box.querySelector('input[type=date]');
    const error = box.querySelector('small');
    function validate(show) {
      const iso = parseDate(text.value, picker.min, picker.max);
      const invalid = !iso && (text.required || !!text.value);
      const message = invalid ? 'Nhập ngày hợp lệ theo thứ tự ngày/tháng/năm.' : '';
      text.setCustomValidity(message);
      if (show && invalid) {
        text.setAttribute('aria-invalid', 'true');
        error.textContent = message;
        error.hidden = false;
      } else if (!invalid) {
        text.removeAttribute('aria-invalid');
        error.hidden = true;
      }
      return iso;
    }
    text.addEventListener('input', (event) => {
      // Numeric phone keyboards don't always provide a slash.
      if (!event.inputType?.startsWith('delete') && text.selectionStart === text.value.length && /^\d{2}\/?\d{1,6}$/.test(text.value)) {
        text.value = text.value.replace('/', '').replace(/^(\d\d)(\d{1,2})(\d*)$/, (_, d, m, y) =>
          d + '/' + m + (y ? '/' + y : ''));
      }
      picker.value = validate(false);
    });
    text.addEventListener('invalid', () => validate(true));
    text.addEventListener('blur', () => {
      const iso = validate(true);
      if (iso) text.value = displayDate(iso);
    });
    text.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !text.form) text.blur();
    });
    const fromCalendar = () => setDateField(picker, picker.value);
    picker.addEventListener('input', fromCalendar);
    picker.addEventListener('change', fromCalendar);
  }
}
