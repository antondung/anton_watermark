import assert from 'node:assert/strict';
import test from 'node:test';
import { pushAdvice, device, reminders } from '../webapp/parish/community.js';

test('Notification instructions match the device and preserve in-app reminders', () => {
  const help = (ua, reason = 'unsupported', installed = false, points = 0) =>
    pushAdvice(reason, ua, installed, points);
  assert.match(help('Android; wv) Zalo'), /Chrome/);
  assert.doesNotMatch(help('Android; wv) Zalo'), /iPhone/);
  assert.match(help('Android', 'denied'), /Cài đặt Android/);
  assert.match(help('iPhone'), /Màn hình chính/);
  assert.match(help('Macintosh', 'unsupported', false, 5), /Màn hình chính/);
  assert.match(help('iPhone', 'denied', true), /Cho phép thông báo/);
  assert.match(help('Chrome', 'delay'), /khởi động/);
  assert.match(help('Firefox', 'insecure'), /HTTPS/);
  const html = reminders({ notifications: [{ massId: 'mass1', at: 0, title: 'Lễ', body: 'Đọc sách' }] });
  assert.match(html, /Kiểm tra lại/);
  assert.match(html, /Đọc sách/);
});

test('A service worker registration with pushManager is usable without a global PushManager constructor', async (t) => {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const serviceWorker = { getRegistration: async () => null, ready: new Promise(() => {}) };
  globalThis.window = { isSecureContext: true };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { serviceWorker } });
  t.after(() => {
    delete globalThis.window;
    if (original) Object.defineProperty(globalThis, 'navigator', original);
    else delete globalThis.navigator;
  });
  const pushManager = { getSubscription() {}, subscribe() {} };
  serviceWorker.register = async () => ({ active: true, pushManager });
  assert.equal((await device()).manager, pushManager);
  serviceWorker.getRegistration = async () => ({ active: true });
  assert.equal(await device(), null);
  serviceWorker.getRegistration = async () => ({ active: false });
  await assert.rejects(device(20), { name: 'TimeoutError' });
  serviceWorker.ready = Promise.resolve({ active: true, pushManager });
  assert.equal((await device()).manager, pushManager);
  pushManager.getSubscription = () => new Promise(() => {});
  await assert.rejects(device(20), { name: 'TimeoutError' });
});
