import { clamp, keyAt, setValue, valueAt, setSpeed, trim, lengthOf, timecode } from './timeline.js';
import { $, drag, icon, escapeHtml as esc, notify } from './ui.js';
import { bands, hues, wheels, curveValue, identity, processor } from './grade.js';
import { loadLutCatalog, loadMeituCatalog, DEFAULT_EDIT_PARAMS } from '../photo-editor.js';
import { normalizedGain } from './media.js';
import { bindMaskEditor, updateMaskPad } from './mask.js';
import { loadDesignCatalog } from '../design-renderer.js';

export function inspector(ui) {
  const panel = $('props');
  bindMaskEditor(panel, ui);
  let mode = 'basic',
    band = 0,
    channel = 'Y',
    wheel = 0,
    editing = false;
  let fonts = ['Arial', 'Segoe UI', 'Times New Roman', 'Georgia', 'Verdana', 'Tahoma', 'Courier New'];
  let designFonts = {},
    scanning = false;
  function fillFonts() {
    const el = panel.querySelector('select[data-k=font]');
    if (el) el.innerHTML = fontOptions(current().font);
  }
  function fontOptions(font) {
    const installed = [...new Set([...(font in designFonts ? [] : [font]), ...fonts])];
    return (
      '<optgroup label="Máy tính">' +
      opt(Object.fromEntries(installed.map((f) => [f, f])), font) +
      '</optgroup>' +
      '<optgroup label="Kho chữ ứng dụng">' +
      opt(designFonts, font) +
      '</optgroup>'
    );
  }
  async function rescan(prompt = false) {
    if (
      !window.queryLocalFonts ||
      scanning ||
      document.hidden ||
      (!prompt && !panel.querySelector('[data-k=font]'))
    )
      return;
    scanning = true;
    try {
      if (!prompt && (await navigator.permissions.query({ name: 'local-fonts' })).state !== 'granted') return;
      const items = [...new Set((await window.queryLocalFonts()).map((f) => f.family))].sort();
      if (items.length && items.join('\0') !== fonts.join('\0')) {
        fonts = items;
        fillFonts();
      }
      if (prompt)
        notify(items.length ? 'Đã nhận ' + items.length + ' họ phông trên máy.' : 'Chưa có quyền đọc phông.');
    } catch {
      if (prompt) notify('Chưa được cấp quyền đọc phông chữ máy tính.');
    } finally {
      scanning = false;
    }
  }
  window.addEventListener('focus', () => rescan());
  setInterval(() => rescan(), 5000);
  loadDesignCatalog()
    .then(({ fonts }) => {
      designFonts = Object.fromEntries([...fonts.values()].map((f) => [f.id, f.label]));
      fillFonts();
    })
    .catch(() => {});
  let catalog = [];
  const open = new Set(['basic', 'grade', 'hsl']);
  const current = () => ui.selected()[0];
  const local = (c) => clamp(ui.time - c.start, 0, c.duration);
  const opt = (choices, key) =>
    Object.entries(choices)
      .map(
        ([v, label]) =>
          '<option value="' +
          esc(v) +
          '" ' +
          (String(key) === v ? 'selected' : '') +
          '>' +
          esc(label) +
          '</option>',
      )
      .join('');
  const button = (action, label, on = false) =>
    '<button data-action="' + action + '" class="' + (on ? 'on' : '') + '">' + label + '</button>';
  const section = (id, label, body) =>
    '<details data-id="' +
    id +
    '" ' +
    (open.has(id) ? 'open' : '') +
    '><summary>' +
    label +
    '</summary>' +
    body +
    '</details>';
  const field = (label, html) => '<label>' + label + html + '</label>';
  const check = (key, label, c) =>
    field(label, '<input type="checkbox" data-k="' + key + '" ' + (c[key] ? 'checked' : '') + '>');
  const color = (key, label, c) => field(label, '<input type="color" data-k="' + key + '" value="' + c[key] + '">');
  const number = (key, label, v, min, max = 86400) =>
    field(
      label,
      '<input data-k="' +
        key +
        '" type="number" step="0.01" min="' +
        min +
        '" max="' +
        max +
        '" value="' +
        Number(v.toFixed(3)) +
        '">',
    );
  const select = (key, label, choices, v) =>
    field(label, '<select data-k="' + key + '">' + opt(choices, v) + '</select>');
  function slider(c, k, label, min, max, fallback = 0, keyable = true, step = 1) {
    const value = c.keys[k] ? valueAt(c, k, local(c)) : (c[k] ?? fallback);
    return (
      '<div class="field">' +
      label +
      '<input aria-label="' +
      label +
      '" data-k="' +
      k +
      '" type="range" min="' +
      min +
      '" max="' +
      max +
      '" step="' +
      step +
      '" value="' +
      value +
      '"><output>' +
      Number(value.toFixed(2)) +
      '</output>' +
      (keyable
        ? '<button class="key" data-key="' + k + '" title="Thêm / bỏ keyframe">' + icon('diamond') + '</button>'
        : '') +
      '</div>'
    );
  }
  function basic(c, m) {
    let html = '';
    if (c.kind === 'text') {
      html +=
        '<textarea data-k="text" aria-label="Văn bản">' +
        esc(c.text) +
        '</textarea>' +
        field('Phông chữ', '<select data-k="font">' + fontOptions(c.font) + '</select>') +
        ('queryLocalFonts' in window ? button('fonts', 'Đọc phông trên máy') : '') +
        slider(c, 'fontSize', 'Cỡ chữ', 2, 40) +
        color('color', 'Màu chữ', c) +
        '<div class="chips">' +
        [
          ['bold', 'Đậm'],
          ['italic', 'Nghiêng'],
          ['outline', 'Viền'],
          ['box', 'Nền'],
          ['shadow', 'Bóng'],
        ]
          .map(([k, label]) => button(k, label, c[k]))
          .join('') +
        '</div>';
    }
    if (c.children) html += button('open', 'Mở clip ghép') + ' ' + button('ungroup', 'Rã nhóm');
    if (['group', 'video', 'image'].includes(c.kind))
      html +=
        '<div class="chips">' +
        button('quickGrade', 'Chỉnh màu chuyên sâu') +
        button('quickSkin', 'Làm mịn') +
        '</div>';
    if (c.kind !== 'audio') {
      html += section(
        'basic',
        'Hình và vị trí',
        slider(c, 'scale', 'Tỉ lệ (%)', 1, 400) +
          slider(c, 'rotate', 'Xoay (°)', -180, 180) +
          slider(c, 'x', 'Vị trí X', -50, 150) +
          slider(c, 'y', 'Vị trí Y', -50, 150) +
          slider(c, 'opacity', 'Độ mờ (%)', 0, 100) +
          '<div class="chips">' +
          button('flip', 'Lật ngang', c.flip) +
          (m ? button('fill', 'Lấp đầy', c.fill) : '') +
          button('center', 'Căn giữa') +
          '</div>' +
          select(
            'blend',
            'Hòa trộn',
            {
              'source-over': 'Bình thường',
              multiply: 'Nhân',
              screen: 'Lọc sáng',
              overlay: 'Phủ',
              lighten: 'Sáng hơn',
              darken: 'Tối hơn',
              difference: 'Khác biệt',
            },
            c.blend,
          ),
      );
      if (m || c.children)
        html += section(
          'mask',
          'Mặt nạ cắt',
          select('mask', 'Hình', { '': 'Không', oval: 'Elip', rect: 'Chữ nhật' }, c.mask) +
            (c.mask ? slider(c, 'maskW', 'Rộng', 1, 150, 80) + slider(c, 'maskH', 'Cao', 1, 150, 80) : ''),
        );
    }
    if (['video', 'audio'].includes(c.kind)) {
      html += '<hr>' + slider(c, 'speed', 'Tốc độ (×)', 0.25, 4, 1, false, 0.05) + check('reverse', 'Đảo chiều', c);
    }
    return html;
  }
  function grade(c) {
    if (!processor.init()) return '<p>Hãy bật WebGL 2 để dùng chỉnh màu và làm mịn da.</p>';
    const choices = Object.fromEntries(
      catalog.map((m) => [m.id, (m.groupName ? m.groupName + ' · ' : '') + m.name]),
    );
    const huesButtons = bands
      .map(
        (name, i) =>
          '<button data-band="' +
          i +
          '" class="swatch ' +
          (i === band ? 'on' : '') +
          '" style="background:hsl(' +
          hues[i] +
          ' 80% 58%)" title="' +
          name +
          '"></button>',
      )
      .join('');
    return (
      '<div class="chips">' +
      [
        ['grade', 'LUT'],
        ['skin', 'Làm mịn'],
        ['hsl', 'HSL'],
        ['curves', 'Đường cong'],
        ['wheels', 'Vòng màu / Log'],
        ['region', 'Mặt nạ'],
      ]
        .map(([name, label]) => button('jump-' + name, label))
        .join('') +
      '</div>' +
      button('resetColor', 'Đặt lại màu') +
      section(
        'grade',
        'Bộ màu và ánh sáng',
        select('lutId', 'LUT', { '': 'Màu gốc', ...choices }, c.lutId) +
          slider(c, 'lutIntensity', 'Độ đậm', 0, 100, 80) +
          ['exposure', 'contrast', 'saturation', 'warmth', 'shadows', 'highlights']
            .map((k, i) =>
              slider(c, k, ['Phơi sáng', 'Tương phản', 'Bão hòa', 'Nhiệt độ', 'Vùng tối', 'Vùng sáng'][i], -50, 50),
            )
            .join(''),
      ) +
      section(
        'skin',
        'Làm đẹp da',
        slider(c, 'skinSmooth', 'Mịn da', 0, 100) +
          slider(c, 'skinEven', 'Đều màu', 0, 100) +
          slider(c, 'skinWhite', 'Trắng da', 0, 100) +
          slider(c, 'skinTone', 'Sắc da', -50, 50) +
          slider(c, 'antiShine', 'Giảm bóng', 0, 100),
      ) +
      section(
        'hsl',
        'HSL · ' + bands[band],
        '<div class="chips">' +
          huesButtons +
          '</div>' +
          button('pick', icon('pipette') + ' Chấm trên khung hình', ui.picking) +
          slider(c, 'h' + band, 'Sắc độ', -90, 90) +
          slider(c, 's' + band, 'Bão hòa', -100, 100) +
          slider(c, 'l' + band, 'Độ sáng', -100, 100),
      ) +
      section(
        'curves',
        'Đường cong',
        '<div class="chips">' +
          ['Y', 'R', 'G', 'B'].map((k) => button('curve' + k, k === 'Y' ? 'Sáng' : k, k === channel)).join('') +
          '</div>' +
          '<canvas id="curve" width="320" height="320"></canvas>' +
          button('clearCurve', 'Đặt lại kênh'),
      ) +
      section(
        'wheels',
        'Vòng màu',
        '<div class="chips">' +
          wheels.map((name, i) => button('wheel' + i, name, wheel === i)).join('') +
          '</div>' +
          check('log', 'Log · thu hẹp vùng tác động', c) +
          '<canvas id="wheel" width="240" height="240"></canvas>' +
          slider(c, 'wx' + wheel, 'Trục X', -100, 100) +
          slider(c, 'wy' + wheel, 'Trục Y', -100, 100) +
          slider(c, 'wz' + wheel, 'Độ sáng', -100, 100),
      ) +
      section(
        'region',
        'Mặt nạ chỉnh màu',
        select(
          'zone',
          'Giới hạn',
          {
            '': 'Toàn hình',
            oval: 'Elip',
            rect: 'Chữ nhật',
            letters: 'Văn bản',
            brush: 'Cọ vẽ',
            pen: 'Bút đa giác',
          },
          c.zone,
        ) +
          (c.zone === 'letters'
            ? field(
                'Chữ',
                '<input type="text" maxlength="80" data-k="zoneText" value="' + esc(c.zoneText ?? 'GX') + '">',
              )
            : '') +
          (['brush', 'pen'].includes(c.zone)
            ? '<p class="note">' +
              (c.zone === 'brush'
                ? 'Tô vùng cần chỉnh màu bên dưới.'
                : 'Bấm các đỉnh của vùng cần chỉnh màu. Cần ít nhất ba điểm.') +
              '</p>' +
              (c.zone === 'brush' ? slider(c, 'diameter', 'Cỡ cọ', 1, 60, 10, false) : '') +
              maskPad(c) +
              button('backMask', 'Lùi một nét') +
              ' ' +
              button('clearMask', 'Xóa nét')
            : '') +
          (c.zone
            ? (['brush', 'pen'].includes(c.zone)
                ? ''
                : slider(c, 'cx', 'Tâm X', 0, 100, 50) +
                  slider(c, 'cy', 'Tâm Y', 0, 100, 50) +
                  slider(c, 'cw', 'Rộng', 1, 200, 60) +
                  slider(c, 'ch', 'Cao', 1, 200, 60)) +
              slider(c, 'soft', 'Viền mềm', 0, 100, 20) +
              check('invert', 'Đảo vùng', c)
            : ''),
      )
    );
  }
  function maskPad(c) {
    const item = ui.media.get(c.media);
    const ratio = item
      ? item.width / item.height
      : ui.project.ratio
          .split(':')
          .map(Number)
          .reduce((a, b) => a / b);
    return (
      '<canvas id="maskPad" width="' +
      Math.max(1, Math.round(640 * Math.min(1, ratio))) +
      '" height="' +
      Math.max(1, Math.round(640 * Math.min(1, 1 / ratio))) +
        '"></canvas>'
    );
  }
  function audio(c, m) {
    return (
      slider(c, 'volume', 'Âm lượng (%)', 0, 300) +
      check('mute', 'Tắt tiếng', c) +
      (m?.audio
        ? check('denoise', 'Giảm nhiễu khi ngắt lời', c) +
          select(
            'channel',
            'Kênh stereo',
            { '': 'Gốc', center: 'Giữa (L + R)', side: 'Hai bên (L − R)' },
            c.channel,
          ) +
          '<p class="note">Kênh giữa thường làm rõ giọng. Kênh hai bên loại phần âm giống nhau, sẽ im lặng với nguồn mono.</p>' +
          '<div class="chips">' +
          button('normalize', 'Cân mức RMS −18 dB') +
          button('aiSeparate', icon('sparkles') + ' Tách giọng') +
          button('aiDenoise', 'Giảm nhiễu AI') +
          button('aiCaptions', 'Phụ đề AI') +
          button('aiClone', 'Nhân bản giọng') +
          (c.kind === 'video' ? button('detach', 'Tách âm thanh') : '') +
          (m.wave ? '' : button('waveform', 'Tạo dạng sóng')) +
          '</div>'
        : '')
    );
  }
  function motion(c) {
    const modes = { fade: 'Mờ dần', slide: 'Trượt ngang', zoom: 'Thu phóng', wipe: 'Quét ngang' };
    return (
      select('enter', 'Vào', modes, c.enter) +
      slider(c, 'fadeIn', 'Số giây', 0, c.duration, 0, false, 0.05) +
      select('exit', 'Ra', modes, c.exit) +
      slider(c, 'fadeOut', 'Số giây', 0, c.duration, 0, false, 0.05) +
      '<p class="note">Hiệu ứng vào và ra cũng làm tăng, giảm âm lượng.</p>' +
      (c.kind === 'audio'
        ? ''
        : select(
            'combo',
            'Kết hợp',
            {
              '': 'Không',
              push: 'Phóng từ từ',
              pull: 'Thu từ từ',
              float: 'Trôi ngang',
              pulse: 'Nhịp nhẹ',
              swing: 'Đung đưa',
            },
            c.combo,
          )) +
      button('dissolve', 'Hòa tan với clip trước') +
      '<hr><b>Mốc chuyển động</b><div class="chips">' +
      [
        ...new Set(
          Object.values(c.keys)
            .flat()
            .map((k) => k.t),
        ),
      ]
        .sort((a, b) => a - b)
        .map((t) => '<button data-at="' + t + '">' + timecode(t) + '</button>')
        .join('') +
      '</div><p class="note">Dùng nút ◇ cạnh thanh chỉnh để thêm mốc.</p>'
    );
  }
  function show() {
    editing = false;
    const list = ui.selected(),
      c = list[0],
      m = ui.media.get(c?.media);
    if (list.length !== 1) {
      $('modes').innerHTML = '<button class="on">Chi tiết</button>';
      panel.innerHTML = list.length
        ? '<h3>' +
          list.length +
          ' clip đã chọn</h3>' +
          button('group', 'Gộp thành clip ghép') +
          (list.some((item) => ui.media.get(item.media)?.audio)
            ? '<hr><h3>Âm thanh đã chọn</h3><div class="chips">' +
              button('reduceBatch', 'Giảm nhiễu') +
              button('normalizeBatch', 'Cân âm lượng') +
              '</div>'
            : '')
        : '<div class="empty"><h3>' +
          esc(ui.project.name) +
          '</h3><dl><dt>Tỷ lệ</dt><dd>' +
          ui.project.ratio +
          '</dd><dt>Thời lượng</dt><dd>' +
          timecode(lengthOf(ui.clips)) +
          '</dd><dt>Số clip</dt><dd>' +
          ui.clips.length +
          '</dd></dl><hr><p class="note">Chọn một clip trên dòng thời gian để chỉnh hình, màu sắc, chuyển động hoặc âm thanh.</p>' +
          button('help', icon('keyboard') + ' Phím tắt') +
          '</div>';
      return;
    }
    const modes = { basic: c.kind === 'text' ? 'Chữ' : c.kind === 'video' ? 'Video' : 'Cơ bản' };
    if (['video', 'image', 'group'].includes(c.kind)) modes.grade = 'Màu';
    if (m?.audio || c.children) modes.audio = 'Âm thanh';
    modes.motion = 'Chuyển động';
    if (!modes[mode]) mode = 'basic';
    $('modes').innerHTML = Object.entries(modes)
      .map(([id, label]) => button(id, label, id === mode))
      .join('');
    const scrollTop = panel.scrollTop;
    panel.innerHTML =
      '<h3>' +
      esc(c.name || m?.name || 'Văn bản') +
      '</h3>' +
      { basic, grade, audio, motion }[mode](c, m) +
      '<hr>' +
      number('start', 'Bắt đầu (giây)', c.start, 0) +
      number('duration', 'Thời lượng (giây)', c.duration, 0.05) +
      number('track', 'Rãnh', c.track, c.kind === 'audio' ? -7 : 1, c.kind === 'audio' ? 0 : 8);
    panel.scrollTop = scrollTop;
    updateMaskPad(c);
    if ($('maskPad')) ui.preview();
    if (c.kind === 'text') rescan();
    update();
  }
  function update() {
    const c = current();
    if (!c || ui.selected().length !== 1) return;
    const t = local(c);
    panel.querySelectorAll('.key').forEach((btn) => {
      const k = btn.dataset.key,
        input = btn.parentElement.querySelector('input');
      btn.classList.toggle('on', !!c.keys[k]);
      btn.classList.toggle('here', !!keyAt(c, k, t));
      if (c.keys[k] || c[k] != null) {
        const value = valueAt(c, k, t);
        input.value = value;
        input.nextElementSibling.textContent = Number(value.toFixed(2));
      }
    });
    if ($('curve') && ($('curve').offsetWidth || $('wheel').offsetWidth)) paint(c, t);
  }
  function paint(c, t) {
    const curve = $('curve'),
      wheelEl = $('wheel');
    const ctx = curve.getContext('2d'),
      points = c.curves?.[channel] ?? identity;
    ctx.fillStyle = '#111317';
    ctx.fillRect(0, 0, 320, 320);
    ctx.strokeStyle = '#373a40';
    ctx.beginPath();
    for (let i = 0; i <= 320; i += 80) {
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 320);
      ctx.moveTo(0, i);
      ctx.lineTo(320, i);
    }
    ctx.stroke();
    ctx.beginPath();
    ctx.strokeStyle = { Y: '#fff', R: '#f66', G: '#6fa', B: '#6af' }[channel];
    ctx.lineWidth = 2;
    for (let i = 0; i <= 320; i++) ctx.lineTo(i, 320 - 320 * curveValue(points, i / 320));
    ctx.stroke();
    ctx.fillStyle = ctx.strokeStyle;
    for (const [x, y] of points) ctx.fillRect(320 * x - 5, 315 - 320 * y, 10, 10);
    const wc = wheelEl.getContext('2d');
    if (typeof wc.createConicGradient !== 'function') return;
    const gradient = wc.createConicGradient(0, 120, 120);
    for (let i = 0; i <= 360; i += 60) gradient.addColorStop(i / 360, 'hsl(' + i + ' 85% 58%)');
    const shade = wc.createRadialGradient(120, 120, 0, 120, 120, 115);
    shade.addColorStop(0, '#888');
    shade.addColorStop(1, '#8880');
    wc.clearRect(0, 0, 240, 240);
    wc.beginPath();
    wc.arc(120, 120, 115, 0, Math.PI * 2);
    wc.fillStyle = gradient;
    wc.fill();
    wc.fillStyle = shade;
    wc.fill();
    wc.beginPath();
    wc.arc(120 + valueAt(c, 'wx' + wheel, t) * 1.12, 120 + valueAt(c, 'wy' + wheel, t) * 1.12, 8, 0, Math.PI * 2);
    wc.strokeStyle = '#fff';
    wc.lineWidth = 4;
    wc.stroke();
  }
  panel.addEventListener('pointerdown', (e) => {
    if (!['curve', 'wheel'].includes(e.target.id)) return;
    const rect = e.target.getBoundingClientRect(),
      c = current();
    ui.begin();
    let i;
    const change = (event) => {
      const x = clamp((event.clientX - rect.left) / rect.width, 0, 1),
        y = clamp((event.clientY - rect.top) / rect.height, 0, 1);
      if (e.target.id === 'curve') {
        c.curves ??= {};
        const points = (c.curves[channel] ??= structuredClone(identity));
        if (i == null) {
          i = points.findIndex((p) => Math.abs(p[0] - x) < 0.045);
          if (i < 0) {
            i = points.findIndex((p) => p[0] > x);
            points.splice(i, 0, [x, 1 - y]);
          }
        }
        points[i] = [
          i === 0 ? 0 : i === points.length - 1 ? 1 : clamp(x, points[i - 1][0] + 0.01, points[i + 1][0] - 0.01),
          1 - y,
        ];
      } else {
        const f = Math.max(0.47, Math.hypot(x - 0.5, y - 0.5));
        setValue(c, 'wx' + wheel, local(c), Math.round((100 * (x - 0.5)) / f));
        setValue(c, 'wy' + wheel, local(c), Math.round((100 * (y - 0.5)) / f));
      }
      update();
      ui.preview();
    };
    change(e);
    drag(e, change, () => ui.refresh());
  });
  panel.addEventListener(
    'toggle',
    (e) => {
      if (e.target.tagName === 'DETAILS' && e.target.isConnected) {
        if (e.target.open) open.add(e.target.dataset.id);
        else open.delete(e.target.dataset.id);
        if (e.target.open && e.target.querySelector('#curve, #wheel')) update();
      }
    },
    true,
  );
  panel.oninput = (e) => {
    const input = e.target,
      k = input.dataset.k,
      c = current();
    if (!k || input.type === 'number') return;
    if (!editing) {
      ui.begin();
      editing = true;
    }
    if (input.type === 'range') {
      const v = +input.value;
      if (k === 'speed') setSpeed(c, v);
      else setValue(c, k, local(c), v);
      input.nextElementSibling.textContent = v;
      update();
    } else c[k] = input.type === 'checkbox' ? input.checked : input.value;
    if (input.type === 'range' && k !== 'speed') ui.preview();
    else ui.light();
  };
  panel.onchange = (e) => {
    const input = e.target,
      k = input.dataset.k,
      c = current();
    if (!c || !k) return;
    editing = false;
    if (input.type === 'number') {
      ui.begin();
      const v = clamp(+input.value, +input.min, +input.max);
      if (k === 'duration')
        Object.assign(
          c,
          trim(c, 'right', c.start + v, c.children ? lengthOf(c.children) : ui.media.get(c.media)?.duration),
        );
      else c[k] = k === 'track' ? Math.round(v) : v;
    }
    if (input.type !== 'textarea') ui.refresh();
  };
  $('modes').onclick = (e) => {
    const b = e.target.closest('[data-action]');
    if (b) {
      mode = b.dataset.action;
      panel.scrollTop = 0;
      show();
    }
  };
  panel.onclick = async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const { action, key, at } = b.dataset,
      c = current();
    if (action === 'help') return $('help').click();
    if (action === 'group') return $('group').click();
    if (at != null) return ui.seek(c.start + Number(at));
    if (b.dataset.band != null) return chooseBand(+b.dataset.band);
    if (action?.startsWith('curve')) {
      channel = action.slice(-1);
      return show();
    }
    if (action?.startsWith('wheel')) {
      wheel = +action.slice(-1);
      return show();
    }
    if (action === 'pick') {
      ui.pick(!ui.picking);
      return show();
    }
    if (action === 'open') return ui.open(c);
    if (action === 'quickGrade' || action === 'quickSkin' || action?.startsWith('jump-')) {
      const target = action === 'quickSkin' ? 'skin' : action === 'quickGrade' ? '' : action.slice(5);
      mode = 'grade';
      if (target) open.add(target);
      show();
      panel.scrollTop = target ? (panel.querySelector('[data-id="' + target + '"]')?.offsetTop ?? 0) : 0;
      return;
    }
    if (action === 'aiSeparate') return ui.openAI('separate');
    if (action === 'aiDenoise') return ui.openAI('denoise');
    if (action === 'aiCaptions') return ui.openAI('captions');
    if (action === 'aiClone') return ui.openAI('clone');
    if (action === 'waveform') {
      await ui.analyze(ui.media.get(c.media));
      return show();
    }
    if (action === 'fonts') return rescan(true);
    if (action === 'reduceBatch' || action === 'normalizeBatch') {
      const items = ui.selected().filter((i) => ui.media.get(i.media)?.audio);
      b.disabled = true;
      try {
        const levels = [];
        if (action === 'normalizeBatch') {
          for (const item of items) levels.push(await normalizedGain(item, ui.media.get(item.media)));
          if (!items.every((i) => ui.selected().includes(i))) return;
        }
        ui.begin();
        items.forEach((item, i) => {
          if (action === 'reduceBatch') item.denoise = true;
          else {
            item.volume = levels[i];
            delete item.keys.volume;
          }
        });
        notify('Đã chỉnh âm thanh cho ' + items.length + ' clip.');
        ui.refresh();
      } catch (err) {
        notify(err.message);
      } finally {
        b.disabled = false;
      }
      return;
    }
    if (action === 'normalize') {
      b.disabled = true;
      b.textContent = 'Đang đo…';
      try {
        const volume = await normalizedGain(c, ui.media.get(c.media));
        if (current() !== c) return;
        ui.begin();
        c.volume = volume;
        delete c.keys.volume;
      } catch (err) {
        notify(err.message);
      }
      return ui.refresh();
    }
    ui.begin();
    if (key) {
      const k = keyAt(c, key, local(c));
      if (k) {
        c.keys[key] = c.keys[key].filter((p) => p !== k);
        if (!c.keys[key].length) {
          delete c.keys[key];
          c[key] = k.v;
        }
      } else setValue(c, key, local(c), Number(b.parentElement.querySelector('input').value), true);
    } else if (action === 'resetColor') {
      for (const k of Object.keys({ ...c, ...c.keys }))
        if (
          k in DEFAULT_EDIT_PARAMS ||
          /^(?:[hsl]|w[xyz])\d$/.test(k) ||
          [
            'curves',
            'zone',
            'soft',
            'invert',
            'cx',
            'cy',
            'cw',
            'ch',
            'log',
            'zoneText',
            'strokes',
            'polygon',
            'diameter',
          ].includes(k)
        ) {
          delete c[k];
          delete c.keys[k];
        }
    } else if (action === 'backMask' || action === 'clearMask') {
      const list = c.zone === 'brush' ? 'strokes' : 'polygon';
      if (action === 'backMask') c[list]?.pop();
      else c[list] = [];
    } else if (action === 'clearCurve') {
      if (c.curves) delete c.curves[channel];
    } else if (action === 'center') {
      for (const k of ['x', 'y']) setValue(c, k, local(c), 50);
    } else if (['detach', 'ungroup', 'dissolve'].includes(action)) ui.action(c, action);
    else if (action) c[action] = !c[action];
    ui.refresh();
  };
  function chooseBand(n) {
    band = n;
    ui.pick(false);
    show();
  }
  Promise.all([loadLutCatalog(), loadMeituCatalog()])
    .then(([luts, meitu]) => {
      catalog = [...luts, ...meitu.items];
      if (mode === 'grade') show();
    })
    .catch(() => notify('Không tải được danh mục màu.'));
  return { show, update, chooseBand };
}
