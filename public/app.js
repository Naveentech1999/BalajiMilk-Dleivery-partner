import { initializeApp, deleteApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged, createUserWithEmailAndPassword } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { initializeFirestore, persistentLocalCache, collection, doc, getDoc, setDoc, updateDoc, onSnapshot, query, where, writeBatch, serverTimestamp, GeoPoint } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// Web config is public by design. Access is controlled by firestore.rules.
const config = {
  apiKey: "AIzaSyBxwoFmtcXLsjBLGstRRXCqiX1SNK3SVZs",
  authDomain: "bd-deliverypartner.firebaseapp.com",
  projectId: "bd-deliverypartner",
  appId: "1:621000106709:web:f465f77433b2ee1ba8785c"
};
const app = initializeApp(config), auth = getAuth(app);
const db = initializeFirestore(app, { localCache: persistentLocalCache() });

const DAYS = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const now = new Date();
const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map(n => String(n).padStart(2, '0')).join('-');
const root = document.getElementById('root');
let unsubs = [], toastTimer;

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
function reset() { unsubs.forEach(f => f()); unsubs = []; }
function screen(narrow, ...kids) { root.className = narrow ? 'narrow' : ''; root.replaceChildren(...clean(kids)); }
const dueToday = (c, sub) => c.active && sub && (sub.days || []).includes(DAYS[now.getDay()]);

/* ---------- sign in ---------- */
function loginScreen(message) {
  const msg = h('p', { className: 'msg', role: 'alert' }, message || '');
  screen(true, h('form', { className: 'card', onsubmit: async e => {
    e.preventDefault();
    const f = e.target.elements, id = f.who.value.trim();
    msg.textContent = 'Signing in…';
    try { await signInWithEmailAndPassword(auth, id.includes('@') ? id : id + '@balaji.app', f.password.value); }
    catch (err) { msg.textContent = explain(err); }
  } },
    h('h1', {}, 'Balaji Milk Delivery'),
    field('Mobile number (admin: email)', 'who', { required: true, autocomplete: 'username' }),
    field('Password', 'password', { type: 'password', required: true, autocomplete: 'current-password' }),
    msg, h('button', { className: 'pri wide' }, 'Sign in')));
}

onAuthStateChanged(auth, async user => {
  reset();
  if (!user) return loginScreen();
  screen(true, h('p', { className: 'msg' }, 'Loading your account…'));
  // Each account may always read its own admins record, so a refusal there means the rules.
  let problem;
  try {
    if ((await getDoc(doc(db, 'admins', user.uid))).exists()) return adminApp();
  } catch (err) {
    problem = err.code === 'permission-denied'
      ? 'Firestore rules are not published. Paste firestore.rules into Firestore Database > Rules and click Publish.'
      : explain(err);
  }
  if (!problem) {
    const noRecord = `No record found for this account. For an admin, add admins/${user.uid} in Firestore. For a delivery boy, add an active deliveryBoys record with this UID.`;
    try {
      const me = await getDoc(doc(db, 'deliveryBoys', user.uid));
      if (me.exists() && me.data().active) return boyApp({ id: user.uid, ...me.data() });
      problem = noRecord;
    } catch (err) { problem = err.code === 'permission-denied' ? noRecord : explain(err); }
  }
  {
    screen(true, h('div', { className: 'card' },
      h('h1', {}, 'No access yet'),
      h('p', {}, problem),
      h('p', { className: 'mute' }, 'Your User UID: ' + user.uid),
      btn('Sign out', () => signOut(auth), 'pri')));
  }
});

