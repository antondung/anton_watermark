import { $, download, notify } from './ui.js';
import { readMedia, hasAudio, sampleRate } from './media.js';
import { range, timecode, lengthOf, newClip, toSrt } from './timeline.js';
import { endpoint, renderInput, infer, captionClips, emptyTrack, pcm16, wavPreview } from './ai-audio.js';

const descriptions = {
  denoise:
    'Lọc tiếng nền để làm rõ lời nói. AI tạo một rãnh giọng đơn kênh và giữ clip gốc ở trạng thái tắt tiếng.',
  speak:
    'Tạo thuyết minh bằng giọng Việt của VieNeu hoặc giọng riêng đã được cấp quyền trên máy chủ. Chọn giọng và nhập nội dung để nghe thử.',
  separate:
    'HTDemucs tách lời nói hoặc tiếng hát khỏi phần nền. Nghe riêng từng phần trước khi đặt vào rãnh mới. Clip gốc sẽ được tắt tiếng.',
  clone:
    'Chọn 3–8 giây có một người nói rõ, ít tiếng nền. VieNeu tạo lời đọc tiếng Việt theo giọng mẫu. Mẫu thu riêng chỉ dùng trong phiên này.',
  captions:
    'Whisper nhận dạng lời nói và căn thời gian theo từng từ. Bạn có thể sửa lời và tải SRT hoặc TXT trước khi thêm phụ đề.',
};
const names = {
  vocals: 'Giọng đã tách',
  backing: 'Nhạc nền',
  speech: 'Thuyết minh AI',
  clean: 'Giọng đã lọc nhiễu',
};
const actions = {
  separate: 'Tách giọng và nền',
  clone: 'Tạo giọng đọc',
  speak: 'Đọc văn bản',
  captions: 'Nhận dạng lời nói',
  denoise: 'Giảm nhiễu',
};
const replacesAudio = (task) => task === 'separate' || task === 'denoise';

