// The "no internet" page. Kept apart from app.js so it still works when the app cannot load.
(() => {
  const page = document.getElementById('offline'), retry = document.getElementById('offline-retry');
  // A phone can be on Wi-Fi with no internet, so ask the server. HEAD requests skip the saved copy.
  async function online() {
    if (!navigator.onLine) return false;
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 8000);
    try { await fetch('manifest.webmanifest', { method: 'HEAD', cache: 'no-store', signal: stop.signal }); return true; }
    catch { return false; }
    finally { clearTimeout(timer); }
  }
  let skipped = false;
  async function check() {
    const ok = await online();
    page.hidden = ok || skipped;
    return ok;
  }
  retry.onclick = async () => {
    retry.disabled = true; retry.textContent = 'Checking…';
    if (await check()) location.reload();
    retry.disabled = false; retry.textContent = 'Try again';
  };
  // Deliveries can still be marked from the saved copy; they upload when the internet returns.
  document.getElementById('offline-skip').onclick = () => { skipped = true; page.hidden = true; };
  addEventListener('offline', () => { skipped = false; page.hidden = false; });
  addEventListener('online', check);
  check();
})();
