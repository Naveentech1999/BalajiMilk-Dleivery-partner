import { initializeApp, deleteApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged, createUserWithEmailAndPassword } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { initializeFirestore, persistentLocalCache, collection, doc, getDoc, setDoc, updateDoc, onSnapshot, query, where, writeBatch, serverTimestamp, GeoPoint, deleteDoc } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { getMessaging, getToken } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging.js";

// Web config is public by design. Access is controlled by firestore.rules.
const config = {
  apiKey: "AIzaSyCidTfmfERZOPUWos59CxlR8luHSO1l4TY",
  authDomain: "balajimilk-deliverypartner.firebaseapp.com",
  projectId: "balajimilk-deliverypartner",
  storageBucket: "balajimilk-deliverypartner.firebasestorage.app",
  messagingSenderId: "436334471084",
  appId: "1:436334471084:web:de54c2622a69672d7b3c09"
};
const app = initializeApp(config), auth = getAuth(app);
const db = initializeFirestore(app, { localCache: persistentLocalCache() });

const DAYS = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const dayKey = d => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-');
let now = new Date(), today = dayKey(now), restart = null;
const fullDate = () => now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const remKey = kind => `reminded-${today}-${kind}`;
const root = document.getElementById('root');
let unsubs = [], timers = [], toastTimer;

const clean = kids => kids.flat(Infinity).filter(k => k !== null && k !== undefined && k !== false);
function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) if (v !== undefined && v !== null) k in e ? e[k] = v : e.setAttribute(k, v);
  e.append(...kids.flat(Infinity).filter(k => k !== null && k !== undefined && k !== false));
  return e;
}
const btn = (text, onclick, className) => h('button', { type: 'button', onclick, className }, text);
const field = (label, name, props = {}) => h('label', {}, label, h('input', { name, ...props }));
function toast(t) {
  const el = document.getElementById('toast'); el.textContent = t; el.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.hidden = true, 6000);
}
const explain = err => err.code === 'permission-denied'
  ? 'Permission denied. Publish firestore.rules in the Firebase console and check this account’s record.'
  : err.code === 'auth/invalid-credential' ? 'Wrong mobile number, email or password.'
  : err.code === 'auth/email-already-in-use' ? 'That mobile number already has a login. Paste its User UID in the UID box.'
  : 'Something went wrong: ' + (err.code || err.message);
const fail = err => toast(explain(err));
// Writes apply locally at once and sync later, so offline taps are not lost.
const save = p => p.catch(fail);
const listen = (ref, fn) => unsubs.push(onSnapshot(ref, fn, fail));
const rows = s => s.docs.map(d => ({ id: d.id, ...d.data() }));
function reset() { restart = null; unsubs.forEach(f => f()); unsubs = []; timers.forEach(clearInterval); timers = []; }
function screen(kind, ...kids) { root.className = kind || ''; root.replaceChildren(...clean(kids)); }
// Grey placeholder blocks shown while data is on its way.
const skeleton = () => h('div', { className: 'page skeleton', role: 'status', ariaLabel: 'Loading' },
  ['head', 'tall', '', ''].map(size => h('div', { className: 'sk ' + size })));
const dueToday = (c, sub) => c.active && sub && (sub.days || []).includes(DAYS[now.getDay()]);

const HEADER = 'Balaji Milk Delivery Partner';
const MILK_TYPES = ['TM', 'CM', 'SM', 'WM', 'A2', 'Gold'];
const BRANDS = ['Amul', 'Heritage', 'Vijaya', 'Nandini'];
// Today's packets: one card for each brand, with a box for every milk type.
const packets = n => `${n} ${n === 1 ? 'packet' : 'packets'}`;
const total = boxes => packets(Object.values(boxes).reduce((a, b) => a + b, 0));
function brandBoxes(subs, removed = []) {
  const empty = () => Object.fromEntries(MILK_TYPES.map(t => [t, 0]));
  const brands = new Map(BRANDS.map(n => [n.toLowerCase(), { name: n, types: empty() }]));
  subs.forEach(s => {
    const name = (s.brand || 'Other').trim(), key = name.toLowerCase(), type = s.milkType || 'Other';
    if (!brands.has(key)) brands.set(key, { name, types: empty() });
    const t = brands.get(key).types; t[type] = (t[type] || 0) + Number(s.quantity);
  });
  const minus = removed.reduce((n, s) => n + Number(s.quantity), 0);
  const all = [...brands.values()].flatMap(x => Object.values(x.types)).reduce((a, b) => a + b, 0);
  return h('div', {}, h('div', { className: 'row between' }, h('h2', {}, 'Milk for today'), h('strong', {}, packets(all))),
    minus > 0 && h('div', { className: 'card mute' }, `${packets(minus)} removed because of reported issues.`),
    [...brands.values()].map(x => h('div', { className: 'card brand' }, h('div', { className: 'row between' }, h('h3', {}, x.name), h('strong', {}, total(x.types))),
      h('div', { className: 'litres' }, Object.entries(x.types).map(([t, v]) => h('div', { className: v ? 'on' : '' }, h('span', {}, t), h('b', {}, v)))))));
}
const initials = p => (p?.shortName || (p?.name || 'A').split(/\s+/).map(w => w[0]).join('')).slice(0, 3).toUpperCase();
const loginEmail = id => (id.includes('@') ? id : id.replace(/\D/g, '').slice(-10) + '@balaji.app').toLowerCase();
const wordmark = () => h('span', { className: 'wordmark' }, 'Balaji Milk ', h('em', {}, 'Delivery'));
const video = (src, loop = true) => h('video', { src, autoplay: true, muted: true, loop, playsInline: true });
const topbar = (who, title, onProfile, sub) => h('header', { className: 'topbar' },
  h('button', { type: 'button', className: 'profile', ariaLabel: 'My profile', onclick: onProfile }, who),
  h('div', {}, h('small', {}, sub || now.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })), h('strong', {}, title)),
  tools());
const banner = (title, text, action) => h('div', { className: 'banner' },
  h('img', { src: 'rider.png', alt: '' }), h('div', {}, h('h2', {}, title), h('p', {}, text), action));
const tel = n => String(n || '').replace(/[^\d+]/g, '');

