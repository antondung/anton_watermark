import {
  CORNER_LABELS,
  blobVault,
  computeOutputDimensions,
  computeLogoPlacement,
  getLogoSizing,
  renderPhotoItem,
  loadImage,
  buildStoreZipBlob
} from './engine.js';

import {
  DEFAULT_EDIT_PARAMS,
  BEAUTY_PRESETS,
  LUT_CATEGORIES,
  hasActivePhotoEdits,
  loadLutCatalog,
  loadMeituCatalog,
  getMeituCatalog,
  getAllAvailableLuts,
  parseCubeFileText,
  gpuPhotoEditor
} from './photo-editor.js';

import {
  inpaintPhotoCanvas,
  restorePhotoCanvas,
  magicSelector,
  expandMaskWithCastShadow,
  dilateMaskBinary
} from './inpaint-engine.js';
import { bindImageViewport } from './editor-viewport.js';

const DEFAULT_LOGO_PATH = './assets/logo-trimmed.png';
const FAV_STORAGE_KEY = 'gxtt_favorite_luts_v1';

// Nhận diện thiết bị & trình duyệt để tối ưu thao tác lưu thẳng vào Bộ sưu tập (Photos / Gallery)
const ua = navigator.userAgent || '';
const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isCriOS = /CriOS/i.test(ua);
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

function loadSavedFavorites() {
  try {
    const raw = localStorage.getItem(FAV_STORAGE_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(arr) ? arr : []);
  } catch {
    return new Set();
  }
}

function saveFavorites(favSet) {
  try {
    localStorage.setItem(FAV_STORAGE_KEY, JSON.stringify([...favSet]));
  } catch {
    // ignore storage quota errors
  }
}

const state = {
  logoImg: null,
  logoUrl: DEFAULT_LOGO_PATH,
  isCustomLogo: false,
  favoriteLuts: loadSavedFavorites(),
  sideLutPicker: { collection: 'lut', category: 'all', query: '' },
  sideActiveTab: 'edit', // 'edit' | 'logo' (cho Mục 3)
  modalLutPicker: { collection: 'lut', category: 'all', query: '' },
  modalActiveTab: 'edit', // 'edit' | 'logo'
  settings: {
    workflowMode: 'logo',      // 'logo' (Mục 1) | 'edit' (Mục 2) | 'both' (Mục 3)
    mode: 'hybrid',            // 'hybrid' | 'standard' | 'smart'
    preferredCorner: 'top-left',
    scaleFactor: 1.0,
    marginFactor: 1.0,
    resolutionMode: 'original',
    formatMode: 'jpeg-max',
    opacity: 1.0,
    editParams: { ...DEFAULT_EDIT_PARAMS }
  },
  items: [],
  isProcessing: false,
  processGeneration: 0,
  activeFilter: 'all',
  mobileBatches: [],
  editingItemId: null,
  modalDraft: null,
  deferredInstallPrompt: null
};

let nextItemId = 1;

// --- DOM Elements ---
const el = {
  brandHomeTrigger: document.getElementById('brandHomeTrigger'),
  btnInstallPwa: document.getElementById('btnInstallPwa'),
  entryScreen: document.getElementById('entryScreen'),
  workspaceView: document.getElementById('workspaceView'),
  btnBackEntry: document.getElementById('btnBackEntry'),

  bothModePanelTabs: document.getElementById('bothModePanelTabs'),
  sideEditSection: document.getElementById('sideEditSection'),
  sideEraseGuide: document.getElementById('sideEraseGuide'),
  sideLogoSection: document.getElementById('sideLogoSection'),

  // Sidebar Edit controls
  btnResetGlobalEdit: document.getElementById('btnResetGlobalEdit'),
  esubLut: document.getElementById('esubLut'),
  esubBeauty: document.getElementById('esubBeauty'),
  esubColor: document.getElementById('esubColor'),
  inputLutSearch: document.getElementById('inputLutSearch'),
  btnImportCube: document.getElementById('btnImportCube'),
  inputCubeFile: document.getElementById('inputCubeFile'),
  sideLutCatBar: document.getElementById('sideLutCatBar'),
  sideLutGrid: document.getElementById('sideLutGrid'),
  rangeLutIntensity: document.getElementById('rangeLutIntensity'),
  labelLutIntensity: document.getElementById('labelLutIntensity'),
  sideBeautyPresets: document.getElementById('sideBeautyPresets'),

  // Sidebar Logo & Output controls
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

  // Dropzone & Workspace
  dropzone: document.getElementById('dropzone'),
  dropzoneIcon: document.getElementById('dropzoneIcon'),
  dropzoneTitle: document.getElementById('dropzoneTitle'),
  dropzoneSubtitle: document.getElementById('dropzoneSubtitle'),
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

  gallerySection: document.getElementById('gallerySection'),
  tabAll: document.getElementById('tabAll'),
  tabMoved: document.getElementById('tabMoved'),
  galleryTipText: document.getElementById('galleryTipText'),
  photoGrid: document.getElementById('photoGrid'),

  // Modal Editor
  editorModal: document.getElementById('editorModal'),
  editorDialog: document.getElementById('editorDialog'),
  editorBody: document.getElementById('editorBody'),
  modalStage: document.getElementById('modalStage'),
  editorResizeHandle: document.getElementById('editorResizeHandle'),
  stageResizeHandle: document.getElementById('stageResizeHandle'),
  btnEditorFullscreen: document.getElementById('btnEditorFullscreen'),
  modalTitle: document.getElementById('modalTitle'),
  btnCloseModal: document.getElementById('btnCloseModal'),
  stageWrap: document.getElementById('stageWrap'),
  stageViewport: document.getElementById('stageViewport'),
  btnStageZoomIn: document.getElementById('btnStageZoomIn'),
  btnStageZoomOut: document.getElementById('btnStageZoomOut'),
  stageZoomValue: document.getElementById('stageZoomValue'),
  btnStagePan: document.getElementById('btnStagePan'),
  btnStageZoomReset: document.getElementById('btnStageZoomReset'),
  stagePreviewCanvas: document.getElementById('stagePreviewCanvas'),
  stageMaskCanvas: document.getElementById('stageMaskCanvas'),
  brushCursorRing: document.getElementById('brushCursorRing'),
  stageLogo: document.getElementById('stageLogo'),
  stageLogoBox: document.getElementById('stageLogoBox'),
  btnCompareHold: document.getElementById('btnCompareHold'),
  modalTopTabs: document.getElementById('modalTopTabs'),
  modalErasePane: document.getElementById('modalErasePane'),
  modalEditPane: document.getElementById('modalEditPane'),
  modalLogoPane: document.getElementById('modalLogoPane'),
  eraseToolHint: document.getElementById('eraseToolHint'),
  btnEraseMode: document.getElementById('btnEraseMode'),
  btnRestoreMode: document.getElementById('btnRestoreMode'),
  btnApplyRestore: document.getElementById('btnApplyRestore'),
  eraseShadowRow: document.getElementById('eraseShadowRow'),
  eraseBackendField: document.getElementById('eraseBackendField'),
  eraseBrushRange: document.getElementById('eraseBrushRange'),
  eraseBrushLabel: document.getElementById('eraseBrushLabel'),
  chkAutoShadow: document.getElementById('chkAutoShadow'),
  btnPreviewShadow: document.getElementById('btnPreviewShadow'),
  btnExpandEraseMask: document.getElementById('btnExpandEraseMask'),
  btnUndoStroke: document.getElementById('btnUndoStroke'),
  btnClearMask: document.getElementById('btnClearMask'),
  btnRunInpaintFast: document.getElementById('btnRunInpaintFast'),
  btnRunInpaintDeep: document.getElementById('btnRunInpaintDeep'),
  selectDeepBackend: document.getElementById('selectDeepBackend'),
  eraseProgressBox: document.getElementById('eraseProgressBox'),
  eraseProgressText: document.getElementById('eraseProgressText'),
  eraseProgressPct: document.getElementById('eraseProgressPct'),
  eraseProgressFill: document.getElementById('eraseProgressFill'),
  btnUndoEraseResult: document.getElementById('btnUndoEraseResult'),
  btnResetEraseResult: document.getElementById('btnResetEraseResult'),
  mesubLut: document.getElementById('mesubLut'),
  mesubBeauty: document.getElementById('mesubBeauty'),
  mesubColor: document.getElementById('mesubColor'),
  modalLutSearch: document.getElementById('modalLutSearch'),
  btnModalResetEdit: document.getElementById('btnModalResetEdit'),
  modalLutCatBar: document.getElementById('modalLutCatBar'),
  modalLutGrid: document.getElementById('modalLutGrid'),
  mRangeLutIntensity: document.getElementById('mRangeLutIntensity'),
  mLabelLutIntensity: document.getElementById('mLabelLutIntensity'),
  modalBeautyPresets: document.getElementById('modalBeautyPresets'),
  btnModalAutoReset: document.getElementById('btnModalAutoReset'),
  modalScaleRange: document.getElementById('modalScaleRange'),
  modalScaleLabel: document.getElementById('modalScaleLabel'),
  btnModalDeleteSingle: document.getElementById('btnModalDeleteSingle'),
  btnModalSaveSingle: document.getElementById('btnModalSaveSingle'),
  btnModalApplyAllColor: document.getElementById('btnModalApplyAllColor'),
  btnModalApply: document.getElementById('btnModalApply'),

  // Direct Save Modal (iOS)
  directSaveModal: document.getElementById('directSaveModal'),
  directSaveTitle: document.getElementById('directSaveTitle'),
  btnCloseDirectSave: document.getElementById('btnCloseDirectSave'),
  directSaveImg: document.getElementById('directSaveImg'),
  btnDirectPrev: document.getElementById('btnDirectPrev'),
  btnDirectDelete: document.getElementById('btnDirectDelete'),
  btnDirectNext: document.getElementById('btnDirectNext'),
  directSaveCounter: document.getElementById('directSaveCounter'),

  installGuideModal: document.getElementById('installGuideModal'),
  btnCloseInstallModal: document.getElementById('btnCloseInstallModal'),
  toast: document.getElementById('toast')
};

const EDIT_SLIDER_LABELS = {
  skinEven: ['valSkinEven', 'mValSkinEven', '%'],
  skinSmooth: ['valSkinSmooth', 'mValSkinSmooth', '%'],
  skinWhite: ['valSkinWhite', 'mValSkinWhite', '%'],
  skinTone: ['valSkinTone', 'mValSkinTone', ''],
  antiShine: ['valAntiShine', 'mValAntiShine', '%'],
  exposure: ['valExposure', 'mValExposure', ''],
  contrast: ['valContrast', 'mValContrast', ''],
  highlights: ['valHighlights', 'mValHighlights', ''],
  shadows: ['valShadows', 'mValShadows', ''],
  saturation: ['valSaturation', 'mValSaturation', ''],
  warmth: ['valWarmth', 'mValWarmth', '']
};

