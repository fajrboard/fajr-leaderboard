// Fajr Stars admin pages.
(() => {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => { t.hidden = true; }, 2500);
  }

  async function api(path, opts = {}) {
    const r = await fetch(`/api/admin${path}`, {
      method: opts.method || 'GET',
      headers: opts.raw ? { 'Content-Type': opts.type } : opts.body ? { 'Content-Type': 'application/json' } : {},
      body: opts.raw || (opts.body ? JSON.stringify(opts.body) : undefined),
    });
    const data = await r.json().catch(() => ({}));
    if (r.status === 401 && !path.startsWith('/login') && !path.startsWith('/pin')) { showAuth(false); throw new Error('signed out'); }
    if (!r.ok) { const e = new Error(data.error || (data.errors || []).join('\n') || 'Something went wrong'); e.data = data; throw e; }
    return data;
  }

  // ---------- sign in ----------
  let setupMode = false;
  function showAuth(needsSetup, canSetup) {
    setupMode = !!needsSetup;
    $('appView').hidden = true;
    $('authView').hidden = false;
    $('pin').value = ''; $('pin2').value = '';
    $('authError').textContent = '';
    if (needsSetup && !canSetup) {
      $('authHint').textContent = 'No PIN is set yet. Set the first PIN on the kiosk PC itself (open this page there).';
      $('authForm').hidden = true;
      return;
    }
    $('authForm').hidden = false;
    $('pin2').hidden = !needsSetup;
    $('pin2').required = !!needsSetup;
    $('authHint').textContent = needsSetup ? 'Create an admin PIN (4–8 digits)' : 'Enter the admin PIN';
    $('authBtn').textContent = needsSetup ? 'Create PIN' : 'Sign in';
    $('pin').focus();
  }

  $('authForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('authError').textContent = '';
    const pin = $('pin').value;
    try {
      if (setupMode) {
        if (pin !== $('pin2').value) { $('authError').textContent = 'The two PINs do not match'; return; }
        await api('/setup', { method: 'POST', body: { pin } });
      } else {
        await api('/login', { method: 'POST', body: { pin } });
      }
      startApp();
    } catch (err) {
      $('authError').textContent = err.message;
      $('pin').value = '';
    }
  });

  // ---------- tabs ----------
  const loaders = {};
  function openTab(name) {
    document.querySelectorAll('[data-panel]').forEach((p) => { p.hidden = p.dataset.panel !== name; });
    document.querySelectorAll('#tabs button').forEach((b) => b.setAttribute('aria-current', b.dataset.tab === name ? 'page' : 'false'));
    try { localStorage.setItem('adminTab', name); } catch {}
    loaders[name]?.().catch((err) => { if (err.message !== 'signed out') toast(err.message); });
  }
  $('tabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) openTab(b.dataset.tab); });

  function startApp() {
    $('authView').hidden = true;
    $('appView').hidden = false;
    let tab = 'prayers';
    try { tab = localStorage.getItem('adminTab') || tab; } catch {}
    openTab(tab);
  }

  // ---------- prayers ----------
  let prayers = [];
  const addMin = (hhmm, m) => {
    if (!/^\d\d:\d\d$/.test(hhmm || '')) return '--:--';
    const [h, mm] = hhmm.split(':').map(Number);
    const t = ((h * 60 + mm + m) % 1440 + 1440) % 1440;
    return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
  };
  function windowText(p) {
    return p.key === 'jumuah'
      ? `Fridays only, replaces Dhuhr. Counts once, whichever Jumu'ah they attend.`
      : `Scans count from ${addMin(p.time, -p.before_min)} to ${addMin(p.time, p.after_min)}`;
  }
  function renderPrayers() {
    $('prayerList').innerHTML = prayers.map((p) => `
      <div class="card prayer ${p.enabled ? '' : 'off'}" data-key="${p.key}">
        <div class="head">
          <span class="name">${esc(p.label)}</span>
          <label class="switch"><input type="checkbox" data-f="enabled" ${p.enabled ? 'checked' : ''}> Counted</label>
        </div>
        <div class="fields">
          ${p.key === 'jumuah'
            ? `<label>Window opens<input type="time" data-f="start_time" value="${esc(p.start_time)}"></label>
               <label>Window closes<input type="time" data-f="end_time" value="${esc(p.end_time)}"></label>`
            : `<label>Prayer time<input type="time" data-f="time" value="${esc(p.time)}"></label>
               <label>Minutes before<input type="number" min="0" max="180" data-f="before_min" value="${p.before_min}"></label>
               <label>Minutes after<input type="number" min="0" max="180" data-f="after_min" value="${p.after_min}"></label>`}
          <label>Points<input type="number" min="0" max="1000" data-f="points" value="${p.points}"></label>
        </div>
        <div class="window">${esc(windowText(p))}</div>
      </div>`).join('');
  }
  $('prayerList').addEventListener('input', (e) => {
    const card = e.target.closest('.prayer');
    const p = prayers.find((x) => x.key === card.dataset.key);
    const f = e.target.dataset.f;
    p[f] = e.target.type === 'checkbox' ? e.target.checked : e.target.type === 'number' ? Number(e.target.value) : e.target.value;
    card.classList.toggle('off', !p.enabled);
    card.querySelector('.window').textContent = windowText(p);
    $('prayersStatus').textContent = '';
  });
  loaders.prayers = async () => { prayers = (await api('/prayers')).prayers; renderPrayers(); };
  $('savePrayers').addEventListener('click', async () => {
    $('prayersErrors').innerHTML = '';
    try {
      prayers = (await api('/prayers', { method: 'PUT', body: { prayers } })).prayers;
      renderPrayers();
      $('prayersStatus').textContent = 'Saved ✓';
    } catch (err) {
      $('prayersErrors').innerHTML = (err.data?.errors || [err.message]).map((m) => `<li>${esc(m)}</li>`).join('');
    }
  });

  // ---------- display ----------
  let display = {};
  function renderBannerPreview() {
    const el = $('bannerPreview');
    el.innerHTML = display.banner_image
      ? `<img src="/media/banner?v=${encodeURIComponent(display.banner_image)}" alt="Banner">`
      : `<div><div class="t">${esc($('bannerTitle').value)}</div><div class="s" dir="ltr">${esc($('bannerSubtitle').value)}</div></div>`;
  }
  function renderDisplay() {
    $('bannerTitle').value = display.banner_title;
    $('bannerSubtitle').value = display.banner_subtitle;
    document.querySelectorAll('input[name="rotation"]').forEach((r) => { r.checked = r.value === display.rotation; });
    $('dimEnabled').checked = display.dim_enabled;
    $('dimStart').value = display.dim_start;
    $('dimEnd').value = display.dim_end;
    $('popupSeconds').value = display.popup_seconds;
    $('removeBanner').hidden = !display.banner_image;
    renderBannerPreview();
  }
  loaders.display = async () => { display = await api('/display'); renderDisplay(); };
  ['bannerTitle', 'bannerSubtitle'].forEach((id) => $(id).addEventListener('input', renderBannerPreview));
  $('saveDisplay').addEventListener('click', async () => {
    $('displayErrors').innerHTML = '';
    $('displayStatus').textContent = '';
    const body = {
      banner_title: $('bannerTitle').value,
      banner_subtitle: $('bannerSubtitle').value,
      rotation: (document.querySelector('input[name="rotation"]:checked') || {}).value || 'none',
      dim_enabled: $('dimEnabled').checked,
      dim_start: $('dimStart').value,
      dim_end: $('dimEnd').value,
      popup_seconds: Number($('popupSeconds').value),
    };
    try {
      display = (await api('/display', { method: 'PUT', body })).display;
      renderDisplay();
      $('displayStatus').textContent = 'Saved ✓';
    } catch (err) {
      $('displayErrors').innerHTML = (err.data?.errors || [err.message]).map((m) => `<li>${esc(m)}</li>`).join('');
    }
  });
  $('bannerFile').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) { toast('Image must be 5 MB or smaller'); return; }
    try {
      display = (await api('/banner', { method: 'POST', raw: file, type: file.type })).display;
      renderDisplay();
      toast('Banner image uploaded ✓');
    } catch (err) { toast(err.message); }
  });
  $('removeBanner').addEventListener('click', async () => {
    try { display = (await api('/banner', { method: 'DELETE' })).display; renderDisplay(); toast('Text banner restored'); } catch (err) { toast(err.message); }
  });

  // ---------- kids ----------
  let kids = [];
  function renderKids() {
    const q = $('kidSearch').value.trim().toLowerCase();
    const list = kids.filter((k) => !q || k.name.toLowerCase().includes(q) || k.id.toLowerCase().includes(q));
    $('kidCount').textContent = `${list.length} of ${kids.length}`;
    $('kidRows').innerHTML = list.length ? list.map((k) => `
      <tr class="${k.active ? '' : 'inactive'}">
        <td><code>${esc(k.id)}</code></td><td>${esc(k.name)}</td><td>${k.age}</td>
        <td>${k.active ? `<span class="pill ${k.group === '12–17' ? 'sr' : 'jr'}">${esc(k.group)}</span>` : '—'}</td>
        <td>${esc(k.status)}</td><td class="num">${k.weekPoints}</td><td class="num">${k.streak ? `🔥 ${k.streak}` : ''}</td>
        <td class="num">${k.totalPrayers}</td><td>${esc(k.lastPrayer)}</td>
      </tr>`).join('') : `<tr><td colspan="9" class="muted">${kids.length ? 'No match' : 'No kids registered yet.'}</td></tr>`;
  }
  loaders.kids = async () => { kids = (await api('/kids')).kids; renderKids(); };
  $('kidSearch').addEventListener('input', renderKids);

  // ---------- history ----------
  async function loadWeek(start) {
    const w = await api(`/weeks/${start}`);
    const top = (rows) => rows.length ? `<ol>${rows.map((r) => `<li><span>${esc(r.name)}</span><span>${r.points}</span></li>`).join('')}</ol>` : '<p class="muted">No scans</p>';
    const keys = w.prayers.map((p) => p.key);
    $('weekView').innerHTML = `
      <div class="totals">
        <div class="total"><div class="v">${w.totals.kids}</div><div class="muted">kids</div></div>
        <div class="total"><div class="v">${w.totals.prayers}</div><div class="muted">prayers</div></div>
        <div class="total"><div class="v">${w.totals.hours}h</div><div class="muted">in the masjid</div></div>
      </div>
      <div class="tops">
        <div class="card"><h3>Top 10 · 11 &amp; under</h3>${top(w.top.jr)}</div>
        <div class="card"><h3>Top 10 · 12–17</h3>${top(w.top.sr)}</div>
      </div>
      <h3>Attendance by kid</h3>
      <div class="table-wrap"><table class="data">
        <thead><tr><th>Name</th><th>Code</th><th>Board</th>${w.prayers.map((p) => `<th class="num">${esc(p.label)}</th>`).join('')}<th class="num">Points</th></tr></thead>
        <tbody>${w.kids.map((k) => `<tr><td>${esc(k.fullName)}</td><td><code>${esc(k.id)}</code></td>
          <td><span class="pill ${k.group}">${k.group === 'jr' ? '11 & under' : '12–17'}</span></td>
          ${keys.map((key) => `<td class="num">${k.counts[key] || ''}</td>`).join('')}<td class="num"><strong>${k.points}</strong></td></tr>`).join('')}</tbody>
      </table></div>`;
  }
  loaders.history = async () => {
    const { weeks } = await api('/weeks');
    if (!weeks.length) { $('weekSelect').hidden = true; $('weekView').innerHTML = '<p class="muted">No scans recorded yet.</p>'; return; }
    $('weekSelect').hidden = false;
    $('weekSelect').innerHTML = weeks.map((w, i) => `<option value="${w.start}">${esc(w.label)}${i === 0 ? ' (latest)' : ''}</option>`).join('');
    await loadWeek(weeks[0].start);
  };
  $('weekSelect').addEventListener('change', (e) => loadWeek(e.target.value).catch((err) => toast(err.message)));

  // ---------- data ----------
  $('restoreFile').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (!confirm(`Replace ALL current data with "${file.name}"?\n\nA copy of the current data is saved on the PC first.`)) return;
    $('restoreStatus').className = 'status';
    $('restoreStatus').textContent = 'Restoring…';
    try {
      await api('/restore', { method: 'POST', raw: file, type: 'application/octet-stream' });
      $('restoreStatus').textContent = 'Restored ✓ Please sign in again.';
      setTimeout(() => init(), 1500);
    } catch (err) {
      $('restoreStatus').className = 'status bad';
      $('restoreStatus').textContent = err.message;
    }
  });

  // ---------- settings ----------
  $('pinForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('pinStatus').className = 'status';
    $('pinStatus').textContent = '';
    if ($('pinNew').value !== $('pinNew2').value) { $('pinStatus').className = 'status bad'; $('pinStatus').textContent = 'New PINs do not match'; return; }
    try {
      await api('/pin', { method: 'PUT', body: { current: $('pinCurrent').value, next: $('pinNew').value } });
      e.target.reset();
      $('pinStatus').textContent = 'PIN changed ✓';
    } catch (err) { $('pinStatus').className = 'status bad'; $('pinStatus').textContent = err.message; }
  });
  $('logout').addEventListener('click', async () => { await api('/logout', { method: 'POST' }).catch(() => {}); init(); });

  // ---------- start ----------
  async function init() {
    const s = await api('/session');
    if (s.signedIn) startApp(); else showAuth(s.needsSetup, s.canSetup);
  }
  init();
})();