/* ---------- light / dark and snow ---------- */
const pref = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { return null; } };
let theme = pref('theme'), snowOn = pref('snow') !== 'off';
const isDark = () => theme ? theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
function applyTheme() {
  if (theme) document.documentElement.dataset.theme = theme;
  document.querySelector('meta[name=theme-color]').content = isDark() ? '#0f160d' : '#355e1d';
}
function snow() {
  document.querySelector('.snow')?.remove();
  if (!snowOn) return;
  const flakes = Array.from({ length: 40 }, () => {
    const size = 3 + Math.random() * 6, secs = 7 + Math.random() * 10;
    return h('i', { className: 'flake', style: `left:${Math.random() * 100}%;width:${size}px;height:${size}px;opacity:${0.55 + Math.random() * 0.4};animation-duration:${secs}s;animation-delay:-${Math.random() * secs}s;--drift:${Math.random() * 60 - 30}px` });
  });
  document.body.append(h('div', { className: 'snow', ariaHidden: 'true' }, flakes));
}
function tools() {
  const mode = btn('', () => { theme = isDark() ? 'light' : 'dark'; pref('theme', theme); applyTheme(); label(); }, 'tool');
  const flake = btn('❄', () => { snowOn = !snowOn; pref('snow', snowOn ? 'on' : 'off'); snow(); label(); }, 'tool');
  const label = () => {
    mode.textContent = isDark() ? '☀' : '☾'; mode.ariaLabel = isDark() ? 'Switch to light mode' : 'Switch to dark mode';
    flake.ariaLabel = snowOn ? 'Turn snow off' : 'Turn snow on'; flake.setAttribute('aria-pressed', snowOn);
  };
  label();
  return h('div', { className: 'tools' }, flake, mode);
}
applyTheme();
snow();

/* ---------- sound and alerts ---------- */
let audio;
function unlockSound() {
  try { audio ||= new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); } catch {}
}
function tone(notes, type = 'square', volume = 0.9) {
  if (!audio || audio.state !== 'running') return;
  notes.forEach((freq, i) => {
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + i * 0.22;
    o.type = type; o.frequency.value = freq; g.gain.setValueAtTime(volume, t); g.gain.setValueAtTime(volume, t + 0.16); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 0.2);
  });
}
// About four seconds of loud two-tone ringing.
const alarm = () => { tone(Array(9).fill([1568, 1175]).flat()); navigator.vibrate?.([500, 150, 500, 150, 500, 150, 500]); };
const chime = () => tone([523, 659, 784], 'sine');
// A bell-like "ding-dong" for each delivery: sine partials that fade out slowly.
function ding() {
  if (!audio || audio.state !== 'running') return;
  [[1047, 0], [1568, 0.14]].forEach(([freq, delay]) => [[1, 0.5], [2, 0.18], [3, 0.08]].forEach(([part, volume]) => {
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + delay;
    o.frequency.value = freq * part; g.gain.setValueAtTime(0.001, t);
    g.gain.exponentialRampToValueAtTime(volume, t + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + 0.9 / part);
    o.connect(g).connect(audio.destination); o.start(t); o.stop(t + 1);
  }));
}
async function notify(body) {
  if (window.Notification?.permission !== 'granted') return;
  try { (await navigator.serviceWorker.ready).showNotification(HEADER, { body, icon: 'icon-192.png', tag: 'missed', renotify: true }); } catch {}
}
function dialog(title, ...kids) {
  document.querySelector('.backdrop')?.remove();
  const close = () => box.remove();
  const box = h('div', { className: 'backdrop', onclick: e => e.target === box && close() },
    h('div', { className: 'sheet', role: 'dialog', ariaLabel: title }, h('div', { className: 'row between' }, h('h2', {}, title), btn('Close', close)), ...clean(kids)));
  document.body.append(box);
  return close;
}

/* ---------- all delivered: blast, pop-up and fanfare ---------- */
function blast() {
  if (!audio || audio.state !== 'running') return;
  // The bang: a short burst of fading noise.
  const size = audio.sampleRate * 0.5, buffer = audio.createBuffer(1, size, audio.sampleRate), d = buffer.getChannelData(0);
  for (let i = 0; i < size; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / size) ** 3;
  const bang = audio.createBufferSource(); bang.buffer = buffer; bang.connect(audio.destination); bang.start();
  // Then a rising "ta-da-da-daaa".
  [[523, 0.25, 0.14], [659, 0.4, 0.14], [784, 0.55, 0.14], [1047, 0.7, 0.8], [784, 0.7, 0.8], [659, 0.7, 0.8]].forEach(([freq, delay, length]) => {
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime + delay;
    o.type = 'triangle'; o.frequency.value = freq; g.gain.setValueAtTime(0.4, t); g.gain.exponentialRampToValueAtTime(0.001, t + length);
    o.connect(g).connect(audio.destination); o.start(t); o.stop(t + length);
  });
}
function celebrate(count) {
  blast(); navigator.vibrate?.([200, 80, 200, 80, 400]);
  const colours = ['#e5551f', '#e5a12f', '#9ccc45', '#355e1d', '#3b82f6', '#ec4899'];
  const confetti = h('div', { className: 'confetti', ariaHidden: 'true' });
  document.body.append(confetti);
  // Moved by script, so the paper still flies when the phone has CSS animations turned off.
  const w = innerWidth, tall = innerHeight;
  for (let i = 0; i < 180; i++) {
    const bit = h('i', { style: `background:${colours[i % colours.length]}` });
    confetti.append(bit);
    // Two cannons from the bottom corners; the paper flies up, spreads and floats down.
    const left = i % 2 === 0, x0 = left ? 0 : w, x1 = x0 + (left ? 1 : -1) * Math.random() * w * 0.9, top = Math.random() * tall * 0.75, turn = Math.random() * 1440 - 720;
    bit.animate([
      { transform: `translate(${x0}px,${tall}px) rotate(0deg)`, opacity: 1, easing: 'cubic-bezier(.1,.8,.3,1)' },
      { transform: `translate(${x1}px,${top}px) rotate(${turn}deg)`, opacity: 1, offset: 0.3, easing: 'ease-in' },
      { transform: `translate(${x1 + Math.random() * 80 - 40}px,${tall + 30}px) rotate(${turn * 3}deg)`, opacity: 0.9 },
    ], { duration: 3000 + Math.random() * 1500, delay: Math.random() * 300, fill: 'both' });
  }
  setTimeout(() => confetti.remove(), 5000);
  dialog('All delivered! 🎉', h('p', {}, h('strong', {}, `Well done! All ${count} customers have received milk.`)));
  document.querySelector('.backdrop').classList.add('party');
}

