import { randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { folder, preview, denied, trim, error, store, linkedProfiles, accountGrant } from './parish-records.mjs';
export { folder, preview, denied, trim, error, store } from './parish-records.mjs';
const usersFile = join(folder, preview ? 'trial-users.json' : 'users.json');
const sessions = new Map();
const attempts = new Map();
const lifetime = 12 * 3600;
const derive = promisify(scrypt);
const readUsers = () => (existsSync(usersFile) ? JSON.parse(readFileSync(usersFile, 'utf8')) : []);
// Only the original administrator has a permanent grant. All other grants follow
// the board-confirmed profile ID, never a user-supplied name or team.
function publicUser(u, users) {
  const { id, username, disabled, version } = u;
  const primary = id === users[0]?.id && u.team === 'board';
  const p = linkedProfiles().get(id);
  const grant = primary ? 'owner' : p ? p.access : accountGrant(id);
  const team = primary || ['board', 'media'].includes(grant) ? 'board' : 'member';
  return {
    id,
    name: p?.name || u.name,
    username,
    disabled,
    version,
    primary,
    team,
    verified: primary || !!p || grant !== 'pending',
    media: primary || grant === 'media' || (team === 'board' && !!p?.mediaTeam),
  };
}
export function accountList() {
  const users = readUsers();
  return users.map((u) => publicUser(u, users));
}
export const activeMembers = () => accountList().filter((u) => !u.disabled && u.verified);
export function mediaAccess(req) {
  try {
    const users = readUsers();
    const me = actor(connection(req), users);
    return !!me && publicUser(me, users).media;
  } catch {
    return false;
  }
}
const username = (v) => {
  const name = trim(v, 48, true).toLowerCase();
  if (!/^[a-z0-9][a-z0-9._-]{2,47}$/.test(name))
    throw error(
      400,
      'Tên đăng nhập cần 3–48 ký tự, dùng chữ không dấu, số, dấu chấm, gạch ngang hoặc gạch dưới.',
    );
  return name;
};
async function hash(password, salt) {
  if (typeof password !== 'string' || password.length > 256) throw error(400, 'Mật khẩu không hợp lệ.');
  return derive(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 });
}
async function credentials(password) {
  if (typeof password !== 'string' || password.trim().length < 10)
    throw error(400, 'Mật khẩu cần ít nhất 10 ký tự.');
  const salt = randomBytes(16).toString('hex');
  return { salt, digest: (await hash(password, salt)).toString('hex') };
}
async function verify(user, password) {
  const attempt = await hash(password, user?.salt || randomBytes(16).toString('hex'));
  if (!user || user.disabled || !timingSafeEqual(attempt, Buffer.from(user.digest, 'hex')))
    throw error(401, 'Tên đăng nhập hoặc mật khẩu không đúng, hoặc tài khoản đã khóa.');
}
function throttle(key) {
  const now = Date.now();
  for (const [id, r] of attempts) if (now >= r.reset) attempts.delete(id);
  for (const [id, record] of sessions) if (record.until <= now) sessions.delete(id);
  const a = attempts.get(key) || { count: 0, reset: now + 300000 };
  if (a.count >= 8) throw error(429, 'Bạn đã thử nhiều lần. Vui lòng đợi 5 phút rồi thử lại.');
  a.count++;
  attempts.set(key, a);
}
export function connection(req, res) {
  const h = req.headers;
  const loopback = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
  const local =
    loopback &&
    /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(h.host) &&
    !h['x-forwarded-for'] &&
    !h['x-forwarded-proto'] &&
    !h['cf-connecting-ip'] &&
    !h.forwarded;
  const tls = !!req.socket.encrypted || (!local && h['x-forwarded-proto'] === 'https');
  if (
    (!local && (!tls || preview)) ||
    (h['sec-fetch-site'] && !['same-origin', 'none'].includes(h['sec-fetch-site'])) ||
    (h.origin && h.origin !== (tls ? 'https://' : 'http://') + h.host) ||
    (req.method === 'POST' && !h.origin)
  )
    throw error(403, 'Mở ứng dụng trên đúng địa chỉ HTTPS hoặc máy chủ cục bộ.');
  const cookie = (tls ? '__Host-' : '') + (preview ? 'gxtt_preview' : 'gxtt_session');
  const token = (h.cookie || '')
    .split(';')
    .map((v) => v.trim())
    .find((v) => v.startsWith(cookie + '='))
    ?.slice(cookie.length + 1);
  const setCookie = (value) =>
    res.setHeader(
      'Set-Cookie',
      cookie +
        '=' +
        value +
        '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' +
        (value ? lifetime : 0) +
        (tls ? '; Secure' : ''),
    );
  return { local, token, setCookie, ip: req.socket.remoteAddress };
}
function actor(ctx, users) {
  const session = sessions.get(ctx.token);
  if (session && session.until > Date.now()) return users.find((u) => u.id === session.id && !u.disabled);
}
function revoke(id) {
  for (const [token, s] of sessions) if (s.id === id) sessions.delete(token);
}
function issue(ctx, id) {
  sessions.delete(ctx.token);
  const token = randomBytes(32).toString('hex');
  sessions.set(token, { id, until: Date.now() + lifetime * 1000 });
  ctx.setCookie(token);
}
const conflict = () => error(409, 'Thông tin tài khoản vừa thay đổi. Hãy tải lại trang.');
const expired = () => error(401, 'Vui lòng đăng nhập lại.');
export async function authorize(ctx, cmd) {
  const users = readUsers();
  let me = actor(ctx, users);
  const op = cmd?.op;
  if (op === 'logout') {
    sessions.delete(ctx.token);
    ctx.setCookie('');
    return { user: null, signedOut: me };
  }
  if (op === 'setup' || op === 'login' || op === 'register') {
    if (op === 'setup' && (!ctx.local || users.length)) throw denied();
    if (op === 'register' && (!users.length || me)) throw denied();
    const login = username(cmd.username);
    const key = ctx.ip + '/' + login;
    throttle(key);
    throttle('total/' + ctx.ip);
    try {
      if (op === 'setup' || op === 'register') {
        if (op === 'register') throttle('signup/' + ctx.ip);
        const secrets = await credentials(cmd.password);
        const current = readUsers();
        if (op === 'setup' && current.length) throw conflict();
        if (current.some((u) => u.username === login)) throw error(409, 'Tên đăng nhập đã được sử dụng.');
        me = {
          id: randomUUID(),
          team: op === 'setup' ? 'board' : 'member',
          name: trim(cmd.name, 100, true),
          username: login,
          version: 1,
          disabled: false,
          ...secrets,
        };
        current.push(me);
        store(usersFile, current);
      } else {
        const user = users.find((u) => u.username === login);
        await verify(user, cmd.password);
        me = readUsers().find((u) => u.id === user.id && u.version === user.version && !u.disabled);
        if (!me) throw expired();
      }
      attempts.delete(key);
      issue(ctx, me.id);
    } finally {
      // Bound concurrent password verification separately from failed attempts per account.
      const pending = attempts.get('total/' + ctx.ip);
      if (pending) pending.count--;
    }
  } else if (!me) {
    if (cmd) throw expired();
    return { user: null, setup: ctx.local && !users.length, uninitialized: !ctx.local && !users.length };
  } else if (cmd) {
    if (cmd.actor !== me.id) throw expired();
    if (['addUser', 'saveUser', 'password'].includes(op)) {
      const self = op === 'password';
      if (!self && !publicUser(me, users).primary) throw denied();
      const target = self ? me : users.find((u) => u.id === cmd.id);
      if (op === 'saveUser' && (!target || target.id === me.id || target.id === users[0].id)) throw denied();
      if (op === 'saveUser' && target.version !== cmd.version) throw conflict();
      if (self) {
        const key = 'change/' + me.id;
        throttle(key);
        await verify(me, cmd.previous);
        attempts.delete(key);
      }
      const secrets = self || op === 'addUser' || cmd.password ? await credentials(cmd.password) : {};
      const fresh = readUsers();
      if (actor(ctx, fresh)?.id !== me.id || fresh.find((u) => u.id === me.id)?.version !== me.version)
        throw expired();
      if (target && fresh.find((u) => u.id === target.id)?.version !== target.version) throw conflict();
      if (!self && !publicUser(me, fresh).primary) throw denied();
      let next;
      if (self) {
        next = { ...me, ...secrets, version: me.version + 1 };
      } else {
        if (cmd.team !== undefined && cmd.team !== 'member')
          throw error(400, 'Phân quyền trong hồ sơ thành viên.');
        const name = op === 'addUser' || cmd.name !== undefined ? trim(cmd.name, 100, true) : target.name;
        if (op === 'addUser') {
          const login = username(cmd.username);
          if (fresh.some((u) => u.username === login)) throw error(409, 'Tên đăng nhập đã được sử dụng.');
          next = {
            name,
            id: randomUUID(),
            username: login,
            version: 1,
            team: 'member',
            disabled: false,
            ...secrets,
          };
        } else {
          next = {
            ...target,
            ...secrets,
            name,
            team: 'member',
            disabled: cmd.disabled === true,
            version: target.version + 1,
          };
        }
      }
      if (op === 'addUser') fresh.push(next);
      else fresh[fresh.findIndex((u) => u.id === next.id)] = next;
      store(usersFile, fresh);
      revoke(next.id);
      if (self) {
        me = next;
        issue(ctx, me.id);
      }
    }
  }
  const result = { user: publicUser(me, readUsers()) };
  return result;
}
