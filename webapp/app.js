import {
  CORNER_LABELS,
  blobVault,
  computeLogoPlacement,
  renderPhotoItem,
  loadImage,
  buildStoreZipBlob
} from './engine.js';

const DEFAULT_LOGO_PATH = './assets/logo-trimmed.png';

// Nhận diện thiết bị & trình duyệt để tối ưu thao tác lưu thẳng vào Bộ sưu tập (Photos / Gallery)
const ua = navigator.userAgent || '';
const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isCriOS = /CriOS/i.test(ua); // Google Chrome trên iPhone/iPad
const isThirdPartyIOS = isIOS && (isCriOS || /FxiOS|EdgiOS|FBAN|FBAV|Zalo/i.test(ua));
const isAndroid = /Android/i.test(ua);
const isMobile = isIOS || isAndroid || (window.matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints > 1);
const supportsDirPicker = typeof window.showDirectoryPicker === 'function' && !isMobile;

function getHttpsAndSafariLinks() {
  const httpsPort = location.port === '3456' ? ':3443' : (location.port ? `:${location.port}` : '');
  const httpsUrl = location.protocol === 'https:'
    ? location.href
    : `https://${location.hostname}${httpsPort}${location.pathname}${location.search}`;
  const safariUrl = `x-safari-${httpsUrl}`;
  return { httpsUrl, safariUrl };
}

function safeCanShareFiles(files) {
  try {
    return typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function' &&
      files.length > 0 &&
      navigator.canShare({ files });
  } catch {
    return false;
  }
}

const state = {
  logoImg: null,
  logoUrl: DEFAULT_LOGO_PATH,
  isCustomLogo: false,
  settings: {
    mode: 'hybrid',            // 'hybrid' | 'standard' | 'smart'
    preferredCorner: 'top-left',
    scaleFactor: 1.0,
    marginFactor: 1.0,
    resolutionMode: 'original',
    formatMode: 'jpeg-max',
    opacity: 1.0
  },
  items: [],                   // Array<PhotoItem>
  isProcessing: false,
  processGeneration: 0,
  activeFilter: 'all',         // 'all' | 'moved'
  mobileBatches: [],           // Array<{ index, start, end, files, saved }>
  editingItemId: null,
  modalDraft: null,
  deferredInstallPrompt: null
};

let nextItemId = 1;

// --- DOM Elements ---
const el = {
  btnInstallPwa: document.getElementById('btnInstallPwa'),
  currentLogoPreview: document.getElementById('currentLogoPreview'),
  logoStatusLabel: document.getElementById('logoStatusLabel'),
  btnChangeLogo: document.getElementById('btnChangeLogo'),
  btnResetLogo: document.getElementById('btnResetLogo'),
  inputCustomLogo: document.getElementById('inputCustomLogo'),
  preferredCornerGroup: document.getElementById('preferredCornerGroup'),
  rangeScale: document.getElementById('rangeScale'),
  labelScale: document.getElementById('labelScale'),
  rangeMargin: document.getElementById('rangeMargin'),
  labelMargin: document.getElementById('labelMargin'),
  selectResolution: document.getElementById('selectResolution'),
  selectFormat: document.getElementById('selectFormat'),
  btnReprocessAll: document.getElementById('btnReprocessAll'),

  dropzone: document.getElementById('dropzone'),
  btnPickPhotos: document.getElementById('btnPickPhotos'),
  btnPickFolder: document.getElementById('btnPickFolder'),
  inputPhotos: document.getElementById('inputPhotos'),
  inputFolder: document.getElementById('inputFolder'),

  statusBar: document.getElementById('statusBar'),
  statusText: document.getElementById('statusText'),
  statusCounter: document.getElementById('statusCounter'),
  progressFill: document.getElementById('progressFill'),

  savePanel: document.getElementById('savePanel'),
  savePanelTitle: document.getElementById('savePanelTitle'),
  savePanelHint: document.getElementById('savePanelHint'),
  btnSaveGalleryMobile: document.getElementById('btnSaveGalleryMobile'),
  btnSaveOpenSafari: document.getElementById('btnSaveOpenSafari'),
  btnOpenDirectPressModal: document.getElementById('btnOpenDirectPressModal'),
  btnSaveDirectoryPc: document.getElementById('btnSaveDirectoryPc'),
  btnDownloadZip: document.getElementById('btnDownloadZip'),
  btnDownloadSequential: document.getElementById('btnDownloadSequential'),
  btnClearAll: document.getElementById('btnClearAll'),
  mobileBatchContainer: document.getElementById('mobileBatchContainer'),

  iosHttpsAlert: document.getElementById('iosHttpsAlert'),
  iosHttpsAlertText: document.getElementById('iosHttpsAlertText'),
  btnOpenInSafari: document.getElementById('btnOpenInSafari'),
  btnSwitchHttps: document.getElementById('btnSwitchHttps'),

  directSaveModal: document.getElementById('directSaveModal'),
  directSaveTitle: document.getElementById('directSaveTitle'),
  btnCloseDirectSave: document.getElementById('btnCloseDirectSave'),
  directSaveImg: document.getElementById('directSaveImg'),
  btnDirectPrev: document.getElementById('btnDirectPrev'),
  btnDirectDelete: document.getElementById('btnDirectDelete'),
  btnDirectNext: document.getElementById('btnDirectNext'),
  directSaveCounter: document.getElementById('directSaveCounter'),

  gallerySection: document.getElementById('gallerySection'),
  tabAll: document.getElementById('tabAll'),
  tabMoved: document.getElementById('tabMoved'),
  photoGrid: document.getElementById('photoGrid'),

  editorModal: document.getElementById('editorModal'),
  modalTitle: document.getElementById('modalTitle'),
  btnCloseModal: document.getElementById('btnCloseModal'),
  stageWrap: document.getElementById('stageWrap'),
  stagePhoto: document.getElementById('stagePhoto'),
  stageLogo: document.getElementById('stageLogo'),
  btnModalAutoReset: document.getElementById('btnModalAutoReset'),
  modalScaleRange: document.getElementById('modalScaleRange'),
  modalScaleLabel: document.getElementById('modalScaleLabel'),
  btnModalDeleteSingle: document.getElementById('btnModalDeleteSingle'),
  btnModalSaveSingle: document.getElementById('btnModalSaveSingle'),
  btnModalApply: document.getElementById('btnModalApply'),

  installGuideModal: document.getElementById('installGuideModal'),
  btnCloseInstallModal: document.getElementById('btnCloseInstallModal'),
  toast: document.getElementById('toast')
};

// --- Khởi tạo ứng dụng ---
async function init() {
  if (isMobile) {
    // Trên điện thoại ẩn nút "Chọn cả thư mục (Máy tính)" cho gọn gàng
    el.btnPickFolder.hidden = true;
  }

  setupMobileEnvironmentBanner();
  await loadDefaultLogo();
  bindEvents();
  registerServiceWorker();
}

