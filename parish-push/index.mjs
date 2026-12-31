import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import webPush from './vendor/web-push.cjs';
import { activeMembers, folder, preview, store, error } from '../parish-auth.mjs';

const path = join(folder, preview ? 'trial-reminders.json' : 'reminders.json');
export const labels = {
  service: 'Đàn',
  readers: 'Bài đọc 1',
  reader2: 'Bài đọc 2',
  psalm: 'Hát đáp ca',
  prayer: 'Lời nguyện',
};
export const instantDuties = ['service', 'readers', 'reader2', 'psalm'];
const dayMs = 86400000;
const shift = 7 * 3600000;
const localDay = (ms) => new Date(ms + shift).toISOString().slice(0, 10);
let cache;
function db() {
  if (!cache) {
    cache = existsSync(path)
      ? JSON.parse(readFileSync(path, 'utf8'))
      : { keys: webPush.generateVAPIDKeys(), devices: [], history: [] };
    cache.paused ??= [];
    if (!existsSync(path)) store(path, cache);
  }
  return cache;
}
export function checkSubscription(input) {
  let url;
  try {
    url = new URL(input?.endpoint);
  } catch {
    throw error(400, 'Địa chỉ đăng ký thông báo không hợp lệ.');
  }
  const validHost =
    /^(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)$/i;
  if (
    !validHost.test(url.hostname) ||
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.port ||
    url.hash ||
    url.href.length > 2048
  )
    throw error(400, 'Dịch vụ thông báo của trình duyệt này chưa được hỗ trợ.');
  const keys = {};
  for (const [k, n] of [
    ['p256dh', 65],
    ['auth', 16],
  ]) {
    const v = input.keys?.[k];
    if (typeof v !== 'string' || !/^[a-zA-Z0-9_-]+={0,2}$/.test(v) || Buffer.from(v, 'base64url').length !== n)
      throw error(400, 'Thiếu thông tin đăng ký thông báo.');
    keys[k] = v;
  }
  return { endpoint: url.href, keys };
}
// Keep signed-out browsers out of the delivery queue. A public key alone cannot resume a device.
const proof = (sub) => createHash('sha256')
  .update(JSON.stringify([sub.endpoint, sub.keys.p256dh, sub.keys.auth])).digest('hex');
