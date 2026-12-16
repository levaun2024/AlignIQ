// media_resolver.js — AlignIQ Universal Logo, Headshot & League-Correlated Silhouette Resolver (v28.0)
// Priority: 1. custom_media.json -> 2. Cross-feed ESPN/PrizePicks -> 3. Instant Pro CDN Map -> 4. Free Live ESPN Search (7d cache) -> 5. League-Correlated Silhouette SVG

(function (global) {
  'use strict';

  const CACHE_KEY = 'aligniq_media_cache_v1';
  const CACHE_TTL_MS = 7 * 24 * 3600 * 1000;
  const _customMap = new Map();
  const _runtimeMap = new Map();
  const _pending = new Map();
  const _svgCache = new Map();

  function norm(s) {
    return String(s || '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function loadCache() {
    try {
      const raw = JSON.parse(localStorage.getItem(CACHE_KEY) || '{}');
      return raw && typeof raw === 'object' ? raw : {};
    } catch {
      return {};
    }
  }

  function saveCache(obj) {
    try {
      const keys = Object.keys(obj);
      if (keys.length > 400) {
        keys.slice(0, keys.length - 400).forEach((k) => delete obj[k]);
      }
      localStorage.setItem(CACHE_KEY, JSON.stringify(obj));
    } catch {}
  }

  const _lsCache = loadCache();

  // Load user-uploaded / custom image overrides from custom_media.json
  fetch('./custom_media.json', { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      if (!data || typeof data !== 'object') return;
      for (const [k, v] of Object.entries(data)) {
        if (k.startsWith('_') || typeof v !== 'string' || !v.trim()) continue;
        _customMap.set(norm(k), v.trim());
      }
    })
    .catch(() => {});

  // --- LAYER 1: INSTANT OFFICIAL PRO LOGO CDN MAP (0 ms, 0 API CREDITS) ---

  const NFL_MAP = {
    arizona: 'ari', cardinals: 'ari', ari: 'ari',
    atlanta: 'atl', falcons: 'atl', atl: 'atl',
    baltimore: 'bal', ravens: 'bal', bal: 'bal',
    buffalo: 'buf', bills: 'buf', buf: 'buf',
    carolina: 'car', panthers: 'car', car: 'car',
    chicago: 'chi', bears: 'chi', chi: 'chi',
    cincinnati: 'cin', bengals: 'cin', cin: 'cin',
    cleveland: 'cle', browns: 'cle', cle: 'cle',
    dallas: 'dal', cowboys: 'dal', dal: 'dal',
    denver: 'den', broncos: 'den', den: 'den',
    detroit: 'det', lions: 'det', det: 'det',
    'green bay': 'gb', packers: 'gb', gb: 'gb',
    houston: 'hou', texans: 'hou', hou: 'hou',
    indianapolis: 'ind', colts: 'ind', ind: 'ind',
    jacksonville: 'jax', jaguars: 'jax', jax: 'jax',
    'kansas city': 'kc', chiefs: 'kc', kc: 'kc',
    'las vegas': 'lv', raiders: 'lv', lv: 'lv',
    chargers: 'lac', 'la chargers': 'lac', 'los angeles chargers': 'lac', lac: 'lac',
    rams: 'lar', 'la rams': 'lar', 'los angeles rams': 'lar', lar: 'lar',
    miami: 'mia', dolphins: 'mia', mia: 'mia',
    minnesota: 'min', vikings: 'min', min: 'min',
    'new england': 'ne', patriots: 'ne', ne: 'ne',
    'new orleans': 'no', saints: 'no', no: 'no',
    giants: 'nyg', 'ny giants': 'nyg', 'new york giants': 'nyg', nyg: 'nyg',
    jets: 'nyj', 'ny jets': 'nyj', 'new york jets': 'nyj', nyj: 'nyj',
    philadelphia: 'phi', eagles: 'phi', phi: 'phi',
    pittsburgh: 'pit', steelers: 'pit', pit: 'pit',
    'san francisco': 'sf', '49ers': 'sf', sf: 'sf',
    seattle: 'sea', seahawks: 'sea', sea: 'sea',
    'tampa bay': 'tb', buccaneers: 'tb', tb: 'tb',
    tennessee: 'ten', titans: 'ten', ten: 'ten',
    washington: 'wsh', commanders: 'wsh', wsh: 'wsh', was: 'wsh'
  };

  const NBA_MAP = {
    atlanta: 'atl', hawks: 'atl', atl: 'atl',
    boston: 'bos', celtics: 'bos', bos: 'bos',
    brooklyn: 'bkn', nets: 'bkn', bkn: 'bkn',
    charlotte: 'cha', hornets: 'cha', cha: 'cha',
    chicago: 'chi', bulls: 'chi', chi: 'chi',
    cleveland: 'cle', cavaliers: 'cle', cavs: 'cle', cle: 'cle',
    dallas: 'dal', mavericks: 'dal', mavs: 'dal', dal: 'dal',
    denver: 'den', nuggets: 'den', den: 'den',
    detroit: 'det', pistons: 'det', det: 'det',
    'golden state': 'gs', warriors: 'gs', gsw: 'gs', gs: 'gs',
    houston: 'hou', rockets: 'hou', hou: 'hou',
    indiana: 'ind', pacers: 'ind', ind: 'ind',
    clippers: 'lac', 'la clippers': 'lac', lac: 'lac',
    lakers: 'lal', 'la lakers': 'lal', lal: 'lal',
    memphis: 'mem', grizzlies: 'mem', mem: 'mem',
    miami: 'mia', heat: 'mia', mia: 'mia',
    milwaukee: 'mil', bucks: 'mil', mil: 'mil',
    minnesota: 'min', timberwolves: 'min', wolves: 'min', min: 'min',
    'new orleans': 'no', pelicans: 'no', nop: 'no',
    'new york': 'ny', knicks: 'ny', nyk: 'ny',
    'oklahoma city': 'okc', thunder: 'okc', okc: 'okc',
    orlando: 'orl', magic: 'orl', orl: 'orl',
    philadelphia: 'phi', '76ers': 'phi', sixers: 'phi', phi: 'phi',
    phoenix: 'phx', suns: 'phx', phx: 'phx',
    portland: 'por', 'trail blazers': 'por', blazers: 'por', por: 'por',
    sacramento: 'sac', kings: 'sac', sac: 'sac',
    'san antonio': 'sa', spurs: 'sa', sas: 'sa',
    toronto: 'tor', raptors: 'tor', tor: 'tor',
    utah: 'utah', jazz: 'utah', uta: 'utah',
    washington: 'wsh', wizards: 'wsh', wsh: 'wsh', was: 'wsh'
  };

  const NHL_MAP = {
    anaheim: 'ana', ducks: 'ana', boston: 'bos', bruins: 'bos',
    buffalo: 'buf', sabres: 'buf', calgary: 'cgy', flames: 'cgy',
    carolina: 'car', hurricanes: 'car', chicago: 'chi', blackhawks: 'chi',
    colorado: 'col', avalanche: 'col', columbus: 'cbj', 'blue jackets': 'cbj',
    dallas: 'dal', stars: 'dal', detroit: 'det', 'red wings': 'det',
    edmonton: 'edm', oilers: 'edm', florida: 'fla', panthers: 'fla',
    'los angeles': 'la', kings: 'la', minnesota: 'min', wild: 'min',
    montreal: 'mtl', canadiens: 'mtl', nashville: 'nsh', predators: 'nsh',
    'new jersey': 'nj', devils: 'nj', islanders: 'nyi', rangers: 'nyr',
    ottawa: 'ott', senators: 'ott', philadelphia: 'phi', flyers: 'phi',
    pittsburgh: 'pit', penguins: 'pit', 'san jose': 'sj', sharks: 'sj',
    seattle: 'sea', kraken: 'sea', 'st louis': 'stl', blues: 'stl',
    'tampa bay': 'tb', lightning: 'tb', toronto: 'tor', 'maple leafs': 'tor',
    utah: 'utah', vancouver: 'van', canucks: 'van', vegas: 'vgk', 'golden knights': 'vgk',
    washington: 'wsh', capitals: 'wsh', winnipeg: 'wpg', jets: 'wpg'
  };

  const MLB_MAP = {
    arizona: 'ari', diamondbacks: 'ari', atlanta: 'atl', braves: 'atl',
    baltimore: 'bal', orioles: 'bal', boston: 'bos', 'red sox': 'bos',
    cubs: 'chc', 'white sox': 'chw', cincinnati: 'cin', reds: 'cin',
    cleveland: 'cle', guardians: 'cle', colorado: 'col', rockies: 'col',
    detroit: 'det', tigers: 'det', houston: 'hou', astros: 'hou',
    'kansas city': 'kc', royals: 'kc', angels: 'laa', dodgers: 'lad',
    miami: 'mia', marlins: 'mia', milwaukee: 'mil', brewers: 'mil',
    minnesota: 'min', twins: 'min', mets: 'nym', yankees: 'nyy',
    oakland: 'oak', athletics: 'oak', philadelphia: 'phi', phillies: 'phi',
    pittsburgh: 'pit', pirates: 'pit', 'san diego': 'sd', padres: 'sd',
    'san francisco': 'sf', giants: 'sf', seattle: 'sea', mariners: 'sea',
    'st louis': 'stl', cardinals: 'stl', 'tampa bay': 'tb', rays: 'tb',
    texas: 'tex', rangers: 'tex', toronto: 'tor', 'blue jays': 'tor',
    washington: 'wsh', nationals: 'wsh'
  };

  function lookupStaticTeamLogo(name, league) {
    const lg = String(league || '').toUpperCase();
    const n = norm(name);
    if (!n) return '';

    const matchIn = (map, sportPath) => {
      if (map[n]) return `https://a.espncdn.com/i/teamlogos/${sportPath}/500/${map[n]}.png`;
      for (const [key, abbr] of Object.entries(map)) {
        if (key.length >= 4 && n.includes(key)) {
          return `https://a.espncdn.com/i/teamlogos/${sportPath}/500/${abbr}.png`;
        }
      }
      return '';
    };

    if (['NFL', 'NFL1Q', 'NFL1H'].includes(lg)) return matchIn(NFL_MAP, 'nfl');
    if (['NBA', 'NBA1Q'].includes(lg)) return matchIn(NBA_MAP, 'nba');
    if (lg === 'NHL') return matchIn(NHL_MAP, 'nhl');
    if (lg === 'MLB') return matchIn(MLB_MAP, 'mlb');
    return '';
  }

  // --- LAYER 5: LEAGUE-CORRELATED ATHLETE SILHOUETTE AVATAR (SVG DATA URI) ---

  const LEAGUE_AVATAR_THEMES = {
    PGA: { accent: '#10b981', bg: '#081f17', tag: 'PGA', accessory: 'cap' },
    EUROGOLF: { accent: '#34d399', bg: '#081f17', tag: 'GOLF', accessory: 'cap' },
    TENNIS: { accent: '#a3e635', bg: '#141f0c', tag: 'ATP', accessory: 'headband' },
    UFC: { accent: '#ef4444', bg: '#210c0e', tag: 'UFC', accessory: 'fighter' },
    PFL: { accent: '#f59e0b', bg: '#211509', tag: 'PFL', accessory: 'fighter' },
    BOXING: { accent: '#fb7185', bg: '#210b12', tag: 'BOX', accessory: 'fighter' },
    BKFC: { accent: '#ef4444', bg: '#210c0e', tag: 'BKFC', accessory: 'fighter' },
    CS2: { accent: '#f59e0b', bg: '#1e160a', tag: 'CS2', accessory: 'headset' },
    VALORANT: { accent: '#fb7185', bg: '#1f0d16', tag: 'VAL', accessory: 'headset' },
    VAL: { accent: '#fb7185', bg: '#1f0d16', tag: 'VAL', accessory: 'headset' },
    LOL: { accent: '#38bdf8', bg: '#0b1826', tag: 'LOL', accessory: 'headset' },
    DOTA2: { accent: '#ef4444', bg: '#1f0e10', tag: 'DOTA', accessory: 'headset' },
    RL: { accent: '#60a5fa', bg: '#0c1729', tag: 'RL', accessory: 'headset' },
    COD: { accent: '#a78bfa', bg: '#151026', tag: 'COD', accessory: 'headset' },
    ESPORTS: { accent: '#a78bfa', bg: '#151026', tag: 'ESP', accessory: 'headset' },
    TT: { accent: '#38bdf8', bg: '#0a1c28', tag: 'TT', accessory: 'collar' },
    BAD: { accent: '#2dd4bf', bg: '#081f1e', tag: 'BAD', accessory: 'collar' },
    CRICKET: { accent: '#22c55e', bg: '#0a1f14', tag: 'CRK', accessory: 'cap' },
    NFL: { accent: '#38bdf8', bg: '#0c1826', tag: 'NFL', accessory: 'collar' },
    NFL1Q: { accent: '#38bdf8', bg: '#0c1826', tag: 'NFL', accessory: 'collar' },
    NFL1H: { accent: '#38bdf8', bg: '#0c1826', tag: 'NFL', accessory: 'collar' },
    NCAAF: { accent: '#f59e0b', bg: '#1e160a', tag: 'CFB', accessory: 'collar' },
    NBA: { accent: '#fb923c', bg: '#21140b', tag: 'NBA', accessory: 'collar' },
    NBA1Q: { accent: '#fb923c', bg: '#21140b', tag: 'NBA', accessory: 'collar' },
    NCAAB: { accent: '#38bdf8', bg: '#0c1826', tag: 'CBB', accessory: 'collar' },
    NCAAW: { accent: '#c084fc', bg: '#1a1026', tag: 'WBB', accessory: 'collar' },
    NHL: { accent: '#60a5fa', bg: '#0b1726', tag: 'NHL', accessory: 'collar' },
    MLB: { accent: '#ef4444', bg: '#1f0d10', tag: 'MLB', accessory: 'cap' }
  };

  function getDefaultAvatar(league) {
    const lg = String(league || 'PRO').toUpperCase();
    if (_svgCache.has(lg)) return _svgCache.get(lg);

    const cfg = LEAGUE_AVATAR_THEMES[lg] || {
      accent: '#10b981',
      bg: '#0c1622',
      tag: lg.slice(0, 4) || 'PRO',
      accessory: 'collar'
    };

    let accSvg = '';
    if (cfg.accessory === 'cap') {
      accSvg = `<path d="M21 20 C22 12 42 12 43 20 L48 21 L21 21 Z" fill="${cfg.accent}" opacity="0.9"/>`;
    } else if (cfg.accessory === 'headband') {
      accSvg = `<rect x="21" y="18.5" width="22" height="3.2" rx="1.6" fill="${cfg.accent}" opacity="0.92"/>`;
    } else if (cfg.accessory === 'headset') {
      accSvg = `<path d="M18 27 C18 14 46 14 46 27" fill="none" stroke="${cfg.accent}" stroke-width="2.6" stroke-linecap="round"/>
                <rect x="16" y="23" width="4" height="9" rx="2" fill="${cfg.accent}"/>
                <rect x="44" y="23" width="4" height="9" rx="2" fill="${cfg.accent}"/>`;
    } else if (cfg.accessory === 'fighter') {
      accSvg = `<path d="M24 41 L32 47 L40 41" fill="none" stroke="${cfg.accent}" stroke-width="2" stroke-linecap="round"/>`;
    } else {
      accSvg = `<path d="M25 40 Q32 46 39 40" fill="none" stroke="${cfg.accent}" stroke-width="2" stroke-linecap="round"/>`;
    }

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
      <rect width="64" height="64" rx="32" fill="${cfg.bg}"/>
      <circle cx="32" cy="32" r="30" fill="none" stroke="${cfg.accent}" stroke-opacity="0.55" stroke-width="2"/>
      <circle cx="32" cy="24" r="10.5" fill="#94a3b8" opacity="0.88"/>
      <path d="M13 55 C14 43 22 38 32 38 C42 38 50 43 51 55 Z" fill="#94a3b8" opacity="0.85"/>
      ${accSvg}
      <rect x="33" y="45" width="28" height="14" rx="7" fill="#06090f" stroke="${cfg.accent}" stroke-width="1.4"/>
      <text x="47" y="55" text-anchor="middle" fill="${cfg.accent}" font-family="-apple-system,Segoe UI,sans-serif" font-size="8.2" font-weight="900">${cfg.tag}</text>
    </svg>`;

    const uri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    _svgCache.set(lg, uri);
    return uri;
  }

  // --- LAYER 2 & 3: REGISTRATION + LIVE FREE ESPN ATHLETE/TEAM SEARCH ---

  function registerMedia(name, url, league = '') {
    const n = norm(name);
    if (!n || !url || typeof url !== 'string' || !/^https?:\/\//i.test(url)) return;
    _runtimeMap.set(n, url);
    if (league) _runtimeMap.set(`${String(league).toUpperCase()}:${n}`, url);
  }

  function resolveSync(name, league = '') {
    const n = norm(name);
    const lg = String(league || '').toUpperCase();
    if (!n) return getDefaultAvatar(lg);

    // 1. Custom uploaded overrides (custom_media.json)
    if (_customMap.has(`${lg.toLowerCase()}:${n}`)) return _customMap.get(`${lg.toLowerCase()}:${n}`);
    if (_customMap.has(n)) return _customMap.get(n);

    // 2. Cross-feed ESPN / PrizePicks runtime index
    if (lg && _runtimeMap.has(`${lg}:${n}`)) return _runtimeMap.get(`${lg}:${n}`);
    if (_runtimeMap.has(n)) return _runtimeMap.get(n);

    // 3. Instant Official Pro Logo CDN map
    const staticLogo = lookupStaticTeamLogo(name, lg);
    if (staticLogo) return staticLogo;

    // 4. Cached 7-day live lookup result
    const cKey = `${lg}:${n}`;
    const hit = _lsCache[cKey] || _lsCache[n];
    if (hit && hit.ts && Date.now() - hit.ts < CACHE_TTL_MS && hit.url) {
      return hit.url;
    }

    return '';
  }

  const _fetchQueue = [];
  let _activeFetches = 0;
  const MAX_CONCURRENT_MEDIA = 4;

  function enqueueMediaFetch(cKey, name) {
    _fetchQueue.push({ cKey, name });
    drainMediaQueue();
  }

  function drainMediaQueue() {
    while (_activeFetches < MAX_CONCURRENT_MEDIA && _fetchQueue.length > 0) {
      const job = _fetchQueue.shift();
      _activeFetches++;
      const q = encodeURIComponent(String(job.name).trim());
      fetch(`https://site.web.api.espn.com/apis/common/v3/search?query=${q}&limit=3`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          const items = Array.isArray(data?.items) ? data.items : [];
          let foundUrl = '';
          for (const it of items) {
            const img = it?.image?.default || it?.image?.href || (Array.isArray(it?.images) && it.images[0]?.url) || '';
            if (img && /^https?:\/\//i.test(img)) {
              foundUrl = img;
              break;
            }
          }
          _lsCache[job.cKey] = { url: foundUrl, ts: Date.now() };
          saveCache(_lsCache);
          if (foundUrl) _runtimeMap.set(job.cKey, foundUrl);
          const cbs = _pending.get(job.cKey) || [];
          _pending.delete(job.cKey);
          if (foundUrl) {
            cbs.forEach((fn) => {
              try { fn(foundUrl); } catch {}
            });
            document.querySelectorAll(`img[data-media-key="${CSS.escape(job.cKey)}"]`).forEach((imgEl) => {
              imgEl.src = foundUrl;
            });
          }
        })
        .catch(() => {
          _pending.delete(job.cKey);
        })
        .finally(() => {
          _activeFetches = Math.max(0, _activeFetches - 1);
          drainMediaQueue();
        });
    }
  }

  function queueLiveLookup(name, league, onResolved) {
    const n = norm(name);
    const lg = String(league || '').toUpperCase();
    if (!n || n.length < 3) return;
    const cKey = `${lg}:${n}`;
    const existing = _lsCache[cKey];
    if (existing && existing.ts && Date.now() - existing.ts < CACHE_TTL_MS) {
      if (existing.url && typeof onResolved === 'function') onResolved(existing.url);
      return;
    }
    if (_pending.has(cKey)) {
      if (typeof onResolved === 'function') _pending.get(cKey).push(onResolved);
      return;
    }
    _pending.set(cKey, typeof onResolved === 'function' ? [onResolved] : []);

    // Enqueue into throttled concurrency worker (max 4 in-flight so live odds stay instant)
    enqueueMediaFetch(cKey, name);
  }

  function getImgAttrs(name, league, existingLogo = '') {
    const lg = String(league || '').toUpperCase();
    const fallback = getDefaultAvatar(lg);
    let src = existingLogo && /^https?:\/\//i.test(existingLogo) ? existingLogo : resolveSync(name, lg);
    const cKey = `${lg}:${norm(name)}`;
    if (!src) {
      src = fallback;
      queueLiveLookup(name, lg);
    }
    return { src, fallback, mediaKey: cKey };
  }

  global.AlignIQMedia = {
    VERSION: '29.0',
    registerMedia,
    resolveSync,
    getDefaultAvatar,
    queueLiveLookup,
    getImgAttrs
  };
})(typeof window !== 'undefined' ? window : globalThis);