/* ---------- delivery boy ---------- */
function boyApp(me) {
  const S = { customers: [], subs: {}, stops: {}, run: null, route: null, filter: 'all', profile: false, here: null, review: false };
  const runRef = doc(db, 'runs', today + '_' + me.routeId);

  const stopStatus = c => S.stops[c.id]?.status || 'pending';
  const mark = (c, status, reason = '') => save(setDoc(doc(runRef, 'stops', c.id), { status, reason, updatedAt: serverTimestamp() }));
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
  function start() {
    if (!S.run) save(setDoc(runRef, { date: today, routeId: me.routeId, boyId: me.id, startedAt: serverTimestamp() }));
    locate();
  }

  function card(c) {
    const s = stopStatus(c), sub = S.subs[c.id], d = metres(c);
    const dest = c.location ? c.location.latitude + ',' + c.location.longitude : encodeURIComponent(c.address);
    const nav = h('a', { className: 'btn', target: '_blank', rel: 'noopener', href: 'https://www.google.com/maps/dir/?api=1&destination=' + dest }, 'Navigate');
    const issue = h('select', { ariaLabel: 'Report an issue for ' + c.name, onchange: e => e.target.value && mark(c, 'issue', e.target.value) },
      h('option', { value: '' }, 'Report issue'), ['Door locked','Customer refused','Out of stock','Other'].map(t => h('option', {}, t)));
    return h('article', { className: 'card stop ' + s },
      h('h3', {}, c.name), h('div', {}, c.address),
      h('div', {}, `${sub.quantity} × ${sub.packetMl} ml ${sub.brand}`),
      d !== null && h('div', { className: 'mute' }, d < 1000 ? Math.round(d) + ' m away' : (d / 1000).toFixed(1) + ' km away'),
      c.mobile && h('div', {}, h('a', { href: 'tel:' + c.mobile }, c.mobile)),
      s !== 'pending' && h('strong', {}, s === 'delivered' ? 'Delivered' : 'Issue: ' + S.stops[c.id].reason),
      h('div', { className: 'row' },
        s === 'pending' ? [btn('Mark delivered', () => mark(c, 'delivered'), 'pri'), nav, issue]
                        : [btn('Undo', () => mark(c, 'pending')), nav]));
  }

  function draw() {
    const list = S.customers.filter(c => dueToday(c, S.subs[c.id])).sort((a, b) => (metres(a) ?? a.order) - (metres(b) ?? b.order));
    const n = { pending: 0, delivered: 0, issue: 0 }; list.forEach(c => n[stopStatus(c)]++);
    const total = list.length, left = n.pending + n.issue, started = !!S.run, finished = !!S.run?.finishedAt;
    const state = !total ? 'No stops today' : !left ? 'Completed' : finished ? 'Finished with missed' : started ? 'In progress' : 'Not started';
    const late = started && !finished && n.pending > 0 && S.route?.cutoffTime && now.toTimeString().slice(0, 5) > S.route.cutoffTime;
    const count = (key, label) => btn([], () => { S.filter = S.filter === key ? 'all' : key; draw(); }, S.filter === key ? 'pri' : '');
    const counts = ['delivered','pending','issue'].map(k => { const b = count(k); b.replaceChildren(h('b', {}, n[k]), k[0].toUpperCase() + k.slice(1)); return b; });
    const bar = (v, color) => h('i', { style: `width:${total ? v / total * 100 : 0}%;background:var(${color})` });
    const shown = list.filter(c => S.filter === 'all' || stopStatus(c) === S.filter);
    const groups = new Map();
    shown.filter(c => c.building).forEach(c => groups.set(c.building, [...(groups.get(c.building) || []), c]));
    const houses = shown.filter(c => !c.building);
    if (houses.length) groups.set('Individual houses', houses);
    const missed = list.filter(c => stopStatus(c) !== 'delivered');

    screen(true,
      h('div', { className: 'row between' },
        h('div', {}, h('h1', {}, 'Balaji Milk Delivery'), h('div', { className: 'mute' }, (S.route?.name || me.routeId) + ', ' + now.toDateString())),
        btn(me.shortName || me.name[0], () => { S.profile = !S.profile; draw(); }, 'avatar')),
      !!S.profile && h('div', { className: 'card' }, h('h3', {}, me.name), h('div', {}, 'Mobile: ' + me.phone),
        h('div', {}, 'Route: ' + (S.route?.name || me.routeId)), h('div', {}, 'Salary: ₹' + Number(me.salary).toLocaleString('en-IN')),
        h('div', { className: 'mute' }, 'Help: coming later'), btn('Sign out', () => signOut(auth))),
      h('div', { className: 'card' },
        h('div', { className: 'row between' }, h('h3', {}, 'Today’s route progress'), h('strong', {}, state)),
        h('div', {}, h('span', { className: 'big' }, `${n.delivered} / ${total}`), ' delivered'),
        h('div', { className: 'bar' }, bar(n.delivered, '--ok'), bar(n.issue, '--bad')),
        h('div', { className: 'counts' }, counts),
        h('p', {}, h('strong', {}, !total ? 'No customers are due today.' : left ? `${left} ${left > 1 ? 'customers still need' : 'customer still needs'} delivery` : 'Every customer has received milk.'))),
      late && h('div', { className: 'card alert' }, `It is past the ${S.route.cutoffTime} cut-off and ${n.pending} stops are pending.`),
      (finished || S.review) && missed.length > 0 && h('div', { className: 'card alert' }, h('h3', {}, 'Missed delivery alert'),
        missed.map(c => h('div', {}, `${c.name}, ${c.address}${S.stops[c.id]?.reason ? ' (' + S.stops[c.id].reason + ')' : ''}`)),
        !finished && h('div', { className: 'row' },
          btn('Close route anyway', () => { S.review = false; save(updateDoc(runRef, { finishedAt: serverTimestamp() })); }, 'pri'),
          btn('Keep delivering', () => { S.review = false; draw(); }))),
      total > 0 && !started && btn('Start route', start, 'pri wide'),
      started && !S.here && btn('Sort by nearest', locate, 'wide'),
      started && [...groups].map(([name, cs]) => [h('h2', {}, name), cs.map(card)]),
      started && !finished && total > 0 && btn('Finish route', () => {
        if (missed.length) { S.review = true; draw(); window.scrollTo(0, 0); }
        else save(updateDoc(runRef, { finishedAt: serverTimestamp() }));
      }, 'wide'));
  }

  const mine = name => query(collection(db, name), where('routeId', '==', me.routeId));
  listen(doc(db, 'routes', me.routeId), s => { S.route = s.data(); draw(); });
  listen(mine('customers'), s => { S.customers = rows(s); draw(); });
  listen(mine('subscriptions'), s => { S.subs = Object.fromEntries(rows(s).map(x => [x.id, x])); draw(); });
  listen(runRef, s => { S.run = s.data() || null; draw(); });
  listen(collection(runRef, 'stops'), s => { S.stops = Object.fromEntries(rows(s).map(x => [x.id, x])); draw(); });
}

