// Kiosk screen: shows the weekly boards, listens for scans, queues popups.
// The same script runs the view-only landscape board (/board/, <body data-view="board">):
// no scanner input, its own read-only feed, a 1920x1080 canvas.
(() => {
  const $ = (id) => document.getElementById(id);
  const VIEW = document.body.dataset.view === 'board';
  const API = VIEW ? '/api/board' : '/api/kiosk';
  const EVENTS = VIEW ? '/api/board/events' : '/api/events';
  const kiosk = $('kiosk');
  const bannerDefault = $('banner').innerHTML;
  let settings = { popupSeconds: 4, glowSeconds: 5, dim: false, rotation: 'none' };

  // ---------- scale (and rotate, if set) the 1080x1920 canvas to the screen ----------
  // rotation 'none': the operating system already shows the screen in portrait.
  // 'cw' / 'ccw': the monitor is turned on its side but the system still runs it in
  // landscape, so the page turns the picture 90° itself.
  function fit() {
    if (VIEW) {
      kiosk.style.transform = `scale(${Math.min(window.innerWidth / 1920, window.innerHeight / 1080)})`;
      return;
    }
    const deg = settings.rotation === 'cw' ? 90 : settings.rotation === 'ccw' ? -90 : 0;
    const s = deg
      ? Math.min(window.innerWidth / 1920, window.innerHeight / 1080)
      : Math.min(window.innerWidth / 1080, window.innerHeight / 1920);
    kiosk.style.transform = `${deg ? `rotate(${deg}deg) ` : ''}scale(${s})`;
  }
  window.addEventListener('resize', fit);
  fit();

  // ---------- rendering ----------
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const flameColor = (n) => (n >= 30 ? '#f5b301' : n >= 14 ? '#a855f7' : n >= 7 ? '#3b82f6' : '#ff7a1a');
  const flame = (n, size) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true"><path fill="${flameColor(n)}" d="M12 1.5c.8 3.6-2.8 5.6-2.8 9.4a2.8 2.8 0 0 0 5.6 0c0-1-.4-1.9-.9-2.8 2.1 1 4.1 3.6 4.1 6.6A6 6 0 0 1 6 14.9C6 9.6 11.7 6.4 12 1.5z"/><path fill="#fff6" d="M12 13.5c1.2 1.1 2 2.2 2 3.4a2 2 0 0 1-4 0c0-1.2.9-2.3 2-3.4z"/></svg>`;
  const MEDALS = ['🥇', '🥈', '🥉'];
  const arrow = (a) => (!a ? '' : a.type === 'new' ? '<span class="pill new">NEW</span>' : `<span class="pill up">▲${a.n}</span>`);

  function renderRows(el, rows) {
    if (!rows.length) {
      el.innerHTML = '<div class="empty">No scans yet this week.<br>Be the first! ⭐</div>';
      return;
    }
    el.innerHTML = rows.map((r) => `
      <div class="row r${r.rank}" data-id="${esc(r.id)}">
        <div class="rank">${r.rank <= 3 ? `<span class="medal">${MEDALS[r.rank - 1]}</span>` : r.rank}</div>
        <div class="name">${esc(r.name)}</div>
        <div class="flame">${r.streak >= 3 ? flame(r.streak, 30) + r.streak : ''}</div>
        <div class="pts">${r.points}</div>
        <div class="arrow">${arrow(r.arrow)}</div>
      </div>`).join('');
  }

  function renderBoard(board) {
    $('week').textContent = board.week.label;
    renderRows($('rows-jr'), board.boards.jr);
    renderRows($('rows-sr'), board.boards.sr);
    $('sKids').textContent = board.stats.kids;
    $('sPrayers').textContent = board.stats.prayers;
    $('sHours').textContent = `${board.stats.hours}h`;
  }

  function applySettings(s) {
    const rotationChanged = s.rotation !== settings.rotation;
    settings = s;
    if (rotationChanged) fit();
    const banner = $('banner');
    if (s.bannerImage) {
      const src = `/media/banner?v=${encodeURIComponent(s.bannerImage)}`;
      if (banner.dataset.src !== src) {
        banner.dataset.src = src;
        banner.classList.add('image');
        banner.innerHTML = `<img src="${src}" alt="">`;
      }
    } else if (banner.dataset.src) {
      delete banner.dataset.src;
      banner.classList.remove('image');
      banner.innerHTML = bannerDefault;
    }
    if (!s.bannerImage) {
      $('bTitle').textContent = s.bannerTitle || '';
      $('bSub').textContent = s.bannerSubtitle || '';
    }
    kiosk.classList.toggle('dimmed', !!s.dim);
    kiosk.style.setProperty('--glow', `${s.glowSeconds}s`);
  }

  async function load() {
    try {
      const r = await fetch(API, { cache: 'no-store' });
      if (!r.ok) throw new Error(r.status);
      const data = await r.json();
      applySettings(data.settings);
      // While a popup is showing, the board is redrawn when the queue finishes.
      if (!busy) renderBoard(data.board); else pendingBoard = data.board;
    } catch {
      setTimeout(load, 5000);
    }
  }

  // ---------- popup queue ----------
  const IDLE = VIEW
    ? '<div class="idle"><span class="qr">📲</span> Scan your QR card at the kiosk</div>'
    : '<div class="idle"><span class="qr">📲</span> Hold your QR card up to the scanner</div>';
  const area = $('popupArea');
  area.innerHTML = IDLE;
  const queue = [];
  let busy = false;
  let pendingBoard = null;

  function confetti() {
    const colors = ['#ffe14d', '#ff4f8b', '#7a5cff', '#fff', '#ff8a3d'];
    for (let i = 0; i < 18; i++) {
      const c = document.createElement('i');
      c.className = 'confetti';
      c.style.left = `${Math.random() * 100}%`;
      c.style.top = `${Math.random() * 30}%`;
      c.style.background = colors[i % colors.length];
      c.style.animationDelay = `${Math.random() * 0.3}s`;
      area.appendChild(c);
    }
  }

  function show(item) {
    busy = true;
    kiosk.classList.add('popping');
    const pop = document.createElement('div');
    let seconds = settings.popupSeconds;

    if (item.kind === 'scan') {
      const p = item.popup;
      renderBoard(item.board);
      document.querySelectorAll(`.row[data-id="${CSS.escape(p.kidId)}"]`).forEach((el) => el.classList.add('glow'));
      pop.className = 'pop';
      pop.innerHTML = `<div class="pn">${esc(p.name)}</div><div class="pp">+${p.points} POINTS</div>
        <div class="pd"><span>${esc(p.prayerLabel)} ✓</span><span>#${p.rank} this week</span>${p.streak >= 3 ? `<span>${flame(p.streak, 30)} ${p.streak} days</span>` : ''}</div>`;
      area.innerHTML = '';
      area.appendChild(pop);
      confetti();
    } else {
      seconds = 3;
      pop.className = `pop ${item.type === 'unknown' ? 'unknown' : 'notice'}`;
      pop.innerHTML = item.type === 'unknown'
        ? '<div class="msg">Card not recognized</div><div class="sub">Please see the admin</div>'
        : '<div class="msg">No prayer window right now</div><div class="sub">Come back at the next prayer time 🙂</div>';
      area.innerHTML = '';
      area.appendChild(pop);
    }

    setTimeout(() => pop.classList.add('out'), seconds * 1000);
    setTimeout(() => {
      area.innerHTML = IDLE;
      busy = false;
      if (queue.length) show(queue.shift());
      else {
        kiosk.classList.remove('popping');
        if (pendingBoard) { renderBoard(pendingBoard); pendingBoard = null; }
      }
    }, seconds * 1000 + 400);
  }

  function enqueue(item) {
    if (busy) queue.push(item); else show(item);
  }

  // ---------- live updates ----------
  const offline = $('offline');
  function connect() {
    const es = new EventSource(EVENTS);
    es.onopen = () => { offline.hidden = true; load(); };
    es.onerror = () => { offline.hidden = false; };
    es.addEventListener('scan', (e) => { const d = JSON.parse(e.data); enqueue({ kind: 'scan', popup: d.popup, board: d.board }); });
    // "Card not recognized" etc. is only for the child standing at the kiosk.
    if (!VIEW) es.addEventListener('notice', (e) => enqueue({ kind: 'notice', type: JSON.parse(e.data).type }));
    es.addEventListener('refresh', load);
    es.addEventListener('tick', load);
  }

  // ---------- scanner input ----------
  // The scanner types the code like a keyboard and presses Enter.
  let buffer = '';
  let lastKey = 0;
  if (!VIEW) document.addEventListener('keydown', (e) => {
    const t = Date.now();
    if (t - lastKey > 1000) buffer = '';
    lastKey = t;
    if (e.key === 'Enter') {
      const code = buffer.trim();
      buffer = '';
      if (code.length >= 3) {
        fetch('/api/scan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) }).catch(() => {});
      }
      e.preventDefault();
    } else if (e.key.length === 1) {
      buffer += e.key;
    }
  });

  load();
  connect();
})();