/* ---------- permissions ---------- */
function permissionRows() {
  const box = h('div', { className: 'perms' });
  const draw = () => {
    const row = (name, why, state, ask) => h('div', { className: 'card row between perm' },
      h('div', {}, h('strong', {}, name), h('div', { className: 'mute' }, why)),
      state === 'granted' ? h('span', { className: 'badge ok' }, 'Allowed') : state === 'unsupported' ? h('span', { className: 'badge' }, 'Not on this phone') : btn(state === 'denied' ? 'Blocked, retry' : 'Allow', ask, 'pri'));
    const n = 'Notification' in window ? Notification.permission : 'unsupported';
    box.replaceChildren(
      row('Sound alerts', 'Alarm when a customer is missed', audio?.state === 'running' ? 'granted' : '', () => { unlockSound(); setTimeout(() => { chime(); draw(); }, 100); }),
      row('Notifications', 'Missed delivery message', n, async () => { await Notification.requestPermission(); draw(); registerPush(); }),
      row('Location', 'Distance to each customer', box.dataset.loc || '', () => navigator.geolocation.getCurrentPosition(() => { box.dataset.loc = 'granted'; draw(); }, () => { box.dataset.loc = 'denied'; draw(); })));
  };
  draw();
  navigator.permissions?.query({ name: 'geolocation' }).then(p => { if (p.state !== 'prompt') { box.dataset.loc = p.state; draw(); } }).catch(() => {});
  return box;
}

/* ---------- push notifications ---------- */
// Public half of the Firebase web push key pair; Settings can override it.
const WEB_PUSH_KEY = 'BBugvMN4g75W4lVNzevAw54VI4lcqKRzlMbyQZ46p9OswkmN9mL6fID11zv0iGFos6sKoNsQ3FyJcCb-QOtjMGs';
let pushKey = WEB_PUSH_KEY, pushUser = null;
// Saves this phone's push address so the reminder service can reach it when the app is closed.
async function registerPush() {
  if (!pushKey || !pushUser || window.Notification?.permission !== 'granted') return;
  try {
    const token = await getToken(getMessaging(app), { vapidKey: pushKey, serviceWorkerRegistration: await navigator.serviceWorker.ready });
    if (token) await setDoc(doc(db, 'pushTokens', pushUser), { token, updatedAt: serverTimestamp() });
  } catch (err) {
    console.error(err);
    toast(err.code === 'permission-denied'
      ? 'Notifications are off: ask your admin to publish the new Firestore rules.'
      : `Could not switch on phone notifications (${err.code || err.name}: ${String(err.message).slice(0, 120)}).`);
  }
}
// A reminder that arrives while the app is open also plays the alarm.
navigator.serviceWorker?.addEventListener('message', e => {
  const { reminder, kind } = e.data || {};
  if (!reminder) return;
  if (['early', 'late', 'check720', 'check730'].includes(kind)) { if (pref(remKey(kind))) return; pref(remKey(kind), '1'); }
  alarm(); toast(reminder);
});
// When the date changes while the app stays open, load the new day.
setInterval(() => {
  const d = new Date();
  if (dayKey(d) === today) return;
  now = d; today = dayKey(d);
  if (restart) { const again = restart; document.querySelector('.backdrop')?.remove(); reset(); again(); }
}, 30000);

/* ---------- sign in ---------- */
// Which login tab was used, and a message to show after sending someone back.
let loginRole = 'boy', wanted = null, notice = '';
function loginScreen(message) {
  const msg = h('p', { className: 'msg', role: 'alert' }, message || '');
  const password = h('input', { name: 'password', type: 'password', required: true, autocomplete: 'current-password', placeholder: 'Password', ariaLabel: 'Password' });
  const who = h('input', { name: 'who', required: true, autocomplete: 'username' });
  const submit = h('button', { className: 'pri wide grad' });
  const tabs = [['boy', 'Delivery boy'], ['admin', 'Admin']].map(([role, label]) => btn(label, () => { loginRole = role; pick(); }));
  function pick() {
    const admin = loginRole === 'admin';
    tabs.forEach((t, i) => { const on = (i === 1) === admin; t.className = on ? 'on' : ''; t.setAttribute('aria-pressed', on); });
    who.placeholder = who.ariaLabel = admin ? 'Admin email or mobile number' : 'Mobile number or email';
    submit.textContent = admin ? 'Log in as Admin' : 'Log in as Delivery boy';
    msg.textContent = '';
  }
  pick(); msg.textContent = message || '';
  screen('login',
    h('div', { className: 'login-art' }, h('div', { className: 'login-brand' }, wordmark(), h('p', {}, 'Delivery partner app')), video('rider-wave.mp4'), tools()),
    h('form', { className: 'login-form', onsubmit: async e => {
      e.preventDefault(); unlockSound();
      msg.textContent = 'Signing in…'; wanted = loginRole;
      try { await signInWithEmailAndPassword(auth, loginEmail(e.target.elements.who.value.trim()), password.value); }
      catch (err) { wanted = null; msg.textContent = explain(err); }
    } },
      h('h1', {}, 'Welcome Back'),
      h('div', { className: 'seg' }, tabs),
      who, password,
      h('label', { className: 'check' }, h('input', { type: 'checkbox', onchange: e => password.type = e.target.checked ? 'text' : 'password' }), 'Show password'),
      msg, submit));
}

// Never leave the loading screen up for ever: give up after 15 seconds and say why.
const read = ref => Promise.race([getDoc(ref), new Promise((_, no) => setTimeout(() => no({ code: 'unavailable' }), 15000))]);
const NO_DATABASE = 'The database did not answer. In the Firebase console, open Firestore Database and check that a database named (default) exists. Then check your internet and try again.';

onAuthStateChanged(auth, async user => {
  reset();
  document.querySelector('.backdrop')?.remove();
  if (!user) { const text = notice; notice = ''; return loginScreen(text); }
  screen('', skeleton());
  // Each account may always read its own admins record, so a refusal there means the rules.
  let problem;
  try {
    const record = await read(doc(db, 'admins', user.uid));
    if (record.exists()) {
      if (wanted === 'boy') { wanted = null; notice = 'This is an admin account. Use the Admin tab.'; return signOut(auth); }
      wanted = null; return adminApp(record.data(), user);
    }
  } catch (err) {
    problem = err.code === 'permission-denied'
      ? 'Firestore rules are not published. Paste firestore.rules into Firestore Database > Rules and click Publish.'
      : err.code === 'unavailable' ? NO_DATABASE : explain(err);
  }
  if (!problem) {
    const noRecord = `No record found for this account. For an admin, add admins/${user.uid} in Firestore. For a delivery boy, add an active deliveryBoys record with this UID.`;
    try {
      const me = await read(doc(db, 'deliveryBoys', user.uid));
      if (me.exists() && me.data().active) {
        if (wanted === 'admin') { wanted = null; notice = 'This is a delivery boy account. Use the Delivery boy tab.'; return signOut(auth); }
        wanted = null; return boyApp({ id: user.uid, ...me.data() });
      }
      problem = noRecord;
    } catch (err) { problem = err.code === 'permission-denied' ? noRecord : explain(err); }
  }
  {
    screen('', h('div', { className: 'card' },
      h('h1', {}, 'No access yet'),
      h('p', {}, problem),
      h('p', { className: 'mute' }, 'Your User UID: ' + user.uid),
      h('div', { className: 'row' }, btn('Try again', () => location.reload(), 'pri'), btn('Sign out', () => signOut(auth)))));
  }
});