function setupMobileEnvironmentBanner() {
  if (!isMobile) return;
  const { httpsUrl, safariUrl } = getHttpsAndSafariLinks();
  const insecure = !window.isSecureContext;

  if (isIOS && (insecure || isThirdPartyIOS)) {
    el.iosHttpsAlert.hidden = false;
    el.btnOpenInSafari.href = safariUrl;
    el.btnSwitchHttps.href = httpsUrl;

    if (insecure && isThirdPartyIOS) {
      el.iosHttpsAlertText.innerHTML =
        `⚠️ <strong>Mẹo cho iPhone:</strong> Bạn đang mở bằng <strong>Chrome qua cổng thường (HTTP)</strong> nên Apple khóa lưu hàng loạt vào Ảnh. Bấm <strong>"Mở bằng Safari"</strong> bên cạnh <em>(nếu máy hỏi chứng chỉ nội bộ, chọn "Chi tiết → Truy cập trang web này" 1 lần)</em> để lưu cả trăm ảnh thẳng vào <strong>Bộ sưu tập Ảnh</strong>!`;
      el.btnOpenInSafari.hidden = false;
      el.btnSwitchHttps.hidden = false;
    } else if (insecure) {
      el.iosHttpsAlertText.innerHTML =
        `⚠️ <strong>Cần bật HTTPS cho iPhone:</strong> Cổng thường (HTTP) bị iPhone khóa nút Lưu hàng loạt vào Ảnh. Bấm <strong>"Mở cổng HTTPS"</strong> <em>(chọn "Chi tiết → Truy cập trang web này" 1 lần)</em> để mở khóa lưu thẳng vào <strong>Bộ sưu tập Ảnh</strong>!`;
      el.btnSwitchHttps.hidden = false;
      el.btnOpenInSafari.hidden = true;
    } else if (isThirdPartyIOS) {
      el.iosHttpsAlertText.innerHTML =
        `💡 <strong>Mẹo cho iPhone:</strong> Apple giới hạn trình duyệt Chrome nên đôi khi ẩn nút <em>"Lưu hình ảnh"</em> hàng loạt. Mở bằng <strong>Safari</strong> sẽ lưu 25–100 ảnh 1 chạm thẳng vào <strong>Bộ sưu tập Ảnh</strong> & cài được App ra màn hình chính!`;
      el.btnOpenInSafari.hidden = false;
      el.btnSwitchHttps.hidden = true;
    }
  } else if (isAndroid && insecure) {
    el.iosHttpsAlert.hidden = false;
    el.btnSwitchHttps.href = httpsUrl;
    el.btnSwitchHttps.hidden = false;
    el.iosHttpsAlertText.innerHTML =
      `🔒 Bấm <strong>"Mở cổng HTTPS"</strong> để bật chia sẻ trực tiếp sang Google Photos / Bộ sưu tập.`;
  }
}

async function loadDefaultLogo() {
  state.logoImg = await loadImage(DEFAULT_LOGO_PATH);
  state.logoUrl = DEFAULT_LOGO_PATH;
  state.isCustomLogo = false;
  el.currentLogoPreview.src = DEFAULT_LOGO_PATH;
  el.logoStatusLabel.textContent = 'Logo chuẩn Giáo xứ';
  el.btnResetLogo.hidden = true;
}

// Tự cắt bỏ khoảng viền trong suốt thừa nếu người dùng tải lên file logo PNG mới
function trimTransparentCanvas(img) {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0);
  const { data } = ctx.getImageData(0, 0, w, h);

  let minX = w, minY = h, maxX = 0, maxY = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > 8) {
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX <= minX || maxY <= minY) return c.toDataURL('image/png');

  const pad = 2;
  const sx = Math.max(0, minX - pad);
  const sy = Math.max(0, minY - pad);
  const sw = Math.min(w - sx, maxX - minX + 1 + pad * 2);
  const sh = Math.min(h - sy, maxY - minY + 1 + pad * 2);

  const out = document.createElement('canvas');
  out.width = sw;
  out.height = sh;
  out.getContext('2d').drawImage(c, sx, sy, sw, sh, 0, 0, sw, sh);
  return out.toDataURL('image/png');
}