// --- Khởi tạo ---
async function init() {
  if (isMobile) {
    el.btnPickFolder.hidden = true;
  }

  setupMobileEnvironmentBanner();
  await Promise.all([
    loadDefaultLogo(),
    loadLutCatalog().catch((e) => console.warn(e)),
    loadMeituCatalog().catch((e) => console.warn(e))
  ]);

  renderBeautyPresetRow(el.sideBeautyPresets, (values) => {
    Object.assign(state.settings.editParams, values);
    syncSidebarEditSliders();
    markNeedsReprocess();
  });

  renderBeautyPresetRow(el.modalBeautyPresets, (values) => {
    if (!state.modalDraft) return;
    Object.assign(state.modalDraft.editParams, values);
    syncModalEditSliders();
    scheduleModalPreviewRender();
  });

  refreshAllLutPickers();
  syncSidebarEditSliders();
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
        `⚠️ <strong>Mẹo cho iPhone:</strong> Bạn đang mở bằng <strong>Chrome qua cổng thường (HTTP)</strong> nên Apple khóa lưu hàng loạt vào Ảnh. Bấm <strong>"Mở bằng Safari"</strong> bên cạnh để lưu cả trăm ảnh thẳng vào <strong>Bộ sưu tập Ảnh</strong>!`;
      el.btnOpenInSafari.hidden = false;
      el.btnSwitchHttps.hidden = false;
    } else if (insecure) {
      el.iosHttpsAlertText.innerHTML =
        `⚠️ <strong>Cần bật HTTPS cho iPhone:</strong> Cổng thường (HTTP) bị iPhone khóa nút Lưu hàng loạt vào Ảnh. Bấm <strong>"Mở cổng HTTPS"</strong> để mở khóa lưu thẳng vào <strong>Bộ sưu tập Ảnh</strong>!`;
      el.btnSwitchHttps.hidden = false;
      el.btnOpenInSafari.hidden = true;
    } else if (isThirdPartyIOS) {
      el.iosHttpsAlertText.innerHTML =
        `💡 <strong>Mẹo cho iPhone:</strong> Apple giới hạn trình duyệt Chrome nên đôi khi ẩn nút <em>"Lưu hình ảnh"</em> hàng loạt. Mở bằng <strong>Safari</strong> sẽ lưu 25–100 ảnh 1 chạm thẳng vào <strong>Bộ sưu tập Ảnh</strong>!`;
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

// --- Chuyển đổi giữa 4 Mục chức năng (1. Logo | 2. Edit | 3. Logo + Edit | 4. Xóa người/vật) ---
function enterWorkflow(mode) {
  const prevMode = state.settings.workflowMode;
  state.settings.workflowMode = mode;

  el.entryScreen.hidden = true;
  el.workspaceView.hidden = false;

  document.querySelectorAll('.wf-tab[data-wf]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.wf === mode);
  });

  el.sideEraseGuide.hidden = mode !== 'erase';

  if (mode === 'logo') {
    el.bothModePanelTabs.hidden = true;
    el.sideEditSection.hidden = true;
    el.sideLogoSection.hidden = false;
    el.tabMoved.hidden = false;
    el.dropzoneIcon.textContent = '🏷️';
    el.dropzoneTitle.textContent = 'Tải lên 1 hoặc 100+ ảnh để gắn Logo Giáo Xứ';
    el.galleryTipText.textContent = '💡 Chạm vào ảnh bất kỳ để kéo chỉnh vị trí logo bằng tay';
  } else if (mode === 'edit') {
    el.bothModePanelTabs.hidden = true;
    el.sideEditSection.hidden = false;
    el.sideLogoSection.hidden = true;
    el.tabMoved.hidden = true;
    if (state.activeFilter === 'moved') setFilter('all');
    el.dropzoneIcon.textContent = '✨';
    el.dropzoneTitle.textContent = 'Tải lên 1 hoặc 100+ ảnh để Chỉnh màu LUT & Làm đẹp da';
    el.galleryTipText.textContent = '💡 Chạm vào ảnh bất kỳ để thử màu LUT, làm đều da hoặc xóa vật thừa';
  } else if (mode === 'erase') {
    el.bothModePanelTabs.hidden = true;
    el.sideEditSection.hidden = true;
    el.sideLogoSection.hidden = true;
    el.tabMoved.hidden = true;
    if (state.activeFilter === 'moved') setFilter('all');
    el.dropzoneIcon.textContent = '🪄';
    el.dropzoneTitle.textContent = 'Tải ảnh lên để Xóa người thừa & Vật thể (4K Local AI)';
    el.galleryTipText.textContent = '💡 Chạm vào ảnh bất kỳ để mở phòng Xóa người & Vật thể';
  } else {
    // Mục 3: Logo và Edit
    el.bothModePanelTabs.hidden = false;
    applyBothModeSideTab(state.sideActiveTab);
    el.tabMoved.hidden = false;
    el.dropzoneIcon.textContent = '🎨';
    el.dropzoneTitle.textContent = 'Tải lên 1 hoặc 100+ ảnh để Chỉnh màu & Đóng dấu Logo';
    el.galleryTipText.textContent = '💡 Chạm vào ảnh để xóa người, chỉnh màu LUT / đều da & kéo Logo';
  }

  if (state.items.length > 0 && prevMode !== mode) {
    reprocessAllItems();
  }
}

function applyBothModeSideTab(tabName) {
  state.sideActiveTab = tabName;
  document.querySelectorAll('[data-side-tab]').forEach((b) => {
    b.classList.toggle('active', b.dataset.sideTab === tabName);
  });
  el.sideEditSection.hidden = tabName !== 'edit';
  el.sideLogoSection.hidden = tabName !== 'logo';
}

function showEntryScreen() {
  el.workspaceView.hidden = true;
  el.entryScreen.hidden = false;
}

// --- Khay chọn LUTs màu + Lưu Yêu Thích (❤️) ---
function toggleFavoriteLut(lutId) {
  if (state.favoriteLuts.has(lutId)) {
    state.favoriteLuts.delete(lutId);
  } else {
    state.favoriteLuts.add(lutId);
  }
  saveFavorites(state.favoriteLuts);
  refreshAllLutPickers();
}

function refreshAllLutPickers() {
  renderLutPicker(
    el.sideLutCatBar,
    el.sideLutGrid,
    state.sideLutPicker,
    state.settings.editParams.lutId,
    (lutId) => {
      state.settings.editParams.lutId = lutId;
      refreshAllLutPickers();
      markNeedsReprocess();
    }
  );

  if (!el.editorModal.hidden && state.modalDraft) {
    renderLutPicker(
      el.modalLutCatBar,
      el.modalLutGrid,
      state.modalLutPicker,
      state.modalDraft.editParams.lutId,
      (lutId) => {
        state.modalDraft.editParams.lutId = lutId;
        refreshAllLutPickers();
        scheduleModalPreviewRender();
      }
    );
  }
}

function switchLutCollection(picker, collection, searchInput) {
  if (picker.collection === collection) return;
  picker.collection = collection;
  picker.category = 'all';
  picker.query = '';
  searchInput.value = '';
  refreshAllLutPickers();
}

function renderLutPicker(categoryBar, grid, picker, selectedLutId, onPickLut) {
  const isMeitu = picker.collection === 'meitu';
  const catalog = getMeituCatalog();
  const luts = isMeitu ? catalog?.items ?? [] : getAllAvailableLuts();
  const categories = isMeitu
    ? [...LUT_CATEGORIES.slice(0, 2), ...(catalog?.categories ?? [])]
    : LUT_CATEGORIES;
  categoryBar.classList.toggle('lut-cat-bar--meitu', isMeitu);
  renderLutCategoryBar(categoryBar, picker.category, categories, luts, (catId) => {
    picker.category = catId;
    refreshAllLutPickers();
  });
  renderLutGrid(grid, picker.category, picker.query, luts, selectedLutId, onPickLut);
}

function renderLutCategoryBar(container, activeCat, categories, luts, onSelect) {
  container.innerHTML = '';
  const favCount = luts.filter((l) => state.favoriteLuts.has(l.id)).length;

  for (const cat of categories) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `lut-cat-chip ${cat.id === activeCat ? 'active' : ''}`;
    if (cat.id === 'fav') {
      btn.textContent = `❤️ Yêu thích (${favCount})`;
    } else if (cat.id === 'all') {
      btn.textContent = `Tất cả (${luts.length})`;
    } else {
      btn.textContent = cat.label;
    }
    btn.addEventListener('click', () => onSelect(cat.id));
    container.appendChild(btn);
  }
}

function renderLutGrid(container, activeCat, query, luts, selectedLutId, onPickLut) {
  container.innerHTML = '';
  const q = query.trim().normalize('NFC').toLowerCase();

  // Thẻ "Gốc (Không dùng LUT)" luôn đứng đầu tiên
  if (!q && activeCat !== 'fav') {
    const noneCard = document.createElement('div');
    noneCard.className = `lut-card ${!selectedLutId ? 'active' : ''}`;
    noneCard.innerHTML = `
      <div class="lut-swatch" style="background: linear-gradient(135deg, #f3e6d8 0%, #cfd8dc 50%, #455a64 100%);"></div>
      <span class="lut-name">Gốc (Không LUT)</span>
    `;
    noneCard.addEventListener('click', () => onPickLut(''));
    container.appendChild(noneCard);
  }

  const filtered = luts.filter((lut) => {
    if (activeCat === 'fav' && !state.favoriteLuts.has(lut.id)) return false;
    if (activeCat !== 'all' && activeCat !== 'fav' && lut.category !== activeCat) return false;
    if (q && !lut.name.normalize('NFC').toLowerCase().includes(q)) return false;
    return true;
  });

  // Tự động ưu tiên đưa các LUT đã thả tim Yêu thích lên đầu danh sách để tiện chọn nhanh
  filtered.sort((a, b) => {
    const fa = state.favoriteLuts.has(a.id) ? 0 : 1;
    const fb = state.favoriteLuts.has(b.id) ? 0 : 1;
    return fa - fb;
  });

  if (filtered.length === 0) {
    const empty = document.createElement('div');
    empty.style.cssText = 'grid-column: 1 / -1; padding: 16px 8px; text-align: center; font-size: 0.79rem; color: var(--text-muted);';
    empty.textContent = activeCat === 'fav'
      ? 'Chưa có bộ màu yêu thích nào. Hãy bấm biểu tượng ♡ trên các bộ màu bạn hay dùng!'
      : 'Không tìm thấy bộ màu phù hợp.';
    container.appendChild(empty);
    return;
  }

  const frag = document.createDocumentFragment();
  for (const lut of filtered) {
    const isFav = state.favoriteLuts.has(lut.id);
    const [c1, c2, c3] = lut.colors || ['#e6be9a', '#6897bb', '#2b2b2b'];

    const card = document.createElement('div');
    card.className = `lut-card ${selectedLutId === lut.id ? 'active' : ''}`;
    card.title = lut.groupName ? `${lut.name} · ${lut.groupName}` : lut.name;
    card.innerHTML = `
      <div class="lut-swatch" style="background: linear-gradient(125deg, ${c1} 0%, ${c2} 54%, ${c3} 100%);">
        <button type="button" class="lut-fav-btn ${isFav ? 'is-fav' : ''}" title="Đánh dấu Yêu thích">${isFav ? '♥' : '♡'}</button>
      </div>
      <span class="lut-name">${escapeHtml(lut.name)}</span>
    `;

    card.querySelector('.lut-fav-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      toggleFavoriteLut(lut.id);
    });
    card.addEventListener('click', () => onPickLut(lut.id));
    frag.appendChild(card);
  }
  container.appendChild(frag);
}

