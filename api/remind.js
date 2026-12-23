// Called every few minutes by a scheduler. Sends start and pending-customer reminders.
import crypto from 'node:crypto';
import { initializeApp, getApps, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { decide } from './_rules.js';

const TZ = 'Asia/Kolkata';
const digest = v => crypto.createHash('sha256').update(String(v)).digest();
const millis = t => t?.toMillis?.() ?? t ?? 0;

export default async function handler(req, res) {
  const { CRON_SECRET, FIREBASE_SERVICE_ACCOUNT } = process.env;
  if (!CRON_SECRET || !FIREBASE_SERVICE_ACCOUNT) return res.status(500).json({ error: 'Reminders are not set up yet' });
  if (!crypto.timingSafeEqual(digest(req.headers.authorization), digest('Bearer ' + CRON_SECRET))) return res.status(401).json({ error: 'Not allowed' });
  try {
    if (!getApps().length) initializeApp({ credential: cert(JSON.parse(FIREBASE_SERVICE_ACCOUNT)) });
    const db = getFirestore(), now = Date.now(), at = new Date(now);
    const date = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(at);
    const day = new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short' }).format(at);
    const clock = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(at);
    const startTime = (await db.doc('settings/app').get()).data()?.startTime;
    const boys = await db.collection('deliveryBoys').where('active', '==', true).get();
    let sent = 0, failed = 0;
    for (const boy of boys.docs) {
      const token = (await db.doc(`pushTokens/${boy.id}`).get()).data()?.token;
      if (!token) continue;
      const routeId = boy.data().routeId;
      const [customers, subs] = await Promise.all(['customers', 'subscriptions'].map(c => db.collection(c).where('routeId', '==', routeId).get()));
      const days = Object.fromEntries(subs.docs.map(d => [d.id, d.data().days || []]));
      const due = customers.docs.map(d => ({ id: d.id, ...d.data() })).filter(c => c.active && days[c.id]?.includes(day)).sort((a, b) => a.order - b.order);
      const runRef = db.doc(`runs/${date}_${routeId}`), stateRef = db.doc(`reminders/${date}_${boy.id}`);
      const [run, stopDocs, state] = await Promise.all([runRef.get(), runRef.collection('stops').get(), stateRef.get()]);
      const stops = Object.fromEntries(stopDocs.docs.map(d => [d.id, { ...d.data(), updatedAt: millis(d.data().updatedAt) }]));
      const msg = decide({ now, clock, startTime, due, stops, state: state.data() || {},
        run: run.exists ? { startedAt: millis(run.data().startedAt), finishedAt: millis(run.data().finishedAt) } : null });
      if (!msg) continue;
      try {
        await getMessaging().send({ token, data: msg, webpush: { headers: { Urgency: 'high', TTL: '900' } } });
        await stateRef.set({ [msg.kind + 'At']: now, [msg.kind + 'Count']: (state.data()?.[msg.kind + 'Count'] || 0) + 1 }, { merge: true });
        sent++;
      } catch (e) {
        failed++; console.error(boy.id, e.code || e.message);
        if (e.code === 'messaging/registration-token-not-registered') await db.doc(`pushTokens/${boy.id}`).delete();
      }
    }
    res.status(200).json({ time: clock, sent, failed });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Reminder run failed' });
  }
}
