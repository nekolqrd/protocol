// Читаем .env вручную, чтобы обойти перехват dotenvx
const fs = require('fs');
const path = require('path');
try {
  const envFile = fs.readFileSync(path.join(__dirname, '.env'), 'utf8');
  for (const line of envFile.split('\n')) {
    const m = line.match(/^\s*([^#=\s][^=]*?)\s*=\s*(.*?)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
} catch (_) { }

const express = require('express');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const cors = require('cors');
const https = require('https');

const app = express();
app.use(express.static(path.join(__dirname, 'public')));
const PORT = process.env.PORT || 3000;
const BATTLEMETRICS_TOKEN = process.env.BATTLEMETRICS_TOKEN || '';

// ── Серверы Squad ──
// ip:port — для кнопки подключения (steam://connect)
// queryPort — реальный A2S порт, который используют BattleMetrics и другие мониторы
const SERVERS = [
  { id: 1, label: 'Protocol #1', mode: 'INVASION', ip: '185.207.214.49', port: 7790, queryPort: 20165 },
  { id: 2, label: 'Protocol #2', mode: 'RAAS / AAS', ip: '185.207.214.49', port: 7794, queryPort: 7794 },
  { id: 3, label: 'Protocol #3', mode: 'RU vs UA', ip: '185.207.214.49', port: 7792, queryPort: 20365 },
  { id: 4, label: 'Protocol #4', mode: 'SUPERMOD', ip: '185.207.214.49', port: 7793, queryPort: 20465 },
];

// ── Безопасность ──
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", "data:"],
      connectSrc: ["'self'"],
      fontSrc: ["'self'"],
      objectSrc: ["'none'"],
      frameAncestors: ["'none'"],
    }
  },
  crossOriginEmbedderPolicy: false,
}));
app.use(cors({ origin: false }));
app.disable('x-powered-by');

const apiLimiter = rateLimit({
  windowMs: 60_000, max: 60,
  standardHeaders: true, legacyHeaders: false,
  message: { error: 'Слишком много запросов. Попробуйте позже.' },
});
const staticLimiter = rateLimit({
  windowMs: 60_000, max: 200,
  standardHeaders: true, legacyHeaders: false,
});

// ── Кэш ──
let cache = { data: null, ts: 0 };
const CACHE_TTL = 30_000;

// Простой https.get с таймаутом и опциональным токеном BattleMetrics
function httpsGet(url, timeoutMs = 8000, useAuth = true) {
  const headers = {
    'User-Agent': 'protocol-website/1.0',
    'Accept': 'application/json',
  };
  if (useAuth && BATTLEMETRICS_TOKEN) {
    headers.Authorization = `Bearer ${BATTLEMETRICS_TOKEN}`;
  }

  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers }, (res) => {
      let body = '';
      res.on('data', c => body += c);
      res.on('end', () => {
        if (res.statusCode === 401 && useAuth && BATTLEMETRICS_TOKEN) {
          console.log('BM auth failed, retrying without token');
          return resolve(httpsGet(url, timeoutMs, false));
        }
        if (res.statusCode !== 200) return reject(new Error('HTTP ' + res.statusCode));
        try { resolve(JSON.parse(body)); } catch (e) { reject(e); }
      });
    });
    req.setTimeout(timeoutMs, () => { req.destroy(); reject(new Error('timeout')); });
    req.on('error', reject);
  });
}

// BattleMetrics — бесплатный публичный API, не требует ключа
// Ищем по IP и queryPort (не по gamePort — он не совпадает в BM)
async function fetchBattleMetrics(srv) {
  const url = `https://api.battlemetrics.com/servers?filter[game]=squad&filter[search]=${srv.ip}&page[size]=50`;
  console.log('BM query', srv.label, srv.ip, srv.port, 'queryPort=', srv.queryPort);
  const json = await httpsGet(url, 8000, false);
  console.log('BM response count', (json.data || []).length, 'for', srv.label);
  const match = (json.data || []).find(s => {
    const a = s.attributes;
    const actualPorts = [a.port, a.portQuery, a.details?.port].filter(Boolean).map(String);
    const expectedPorts = [srv.port, srv.queryPort].filter(Boolean).map(String);
    const matchResult = a.ip === srv.ip && expectedPorts.some(p => actualPorts.includes(p));
    if (!matchResult) {
      console.log('BM candidate', a.name, a.ip, 'port', a.port, 'portQuery', a.portQuery, 'details.port', a.details?.port, 'status', a.status, 'match?', matchResult);
    }
    return matchResult;
  });
  if (!match) {
    console.log('BM no match for', srv.label, srv.ip, srv.port, 'queryPort=', srv.queryPort);
    throw new Error('server not found in BM');
  }
  const a = match.attributes;
  return {
    id: srv.id,
    label: srv.label,
    mode: srv.mode,
    ip: `${srv.ip}:${srv.port}`,
    status: a.status === 'online' ? 'online' : 'offline',
    players: a.players ?? 0,
    maxPlayers: a.maxPlayers ?? 0,
    map: a.details?.map || null,
  };
}

app.get('/api/servers', apiLimiter, async (req, res) => {
  try {
    if (cache.data && Date.now() - cache.ts < CACHE_TTL) {
      return res.json(cache.data);
    }

    const results = await Promise.allSettled(SERVERS.map(fetchBattleMetrics));

    const data = results.map((r, i) => {
      if (r.status === 'fulfilled') return r.value;
      console.log('BM fetch failed for', SERVERS[i].label, 'error:', r.reason && (r.reason.message || r.reason));
      // fallback при ошибке: отдаём ip + offline
      return {
        id: SERVERS[i].id,
        label: SERVERS[i].label,
        mode: SERVERS[i].mode,
        ip: `${SERVERS[i].ip}:${SERVERS[i].port}`,
        status: 'offline',
        players: 0,
        maxPlayers: 0,
      };
    });

    cache = { data, ts: Date.now() };
    res.json(data);
  } catch (err) {
    console.error('API error:', err.message);
    res.status(500).json({ error: 'Ошибка получения данных серверов' });
  }
});

// ── Статика ──
app.use(staticLimiter, express.static(path.join(__dirname, 'public'), {
  etag: true,
  lastModified: true,
  setHeaders(res) {
    res.setHeader('Cache-Control', 'public, max-age=3600');
  }
}));

app.use((req, res) => {
  res.status(404).sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Protocol server running on http://localhost:${PORT}`);
});