function bindEvents() {
  // Đổi logo tùy chỉnh
  el.btnChangeLogo.addEventListener('click', () => el.inputCustomLogo.click());
  el.inputCustomLogo.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const rawUrl = URL.createObjectURL(file);
    try {
      const rawImg = await loadImage(rawUrl);
      const trimmedDataUrl = trimTransparentCanvas(rawImg);
      state.logoImg = await loadImage(trimmedDataUrl);
      state.logoUrl = trimmedDataUrl;
      state.isCustomLogo = true;
      el.currentLogoPreview.src = trimmedDataUrl;
      el.logoStatusLabel.textContent = `Đang dùng: ${file.name}`;
      el.btnResetLogo.hidden = false;
      markNeedsReprocess();
      showToast('Đã nạp và cắt viền chuẩn cho logo mới');
    } catch {
      showToast('Không đọc được file logo này');
    } finally {
      URL.revokeObjectURL(rawUrl);
      el.inputCustomLogo.value = '';
    }
  });

  el.btnResetLogo.addEventListener('click', async () => {
    await loadDefaultLogo();
    markNeedsReprocess();
    showToast('Đã khôi phục Logo Giới Trẻ Giáo Xứ Thượng Thụy');
  });

  // Chọn chế độ căn chỉnh (Phối hợp / Tiêu chuẩn / Thông minh)
  document.querySelectorAll('input[name="alignMode"]').forEach((radio) => {
    radio.addEventListener('change', () => {
      state.settings.mode = radio.value;
      document.querySelectorAll('[data-mode-card]').forEach((card) => {
        card.classList.toggle('active', card.dataset.modeCard === radio.value);
      });
      markNeedsReprocess();
    });
  });

  // Chọn góc ưu tiên mặc định
  el.preferredCornerGroup.querySelectorAll('.corner-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.settings.preferredCorner = btn.dataset.corner;
      el.preferredCornerGroup.querySelectorAll('.corner-pill').forEach((b) => {
        b.classList.toggle('active', b === btn);
      });
      markNeedsReprocess();
    });
  });

  // Thanh trượt kích thước & khoảng cách mép
  el.rangeScale.addEventListener('input', () => {
    const v = Number(el.rangeScale.value);
    state.settings.scaleFactor = v / 100;
    el.labelScale.textContent = v === 100 ? '100% (Chuẩn mẫu)' : `${v}%`;
    markNeedsReprocess();
  });

  el.rangeMargin.addEventListener('input', () => {
    const v = Number(el.rangeMargin.value);
    state.settings.marginFactor = v / 100;
    el.labelMargin.textContent = `${v}%`;
    markNeedsReprocess();
  });

  el.selectResolution.addEventListener('change', () => {
    state.settings.resolutionMode = el.selectResolution.value;
    markNeedsReprocess();
  });

  el.selectFormat.addEventListener('change', () => {
    state.settings.formatMode = el.selectFormat.value;
    markNeedsReprocess();
  });

  el.btnReprocessAll.addEventListener('click', () => {
    reprocessAllItems();
  });

  // Chọn ảnh & Kéo thả 100+ ảnh
  el.btnPickPhotos.addEventListener('click', (e) => {
    e.stopPropagation();
    el.inputPhotos.click();
  });
  el.btnPickFolder.addEventListener('click', (e) => {
    e.stopPropagation();
    el.inputFolder.click();
  });
  el.dropzone.addEventListener('click', (e) => {
    if (e.target.closest('button')) return;
    el.inputPhotos.click();
  });

  el.inputPhotos.addEventListener('change', (e) => {
    handleIncomingFiles(e.target.files);
    el.inputPhotos.value = '';
  });
  el.inputFolder.addEventListener('change', (e) => {
    handleIncomingFiles(e.target.files);
    el.inputFolder.value = '';
  });

  el.dropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    el.dropzone.classList.add('dragover');
  });
  el.dropzone.addEventListener('dragleave', () => {
    el.dropzone.classList.remove('dragover');
  });
  el.dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    el.dropzone.classList.remove('dragover');
    if (e.dataTransfer?.files?.length) {
      handleIncomingFiles(e.dataTransfer.files);
    }
  });

  // Bộ lọc Tất cả / Đã tự né chủ thể
  el.tabAll.addEventListener('click', () => setFilter('all'));
  el.tabMoved.addEventListener('click', () => setFilter('moved'));

  // Các nút Lưu ảnh đầu ra
  el.btnSaveGalleryMobile.addEventListener('click', handleMobileMainShareClick);
  el.btnOpenDirectPressModal.addEventListener('click', () => openDirectSaveModal(0));
  el.btnSaveDirectoryPc.addEventListener('click', handleSaveToDirectoryPc);
  el.btnDownloadZip.addEventListener('click', handleDownloadZip);
  el.btnDownloadSequential.addEventListener('click', handleDownloadSequential);
  el.btnClearAll.addEventListener('click', clearAllItems);

  // Hộp thoại Nhấn giữ lưu ảnh gốc trực tiếp vào Bộ sưu tập iPhone
  el.btnCloseDirectSave.addEventListener('click', closeDirectSaveModal);
  el.directSaveModal.addEventListener('click', (e) => {
    if (e.target === el.directSaveModal) closeDirectSaveModal();
  });
  el.btnDirectPrev.addEventListener('click', () => stepDirectSave(-1));
  el.btnDirectDelete.addEventListener('click', async () => {
    const doneList = state.items.filter((it) => it.status === 'done');
    const current = doneList[directSaveIndex];
    if (current) await removeSingleItem(current.id);
  });
  el.btnDirectNext.addEventListener('click', () => stepDirectSave(1));

  // Modal chỉnh sửa tay
  el.btnCloseModal.addEventListener('click', closeEditorModal);
  el.editorModal.addEventListener('click', (e) => {
    if (e.target === el.editorModal) closeEditorModal();
  });
  bindModalEditorEvents();

  // PWA Install
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    state.deferredInstallPrompt = e;
  });
  el.btnInstallPwa.addEventListener('click', async () => {
    if (state.deferredInstallPrompt) {
      state.deferredInstallPrompt.prompt();
      await state.deferredInstallPrompt.userChoice.catch(() => {});
      state.deferredInstallPrompt = null;
    } else {
      el.installGuideModal.hidden = false;
    }
  });
  el.btnCloseInstallModal.addEventListener('click', () => {
    el.installGuideModal.hidden = true;
  });
  el.installGuideModal.addEventListener('click', (e) => {
    if (e.target === el.installGuideModal) el.installGuideModal.hidden = true;
  });
}

function markNeedsReprocess() {
  if (state.items.length > 0) {
    el.btnReprocessAll.hidden = false;
  }
}

// --- Tiếp nhận & Xử lý hàng loạt 100+ ảnh tuần tự tiết kiệm RAM ---
function handleIncomingFiles(fileList) {
  const files = Array.from(fileList || []).filter((f) =>
    f.type.startsWith('image/') || /\.(jpe?g|png|webp|heic|heif|bmp)$/i.test(f.name)
  );

  if (files.length === 0) {
    showToast('Vui lòng chọn các tệp hình ảnh hợp lệ');
    return;
  }

  for (const file of files) {
    state.items.push({
      id: `img_${nextItemId++}`,
      file,
      status: 'queued', // 'queued' | 'done' | 'error'
      previewUrl: null,
      shareFile: null,
      outputName: file.name,
      mimeType: 'image/jpeg',
      srcW: 0,
      srcH: 0,
      outW: 0,
      outH: 0,
      corner: state.settings.preferredCorner,
      placement: null,
      autoMoved: false,
      reason: '',
      override: null
    });
  }

  el.gallerySection.hidden = false;
  updateCountsAndTabs();
  processQueue();
}

async function reprocessAllItems() {
  if (state.items.length === 0) return;
  el.btnReprocessAll.hidden = true;
  state.processGeneration++;
  for (const item of state.items) {
    item.status = 'queued';
  }
  el.savePanel.hidden = true;
  processQueue();
}