/* ---------- delivery boy ---------- */
function boyApp(me) {
  restart = () => boyApp(me);
  const S = { customers: [], subs: {}, stops: {}, run: null, route: null, settings: {}, tab: 'home', here: null, open: false, warned: new Set(), lastTap: Date.now() };
  const runRef = doc(db, 'runs', today + '_' + me.routeId);

  const stopStatus = c => S.stops[c.id]?.status || 'pending';
  const due = () => S.customers.filter(c => dueToday(c, S.subs[c.id]));
  const pending = () => due().filter(c => stopStatus(c) === 'pending');
  const names = list => list.slice(0, 3).map(c => c.name).join(', ') + (list.length > 3 ? ` and ${list.length - 3} more` : '');
  function warn(title, list) {
    alarm(); notify(`${title} ${names(list)}`);
    dialog('Check all customers', h('p', {}, h('strong', {}, title)),
      list.map(c => h('div', { className: 'card alert' }, h('strong', {}, c.name), h('div', {}, c.address), S.stops[c.id]?.reason && h('div', {}, S.stops[c.id].reason))));
  }
  function mark(c, status, reason = '') {
    unlockSound(); S.lastTap = Date.now();
    save(setDoc(doc(runRef, 'stops', c.id), { status, reason, updatedAt: serverTimestamp() }));
    if (status !== 'delivered') return;
    const rest = pending().filter(x => x.id !== c.id);
    const skipped = rest.filter(x => x.order < c.order && !S.warned.has(x.id));
    if (skipped.length) { skipped.forEach(x => S.warned.add(x.id)); warn('You missed an earlier customer:', skipped); }
    else if (!rest.length && due().every(x => x.id === c.id || stopStatus(x) === 'delivered')) celebrate(due().length);
    else ding();
  }
  const metres = c => {
    if (!S.here || !c.location) return null;
    const r = Math.PI / 180, a = S.here, b = c.location;
    const x = Math.sin((b.latitude - a.latitude) * r / 2) ** 2 + Math.cos(a.latitude * r) * Math.cos(b.latitude * r) * Math.sin((b.longitude - a.longitude) * r / 2) ** 2;
    return 12742000 * Math.asin(Math.sqrt(x));
  };
  function locate() {
    navigator.geolocation?.getCurrentPosition(p => { S.here = p.coords; draw(); },
      () => toast('Location not available. Showing the saved stop order.'), { enableHighAccuracy: true, timeout: 15000 });
  }
  async function start() {
    unlockSound(); S.open = true; S.lastTap = Date.now(); S.tab = 'pending';
    if (!S.run) save(setDoc(runRef, { date: today, routeId: me.routeId, boyId: me.id, startedAt: serverTimestamp() }));
    locate(); draw();
    try { if (window.Notification?.permission === 'default') await Notification.requestPermission(); } catch {}
    registerPush();
  }
  function finish() {
    unlockSound();
    const missed = due().filter(c => stopStatus(c) !== 'delivered');
    if (!missed.length) { celebrate(due().length); return save(updateDoc(runRef, { finishedAt: serverTimestamp() })); }
    warn(`${missed.length} not delivered. Did you check all customers?`, missed);
    document.querySelector('.sheet').append(h('div', { className: 'row' },
      btn('Keep delivering', () => document.querySelector('.backdrop').remove(), 'pri'),
      btn('Finish anyway', () => { document.querySelector('.backdrop').remove(); save(updateDoc(runRef, { finishedAt: serverTimestamp() })); })));
  }
  const go = tab => { S.tab = tab; draw(); window.scrollTo(0, 0); };
  function profileCards() {
    const help = tel(S.settings.helpPhone);
    return [
      h('div', { className: 'card' }, h('h3', {}, me.name), h('div', {}, 'Login: ' + me.phone),
        h('div', {}, 'Route: ' + (S.route?.name || me.routeId)),
        h('div', {}, 'Salary: ₹' + Number(me.salary).toLocaleString('en-IN') + ' per month')),
      h('div', { className: 'card' }, h('h3', {}, 'Help'), h('p', {}, S.settings.helpText || 'Contact your admin for help.'),
        help && h('div', { className: 'row' }, h('a', { className: 'btn pri', href: 'tel:' + help }, 'Call admin'),
          h('a', { className: 'btn', target: '_blank', rel: 'noopener', href: 'https://wa.me/' + (help.replace('+', '').length === 10 ? '91' : '') + help.replace('+', '') }, 'WhatsApp'))),
      h('h3', {}, 'App permissions'), permissionRows(),
      btn('Log out', async () => {
        pushUser = null;
        // Stop reminders reaching this phone after logout.
        await Promise.race([deleteDoc(doc(db, 'pushTokens', me.id)).catch(() => {}), new Promise(r => setTimeout(r, 3000))]);
        signOut(auth);
      }, 'wide danger')];
  }
  const profile = () => dialog('My profile', profileCards());

  function card(c) {
    const s = stopStatus(c), sub = S.subs[c.id], d = metres(c);
    const dest = c.location ? c.location.latitude + ',' + c.location.longitude : encodeURIComponent(c.address);
    const nav = h('a', { className: 'btn', target: '_blank', rel: 'noopener', href: 'https://www.google.com/maps/dir/?api=1&destination=' + dest }, 'Navigate');
    const issue = h('select', { ariaLabel: 'Report an issue for ' + c.name, onchange: e => e.target.value && mark(c, 'issue', e.target.value) },
      h('option', { value: '' }, 'Report issue'), ['Absent','Door locked','Customer refused','Out of stock','Other'].map(t => h('option', {}, t)));
    return h('article', { className: 'card stop ' + s },
      h('div', { className: 'mute' }, `Stop ${c.order}` + (c.addressType === 'flat' || c.building ? `, flat ${c.flat || ''}` : ', individual house')),
      h('h3', {}, c.name), h('div', {}, c.address),
      h('div', { className: 'milk' }, `${sub.quantity} × ${sub.packetMl} ml ${sub.brand} ${sub.milkType || ''}`),
      d !== null && h('div', { className: 'mute' }, d < 1000 ? Math.round(d) + ' m away' : (d / 1000).toFixed(1) + ' km away'),
      c.mobile && h('div', {}, h('a', { href: 'tel:' + c.mobile }, c.mobile)),
      s !== 'pending' && h('strong', {}, s === 'delivered' ? 'Delivered' : 'Issue: ' + S.stops[c.id].reason),
      h('div', { className: 'row' },
        s === 'pending' ? [btn('Mark delivered', () => mark(c, 'delivered'), 'pri wide'), nav, issue]
                        : [btn('Undo', () => mark(c, 'pending')), nav]));
  }

  const loaded = new Set();
  function draw() {
    if (loaded.size < 5) return screen('boy', topbar(initials(me), HEADER, profile), skeleton());
    const list = due().sort((a, b) => a.order - b.order);
    const n = { pending: 0, delivered: 0, issue: 0 }; list.forEach(c => n[stopStatus(c)]++);
    const total = list.length, left = n.pending + n.issue, started = !!S.run, finished = !!S.run?.finishedAt;
    const reached = Math.max(-1, ...list.filter(c => stopStatus(c) === 'delivered').map(c => c.order));
    const skipped = list.filter(c => stopStatus(c) === 'pending' && c.order < reached);
    const state = !total ? 'No stops today' : !left ? 'Completed' : finished ? 'Finished with missed' : started ? 'In progress' : 'Not started';
    const late = started && !finished && n.pending > 0 && S.route?.cutoffTime && now.toTimeString().slice(0, 5) > S.route.cutoffTime;
    const counts = [['delivered', 'Delivered', 'delivered'], ['pending', 'Pending', 'pending'], ['issue', 'Issue', 'pending']]
      .map(([k, label, tab]) => btn([h('b', {}, n[k]), label], () => go(tab)));
    const bar = (v, color) => h('i', { style: `width:${total ? v / total * 100 : 0}%;background:var(${color})` });
    const missed = list.filter(c => stopStatus(c) !== 'delivered');
    // Customer cards, grouped by apartment.
    const cards = shown => {
      const groups = new Map();
      shown.filter(c => c.building).forEach(c => groups.set(c.building, [...(groups.get(c.building) || []), c]));
      const houses = shown.filter(c => !c.building);
      if (houses.length) groups.set('Individual houses', houses);
      return [...groups].map(([name, cs]) => [h('h2', {}, name), cs.map(card)]);
    };
    const none = text => h('div', { className: 'card' }, h('p', {}, text));

    const pages = {
      home: () => [
        banner(`Hello ${me.name.split(' ')[0]}`, !total ? 'No customers are due today.' : `${S.route?.name || me.routeId}: ${total} customers today`,
          total > 0 && !finished && btn(started ? 'Continue route' : 'Start route', start, 'cta')),
        brandBoxes(list.filter(c => stopStatus(c) !== 'issue').map(c => S.subs[c.id]), list.filter(c => stopStatus(c) === 'issue').map(c => S.subs[c.id])),
        h('div', { className: 'card' },
          h('div', { className: 'date' }, fullDate()),
          h('div', { className: 'row between' }, h('h3', {}, (S.route?.name || me.routeId) + ' today'), h('span', { className: 'badge ok' }, state)),
          h('div', { className: 'counts' }, counts),
          h('p', {}, h('strong', {}, !total ? '' : left ? `${left} ${left > 1 ? 'customers still need' : 'customer still needs'} delivery` : 'Every customer has received milk.'))),
        late && h('div', { className: 'card alert' }, `It is past the ${S.route.cutoffTime} cut-off and ${n.pending} stops are pending.`),
        finished && missed.length > 0 && h('div', { className: 'card alert' }, h('h3', {}, 'Missed delivery alert'),
          missed.map(c => h('div', {}, `${c.name}, ${c.address}${S.stops[c.id]?.reason ? ' (' + S.stops[c.id].reason + ')' : ''}`))),],
      pending: () => [
        h('h1', {}, `Pending (${left})`),
        !finished && skipped.length > 0 && h('div', { className: 'card alert' }, h('h3', {}, `Missed customers (${skipped.length})`),
          h('p', { className: 'mute' }, 'You delivered to a later stop. Did you forget these?'),
          skipped.map(c => h('div', { className: 'line row between' },
            h('div', {}, h('strong', {}, c.name), h('div', {}, c.address)),
            btn('Delivered', () => mark(c, 'delivered'), 'pri')))),
        !started ? [none(total ? 'Tap Start route to begin today’s deliveries.' : 'No customers are due today.'), total > 0 && btn('Start route', start, 'pri wide grad')] : [
          !S.here && left > 0 && btn('Show distances', locate, 'wide'),
          left ? cards(missed) : none('Nothing pending. Every customer has received milk.'),
          !finished && total > 0 && btn('Finish route', finish, 'pri wide grad')]],
      delivered: () => [
        h('h1', {}, `Delivered (${n.delivered})`),
        h('div', { className: 'card' }, h('div', {}, h('span', { className: 'big' }, `${n.delivered} / ${total}`), ' delivered'),
          h('div', { className: 'bar' }, bar(n.delivered, '--ok'), bar(n.issue, '--bad'))),
        n.delivered ? cards(list.filter(c => stopStatus(c) === 'delivered')) : none('No deliveries marked yet.')],
      settings: () => [h('h1', {}, 'Settings'), profileCards()],
    };

    const tabs = [['home', 'Home'], ['pending', `Pending (${left})`], ['delivered', `Delivered (${n.delivered})`], ['settings', 'Settings']]
      .map(([k, label]) => btn(label, () => go(k), S.tab === k ? 'on' : ''));
    screen('boy',
      topbar(initials(me), HEADER, profile),
      h('div', { className: 'page' }, pages[S.tab]()),
      h('nav', { className: 'tabs' }, tabs));
  }

  // While the app is open: remind after 5 quiet minutes, and once when the cut-off time passes.
  let cutoffWarned = false;
  // Before the route is started: one reminder 30 minutes early (6:00) and one alarm at the start time (6:30).
  function startReminder() {
    if (S.run || !due().length) return;
    const [hh, mm] = (S.settings.startTime || '06:30').split(':').map(Number), at = new Date();
    const late = at.getHours() * 60 + at.getMinutes() - (hh * 60 + mm);
    if (late < -30 || late > 360) return;
    const kind = late < 0 ? 'early' : 'late';
    if (pref(remKey(kind))) return;
    pref(remKey(kind), '1');
    const ring = alarm;
    if (audio?.state === 'running') ring();
    else document.addEventListener('pointerdown', () => { unlockSound(); setTimeout(ring, 150); }, { once: true });
    dialog('Balaji Milk Delivery', h('p', {}, h('strong', {}, late < 0 ? 'You have to start the Balaji Milk Delivery.' : 'Please tap Start route now.')),
      btn('Start route', () => { document.querySelector('.backdrop').remove(); start(); }, 'pri wide'));
  }
  // At 7:20, and again at 7:30, ring if anyone is still not marked. Nothing rings when all are done.
  function missedCheck() {
    const time = new Date().toTimeString().slice(0, 5);
    const kind = time >= '07:20' && time < '07:30' ? 'check720' : time >= '07:30' && time < '07:40' ? 'check730' : null;
    const rest = pending();
    if (!kind || !rest.length || pref(remKey(kind))) return false;
    pref(remKey(kind), '1'); S.lastTap = Date.now();
    warn(`${rest.length} not marked delivered. Did you miss them?`, rest);
    if (audio?.state !== 'running') document.addEventListener('pointerdown', () => { unlockSound(); setTimeout(alarm, 150); }, { once: true });
    return true;
  }
  timers.push(setInterval(() => {
    if (loaded.size < 5 || missedCheck()) return;
    if (!S.run) return startReminder();
    if (S.run.finishedAt) return;
    const rest = pending(); if (!rest.length) return;
    const passed = S.route?.cutoffTime && new Date().toTimeString().slice(0, 5) > S.route.cutoffTime;
    if (passed && !cutoffWarned) { cutoffWarned = true; S.lastTap = Date.now(); warn(`Cut-off time passed. ${rest.length} still pending:`, rest); }
    else if (Date.now() - S.lastTap > 5 * 60000) { S.lastTap = Date.now(); warn(`Reminder: ${rest.length} customers not yet delivered:`, rest); }
  }, 20000));

  // Help details are optional, so a refusal (old rules) is ignored.
  pushUser = me.id;
  unsubs.push(onSnapshot(doc(db, 'settings', 'app'), x => { S.settings = x.data() || {}; pushKey = S.settings.vapidKey || WEB_PUSH_KEY; registerPush(); draw(); }, () => {}));
  const mine = name => query(collection(db, name), where('routeId', '==', me.routeId));
  draw();
  const got = (key, ref, fn) => listen(ref, s => { fn(s); loaded.add(key); draw(); });
  got('route', doc(db, 'routes', me.routeId), s => { S.route = s.data(); });
  got('customers', mine('customers'), s => { S.customers = rows(s); });
  got('subs', mine('subscriptions'), s => { S.subs = Object.fromEntries(rows(s).map(x => [x.id, x])); });
  got('run', runRef, s => { S.run = s.data() || null; });
  got('stops', collection(runRef, 'stops'), s => { S.stops = Object.fromEntries(rows(s).map(x => [x.id, x])); });
}