const deviceLimit = 12;
function pauseDevice(data, device) {
  const { owner, sub, delivered } = device;
  data.devices = data.devices.filter((d) => d !== device);
  const key = sub.keys.p256dh;
  const previous = data.paused.filter((d) => d.owner === owner && d.key !== key);
  data.paused = [
    { owner, key, proof: proof(sub), delivered },
    ...previous.slice(0, deviceLimit - 1),
    ...data.paused.filter((d) => d.owner !== owner),
  ];
}
export const deviceOps = ['subscribe', 'unsubscribe', 'resumePush'];
export function deviceSettings(user, cmd) {
  if (!user) return;
  if (cmd?.op === 'saveUser' && user.team === 'board' && (cmd.disabled || cmd.password)) {
    const data = db();
    data.devices = data.devices.filter((d) => d.owner !== cmd.id);
    data.paused = data.paused.filter((d) => d.owner !== cmd.id);
    store(path, data);
    return;
  }
  if (!deviceOps.includes(cmd?.op) && cmd?.op !== 'logout') return;
  const data = db();
  if (cmd.op === 'subscribe' || cmd.op === 'resumePush') {
    const sub = checkSubscription(cmd.subscription);
    const key = sub.keys.p256dh;
    const match = data.paused.find((d) => d.owner === user.id && d.key === key && d.proof === proof(sub));
    const existing = data.devices.find((d) => d.sub.endpoint === sub.endpoint);
    if (cmd.op === 'resumePush' && (!match || existing)) return;
    const own = data.devices.filter((d) => d.owner === user.id && d.sub.endpoint !== sub.endpoint);
    if (own.length >= deviceLimit) throw error(400, 'Đã đạt giới hạn 12 thiết bị.');
    if (existing?.owner === user.id) data.devices = data.devices.filter((d) => d !== existing);
    else if (existing) pauseDevice(data, existing);
    const previous = existing?.owner === user.id ? existing : match;
    data.paused = data.paused.filter((d) => d.owner !== user.id || d.key !== key);
    data.devices.push({
      owner: user.id,
      sub,
      delivered: previous?.delivered || {},
      since: previous?.since ?? Date.now(),
    });
  } else if (cmd.op === 'logout') {
    const device = data.devices.find((d) => d.owner === user.id &&
      (cmd.endpoint ? d.sub.endpoint === cmd.endpoint : d.sub.keys.p256dh === cmd.pushKey));
    if (!device) return;
    pauseDevice(data, device);
  } else {
    const device = data.devices.find((d) => d.owner === user.id && d.sub.endpoint === cmd.endpoint);
    if (!device) return;
    data.devices = data.devices.filter((d) => d !== device);
    store(path, data);
    // Another account on this browser may still have opted in.
    return { releaseSubscription: !data.paused.some((d) => d.key === device.sub.keys.p256dh) };
  }
  store(path, data);
}
function recipients(item) {
  const people = new Map();
  if (item.kind === 'task') {
    if (item.status === 'done') return people;
    const ids = item.everyone && item.assignedAt ? Object.keys(item.assignedAt) : item.assignees || [];
    for (const id of ids) people.set(id, []);
  } else {
    for (const field of Object.keys(labels)) {
      const id = item.links?.[field];
      if (!id || !item[field]) continue;
      if (!people.has(id)) people.set(id, []);
      people.get(id).push(field);
    }
  }
  return people;
}
function noticeId(item, recipient, fields, days) {
  const key =
    days === 'assigned' && item.kind === 'mass'
      ? fields
          .filter((f) => instantDuties.includes(f) && (f !== 'service' || item.readingAt?.service))
          .map((f) => f + '-' + item.readingAt?.[f])
          .join(',')
      : item.kind === 'task'
        ? item.assignedAt?.[recipient]
        : fields.join(',');
  return [item.id, item.date, days, recipient, key].join(':');
}
function dutyTitle(fields) {
  if (fields.includes('service'))
    return fields.length > 1 ? 'Bạn được phân công phục vụ' : 'Bạn được phân công đàn';
  return fields.includes('psalm') ? 'Bạn được phân công hát đáp ca' : 'Bạn được phân công đọc sách';
}
// One personal notification per item and milestone, grouping duties held by the same person.
export function due(items, now) {
  const date = localDay(now);
  const minutes = Math.floor(((now + shift) % dayMs) / 60000);
  const events = [];
  for (const item of items) {
    const people = recipients(item);
    if (!people.size) continue;
    const task = item.kind === 'task';
    const days = (Date.parse(item.date) - Date.parse(date)) / dayMs;
    const at = item.time ? Number(item.time.slice(0, 2)) * 60 + Number(item.time.slice(3)) : 1440;
    const start = days ? 360 : Math.min(360, Math.max(0, at - 60));
    const milestone = [0, 3, 6].includes(days) && minutes >= start && (days !== 0 || minutes < at);
    for (const [recipient, fields] of people) {
      const assignedAt = task
        ? item.assignedAt?.[recipient]
        : Math.max(0, ...fields.map((f) => item.readingAt?.[f] || 0));
      if (!task && (days < 0 || (days === 0 && minutes >= at))) continue;
      const fresh = assignedAt && assignedAt <= now && localDay(assignedAt) === date;
      if (!milestone && !fresh) continue;
      const mark = milestone ? days : 'assigned';
      const prefix = !milestone
        ? task
          ? 'Bạn được giao việc'
          : dutyTitle(fields)
        : days
          ? 'Còn ' + days + ' ngày'
          : task
            ? 'Đến hạn hôm nay'
            : 'Hôm nay';
      const details = task
        ? [
            item.everyone ? 'Việc chung toàn giới trẻ' : 'Công việc',
            item.date ? 'Hạn ' + item.date.split('-').reverse().join('/') : 'Chưa đặt thời hạn',
          ]
        : [
            item.date.split('-').reverse().join('/'),
            item.time,
            ...fields.map((f) => labels[f] + ' – ' + item[f]),
          ];
      events.push({
        id: noticeId(item, recipient, fields, mark),
        recipient,
        ...(task ? { taskId: item.id } : { massId: item.id }),
        day: date,
        days: mark,
        title: prefix + ' · ' + item.title,
        body: details.filter(Boolean).join(' · '),
        at: milestone ? Math.max(assignedAt || 0, Date.parse(date) - shift + start * 60000) : assignedAt,
      });
    }
  }
  return events;
}
// Only aggregate registrations are needed by account management.
export function pushDeviceCounts() {
  const counts = new Map();
  for (const { owner } of db().devices) counts.set(owner, (counts.get(owner) || 0) + 1);
  return counts;
}
// A queued notification may reach a shared phone after the previous user signed out.
const audience = (id) => createHash('sha256').update(id).digest('base64url');
export function reminderView(user) {
  const { history, keys, devices, paused } = db();
  const pushKeys = devices.filter((d) => d.owner === user.id).map((d) => d.sub.keys.p256dh);
  const pausedPushKeys = paused.filter((d) => d.owner === user.id).map((d) => d.key);
  const notifications = history.filter((e) => e.recipient === user.id).map(({ recipient, ...notice }) => notice);
  return { notifications, publicKey: keys.publicKey, pushKeys, pausedPushKeys, pushAudience: audience(user.id) };
}
function send(subscription, event, keys) {
  const { recipient, ...notice } = event;
  const payload = { ...notice, audience: audience(recipient), body: event.body.slice(0, 720) };
  return webPush.sendNotification(subscription, JSON.stringify(payload), {
    TTL: 3600,
    timeout: 10000,
    urgency: 'normal',
    vapidDetails: { subject: process.env.PARISH_PUSH_SUBJECT || 'https://gioitrethuongthuy.duwn.id.vn/', ...keys },
  });
}
const inFlight = new Set();
const streams = new Map();
export function closeAccountStreams(id) {
  for (const res of streams.get(id) || []) res.end('data: refresh\n\n');
}
// Signals only. The browser re-fetches its own inbox with the current session.
export function watchReminders(res, user) {
  if (!user) throw error(401, 'Vui lòng đăng nhập lại.');
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-store, no-transform',
    'X-Accel-Buffering': 'no',
    'Cross-Origin-Resource-Policy': 'same-origin',
  });
  res.write('retry: 5000\n: connected\n\n');
  const connections = streams.get(user.id) || new Set();
  streams.set(user.id, connections);
  connections.add(res);
  const heartbeat = setInterval(() => res.write(': ping\n\n'), 20000);
  res.once('close', () => {
    clearInterval(heartbeat);
    connections.delete(res);
    if (!connections.size) streams.delete(user.id);
  });
}
const readingNames = {
  readers: 'Bài đọc 1', reader2: 'Bài đọc 2', psalm: 'Đáp ca', gospel: 'Tin Mừng',
  entrance: 'Nhập lễ', alleluia: 'Alleluia', offertory: 'Dâng lễ', communion: 'Hiệp lễ', closing: 'Kết lễ',
};
function readingAlerts(mentions, present, now) {
  const result = [];
  for (const [massId, sections] of Object.entries(mentions || {})) {
    const mass = present.get(massId);
    if (!mass) continue;
    for (const [readingKey, list] of Object.entries(sections)) {
      for (const { id, recipient, by, at } of list) {
        if (at < now - 30 * dayMs) continue;
        result.push({
          id, recipient, massId, readingKey, day: mass.date, at,
          title: by + ' đã nhắc tên bạn trong ' + readingNames[readingKey],
          body: [mass.date.split('-').reverse().join('/'), mass.time, mass.title].filter(Boolean).join(' · '),
        });
      }
    }
  }
  return result;
}
let generation = 0;
export async function dispatchReminders(items, now = Date.now(), deliver = send, alerts = [], mentions) {
  const current = ++generation;
  const data = db();
  const active = new Set(activeMembers().map((u) => u.id));
  const present = new Map(items.map((item) => [item.id, item]));
  const messages = [...alerts, ...readingAlerts(mentions, present, now)];
  const events = [...due(items, now), ...messages].filter((e) => active.has(e.recipient));
  const currentAlerts = new Set(messages.map((e) => e.id));
  const changed = new Set();
  // A shared task can have hundreds of inbox entries. Resolve its audience once per pass.
  const audiences = new Map();
  const recent = data.history.filter((e) => {
    if (!active.has(e.recipient) || e.at < now - 30 * dayMs) return false;
    if (e.postId || e.readingKey) return currentAlerts.has(e.id);
    const item = present.get(e.taskId || e.massId);
    if (!item) return false;
    if (!audiences.has(item)) audiences.set(item, recipients(item));
    const fields = audiences.get(item).get(e.recipient);
    return fields && e.id === noticeId(item, e.recipient, fields, e.days);
  });
  const positions = new Map(recent.map((e, i) => [e.id, i]));
  for (const e of data.history) if (!positions.has(e.id)) changed.add(e.recipient);
  const devices = data.devices.filter((d) => active.has(d.owner));
  const paused = data.paused.filter((d) => active.has(d.owner));
  let dirty = recent.length !== data.history.length || devices.length !== data.devices.length ||
    paused.length !== data.paused.length;
  data.devices = devices;
  data.paused = paused;
  data.history = recent;
  const byRecipient = new Map();
  for (const e of events) {
    if (!byRecipient.has(e.recipient)) byRecipient.set(e.recipient, []);
    byRecipient.get(e.recipient).push(e);
    const i = positions.get(e.id);
    if (i === undefined) {
      positions.set(e.id, recent.length);
      recent.push(e);
      changed.add(e.recipient);
      dirty = true;
    } else if (recent[i].body !== e.body || recent[i].title !== e.title) {
      recent[i] = e;
      changed.add(e.recipient);
      dirty = true;
    }
  }
  if (dirty) {
    recent.sort((a, b) => b.at - a.at);
    for (const d of [...devices, ...paused])
      for (const id of Object.keys(d.delivered)) if (!positions.has(id)) delete d.delivered[id];
    store(path, data);
    for (const id of changed) for (const res of streams.get(id) || []) res.write('data: refresh\n\n');
  }
  const notifyDevice = async (device) => {
    let updated = false;
    for (const e of byRecipient.get(device.owner) || []) {
      if (current !== generation) break;
      if (
        ((e.postId || e.readingKey) && e.at < device.since) ||
        !data.devices.includes(device) ||
        device.delivered[e.id] ||
        device.retryAt > now
      )
        continue;
      const pendingKey = device.sub.endpoint + '|' + e.id;
      if (inFlight.has(pendingKey)) continue;
      inFlight.add(pendingKey);
      try {
        await deliver(device.sub, e, data.keys);
        device.delivered[e.id] = true;
        delete device.retryAt;
      } catch (err) {
        if ([404, 410].includes(err.statusCode)) data.devices = data.devices.filter((d) => d !== device);
        else device.retryAt = now + 300000;
      } finally {
        inFlight.delete(pendingKey);
      }
      updated = true;
    }
    return updated;
  };
  // Persist each batch instead of rewriting the whole inbox for every phone.
  for (let first = 0; first < devices.length && events.length && current === generation; first += 8) {
    const results = await Promise.all(devices.slice(first, first + 8).map(notifyDevice));
    if (results.some(Boolean)) store(path, data);
  }
}