async function processQueue() {
  if (state.isProcessing) return;
  state.isProcessing = true;
  const gen = state.processGeneration;

  el.statusBar.hidden = false;
  el.savePanel.hidden = true;

  const startTime = performance.now();
  let completedInRun = 0;

  while (true) {
    if (gen !== state.processGeneration) break;
    const nextItem = state.items.find((it) => it.status === 'queued');
    if (!nextItem) break;

    const doneCount = state.items.filter((it) => it.status === 'done' || it.status === 'error').length;
    const total = state.items.length;
    updateProgressUI(doneCount, total, startTime, completedInRun);

    try {
      const res = await renderPhotoItem({
        file: nextItem.file,
        logoImg: state.logoImg,
        settings: state.settings,
        itemOverride: nextItem.override
      });

      if (gen !== state.processGeneration) break;
      if (!state.items.includes(nextItem)) continue;

      if (nextItem.previewUrl) URL.revokeObjectURL(nextItem.previewUrl);
      nextItem.previewUrl = URL.createObjectURL(res.previewBlob);
      nextItem.outputName = res.outputName;
      nextItem.mimeType = res.mimeType;
      nextItem.srcW = res.srcW;
      nextItem.srcH = res.srcH;
      nextItem.outW = res.outW;
      nextItem.outH = res.outH;
      nextItem.corner = res.corner;
      nextItem.placement = res.placement;
      nextItem.autoMoved = res.autoMoved;
      nextItem.reason = res.reason;
      nextItem.byteSize = res.fullBlob.size;

      // Tạo sẵn đối tượng File để gọi navigator.share đồng bộ 0ms trên iOS Safari
      nextItem.shareFile = new File([res.fullBlob], res.outputName, {
        type: res.mimeType,
        lastModified: Date.now()
      });

      await blobVault.put(nextItem.id, res.fullBlob);
      nextItem.status = 'done';
    } catch (err) {
      console.error('Lỗi xử lý ảnh:', nextItem.file.name, err);
      nextItem.status = 'error';
      nextItem.reason = 'Định dạng ảnh này không đọc được trên trình duyệt hiện tại';
    }

    completedInRun++;
    renderOrUpdateCard(nextItem);
    updateCountsAndTabs();

    // Nhường luồng giao diện 1 nhịp để trang luôn mượt khi chạy 100+ ảnh 4K
    await new Promise((r) => setTimeout(r, 0));
  }

  state.isProcessing = false;
  if (gen === state.processGeneration) {
    const doneTotal = state.items.filter((it) => it.status === 'done').length;
    updateProgressUI(state.items.length, state.items.length, startTime, completedInRun);
    setTimeout(() => {
      if (!state.isProcessing) el.statusBar.hidden = true;
    }, 800);
    if (doneTotal > 0) {
      prepareSavePanel();
    }
  }
}

function updateProgressUI(done, total, startTime, completedInRun) {
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  el.progressFill.style.width = `${pct}%`;
  el.statusCounter.textContent = `${done} / ${total} ảnh (${pct}%)`;

  if (done >= total) {
    el.statusText.textContent = `Hoàn tất xử lý ${total} ảnh!`;
    return;
  }

  let etaText = '';
  if (completedInRun >= 2) {
    const elapsedSec = (performance.now() - startTime) / 1000;
    const perImg = elapsedSec / completedInRun;
    const remainSec = Math.max(1, Math.ceil((total - done) * perImg));
    etaText = ` • Còn khoảng ${remainSec} giây`;
  }
  el.statusText.textContent = `Đang tự động căn chỉnh & đóng dấu bản quyền...${etaText}`;
}

// --- Chuẩn bị bảng Lưu ảnh thông minh theo từng hệ điều hành (iPhone / Android / PC) ---
function prepareSavePanel() {
  const doneItems = state.items.filter((it) => it.status === 'done' && it.shareFile);
  if (doneItems.length === 0) {
    el.savePanel.hidden = true;
    return;
  }

  el.savePanel.hidden = false;
  const count = doneItems.length;
  const movedCount = doneItems.filter((it) => it.autoMoved).length;
  const movedNote = movedCount > 0 ? ` (có ${movedCount} ảnh đã tự né mặt/chủ thể)` : '';
  el.savePanelTitle.textContent = `✅ Đã gắn bản quyền xong ${count} ảnh chất lượng cao!${movedNote}`;

  // Chuẩn bị chia lô thông minh cho Web Share API trên điện thoại (iOS / Android)
  state.mobileBatches = buildMobileShareBatches(doneItems);
  const canUseNativeGalleryShare = state.mobileBatches.length > 0;
  const { safariUrl } = getHttpsAndSafariLinks();

  // Đặt lại trạng thái hiển thị các nút trước khi chọn theo thiết bị
  el.btnSaveGalleryMobile.hidden = true;
  el.btnSaveOpenSafari.hidden = true;
  el.btnOpenDirectPressModal.hidden = true;
  el.btnSaveDirectoryPc.hidden = true;
  el.btnDownloadZip.hidden = true;
  el.btnDownloadSequential.hidden = true;
  el.mobileBatchContainer.hidden = true;

  if (isIOS) {
    // TUYỆT ĐỐI KHÔNG tự động hiện nút tải .ZIP / <a download> trên iPhone vì iOS sẽ đẩy vào ứng dụng Tệp!
    if (canUseNativeGalleryShare && !isThirdPartyIOS) {
      // Safari trên iOS (HTTPS) -> Lưu hàng loạt thẳng vào ứng dụng Ảnh 100% chuẩn gốc!
      el.btnSaveGalleryMobile.hidden = false;
      el.btnOpenDirectPressModal.hidden = false;

      if (state.mobileBatches.length === 1) {
        el.savePanelHint.innerHTML =
          `Bấm nút màu xanh bên dưới → chọn dòng <strong>"Lưu ${count === 1 ? 'hình ảnh' : `${count} hình ảnh`}" (Save Images)</strong> để lưu thẳng vào ứng dụng <strong>Ảnh (Bộ sưu tập)</strong> trên iPhone/iPad.`;
      } else {
        el.savePanelHint.innerHTML =
          `Để iPhone lưu thẳng vào <strong>Bộ sưu tập Ảnh</strong> mà không bị đầy bộ nhớ khi lưu ${count} ảnh nét cao, hãy bấm lần lượt <strong>${state.mobileBatches.length} lô</strong> bên dưới (mỗi lần chọn <strong>"Lưu hình ảnh"</strong>):`;
        el.mobileBatchContainer.hidden = false;
      }
      refreshMobileBatchButtons();
    } else {
      // Đang mở trên iPhone qua Chrome (CriOS) hoặc qua HTTP thường (chưa bật HTTPS)
      el.btnOpenDirectPressModal.hidden = false;
      el.btnSaveOpenSafari.href = safariUrl;
      el.btnSaveOpenSafari.hidden = false;

      if (canUseNativeGalleryShare) {
        // Chrome iOS trên HTTPS: vẫn hiện thêm nút Share phòng trường hợp bản iOS mới hỗ trợ
        el.btnSaveGalleryMobile.hidden = false;
        refreshMobileBatchButtons();
      }

      el.savePanelHint.innerHTML = !window.isSecureContext
        ? `Do đang mở qua địa chỉ thường (<code>http://</code>), hãy bấm <strong>"🖼️ Xem ảnh gốc & Nhấn giữ Lưu vào Ảnh"</strong> để lưu thẳng vào <strong>Bộ sưu tập</strong> ngay tại đây, hoặc bấm <strong>"🧭 Mở bằng Safari"</strong> để lưu hàng loạt 25 ảnh/lần!`
        : `Trên <strong>Chrome iPhone</strong>, Apple hạn chế lưu hàng loạt nên bạn có thể bấm <strong>"🖼️ Xem ảnh gốc & Nhấn giữ Lưu vào Ảnh"</strong> ngay bên dưới, hoặc mở sang <strong>Safari</strong> để lưu hàng loạt 1 chạm vào Bộ sưu tập!`;
    }
  } else if (isAndroid) {
    el.btnDownloadSequential.hidden = false;
    el.btnDownloadZip.hidden = false;

    if (canUseNativeGalleryShare) {
      el.btnSaveGalleryMobile.hidden = false;
      el.savePanelHint.innerHTML =
        `Bấm <strong>"Lưu thẳng vào Bộ sưu tập Ảnh"</strong> (chọn Google Photos / Bộ sưu tập) hoặc bấm <strong>"Tải trực tiếp từng ảnh về Thư viện"</strong> — máy Android sẽ tự hiện ngay trong Bộ sưu tập.`;
      el.mobileBatchContainer.hidden = state.mobileBatches.length <= 1;
      refreshMobileBatchButtons();
    } else {
      el.savePanelHint.innerHTML =
        `Bấm <strong>"Tải trực tiếp từng ảnh về Thư viện"</strong> để lưu thẳng ${count} ảnh vào Bộ sưu tập trên điện thoại Android của bạn.`;
    }
  } else {
    // Máy tính / Laptop (Windows, macOS)
    el.btnSaveDirectoryPc.hidden = !supportsDirPicker;
    el.btnDownloadZip.hidden = false;
    el.btnDownloadSequential.hidden = count > 25;

    el.savePanelHint.innerHTML = supportsDirPicker
      ? `Bạn có thể <strong>Lưu thẳng cả ${count} ảnh vào 1 Thư mục trên máy tính</strong> (không cần giải nén) hoặc tải trọn gói <strong>1 file .ZIP giữ nguyên 100% độ phân giải</strong>.`
      : `Bấm <strong>Tải tất cả (.ZIP chất lượng gốc)</strong> để tải trọn bộ ${count} ảnh giữ nguyên 100% độ phân giải về máy tính.`;
  }
}