function renderBeautyPresetRow(container, onApplyPreset) {
  container.innerHTML = '';
  for (const preset of BEAUTY_PRESETS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'beauty-chip';
    btn.textContent = preset.label;
    btn.addEventListener('click', () => {
      container.querySelectorAll('.beauty-chip').forEach((b) => b.classList.toggle('active', b === btn));
      onApplyPreset(preset.values);
    });
    container.appendChild(btn);
  }
}

function syncSidebarEditSliders() {
  const p = state.settings.editParams;
  el.rangeLutIntensity.value = String(p.lutIntensity ?? 80);
  el.labelLutIntensity.textContent = `${p.lutIntensity ?? 80}%`;

  document.querySelectorAll('[data-eparam]').forEach((input) => {
    const key = input.dataset.eparam;
    const val = p[key] ?? 0;
    input.value = String(val);
    const [sideLblId, , unit] = EDIT_SLIDER_LABELS[key] || [];
    const lbl = sideLblId && document.getElementById(sideLblId);
    if (lbl) lbl.textContent = `${val > 0 && !unit ? `+${val}` : val}${unit}`;
  });
}

function syncModalEditSliders() {
  if (!state.modalDraft) return;
  const p = state.modalDraft.editParams;
  el.mRangeLutIntensity.value = String(p.lutIntensity ?? 80);
  el.mLabelLutIntensity.textContent = `${p.lutIntensity ?? 80}%`;

  document.querySelectorAll('[data-meparam]').forEach((input) => {
    const key = input.dataset.meparam;
    const val = p[key] ?? 0;
    input.value = String(val);
    const [, modalLblId, unit] = EDIT_SLIDER_LABELS[key] || [];
    const lbl = modalLblId && document.getElementById(modalLblId);
    if (lbl) lbl.textContent = `${val > 0 && !unit ? `+${val}` : val}${unit}`;
  });
}

// --- Ràng buộc toàn bộ sự kiện giao diện ---
function bindEvents() {
  // Màn hình chọn 3 mục ban đầu & thanh chuyển đổi
  document.querySelectorAll('[data-enter-mode]').forEach((card) => {
    card.addEventListener('click', () => enterWorkflow(card.dataset.enterMode));
  });
  document.querySelectorAll('.wf-tab[data-wf]').forEach((tab) => {
    tab.addEventListener('click', () => enterWorkflow(tab.dataset.wf));
  });
  el.btnBackEntry.addEventListener('click', showEntryScreen);
  el.brandHomeTrigger.addEventListener('click', showEntryScreen);

  // Tab phụ ở Mục 3 (Màu & Làm đẹp <-> Logo & Căn chỉnh)
  document.querySelectorAll('[data-side-tab]').forEach((btn) => {
    btn.addEventListener('click', () => applyBothModeSideTab(btn.dataset.sideTab));
  });

  // Sub-tabs trong phần Edit bên trái (LUT / Làm đẹp da / Chỉnh màu)
  document.querySelectorAll('[data-esub]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.esub;
      document.querySelectorAll('[data-esub]').forEach((b) => b.classList.toggle('active', b === btn));
      el.esubLut.hidden = target !== 'lut' && target !== 'meitu';
      el.esubBeauty.hidden = target !== 'beauty';
      el.esubColor.hidden = target !== 'color';
      if (!el.esubLut.hidden) {
        el.btnImportCube.hidden = target === 'meitu';
        switchLutCollection(state.sideLutPicker, target, el.inputLutSearch);
      }
    });
  });

  // Tìm kiếm LUT & nạp thêm file .cube
  el.inputLutSearch.addEventListener('input', () => {
    state.sideLutPicker.query = el.inputLutSearch.value;
    refreshAllLutPickers();
  });

  el.btnImportCube.addEventListener('click', () => el.inputCubeFile.click());
  el.inputCubeFile.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const added = parseCubeFileText(text, file.name);
      state.favoriteLuts.add(added.id);
      saveFavorites(state.favoriteLuts);
      state.sideLutPicker.category = 'all';
      state.settings.editParams.lutId = added.id;
      refreshAllLutPickers();
      markNeedsReprocess();
      showToast(`Đã thêm bộ màu "${added.name}" và lưu vào Yêu thích!`);
    } catch (err) {
      showToast(err.message || 'Không đọc được file .cube này');
    } finally {
      el.inputCubeFile.value = '';
    }
  });

  el.rangeLutIntensity.addEventListener('input', () => {
    const v = Number(el.rangeLutIntensity.value);
    state.settings.editParams.lutIntensity = v;
    el.labelLutIntensity.textContent = `${v}%`;
    markNeedsReprocess();
  });

  document.querySelectorAll('[data-eparam]').forEach((input) => {
    input.addEventListener('input', () => {
      const key = input.dataset.eparam;
      const val = Number(input.value);
      state.settings.editParams[key] = val;
      const [sideLblId, , unit] = EDIT_SLIDER_LABELS[key] || [];
      const lbl = sideLblId && document.getElementById(sideLblId);
      if (lbl) lbl.textContent = `${val > 0 && !unit ? `+${val}` : val}${unit}`;
      markNeedsReprocess();
    });
  });

  el.btnResetGlobalEdit.addEventListener('click', () => {
    state.settings.editParams = { ...DEFAULT_EDIT_PARAMS };
    el.sideBeautyPresets.querySelectorAll('.beauty-chip').forEach((b) => b.classList.remove('active'));
    syncSidebarEditSliders();
    refreshAllLutPickers();
    markNeedsReprocess();
    showToast('Đã đặt chỉnh màu & làm đẹp chung về mặc định gốc');
  });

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

  // Chế độ căn chỉnh Logo
  document.querySelectorAll('input[name="alignMode"]').forEach((radio) => {
    radio.addEventListener('change', () => {
      state.settings.mode = radio.value;
      document.querySelectorAll('[data-mode-card]').forEach((card) => {
        card.classList.toggle('active', card.dataset.modeCard === radio.value);
      });
      markNeedsReprocess();
    });
  });

  el.preferredCornerGroup.querySelectorAll('.corner-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.settings.preferredCorner = btn.dataset.corner;
      el.preferredCornerGroup.querySelectorAll('.corner-pill').forEach((b) => {
        b.classList.toggle('active', b === btn);
      });
      markNeedsReprocess();
    });
  });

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

  el.btnReprocessAll.addEventListener('click', () => reprocessAllItems());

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

  // Bộ lọc
  el.tabAll.addEventListener('click', () => setFilter('all'));
  el.tabMoved.addEventListener('click', () => setFilter('moved'));

  // Lưu ảnh đầu ra
  el.btnSaveGalleryMobile.addEventListener('click', handleMobileMainShareClick);
  el.btnOpenDirectPressModal.addEventListener('click', () => openDirectSaveModal(0));
  el.btnSaveDirectoryPc.addEventListener('click', handleSaveToDirectoryPc);
  el.btnDownloadZip.addEventListener('click', handleDownloadZip);
  el.btnDownloadSequential.addEventListener('click', handleDownloadSequential);
  el.btnClearAll.addEventListener('click', clearAllItems);

  // Hộp thoại Nhấn giữ lưu ảnh iOS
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

  // Hộp thoại Chỉnh sửa chi tiết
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

