import {
  DEFAULT_MAKEUP_PARAMS,
  MAKEUP_PRESETS,
  MAKEUP_PALETTES
} from './makeup-engine.js';

const MAKEUP_TOOLS = [
  { id: 'lip', label: '💄 Son môi', isActive: (p) => (p.lipIntensity || 0) > 0 },
  { id: 'lash', label: '👁️ Lông mi', isActive: (p) => (p.lashIntensity || 0) > 0 },
  { id: 'blush', label: '🌸 Má hồng', isActive: (p) => (p.blushIntensity || 0) > 0 },
  { id: 'contour', label: '✨ Khối', isActive: (p) => (p.contourShadow || 0) > 0 || (p.contourHighlight || 0) > 0 },
  { id: 'shadow', label: '🎨 Phấn mắt', isActive: (p) => (p.shadowIntensity || 0) > 0 || (p.shadowShimmer || 0) > 0 },
  { id: 'aegyo', label: '😊 Bọng mắt', isActive: (p) => (p.aegyoIntensity || 0) > 0 },
  { id: 'freckle', label: '☀️ Tàn nhang', isActive: (p) => (p.freckleIntensity || 0) > 0 },
  { id: 'head', label: '🧑 Cỡ đầu', isActive: (p) => (p.headSize || 0) !== 0 }
];

const HEAD_QUICK_CHIPS = [
  { value: 0, label: 'Gốc 0' },
  { value: -18, label: 'Nhỏ nhẹ -18' },
  { value: -32, label: 'Chuẩn -32' },
  { value: -45, label: 'Nhỏ gọn -45' }
];

function samePreset(params, presetValues) {
  for (const key of Object.keys(DEFAULT_MAKEUP_PARAMS)) {
    if ((params[key] ?? DEFAULT_MAKEUP_PARAMS[key]) !== (presetValues[key] ?? DEFAULT_MAKEUP_PARAMS[key])) {
      return false;
    }
  }
  return true;
}