function buildMobileShareBatches(doneItems) {
  const allFiles = doneItems.map((it) => it.shareFile);
  if (allFiles.length === 0) return [];

  // Kiểm tra trình duyệt có hỗ trợ chia sẻ file sang ứng dụng Ảnh không
  if (!safeCanShareFiles([allFiles[0]])) return [];

  const MAX_FILES_PER_SHARE = 25;
  const MAX_BYTES_PER_SHARE = 82 * 1024 * 1024; // ~82MB mỗi lượt để iOS Share Sheet luôn mở tức thì

  const totalBytes = doneItems.reduce((acc, it) => acc + (it.byteSize || it.shareFile.size || 0), 0);
  if (
    allFiles.length <= MAX_FILES_PER_SHARE &&
    totalBytes <= MAX_BYTES_PER_SHARE &&
    safeCanShareFiles(allFiles)
  ) {
    return [{
      index: 0,
      start: 1,
      end: allFiles.length,
      files: allFiles,
      saved: false
    }];
  }

  const batches = [];
  let cursor = 0;
  while (cursor < doneItems.length) {
    let chunkFiles = [];
    let chunkBytes = 0;
    let endCursor = cursor;

    while (endCursor < doneItems.length && chunkFiles.length < MAX_FILES_PER_SHARE) {
      const f = doneItems[endCursor].shareFile;
      const sz = doneItems[endCursor].byteSize || f.size || 0;
      if (chunkFiles.length > 0 && chunkBytes + sz > MAX_BYTES_PER_SHARE) break;
      chunkFiles.push(f);
      chunkBytes += sz;
      endCursor++;
    }

    // Hạ nhỏ kích thước lô nếu trình duyệt giới hạn số file mỗi lần share thấp hơn 25
    while (chunkFiles.length > 1 && !safeCanShareFiles(chunkFiles)) {
      chunkFiles.pop();
      endCursor--;
    }

    batches.push({
      index: batches.length,
      start: cursor + 1,
      end: endCursor,
      files: chunkFiles,
      saved: false
    });
    cursor = endCursor;
  }

  return batches;
}

function refreshMobileBatchButtons() {
  const batches = state.mobileBatches;
  if (batches.length === 0) return;

  const nextBatch = batches.find((b) => !b.saved) || batches[0];
  const totalCount = state.items.filter((it) => it.status === 'done').length;

  if (batches.length === 1) {
    el.btnSaveGalleryMobile.textContent = nextBatch.saved
      ? `📲 Lưu lại cả ${totalCount} ảnh vào Bộ sưu tập`
      : `📲 Lưu thẳng ${totalCount === 1 ? 'ảnh' : `cả ${totalCount} ảnh`} vào Bộ sưu tập Ảnh`;
  } else {
    const allSaved = batches.every((b) => b.saved);
    el.btnSaveGalleryMobile.textContent = allSaved
      ? `✅ Đã lưu đủ ${totalCount} ảnh (Bấm để lưu lại Lô 1)`
      : `📲 Lưu vào Bộ sưu tập: Lô ${nextBatch.index + 1} (Ảnh ${nextBatch.start}–${nextBatch.end} / ${totalCount})`;
  }

  el.mobileBatchContainer.innerHTML = '';
  if (batches.length > 1) {
    batches.forEach((b) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `batch-btn ${b.saved ? 'saved' : b === nextBatch ? 'next-up' : ''}`;
      btn.innerHTML = `
        <span>${b.saved ? '✅' : '📲'} Lô ${b.index + 1}: Ảnh ${b.start}–${b.end}</span>
        <span>${b.saved ? 'Đã lưu' : 'Bấm lưu'}</span>
      `;
      // QUAN TRỌNG: Gọi shareBatch đồng bộ ngay trong sự kiện click để iOS Safari không chặn
      btn.addEventListener('click', () => shareMobileBatch(b));
      el.mobileBatchContainer.appendChild(btn);
    });
  }
}

function handleMobileMainShareClick() {
  if (state.mobileBatches.length === 0) return;
  const targetBatch = state.mobileBatches.find((b) => !b.saved) || state.mobileBatches[0];
  shareMobileBatch(targetBatch);
}

function shareMobileBatch(batch) {
  if (!batch || !batch.files?.length) return;
  // QUAN TRỌNG CHO iOS 16.2+: Chỉ truyền duy nhất { files } (bỏ title/text) để iOS hiện nút "Lưu X hình ảnh"!
  navigator.share({
    files: batch.files
  }).then(() => {
    batch.saved = true;
    refreshMobileBatchButtons();
    showToast(`Đã mở lưu ảnh ${batch.start}–${batch.end} vào Bộ sưu tập!`);
  }).catch((err) => {
    if (err?.name !== 'AbortError') {
      openDirectSaveModal(batch.start - 1);
    }
  });
}

