// ── Header scroll effect ──
const header = document.getElementById('header');
window.addEventListener('scroll', () => {
  header.classList.toggle('scrolled', window.scrollY > 20);
}, { passive: true });

// ── Mobile menu ──
const burger = document.getElementById('burger');
const mobileNav = document.getElementById('mobile-nav');
burger.addEventListener('click', () => {
  mobileNav.classList.toggle('open');
});
function closeMobile() {
  mobileNav.classList.remove('open');
}

// ── Toast ──
let toastTimer;
function showToast(msg) {
  let toast = document.getElementById('toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'toast';
    toast.className = 'toast';
    document.body.appendChild(toast);
  }
  toast.textContent = msg;
  clearTimeout(toastTimer);
  toast.classList.add('show');
  toastTimer = setTimeout(() => toast.classList.remove('show'), 2500);
}

// ── Connect via Steam ──
function connectServer(ip) {
  if (!ip) { showToast('IP не настроен'); return; }
  window.location.href = 'steam://connect/' + ip;
}

// ── Copy IP ──
function copyIp(el, ip) {
  if (!ip) { showToast('IP не настроен'); return; }
  navigator.clipboard.writeText(ip).then(() => {
    const orig = el.innerHTML;
    el.innerHTML = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg> Скопировано`;
    setTimeout(() => el.innerHTML = orig, 1600);
  });
}

function favoriteServer(ip) {
  if (!ip) { showToast('IP не настроен'); return; }
  navigator.clipboard.writeText(ip).then(() => {
    showToast('IP скопирован. Добавьте сервер в избранное Steam.');
  }).catch(() => {
    showToast('Не удалось скопировать IP. Попробуйте вручную.');
  });
}

const refreshBtn = document.getElementById('refresh-btn');
const serversGrid = document.getElementById('servers-grid');

if (refreshBtn) {
  refreshBtn.addEventListener('click', refreshServers);
}

if (serversGrid) {
  serversGrid.addEventListener('click', (event) => {
    const target = event.target.closest('[data-action]');
    if (!target) return;
    const action = target.dataset.action;
    const ip = target.dataset.ip;
    if (action === 'copy') {
      copyIp(target, ip);
    } else if (action === 'favorite') {
      favoriteServer(ip);
    }
  });
}

if (mobileNav) {
  mobileNav.addEventListener('click', (event) => {
    if (event.target.closest('[data-close-mobile]')) {
      mobileNav.classList.remove('open');
    }
  });
}

// ── Render server cards ──
function renderServers(servers) {
  const grid = document.getElementById('servers-grid');
  grid.innerHTML = '';

  servers.forEach(srv => {
    const online = srv.status === 'online';
    const pct = srv.maxPlayers > 0 ? Math.round((srv.players / srv.maxPlayers) * 100) : 0;
    const high = pct >= 70;

    const card = document.createElement('div');
    card.className = 'server-card' + (online ? ' online-card' : '');

    card.innerHTML = `
      <div class="server-top">
        <div class="server-name">${escHtml(srv.label)}</div>
        <div class="server-status">
          <div class="status-dot ${online ? 'online' : 'offline'}"></div>
          <span>${online ? 'ONLINE' : 'OFFLINE'}</span>
        </div>
      </div>
      <div class="server-mode">${escHtml(srv.mode)}</div>

      ${online ? `
      <div class="player-bar-wrap">
        <div class="player-bar-label">
          <span>Игроки</span>
          <strong>${srv.players} / ${srv.maxPlayers}</strong>
        </div>
        <div class="player-bar">
          <div class="player-bar-fill ${high ? 'high' : ''}" style="width:${pct}%"></div>
        </div>
      </div>
      ` : `
      <div class="server-stats">
        <div class="stat-row">
          <span class="stat-label">Игроки</span>
          <span class="stat-value">—</span>
        </div>
      </div>
      `}

      ${srv.map ? `
      <div class="stat-row" style="margin-bottom:14px">
        <span class="stat-label">Карта</span>
        <span class="stat-value">${escHtml(srv.map)}</span>
      </div>` : ''}

    

      <button class="btn btn-primary btn-favorite" aria-disabled="true">
        Подключится
      </button>
      <div class="button-note">Кнопка пока не работает — используйте инструкцию ниже для подключения на сервер.</div>
    `;

    grid.appendChild(card);
  });
}

function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// ── Fetch from backend API ──
let refreshing = false;

async function refreshServers() {
  if (refreshing) return;
  refreshing = true;

  const btn = document.getElementById('refresh-btn');
  const info = document.getElementById('refresh-info');
  btn.classList.add('spinning');
  info.textContent = 'Обновление...';

  try {
    const res = await fetch('/api/servers');
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    renderServers(data);
    const now = new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    info.textContent = 'Обновлено в ' + now;
  } catch (e) {
    const info = document.getElementById('refresh-info');
    info.textContent = 'Ошибка загрузки данных';
    console.error('Server fetch error:', e);
  } finally {
    refreshing = false;
    btn.classList.remove('spinning');
  }
}

// Авто-обновление каждые 60 секунд
refreshServers();
setInterval(refreshServers, 60_000);
