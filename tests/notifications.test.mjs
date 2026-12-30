import assert from 'node:assert/strict';
import test from 'node:test';
import { pushAdvice, device, reminders, allowNotifications } from '../webapp/parish/community.js';
import { accountView } from '../webapp/parish/members.js';

test('Pending members can open the bell and grant device permission without seeing assignments', async (t) => {
  const user = { name: 'H', username: 'test_user', verified: false, team: 'member' };
  assert.match(accountView(user), /data-action="news"/);
  const panel = reminders({ user, notifications: [{ at: 0, title: 'Private assignment', body: 'Hidden' }] });
  assert.match(panel, /Chờ xác nhận thành viên/);
  assert.match(panel, /@test_user/);
  assert.match(panel, /check-membership/);
  assert.match(panel, /id="pushToggle"/);
  assert.doesNotMatch(panel, /Private assignment|Hidden|Phân công của bạn/);
  globalThis.window = { Notification: { permission: 'default', requestPermission: async () => 'default' } };
  t.after(() => { delete globalThis.window; });
  await assert.rejects(allowNotifications(), { name: 'NotAllowedError' });
  window.Notification.requestPermission = async () => 'granted';
  await allowNotifications();
  user.verified = true;
  assert.match(reminders({ user, notifications: [] }), /Phân công của bạn/);
});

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