// --- Lưu trực tiếp vào Thư mục trên Máy tính (File System Access API) ---
async function handleSaveToDirectoryPc() {
  const doneItems = state.items.filter((it) => it.status === 'done');
  if (doneItems.length === 0) return;

  try {
    const dirHandle = await window.showDirectoryPicker({ mode: 'readwrite' });
    el.btnSaveDirectoryPc.disabled = true;

    for (let i = 0; i < doneItems.length; i++) {
      const item = doneItems[i];
      el.btnSaveDirectoryPc.textContent = `⏳ Đang ghi ${i + 1}/${doneItems.length} ảnh...`;
      const blob = (await blobVault.get(item.id)) || item.shareFile;
      const fileHandle = await dirHandle.getFileHandle(item.outputName, { create: true });
      const writable = await fileHandle.createWritable();
      await writable.write(blob);
      await writable.close();
    }

    showToast(`Đã lưu trực tiếp ${doneItems.length} ảnh vào thư mục thành công!`);
  } catch (err) {
    if (err?.name !== 'AbortError') {
      showToast('Không thể ghi trực tiếp vào thư mục, bạn có thể dùng nút tải .ZIP');
    }
  } finally {
    el.btnSaveDirectoryPc.disabled = false;
    el.btnSaveDirectoryPc.textContent = '📁 Lưu thẳng vào Thư mục trên máy';
  }
}

// --- Tải trọn gói 1 file .ZIP không nén lại (100% chất lượng gốc) ---
async function handleDownloadZip() {
  const doneItems = state.items.filter((it) => it.status === 'done');
  if (doneItems.length === 0) return;

  if (doneItems.length === 1) {
    await triggerSingleDownload(doneItems[0]);
    return;
  }

  el.btnDownloadZip.disabled = true;
  const origLabel = el.btnDownloadZip.textContent;
  try {
    const entries = doneItems.map((item) => ({
      name: item.outputName,
      getBlob: async () => (await blobVault.get(item.id)) || item.shareFile
    }));

    const zipBlob = await buildStoreZipBlob(entries, (cur, tot) => {
      el.btnDownloadZip.textContent = `⏳ Đang đóng gói ${cur}/${tot}...`;
    });

    const stamp = new Date().toISOString().slice(0, 10);
    triggerBlobDownload(zipBlob, `Anh_BanQuyen_GX_ThuongThuy_${doneItems.length}anh_${stamp}.zip`);
    showToast(`Đã tải gói ZIP gồm ${doneItems.length} ảnh chất lượng gốc!`);
  } catch (err) {
    console.error(err);
    showToast('Có lỗi khi tạo file ZIP');
  } finally {
    el.btnDownloadZip.disabled = false;
    el.btnDownloadZip.textContent = origLabel;
  }
}

// --- Tải trực tiếp tuần tự từng ảnh (Android Gallery / PC) ---
async function handleDownloadSequential() {
  const doneItems = state.items.filter((it) => it.status === 'done');
  if (doneItems.length === 0) return;

  el.btnDownloadSequential.disabled = true;
  const orig = el.btnDownloadSequential.textContent;
  try {
    for (let i = 0; i < doneItems.length; i++) {
      el.btnDownloadSequential.textContent = `⬇️ Đang tải ${i + 1}/${doneItems.length}...`;
      await triggerSingleDownload(doneItems[i]);
      await new Promise((r) => setTimeout(r, 240));
    }
    showToast(`Đã tải xong ${doneItems.length} ảnh về thiết bị!`);
  } finally {
    el.btnDownloadSequential.disabled = false;
    el.btnDownloadSequential.textContent = orig;
  }
}

async function triggerSingleDownload(item) {
  const blob = (await blobVault.get(item.id)) || item.shareFile;
  if (!blob) return;
  triggerBlobDownload(blob, item.outputName);
}

function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 15000);
}

async function clearAllItems() {
  state.processGeneration++;
  state.isProcessing = false;
  for (const it of state.items) {
    if (it.previewUrl) URL.revokeObjectURL(it.previewUrl);
  }
  state.items = [];
  state.mobileBatches = [];
  await blobVault.clear();

  el.photoGrid.innerHTML = '';
  el.gallerySection.hidden = true;
  el.savePanel.hidden = true;
  el.statusBar.hidden = true;
  el.btnReprocessAll.hidden = true;
  updateCountsAndTabs();
}

async function removeSingleItem(itemId) {
  const idx = state.items.findIndex((it) => it.id === itemId);
  if (idx === -1) return;

  const [removed] = state.items.splice(idx, 1);
  if (removed.previewUrl) URL.revokeObjectURL(removed.previewUrl);
  await blobVault.delete(removed.id);

  document.getElementById(`card_${removed.id}`)?.remove();

  if (state.editingItemId === removed.id) {
    closeEditorModal();
  }

  if (!el.directSaveModal.hidden) {
    const doneLeft = state.items.filter((it) => it.status === 'done');
    if (doneLeft.length === 0) {
      closeDirectSaveModal();
    } else {
      directSaveIndex = Math.min(directSaveIndex, doneLeft.length - 1);
      await renderDirectSaveSlide();
    }
  }

  updateCountsAndTabs();

  if (state.items.length === 0) {
    el.gallerySection.hidden = true;
    el.savePanel.hidden = true;
    el.statusBar.hidden = true;
    el.btnReprocessAll.hidden = true;
  } else if (!state.isProcessing) {
    prepareSavePanel();
  }

  showToast(`Đã bỏ ảnh: ${removed.file.name}`);
}

// --- Hiển thị lưới ảnh & Bộ lọc ---
function setFilter(filter) {
  state.activeFilter = filter;
  el.tabAll.classList.toggle('active', filter === 'all');
  el.tabMoved.classList.toggle('active', filter === 'moved');
  refreshGridVisibility();
}

function updateCountsAndTabs() {
  const total = state.items.length;
  const moved = state.items.filter((it) => it.autoMoved).length;
  el.tabAll.textContent = `Tất cả (${total})`;
  el.tabMoved.textContent = `✨ Đã tự né chủ thể (${moved})`;
}

function refreshGridVisibility() {
  for (const item of state.items) {
    const card = document.getElementById(`card_${item.id}`);
    if (!card) continue;
    card.hidden = state.activeFilter === 'moved' && !item.autoMoved;
  }
}