export function mountMakeupPanel({ container, getParams, onChange, onReset, showFaceStatus = false }) {
  let activeTool = 'lip';

  container.innerHTML = '';

  // 1. Tiêu đề + Đặt lại gốc
  const header = document.createElement('div');
  header.className = 'card-title';
  const titleSpan = document.createElement('span');
  titleSpan.textContent = 'Makeup AI (Hypic / Meitu)';
  const resetBtn = document.createElement('button');
  resetBtn.type = 'button';
  resetBtn.className = 'link-btn';
  resetBtn.textContent = 'Đặt lại gốc';
  resetBtn.addEventListener('click', () => {
    onReset();
    sync();
  });
  header.append(titleSpan, resetBtn);
  container.appendChild(header);

  // 2. Nhãn trạng thái nhận diện khuôn mặt (chỉ hiện trong Modal)
  let faceBadge = null;
  if (showFaceStatus) {
    faceBadge = document.createElement('div');
    faceBadge.className = 'makeup-face-status';
    faceBadge.hidden = true;
    container.appendChild(faceBadge);
  }

  // 3. Hàng Preset 1 chạm
  const presetRow = document.createElement('div');
  presetRow.className = 'beauty-presets';
  const presetBtns = MAKEUP_PRESETS.map((preset) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'beauty-chip';
    btn.textContent = preset.label;
    btn.addEventListener('click', () => {
      onChange({ ...DEFAULT_MAKEUP_PARAMS, ...preset.values });
      sync();
    });
    presetRow.appendChild(btn);
    return { preset, btn };
  });
  container.appendChild(presetRow);

  // 3b. Thanh Độ đậm tổng thể lớp trang điểm (giúp chỉnh nhẹ/đậm cả bộ makeup bằng 1 thanh trượt)
  const masterWrap = document.createElement('div');
  masterWrap.className = 'field';
  masterWrap.style.marginBottom = '10px';
  const masterLbl = document.createElement('label');
  const masterTitle = document.createElement('span');
  masterTitle.textContent = 'Độ đậm Makeup tổng thể';
  const masterValEl = document.createElement('span');
  masterLbl.append(masterTitle, masterValEl);
  const masterInput = document.createElement('input');
  masterInput.type = 'range';
  masterInput.min = '0';
  masterInput.max = '100';
  masterInput.step = '2';
  masterInput.addEventListener('input', () => {
    const v = Number(masterInput.value);
    masterValEl.textContent = `${v}%`;
    onChange({ masterIntensity: v });
    syncBadgesOnly();
  });
  masterWrap.append(masterLbl, masterInput);
  container.appendChild(masterWrap);

  // 4. Thanh chọn 8 công cụ Makeup
  const toolBar = document.createElement('div');
  toolBar.className = 'makeup-tool-bar';
  const toolBtns = MAKEUP_TOOLS.map((tool) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'makeup-tool-btn';
    btn.textContent = tool.label;
    btn.addEventListener('click', () => {
      activeTool = tool.id;
      sync();
    });
    toolBar.appendChild(btn);
    return { tool, btn };
  });
  container.appendChild(toolBar);

  // 5. Vùng điều khiển chi tiết của công cụ đang chọn
  const detailBox = document.createElement('div');
  detailBox.className = 'makeup-detail-box';
  container.appendChild(detailBox);

  function addStylePills(items, currentValue, key, onPickExtra = null) {
    const row = document.createElement('div');
    row.className = 'makeup-style-row';
    for (const item of items) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `makeup-style-btn ${currentValue === item.id ? 'active' : ''}`;
      btn.textContent = item.label;
      btn.addEventListener('click', () => {
        const patch = { [key]: item.id };
        if (onPickExtra) Object.assign(patch, onPickExtra(getParams()));
        onChange(patch);
        sync();
      });
      row.appendChild(btn);
    }
    detailBox.appendChild(row);
  }

  function addSwatches(colors, currentColor, key, intensityKey, defaultOnPick = 52, allowCustom = false) {
    const row = document.createElement('div');
    row.className = 'makeup-swatch-row';
    for (const entry of colors) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `makeup-swatch ${String(currentColor).toLowerCase() === entry.color.toLowerCase() ? 'active' : ''}`;
      btn.style.backgroundColor = entry.color;
      btn.title = entry.label;
      btn.setAttribute('aria-label', entry.label);
      btn.addEventListener('click', () => {
        const cur = getParams();
        const patch = { [key]: entry.color };
        if (intensityKey && !(cur[intensityKey] > 0)) {
          patch[intensityKey] = defaultOnPick;
        }
        onChange(patch);
        sync();
      });
      row.appendChild(btn);
    }
    if (allowCustom) {
      const picker = document.createElement('input');
      picker.type = 'color';
      picker.className = 'makeup-color-picker';
      picker.value = currentColor || '#c94b2d';
      picker.title = 'Chọn màu tùy chỉnh';
      picker.addEventListener('input', () => {
        const cur = getParams();
        const patch = { [key]: picker.value };
        if (intensityKey && !(cur[intensityKey] > 0)) {
          patch[intensityKey] = defaultOnPick;
        }
        onChange(patch);
        syncBadgesOnly();
      });
      row.appendChild(picker);
    }
    detailBox.appendChild(row);
  }

  function addSlider({ label, key, min = 0, max = 100, step = 2, unit = '%' }) {
    const wrap = document.createElement('div');
    wrap.className = 'field';
    const curVal = getParams()[key] ?? 0;

    const lbl = document.createElement('label');
    const nameEl = document.createElement('span');
    nameEl.textContent = label;
    const valEl = document.createElement('span');
    valEl.textContent = `${curVal > 0 && !unit ? `+${curVal}` : curVal}${unit}`;
    lbl.append(nameEl, valEl);

    const input = document.createElement('input');
    input.type = 'range';
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(curVal);
    input.addEventListener('input', () => {
      const v = Number(input.value);
      valEl.textContent = `${v > 0 && !unit ? `+${v}` : v}${unit}`;
      onChange({ [key]: v });
      syncBadgesOnly();
    });

    wrap.append(lbl, input);
    detailBox.appendChild(wrap);
  }

  function syncBadgesOnly() {
    const p = getParams();
    const mVal = p.masterIntensity ?? 100;
    masterInput.value = String(mVal);
    masterValEl.textContent = `${mVal}%`;
    for (const { preset, btn } of presetBtns) {
      btn.classList.toggle('active', samePreset(p, preset.values));
    }
    for (const { tool, btn } of toolBtns) {
      btn.classList.toggle('active', tool.id === activeTool);
      btn.classList.toggle('has-value', tool.isActive(p));
    }
  }

  function renderDetail() {
    const p = getParams();
    detailBox.innerHTML = '';

    if (activeTool === 'lip') {
      addStylePills(MAKEUP_PALETTES.lipFinishes, p.lipFinish, 'lipFinish', (cur) => (cur.lipIntensity > 0 ? {} : { lipIntensity: 55 }));
      addSwatches(MAKEUP_PALETTES.lipColors, p.lipColor, 'lipColor', 'lipIntensity', 55, true);
      addSlider({ label: 'Độ đậm son môi', key: 'lipIntensity' });
    } else if (activeTool === 'lash') {
      addStylePills(MAKEUP_PALETTES.lashStyles, p.lashStyle, 'lashStyle', (cur) => (cur.lashIntensity > 0 ? {} : { lashIntensity: 56 }));
      addSwatches(MAKEUP_PALETTES.lashColors, p.lashColor, 'lashColor', 'lashIntensity', 56, false);
      addSlider({ label: 'Độ cong & dày mi', key: 'lashIntensity' });
    } else if (activeTool === 'blush') {
      addStylePills(MAKEUP_PALETTES.blushStyles, p.blushStyle, 'blushStyle', (cur) => (cur.blushIntensity > 0 ? {} : { blushIntensity: 42 }));
      addSwatches(MAKEUP_PALETTES.blushColors, p.blushColor, 'blushColor', 'blushIntensity', 42, true);
      addSlider({ label: 'Độ đậm má hồng', key: 'blushIntensity' });
    } else if (activeTool === 'contour') {
      addStylePills(MAKEUP_PALETTES.contourStyles, p.contourStyle, 'contourStyle', (cur) =>
        (cur.contourShadow > 0 || cur.contourHighlight > 0 ? {} : { contourShadow: 38, contourHighlight: 36 })
      );
      addSlider({ label: 'Tạo khối tối (Sống mũi / Hàm)', key: 'contourShadow' });
      addSlider({ label: 'Bắt sáng (Highlight)', key: 'contourHighlight' });
    } else if (activeTool === 'shadow') {
      const paletteSwatches = MAKEUP_PALETTES.shadowPalettes.map((item) => ({
        id: item.id,
        label: item.label,
        base: item.base,
        crease: item.crease
      }));
      const row = document.createElement('div');
      row.className = 'makeup-style-row';
      for (const item of paletteSwatches) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `makeup-style-btn ${p.shadowPalette === item.id ? 'active' : ''}`;
        btn.innerHTML = `<span class="makeup-dual-dot" style="background:linear-gradient(135deg,${item.base} 50%,${item.crease} 50%)"></span>${item.label}`;
        btn.addEventListener('click', () => {
          const patch = { shadowPalette: item.id };
          if (!(getParams().shadowIntensity > 0)) patch.shadowIntensity = 44;
          onChange(patch);
          sync();
        });
        row.appendChild(btn);
      }
      detailBox.appendChild(row);
      addSlider({ label: 'Độ đậm phấn mắt', key: 'shadowIntensity' });
      addSlider({ label: 'Nhũ mắt lấp lánh', key: 'shadowShimmer' });
    } else if (activeTool === 'aegyo') {
      addStylePills(MAKEUP_PALETTES.aegyoStyles, p.aegyoStyle, 'aegyoStyle', (cur) => (cur.aegyoIntensity > 0 ? {} : { aegyoIntensity: 48 }));
      addSlider({ label: 'Độ nổi bọng mắt cười', key: 'aegyoIntensity' });
    } else if (activeTool === 'freckle') {
      addStylePills(MAKEUP_PALETTES.freckleStyles, p.freckleStyle, 'freckleStyle', (cur) => (cur.freckleIntensity > 0 ? {} : { freckleIntensity: 46 }));
      addSlider({ label: 'Độ rõ tàn nhang', key: 'freckleIntensity' });
    } else if (activeTool === 'head') {
      const row = document.createElement('div');
      row.className = 'makeup-style-row';
      for (const chip of HEAD_QUICK_CHIPS) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `makeup-style-btn ${(p.headSize || 0) === chip.value ? 'active' : ''}`;
        btn.textContent = chip.label;
        btn.addEventListener('click', () => {
          onChange({ headSize: chip.value });
          sync();
        });
        row.appendChild(btn);
      }
      detailBox.appendChild(row);
      addSlider({ label: 'Cỡ đầu (Âm: Thu nhỏ ↔ Dương: To hơn)', key: 'headSize', min: -50, max: 50, step: 2, unit: '' });
    }
  }

  function sync() {
    syncBadgesOnly();
    renderDetail();
  }

  function setFaceStatus(status, count = 0) {
    if (!faceBadge) return;
    faceBadge.className = 'makeup-face-status';
    if (status === 'loading') {
      faceBadge.hidden = false;
      faceBadge.classList.add('is-loading');
      faceBadge.textContent = '⏳ Đang nhận diện khuôn mặt AI...';
    } else if (status === 'ok') {
      faceBadge.hidden = false;
      faceBadge.classList.add('is-ok');
      faceBadge.textContent = `✓ Đã nhận diện ${count} khuôn mặt`;
    } else if (status === 'warn') {
      faceBadge.hidden = false;
      faceBadge.classList.add('is-warn');
      faceBadge.textContent = '⚠️ Không thấy khuôn mặt rõ trong ảnh';
    } else {
      faceBadge.hidden = true;
      faceBadge.textContent = '';
    }
  }

  sync();
  return { sync, setFaceStatus };
}
