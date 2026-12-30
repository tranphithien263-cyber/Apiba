// ============================================================
//  THIÊN TRẦN VIP | TikTok Live API
//  Endpoint: POST /api/scan  { keywords: [...] }
//  Trả về: { lives: [ {id, username, title, viewers, treasure, collected, url, thumbnail} ] }
// ============================================================
const express = require('express');
const cors = require('cors');
const axios = require('axios');

const app = express();
app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 3000;

// ===== CACHE =====
const cache = new Map();
const CACHE_TTL = 60 * 1000;

// ===== UA GIẢ TRÌNH DUYỆT =====
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

// ===== HEADER GIẢ LẬP =====
const BASE_HEADERS = {
  'User-Agent': UA,
  'Accept': 'application/json, text/plain, */*',
  'Accept-Language': 'vi-VN,vi;q=0.9,en;q=0.8',
  'Referer': 'https://www.tiktok.com/',
  'Origin': 'https://www.tiktok.com',
};

// ===== HÀM CHUẨN HOÁ LIVE ITEM =====
function normalizeLive(item, keyword) {
  const info = item?.live || item?.item || item?.user || item;
  const user = info?.user || info?.author || info;
  const stats = info?.stats || item?.stats || {};

  const uid = user?.uid || user?.id || user?.uniqueId || info?.uid;
  const uniqueId = user?.uniqueId || info?.uniqueId || user?.nickname;
  if (!uid && !uniqueId) return null;

  const title = info?.title || info?.desc || item?.title || '';
  const viewers = stats?.userCount || info?.viewers || info?.viewerCount || 0;
  const likes = stats?.likeCount || 0;

  // Đoán rương dựa vào title
  let treasure = 'Rương xu';
  const tl = title.toLowerCase();
  if (tl.includes('free fire') || tl.includes('ff')) treasure = 'Rương FF';
  else if (tl.includes('quà')) treasure = 'Rương quà';
  else if (tl.includes('xu') || tl.includes('coin')) treasure = 'Rương xu';

  return {
    id: String(uid || uniqueId),
    username: uniqueId || String(uid),
    title: title || 'Live TikTok',
    viewers: viewers,
    treasure: treasure,
    collected: likes,
    keyword: keyword,
    url: uniqueId
      ? `https://www.tiktok.com/@${uniqueId}/live`
      : `https://www.tiktok.com/live/${uid}`,
    thumbnail: user?.avatarLarger || user?.avatarMedium || '',
  };
}

// ===== SCRAPE LIVE THEO KEYWORD =====
async function scrapeLiveByKeyword(keyword) {
  const found = new Map();

  // ===== NGUỒN 1: SEARCH API =====
  try {
    const url = `https://www.tiktok.com/api/search/general/full/?keyword=${encodeURIComponent(keyword)}&count=30&offset=0&search_source=normal_search`;

    const res = await axios.get(url, {
      headers: BASE_HEADERS,
      timeout: 15000,
      validateStatus: () => true,
    });

    if (res.status === 200 && res.data?.data) {
      for (const item of res.data.data) {
        const live = normalizeLive(item, keyword);
        if (live) found.set(live.id, live);
      }
    } else {
      console.log(`[search] kw="${keyword}" status=${res.status}`);
    }
  } catch (e) {
    console.log(`[search err] ${e.message}`);
  }

  // ===== NGUỒN 2: LIVE FEED API =====
  try {
    const res2 = await axios.post('https://www.tiktok.com/api-live/feed/', {
      count: 30,
      offset: 0,
      live_source: 1,
    }, {
      headers: { ...BASE_HEADERS, 'Content-Type': 'application/json' },
      timeout: 15000,
      validateStatus: () => true,
    });

    if (res2.status === 200 && res2.data?.data?.length) {
      for (const lv of res2.data.data) {
        const live = normalizeLive(lv, keyword);
        if (live) found.set(live.id, live);
      }
    }
  } catch (e) {
    console.log(`[feed err] ${e.message}`);
  }

  return [...found.values()];
}

// ===== API: POST /api/scan =====
app.post('/api/scan', async (req, res) => {
  try {
    const { keywords = ['rương', 'free fire', 'quà'] } = req.body;

    const allLives = new Map();
    const stats = { keywords: [], cached: 0, scraped: 0, total: 0 };

    for (const kw of keywords) {
      if (!kw || !kw.trim()) continue;
      const key = kw.trim().toLowerCase();

      const cached = cache.get(key);
      if (cached && Date.now() - cached.time < CACHE_TTL) {
        stats.cached++;
        for (const lv of cached.lives) allLives.set(lv.id, lv);
        continue;
      }

      console.log(`[scan] kw="${key}"`);
      const results = await scrapeLiveByKeyword(key);
      cache.set(key, { lives: results, time: Date.now() });
      stats.scraped++;
      for (const lv of results) allLives.set(lv.id, lv);
    }

    const lives = [...allLives.values()];
    stats.total = lives.length;
    stats.keywords = keywords;

    // Sắp xếp: ít người xem trước (dễ vào rương)
    lives.sort((a, b) => (a.viewers || 0) - (b.viewers || 0));

    res.json({
      ok: true,
      lives,
      stats,
      timestamp: Date.now(),
    });
  } catch (e) {
    console.error(`[scan error] ${e.message}`);
    res.status(500).json({ ok: false, error: e.message, lives: [] });
  }
});

// ===== HEALTH CHECK =====
app.get('/', (req, res) => {
  res.json({
    name: 'TikTok Live Scanner API',
    brand: 'THIEN TRAN VIP',
    status: 'ok',
    uptime: process.uptime(),
    endpoints: {
      scan: 'POST /api/scan { keywords: ["rương","free fire"] }',
      health: 'GET /health',
    },
  });
});

app.get('/health', (req, res) => {
  res.json({ status: 'ok', uptime: process.uptime(), cacheSize: cache.size });
});

// ===== START =====
app.listen(PORT, () => {
  console.log(`✅ TikTok Live API chạy tại http://localhost:${PORT}`);
  console.log(`📡 POST /api/scan  body: { "keywords": ["rương","free fire"] }`);
  console.log(`📡 GET  /health`);
});