function renderOrUpdateCard(item) {
  let card = document.getElementById(`card_${item.id}`);
  if (!card) {
    card = document.createElement('article');
    card.id = `card_${item.id}`;
    card.className = 'photo-card';
    el.photoGrid.appendChild(card);
  }

  card.hidden = state.activeFilter === 'moved' && !item.autoMoved;

  if (item.status === 'error') {
    card.innerHTML = `
      <div class="thumb-wrap" style="display:flex;align-items:center;justify-content:center;padding:12px;text-align:center;font-size:0.8rem;color:#9b2c2c;">
        <button type="button" class="card-remove-btn" data-action="remove" title="Bỏ ảnh này" aria-label="Bỏ ảnh này">✕</button>
        ⚠️ ${escapeHtml(item.reason)}
      </div>
      <div class="card-body">
        <span class="card-name">${escapeHtml(item.file.name)}</span>
      </div>
    `;
    card.querySelector('[data-action="remove"]').addEventListener('click', (e) => {
      e.stopPropagation();
      removeSingleItem(item.id);
    });
    return;
  }

  const badgeClass = item.autoMoved ? 'card-badge moved' : 'card-badge';
  const badgeText = item.autoMoved
    ? `✨ Né → ${CORNER_LABELS[item.corner]}`
    : `📍 ${CORNER_LABELS[item.corner] || 'Chuẩn'}`;

  const saveBtnLabel = isMobile ? '📲 Lưu' : '⬇️ Tải';

  card.innerHTML = `
    <div class="thumb-wrap" data-action="edit" title="${escapeHtml(item.reason)}">
      <button type="button" class="card-remove-btn" data-action="remove" title="Bỏ ảnh này khỏi danh sách" aria-label="Bỏ ảnh này">✕</button>
      <img src="${item.previewUrl}" alt="${escapeHtml(item.outputName)}" loading="lazy" />
      <span class="card-res">${item.outW}×${item.outH}</span>
      <span class="${badgeClass}">${badgeText}</span>
    </div>
    <div class="card-body">
      <span class="card-name" title="${escapeHtml(item.outputName)}">${escapeHtml(item.outputName)}</span>
      <div class="card-mini-btns">
        <button type="button" class="icon-btn" data-action="edit" title="Chỉnh vị trí logo">Chỉnh</button>
        <button type="button" class="icon-btn" data-action="save" title="Lưu ảnh này">${saveBtnLabel}</button>
      </div>
    </div>
  `;

  card.querySelector('[data-action="remove"]').addEventListener('click', (e) => {
    e.stopPropagation();
    removeSingleItem(item.id);
  });

  card.querySelectorAll('[data-action="edit"]').forEach((node) => {
    node.addEventListener('click', () => openEditorModal(item.id));
  });

  card.querySelector('[data-action="save"]').addEventListener('click', () => {
    if (isIOS) {
      // Safari iOS trên HTTPS: gọi navigator.share({ files }) (không kèm title) -> hiện "Lưu hình ảnh" vào thẳng Ảnh!
      if (!isThirdPartyIOS && item.shareFile && safeCanShareFiles([item.shareFile])) {
        navigator.share({ files: [item.shareFile] }).catch(() => {});
      } else {
        // Trên Chrome iOS hoặc HTTP thường: mở khung ảnh gốc 100% để Nhấn giữ -> "Lưu vào Ảnh" (không bao giờ đẩy sang Tệp!)
        const doneList = state.items.filter((it) => it.status === 'done');
        const idx = Math.max(0, doneList.findIndex((it) => it.id === item.id));
        openDirectSaveModal(idx);
      }
    } else if (isMobile && item.shareFile && safeCanShareFiles([item.shareFile])) {
      navigator.share({ files: [item.shareFile] }).catch(() => {});
    } else {
      triggerSingleDownload(item);
    }
  });
}

// --- Trình chỉnh tay vị trí & kéo thả logo trực tiếp trên từng bức ảnh ---
let modalPhotoUrl = null;

function openEditorModal(itemId) {
  const item = state.items.find((it) => it.id === itemId && it.status === 'done');
  if (!item) return;

  state.editingItemId = itemId;
  const currentIndivScale = item.override?.scaleFactor ?? 1.0;

  state.modalDraft = {
    corner: item.corner,
    scaleFactor: currentIndivScale,
    customPos: item.placement
      ? { x: item.placement.xRatio, y: item.placement.yRatio }
      : { x: 0.02, y: 0.02 }
  };

  el.modalTitle.textContent = `Chỉnh vị trí logo: ${item.file.name} (${item.outW}×${item.outH})`;
  el.modalScaleRange.value = String(Math.round(currentIndivScale * 100));
  el.modalScaleLabel.textContent = `${Math.round(currentIndivScale * 100)}%`;

  if (modalPhotoUrl) URL.revokeObjectURL(modalPhotoUrl);
  modalPhotoUrl = URL.createObjectURL(item.file);

  el.stageLogo.src = state.logoUrl;
  el.stagePhoto.onload = () => updateModalStageLogoPosition();
  el.stagePhoto.src = modalPhotoUrl;

  el.editorModal.hidden = false;
  requestAnimationFrame(() => updateModalStageLogoPosition());
}

function closeEditorModal() {
  el.editorModal.hidden = true;
  state.editingItemId = null;
  state.modalDraft = null;
  if (modalPhotoUrl) {
    URL.revokeObjectURL(modalPhotoUrl);
    modalPhotoUrl = null;
  }
}

function updateModalStageLogoPosition() {
  const item = state.items.find((it) => it.id === state.editingItemId);
  if (!item || !state.modalDraft) return;

  const dispW = el.stagePhoto.clientWidth;
  const dispH = el.stagePhoto.clientHeight;
  if (!dispW || !dispH) return;

  const logoAspect = state.logoImg.naturalWidth / state.logoImg.naturalHeight;
  const box = computeLogoPlacement({
    outW: dispW,
    outH: dispH,
    logoAspect,
    corner: state.modalDraft.corner,
    scaleFactor: state.settings.scaleFactor * state.modalDraft.scaleFactor,
    marginFactor: state.settings.marginFactor,
    customPos: state.modalDraft.customPos
  });

  state.modalDraft.customPos = { x: box.x / dispW, y: box.y / dispH };
  state.modalDraft.renderedW = box.width;
  state.modalDraft.renderedH = box.height;

  el.stageLogo.style.width = `${box.width}px`;
  el.stageLogo.style.height = `${box.height}px`;
  el.stageLogo.style.left = `${box.x}px`;
  el.stageLogo.style.top = `${box.y}px`;
}