/* ---------- admin ---------- */
function adminApp() {
  const S = { tab: 'today', routes: [], boys: [], customers: [], subs: {}, stops: {}, editC: null, editB: null };
  const body = h('div');
  const tabs = h('div', { className: 'row' });
  const routeName = id => S.routes.find(r => r.id === id)?.name || id;
  const watched = new Set();
  const typing = () => body.contains(document.activeElement) && /INPUT|SELECT/.test(document.activeElement.tagName);
  let stale = false;
  // Do not rebuild a form while someone is typing in it.
  const refresh = () => { if (S.tab !== 'today' && body.querySelector('form') && typing()) stale = true; else draw(); };
  body.addEventListener('focusout', () => setTimeout(() => { if (stale && !typing()) draw(); }, 200));

  const routeSelect = value => h('label', {}, 'Route', h('select', { name: 'routeId', required: true },
    S.routes.map(r => h('option', { value: r.id, selected: r.id === value }, r.name || r.id))));
  const data = form => Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, String(v).trim()]));

  function todayView() {
    return h('div', { className: 'grid' }, S.routes.map(r => {
      const list = S.customers.filter(c => c.routeId === r.id && dueToday(c, S.subs[c.id]));
      const st = c => S.stops[r.id]?.[c.id]?.status || 'pending';
      const done = list.filter(c => st(c) === 'delivered').length, issues = list.filter(c => st(c) === 'issue').length;
      return h('div', { className: 'card' }, h('h3', {}, r.name || r.id),
        h('div', {}, h('span', { className: 'big' }, `${done} / ${list.length}`), ' delivered'),
        h('div', { className: 'mute' }, `${list.length - done - issues} pending, ${issues} with issues`),
        list.filter(c => st(c) !== 'delivered').map(c => h('div', {}, `${c.name}: ${st(c) === 'issue' ? S.stops[r.id][c.id].reason : 'pending'}`)));
    }), !S.routes.length && h('p', {}, 'Add a route first.'));
  }

  function customerView() {
    const c = S.editC, sub = c ? S.subs[c.id] || {} : {};
    const form = h('form', { className: 'card', onsubmit: e => {
      e.preventDefault();
      const d = data(e.target), parts = d.location.split(',').map(x => x.trim()), [lat, lng] = parts.map(Number);
      if (parts.length !== 2 || parts.includes('') || !(Math.abs(lat) <= 90) || !(Math.abs(lng) <= 180)) return toast('Enter the location as latitude, longitude.');
      const days = DAYS.filter(x => e.target.elements['day' + x].checked);
      if (!days.length) return toast('Choose at least one delivery day.');
      const ref = c ? doc(db, 'customers', c.id) : doc(collection(db, 'customers'));
      const batch = writeBatch(db);
      batch.set(ref, { name: d.name, mobile: d.mobile, address: d.address, building: d.building, location: new GeoPoint(lat, lng), routeId: d.routeId, order: Number(d.order), active: c ? c.active : true });
      batch.set(doc(db, 'subscriptions', ref.id), { customerId: ref.id, routeId: d.routeId, brand: d.brand, packetMl: Number(d.packetMl), quantity: Number(d.quantity), days });
      save(batch.commit()); S.editC = null; document.activeElement.blur(); toast('Customer saved.'); draw();
    } },
      h('h3', {}, c ? 'Edit customer' : 'Add customer'),
      field('Name', 'name', { required: true, value: c?.name || '' }),
      field('Mobile (optional)', 'mobile', { inputMode: 'numeric', pattern: '[0-9]{10}', value: c?.mobile || '' }),
      field('Address', 'address', { required: true, value: c?.address || '' }),
      field('Apartment name (empty for a house)', 'building', { value: c?.building || '' }),
      field('Location: latitude, longitude', 'location', { required: true, placeholder: '17.385044, 78.486671', value: c?.location ? `${c.location.latitude}, ${c.location.longitude}` : '' }),
      btn('Use this device’s location', () => navigator.geolocation.getCurrentPosition(
        p => form.elements.location.value = `${p.coords.latitude.toFixed(6)}, ${p.coords.longitude.toFixed(6)}`,
        () => toast('Could not get the location.'), { enableHighAccuracy: true })),
      routeSelect(c?.routeId),
      field('Stop number', 'order', { type: 'number', min: 1, required: true, value: c?.order || S.customers.length + 1 }),
      field('Milk brand', 'brand', { required: true, value: sub.brand || '' }),
      field('Packet size (ml)', 'packetMl', { type: 'number', min: 100, required: true, value: sub.packetMl || 500 }),
      field('Packets per delivery', 'quantity', { type: 'number', min: 1, required: true, value: sub.quantity || 1 }),
      h('div', { className: 'days' }, DAYS.map(x => h('label', {}, h('input', { type: 'checkbox', name: 'day' + x, checked: (sub.days || DAYS).includes(x) }), x))),
      h('button', { className: 'pri wide' }, 'Save customer'),
      c && btn('Cancel', () => { S.editC = null; draw(); }, 'wide'));
    const list = [...S.customers].sort((a, b) => a.routeId.localeCompare(b.routeId) || a.order - b.order).map(x => {
      const s = S.subs[x.id] || {};
      return h('div', { className: 'card' }, h('h3', {}, x.name + (x.active ? '' : ' (stopped)')), h('div', {}, x.address),
        h('div', { className: 'mute' }, `${routeName(x.routeId)}, stop ${x.order}: ${s.quantity || 0} × ${s.packetMl || ''} ml ${s.brand || ''}`),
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
      if (!b && !d.uid && d.password.length < 8) return toast('Give a password of at least 8 characters, or an existing UID.');
      button.disabled = true;
      try {
        let uid = b?.id || d.uid;
        if (!uid) {
          // A second app instance creates the login without signing the admin out.
          const temp = initializeApp(config, 'create-' + Date.now());
          try { uid = (await createUserWithEmailAndPassword(getAuth(temp), d.phone + '@balaji.app', d.password)).user.uid; await signOut(getAuth(temp)); }
          finally { await deleteApp(temp); }
        }
        save(setDoc(doc(db, 'deliveryBoys', uid), { name: d.name, shortName: d.shortName, phone: b?.phone || d.phone, routeId: d.routeId, salary: Number(d.salary), active: b ? b.active : true }));
        S.editB = null; document.activeElement.blur(); toast('Delivery boy saved.'); draw();
      } catch (err) { fail(err); button.disabled = false; }
    } },
      h('h3', {}, b ? 'Edit delivery boy' : 'Add delivery boy'),
      field('Full name', 'name', { required: true, value: b?.name || '' }),
      field('Short name', 'shortName', { required: true, maxLength: 3, value: b?.shortName || '' }),
      field('Mobile number', 'phone', { required: true, pattern: '[0-9]{10}', inputMode: 'numeric', value: b?.phone || '', disabled: !!b }),
      !b && field('New password', 'password', { type: 'password', autocomplete: 'new-password' }),
      !b && field('Or existing User UID (optional)', 'uid'),
      routeSelect(b?.routeId),
      field('Monthly salary (₹)', 'salary', { type: 'number', min: 0, required: true, value: b?.salary ?? '' }),
      h('button', { className: 'pri wide' }, 'Save delivery boy'),
      b && btn('Cancel', () => { S.editB = null; draw(); }, 'wide'));
    // A disabled input is left out of FormData; the saved phone is used when editing.
    const list = S.boys.map(x => h('div', { className: 'card' }, h('h3', {}, x.name + (x.active ? '' : ' (blocked)')),
      h('div', { className: 'mute' }, `${x.phone}, ${routeName(x.routeId)}`),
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
    return h('div', { className: 'split' }, form, h('div', {}, S.routes.map(r => h('div', { className: 'card' }, h('h3', {}, r.name || r.id), h('div', { className: 'mute' }, `ID ${r.id}, cut-off ${r.cutoffTime || 'not set'}`)))));
  }

  const views = { today: ['Today', todayView], customers: ['Customers', customerView], boys: ['Delivery boys', boyView], routes: ['Routes', routeView] };
  function draw() {
    stale = false;
    tabs.replaceChildren(...Object.entries(views).map(([k, [label]]) => btn(label, () => { S.tab = k; S.editC = S.editB = null; draw(); }, S.tab === k ? 'pri' : '')));
    body.replaceChildren(views[S.tab][1]());
  }
  screen(false, h('div', { className: 'row between' }, h('h1', {}, 'Balaji Milk admin'), btn('Sign out', () => signOut(auth))), tabs, h('br'), body);
  draw();
  listen(collection(db, 'routes'), s => {
    S.routes = rows(s);
    S.routes.filter(r => !watched.has(r.id)).forEach(r => {
      watched.add(r.id);
      listen(collection(db, 'runs', today + '_' + r.id, 'stops'), snap => { S.stops[r.id] = Object.fromEntries(rows(snap).map(x => [x.id, x])); refresh(); });
    });
    refresh();
  });
  listen(collection(db, 'deliveryBoys'), s => { S.boys = rows(s); refresh(); });
  listen(collection(db, 'customers'), s => { S.customers = rows(s); refresh(); });
  listen(collection(db, 'subscriptions'), s => { S.subs = Object.fromEntries(rows(s).map(x => [x.id, x])); refresh(); });
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
