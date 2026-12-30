import { albumFeature } from '../parish/views.js';
import { writeScene } from './portfolio.js';

let mobile = matchMedia('(max-width: 730px)').matches;
let tile = false;

// Only copy the scene being edited. The empty iframe gives the real stylesheet
// its own responsive viewport without loading another app, music or API session.
function scene(doc, item) {
  const { key } = item;
  const clone = (selector) => doc.importNode(document.querySelector(selector), true);
  const main = doc.createElement('main');
  doc.body.replaceChildren(main);
  let root, image, focus, caption;
  if (item.cards) {
    main.className = 'hub';
    main.innerHTML = albumFeature(item.cards);
    focus = main.querySelector('.album-feature');
    image = focus.querySelectorAll('img')[Number(key.at(-1)) - 1];
  } else if (item.gallery) {
    if (tile) {
      // Empty neighbours reproduce the tile size, including partial last rows.
      const before = item.index % 5;
      const after = Math.min(4 - before, item.total - item.index - 1);
      main.className = 'photos';
      focus = doc.importNode(document.querySelector('#tile-template').content.firstElementChild, true);
      for (let i = -before; i <= after; i++) main.append(i === 0 ? focus : doc.createElement('a'));
      focus.className = 'selected';
      caption = focus.querySelector('b');
    } else {
      main.id = 'viewer';
      focus = clone('#viewer figure');
      main.append(focus);
      caption = focus.querySelector('figcaption');
    }
    image = focus.querySelector('img');
  } else {
    const mast = clone('.mast');
    mast.classList.toggle('compact', key !== 'cover');
    doc.body.prepend(mast);
    if (key === 'closing') {
      root = clone('footer');
      main.append(root);
      image = root.querySelector('img');
    } else if (key.startsWith('chapter-')) {
      const id = key.split('-')[1];
      main.className = 'chapters';
      root = clone('#chuong-' + id);
      root.className = 'current';
      image = root.querySelector('img');
      image.style.transform = 'none';
      const steps = clone('.steps');
      steps.querySelectorAll('a').forEach((a, i) => a.toggleAttribute('aria-current', i + 1 === Number(id)));
      main.append(root, steps);
    } else {
      const cover = key === 'cover';
      const stage = clone('.stage');
      stage.removeAttribute('style');
      stage.classList.toggle('shown', !cover);
      stage.style.setProperty('--light', cover ? 0 : 1);
      stage.style.setProperty('--out', cover ? 1 : 0);
      for (const canvas of stage.querySelectorAll('canvas')) {
        const source = document.querySelector('.stage canvas.' + [...canvas.classList].join('.'));
        canvas.getContext('2d').drawImage(source, 0, 0);
      }
      for (const node of stage.querySelectorAll('.cover,.hero,.floating,.invitation'))
        node.removeAttribute('style');
      if (cover) {
        stage.querySelector('.dawn').remove();
        root = stage.querySelector('.hero');
        image = stage.querySelector('.cover img');
      } else {
        stage.querySelector('.cover').remove();
        root = stage.querySelector(key === 'intro' ? '.invitation' : '.f' + (Number(key.at(-1)) - 1));
        image = root.querySelector('img');
      }
      main.append(stage);
    }
  }
  if (image) {
    // Start with one source and its intrinsic size, independent of the saved
    // image's srcset, density, lazy loading and explicit dimensions.
    const fresh = doc.createElement('img');
    fresh.alt = '';
    image.replaceWith(fresh);
    image = fresh;
    if (key === 'cover')
      image.onload = () =>
        image.parentElement.classList.toggle('portrait', image.naturalHeight > image.naturalWidth);
  }
  for (const img of main.querySelectorAll('img[loading]')) img.loading = 'eager';
  return {
    focus,
    update(next, imageOnly) {
      if (key === 'cover') image.parentElement.classList.toggle('group-shot', next.groupShot);
      if (image && image.getAttribute('src') !== next.url) image.src = next.url;
      if (imageOnly) return;
      if (caption) caption.textContent = next.caption;
      if (root) writeScene(root, next);
      if (next.cards) {
        const story = main.querySelector('.album-story');
        const accent = doc.createElement('em');
        accent.textContent = next.cards[0].accent;
        story.replaceChildren(next.cards[0].title + ' ', accent);
      }
    },
  };
}

