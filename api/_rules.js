// Decides which reminder (if any) one delivery boy should get right now.
export const EVERY = 15 * 60000;   // repeat gap
export const minutes = hhmm => { const [h, m] = String(hhmm).split(':').map(Number); return h * 60 + m; };

export function decide({ now, clock, startTime, due, stops, run, state }) {
  const start = minutes(startTime || '06:30'), at = minutes(clock);
  // From 30 minutes before the start time until six hours after it.
  if (!due.length || at < start - 30 || at > start + 360) return null;
  const check = at >= 440 && at < 450 ? 'check720' : at >= 450 && at < 460 ? 'check730' : null;   // 07:20, 07:30
  const unmarked = due.filter(c => !['delivered', 'issue'].includes(stops[c.id]?.status));
  if (check && unmarked.length && !state[check + 'At']) {
    return { kind: check, title: `${unmarked.length} not marked delivered`, body: 'Check for missed customers. Open the app and mark them.' };
  }
  if (!run) {
    if (at < start) return state.earlyAt ? null : { kind: 'early', title: 'Balaji Milk Delivery', body: 'You have to start the Balaji Milk Delivery.' };
    return state.lateAt ? null : { kind: 'late', title: 'Start your delivery route', body: `${due.length} customers are waiting. Open the app and tap Start route.` };
  }
  const pending = due.filter(c => !['delivered', 'issue'].includes(stops[c.id]?.status));
  if (!pending.length) return null;
  const last = Math.max(run.startedAt || 0, ...Object.values(stops).map(s => s.updatedAt || 0));
  if (!run.finishedAt && now - last < EVERY) return null;
  if ((state.pendingCount || 0) >= 8 || now - (state.pendingAt || 0) < EVERY - 60000) return null;
  const names = pending.slice(0, 4).map(c => c.name).join(', ') + (pending.length > 4 ? ` and ${pending.length - 4} more` : '');
  return { kind: 'pending', title: `${pending.length} customer${pending.length > 1 ? 's' : ''} not marked`, body: `Did you deliver to ${names}? Open the app and mark them.` };
}