function bindModalEditorEvents() {
  window.addEventListener('resize', () => {
    if (!el.editorModal.hidden) updateModalStageLogoPosition();
  });

  document.querySelectorAll('.modal-corner-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!state.modalDraft) return;
      state.modalDraft.corner = btn.dataset.mcorner;
      updateModalStageLogoPosition();
    });
  });

  el.btnModalAutoReset.addEventListener('click', async () => {
    const item = state.items.find((it) => it.id === state.editingItemId);
    if (!item) return;
    item.override = null;
    await rerenderSingleItem(item);
    closeEditorModal();
    showToast('Đã đặt lại chế độ căn chỉnh tự động cho ảnh này');
  });

  el.modalScaleRange.addEventListener('input', () => {
    if (!state.modalDraft) return;
    const v = Number(el.modalScaleRange.value);
    state.modalDraft.scaleFactor = v / 100;
    el.modalScaleLabel.textContent = `${v}%`;
    updateModalStageLogoPosition();
  });

  // Kéo thả mượt bằng cả chuột máy tính lẫn ngón tay cảm ứng điện thoại
  let dragStart = null;
  el.stageLogo.addEventListener('pointerdown', (e) => {
    if (!state.modalDraft) return;
    e.preventDefault();
    el.stageLogo.setPointerCapture(e.pointerId);
    const dispW = el.stagePhoto.clientWidth;
    const dispH = el.stagePhoto.clientHeight;
    dragStart = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origLeft: state.modalDraft.customPos.x * dispW,
      origTop: state.modalDraft.customPos.y * dispH
    };
  });

  el.stageLogo.addEventListener('pointermove', (e) => {
    if (!dragStart || e.pointerId !== dragStart.pointerId || !state.modalDraft) return;
    const dispW = el.stagePhoto.clientWidth;
    const dispH = el.stagePhoto.clientHeight;
    if (!dispW || !dispH) return;

    const lw = state.modalDraft.renderedW || el.stageLogo.clientWidth;
    const lh = state.modalDraft.renderedH || el.stageLogo.clientHeight;

    const newLeft = Math.max(0, Math.min(dispW - lw, dragStart.origLeft + (e.clientX - dragStart.startX)));
    const newTop = Math.max(0, Math.min(dispH - lh, dragStart.origTop + (e.clientY - dragStart.startY)));

    state.modalDraft.corner = 'custom';
    state.modalDraft.customPos = { x: newLeft / dispW, y: newTop / dispH };
    el.stageLogo.style.left = `${newLeft}px`;
    el.stageLogo.style.top = `${newTop}px`;
  });

  const endDrag = (e) => {
    if (dragStart && e.pointerId === dragStart.pointerId) {
      dragStart = null;
    }
  };
  el.stageLogo.addEventListener('pointerup', endDrag);
  el.stageLogo.addEventListener('pointercancel', endDrag);

  el.btnModalDeleteSingle.addEventListener('click', async () => {
    if (!state.editingItemId) return;
    await removeSingleItem(state.editingItemId);
  });

  el.btnModalApply.addEventListener('click', async () => {
    const item = state.items.find((it) => it.id === state.editingItemId);
    if (!item || !state.modalDraft) return;
    el.btnModalApply.disabled = true;
    try {
      item.override = {
        corner: state.modalDraft.corner,
        scaleFactor: state.modalDraft.scaleFactor,
        customPos: { ...state.modalDraft.customPos }
      };
      await rerenderSingleItem(item);
      closeEditorModal();
      showToast('Đã cập nhật vị trí logo cho ảnh!');
    } finally {
      el.btnModalApply.disabled = false;
    }
  });

  el.btnModalSaveSingle.addEventListener('click', async () => {
    const item = state.items.find((it) => it.id === state.editingItemId);
    if (!item || !state.modalDraft) return;

    // Áp dụng vị trí mới trước khi tải lẻ nếu người dùng vừa kéo chỉnh
    item.override = {
      corner: state.modalDraft.corner,
      scaleFactor: state.modalDraft.scaleFactor,
      customPos: { ...state.modalDraft.customPos }
    };
    await rerenderSingleItem(item);

    if (isIOS) {
      closeEditorModal();
      const doneList = state.items.filter((it) => it.status === 'done');
      const idx = Math.max(0, doneList.findIndex((it) => it.id === item.id));
      openDirectSaveModal(idx);
    } else if (isMobile && item.shareFile && safeCanShareFiles([item.shareFile])) {
      showToast('Đã lưu vị trí mới! Bấm nút "📲 Lưu" trên thẻ ảnh để đưa vào Bộ sưu tập');
      closeEditorModal();
    } else {
      await triggerSingleDownload(item);
    }
  });
}

// --- Hộp thoại xem ảnh độ phân giải gốc 100% để Nhấn giữ -> "Lưu vào Ảnh" trên iPhone ---
let directSaveIndex = 0;
let directFullObjectUrl = null;

async function openDirectSaveModal(index = 0) {
  const doneList = state.items.filter((it) => it.status === 'done');
  if (doneList.length === 0) return;

  directSaveIndex = Math.max(0, Math.min(index, doneList.length - 1));
  el.directSaveModal.hidden = false;
  await renderDirectSaveSlide();
}

function closeDirectSaveModal() {
  el.directSaveModal.hidden = true;
  if (directFullObjectUrl) {
    URL.revokeObjectURL(directFullObjectUrl);
    directFullObjectUrl = null;
  }
  el.directSaveImg.removeAttribute('src');
}

async function stepDirectSave(delta) {
  const doneList = state.items.filter((it) => it.status === 'done');
  if (doneList.length === 0) return;
  directSaveIndex = (directSaveIndex + delta + doneList.length) % doneList.length;
  await renderDirectSaveSlide();
}

async function renderDirectSaveSlide() {
  const doneList = state.items.filter((it) => it.status === 'done');
  const item = doneList[directSaveIndex];
  if (!item) return;

  if (directFullObjectUrl) {
    URL.revokeObjectURL(directFullObjectUrl);
    directFullObjectUrl = null;
  }

  const blob = (await blobVault.get(item.id)) || item.shareFile;
  if (!blob) return;

  directFullObjectUrl = URL.createObjectURL(blob);
  el.directSaveImg.src = directFullObjectUrl;
  el.directSaveTitle.textContent = `${item.outputName} (${item.outW}×${item.outH})`;
  el.directSaveCounter.textContent = `${directSaveIndex + 1} / ${doneList.length}`;
  el.btnDirectPrev.disabled = doneList.length <= 1;
  el.btnDirectNext.disabled = doneList.length <= 1;
}

async function rerenderSingleItem(item) {
  const res = await renderPhotoItem({
    file: item.file,
    logoImg: state.logoImg,
    settings: state.settings,
    itemOverride: item.override
  });

  if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
  item.previewUrl = URL.createObjectURL(res.previewBlob);
  item.outputName = res.outputName;
  item.mimeType = res.mimeType;
  item.outW = res.outW;
  item.outH = res.outH;
  item.corner = res.corner;
  item.placement = res.placement;
  item.autoMoved = res.autoMoved;
  item.reason = res.reason;
  item.byteSize = res.fullBlob.size;
  item.shareFile = new File([res.fullBlob], res.outputName, {
    type: res.mimeType,
    lastModified: Date.now()
  });

  await blobVault.put(item.id, res.fullBlob);
  renderOrUpdateCard(item);
  updateCountsAndTabs();
  prepareSavePanel();
}

let toastTimer = null;
function showToast(msg) {
  el.toast.textContent = msg;
  el.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.toast.hidden = true;
  }, 3200);
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function registerServiceWorker() {
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

init();