// --- Xử lý hàng loạt 100+ ảnh ---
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
      status: 'queued',
      previewUrl: null,
      shareFile: null,
      outputName: file.name,
      mimeType: 'image/jpeg',
      srcW: 0,
      srcH: 0,
      outW: 0,
      outH: 0,
      hasLogo: state.settings.workflowMode !== 'edit',
      isEdited: false,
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
      const cleanedBlob = await blobVault.get(`clean_${nextItem.id}`);
      const res = await renderPhotoItem({
        file: nextItem.file,
        cleanedBlob,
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
      nextItem.hasLogo = res.hasLogo;
      nextItem.isEdited = res.isEdited;
      nextItem.hasErased = res.hasErased;
      nextItem.corner = res.corner;
      nextItem.placement = res.placement;
      nextItem.autoMoved = res.autoMoved;
      nextItem.reason = res.reason;
      nextItem.byteSize = res.fullBlob.size;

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
  const wf = state.settings.workflowMode;
  const actionLabel = wf === 'edit'
    ? 'Đang chỉnh màu LUT & làm đẹp da...'
    : wf === 'erase'
      ? 'Đang nạp ảnh cho phòng Xóa người/vật...'
      : wf === 'both'
        ? 'Đang chỉnh màu, đều da & đóng dấu bản quyền...'
        : 'Đang tự động căn chỉnh & đóng dấu bản quyền...';
  el.statusText.textContent = `${actionLabel}${etaText}`;
}

// --- Khung Lưu ảnh thông minh theo thiết bị ---
function prepareSavePanel() {
  const doneItems = state.items.filter((it) => it.status === 'done' && it.shareFile);
  if (doneItems.length === 0) {
    el.savePanel.hidden = true;
    return;
  }

  el.savePanel.hidden = false;
  const count = doneItems.length;
  const wf = state.settings.workflowMode;
  const movedCount = doneItems.filter((it) => it.autoMoved).length;
  const movedNote = wf !== 'edit' && movedCount > 0 ? ` (có ${movedCount} ảnh tự né mặt/chủ thể)` : '';
  const doneTitleVerb = wf === 'edit'
    ? 'chỉnh ảnh'
    : wf === 'erase'
      ? 'nạp & xử lý'
      : wf === 'both'
        ? 'chỉnh ảnh & gắn logo'
        : 'gắn bản quyền';
  el.savePanelTitle.textContent = `✅ Đã ${doneTitleVerb} xong ${count} ảnh chất lượng cao!${movedNote}`;

  state.mobileBatches = buildMobileShareBatches(doneItems);
  const canUseNativeGalleryShare = state.mobileBatches.length > 0;
  const { safariUrl } = getHttpsAndSafariLinks();

  el.btnSaveGalleryMobile.hidden = true;
  el.btnSaveOpenSafari.hidden = true;
  el.btnOpenDirectPressModal.hidden = true;
  el.btnSaveDirectoryPc.hidden = true;
  el.btnDownloadZip.hidden = true;
  el.btnDownloadSequential.hidden = true;
  el.mobileBatchContainer.hidden = true;

  if (isIOS) {
    if (canUseNativeGalleryShare && !isThirdPartyIOS) {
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
      el.btnOpenDirectPressModal.hidden = false;
      el.btnSaveOpenSafari.href = safariUrl;
      el.btnSaveOpenSafari.hidden = false;

      if (canUseNativeGalleryShare) {
        el.btnSaveGalleryMobile.hidden = false;
        refreshMobileBatchButtons();
      }

      el.savePanelHint.innerHTML = !window.isSecureContext
        ? `Do đang mở qua địa chỉ thường (<code>http://</code>), hãy bấm <strong>"🖼️ Xem ảnh gốc & Nhấn giữ Lưu vào Ảnh"</strong> để lưu thẳng vào <strong>Bộ sưu tập</strong>, hoặc bấm <strong>"🧭 Mở bằng Safari"</strong> để lưu hàng loạt!`
        : `Trên <strong>Chrome iPhone</strong>, bạn có thể bấm <strong>"🖼️ Xem ảnh gốc & Nhấn giữ Lưu vào Ảnh"</strong> ngay bên dưới, hoặc mở sang <strong>Safari</strong> để lưu hàng loạt 1 chạm vào Bộ sưu tập!`;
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
  if (!safeCanShareFiles([allFiles[0]])) return [];

  const MAX_FILES_PER_SHARE = 25;
  const MAX_BYTES_PER_SHARE = 82 * 1024 * 1024;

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
    const chunkFiles = [];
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
  navigator.share({ files: batch.files }).then(() => {
    batch.saved = true;
    refreshMobileBatchButtons();
    showToast(`Đã mở lưu ảnh ${batch.start}–${batch.end} vào Bộ sưu tập!`);
  }).catch((err) => {
    if (err?.name !== 'AbortError') {
      openDirectSaveModal(batch.start - 1);
    }
  });
}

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
    const prefix = state.settings.workflowMode === 'edit' ? 'Anh_Edit_GX_ThuongThuy' : 'Anh_BanQuyen_GX_ThuongThuy';
    triggerBlobDownload(zipBlob, `${prefix}_${doneItems.length}anh_${stamp}.zip`);
    showToast(`Đã tải gói ZIP gồm ${doneItems.length} ảnh chất lượng gốc!`);
  } catch (err) {
    console.error(err);
    showToast('Có lỗi khi tạo file ZIP');
  } finally {
    el.btnDownloadZip.disabled = false;
    el.btnDownloadZip.textContent = origLabel;
  }
}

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
  if (eraseState.busy) return;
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
  if (eraseState.busy && itemId === state.editingItemId) return;
  const idx = state.items.findIndex((it) => it.id === itemId);
  if (idx === -1) return;

  const [removed] = state.items.splice(idx, 1);
  if (removed.previewUrl) URL.revokeObjectURL(removed.previewUrl);
  await Promise.all([
    blobVault.delete(removed.id),
    blobVault.delete(`clean_${removed.id}`)
  ]);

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

// --- Lưới thẻ ảnh ---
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

  let badgeClass = 'card-badge';
  let badgeText = '';
  if (!item.hasLogo) {
    if (item.hasErased && item.isEdited) badgeText = '🪄✨ Đã xóa & chỉnh màu';
    else if (item.hasErased) badgeText = '🪄 Đã xóa người/vật';
    else badgeText = item.isEdited ? '✨ Đã chỉnh màu/da' : '📷 Ảnh gốc';
  } else if (item.autoMoved) {
    badgeClass = 'card-badge moved';
    badgeText = `${item.hasErased ? '🪄 ' : ''}✨ Né → ${CORNER_LABELS[item.corner]}`;
  } else {
    const prefixIcon = item.hasErased ? '🪄 ' : item.isEdited ? '🎨 ' : '📍 ';
    badgeText = `${prefixIcon}${CORNER_LABELS[item.corner] || 'Chuẩn'}`;
  }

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
        <button type="button" class="icon-btn" data-action="edit" title="Chỉnh sửa chi tiết">Chỉnh</button>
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
      if (!isThirdPartyIOS && item.shareFile && safeCanShareFiles([item.shareFile])) {
        navigator.share({ files: [item.shareFile] }).catch(() => {});
      } else {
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

// --- Hộp thoại chỉnh trực quan thời gian thực (WebGL2 Live Preview + Xóa Người/Vật AI + Giữ xem Trước/Sau) ---
let modalSourceBitmapCanvas = null;   // Ảnh hiện tại (đã xóa người nếu có) thu gọn ~1280px cho 60fps
let modalOriginalBitmapCanvas = null; // Ảnh gốc ban đầu chưa xóa để giữ nút So sánh Trước/Sau
let modalRenderingBusy = false;
let modalRenderPending = false;
let isHoldingCompare = false;
let editorImageViewport;

const eraseState = {
  tool: 'magic',        // 'magic' | 'brush' | 'eraser'
  operation: 'erase',
  hasCleaned: false,
  brushSize: 36,
  busy: false,
  strokeHistory: [],    // Lưu ImageData các bước vẽ mask (tối đa 15 bước)
  cleanHistory: []      // Lưu các Blob ảnh độ phân giải gốc trước khi xóa (tối đa 5 bước)
};

async function buildBitmapCanvasFromBlobOrFile(blobOrFile) {
  const tmpUrl = URL.createObjectURL(blobOrFile);
  try {
    const fullImg = await loadImage(tmpUrl);
    const iw = fullImg.naturalWidth || fullImg.width;
    const ih = fullImg.naturalHeight || fullImg.height;
    const scale = Math.min(1, 1280 / Math.max(iw, ih));
    const pw = Math.max(1, Math.round(iw * scale));
    const ph = Math.max(1, Math.round(ih * scale));

    const c = document.createElement('canvas');
    c.width = pw;
    c.height = ph;
    const sCtx = c.getContext('2d', { alpha: false });
    sCtx.imageSmoothingEnabled = true;
    sCtx.imageSmoothingQuality = 'high';
    sCtx.drawImage(fullImg, 0, 0, pw, ph);
    return { canvas: c, sourceWidth: iw, sourceHeight: ih };
  } finally {
    URL.revokeObjectURL(tmpUrl);
  }
}

async function openEditorModal(itemId) {
  if (eraseState.busy) return;
  const item = state.items.find((it) => it.id === itemId && it.status === 'done');
  if (!item) return;

  state.editingItemId = itemId;
  const wf = state.settings.workflowMode;
  const currentIndivScale = item.override?.scaleFactor ?? 1.0;
  const baseEdit = item.override?.editParams
    ? { ...DEFAULT_EDIT_PARAMS, ...item.override.editParams }
    : { ...DEFAULT_EDIT_PARAMS, ...state.settings.editParams };

  state.modalDraft = {
    corner: item.corner || state.settings.preferredCorner,
    scaleFactor: currentIndivScale,
    customPos: item.placement
      ? { x: item.placement.xRatio, y: item.placement.yRatio }
      : { x: 0.02, y: 0.02 },
    editParams: baseEdit
  };

  eraseState.strokeHistory = [];
  eraseState.cleanHistory = item.cleanHistory ? [...item.cleanHistory] : [];

  el.modalTitle.textContent = `${item.file.name} (${item.outW}×${item.outH})`;

  const hasEdit = wf === 'edit' || wf === 'both';
  const hasLogo = wf === 'logo' || wf === 'both';
  const hasErase = wf === 'erase' || wf === 'edit' || wf === 'both';

  // Hiển thị các tab hợp lý theo từng mục làm việc
  document.querySelector('[data-mtab="erase"]').hidden = !hasErase;
  document.querySelector('[data-mtab="edit"]').hidden = !hasEdit;
  document.querySelector('[data-mtab="logo"]').hidden = !hasLogo;

  const visibleTabsCount = (hasErase ? 1 : 0) + (hasEdit ? 1 : 0) + (hasLogo ? 1 : 0);
  el.modalTopTabs.hidden = visibleTabsCount <= 1;

  el.btnCompareHold.hidden = !(hasEdit || hasErase);
  el.btnModalApplyAllColor.hidden = !hasEdit || state.items.length <= 1;
  el.stageLogoBox.hidden = !hasLogo;
  el.stageLogo.src = state.logoUrl;

  const cleanedBlob = await blobVault.get(`clean_${item.id}`);
  eraseState.hasCleaned = Boolean(cleanedBlob);
  setEraseOperation('erase');
  const original = await buildBitmapCanvasFromBlobOrFile(item.file);
  state.modalDraft.output = computeOutputDimensions(original.sourceWidth, original.sourceHeight, state.settings.resolutionMode);
  modalOriginalBitmapCanvas = original.canvas;
  modalSourceBitmapCanvas = cleanedBlob
    ? (await buildBitmapCanvasFromBlobOrFile(cleanedBlob)).canvas
    : modalOriginalBitmapCanvas;

  // Khớp độ phân giải stageMaskCanvas với ảnh xem trước (~1280px)
  el.stageMaskCanvas.width = modalSourceBitmapCanvas.width;
  el.stageMaskCanvas.height = modalSourceBitmapCanvas.height;
  el.stageMaskCanvas.getContext('2d').clearRect(0, 0, el.stageMaskCanvas.width, el.stageMaskCanvas.height);

  if (wf === 'erase') {
    setModalTopTab('erase');
  } else if (wf === 'edit') {
    setModalTopTab(state.modalActiveTab === 'erase' ? 'erase' : 'edit');
  } else if (wf === 'logo') {
    setModalTopTab('logo');
  } else {
    setModalTopTab(state.modalActiveTab || 'edit');
  }

  updateEraseUiButtons();
  el.editorModal.hidden = false;
  editorImageViewport.clear();
  syncModalEditSliders();
  refreshAllLutPickers();
  await renderModalLivePreviewNow();
}

function setModalTopTab(tabName) {
  state.modalActiveTab = tabName;
  document.querySelectorAll('[data-mtab]').forEach((b) => {
    b.classList.toggle('active', b.dataset.mtab === tabName);
  });
  el.modalErasePane.hidden = tabName !== 'erase';
  el.modalEditPane.hidden = tabName !== 'edit';
  el.modalLogoPane.hidden = tabName !== 'logo';

  const onEraseTab = tabName === 'erase';
  el.stageMaskCanvas.hidden = !onEraseTab;
  if (!onEraseTab) el.brushCursorRing.hidden = true;
  if (!el.editorModal.hidden) {
    scheduleModalPreviewRender();
  }
}

function closeEditorModal() {
  if (eraseState.busy) return;
  editorImageViewport.clear();
  el.editorModal.hidden = true;
  setEditorFullscreen(false);
  state.editingItemId = null;
  state.modalDraft = null;
  isHoldingCompare = false;
  el.brushCursorRing.hidden = true;
  el.eraseProgressBox.hidden = true;
  if (modalSourceBitmapCanvas && modalSourceBitmapCanvas !== modalOriginalBitmapCanvas) {
    modalSourceBitmapCanvas.width = 1;
    modalSourceBitmapCanvas.height = 1;
  }
  if (modalOriginalBitmapCanvas) {
    modalOriginalBitmapCanvas.width = 1;
    modalOriginalBitmapCanvas.height = 1;
  }
  modalSourceBitmapCanvas = null;
  modalOriginalBitmapCanvas = null;
}

async function scheduleModalPreviewRender() {
  if (modalRenderingBusy) {
    modalRenderPending = true;
    return;
  }
  modalRenderingBusy = true;
  try {
    do {
      modalRenderPending = false;
      await renderModalLivePreviewNow();
    } while (modalRenderPending);
  } finally {
    modalRenderingBusy = false;
  }
}

async function renderModalLivePreviewNow() {
  if (!modalSourceBitmapCanvas || !state.modalDraft) return;
  const pw = modalSourceBitmapCanvas.width;
  const ph = modalSourceBitmapCanvas.height;
  if (pw <= 1 || ph <= 1) return;

  const targetCanvas = el.stagePreviewCanvas;
  if (targetCanvas.width !== pw || targetCanvas.height !== ph) {
    targetCanvas.width = pw;
    targetCanvas.height = ph;
  }
  layoutModalPreview();
  const ctx = targetCanvas.getContext('2d', { alpha: false });

  const wf = state.settings.workflowMode;
  const sourceToDraw = isHoldingCompare && modalOriginalBitmapCanvas ? modalOriginalBitmapCanvas : modalSourceBitmapCanvas;
  const shouldEdit = (wf === 'edit' || wf === 'both') && !isHoldingCompare && hasActivePhotoEdits(state.modalDraft.editParams);

  if (shouldEdit) {
    const glSurface = await gpuPhotoEditor.render(sourceToDraw, pw, ph, state.modalDraft.editParams);
    ctx.drawImage(glSurface, 0, 0, pw, ph);
  } else {
    ctx.drawImage(sourceToDraw, 0, 0, pw, ph);
  }

  const showMask = state.modalActiveTab === 'erase' && !isHoldingCompare;
  el.stageMaskCanvas.hidden = !showMask;
  if (!showMask) el.brushCursorRing.hidden = true;

  const showLogo = (wf === 'logo' || wf === 'both') && !isHoldingCompare && state.modalActiveTab !== 'erase';
  el.stageLogoBox.hidden = !showLogo;
}

function layoutModalPreview() {
  if (el.editorModal.hidden || !modalSourceBitmapCanvas) return;
  const width = el.stageViewport.clientWidth;
  const height = el.stageViewport.clientHeight;
  if (width <= 0 || height <= 0) return;

  const canvas = el.stagePreviewCanvas;
  const scale = Math.min(width / canvas.width, height / canvas.height);
  const cssW = `${Math.max(1, Math.floor(canvas.width * scale))}px`;
  const cssH = `${Math.max(1, Math.floor(canvas.height * scale))}px`;
  canvas.style.width = cssW;
  canvas.style.height = cssH;
  el.stageMaskCanvas.style.width = cssW;
  el.stageMaskCanvas.style.height = cssH;
  el.brushCursorRing.hidden = true;
  editorImageViewport.render();
  updateModalStageLogoPosition();
}

function modalLogoAspect() {
  return state.logoImg.naturalWidth / state.logoImg.naturalHeight;
}

function getModalLogoPlacement() {
  const { width, height } = state.modalDraft.output;
  return computeLogoPlacement({
    outW: width,
    outH: height,
    logoAspect: modalLogoAspect(),
    corner: state.modalDraft.corner,
    scaleFactor: state.settings.scaleFactor * state.modalDraft.scaleFactor,
    marginFactor: state.settings.marginFactor,
    customPos: state.modalDraft.customPos
  });
}

function updateModalStageLogoPosition() {
  const wf = state.settings.workflowMode;
  if (wf === 'edit' || wf === 'erase' || !state.modalDraft?.output) return;

  const { width, height } = state.modalDraft.output;
  const { baseWidth, minWidth, maxWidth } = getLogoSizing(width, height, modalLogoAspect());
  const widthPerScale = baseWidth * state.settings.scaleFactor;
  const minScale = minWidth / widthPerScale;
  const maxScale = maxWidth / widthPerScale;
  state.modalDraft.scaleFactor = Math.max(minScale, Math.min(maxScale, state.modalDraft.scaleFactor));
  el.modalScaleRange.min = String(minScale * 100);
  el.modalScaleRange.max = String(maxScale * 100);
  el.modalScaleRange.value = String(state.modalDraft.scaleFactor * 100);
  el.modalScaleLabel.textContent = `${Math.round(state.modalDraft.scaleFactor * 100)}%`;

  const box = getModalLogoPlacement();
  el.stageLogoBox.style.width = `${box.width / width * 100}%`;
  el.stageLogoBox.style.height = `${box.height / height * 100}%`;
  el.stageLogoBox.style.left = `${box.x / width * 100}%`;
  el.stageLogoBox.style.top = `${box.y / height * 100}%`;
}

function moveModalLogo(x, y, box) {
  const { width, height } = state.modalDraft.output;
  state.modalDraft.corner = 'custom';
  state.modalDraft.customPos = {
    x: Math.max(0, Math.min(width - box.width, x)) / width,
    y: Math.max(0, Math.min(height - box.height, y)) / height
  };
  updateModalStageLogoPosition();
}

function resizeModalLogo(wantedWidth, anchor, alignX, alignY) {
  const { width, height } = state.modalDraft.output;
  const { baseWidth, minWidth, maxWidth } = getLogoSizing(width, height, modalLogoAspect());
  const nextWidth = Math.max(minWidth, Math.min(maxWidth, wantedWidth));
  state.modalDraft.scaleFactor = nextWidth / (baseWidth * state.settings.scaleFactor);
  const box = getModalLogoPlacement();
  moveModalLogo(anchor.x - box.width * alignX, anchor.y - box.height * alignY, box);
}

function setEditorFullscreen(active) {
  el.editorModal.classList.toggle('editor-fullscreen', active);
  el.btnEditorFullscreen.setAttribute('aria-pressed', String(active));
  el.btnEditorFullscreen.textContent = active ? 'Thoát toàn màn hình' : 'Toàn màn hình';
  if (!active && document.fullscreenElement === el.editorModal) {
    document.exitFullscreen().catch(() => {});
  }
  if (typeof ResizeObserver !== 'function') layoutModalPreview();
}

function bindEditorResizeDrag(handle, startResize) {
  let resizeFromStart = null;
  handle.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    const { clientX, clientY } = event;
    const resize = startResize();
    resizeFromStart = (move) => resize(move.clientX - clientX, move.clientY - clientY);
    handle.setPointerCapture(event.pointerId);
  });
  handle.addEventListener('pointermove', (event) => {
    if (handle.hasPointerCapture(event.pointerId)) resizeFromStart?.(event);
  });
  handle.addEventListener('lostpointercapture', () => {
    resizeFromStart = null;
  });
}

