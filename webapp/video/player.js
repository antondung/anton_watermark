import { $, drag, icon, notify } from './ui.js';
import { clamp, lengthOf, setValue, valueAt } from './timeline.js';
import { Renderer } from './render.js';
import { sampleRate, mixAudio, hasAudio } from './media.js';
import { bandAt } from './grade.js';

export function player(ui) {
  const renderer = new Renderer(ui.media);
  const screen = $('preview'),
    ctx = screen.getContext('2d', { alpha: false });
  let pending, drawing, session, audio;
  // Keep the drawing pad in layer coordinates, including portrait video and compounds.
  renderer.onSource = (clip, source, time) => {
    const pad = $('maskPad');
    if (session || !pad || !ui.selection.has(clip.id) || pad.dataset.frame === String(time)) return;
    const frame = document.createElement('canvas');
    frame.width = pad.width;
    frame.height = pad.height;
    frame.getContext('2d').drawImage(source, 0, 0, frame.width, frame.height);
    pad.style.backgroundImage = 'url(' + frame.toDataURL('image/webp', 0.8) + ')';
    pad.dataset.frame = String(time);
  };
  function fit() {
    const stage = $('stage');
    const ratio = Math.min(stage.clientWidth / screen.width, stage.clientHeight / screen.height);
    screen.style.width = Math.floor(screen.width * ratio) + 'px';
    screen.style.height = Math.floor(screen.height * ratio) + 'px';
  }
  new ResizeObserver(fit).observe($('stage'));
  async function draw() {
    try {
      while (pending != null) {
        const t = pending;
        pending = null;
        const frame = await renderer.render(ui.project, t, +$('proxy').value, ui.clips);
        if (screen.width !== frame.width || screen.height !== frame.height) {
          screen.width = frame.width;
          screen.height = frame.height;
          fit();
        }
        ctx.drawImage(frame, 0, 0);
      }
    } catch (error) {
      pause();
      notify(error.message);
    } finally {
      drawing = null;
    }
  }
  function preview(t = ui.time) {
    const length = lengthOf(ui.clips);
    $('blank').hidden = !!length;
    pending = clamp(t, 0, Math.max(0, length - 0.0001));
    drawing ??= draw();
    return drawing;
  }
  function pause() {
    if (!session) return;
    for (const node of session.nodes) node.stop();
    session = null;
    $('play').innerHTML = icon('play');
  }
  function seek(t) {
    pause();
    ui.time = clamp(t, 0, lengthOf(ui.clips));
    ui.tick();
    preview();
  }
  async function play() {
    if (session) return pause();
    const duration = lengthOf(ui.clips);
    if (!duration) return;
    if (ui.time >= duration - 0.001) seek(0);
    const start = ui.time;
    const token = (session = { nodes: new Set() });
    $('play').innerHTML = icon('pause');
    const audible = hasAudio(ui.clips, ui.media);
    const clock = () => (audible ? audio.currentTime : performance.now() / 1000);
    try {
      if (audible) {
        audio ??= new AudioContext({ sampleRate });
        await audio.resume();
      }
      let zero,
        offset = 0,
        busy = false;
      const queue = async () => {
        if (busy || offset >= duration - start) return;
        busy = true;
        try {
          const n = Math.min(sampleRate, Math.max(1, Math.round((duration - start - offset) * sampleRate)));
          const buffer = await mixAudio(ui.clips, ui.media, start + offset, n);
          if (session !== token) return;
          const node = audio.createBufferSource();
          node.buffer = buffer;
          node.connect(audio.destination);
          token.nodes.add(node);
          node.onended = () => {
            token.nodes.delete(node);
            node.disconnect();
          };
          zero ??= clock() + 0.04;
          const delay = clock() - (zero + offset);
          if (delay < buffer.duration) node.start(Math.max(clock(), zero + offset), Math.max(0, delay));
          offset += n / sampleRate;
        } catch (err) {
          if (session === token) {
            pause();
            notify(err.message);
          }
        } finally {
          busy = false;
        }
      };
      await preview();
      if (audible) await queue();
      zero ??= clock();
      function loop() {
        if (session !== token) return;
        const elapsed = Math.max(0, clock() - zero);
        ui.time = Math.min(duration, start + elapsed);
        ui.tick(true);
        preview();
        if (ui.time >= duration) return pause();
        if (audible && offset < elapsed + 1.2) queue();
        requestAnimationFrame(loop);
      }
      loop();
    } catch (err) {
      pause();
      notify(err.message);
    }
  }
  function pick(enabled) {
    ui.picking = enabled;
    $('stage').classList.toggle('picking', enabled);
    $('loupe').hidden = true;
  }
  const pixel = (e) => {
    const rect = screen.getBoundingClientRect();
    const x = clamp(Math.floor(((e.clientX - rect.left) * screen.width) / rect.width), 0, screen.width - 1);
    const y = clamp(Math.floor(((e.clientY - rect.top) * screen.height) / rect.height), 0, screen.height - 1);
    return [x, y];
  };
  screen.onpointermove = (e) => {
    if (!ui.picking) return;
    const [x, y] = pixel(e);
    $('loupe').hidden = false;
    const zoom = $('loupe').getContext('2d');
    zoom.imageSmoothingEnabled = false;
    zoom.clearRect(0, 0, 66, 66);
    zoom.drawImage(screen, x - 5, y - 5, 11, 11, 0, 0, 66, 66);
    zoom.strokeStyle = '#222';
    zoom.strokeRect(29, 29, 8, 8);
    zoom.strokeStyle = 'white';
    zoom.strokeRect(30, 30, 6, 6);
    Object.assign($('loupe').style, { left: e.clientX + 12 + 'px', top: e.clientY - 66 + 'px' });
  };
  screen.onpointerleave = () => ($('loupe').hidden = true);
  screen.onpointerdown = (e) => {
    if (ui.picking) return ui.chooseBand(bandAt(ctx.getImageData(...pixel(e), 1, 1).data));
    const c = ui.selected()[0];
    if (!c || c.kind === 'audio') return notify('Chọn một lớp hình hoặc chữ trên dòng thời gian.');
    ui.begin();
    const t = clamp(ui.time - c.start, 0, c.duration),
      x = valueAt(c, 'x', t),
      y = valueAt(c, 'y', t);
    drag(
      e,
      (event) => {
        setValue(c, 'x', t, clamp(x + ((event.clientX - e.clientX) * 100) / screen.clientWidth, -50, 150));
        setValue(c, 'y', t, clamp(y + ((event.clientY - e.clientY) * 100) / screen.clientHeight, -50, 150));
        preview();
        ui.tick();
      },
      () => ui.refresh(),
    );
  };
  $('play').onclick = play;
  $('proxy').onchange = () => preview();
  $('prev').onclick = () => seek(ui.time - 1 / +$('fps').value);
  $('next').onclick = () => seek(ui.time + 1 / +$('fps').value);
  $('full').onclick = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await $('viewer').requestFullscreen();
    } catch {
      notify('Trình duyệt không hỗ trợ chế độ toàn màn hình.');
    }
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause();
  });
  return {
    play,
    pause,
    seek,
    preview,
    pick,
    get playing() {
      return !!session;
    },
    async release() {
      pause();
      await drawing;
      await renderer.close();
    },
  };
}
