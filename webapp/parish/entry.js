import { startParish } from './hub.js';

const el = (id) => document.getElementById(id);
let toastTimer;
function showToast(text) {
  const toast = el('toast');
  toast.textContent = text;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (toast.hidden = true), 3200);
}
let prompt;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  prompt = e;
});
el('btnInstallPwa').onclick = async () => {
  if (!prompt) {
    el('installGuideModal').hidden = false;
    return;
  }
  await prompt.prompt();
  prompt = null;
};
el('btnCloseInstallModal').onclick = () => (el('installGuideModal').hidden = true);
el('installGuideModal').onclick = (e) => {
  if (e.target === el('installGuideModal')) e.target.hidden = true;
};
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
startParish({
  showToast,
  enterWorkflow: async (mode, stillAllowed) => {
    const app = await import('../app.js');
    await app.ready;
    if (stillAllowed()) app.enterWorkflow(mode);
  },
});