function bindEditorViewportEvents() {
  if (typeof ResizeObserver === 'function') {
    const observer = new ResizeObserver(layoutModalPreview);
    observer.observe(el.stageViewport);
  } else {
    window.addEventListener('resize', layoutModalPreview);
  }

  el.btnEditorFullscreen.addEventListener('click', async () => {
    const active = !el.editorModal.classList.contains('editor-fullscreen');
    setEditorFullscreen(active);
    if (active && document.fullscreenEnabled && !document.fullscreenElement) {
      try {
        await el.editorModal.requestFullscreen();
      } catch {
        // Cửa sổ chỉnh ảnh vẫn phủ hết vùng hiển thị nếu trình duyệt từ chối toàn màn hình.
      }
    }
  });
  document.addEventListener('fullscreenchange', () => {
    if (document.fullscreenElement !== el.editorModal || el.editorModal.hidden ||
        !el.editorModal.classList.contains('editor-fullscreen')) {
      setEditorFullscreen(false);
    }
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !el.editorModal.hidden && document.fullscreenElement !== el.editorModal) {
      setEditorFullscreen(false);
    }
  });

  const resizeDialog = (width, height) => {
    const style = getComputedStyle(el.editorModal);
    const maxWidth = el.editorModal.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const maxHeight = el.editorModal.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
    el.editorDialog.style.setProperty('--editor-width', `${Math.min(maxWidth, Math.max(700, width))}px`);
    el.editorDialog.style.setProperty('--editor-height', `${Math.min(maxHeight, Math.max(400, height))}px`);
    if (typeof ResizeObserver !== 'function') layoutModalPreview();
  };
  bindEditorResizeDrag(el.editorResizeHandle, () => {
    const { offsetWidth, offsetHeight } = el.editorDialog;
    // Cửa sổ nằm giữa màn hình, nên mỗi cạnh di chuyển một nửa mức đổi kích thước.
    return (dx, dy) => resizeDialog(offsetWidth + 2 * dx, offsetHeight + 2 * dy);
  });
  el.editorResizeHandle.addEventListener('keydown', (event) => {
    const step = event.shiftKey ? 64 : 24;
    const offsets = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const offset = offsets[event.key];
    if (!Array.isArray(offset)) return;
    event.preventDefault();
    resizeDialog(el.editorDialog.offsetWidth + offset[0], el.editorDialog.offsetHeight + offset[1]);
  });

  const resizeStage = (height) => {
    if (!el.editorBody.clientHeight) return;
    const percent = 100 * height / el.editorBody.clientHeight;
    const size = Math.min(75, Math.max(24, percent));
    el.editorBody.style.setProperty('--editor-stage-height', `${size}%`);
    el.stageResizeHandle.setAttribute('aria-valuenow', String(Math.round(size)));
    if (typeof ResizeObserver !== 'function') layoutModalPreview();
  };
  bindEditorResizeDrag(el.stageResizeHandle, () => {
    const height = el.modalStage.offsetHeight;
    return (_dx, dy) => resizeStage(height + dy);
  });
  el.stageResizeHandle.addEventListener('keydown', (event) => {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    const delta = event.key === 'ArrowUp' ? -24 : 24;
    resizeStage(el.modalStage.offsetHeight + delta);
  });
}

