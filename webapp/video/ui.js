export const $ = (id) => document.getElementById(id);
export const icon = (name) => '<svg aria-hidden="true"><use href="./video/icons.svg#' + name + '"/></svg>';
export const escapeHtml = (value) =>
  String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
let timer;
export function notify(text) {
  $('toast').textContent = text;
  $('toast').hidden = false;
  clearTimeout(timer);
  timer = setTimeout(() => ($('toast').hidden = true), 4700);
}
export function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

export function drag(event, move, finish = () => {}) {
  const id = event.pointerId;
  event.preventDefault();
  const update = (e) => {
    if (e.pointerId === id) move(e);
  };
  const stop = (e) => {
    if (e.pointerId !== id) return;
    window.removeEventListener('pointermove', update);
    window.removeEventListener('pointerup', stop);
    window.removeEventListener('pointercancel', stop);
    finish(e);
  };
  window.addEventListener('pointermove', update);
  window.addEventListener('pointerup', stop);
  window.addEventListener('pointercancel', stop);
}