export function setupAudioAI(ui, library, rail, importing) {
  const dialog = $('aiBox'),
    source = $('aiSource');
  let task,
    ready = false,
    controller,
    result,
    input,
    external,
    recording,
    microphone,
    tick,
    session = 0,
    maxSeconds = 1200;
  const urls = [];
  let remote = false;
  const status = (text = '', error = false) => {
    $('aiStatus').textContent = text;
    $('aiStatus').classList.toggle('error', error);
  };
  function releaseMedia() {
    external?.input?.dispose();
    external = null;
    $('voiceFile').value = '';
    $('aiConsent').checked = false;
    $('micTime').textContent = '';
  }
  function stopRecording() {
    clearInterval(tick);
    if (recording?.state === 'recording') recording.stop();
    microphone?.getTracks().forEach((track) => track.stop());
    microphone = null;
    $('mic').textContent = 'Bắt đầu thu âm';
  }
  function clearAudio() {
    for (const audio of dialog.querySelectorAll('audio')) {
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
    }
    $('sampleAudio').hidden = true;
    while (urls.length) URL.revokeObjectURL(urls.pop());
  }
  function playFile(player, blob) {
    const url = URL.createObjectURL(blob);
    urls.push(url);
    player.src = url;
    player.hidden = false;
    player.onplay = () =>
      dialog.querySelectorAll('audio').forEach((a) => {
        if (a !== player) a.pause();
      });
  }
  function display() {
    const running = !!controller,
      done = !!result;
    $('aiOptions').disabled = running;
    $('aiOptions').hidden = done;
    $('aiResults').hidden = !done;
    $('aiApply').hidden = $('aiAgain').hidden = !done;
    $('aiRun').hidden = done || running;
    $('aiRun').disabled = !ready || !!microphone || (task === 'speak' ? !$('aiVoice').value : !source.value);
    $('aiCancel').hidden = $('aiProgress').hidden = !running;
    $('aiClose').disabled = running;
    for (const button of $('aiTabs').children) {
      button.disabled = running || !!microphone;
      button.classList.toggle('on', task === button.dataset.task);
    }
    $('aiRun').textContent = actions[task];
    $('aiInfo').textContent = descriptions[task];
    source.disabled = !!microphone;
  }
  function selectedClip() {
    return ui.clips.find((c) => c.id === source.value);
  }
  function updateExcerpt() {
    clearAudio();
    const c = selectedClip();
    const length = c?.duration ?? external?.duration ?? 0;
    const start = c && ui.time >= c.start && ui.time < c.start + c.duration - 3 ? ui.time - c.start : 0;
    $('sampleStart').max = Math.max(0, length - 3);
    $('sampleStart').value = Math.min(Math.floor(start * 10) / 10, +$('sampleStart').max);
    $('sampleLength').value = Math.min(6, Math.max(3, Math.floor((length - start) * 10) / 10));
    $('aiExcerpt').hidden = task !== 'clone' || !length;
    $('micRow').hidden = source.value !== 'mic';
    $('voiceFileRow').hidden = source.value !== 'file';
    display();
  }
  function configure(next) {
    session++;
    stopRecording();
    releaseMedia();
    task = next;
    result = input = null;
    source.replaceChildren();
    $('sourceLabel').textContent = task === 'clone' ? 'Giọng mẫu' : 'Nguồn âm thanh';
    $('aiClone').hidden = !['clone', 'speak'].includes(task);
    $('aiVoiceConsent').hidden = task !== 'clone';
    $('aiVoiceRow').hidden = task !== 'speak';
    $('aiSourceRow').hidden = task === 'speak';
    $('aiCaptions').hidden = task !== 'captions';
    if (task === 'captions') {
      source.add(new Option('Toàn dòng thời gian', 'all'));
      if (!ui.inside && ui.project.marks.some((t) => t != null))
        source.add(new Option('Vùng đã chọn I / O', 'range'));
    }
    for (const c of ui.clips) {
      const media = ui.media.get(c.media);
      if (!media?.audio) continue;
      source.add(new Option(timecode(c.start, false) + ' · ' + media.name, c.id));
    }
    if (task === 'clone') {
      source.add(new Option('Chọn tệp từ máy…', 'file'));
      if (navigator.mediaDevices?.getUserMedia && window.MediaRecorder)
        source.add(new Option('Thu bằng micrô', 'mic'));
    }
    const selected = ui.selected();
    if (selected.length === 1 && ui.media.get(selected[0].media)?.audio) source.value = selected[0].id;
    if (ready)
      status(
        !source.value && task !== 'speak' ? 'Nhập hoặc chọn một clip có tiếng trước khi tách.' : 'Đã sẵn sàng.',
      );
    updateExcerpt();
  }
  async function open(next = 'separate') {
    if (importing()) return notify('Đợi ứng dụng đọc xong các tệp.');
    ui.pause();
    ready = false;
    dialog.showModal();
    configure(next);
    status('Đang kiểm tra mô hình AI…');
    try {
      const response = await fetch(endpoint, { cache: 'no-store' });
      if (!response.ok || !response.headers.get('Content-Type')?.startsWith('application/json'))
        throw new Error('Máy chủ chưa hỗ trợ AI. Hãy cập nhật và khởi động lại server.mjs trên máy chủ.');
      const state = await response.json();
      remote = !!state.remote;
      $('aiLocal').textContent = remote ? 'anton.duwn.id.vn' : 'Trên máy này';
      $('aiNotice').hidden = !remote;
      $('aiKeyRow').hidden = !state.locked;
      $('aiVoice').replaceChildren(
        ...state.voices.map((v) => new Option((v.name || v.id) + ' · ' + v.description, v.id)),
      );
      if (!state.ready) throw new Error(remote ? 'Máy chủ chưa cài xong mô hình AI.' : state.install);
      ready = true;
      maxSeconds = state.maxSeconds;
      status(
        state.busy
          ? 'Máy đang xử lý âm thanh. Hãy đợi trước khi chạy tác vụ tiếp theo.'
          : source.value || task === 'speak'
            ? 'Đã sẵn sàng.'
            : 'Hãy nhập một clip có âm thanh vào dòng thời gian.',
        !source.value && task !== 'speak',
      );
    } catch (err) {
      status(err.message, true);
    }
    display();
  }
  $('ai').onclick = () => open();
  $('autoCaptions').onclick = () => open('captions');
  $('aiTabs').onclick = (e) => {
    const t = e.target.closest('button')?.dataset.task;
    if (t && t !== task) configure(t);
  };
  $('aiClose').onclick = () => dialog.close();
  dialog.oncancel = (e) => {
    if (controller) {
      e.preventDefault();
      controller.abort();
    }
  };
  dialog.onclose = () => {
    session++;
    stopRecording();
    clearAudio();
    releaseMedia();
    $('aiOutputs').replaceChildren();
    $('aiCues').replaceChildren();
    $('speechText').value = '';
    result = input = null;
  };
  source.onchange = () => {
    session++;
    releaseMedia();
    if (ready) status();
    updateExcerpt();
  };

  async function loadExternal(file, id) {
    try {
      const m = await readMedia(file);
      if (id !== session) {
        m.input?.dispose();
        return;
      }
      if (!m.audio) {
        m.input?.dispose();
        throw new Error('Tệp không có âm thanh.');
      }
      external = m;
      updateExcerpt();
      status('Đã đọc mẫu dài ' + timecode(m.duration) + '. Chọn đoạn có giọng rõ nhất.');
    } catch (err) {
      if (id === session) status(err.message, true);
    }
  }
  $('voiceFile').onchange = () => {
    const file = $('voiceFile').files[0];
    releaseMedia();
    updateExcerpt();
    if (file) loadExternal(file, ++session);
  };
  $('mic').onclick = async () => {
    if (microphone) return stopRecording();
    const id = ++session;
    releaseMedia();
    updateExcerpt();
    $('mic').disabled = true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
      if (session !== id) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      microphone = stream;
      recording = new MediaRecorder(stream);
      const chunks = [];
      recording.ondataavailable = (e) => chunks.push(e.data);
      recording.onstop = async () => {
        if (session !== id) return;
        stopRecording();
        display();
        try {
          const offline = new OfflineAudioContext(2, 1, sampleRate);
          const buffer = await offline.decodeAudioData(await new Blob(chunks).arrayBuffer());
          const wav = wavPreview(new Blob([pcm16(buffer)]));
          await loadExternal(new File([wav], 'Mẫu micrô.wav', { type: 'audio/wav' }), id);
        } catch {
          status('Chưa đọc được mẫu. Hãy thu lại từ 3 đến 8 giây.', true);
        }
      };
      recording.start();
      $('mic').textContent = 'Dừng thu';
      const began = performance.now();
      tick = setInterval(() => {
        const elapsed = (performance.now() - began) / 1000;
        $('micTime').textContent = elapsed.toFixed(1) + ' / 8 giây';
        if (elapsed >= 8) stopRecording();
      }, 100);
      display();
    } catch {
      stopRecording();
      display();
      status('Không mở được micrô. Kiểm tra quyền thu âm hoặc chọn tệp từ máy.', true);
    } finally {
      $('mic').disabled = false;
    }
  };
  function getInput() {
    const c = selectedClip();
    if (['all', 'range'].includes(source.value)) {
      const [start, to] = source.value === 'all' ? [0, lengthOf(ui.clips)] : range(ui.project);
      if (!hasAudio(ui.clips, ui.media) || to <= start)
        throw new Error('Dòng thời gian chưa có tiếng hoặc vùng I / O không hợp lệ.');
      return { clips: ui.clips, media: ui.media, start, duration: to - start };
    }
    const media = external ? new Map([[external.id, external]]) : ui.media;
    const clip = external ? newClip('audio', 0, external.duration, 0, { media: external.id }) : c;
    if (!clip) throw new Error('Chọn clip hoặc cung cấp một mẫu giọng trước.');
    const offset = task === 'clone' ? Math.max(0, +$('sampleStart').value) : 0;
    const duration =
      task === 'clone' ? Math.min(8, +$('sampleLength').value, clip.duration - offset) : clip.duration;
    if (task === 'clone' && duration < 3)
      throw new Error('Đoạn giọng mẫu phải dài ít nhất 3 giây. Hãy giảm thời điểm bắt đầu hoặc đổi mẫu.');
    return { clips: [{ ...clip, mute: false }], media, start: clip.start + offset, duration, clip: c };
  }
  for (const id of ['sampleStart', 'sampleLength']) $(id).oninput = clearAudio;
  $('sampleListen').onclick = async () => {
    const id = session;
    try {
      clearAudio();
      const pcm = await renderInput(getInput(), new AbortController().signal, () => {});
      if (id !== session || controller) return;
      playFile($('sampleAudio'), wavPreview(pcm));
      await $('sampleAudio').play();
    } catch (err) {
      status(err.message, true);
    }
  };

  function button(label, fn) {
    const b = document.createElement('button');
    b.textContent = label;
    b.onclick = fn;
    return b;
  }
  function showResult() {
    const outputs = $('aiOutputs'),
      list = $('aiCues');
    outputs.replaceChildren();
    list.replaceChildren();
    $('aiStems').hidden = task !== 'separate';
    list.hidden = task !== 'captions';
    if (task === 'captions') {
      const cues = captionClips(
        result.words,
        input.start,
        input.duration,
        +$('aiChars').value,
        $('aiHighlight').checked,
      );
      if (!cues.length)
        throw new Error('Không nhận thấy lời nói. Hãy chọn lại ngôn ngữ hoặc đoạn có giọng rõ hơn.');
      result.cues = cues;
      outputs.append(
        button('Tải SRT', () =>
          download(new Blob([toSrt(cues)], { type: 'text/plain;charset=utf-8' }), ui.project.name + '.srt'),
        ),
        button('Tải TXT', () =>
          download(
            new Blob([cues.map((c) => c.text).join('\n')], { type: 'text/plain;charset=utf-8' }),
            ui.project.name + '.txt',
          ),
        ),
      );
      for (const c of cues) {
        const label = document.createElement('label');
        const edit = document.createElement('input');
        edit.value = c.text;
        edit.oninput = () => {
          c.text = edit.value;
        };
        label.append(timecode(c.start), edit);
        list.append(label);
      }
      status(
        cues.length +
          ' câu · ' +
          result.language +
          '. Có thể sửa lời trước khi thêm. Câu đã sửa sẽ hiện nguyên câu.',
      );
    } else {
      for (const [id, wav] of Object.entries(result.files)) {
        const wrap = document.createElement('div'),
          title = document.createElement('b');
        title.textContent = names[id];
        wrap.className = 'ai-result';
        const audio = document.createElement('audio');
        audio.controls = true;
        playFile(audio, wav);
        wrap.append(
          title,
          button('Tải WAV', () => download(wav, names[id] + '.wav')),
          audio,
        );
        outputs.append(wrap);
      }
      status(
        !replacesAudio(task)
          ? 'Lời đọc sẽ bắt đầu tại ' + timecode(ui.time) + '.'
          : 'Khi thêm rãnh mới, ứng dụng tắt tiếng clip gốc. Có thể hoàn tác bằng Ctrl+Z.',
      );
    }
  }
  $('aiKeep').onchange = () => ($('keepExtra').hidden = $('aiKeep').value === 'both');
  $('aiRun').onclick = async () => {
    if (!ready || controller) return;
    try {
      if (task === 'clone' && !$('aiConsent').checked) throw new Error('Hãy xác nhận quyền sử dụng giọng mẫu.');
      if (['clone', 'speak'].includes(task) && !$('speechText').value.trim())
        throw new Error('Nhập nội dung cần đọc.');
      input = task === 'speak' ? { duration: 0 } : getInput();
      if (input.duration > maxSeconds)
        throw new Error('Chọn đoạn không quá 20 phút. Dùng I / O cho phụ đề hoặc tách clip bằng phím S.');
      clearAudio();
      controller = new AbortController();
      display();
      const bar = $('aiProgress');
      bar.value = 0;
      status('Đang trích âm thanh…');
      const pcm =
        task === 'speak'
          ? new Blob([new Uint8Array(4)], { type: 'application/octet-stream' })
          : await renderInput(input, controller.signal, (v) => (bar.value = v * 15));
      const options = { task };
      if (task === 'captions') options.language = $('aiLang').value;
      if (task === 'speak')
        Object.assign(options, {
          voice: $('aiVoice').value,
          text: $('speechText').value.trim(),
          speed: +$('speechSpeed').value,
        });
      if (task === 'clone')
        Object.assign(options, {
          consent: $('aiConsent').checked,
          text: $('speechText').value.trim(),
          clean: $('aiClean').checked,
          speed: +$('speechSpeed').value,
        });
      status('Đang nạp mô hình…');
      result = await infer(
        options,
        pcm,
        controller.signal,
        (p) => {
          bar.value = 15 + p * 0.84;
          status(p < 5 ? 'Đang nạp mô hình…' : actions[task] + ' · ' + p + '%');
        },
        remote,
        $('aiKey').value,
      );
      controller.signal.throwIfAborted();
      showResult();
    } catch (err) {
      result = null;
      status(err.name === 'AbortError' ? 'Đã hủy xử lý.' : err.message, err.name !== 'AbortError');
    } finally {
      controller = null;
      display();
    }
  };
  $('aiCancel').onclick = () => controller?.abort();
  $('aiAgain').onclick = () => {
    clearAudio();
    result = null;
    status();
    display();
  };
  $('aiApply').onclick = async () => {
    const id = session;
    $('aiApply').disabled = true;
    const added = [],
      imported = [];
    try {
      if (task === 'captions') {
        const cues = result.cues.filter((c) => c.text.trim());
        if (!cues.length) throw new Error('Không có câu phụ đề để thêm.');
        const track = emptyTrack(ui.clips, input.start, input.duration, 'text');
        added.push(...cues.map((c) => ({ ...c, track })));
      } else {
        const start = replacesAudio(task) ? input.start : ui.time;
        for (const [key, blob] of Object.entries(result.files)) {
          const keep = $('aiKeep').value;
          const mute = task === 'separate' && keep !== 'both' && keep !== key;
          if (mute && !$('aiExtra').checked) continue;
          const m = await readMedia(new File([blob], names[key] + '.wav', { type: 'audio/wav' }));
          imported.push(m);
          const track = emptyTrack([...ui.clips, ...added], start, m.duration, 'audio');
          added.push(newClip('audio', start, m.duration, track, { media: m.id, mute }));
        }
      }
      if (id !== session || !result) throw new Error('Tác vụ đã đóng.');
      ui.begin();
      for (const m of imported) ui.media.set(m.id, m);
      if (replacesAudio(task)) input.clip.mute = true;
      ui.clips.push(...added);
      const first = added.find((c) => !c.mute) || added[0];
      ui.time = first.start;
      library();
      ui.select([first]);
      ui.refresh();
      rail.fit();
      dialog.close();
      if (task !== 'captions') $('rail').scrollTop = $('rail').scrollHeight;
      notify('Đã thêm ' + added.length + (task === 'captions' ? ' câu phụ đề.' : ' clip âm thanh.'));
    } catch (err) {
      for (const m of imported) if (!ui.media.has(m.id)) m.input.dispose();
      status(err.message, true);
    } finally {
      $('aiApply').disabled = false;
    }
  };
  return open;
}