function bindModalEditorEvents() {
  bindEditorViewportEvents();
  const cancelBrush = bindEraseRoomEvents();
  let dragStart = null;
  const isLogoTarget = (target) => !el.stageLogoBox.hidden && el.stageLogoBox.contains(target);
  editorImageViewport = bindImageViewport({
    viewport: el.stageViewport,
    image: el.stageWrap,
    zoomIn: el.btnStageZoomIn,
    zoomOut: el.btnStageZoomOut,
    zoomValue: el.stageZoomValue,
    resetButton: el.btnStageZoomReset,
    panButton: el.btnStagePan,
    isOpen: () => !el.editorModal.hidden,
    isEditTarget: (target) => target === el.stageMaskCanvas || isLogoTarget(target),
    isLogoTarget,
    isLogoResizeGrip: (target) => isLogoTarget(target) && Boolean(target.dataset?.logoGrip),
    resizeLogo: (factor) => {
      const draft = state.modalDraft;
      if (el.stageLogoBox.hidden || !draft?.output || !Number.isFinite(factor) || factor <= 0) return;
      const { width, height } = draft.output;
      const { baseWidth } = getLogoSizing(width, height, modalLogoAspect());
      const box = getModalLogoPlacement();
      const anchor = draft.corner === 'custom'
        ? { x: draft.customPos.x * width + box.width / 2, y: draft.customPos.y * height + box.height / 2 }
        : { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      resizeModalLogo(baseWidth * state.settings.scaleFactor * draft.scaleFactor * factor, anchor, 0.5, 0.5);
    },
    cancelEdit: () => {
      cancelBrush();
      if (dragStart && state.modalDraft) {
        state.modalDraft.corner = dragStart.corner;
        state.modalDraft.customPos = dragStart.customPos;
        state.modalDraft.scaleFactor = dragStart.scaleFactor;
        updateModalStageLogoPosition();
      }
      dragStart = null;
    }
  });
  // Tab chính trong Modal (Mục 3)
  document.querySelectorAll('[data-mtab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (eraseState.busy) return;
      editorImageViewport.useEditTool();
      setModalTopTab(btn.dataset.mtab);
    });
  });

  // Sub-tabs trong phần Màu & Làm đẹp của Modal
  document.querySelectorAll('[data-mesub]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.mesub;
      document.querySelectorAll('[data-mesub]').forEach((b) => b.classList.toggle('active', b === btn));
      el.mesubLut.hidden = target !== 'lut' && target !== 'meitu';
      el.mesubBeauty.hidden = target !== 'beauty';
      el.mesubColor.hidden = target !== 'color';
      if (!el.mesubLut.hidden) {
        switchLutCollection(state.modalLutPicker, target, el.modalLutSearch);
      }
    });
  });

  el.modalLutSearch.addEventListener('input', () => {
    state.modalLutPicker.query = el.modalLutSearch.value;
    refreshAllLutPickers();
  });

  el.mRangeLutIntensity.addEventListener('input', () => {
    if (!state.modalDraft) return;
    const v = Number(el.mRangeLutIntensity.value);
    state.modalDraft.editParams.lutIntensity = v;
    el.mLabelLutIntensity.textContent = `${v}%`;
    scheduleModalPreviewRender();
  });

  document.querySelectorAll('[data-meparam]').forEach((input) => {
    input.addEventListener('input', () => {
      if (!state.modalDraft) return;
      const key = input.dataset.meparam;
      const val = Number(input.value);
      state.modalDraft.editParams[key] = val;
      const [, modalLblId, unit] = EDIT_SLIDER_LABELS[key] || [];
      const lbl = modalLblId && document.getElementById(modalLblId);
      if (lbl) lbl.textContent = `${val > 0 && !unit ? `+${val}` : val}${unit}`;
      scheduleModalPreviewRender();
    });
  });

  el.btnModalResetEdit.addEventListener('click', () => {
    if (!state.modalDraft) return;
    state.modalDraft.editParams = { ...DEFAULT_EDIT_PARAMS };
    el.modalBeautyPresets.querySelectorAll('.beauty-chip').forEach((b) => b.classList.remove('active'));
    syncModalEditSliders();
    refreshAllLutPickers();
    scheduleModalPreviewRender();
  });

  // Nút nhấn giữ xem Trước / Sau (Before / After) như Meitu / Hypic
  const startHoldCompare = (e) => {
    e.preventDefault();
    isHoldingCompare = true;
    scheduleModalPreviewRender();
  };
  const stopHoldCompare = () => {
    if (!isHoldingCompare) return;
    isHoldingCompare = false;
    scheduleModalPreviewRender();
  };
  el.btnCompareHold.addEventListener('pointerdown', startHoldCompare);
  window.addEventListener('pointerup', stopHoldCompare);
  window.addEventListener('pointercancel', stopHoldCompare);

  // Chỉnh góc & kéo thả Logo
  document.querySelectorAll('.modal-corner-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!state.modalDraft) return;
      state.modalDraft.corner = btn.dataset.mcorner;
      updateModalStageLogoPosition();
    });
  });

  el.btnModalAutoReset.addEventListener('click', async () => {
    const item = state.items.find((it) => it.id === state.editingItemId);
    if (!item || !state.modalDraft) return;
    if (item.override) {
      delete item.override.corner;
      delete item.override.scaleFactor;
      delete item.override.customPos;
      if (!item.override.editParams) item.override = null;
    }
    await rerenderSingleItem(item);
    closeEditorModal();
    showToast('Đã đặt lại vị trí Logo tự động');
  });

  el.modalScaleRange.addEventListener('input', () => {
    if (!state.modalDraft) return;
    state.modalDraft.scaleFactor = Number(el.modalScaleRange.value) / 100;
    updateModalStageLogoPosition();
  });

  el.stageLogoBox.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary || e.button !== 0 || !state.modalDraft?.output) return;
    e.preventDefault();
    el.stageLogoBox.setPointerCapture(e.pointerId);
    dragStart = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      box: getModalLogoPlacement(),
      grip: e.target.dataset?.logoGrip,
      corner: state.modalDraft.corner,
      customPos: state.modalDraft.customPos,
      scaleFactor: state.modalDraft.scaleFactor
    };
  });

  el.stageLogoBox.addEventListener('pointermove', (e) => {
    if (!dragStart || e.pointerId !== dragStart.pointerId || !state.modalDraft) return;
    const rect = el.stagePreviewCanvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const { width, height } = state.modalDraft.output;
    const dx = (e.clientX - dragStart.startX) * width / rect.width;
    const dy = (e.clientY - dragStart.startY) * height / rect.height;
    const { box, grip } = dragStart;
    if (!grip) {
      moveModalLogo(box.x + dx, box.y + dy, box);
      return;
    }

    const fromLeft = grip.endsWith('w');
    const fromTop = grip.startsWith('n');
    const anchor = { x: box.x + (fromLeft ? box.width : 0), y: box.y + (fromTop ? box.height : 0) };
    const sideRatio = box.height / box.width;
    const widthChange = ((fromLeft ? -dx : dx) + sideRatio * (fromTop ? -dy : dy)) / (1 + sideRatio ** 2);
    const availableWidth = fromLeft ? anchor.x : width - anchor.x;
    const availableHeight = fromTop ? anchor.y : height - anchor.y;
    const maxWidth = Math.min(availableWidth, Math.floor(availableHeight * modalLogoAspect()));
    resizeModalLogo(Math.min(box.width + widthChange, maxWidth), anchor, Number(fromLeft), Number(fromTop));
  });

  const endDrag = (e) => {
    if (dragStart && e.pointerId === dragStart.pointerId) dragStart = null;
  };
  el.stageLogoBox.addEventListener('pointerup', endDrag);
  el.stageLogoBox.addEventListener('pointercancel', endDrag);
  el.stageLogoBox.addEventListener('lostpointercapture', endDrag);

  el.btnModalDeleteSingle.addEventListener('click', async () => {
    if (!state.editingItemId || eraseState.busy) return;
    await removeSingleItem(state.editingItemId);
  });

  // Lưu thay đổi riêng cho bức ảnh này
  el.btnModalApply.addEventListener('click', async () => {
    const item = state.items.find((it) => it.id === state.editingItemId);
    if (!item || !state.modalDraft || eraseState.busy) return;
    el.btnModalApply.disabled = true;
    try {
      applyDraftToItemOverride(item);
      await rerenderSingleItem(item);
      closeEditorModal();
      showToast('Đã lưu chỉnh sửa riêng cho ảnh này!');
    } finally {
      el.btnModalApply.disabled = false;
    }
  });

  // Đồng bộ công thức Màu + LUT + Làm đẹp da này sang TOÀN BỘ các ảnh đã chọn
  el.btnModalApplyAllColor.addEventListener('click', async () => {
    if (!state.modalDraft || eraseState.busy) return;
    state.settings.editParams = { ...state.modalDraft.editParams };
    syncSidebarEditSliders();
    refreshAllLutPickers();

    // Lưu vị trí logo riêng (nếu người dùng có kéo logo trên ảnh này) và đồng bộ màu cho tất cả ảnh
    const currentItem = state.items.find((it) => it.id === state.editingItemId);
    if (currentItem && state.settings.workflowMode !== 'edit') {
      currentItem.override = {
        corner: state.modalDraft.corner,
        scaleFactor: state.modalDraft.scaleFactor,
        customPos: { ...state.modalDraft.customPos }
      };
    }
    for (const it of state.items) {
      if (it.override?.editParams) {
        delete it.override.editParams;
        if (Object.keys(it.override).length === 0) it.override = null;
      }
    }

    closeEditorModal();
    showToast(`Đang áp dụng bộ màu & làm đẹp cho toàn bộ ${state.items.length} ảnh...`);
    await reprocessAllItems();
  });

  el.btnModalSaveSingle.addEventListener('click', async () => {
    const item = state.items.find((it) => it.id === state.editingItemId);
    if (!item || !state.modalDraft || eraseState.busy) return;

    applyDraftToItemOverride(item);
    await rerenderSingleItem(item);

    if (isIOS) {
      closeEditorModal();
      const doneList = state.items.filter((it) => it.status === 'done');
      const idx = Math.max(0, doneList.findIndex((it) => it.id === item.id));
      openDirectSaveModal(idx);
    } else if (isMobile && item.shareFile && safeCanShareFiles([item.shareFile])) {
      showToast('Đã cập nhật! Bấm nút "📲 Lưu" trên thẻ ảnh để đưa vào Bộ sưu tập');
      closeEditorModal();
    } else {
      await triggerSingleDownload(item);
    }
  });
}

