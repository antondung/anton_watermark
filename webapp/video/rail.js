import { active, clamp, end, lengthOf, snap, timecode, trim, copyClip, range } from './timeline.js';
import { $, drag, escapeHtml as esc, icon } from './ui.js';

export function timeline(ui) {
  const rail = $('rail'),
    board = $('board');
  const gutter = () => parseFloat(getComputedStyle(board).getPropertyValue('--gutter'));
  const unit = () => 2 ** (+$('zoom').value / 10 - 1);
  const x = (t) => gutter() + t * unit() + 'px';
  const pos = (e) => Math.max(0, (e.clientX - board.getBoundingClientRect().left - gutter()) / unit());
  let blade = false,
    moving = false;
  function drawWave(canvas) {
    const c = ui.clips.find((clip) => clip.id === canvas.dataset.wave);
    const m = ui.media.get(c.media);
    const bins = m.wave;
    const ctx = canvas.getContext('2d');
    const width = (canvas.width = Math.min(1600, Math.max(1, Math.round(c.duration * unit()))));
    const scale = bins.length / m.duration;
    ctx.fillStyle = '#69d6c6';
    for (let i = 0; i < width; i += 2) {
      const f = c.reverse ? 1 - i / width : i / width;
      const v = bins[Math.floor((c.offset + f * c.duration * c.speed) * scale)] || 0;
      const h = Math.max(1, Math.sqrt(v) * canvas.height);
      ctx.fillRect(i, (canvas.height - h) / 2, 1.5, h);
    }
  }
  function draw() {
    const p = ui.project,
      clips = ui.clips,
      length = lengthOf(clips);
    const px = unit(),
      width = Math.max(rail.clientWidth, gutter() + px * length + 140);
    board.style.width = width + 'px';
    const step = [0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600].find((n) => n * px >= 64) || 600;
    const begin = Math.max(0, Math.floor((rail.scrollLeft - gutter()) / px / step));
    const total = Math.ceil((rail.clientWidth + gutter()) / px / step) + 2;
    let ticks = '<strong>' + icon('timer') + 'Thời gian</strong>';
    for (let i = begin; i < begin + total; i++) {
      const t = i * step;
      if (t * px + gutter() > width - 60) break;
      ticks += '<span style="left:' + x(t) + '">' + timecode(t, step < 1) + '</span>';
      for (let j = 1; j < 5; j++) ticks += '<i style="left:' + x(t + (j * step) / 5) + '"></i>';
    }
    if (!ui.inside && p.marks.some((t) => t != null)) {
      const [a, b] = range(p);
      ticks +=
        '<div class="region" title="Kéo để di chuyển vùng xuất" style="left:' +
        x(a) +
        ';width:' +
        Math.max(0, (b - a) * px) +
        'px"></div>' +
        [a, b]
          .map(
            (t, i) =>
              '<div class="pin" data-pin="' + i + '" style="left:' + x(t) + '">' + (i ? 'O' : 'I') + '</div>',
          )
          .join('');
    }
    $('ruler').innerHTML = ticks;
    const top = Math.max(3, ...clips.map((c) => c.track)),
      bottom = Math.min(0, ...clips.map((c) => c.track));
    let html = '';
    for (let i = top; i >= bottom; i--) {
      const label =
        i === 1
          ? 'Chính'
          : i === 2
            ? 'Lớp phủ'
            : i === 3
              ? 'Văn bản'
              : i > 0
                ? 'Lớp ' + i
                : i === 0
                  ? 'Âm thanh'
                  : 'Âm ' + (1 - i);
      html +=
        '<div class="lane ' +
        (i === 1 ? 'main' : '') +
        '" data-track="' +
        i +
        '"><strong>' +
        icon(i === 1 ? 'video' : i === 3 ? 'type' : i > 0 ? 'layers-2' : 'music') +
        label +
        '</strong>';
      if (!clips.length && i === 1) html += '<span class="hint">Kéo video hoặc ảnh vào đây</span>';
      for (const c of clips.filter((c) => c.track === i).sort((a, b) => a.start - b.start)) {
        const m = ui.media.get(c.media);
        const title =
          (c.link ? '⛓ ' : '') +
          (c.mute ? '× ' : '') +
          (c.reverse ? '↶ ' : '') +
          (c.speed !== 1 ? Number(c.speed.toFixed(2)) + '× ' : '') +
          (c.text || c.name || m?.name || 'Clip');
        const selected = ui.selection.has(c.id);
        html +=
          '<div data-clip="' +
          c.id +
          '" class="clip ' +
          c.kind +
          (selected ? ' selected' : '') +
          '" title="' +
          esc(title) +
          ' · ' +
          timecode(c.duration) +
          '" style="left:' +
          x(c.start) +
          ';width:' +
          Math.max(5, c.duration * px) +
          'px"><span>' +
          esc(title) +
          '</span>';
        if (m?.thumb && c.kind !== 'audio')
          html += '<div class="strip" style="background-image:url(' + m.thumb + ')"></div>';
        if (c.kind === 'audio' && m?.wave)
          html += '<canvas class="wave" height="28" data-wave="' + c.id + '"></canvas>';
        if (selected)
          for (const t of new Set(
            Object.values(c.keys)
              .flat()
              .map((k) => k.t),
          ))
            html += '<em style="left:' + (100 * t) / c.duration + '%"></em>';
        html += '<i class="grip" data-side="left"></i><i class="grip" data-side="right"></i></div>';
      }
      html += '</div>';
    }
    $('lanes').innerHTML = html;
    $('lanes').querySelectorAll('.wave').forEach(drawWave);
    $('total').textContent = timecode(length);
    for (const id of ['magnet', 'snap', 'hover']) $(id).classList.toggle('on', p[id]);
    $('root').hidden = !ui.inside;
    for (const id of ['markI', 'markO', 'clear', 'export']) $(id).disabled = ui.inside || !length;
    for (const id of ['remove', 'duplicate']) $(id).disabled = !ui.selection.size;
    $('group').disabled = ui.selection.size < 2 || ui.inside;
    $('link').disabled = ui.selection.size < 2;
    $('link').classList.toggle('on', !!ui.selected()[0]?.link);
    $('freeze').disabled = !length;
    $('play').disabled = !length;
    $('still').disabled = !length;
    tick();
  }
  function tick() {
    $('needle').style.left = x(ui.time);
    $('now').textContent = timecode(ui.time);
  }
  function follow() {
    const at = ui.time * unit();
    if (at < rail.scrollLeft || at > rail.scrollLeft + rail.clientWidth - gutter() - 10)
      rail.scrollLeft = Math.max(0, at - 10);
  }
  function zoom(v) {
    const anchor = ui.time * unit() - rail.scrollLeft;
    $('zoom').value = v;
    draw();
    rail.scrollLeft = Math.max(0, ui.time * unit() - anchor);
  }
  function fit() {
    zoom(10 * (1 + Math.log2((rail.clientWidth - gutter() - 32) / (lengthOf(ui.clips) || 30))));
    rail.scrollLeft = 0;
  }
  function tool(on) {
    blade = on;
    $('blade').classList.toggle('on', on);
    $('pointer').classList.toggle('on', !on);
  }
  $('blade').onclick = () => tool(true);
  $('pointer').onclick = () => tool(false);
  $('in').onclick = () => zoom(+$('zoom').value + 7);
  $('out').onclick = () => zoom(+$('zoom').value - 7);
  $('zoom').oninput = () => {
    draw();
    follow();
  };
  $('fit').onclick = fit;
  for (const id of ['magnet', 'snap', 'hover'])
    $(id).onclick = () => {
      ui.project[id] = !ui.project[id];
      $('axis').hidden = true;
      ui.light();
    };
  let oldLeft = 0;
  rail.onscroll = () => {
    if (rail.scrollLeft !== oldLeft) {
      oldLeft = rail.scrollLeft;
      draw();
    }
  };
  rail.onwheel = (e) => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    zoom(+$('zoom').value - Math.sign(e.deltaY) * 4);
  };
  board.onpointerdown = (e) => {
    if (e.button !== 0 || e.target.closest('strong')) return;
    const el = e.target.closest('.clip'),
      pin = e.target.dataset.pin;
    const c = ui.clips.find((c) => c.id === el?.dataset.clip);
    const at = pos(e),
      originalTime = ui.time;
    moving = true;
    $('axis').hidden = true;
    ui.pause();
    const stop = () => {
      moving = false;
    };
    if (e.target.classList.contains('region')) {
      const [begin, finish] = range(ui.project);
      ui.begin();
      return drag(
        e,
        (event) => {
          const delta = clamp(pos(event) - at, -begin, lengthOf(ui.clips) - finish);
          ui.project.marks = [begin + delta, finish + delta];
          draw();
        },
        () => {
          stop();
          ui.refresh();
        },
      );
    }
    if (pin != null) {
      ui.begin();
      return drag(
        e,
        (event) => {
          const [a, b] = range(ui.project);
          ui.project.marks[+pin] = +pin
            ? clamp(pos(event), a + 0.01, lengthOf(ui.clips))
            : clamp(pos(event), 0, b - 0.01);
          draw();
        },
        () => {
          stop();
          ui.refresh();
        },
      );
    }
    if (!c) {
      if (!e.target.closest('#ruler')) ui.select([]);
      ui.seek(at);
      return drag(e, (event) => ui.seek(pos(event)), stop);
    }
    if (blade) {
      stop();
      ui.select([c]);
      ui.seek(at);
      return ui.cut();
    }
    if (e.shiftKey) {
      stop();
      return ui.select(ui.selection.has(c.id) ? ui.selected().filter((i) => i !== c) : [...ui.selected(), c]);
    }
    const side = e.target.dataset.side;
    if (!ui.selection.has(c.id) || side)
      ui.select(c.link && !side ? ui.clips.filter((item) => item.link === c.link) : [c]);
    const time = clamp(at, c.start, end(c) - 0.0001);
    if (!side) ui.seek(time);
    const originals = ui.selected().map((i) => structuredClone(i));
    const initial = originals.find((i) => i.id === c.id);
    let changed = false,
      targets;
    drag(
      e,
      (event) => {
        if (!changed && Math.hypot(event.clientX - e.clientX, event.clientY - e.clientY) < 4) return;
        if (!changed) {
          ui.begin();
          changed = true;
          targets = originals.map((o) => ui.clips.find((i) => i.id === o.id));
          if (!side && (e.ctrlKey || e.metaKey)) {
            targets = targets.map(copyClip);
            ui.clips.push(...targets);
            ui.select(targets);
          }
        }
        const other = ui.clips.filter((i) => !targets.includes(i));
        const anchors = [0, originalTime, ...other.flatMap((i) => [i.start, end(i)])];
        const snapTime = (t) => (ui.project.snap ? snap(t, anchors, 8 / unit()) : t);
        const delta = (event.clientX - e.clientX) / unit();
        if (side) {
          const duration = c.children ? lengthOf(c.children) : ui.media.get(c.media)?.duration;
          Object.assign(
            c,
            trim(initial, side, snapTime((side === 'left' ? initial.start : end(initial)) + delta), duration),
          );
          ui.seek(side === 'left' ? c.start : end(c) - 0.001);
        } else {
          let start = snapTime(initial.start + delta);
          if (start === initial.start + delta) start = snapTime(start + c.duration) - c.duration;
          if (targets.length === 1) {
            const row = document.elementFromPoint(event.clientX, event.clientY)?.closest('.lane');
            const target = targets[0];
            if (row && +row.dataset.track <= 0 === (target.kind === 'audio')) target.track = +row.dataset.track;
            if (target.track === 1 && ui.project.magnet) {
              const last = lengthOf(other.filter((i) => i.track === 1));
              if (start > last) start = last;
            }
          }
          const d = Math.max(start - initial.start, -Math.min(...originals.map((i) => i.start)));
          targets.forEach((i, n) => (i.start = originals[n].start + d));
          ui.seek(time + d);
        }
        draw();
      },
      () => {
        stop();
        if (changed) ui.refresh();
        else if (ui.selection.size > 1 && !c.link) ui.select([c]);
      },
    );
  };
  // Clip elements are rebuilt on selection, so detect a double tap by clip identity.
  let lastClick;
  board.addEventListener(
    'pointerdown',
    (e) => {
      const id = e.target.closest('.clip')?.dataset.clip;
      const c = ui.clips.find((i) => i.id === id);
      if (c?.children && lastClick?.id === id && e.timeStamp - lastClick.time < 350 && !blade) {
        e.stopImmediatePropagation();
        lastClick = null;
        ui.open(c);
      } else lastClick = { id, time: e.timeStamp };
    },
    true,
  );
  board.onpointermove = (e) => {
    if (!ui.project.hover || moving || ui.playing || e.pointerType !== 'mouse') return;
    $('axis').hidden = false;
    $('axis').style.left = x(pos(e));
    ui.preview(pos(e));
  };
  board.onpointerleave = () => {
    if (!$('axis').hidden) {
      $('axis').hidden = true;
      ui.preview();
    }
  };
  board.ondragover = (e) => e.preventDefault();
  board.ondrop = (e) => {
    const id = e.dataTransfer.getData('application/x-gxtt');
    if (!id) return;
    e.preventDefault();
    const row = e.target.closest('.lane');
    ui.insert(id, pos(e), row ? +row.dataset.track : 1);
  };
  new ResizeObserver(draw).observe(rail);
  return { draw, fit, tick, follow, pos };
}