/* ---------- admin ---------- */
function adminApp(admin, user) {
  restart = () => adminApp(admin, user);
  const S = { tab: 'today', routes: [], boys: [], customers: [], subs: {}, stops: {}, editC: null, editB: null, routeFor: '', settings: {}, phones: new Set() };
  const body = h('div');
  const tabs = h('div', { className: 'row' });
  const routeName = id => S.routes.find(r => r.id === id)?.name || id;
  const watched = new Set();
  const typing = () => body.contains(document.activeElement) && /INPUT|SELECT/.test(document.activeElement.tagName);
  let stale = false;
  const loaded = new Set();
  // Do not rebuild a form while someone is typing in it.
  const refresh = () => { if (S.tab !== 'today' && body.querySelector('form') && typing()) stale = true; else draw(); };
  body.addEventListener('focusout', () => setTimeout(() => { if (stale && !typing()) draw(); }, 200));

  const routeSelect = value => h('label', {}, 'Route', h('select', { name: 'routeId', required: true },
    S.routes.map(r => h('option', { value: r.id, selected: r.id === value }, r.name || r.id))));
  const data = form => Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, String(v).trim()]));

  function todayView() {
    const all = S.customers.filter(c => dueToday(c, S.subs[c.id]));
    const delivered = all.filter(c => S.stops[c.routeId]?.[c.id]?.status === 'delivered').length;
    return h('div', {}, banner(fullDate(), `${delivered} of ${all.length} customers delivered`, btn('Assign routes', () => go('routes'), 'cta')),
      brandBoxes(all.filter(c => S.stops[c.routeId]?.[c.id]?.status !== 'issue').map(c => S.subs[c.id]), all.filter(c => S.stops[c.routeId]?.[c.id]?.status === 'issue').map(c => S.subs[c.id])),
      h('div', { className: 'grid' }, S.routes.map(r => {
      const list = S.customers.filter(c => c.routeId === r.id && dueToday(c, S.subs[c.id]));
      const st = c => S.stops[r.id]?.[c.id]?.status || 'pending';
      const done = list.filter(c => st(c) === 'delivered').length, issues = list.filter(c => st(c) === 'issue').length;
      return h('div', { className: 'card' }, h('h3', {}, r.name || r.id),
        h('div', { className: 'mute' }, S.boys.filter(b => b.routeId === r.id && b.active).map(b => b.name).join(', ') || 'No delivery boy assigned'),
        h('div', {}, h('span', { className: 'big' }, `${done} / ${list.length}`), ' delivered'),
        h('div', { className: 'mute' }, `${list.length - done - issues} pending, ${issues} with issues`),
        list.filter(c => st(c) !== 'delivered').map(c => h('div', {}, `${c.name}: ${st(c) === 'issue' ? S.stops[r.id][c.id].reason : 'pending'}`)));
    }), !S.routes.length && h('p', {}, 'Add a route first.')));
  }

  function customerView() {
    const c = S.editC, sub = c ? S.subs[c.id] || {} : {};
    const type = c?.addressType || (c && !c.building ? 'house' : 'flat');
    const flatFields = h('div', { className: 'two' }, field('Flat number', 'flat', { value: c?.flat || '' }), field('Apartment name', 'building', { value: c?.building || '' }));
    const houseFields = field('House name or number', 'house', { value: c?.house || '' });
    const showType = t => { flatFields.hidden = t !== 'flat'; houseFields.hidden = t !== 'house'; };
    showType(type);
    const form = h('form', { className: 'card', onsubmit: e => {
      e.preventDefault();
      const d = data(e.target), parts = d.location.split(',').map(x => x.trim()), [lat, lng] = parts.map(Number);
      if (d.location && (parts.length !== 2 || parts.includes('') || !(Math.abs(lat) <= 90) || !(Math.abs(lng) <= 180))) return toast('Enter the location as latitude, longitude, or leave it empty.');
      const flat = d.addressType === 'flat';
      if (flat && (!d.flat || !d.building)) return toast('Enter the flat number and apartment name.');
      if (!flat && !d.house) return toast('Enter the house name or number.');
      const address = [flat ? `Flat ${d.flat}, ${d.building}` : d.house, d.street].filter(Boolean).join(', ');
      const days = DAYS.filter(x => e.target.elements['day' + x].checked);
      if (!days.length) return toast('Choose at least one delivery day.');
      const ref = c ? doc(db, 'customers', c.id) : doc(collection(db, 'customers'));
      const batch = writeBatch(db);
      batch.set(ref, { name: d.name, mobile: d.mobile, address, addressType: d.addressType, flat: flat ? d.flat : '', building: flat ? d.building : '', house: flat ? '' : d.house, street: d.street, location: d.location ? new GeoPoint(lat, lng) : null, routeId: d.routeId, order: Number(d.order), active: c ? c.active : true });
      batch.set(doc(db, 'subscriptions', ref.id), { customerId: ref.id, routeId: d.routeId, brand: d.brand, milkType: d.milkType, packetMl: Number(d.packetMl), quantity: Number(d.quantity), days });
      save(batch.commit()); S.routeFor = d.routeId; S.editC = null; document.activeElement.blur(); toast('Customer saved.'); draw();
    } },
      h('h3', {}, c ? 'Edit customer' : 'Add customer'),
      field('Name', 'name', { required: true, value: c?.name || '' }),
      field('Mobile (optional)', 'mobile', { inputMode: 'numeric', pattern: '[0-9]{10}', value: c?.mobile || '' }),
      h('label', {}, 'Home type', h('select', { name: 'addressType', onchange: e => showType(e.target.value) },
        h('option', { value: 'flat', selected: type === 'flat' }, 'Flat in an apartment'), h('option', { value: 'house', selected: type === 'house' }, 'Individual house'))),
      flatFields, houseFields,
      field('Street / area', 'street', { value: c?.street ?? (c && !c.addressType ? c.address : '') }),
      field('Location: latitude, longitude (optional)', 'location', { placeholder: '17.385044, 78.486671', value: c?.location ? `${c.location.latitude}, ${c.location.longitude}` : '' }),
      btn('Use this device’s location', () => navigator.geolocation.getCurrentPosition(
        p => form.elements.location.value = `${p.coords.latitude.toFixed(6)}, ${p.coords.longitude.toFixed(6)}`,
        () => toast('Could not get the location.'), { enableHighAccuracy: true })),
      routeSelect(c?.routeId || S.routeFor),
      field('Stop number', 'order', { type: 'number', min: 1, required: true, value: c?.order || S.customers.length + 1 }),
      h('label', {}, 'Milk type', h('select', { name: 'milkType' }, MILK_TYPES.map(t => h('option', { value: t, selected: t === (sub.milkType || MILK_TYPES[0]) }, t)))),
      field('Milk brand', 'brand', { required: true, value: sub.brand || '', placeholder: BRANDS.join(', ') }),
      field('Packet size (ml)', 'packetMl', { type: 'number', min: 100, required: true, value: sub.packetMl || 500 }),
      field('Packets per delivery', 'quantity', { type: 'number', min: 1, required: true, value: sub.quantity || 1 }),
      h('div', { className: 'days' }, DAYS.map(x => h('label', {}, h('input', { type: 'checkbox', name: 'day' + x, checked: (sub.days || DAYS).includes(x) }), x))),
      h('button', { className: 'pri wide' }, 'Save customer'),
      c && btn('Cancel', () => { S.editC = null; draw(); }, 'wide'));
    const list = [...S.customers].sort((a, b) => a.routeId.localeCompare(b.routeId) || a.order - b.order).map(x => {
      const s = S.subs[x.id] || {};
      return h('div', { className: 'card' }, h('h3', {}, x.name + (x.active ? '' : ' (stopped)')), h('div', {}, x.address),
        h('div', { className: 'mute' }, `${routeName(x.routeId)}, stop ${x.order}: ${s.quantity || 0} × ${s.packetMl || ''} ml ${s.brand || ''} ${s.milkType || ''}`),
        h('div', { className: 'row' },
          btn('Edit', () => { S.editC = x; draw(); window.scrollTo(0, 0); }),
          btn(x.active ? 'Stop delivery' : 'Restart', () => save(updateDoc(doc(db, 'customers', x.id), { active: !x.active }))),
          btn('Delete', () => { if (confirm(`Permanently delete ${x.name}? This cannot be undone.`)) { const b = writeBatch(db); b.delete(doc(db, 'customers', x.id)); b.delete(doc(db, 'subscriptions', x.id)); save(b.commit()); } })));
    });
    return h('div', { className: 'split' }, form, h('div', {}, list.length ? list : h('p', {}, 'No customers yet.')));
  }

  function boyView() {
    const b = S.editB;
    const form = h('form', { className: 'card', onsubmit: async e => {
      e.preventDefault();
      const d = data(e.target), button = e.target.querySelector('.pri');
      if (!b && !d.phone.includes('@') && !/^[0-9]{10}$/.test(d.phone)) return toast('Enter a 10-digit mobile number or an email.');
      if (!b && !d.uid && d.password.length < 8) return toast('Give a password of at least 8 characters, or an existing UID.');
      button.disabled = true;
      try {
        let uid = b?.id || d.uid;
        if (!uid) {
          // A second app instance creates the login without signing the admin out.
          const temp = initializeApp(config, 'create-' + Date.now());
          try { uid = (await createUserWithEmailAndPassword(getAuth(temp), loginEmail(d.phone), d.password)).user.uid; await signOut(getAuth(temp)); }
          finally { await deleteApp(temp); }
        }
        save(setDoc(doc(db, 'deliveryBoys', uid), { name: d.name, shortName: d.shortName, phone: b?.phone || d.phone, routeId: d.routeId, salary: Number(d.salary), active: b ? b.active : true }));
        S.editB = null; document.activeElement.blur(); toast('Delivery boy saved.'); draw();
      } catch (err) { fail(err); button.disabled = false; }
    } },
      h('h3', {}, b ? 'Edit delivery boy' : 'Add delivery boy'),
      field('Full name', 'name', { required: true, value: b?.name || '' }),
      field('Initials shown on top (like KH)', 'shortName', { required: true, maxLength: 3, value: b?.shortName || '' }),
      field('Login: mobile number or email', 'phone', { required: true, value: b?.phone || '', disabled: !!b }),
      !b && field('New password', 'password', { type: 'password', autocomplete: 'new-password' }),
      !b && field('Or existing User UID (optional)', 'uid'),
      routeSelect(b?.routeId),
      field('Monthly salary (₹)', 'salary', { type: 'number', min: 0, required: true, value: b?.salary ?? '' }),
      h('button', { className: 'pri wide' }, 'Save delivery boy'),
      b && btn('Cancel', () => { S.editB = null; draw(); }, 'wide'));
    // A disabled input is left out of FormData; the saved phone is used when editing.
    const list = S.boys.map(x => h('div', { className: 'card' }, h('h3', {}, x.name + (x.active ? '' : ' (blocked)')),
      h('div', { className: 'mute' }, `${x.phone}, ${routeName(x.routeId)}`),
      h('div', { className: 'mute' }, S.phones.has(x.id) ? 'Phone notifications: on' : 'Phone notifications: off'),
      h('div', { className: 'row' }, btn('Edit', () => { S.editB = x; draw(); }),
        btn(x.active ? 'Block' : 'Allow', () => save(updateDoc(doc(db, 'deliveryBoys', x.id), { active: !x.active }))))));
    return h('div', { className: 'split' }, form, h('div', {}, list));
  }

  function routeView() {
    const form = h('form', { className: 'card', onsubmit: e => {
      e.preventDefault();
      const d = data(e.target), id = d.id.replace(/[^A-Za-z0-9]/g, '');
      if (!id) return toast('Use letters or numbers for the route ID.');
      save(setDoc(doc(db, 'routes', id), { name: d.name, cutoffTime: d.cutoffTime }));
      document.activeElement.blur(); e.target.reset(); toast('Route saved.');
    } },
      h('h3', {}, 'Add or update a route'),
      field('Route ID', 'id', { required: true, placeholder: 'routeA' }),
      field('Name', 'name', { required: true, placeholder: 'Route A' }),
      field('Cut-off time', 'cutoffTime', { type: 'time', required: true }),
      h('button', { className: 'pri wide' }, 'Save route'));
    const assign = (r, id) => {
      const boy = S.boys.find(x => x.id === id); if (!boy) return;
      save(updateDoc(doc(db, 'deliveryBoys', id), { routeId: r.id }));
      document.activeElement.blur(); toast(`${boy.name} now delivers ${r.name || r.id}.`);
    };
    return h('div', { className: 'split' }, form, h('div', {}, S.routes.map(r => {
      const list = S.customers.filter(c => c.routeId === r.id).sort((a, b) => a.order - b.order);
      const here = S.boys.filter(b => b.routeId === r.id && b.active);
      return h('div', { className: 'card' }, h('h3', {}, r.name || r.id), h('div', { className: 'mute' }, `ID ${r.id}, cut-off ${r.cutoffTime || 'not set'}`),
        h('div', {}, 'Delivery boy: ', h('strong', {}, here.map(b => b.name).join(', ') || 'not assigned')),
        h('select', { ariaLabel: 'Assign a delivery boy to ' + (r.name || r.id), onchange: e => assign(r, e.target.value) },
          h('option', { value: '' }, 'Assign delivery boy…'), S.boys.filter(b => b.active && b.routeId !== r.id).map(b => h('option', { value: b.id }, `${b.name} (now ${routeName(b.routeId)})`))),
        list.map(c => { const x = S.subs[c.id] || {}; return h('div', { className: 'line' }, `${c.order}. ${c.name}, ${c.address}: ${x.quantity || 0} × ${x.packetMl || ''} ml ${x.milkType || x.brand || ''}`); }),
        btn('+ Add customer to this route', () => { S.routeFor = r.id; S.editC = null; go('customers'); }, 'wide'));
    })));
  }

  function settingsView() {
    const x = S.settings;
    return h('div', { className: 'split' }, h('form', { className: 'card', onsubmit: e => {
      e.preventDefault();
      save(setDoc(doc(db, 'settings', 'app'), data(e.target))); document.activeElement.blur(); toast('Settings saved.');
    } }, h('h3', {}, 'Help shown to delivery boys'),
      field('Help phone number', 'helpPhone', { value: x.helpPhone || '', inputMode: 'tel' }),
      field('Help message', 'helpText', { value: x.helpText || '', maxLength: 200 }),
      h('h3', {}, 'Reminders'),
      field('Start alarm time (first reminder is 30 minutes earlier)', 'startTime', { type: 'time', required: true, value: x.startTime || '06:30' }),
      field('Web push key (from Firebase Cloud Messaging)', 'vapidKey', { value: x.vapidKey || WEB_PUSH_KEY, autocomplete: 'off' }),
      h('button', { className: 'pri wide' }, 'Save')),
      h('div', {}, h('div', { className: 'card' }, h('h3', {}, admin.name || 'Admin'), h('div', { className: 'mute' }, user.email), btn('Log out', () => signOut(auth), 'danger'))));
  }

  const views = { today: ['Home', todayView], routes: ['Routes', routeView], customers: ['Customers', customerView], boys: ['Delivery boys', boyView], settings: ['Settings', settingsView] };
  function go(k) { S.tab = k; draw(); window.scrollTo(0, 0); }
  function draw() {
    stale = false;
    tabs.replaceChildren(...Object.entries(views).map(([k, [label]]) => btn(label, () => { S.editC = S.editB = null; S.routeFor = ''; go(k); }, S.tab === k ? 'on' : '')));
    body.replaceChildren(loaded.size < 4 ? skeleton() : views[S.tab][1]());
  }
  tabs.className = 'tabs';
  screen('admin', topbar(initials(admin), HEADER, () => go('settings'), 'Admin'), h('div', { className: 'page' }, body), tabs);
  draw();
  unsubs.push(onSnapshot(doc(db, 'settings', 'app'), x => { S.settings = x.data() || {}; refresh(); }, () => {}));
  unsubs.push(onSnapshot(collection(db, 'pushTokens'), s => { S.phones = new Set(rows(s).map(x => x.id)); refresh(); }, () => {}));
  listen(collection(db, 'routes'), s => {
    loaded.add('routes'); S.routes = rows(s);
    S.routes.filter(r => !watched.has(r.id)).forEach(r => {
      watched.add(r.id);
      listen(collection(db, 'runs', today + '_' + r.id, 'stops'), snap => { S.stops[r.id] = Object.fromEntries(rows(snap).map(x => [x.id, x])); refresh(); });
    });
    refresh();
  });
  listen(collection(db, 'deliveryBoys'), s => { loaded.add('boys'); S.boys = rows(s); refresh(); });
  listen(collection(db, 'customers'), s => { loaded.add('customers'); S.customers = rows(s); refresh(); });
  listen(collection(db, 'subscriptions'), s => { loaded.add('subs'); S.subs = Object.fromEntries(rows(s).map(x => [x.id, x])); refresh(); });
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