export function createPreview(container) {
  const pane = document.createElement('section');
  pane.className = 'live-preview';
  pane.hidden = true;
  pane.setAttribute('aria-label', 'Xem trước Album');
  pane.innerHTML = `
    <div class="preview-tools">
      <strong>Xem trước</strong>
      <div class="preview-devices">
        <button type="button" title="Máy tính" aria-label="Máy tính">
          <svg viewBox="0 0 24 24"><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M12 17v4M7 21h10"/></svg>
        </button>
        <button type="button" title="Điện thoại" aria-label="Điện thoại">
          <svg viewBox="0 0 24 24"><rect x="5" y="2" width="14" height="20" rx="3"/><path d="M10 18h4"/></svg>
        </button>
      </div>
      <button type="button" class="preview-expand"><svg viewBox="0 0 24 24">
        <path d="M9 4H4v5m11-5h5v5M4 15v5h5m6 0h5v-5"/>
        <path d="M4 9h5V4m6 0v5h5M9 20v-5H4m16 0h-5v5"/></svg></button>
    </div>
    <div class="preview-stage"></div>
    <div class="preview-options" hidden>
      <button type="button">Khi mở ảnh</button><button type="button">Ô thư viện</button>
    </div>`;
  container.append(pane);
  const stage = pane.querySelector('.preview-stage');
  const expand = pane.querySelector('.preview-expand');
  const options = pane.querySelector('.preview-options');
  const devices = pane.querySelectorAll('.preview-devices button');
  let frame, view, data, renderedTile;
  const observer = new ResizeObserver(fit);
  const covered = new Set();
  function fit() {
    if (!frame || !stage.clientWidth || !stage.clientHeight) return;
    const box = view.focus?.getBoundingClientRect();
    const width = box?.width || frame.width,
      height = box?.height || frame.height;
    const scale = Math.min(stage.clientWidth / width, stage.clientHeight / height);
    frame.style.transform = `scale(${scale}) translate(${-width / 2 - (box?.x || 0)}px, ${-height / 2 - (box?.y || 0)}px)`;
  }
  function size() {
    devices.forEach((button, i) => button.setAttribute('aria-pressed', String(mobile === !!i)));
    for (const [i, b] of [...options.children].entries())
      b.setAttribute('aria-pressed', String(tile === !!i));
    frame.width = mobile ? 390 : data.cards ? 1080 : 1366;
    frame.height = mobile ? 844 : 768;
    fit();
  }
  function setExpanded(value) {
    pane.classList.toggle('expanded', value);
    expand.setAttribute('aria-expanded', String(value));
    expand.title = value ? 'Thu nhỏ bản xem trước' : 'Phóng to bản xem trước';
    expand.setAttribute('aria-label', expand.title);
    if (!value) {
      for (const element of covered) element.inert = false;
      covered.clear();
      return;
    }
    expand.focus({ preventScroll: true });
    for (let node = pane; node.localName !== 'dialog'; node = node.parentElement) {
      for (const sibling of node.parentElement.children) {
        if (sibling === node || sibling.inert) continue;
        sibling.inert = true;
        covered.add(sibling);
      }
    }
  }
  expand.onclick = () => setExpanded(!pane.classList.contains('expanded'));
  pane.onkeydown = (event) => {
    if (event.key !== 'Escape' || !pane.classList.contains('expanded')) return;
    event.preventDefault();
    setExpanded(false);
  };
  devices.forEach(
    (button, i) =>
      (button.onclick = () => {
        mobile = !!i;
        size();
      }),
  );
  [...options.children].forEach(
    (button, i) =>
      (button.onclick = () => {
        tile = !!i;
        show(data);
      }),
  );
  function clear() {
    observer.disconnect();
    if (pane.classList.contains('expanded')) setExpanded(false);
    pane.hidden = true;
    stage.replaceChildren();
    frame = view = data = null;
  }
  function show(item, { imageOnly = false } = {}) {
    if (!item) return clear();
    pane.hidden = false;
    options.hidden = !item.gallery;
    const newFrame = !frame || !!data.cards !== !!item.cards;
    if (newFrame) {
      frame = document.createElement('iframe');
      frame.tabIndex = -1;
      frame.inert = true;
      frame.title = 'Bố cục Album khi hiển thị';
      stage.replaceChildren(frame);
      const doc = frame.contentDocument;
      doc.documentElement.lang = 'vi';
      const base = doc.createElement('base');
      base.href = location.origin + '/';
      doc.head.append(base);
      const paths = item.cards ? ['parish/theme', 'parish/hub'] : ['portfolio/portfolio'];
      for (const path of paths) {
        const link = doc.createElement('link');
        link.rel = 'stylesheet';
        link.href = '/' + path + '.css';
        doc.head.append(link);
      }
      const style = doc.createElement('style');
      style.textContent = `
        * { box-sizing: border-box; animation: none !important; transition: none !important }
        html,body { overflow: hidden; padding: 0; margin: 0; background: transparent }
        body:after { display: none }
        .album-feature { margin: 0 14px }
        .photos { margin: 0 var(--edge) }
        .photos a:not(.selected) { visibility: hidden }
        .photos .selected span { opacity: 1 !important; transform: none !important }
        #viewer { display: flex; align-items: center; padding: var(--bar); height: 100vh; text-align: center }
        #viewer figure { width: fit-content; max-width: 100%; margin: auto }
        #viewer img { width: auto; max-width: 100%; height: auto; max-height: 66dvh; margin: auto }
      `;
      doc.head.append(style);
    }
    if (
      newFrame ||
      data.key !== item.key ||
      data.total !== item.total ||
      (item.gallery && (renderedTile !== tile || item.index !== data.index))
    ) {
      observer.disconnect();
      view = scene(frame.contentDocument, item);
      imageOnly = false;
      renderedTile = tile;
      observer.observe(stage);
      if (view.focus) observer.observe(view.focus);
    }
    data = item;
    view.update(item, imageOnly);
    if (!imageOnly) size();
  }
  function crop(host) {
    const panel = createPreview(host);
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { alpha: false });
    let request;
    return {
      paint(img, rect) {
        // Keep dragging independent of the full-resolution export on Apply.
        cancelAnimationFrame(request);
        request = requestAnimationFrame(() => {
          const w = img.naturalWidth,
            h = img.naturalHeight;
          const width = rect.w * w,
            height = rect.h * h;
          const scale = Math.min(1, 800 / Math.max(width, height));
          canvas.width = Math.max(1, Math.round(width * scale));
          canvas.height = Math.max(1, Math.round(height * scale));
          ctx.drawImage(img, rect.x * w, rect.y * h, width, height, 0, 0, canvas.width, canvas.height);
          const groupShot =
            img.getAttribute('src') === '/portfolio/album/img-3045.webp' && rect.w === 1 && rect.h === 1;
          panel.show({ ...data, groupShot, url: canvas.toDataURL('image/jpeg', 0.88) }, { imageOnly: true });
        });
      },
      clear() {
        cancelAnimationFrame(request);
        panel.clear();
      },
    };
  }
  setExpanded(false);
  return { show, clear, crop };
}