function applyDraftToItemOverride(item) {
  const wf = state.settings.workflowMode;
  const nextOverride = { ...(item.override || {}) };

  if (wf === 'logo' || wf === 'both') {
    nextOverride.corner = state.modalDraft.corner;
    nextOverride.scaleFactor = state.modalDraft.scaleFactor;
    nextOverride.customPos = { ...state.modalDraft.customPos };
  }
  if (wf === 'edit' || wf === 'both') {
    nextOverride.editParams = { ...state.modalDraft.editParams };
  }
  item.override = nextOverride;
}

async function rerenderSingleItem(item) {
  const cleanedBlob = await blobVault.get(`clean_${item.id}`);
  const res = await renderPhotoItem({
    file: item.file,
    cleanedBlob,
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
  item.hasLogo = res.hasLogo;
  item.isEdited = res.isEdited;
  item.hasErased = res.hasErased;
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

// ============================================================================
// PHÒNG XÓA NGƯỜI & VẬT THỂ (CHẠM TÁCH MASK + CỌ TÔ + QUÉT BÓNG + 2-PASS AI 4K)
// ============================================================================

function updateEraseUiButtons() {
  const mCtx = el.stageMaskCanvas.getContext('2d', { willReadFrequently: true });
  let hasMaskPixels = false;
  if (el.stageMaskCanvas.width > 1 && el.stageMaskCanvas.height > 1) {
    const d = mCtx.getImageData(0, 0, el.stageMaskCanvas.width, el.stageMaskCanvas.height).data;
    for (let i = 3; i < d.length; i += 4) {
      if (d[i] >= 64) { hasMaskPixels = true; break; }
    }
  }

  el.btnUndoStroke.disabled = eraseState.strokeHistory.length === 0 || eraseState.busy;
  el.btnClearMask.disabled = !hasMaskPixels || eraseState.busy;
  el.btnPreviewShadow.disabled = !hasMaskPixels || eraseState.busy;
  el.btnExpandEraseMask.disabled = !hasMaskPixels || eraseState.busy;
  el.btnRunInpaintFast.disabled = !hasMaskPixels || eraseState.busy;
  el.btnRunInpaintDeep.disabled = !hasMaskPixels || eraseState.busy;
  el.btnApplyRestore.disabled = !hasMaskPixels || !eraseState.hasCleaned || eraseState.busy;
  el.btnEraseMode.disabled = eraseState.busy;
  el.btnRestoreMode.disabled = !eraseState.hasCleaned || eraseState.busy;

  const hasHistory = eraseState.cleanHistory.length > 0;
  el.btnUndoEraseResult.disabled = !hasHistory || eraseState.busy;
  el.btnResetEraseResult.disabled = !eraseState.hasCleaned || eraseState.busy;
  el.btnCloseModal.disabled = eraseState.busy;
}

function readMaskSnapshot() {
  const c = el.stageMaskCanvas;
  return c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, c.width, c.height);
}

function pushMaskStrokeSnapshot(snapshot = readMaskSnapshot()) {
  eraseState.strokeHistory.push(snapshot);
  if (eraseState.strokeHistory.length > 15) eraseState.strokeHistory.shift();
}

function readBinarySelection() {
  const { data, width, height } = readMaskSnapshot();
  const mask = new Uint8Array(width * height);
  for (let p = 0; p < mask.length; p++) mask[p] = data[p * 4 + 3] >= 64 ? 255 : 0;
  return { mask, width, height };
}

function paintBinaryMaskOntoOverlay(binaryUint8, width, height) {
  const ctx = el.stageMaskCanvas.getContext('2d', { willReadFrequently: true });
  const cur = ctx.getImageData(0, 0, width, height);
  const data = cur.data;
  for (let p = 0; p < width * height; p++) {
    if (binaryUint8[p] >= 128) {
      data[p * 4] = 225;
      data[p * 4 + 1] = 29;
      data[p * 4 + 2] = 72;
      data[p * 4 + 3] = 255;
    }
  }
  ctx.putImageData(cur, 0, 0);
}

function setEraseTool(tool) {
  eraseState.tool = tool;
  document.querySelectorAll('[data-etool]').forEach((button) => {
    const active = button.dataset.etool === tool;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  el.brushCursorRing.hidden = true;
  el.stageMaskCanvas.style.cursor = tool === 'magic' ? 'pointer' : 'none';
  const hints = {
    magic: 'Chạm vào người hoặc vật để khoanh vùng. Dùng cọ tô kín phần còn sót trước khi xóa.',
    brush: eraseState.operation === 'restore'
      ? 'Tô phần bạn muốn lấy lại từ ảnh gốc, rồi bấm Phục hồi vùng tô.'
      : 'Tô kín người hoặc vật cần xóa, kể cả viền. App chỉ thay nền trong vùng tô.',
    eraser: 'Kéo qua phần tô lẹm để bỏ phần đó khỏi vùng chọn.'
  };
  el.eraseToolHint.textContent = hints[tool];
}

function setEraseOperation(operation) {
  eraseState.operation = operation;
  const restoring = operation === 'restore';
  el.btnEraseMode.classList.toggle('active', !restoring);
  el.btnRestoreMode.classList.toggle('active', restoring);
  el.btnEraseMode.setAttribute('aria-pressed', String(!restoring));
  el.btnRestoreMode.setAttribute('aria-pressed', String(restoring));
  el.stageMaskCanvas.classList.toggle('is-restoring', restoring);
  el.brushCursorRing.classList.toggle('is-restoring', restoring);
  document.querySelector('[data-etool="magic"]').hidden = restoring;
  el.eraseShadowRow.hidden = restoring;
  el.eraseBackendField.hidden = restoring;
  el.btnRunInpaintFast.hidden = restoring;
  el.btnRunInpaintDeep.hidden = restoring;
  el.btnApplyRestore.hidden = !restoring;
  setEraseTool(restoring && eraseState.tool === 'magic' ? 'brush' : eraseState.tool);
}

function clearRetouchSelection() {
  const canvas = el.stageMaskCanvas;
  canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
  eraseState.strokeHistory = [];
  el.brushCursorRing.hidden = true;
}

function bindEraseRoomEvents() {
  let paintingPointer = null;
  let strokeBefore = null;
  let lastPt = null;
  let lastCursor = null;
  const changeOperation = (operation) => {
    if (eraseState.busy || paintingPointer !== null) return;
    editorImageViewport?.useEditTool();
    if (operation !== eraseState.operation) setEraseOperation(operation);
  };
  el.btnEraseMode.addEventListener('click', () => changeOperation('erase'));
  el.btnRestoreMode.addEventListener('click', () => {
    if (eraseState.hasCleaned) changeOperation('restore');
  });
  document.querySelectorAll('[data-etool]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (eraseState.busy || paintingPointer !== null) return;
      editorImageViewport?.useEditTool();
      setEraseTool(btn.dataset.etool);
    });
  });

  el.eraseBrushRange.addEventListener('input', () => {
    eraseState.brushSize = Number(el.eraseBrushRange.value);
    el.eraseBrushLabel.textContent = `${eraseState.brushSize} px`;
    if (lastCursor && !el.brushCursorRing.hidden) updateCursorRing(lastCursor);
  });

  const getMaskCoords = (e) => {
    const rect = el.stageMaskCanvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    return {
      normX: Math.max(0, Math.min(1, x / Math.max(1, rect.width))),
      normY: Math.max(0, Math.min(1, y / Math.max(1, rect.height))),
      x,
      y,
      scaleX: el.stageMaskCanvas.width / Math.max(1, rect.width),
      scaleY: el.stageMaskCanvas.height / Math.max(1, rect.height)
    };
  };

  const updateCursorRing = (e) => {
    if (eraseState.tool === 'magic' || el.stageMaskCanvas.hidden) {
      el.brushCursorRing.hidden = true;
      return;
    }
    const rect = el.stageViewport.getBoundingClientRect();
    lastCursor = { clientX: e.clientX, clientY: e.clientY };
    el.brushCursorRing.hidden = false;
    el.brushCursorRing.style.width = `${eraseState.brushSize}px`;
    el.brushCursorRing.style.height = `${eraseState.brushSize}px`;
    el.brushCursorRing.style.left = `${e.clientX - rect.left}px`;
    el.brushCursorRing.style.top = `${e.clientY - rect.top}px`;
  };

  const drawBrushLine = (p1, p2) => {
    const ctx = el.stageMaskCanvas.getContext('2d');
    ctx.save();
    ctx.setTransform(p2.scaleX, 0, 0, p2.scaleY, 0, 0);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = eraseState.brushSize;
    ctx.globalCompositeOperation = eraseState.tool === 'eraser' ? 'destination-out' : 'source-over';
    ctx.strokeStyle = '#e11d48';
    ctx.fillStyle = ctx.strokeStyle;
    ctx.beginPath();
    if (p1) {
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    } else {
      ctx.arc(p2.x, p2.y, eraseState.brushSize / 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  };

  async function selectAtPoint(pt) {
    eraseState.busy = true;
    updateEraseUiButtons();
    el.eraseProgressBox.hidden = false;
    el.eraseProgressText.textContent = 'Đang khoanh vùng người/vật...';
    el.eraseProgressPct.textContent = '50%';
    el.eraseProgressFill.style.width = '50%';
    try {
      const w = modalSourceBitmapCanvas.width;
      const h = modalSourceBitmapCanvas.height;
      let mask = await magicSelector.segmentAtPoint(modalSourceBitmapCanvas, pt.normX, pt.normY);
      if (el.chkAutoShadow.checked) {
        const rgba = modalSourceBitmapCanvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
        mask = expandMaskWithCastShadow(rgba, mask, w, h, { autoShadow: true, edgeDilatePx: 2 });
      }
      pushMaskStrokeSnapshot();
      paintBinaryMaskOntoOverlay(mask, w, h);
      showToast('Kiểm tra vùng tô trước khi xóa.');
    } catch (error) {
      console.error(error);
      showToast('Không khoanh được tự động, hãy thử Cọ tô');
    } finally {
      eraseState.busy = false;
      el.eraseProgressBox.hidden = true;
      updateEraseUiButtons();
    }
  }

  el.stageMaskCanvas.addEventListener('pointerdown', (e) => {
    if (!e.isPrimary || e.button !== 0 || paintingPointer !== null ||
        eraseState.busy || el.stageMaskCanvas.hidden || !modalSourceBitmapCanvas) return;
    e.preventDefault();
    el.stageMaskCanvas.setPointerCapture(e.pointerId);
    paintingPointer = e.pointerId;
    lastPt = getMaskCoords(e);
    if (eraseState.tool !== 'magic' && e.pointerType !== 'touch') {
      strokeBefore = readMaskSnapshot();
      drawBrushLine(null, lastPt);
    }
    updateCursorRing(e);
  });

  el.stageMaskCanvas.addEventListener('pointermove', (e) => {
    if (!e.isPrimary) return;
    updateCursorRing(e);
    if (paintingPointer !== e.pointerId || eraseState.busy || eraseState.tool === 'magic') return;
    const pt = getMaskCoords(e);
    if (!strokeBefore) {
      if (Math.hypot(pt.x - lastPt.x, pt.y - lastPt.y) < 4) return;
      strokeBefore = readMaskSnapshot();
    }
    drawBrushLine(lastPt, pt);
    lastPt = pt;
  });

  function cancelStroke() {
    el.brushCursorRing.hidden = true;
    if (paintingPointer === null) return;
    if (strokeBefore) el.stageMaskCanvas.getContext('2d').putImageData(strokeBefore, 0, 0);
    paintingPointer = null;
    strokeBefore = null;
    lastPt = null;
    updateEraseUiButtons();
  }
  el.stageMaskCanvas.addEventListener('pointerup', (event) => {
    if (paintingPointer !== event.pointerId) return;
    paintingPointer = null;
    const start = lastPt;
    lastPt = null;
    if (event.pointerType !== 'mouse') el.brushCursorRing.hidden = true;

    if (eraseState.tool === 'magic') {
      const end = getMaskCoords(event);
      if (Math.hypot(end.x - start.x, end.y - start.y) < 8) void selectAtPoint(end);
      return;
    }
    if (!strokeBefore) {
      strokeBefore = readMaskSnapshot();
      drawBrushLine(null, start);
    }
    pushMaskStrokeSnapshot(strokeBefore);
    strokeBefore = null;
    updateEraseUiButtons();
  });
  for (const type of ['pointercancel', 'lostpointercapture']) {
    el.stageMaskCanvas.addEventListener(type, (event) => {
      if (paintingPointer === event.pointerId) cancelStroke();
    });
  }
  el.stageMaskCanvas.addEventListener('pointerleave', () => {
    if (paintingPointer === null) el.brushCursorRing.hidden = true;
  });

  el.btnUndoStroke.addEventListener('click', () => {
    if (eraseState.strokeHistory.length === 0 || eraseState.busy) return;
    const prev = eraseState.strokeHistory.pop();
    el.stageMaskCanvas.getContext('2d').putImageData(prev, 0, 0);
    updateEraseUiButtons();
  });

  el.btnClearMask.addEventListener('click', () => {
    if (eraseState.busy) return;
    pushMaskStrokeSnapshot();
    el.stageMaskCanvas.getContext('2d').clearRect(0, 0, el.stageMaskCanvas.width, el.stageMaskCanvas.height);
    updateEraseUiButtons();
  });

  el.btnPreviewShadow.addEventListener('click', () => {
    if (!modalSourceBitmapCanvas || eraseState.busy) return;
    pushMaskStrokeSnapshot();
    const { mask, width: w, height: h } = readBinarySelection();
    const rgba = modalSourceBitmapCanvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
    const expanded = expandMaskWithCastShadow(rgba, mask, w, h, { autoShadow: true, edgeDilatePx: 2 });
    paintBinaryMaskOntoOverlay(expanded, w, h);
    updateEraseUiButtons();
    showToast('Đã tự động quét gộp thêm vùng bóng đổ dưới chân/cạnh người!');
  });
  el.btnExpandEraseMask.addEventListener('click', () => {
    if (eraseState.busy || el.btnExpandEraseMask.disabled) return;
    const { mask, width, height } = readBinarySelection();
    pushMaskStrokeSnapshot();
    const radius = Math.max(2, Math.round(Math.min(width, height) * 0.008));
    paintBinaryMaskOntoOverlay(dilateMaskBinary(mask, width, height, radius), width, height);
    updateEraseUiButtons();
  });

  el.btnRunInpaintFast.addEventListener('click', () => executeRetouchOnCurrentItem('fast'));
  el.btnRunInpaintDeep.addEventListener('click', () => executeRetouchOnCurrentItem('deep'));
  el.btnApplyRestore.addEventListener('click', () => executeRetouchOnCurrentItem('restore'));
  el.btnUndoEraseResult.addEventListener('click', () => changeRetouchHistory(false));
  el.btnResetEraseResult.addEventListener('click', () => changeRetouchHistory(true));
  return cancelStroke;
}

async function loadRetouchImage(blob) {
  const url = URL.createObjectURL(blob);
  try {
    return await loadImage(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function releaseRetouchCanvas(canvas) {
  canvas.width = 1;
  canvas.height = 1;
}

async function setRetouchResult(item, nextBlob, previousBlob) {
  const preview = nextBlob ? (await buildBitmapCanvasFromBlobOrFile(nextBlob)).canvas : modalOriginalBitmapCanvas;
  const key = `clean_${item.id}`;
  try {
    if (nextBlob) await blobVault.put(key, nextBlob);
    else await blobVault.delete(key);
    await rerenderSingleItem(item);
  } catch (error) {
    if (preview !== modalOriginalBitmapCanvas) releaseRetouchCanvas(preview);
    if (previousBlob) await blobVault.put(key, previousBlob);
    else await blobVault.delete(key);
    throw error;
  }
  if (modalSourceBitmapCanvas !== modalOriginalBitmapCanvas) releaseRetouchCanvas(modalSourceBitmapCanvas);
  modalSourceBitmapCanvas = preview;
  eraseState.hasCleaned = Boolean(nextBlob);
  if (!nextBlob) setEraseOperation('erase');
  clearRetouchSelection();
  await scheduleModalPreviewRender().catch((error) => console.warn('Không hiển thị được ảnh đã xử lý:', error));
}

async function changeRetouchHistory(reset) {
  const item = state.items.find((it) => it.id === state.editingItemId);
  const history = eraseState.cleanHistory;
  if (!item || eraseState.busy || (reset ? !eraseState.hasCleaned : !history.length)) return;

  eraseState.busy = true;
  updateEraseUiButtons();
  try {
    const previous = await blobVault.get(`clean_${item.id}`);
    await setRetouchResult(item, reset ? null : history.at(-1), previous);
    if (reset) history.length = 0;
    else history.pop();
    item.cleanHistory = [...history];
    showToast(reset ? 'Đã khôi phục toàn bộ ảnh gốc' : 'Đã hoàn tác kết quả trước đó');
  } catch (error) {
    console.error(error);
    showToast('Không thể khôi phục kết quả trước đó. Hãy thử lại.');
  } finally {
    eraseState.busy = false;
    updateEraseUiButtons();
  }
}

async function executeRetouchOnCurrentItem(mode) {
  const item = state.items.find((it) => it.id === state.editingItemId);
  const restoring = mode === 'restore';
  const actionButton = restoring ? el.btnApplyRestore : mode === 'deep' ? el.btnRunInpaintDeep : el.btnRunInpaintFast;
  if (!item || eraseState.busy || actionButton.disabled || actionButton.hidden) return;

  eraseState.busy = true;
  updateEraseUiButtons();
  el.eraseProgressBox.hidden = false;
  el.eraseProgressText.textContent = restoring ? 'Đang phục hồi từ ảnh gốc...' : 'Đang chuẩn bị vùng xóa...';
  el.eraseProgressPct.textContent = '2%';
  el.eraseProgressFill.style.width = '2%';

  const canvases = new Set();
  try {
    const previous = await blobVault.get(`clean_${item.id}`);
    if (restoring && !previous) return;
    const image = await loadRetouchImage(previous || item.file);
    const source = document.createElement('canvas');
    canvases.add(source);
    source.width = image.naturalWidth;
    source.height = image.naturalHeight;
    source.getContext('2d', { alpha: false }).drawImage(image, 0, 0);

    const mask = document.createElement('canvas');
    canvases.add(mask);
    mask.width = source.width;
    mask.height = source.height;
    mask.getContext('2d').drawImage(el.stageMaskCanvas, 0, 0, mask.width, mask.height);

    let result;
    let usedFallback = false;
    if (restoring) {
      result = restorePhotoCanvas(source, mask, await loadRetouchImage(item.file));
    } else {
      let deepBackend = el.selectDeepBackend.value;
      if (mode === 'deep' && deepBackend === 'moebius' && !('gpu' in navigator)) {
        usedFallback = true;
        deepBackend = 'hybrid-2pass';
      }
      result = await inpaintPhotoCanvas({
        sourceCanvas: source,
        maskCanvas: mask,
        mode,
        deepBackend,
        autoShadow: false,
        onFallback: () => { usedFallback = true; },
        onProgress: (message, current, total) => {
          const percent = total > 0 ? Math.min(99, Math.round(current / total * 100)) : 50;
          el.eraseProgressText.textContent = message;
          el.eraseProgressPct.textContent = `${percent}%`;
          el.eraseProgressFill.style.width = `${percent}%`;
        }
      });
    }
    canvases.add(result);
    if (result !== source) releaseRetouchCanvas(source);
    releaseRetouchCanvas(mask);
    const blob = await new Promise((resolve, reject) => {
      result.toBlob((value) => value ? resolve(value) : reject(new Error('Không thể lưu ảnh đã xử lý')), 'image/png');
    });
    releaseRetouchCanvas(result);
    await setRetouchResult(item, blob, previous);

    eraseState.cleanHistory.push(previous || null);
    if (eraseState.cleanHistory.length > 5) eraseState.cleanHistory.shift();
    item.cleanHistory = [...eraseState.cleanHistory];
    showToast(restoring ? 'Đã phục hồi vùng tô từ ảnh gốc'
      : usedFallback ? 'Đã xóa vùng chọn, có dùng LaMa + MI-GAN dự phòng' : 'Đã xóa vùng chọn');
  } catch (error) {
    console.error(error);
    showToast(`${restoring ? 'Không thể phục hồi' : 'Không thể xóa'}: ${error.message || 'Lỗi xử lý ảnh'}`);
  } finally {
    for (const canvas of canvases) releaseRetouchCanvas(canvas);
    eraseState.busy = false;
    el.eraseProgressBox.hidden = true;
    updateEraseUiButtons();
  }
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
