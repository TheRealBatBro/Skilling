/* Skilling: the page and its dashboard cards. No build step, no outside requests. */
const HERE = new URL('.', import.meta.url).href;

// ── fonts ────────────────────────────────────────────────────────────────
const fonts = () => {
  if (window.__skillingFonts) return;
  window.__skillingFonts = true;
  [['Skilling Round', 'fredoka', '300 700'], ['Skilling Sans', 'google-sans-flex', '1 1000']].forEach(([name, file, weight]) => {
    const face = new FontFace(name, `url(${HERE}${file}.woff2) format("woff2")`, { weight, display: 'swap' });
    document.fonts.add(face);
    face.load().catch(() => {});
  });
};

// ── language: English is the key, other languages are a file next to this one ─
const LANGS = ['da'];
let LANG = 'en', WORDS = {};
const t = (text, v) => { const s = WORDS[text] ?? text; return v ? s.replace(/{(\w+)}/g, (_, k) => v[k] ?? '') : s; };
const tn = (n, one, many, v) => t(n === 1 ? one : many, { n, ...v });
const built = {};
const builtIn = (lang) => (LANGS.includes(lang) ? (built[lang] ||= fetch(`${HERE}${lang}.json${new URL(import.meta.url).search}`).then((r) => r.json()).catch(() => { delete built[lang]; return {}; })) : {});
// the built-in words, with the family's own on top
const speak = async (language, connection) => {
  const lang = (language || 'en').toLowerCase().split('-')[0];
  const [words, own] = await Promise.all([builtIn(lang), connection?.sendMessagePromise({ type: 'skilling/words', language: lang }).then((r) => r.words).catch(() => ({}))]);
  LANG = language || 'en';
  WORDS = { ...words, ...own };
};
const h = (text, v) => esc(t(text, v));
// the clipboard needs https; at home many use plain http
const copy = async (text) => {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* the old way */ }
  const el = Object.assign(document.createElement('textarea'), { value: text, style: 'position:fixed;opacity:0' });
  document.body.append(el); el.select();
  const ok = document.execCommand('copy'); el.remove();
  return ok;
};
const listed = (names) => new Intl.ListFormat(LANG).format(names);
const of = (name) => (LANG.startsWith('da') ? name + (/[sxz]$/i.test(name) ? '’' : 's') : name + '’s');

// ── live data, shared by every card on the page ──────────────────────────
const stores = new WeakMap();
class Store {
  constructor(hass) {
    this.hass = hass; this.data = null; this.error = ''; this.fans = new Set(); this._connect();
    // Home Assistant restarted. It may answer before Skilling is ready, so keep trying instead of asking once.
    hass.connection.addEventListener('ready', () => this._connect());
  }
  static of(hass) { if (!stores.has(hass.connection)) stores.set(hass.connection, new Store(hass)); return stores.get(hass.connection); }
  async _connect() {
    clearTimeout(this._again);
    const turn = this._turn = (this._turn || 0) + 1;
    try {
      await this.hass.connection.subscribeMessage(async (d) => {
        if (turn !== this._turn) return;
        // someone changed a translation: fetch the words before showing the page again
        const rev = this.rev; this.rev = d.words_rev;
        if (rev !== undefined && rev !== d.words_rev) await speak(this.hass.language, this.hass.connection);
        this.data = d; this.error = ''; this.tell(); this.renew();
      }, { type: 'skilling/subscribe', language: this.hass.language || '' }, { resubscribe: false });
    } catch (e) {
      if (turn !== this._turn) return;
      this.error = e?.message || 'Skilling isn’t running';
      this.tell();
      this._again = setTimeout(() => this._connect(), 5000);
    }
  }
  // open since before an update, so still running the old version
  get stale() {
    const now = this.data?.version, mine = new URL(import.meta.url).searchParams.get('v');
    return !!now && !!mine && now !== mine;
  }
  // Skilling's own page loads the new version by itself, but never while someone is in the middle of something.
  // A dashboard holds more than Skilling, so there the cards only say so, and whoever is looking decides.
  renew() {
    clearTimeout(this._renew);
    const els = [...this.fans].map((f) => f.el), now = this.data?.version;
    if (!this.stale || !els.length || !els.every((e) => e.localName === 'skilling-panel')) return;
    let tries = 0, at = document.activeElement;
    try { tries = +(sessionStorage.getItem('skilling-renew-' + now) || 0); } catch { return; }
    if (tries >= 3) return;
    while (at?.shadowRoot?.activeElement) at = at.shadowRoot.activeElement;
    const busy = els.some((e) => e._sheet) || at?.matches?.('input,textarea,select,[contenteditable]');
    if (busy || (tries && !this._waited)) { this._waited = true; this._renew = setTimeout(() => this.renew(), 4000); return; }
    sessionStorage.setItem('skilling-renew-' + now, tries + 1);
    location.reload();
  }
  tell() { this.fans.forEach((f) => f()); }
  do(action, data = {}) { return this.hass.connection.sendMessagePromise({ type: 'skilling/do', action, data, language: LANG }).then((r) => r.result); }
}

// ── small helpers ────────────────────────────────────────────────────────
const esc = (x) => String(x ?? '').replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const icon = (n, cls = '') => `<ha-icon class="${cls}" icon="${esc(n || 'mdi:broom')}"></ha-icon>`;
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const go = (path) => { history.pushState(null, '', path); window.dispatchEvent(new CustomEvent('location-changed')); };
const short = (person) => person.replace('person.', '');
const DAY = 864e5;
const GLASS = 'M52 38h96c4 12 26 18 26 44v98c0 20-12 30-30 30H56c-18 0-30-10-30-30V82c0-26 22-32 26-44z';
const asDate = (iso) => new Date(iso.length === 10 ? iso + 'T12:00:00' : iso);
// t() marks for translation; the words are looked up when they're shown
const THEMES = { tots: 'Small kids', kids: 'Bigger kids', teen: 'Teen', adult: 'Adult', clean: 'Clean' };
// each group has ten looks: the group decides the layout, the look its colours, scenery and coins
const LOOKS = {
  tots: ['tots', 'Sky'], meadow: ['tots', 'Meadow'], space: ['tots', 'Space'],
  dinos: ['tots', 'Dino valley'], farm: ['tots', 'Silly farm'], candy: ['tots', 'Candy land'], choochoo: ['tots', 'Choo-choo'],
  monsters: ['tots', 'Little monsters'], ducks: ['tots', 'Bath time'], penguins: ['tots', 'Penguin party'],
  kids: ['kids', 'Under the sea'], jungle: ['kids', 'Jungle'], arcade: ['kids', 'Arcade'],
  pirates: ['kids', 'Pirates'], slime: ['kids', 'Slime lab'], robots: ['kids', 'Robots'], ghosts: ['kids', 'Silly ghosts'],
  snacks: ['kids', 'Snack attack'], dragons: ['kids', 'Dragon castle'], ninjas: ['kids', 'Ninja cats'],
  teen: ['teen', 'Glow'], sunset: ['teen', 'Sunset drive'], city: ['teen', 'Night city'],
  lofi: ['teen', 'Lo-fi cat'], mixtape: ['teen', 'Mixtape'], lavalamp: ['teen', 'Lava lamp'], capybara: ['teen', 'Capybara spa'],
  boba: ['teen', 'Boba'], disco: ['teen', 'Disco'], doodles: ['teen', 'Doodles'],
  adult: ['adult', 'Garden'], nordic: ['adult', 'Northern lights'], peaks: ['adult', 'Mountains'],
  coffee: ['adult', 'Coffee first'], lake: ['adult', 'Still lake'], laundry: ['adult', 'Laundry day'], housecat: ['adult', 'House cat'],
  autumn: ['adult', 'Autumn'], lanterns: ['adult', 'Lanterns'], coast: ['adult', 'Lighthouse'],
  clean: ['clean', 'Simple'], sand: ['clean', 'Sand'], blueprint: ['clean', 'Blueprint'],
  sage: ['clean', 'Sage'], fog: ['clean', 'Mist'], rose: ['clean', 'Dusty rose'], lavender: ['clean', 'Lavender'],
  clay: ['clean', 'Clay'], butter: ['clean', 'Butter'], plum: ['clean', 'Plum'],
};
const groupOf = (id) => LOOKS[id]?.[0] || 'adult';
const inGroup = (g) => Object.keys(LOOKS).filter((id) => LOOKS[id][0] === g);
const ROLES = { parent: 'Parent', member: 'Child', tablet: 'Shared screen' };
const REPEATS = { once: 'Once', daily: 'Every day', weekly: 'On certain days', monthly: 'Every month', interval: 'Every few days' };
const ASSIGNS = { open: 'Anyone', person: 'One person', rotate: 'Take turns', each: 'Everyone' };
const SLOTS = [['Any time', '', '', 'mdi:infinity'], ['Morning', '06:00', '10:00', 'mdi:weather-sunset-up'], ['Afternoon', '12:00', '17:00', 'mdi:weather-sunny'], ['Evening', '17:00', '21:00', 'mdi:weather-night']];
const weekday = (i, style) => new Date(2024, 0, 1 + i).toLocaleDateString(LANG, { weekday: style });
const IDEAS = [['Empty the dishwasher', 'dishwasher'], ['Take out the trash', 'trash-can'], ['Vacuum', 'vacuum'], ['Do the laundry', 'washing-machine'], ['Make your bed', 'bed'],
  ['Tidy your room', 'toy-brick'], ['Set the table', 'silverware-fork-knife'], ['Brush your teeth', 'toothbrush'], ['Do your homework', 'book-open-variant'], ['Feed the pet', 'paw'],
  ['Walk the dog', 'dog-side'], ['Water the plants', 'watering-can'], ['Cook dinner', 'pot-steam'], ['Clean the bathroom', 'shower-head'], ['Go shopping', 'cart'],
  ['Mow the lawn', 'mower'], ['Wash the car', 'car-wash'], ['Wipe the table', 'spray-bottle'], ['Pack your bag', 'bag-personal'], ['Something else', 'star-face']];
const GIFTS = ['gift', 'movie-open', 'ice-cream', 'gamepad-variant', 'pizza', 'cellphone', 'swim', 'bed-clock', 'ferris-wheel', 'popcorn', 'candy', 'account-group'];

// Material 3 shapes, drawn instead of downloaded
const cookie = (bumps, depth) => {
  const pts = [];
  for (let i = 0; i < 120; i++) {
    const a = (i / 120) * Math.PI * 2, r = 50 - depth + depth * Math.cos(a * bumps);
    pts.push(`${(50 + r * Math.sin(a)).toFixed(1)},${(50 - r * Math.cos(a)).toFixed(1)}`);
  }
  return `<svg class="shape" viewBox="0 0 100 100" aria-hidden="true"><polygon points="${pts.join(' ')}"/></svg>`;
};
const COOKIE = cookie(9, 3.6), CLOVER = cookie(4, 8);
const wave = (part) => {
  const p = Math.max(0, Math.min(1, part || 0)) * 100;
  return `<div class="wave" role="progressbar" aria-valuenow="${Math.round(p)}" aria-valuemin="0" aria-valuemax="100"><i style="width:${p.toFixed(1)}%"></i><s></s></div>`;
};

// change the page in place, so things can move instead of blink
function morph(from, to) {
  const keyed = new Map([...from.children].filter((n) => n.dataset?.key).map((n) => [n.dataset.key, n]));
  const stay = new Set([...to.children].map((n) => n.dataset?.key));
  keyed.forEach((n, k) => { if (!stay.has(k)) { n.remove(); keyed.delete(k); } });
  let at = from.firstChild;
  [...to.childNodes].forEach((n) => {
    let o = n.dataset?.key ? keyed.get(n.dataset.key) : at;
    if (o && !n.dataset?.key && (o.nodeName !== n.nodeName || o.dataset?.key)) o = null;
    if (!o || o.nodeName !== n.nodeName) { from.insertBefore(n, at); return; }
    if (o !== at) from.insertBefore(o, at); else at = at.nextSibling;
    if (o.nodeType === 3) { if (o.data !== n.data) o.data = n.data; return; }
    if (o.nodeType !== 1) return;
    [...o.attributes].forEach((a) => { if (!n.hasAttribute(a.name) && a.name !== 'open') o.removeAttribute(a.name); });
    [...n.attributes].forEach((a) => { if (o.getAttribute(a.name) !== a.value) o.setAttribute(a.name, a.value); });
    if (o.nodeName === 'HA-ICON') return;
    morph(o, n);
    if ('value' in o && /INPUT|TEXTAREA|SELECT/.test(o.nodeName) && o.getRootNode().activeElement !== o) {
      const v = o.nodeName === 'SELECT' ? n.value : n.getAttribute('value') ?? n.textContent;
      if (o.value !== v) o.value = v;
    }
  });
  while (at) { const next = at.nextSibling; at.remove(); at = next; }
}

// ── the looks ────────────────────────────────────────────────────────────
const look = (sel, v) => `${sel}{--bg:${v[0]};--surf:${v[1]};--surf2:${v[2]};--ink:${v[3]};--mute:${v[4]};--pri:${v[5]};--on-pri:${v[6]};--pc:${v[7]};--on-pc:${v[8]};--acc:${v[9]};--on-acc:${v[10]};--good:${v[11]}}`;
const CSS = `
${look('.tots', ['#CDEBFF', '#FFFFFF', '#E3F3FF', '#16324F', '#44637F', '#1468B4', '#FFFFFF', '#FFD84D', '#3A2B00', '#D42A60', '#FFFFFF', '#1F7A44'])}
${look('.tots.dark', ['#0E2438', '#18364F', '#214562', '#EAF6FF', '#A9C7DE', '#7CC8FF', '#06263F', '#FFD84D', '#3A2B00', '#FF8FAE', '#3D0015', '#7FDCA0'])}
${look('.kids', ['#D9F2EF', '#FFFFFF', '#E9F8F6', '#06343A', '#426A6F', '#0B6873', '#FFFFFF', '#FFB27A', '#3B1600', '#BC4400', '#FFFFFF', '#466F00'])}
${look('.kids.dark', ['#07242A', '#0F363D', '#18464E', '#E0F7F4', '#9FC6C5', '#5FD9D3', '#00302F', '#FF9A52', '#3B1600', '#FFB27A', '#3B1600', '#BFE25A'])}
${look('.teen', ['#E9E6FF', '#FFFFFF', '#F2F0FF', '#1C1547', '#5A5585', '#4A35D1', '#FFFFFF', '#FF7486', '#32000A', '#086F84', '#FFFFFF', '#0C7443'])}
${look('.teen.dark', ['#17123A', '#231C52', '#2F2768', '#F1EEFF', '#B3ACDD', '#A9E9FF', '#00303D', '#FF7486', '#32000A', '#C5BBFF', '#1C1547', '#8CF0B8'])}
${look('.adult', ['#F1F5EC', '#E4EADE', '#D9E0D3', '#191D17', '#4E574A', '#3B6939', '#FFFFFF', '#BCF0B4', '#002204', '#38656A', '#FFFFFF', '#3B6939'])}
${look('.adult.dark', ['#11140F', '#1D211B', '#292E26', '#E1E4DA', '#BAC3B4', '#A1D39A', '#0A390F', '#235024', '#BCF0B4', '#A0CFD4', '#00363B', '#A1D39A'])}
${look('.clean', ['#FFFFFF', '#F4F4F4', '#E8E8E8', '#000000', '#5C5C5C', '#000000', '#FFFFFF', '#E2E2E2', '#000000', '#000000', '#FFFFFF', '#000000'])}
${look('.clean.dark', ['#000000', '#171717', '#262626', '#FFFFFF', '#A6A6A6', '#FFFFFF', '#000000', '#303030', '#FFFFFF', '#FFFFFF', '#000000', '#FFFFFF'])}
${look('.meadow', ['#E6F6D8', '#FFFFFF', '#EFFAE6', '#1D3A16', '#48643F', '#2C7230', '#FFFFFF', '#FFC6DC', '#4A0A28', '#B42A6B', '#FFFFFF', '#2C7230'])}
${look('.meadow.dark', ['#0F2415', '#183520', '#21452B', '#EAF8E2', '#A9CBA6', '#9BE08F', '#07300F', '#F29BC0', '#3F0320', '#FFB1D2', '#3F0320', '#9BE08F'])}
${look('.space', ['#E4E1FB', '#FFFFFF', '#F0EEFF', '#221A52', '#57508A', '#5636B8', '#FFFFFF', '#FFCF6B', '#3B2500', '#B32C18', '#FFFFFF', '#1B7352'])}
${look('.space.dark', ['#0C0A2A', '#1B1746', '#28225E', '#F2EFFF', '#B4ADDF', '#FFD46B', '#332200', '#8F6BFF', '#0E0033', '#FF9C7A', '#3B0B00', '#82E6B8'])}
${look('.jungle', ['#DDF2DE', '#FFFFFF', '#E8F8E8', '#0B3324', '#3D6352', '#0D6B45', '#FFFFFF', '#FFD25A', '#392600', '#B7410E', '#FFFFFF', '#0D6B45'])}
${look('.jungle.dark', ['#06231B', '#0D3629', '#164737', '#E3F8EA', '#9BC7B2', '#6FE0A2', '#00321C', '#FFC94D', '#392600', '#FFA36E', '#3D1300', '#6FE0A2'])}
${look('.arcade', ['#FFF1D6', '#FFFFFF', '#FFF7E8', '#2A1B4A', '#5F5279', '#6A2BD0', '#FFFFFF', '#3FE0C8', '#00312A', '#C81E5B', '#FFFFFF', '#0B7350'])}
${look('.arcade.dark', ['#140E2E', '#241A4C', '#322565', '#F5F0FF', '#BBAEE2', '#4CF0D6', '#00352D', '#FF5FA2', '#38001A', '#FFE45C', '#332B00', '#7BF08B'])}
${look('.sunset', ['#FFE3D8', '#FFFFFF', '#FFF0EA', '#3D1038', '#74466C', '#B01F69', '#FFFFFF', '#FFB45C', '#3D1D00', '#7A35C8', '#FFFFFF', '#1C7050'])}
${look('.sunset.dark', ['#1F0B33', '#321550', '#432068', '#FFEEF8', '#D0A9D6', '#FF8AC2', '#430022', '#FF9B54', '#3A1600', '#FFD36B', '#372500', '#7FEBC0'])}
${look('.city', ['#DFE8F2', '#FFFFFF', '#EDF3F9', '#0E1D33', '#475A75', '#1557B8', '#FFFFFF', '#FFD64F', '#352900', '#B03A10', '#FFFFFF', '#0C7048'])}
${look('.city.dark', ['#0A111F', '#152136', '#1F2F4A', '#EDF4FF', '#A5B7D3', '#FFD64F', '#332700', '#3E7BFF', '#000B2B', '#FF9466', '#3A1200', '#74E3AC'])}
${look('.nordic', ['#EAF3F5', '#DCE9ED', '#CFE0E5', '#10262D', '#445C64', '#0C6470', '#FFFFFF', '#B9E8DC', '#00291F', '#6A4BA8', '#FFFFFF', '#1A6E50'])}
${look('.nordic.dark', ['#081419', '#122329', '#1C3138', '#E0F0F2', '#A4BDC3', '#7FE3C4', '#00382A', '#24504E', '#BDF5E4', '#C4AEFF', '#2A0D66', '#7FE3C4'])}
${look('.peaks', ['#F5EFEA', '#EAE1DA', '#DFD4CB', '#2A1F1A', '#62534A', '#8A4526', '#FFFFFF', '#F6CFB4', '#381502', '#3F5E86', '#FFFFFF', '#476528'])}
${look('.peaks.dark', ['#17131A', '#241E28', '#312A36', '#F2E8EC', '#C3B4BD', '#FFB08C', '#4A1B04', '#5B3426', '#FFDCCB', '#A9C6F2', '#0E2F57', '#B7D68C'])}
${look('.sand', ['#F4EDE0', '#EBE2D2', '#E0D5C2', '#2B251B', '#645A48', '#4F4532', '#FFFFFF', '#DCCDB0', '#2B251B', '#7A4F2A', '#FFFFFF', '#55612E'])}
${look('.sand.dark', ['#1A1712', '#26221B', '#332E25', '#F0E8D9', '#BBB09B', '#E2D1AE', '#2F2612', '#4A4130', '#F0E8D9', '#E5B98F', '#3F2106', '#C3D08F'])}
${look('.blueprint', ['#E9F0FB', '#DAE5F6', '#CBDAF0', '#0A2A5E', '#41608F', '#0F4DB0', '#FFFFFF', '#C0D6FA', '#0A2A5E', '#0F4DB0', '#FFFFFF', '#0F4DB0'])}
${look('.blueprint.dark', ['#0B2447', '#143158', '#1D3E6B', '#EAF3FF', '#AAC4E6', '#CFE4FF', '#0B2A55', '#2C5388', '#EAF3FF', '#CFE4FF', '#0B2A55', '#CFE4FF'])}
${look('.dinos', ['#E3F2CE', '#FFFFFF', '#EFF7E2', '#202B06', '#606B4F', '#087434', '#FFFFFF', '#FEC169', '#4D3202', '#B93917', '#FFFFFF', '#21763C'])}
${look('.dinos.dark', ['#062217', '#133226', '#1F4133', '#E7F4EE', '#A0B7AC', '#8ED99D', '#122D19', '#F2AB35', '#362201', '#FFA28A', '#381A13', '#8CDD9E'])}
${look('.farm', ['#F6ECC2', '#FFFFFF', '#FAF4DB', '#2F2600', '#6E6648', '#24732C', '#FFFFFF', '#FFBAAE', '#572821', '#BE2E31', '#FFFFFF', '#21763C'])}
${look('.farm.dark', ['#0F1C31', '#1C2B44', '#283955', '#EAF1FB', '#A6B2C5', '#99D69A', '#152D17', '#FF9C8C', '#3F1A14', '#FEA199', '#391917', '#8CDD9E'])}
${look('.candy', ['#FDE3EE', '#FFFFFF', '#FFEEF5', '#3B192A', '#7B5C6A', '#BB2567', '#FFFFFF', '#76E2E2', '#004141', '#7E4AC2', '#FFFFFF', '#1D7339'])}
${look('.candy.dark', ['#281324', '#3A2135', '#4B2E44', '#F7EDF4', '#BEAAB9', '#FEA6C1', '#3A1B25', '#62CFCE', '#032D2D', '#C9ADFE', '#281E39', '#8CDD9E'])}
${look('.choochoo', ['#CAF4FE', '#FFFFFF', '#E0F9FF', '#002C35', '#476D76', '#BE3029', '#FFFFFF', '#F3C935', '#453600', '#1467C2', '#FFFFFF', '#21763C'])}
${look('.choochoo.dark', ['#002027', '#03313B', '#06414C', '#E6F3F6', '#9CB6BD', '#FEABA0', '#3B1C18', '#DFB60B', '#302500', '#92C1FD', '#12253C', '#8CDD9E'])}
${look('.monsters', ['#ECE8FD', '#FFFFFF', '#F4F2FD', '#292040', '#68617E', '#7F47C7', '#FFFFFF', '#A6E45A', '#2C3F15', '#B5297B', '#FFFFFF', '#21763C'])}
${look('.monsters.dark', ['#1E1730', '#2D2643', '#3B3354', '#F0EEF9', '#B2AEC3', '#CEB5FE', '#2A203B', '#93D044', '#1C2C09', '#FF98CA', '#361927', '#8CDD9E'])}
${look('.ducks', ['#C5F6F8', '#FFFFFF', '#DDFAFB', '#032D2F', '#466E70', '#066D90', '#FFFFFF', '#F1CB1C', '#433700', '#B63E01', '#FFFFFF', '#21763C'])}
${look('.ducks.dark', ['#012123', '#003335', '#074245', '#E5F3F4', '#9CB7B9', '#78D1FB', '#042B3A', '#DBB801', '#2F2600', '#FEA484', '#381B10', '#8CDD9E'])}
${look('.penguins', ['#D9EFFD', '#FFFFFF', '#E8F6FE', '#092A3A', '#506A7A', '#1B65B9', '#FFFFFF', '#FEBF82', '#502F08', '#BA3441', '#FFFFFF', '#21763C'])}
${look('.penguins.dark', ['#091E2A', '#172E3C', '#223D4C', '#E7F2F9', '#9FB5C2', '#9EC7FD', '#15273E', '#FCA443', '#3A1F00', '#FEA0A0', '#39191A', '#8CDD9E'])}
${look('.pirates', ['#CAF4FC', '#FFFFFF', '#E0F9FE', '#032C32', '#476D74', '#076B96', '#FFFFFF', '#FDC357', '#4B3301', '#BD3838', '#FFFFFF', '#21763C'])}
${look('.pirates.dark', ['#002126', '#013239', '#03414A', '#E5F3F6', '#9CB7BC', '#84CEFA', '#072A3B', '#E9AF41', '#352300', '#FEA199', '#391917', '#8CDD9E'])}
${look('.slime', ['#DEF4CA', '#FFFFFF', '#ECF9E0', '#1C2C09', '#5B694E', '#297613', '#FFFFFF', '#E1BCFE', '#432D53', '#7E4AC2', '#FFFFFF', '#21763C'])}
${look('.slime.dark', ['#0A2113', '#183222', '#24412E', '#E9F3EC', '#A3B7A9', '#9AD78C', '#192C14', '#D4A2F9', '#2F1D3C', '#C9ADFE', '#281E39', '#8CDD9E'])}
${look('.robots', ['#FBE8D3', '#FFFFFF', '#FDF1E5', '#382102', '#77624A', '#AA4606', '#FFFFFF', '#77E0F2', '#024048', '#0668B3', '#FFFFFF', '#21763C'])}
${look('.robots.dark', ['#101C2C', '#1E2C3E', '#2A3A4F', '#EAF1FA', '#A5B2C4', '#FFAE89', '#3A1E11', '#63CCDE', '#032C32', '#89C3FE', '#0F253B', '#8CDD9E'])}
${look('.ghosts', ['#F0E6FF', '#FFFFFF', '#F6F1FD', '#2D1F3C', '#6C607B', '#794DB6', '#FFFFFF', '#FFBF81', '#502F08', '#0C745B', '#FFFFFF', '#1D7339'])}
${look('.ghosts.dark', ['#20172B', '#30263D', '#3F334D', '#F2EEF8', '#B5ADC1', '#CEB5FE', '#2A203B', '#FEA33A', '#3A1F00', '#88CFB6', '#022C20', '#8CDD9E'])}
${look('.snacks', ['#FEE8CA', '#FFFFFF', '#FEF1E1', '#362201', '#756349', '#BE3122', '#FFFFFF', '#EFCC36', '#433700', '#1E7729', '#FFFFFF', '#21763C'])}
${look('.snacks.dark', ['#1F162F', '#302543', '#3E3254', '#F1EEF9', '#B4ADC2', '#FEAC9E', '#3B1C17', '#DBB80F', '#2F2600', '#8FD191', '#132A14', '#8CDD9E'])}
${look('.dragons', ['#FFE4E1', '#FFFFFF', '#FDF0EF', '#3B1C1A', '#7B5E5B', '#BD2C49', '#FFFFFF', '#8CE6A0', '#194224', '#6E53C5', '#FFFFFF', '#1D7339'])}
${look('.dragons.dark', ['#2A1513', '#3C2422', '#4D312E', '#FAEDEB', '#C4AAA8', '#FEA9AF', '#3B1B1E', '#79D28D', '#0C2E16', '#BCB2FF', '#241F3A', '#8CDD9E'])}
${look('.ninjas', ['#E4EBFE', '#FFFFFF', '#F0F3FD', '#1C2442', '#5C6581', '#5A56C7', '#FFFFFF', '#FEB9B8', '#572729', '#0D7176', '#FFFFFF', '#21763C'])}
${look('.ninjas.dark', ['#151B2E', '#232A41', '#303852', '#ECF0FB', '#A9B1C5', '#B8BEFD', '#22233E', '#FE9A9A', '#3F191A', '#73CFD4', '#032A2C', '#8CDD9E'])}
${look('.lofi', ['#E7EAFD', '#FFFFFF', '#F1F3FD', '#22233D', '#61647D', '#635BB0', '#FFFFFF', '#FEBE92', '#532D0F', '#A54477', '#FFFFFF', '#21763C'])}
${look('.lofi.dark', ['#181A2C', '#27293E', '#35374F', '#EEEFFA', '#ADAFC4', '#BDBCFE', '#24233E', '#FAA365', '#3C1D05', '#F5A0C8', '#361927', '#8CDD9E'])}
${look('.mixtape', ['#FEE6D4', '#FFFFFF', '#FFF1E6', '#3A1F05', '#7A604C', '#C1253B', '#FFFFFF', '#6BE5DE', '#01413F', '#7D4DBE', '#FFFFFF', '#1D7339'])}
${look('.mixtape.dark', ['#27151F', '#392330', '#49303E', '#F8ECF2', '#C0AAB5', '#FEAAA9', '#3B1C1C', '#55D1CA', '#032D2B', '#C9ADFE', '#281E39', '#8CDD9E'])}
${look('.lavalamp', ['#FBE2F8', '#FFFFFF', '#FDEEFB', '#361B34', '#755D73', '#BB167C', '#FFFFFF', '#FFBE8A', '#522E0B', '#7E4AC2', '#FFFFFF', '#1D7339'])}
${look('.lavalamp.dark', ['#271425', '#392237', '#492F46', '#F6EDF5', '#BDABBA', '#FFA3CF', '#381C2A', '#FFA24D', '#3B1E02', '#C9ADFE', '#281E39', '#8CDD9E'])}
${look('.capybara', ['#DAF2E6', '#FFFFFF', '#E9F8F0', '#0A2E20', '#516D60', '#037465', '#FFFFFF', '#FEBF8C', '#522E0B', '#AD472E', '#FFFFFF', '#21763C'])}
${look('.capybara.dark', ['#092118', '#173127', '#234034', '#E7F4EE', '#A0B7AC', '#8FD4C6', '#002E27', '#FEA24F', '#3B1E02', '#FDA38C', '#381A13', '#8CDD9E'])}
${look('.boba', ['#FCE7D3', '#FFFFFF', '#FEF1E5', '#392003', '#78614B', '#8F5634', '#FFFFFF', '#FEB4DD', '#512840', '#337344', '#FFFFFF', '#21763C'])}
${look('.boba.dark', ['#281616', '#3A2524', '#4A3231', '#FAECEC', '#C4AAA9', '#EBB79B', '#3A1E0E', '#E9A1C9', '#3A192D', '#99CDA3', '#102B17', '#8CDD9E'])}
${look('.disco', ['#F2E5FD', '#FFFFFF', '#F8F0FE', '#2F1E3B', '#6E5F7A', '#9E30B5', '#FFFFFF', '#45E8E8', '#004141', '#4159D4', '#FFFFFF', '#1D7339'])}
${look('.disco.dark', ['#211629', '#32253C', '#41324C', '#F3EEF8', '#B7ACC0', '#EDA4FE', '#311E36', '#23D4D4', '#032D2D', '#A4BBFF', '#1B223C', '#8CDD9E'])}
${look('.doodles', ['#EDEBE2', '#FFFFFF', '#F5F3EE', '#29261C', '#69665C', '#1C5FCB', '#FFFFFF', '#F1CB1C', '#433700', '#C51D28', '#FFFFFF', '#21763C'])}
${look('.doodles.dark', ['#151B2A', '#232B3C', '#30394C', '#EBF0FB', '#A8B1C5', '#A3C5FE', '#18263F', '#DBB801', '#2F2600', '#FEA199', '#391917', '#8CDD9E'])}
${look('.coffee', ['#FBEEE1', '#F1E2D4', '#E7D6C6', '#322313', '#66584A', '#7D4E33', '#FFFFFF', '#F1CDA5', '#4F3005', '#3A6343', '#FFFFFF', '#0F6A31'])}
${look('.coffee.dark', ['#1C120E', '#2C211C', '#3B2E29', '#F9EDE8', '#C2ACA2', '#E5BAA2', '#3A1E0E', '#684517', '#F0DAC2', '#A5C8AB', '#102B17', '#8CDD9E'])}
${look('.lake', ['#E1F4FA', '#D3E9F0', '#C5DEE6', '#102A32', '#495F66', '#1D6177', '#FFFFFF', '#A9E1E0', '#004141', '#8B492A', '#FFFFFF', '#0F6A31'])}
${look('.lake.dark', ['#08171C', '#15272D', '#21353B', '#E6F3F7', '#9DB6BE', '#9ACDE2', '#012B39', '#115858', '#C0E7E6', '#EAAE93', '#381B0E', '#8CDD9E'])}
${look('.laundry', ['#E6F2FB', '#D9E7F1', '#CCDCE7', '#192833', '#4F5D67', '#305E8B', '#FFFFFF', '#F8C6C5', '#572729', '#8A4768', '#FFFFFF', '#0F6A31'])}
${look('.laundry.dark', ['#0C161D', '#1A262E', '#26333D', '#E8F2F9', '#A1B4C3', '#A1C8F2', '#12283E', '#6D3E3E', '#F8D4D3', '#E6A9C5', '#361927', '#8CDD9E'])}
${look('.housecat', ['#F7EFE2', '#EDE3D4', '#E2D8C6', '#2F2514', '#63594B', '#904529', '#FFFFFF', '#C1DEBB', '#23411C', '#286552', '#FFFFFF', '#0F6A31'])}
${look('.housecat.dark', ['#1C120F', '#2D211D', '#3C2E29', '#FAEDE9', '#C3ABA3', '#F6B199', '#3B1D13', '#395633', '#D1E5CC', '#9ACAB8', '#022C20', '#8CDD9E'])}
${look('.autumn', ['#FFECDE', '#F5E0D0', '#ECD4C2', '#36210E', '#6A5646', '#983E1B', '#FFFFFF', '#FDCB84', '#4D3202', '#49612F', '#FFFFFF', '#0F6A31'])}
${look('.autumn.dark', ['#1F100E', '#311F1C', '#402C28', '#FAEDEA', '#C4AAA6', '#FFAD91', '#3B1D13', '#694500', '#EEDBC1', '#B0C79B', '#1C290D', '#8CDD9E'])}
${look('.lanterns', ['#EEEFFE', '#E2E3F4', '#D7D7EA', '#252436', '#595969', '#565190', '#FFFFFF', '#FEC894', '#502F08', '#9D3D31', '#FFFFFF', '#0F6A31'])}
${look('.lanterns.dark', ['#14141F', '#23222F', '#30303F', '#EFEFFA', '#AFAFC4', '#BEBDF7', '#24233E', '#6F4000', '#F1D9C3', '#F9A496', '#391A15', '#8CDD9E'])}
${look('.coast', ['#E4F3F9', '#D7E8EF', '#CADDE5', '#162931', '#4D5E65', '#1F5F8F', '#FFFFFF', '#FEC4BE', '#572825', '#A13830', '#FFFFFF', '#0F6A31'])}
${look('.coast.dark', ['#0A171C', '#18262C', '#24343B', '#E6F3F8', '#9EB6C0', '#98CAF5', '#0E293D', '#763834', '#F8D4D1', '#FEA195', '#391A16', '#8CDD9E'])}
${look('.sage', ['#E6F3E6', '#D9E8D9', '#CCDDCC', '#1B2B1C', '#4E5D4E', '#416148', '#FFFFFF', '#C2DDC1', '#1E4120', '#7E522C', '#FFFFFF', '#0F6A31'])}
${look('.sage.dark', ['#152219', '#233228', '#304035', '#E9F3EC', '#A3B7A9', '#B1CDB5', '#122D19', '#3A553A', '#CEE6CE', '#DDB595', '#351E08', '#8CDD9E'])}
${look('.fog', ['#E4F1F9', '#D6E6EF', '#C9DAE5', '#182933', '#4C5A63', '#375D76', '#FFFFFF', '#BAD9ED', '#033D57', '#286265', '#FFFFFF', '#09672E'])}
${look('.fog.dark', ['#0F202A', '#1D313C', '#293F4C', '#E7F2F9', '#9FB5C2', '#A9C9E1', '#0B293C', '#315264', '#C5E3F5', '#9AC8CA', '#032A2C', '#8CDD9E'])}
${look('.rose', ['#FDE9EA', '#F3DCDE', '#EAD0D2', '#361F22', '#675254', '#814750', '#FFFFFF', '#F5C7CB', '#56272E', '#794869', '#FFFFFF', '#09672E'])}
${look('.rose.dark', ['#2A181B', '#3C272B', '#4C3538', '#FAECEE', '#C3AAAD', '#EAB4BB', '#3B1B21', '#6A3F44', '#F7D4D7', '#DBAECB', '#341A2C', '#8CDD9E'])}
${look('.lavender', ['#F0EBFC', '#E5DFF2', '#DAD4E8', '#292235', '#5D5769', '#605182', '#FFFFFF', '#D9CDF2', '#3E2F57', '#335B83', '#FFFFFF', '#09672E'])}
${look('.lavender.dark', ['#1F1B2C', '#2F2A3F', '#3D384F', '#F0EEF9', '#B2AEC3', '#C9BCE9', '#29213C', '#524569', '#E2D9F5', '#9FC2E6', '#0F253B', '#8CDD9E'])}
${look('.clay', ['#FEEAE1', '#F4DDD4', '#EBD1C6', '#372016', '#685349', '#854734', '#FFFFFF', '#F5CAB4', '#552B14', '#6A5929', '#FFFFFF', '#09672E'])}
${look('.clay.dark', ['#2A1915', '#3C2823', '#4C3630', '#FAEDE9', '#C3ABA4', '#EEB5A3', '#3B1D14', '#6A422C', '#F5D7C8', '#CCBD95', '#2D2302', '#8CDD9E'])}
${look('.butter', ['#F8EED1', '#EEE3C1', '#E4D7B1', '#302500', '#61583B', '#6F562A', '#FFFFFF', '#E7D397', '#453600', '#864D2B', '#FFFFFF', '#09672E'])}
${look('.butter.dark', ['#241D12', '#342D20', '#433A2C', '#F5EFE5', '#BBAF9C', '#D7C19C', '#332305', '#5E4B01', '#E7DEC1', '#E5B195', '#371C0C', '#8CDD9E'])}
${look('.plum', ['#F8EAF1', '#EEDEE6', '#E4D2DB', '#31212A', '#62535B', '#7E4566', '#FFFFFF', '#EBC9DE', '#4F2843', '#5A5385', '#FFFFFF', '#09672E'])}
${look('.plum.dark', ['#281823', '#3A2733', '#4A3442', '#F8ECF3', '#BFAAB7', '#E7B2CF', '#371C2C', '#614157', '#F1D4E6', '#BCB7E5', '#241F3A', '#8CDD9E'])}
:host{display:block}
:host([hidden]){display:none}
*,*:before,*:after{box-sizing:border-box}
*{-webkit-tap-highlight-color:transparent}
.app{--coin:#FFC42E;--coin2:#D98E00;--gem:#69C6F2;--gem2:#1F86BD;--bad:#C4283A;--spring:cubic-bezier(.34,1.5,.5,1);--glide:cubic-bezier(.2,0,0,1);
  --font:"Skilling Sans",Roboto,system-ui,sans-serif;--r:24px;--rs:16px;--row:64px;color:var(--ink);font:400 16px/1.4 var(--font);background:var(--bg);container-type:inline-size;position:relative}
.app.dark{--bad:#FF9AA5}
.app.tots{--font:"Skilling Round","Skilling Sans",system-ui,sans-serif;--r:36px;--rs:28px;font-size:18px;font-weight:500}
.app.kids{--font:"Skilling Round","Skilling Sans",system-ui,sans-serif;--r:30px;--rs:22px;--row:76px;font-size:17px}
.app.teen{--r:26px;--rs:14px;--row:68px}
.app.clean{--r:4px;--rs:4px;--row:58px;--coin:var(--ink);--gem:var(--ink)}
.app.space,.app.sunset{--r:28px}.app.arcade{--r:10px;--rs:6px;--coin:#FFD23F;--coin2:#C78500;--gem:#4CF0D6;--gem2:#0E9C86}.app.city{--r:16px;--rs:10px}.app.nordic{--r:32px;--rs:20px}.app.peaks{--r:20px;--rs:12px}.app.sand{--r:28px;--rs:18px}.app.blueprint{--r:2px;--rs:2px}
.app.arcade .task,.app.arcade .row,.app.arcade .box,.app.arcade .tile{box-shadow:0 4px 0 color-mix(in srgb,var(--pri) 30%,transparent)}
.app.arcade .list{gap:10px}.app.arcade .btn,.app.arcade .chip,.app.arcade .fab,.app.arcade .stat,.app.arcade .price{border-radius:8px}
.app.blueprint .task,.app.blueprint .row,.app.blueprint .box{box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--pri) 34%,transparent)}
.app.sand .btn{border-radius:24px}.sand h1,.nordic h1{font-weight:350}.peaks h1{font-weight:500}.sunset h1{letter-spacing:-.055em}.city h1{font-weight:750;letter-spacing:-.035em}
h1,h2,h3,p{margin:0}
h1{font-size:clamp(30px,8cqi,52px);line-height:1.04;letter-spacing:-.025em;font-weight:600;text-wrap:balance}
.teen h1{font-size:clamp(38px,11cqi,76px);font-weight:850;letter-spacing:-.045em;line-height:.94}
.tots h1{font-size:clamp(34px,9.5cqi,60px);font-weight:700;letter-spacing:-.01em}
.adult h1{font-size:clamp(28px,6.4cqi,40px);font-weight:450}
.clean h1{font-size:clamp(28px,7cqi,44px);font-weight:300}
h2{font-size:20px;font-weight:600;letter-spacing:-.01em;line-height:1.25}
.tots h2{font-size:24px}.adult h2,.clean h2{font-size:16px}
button,input,select,textarea{font:inherit;color:inherit}
button{border:0;background:none;padding:0;cursor:pointer;position:relative;text-align:left}
button:disabled{opacity:.45;cursor:default}
:focus-visible{outline:3px solid var(--pri);outline-offset:2px}
ha-icon{display:inline-flex;flex:none;--mdc-icon-size:24px;width:var(--mdc-icon-size);height:var(--mdc-icon-size)}
.mute{color:var(--mute)}.small{font-size:.85em}.grow{flex:1;min-width:0}.right{text-align:right}
.rip{position:absolute!important;border-radius:50%;background:currentColor;opacity:.16;transform:scale(0);animation:rip .55s ease-out forwards;pointer-events:none}
@keyframes rip{to{transform:scale(1);opacity:0}}
.clip{overflow:hidden}

/* buttons */
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:48px;padding:0 22px;border-radius:24px;background:var(--surf2);font-weight:600;overflow:hidden;transition:border-radius .35s var(--spring),transform .25s var(--spring)}
.btn:active{border-radius:14px;transform:scale(.97)}
.btn.fill{background:var(--pri);color:var(--on-pri)}
.btn.tone{background:var(--pc);color:var(--on-pc)}
.btn.bare{background:none;color:var(--pri);padding:0 12px}
.btn.danger{background:none;color:var(--bad);padding:0 12px}
.clean .btn{border-radius:4px}.clean .btn:active{border-radius:4px}
.ib{width:48px;height:48px;flex:none;border-radius:24px;display:inline-flex;align-items:center;justify-content:center;overflow:hidden;transition:border-radius .35s var(--spring),background .2s}
.ib:active{border-radius:14px}
.ib.on{background:var(--pc);color:var(--on-pc)}

/* people */
.av{position:relative;display:inline-grid;place-items:center;width:var(--s,44px);height:var(--s,44px);flex:none;border-radius:50%}
.av>*{grid-area:1/1}
.av img,.av b{width:100%;height:100%;border-radius:50%;object-fit:cover;display:grid;place-items:center;background:var(--pc);color:var(--on-pc);font-size:calc(var(--s,44px)*.42);font-weight:700}
.av.ring img,.av.ring b{width:78%;height:78%}
.av svg{width:100%;height:100%;transform:rotate(-90deg);overflow:visible}
.av circle{fill:none;stroke-width:9;stroke:var(--surf2)}
.av circle+circle{stroke:var(--good);stroke-linecap:round;transition:stroke-dasharray .9s var(--glide)}
.who{display:flex;gap:8px;overflow-x:auto;padding:4px 0;scrollbar-width:none}
.who::-webkit-scrollbar{display:none}
.who button{display:flex;align-items:center;gap:8px;padding:4px 16px 4px 4px;border-radius:28px;background:var(--surf);font-weight:600;white-space:nowrap;flex:none;overflow:hidden;transition:border-radius .35s var(--spring),background .25s}
.who button[aria-pressed=true]{background:var(--pri);color:var(--on-pri);border-radius:16px}
.who button .ib{width:44px;height:44px}
.clean .who button{border-radius:28px}

/* the jar */
.jar{display:block;width:100%;height:auto;overflow:visible}
.jar .glass{fill:color-mix(in srgb,var(--surf) 55%,transparent);stroke:color-mix(in srgb,var(--ink) 34%,transparent);stroke-width:4}
.jar .lid{fill:var(--pri)}
.jar .shine{fill:none;stroke:#fff;stroke-width:7;stroke-linecap:round;opacity:.55}
.jar .c{animation:drop .75s cubic-bezier(.35,0,.7,1) both;animation-delay:var(--d)}
.jar .c .f{fill:var(--coin);stroke:var(--coin2);stroke-width:2}
.jar .c .n{fill:none;stroke:var(--coin2);stroke-width:1.6;opacity:.65}
.jar .c.gem .f{fill:var(--gem);stroke:var(--gem2)}
.jar .c.gem .n{stroke:var(--gem2)}
@keyframes drop{0%{transform:translateY(-230px);opacity:0}12%{opacity:1}62%{transform:none;animation-timing-function:cubic-bezier(.2,.8,.5,1)}78%{transform:translateY(-13px);animation-timing-function:cubic-bezier(.5,0,.8,.4)}100%{transform:none}}
.jarbtn{display:block;width:100%;transition:transform .5s var(--spring);transform-origin:50% 100%}
.jarbtn:active{transform:rotate(-4deg) scale(.98)}
.jarbtn.gulp{animation:gulp .6s var(--spring)}
@keyframes gulp{35%{transform:scale(1.06,.95)}65%{transform:scale(.97,1.04)}}
.fly{position:fixed;z-index:99;width:34px;height:34px;pointer-events:none;left:0;top:0}
.fly circle,.fly path{fill:var(--coin,#FFC42E);stroke:var(--coin2,#D98E00);stroke-width:2}
.fly.gem circle,.fly.gem path{fill:var(--gem,#69C6F2);stroke:var(--gem2,#1F86BD)}

/* amounts */
.amt{display:inline-flex;align-items:center;gap:.28em;white-space:nowrap;font-variant-numeric:tabular-nums}
.amt i{width:.86em;height:.86em;border-radius:50%;background:var(--gem);box-shadow:inset 0 0 0 .13em var(--gem2);flex:none}
.amt.money i{background:var(--coin);box-shadow:inset 0 0 0 .13em var(--coin2)}
.clean .amt i{box-shadow:none;width:.5em;height:.5em}.clean .amt.money i{display:none}.clean .chip .amt{display:none}
.big{font-size:clamp(30px,9cqi,46px);font-weight:700;letter-spacing:-.03em;line-height:1.05}
.adult .big,.clean .big{font-weight:450}
.price{display:inline-flex;align-items:center;padding:4px 12px;border-radius:14px;background:var(--pc);color:var(--on-pc);font-weight:700;font-size:.92em}
.adult .price,.clean .price{padding:0;background:none;color:inherit;font-weight:600}

/* chores */
.list{display:grid;gap:6px;grid-template-columns:minmax(0,1fr)}
.task{display:flex;align-items:center;gap:14px;min-height:var(--row);padding:10px 12px;background:var(--surf);border-radius:var(--rs);position:relative;transition:opacity .3s,transform .4s var(--glide)}
.list>.task:first-child{border-top-left-radius:var(--r);border-top-right-radius:var(--r)}
.list>.task:last-child{border-bottom-left-radius:var(--r);border-bottom-right-radius:var(--r)}
.task.gone{opacity:0;transform:scale(.92)}
.task .t{font-weight:600;line-height:1.25;overflow-wrap:anywhere}
.task .m{display:flex;flex-wrap:wrap;align-items:center;gap:2px 12px;color:var(--mute);font-size:.86em;margin-top:2px}
.task .late{color:var(--bad);font-weight:600}
.pic{position:relative;display:grid;place-items:center;width:46px;height:46px;flex:none;color:var(--on-pc)}
.pic>*{grid-area:1/1}
.pic .shape{width:100%;height:100%;fill:var(--pc)}
.adult .pic,.clean .pic{width:32px;color:var(--mute)}.adult .pic .shape,.clean .pic .shape{display:none}
.tick{display:grid;place-items:center;width:52px;height:52px;flex:none;color:var(--pri);border-radius:50%}
.tick>*{grid-area:1/1}
.shape{overflow:visible}
.tick .shape{width:42px;height:42px;fill:none;stroke:var(--pri);stroke-width:5;transition:transform .6s var(--spring),fill .2s}
.tick ha-icon{opacity:0;transform:scale(.3);transition:transform .35s var(--spring),opacity .15s;--mdc-icon-size:26px}
.tick:hover .shape{fill:color-mix(in srgb,var(--pri) 14%,transparent)}
@keyframes breathe{50%{transform:scale(1.1) rotate(20deg)}}
.task.due .tick .shape{animation:breathe 2.4s ease-in-out infinite}
.task.due .pic ha-icon{animation:nudge 3.2s ease-in-out infinite}
@keyframes nudge{0%,72%,100%{transform:none}78%{transform:rotate(-13deg) scale(1.1)}84%{transform:rotate(11deg) scale(1.1)}90%{transform:rotate(-6deg)}}
.time{display:inline-flex;align-items:center;gap:4px;white-space:nowrap}.time ha-icon{--mdc-icon-size:1.15em}
.time.late{white-space:normal}
.due .time{color:var(--pri);font-weight:600}
.left{position:absolute;left:0;right:0;bottom:0;height:4px;overflow:hidden;border-radius:inherit}
.task{overflow:clip}
.left i{display:block;height:100%;background:var(--pri);border-radius:0 2px 2px 0;transition:width 1s linear}
.left.hurry i{background:var(--bad)}
.soon{opacity:.72}
.tick:active .shape,.tick.done .shape{fill:var(--pri);transform:rotate(80deg)}
.tick:active ha-icon,.tick.done ha-icon{opacity:1;transform:none;color:var(--on-pri)}
.task.was .t{color:var(--mute);text-decoration:line-through;text-decoration-thickness:2px}
.task.was .pic{opacity:.6}

/* small kids: picture tiles instead of rows */
.tots .list.do{grid-template-columns:repeat(auto-fill,minmax(152px,1fr));gap:12px}
.tots .list.do .task{flex-direction:column;justify-content:space-between;text-align:center;gap:6px;padding:18px 12px 14px;border-radius:var(--r);min-height:216px}
.tots .list.do .grow{flex:none;width:100%}
.tots .list.do .m{justify-content:center}.tots .list.do .m .day{display:none}
.tots .list.do .pic ha-icon{animation:bob 3s ease-in-out infinite;animation-delay:calc(var(--n,0)*-.7s)}
@keyframes bob{0%,100%{transform:translateY(2px) rotate(-3deg)}50%{transform:translateY(-4px) rotate(3deg)}}
.tots .list.do .pic{width:92px;height:92px}.tots .list.do .pic ha-icon{--mdc-icon-size:52px}
.tots .list.do .tick{width:100%;height:56px;border-radius:28px;background:var(--pri);color:var(--on-pri);transition:border-radius .35s var(--spring)}
.tots .list.do .tick:active{border-radius:16px}
.tots .list.do .tick .shape{display:none}.tots .list.do .tick ha-icon{opacity:1;transform:none;color:inherit;--mdc-icon-size:34px}
.tots .list.do .price{font-size:1em}

/* a living background for each look. Only transforms and opacity move, so it stays smooth on a phone or a wall tablet */
.sky{position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:0;border-radius:inherit}
.sky~*{position:relative;z-index:1}
.sky i{position:absolute;display:block}
.tots .sun{right:7%;top:-46px;width:150px;height:150px;border-radius:50%;background:radial-gradient(circle,#FFE27A 0 44%,rgba(255,226,122,.45) 45% 58%,rgba(255,226,122,.2) 59% 70%,transparent 71%);animation:glow 5s ease-in-out infinite}
.tots.dark .sun,.tots .sky.night .sun{width:92px;height:92px;top:26px;border-radius:50%;background:none;box-shadow:inset -20px -8px 0 0 #FFF3C2;transform:rotate(-20deg);animation:none}
@keyframes glow{50%{transform:scale(1.1)}}
.cloud{width:170px;height:46px;border-radius:40px;background:#fff;opacity:.75;left:-190px;animation:sail 70s linear infinite}
.cloud:before{content:"";position:absolute;left:30px;top:-28px;width:72px;height:72px;border-radius:50%;background:inherit;box-shadow:48px 10px 0 -8px #fff}
.cloud+.cloud{animation-duration:96s;animation-delay:-50s;scale:.7;opacity:.55}.cloud+.cloud+.cloud{animation-duration:120s;animation-delay:-84s;scale:.5}
.dark .cloud{opacity:.07!important}
@keyframes sail{to{transform:translateX(calc(100cqi + 400px))}}
.star{width:5px;height:5px;border-radius:50%;background:#FFF3C2;animation:twinkle 3s ease-in-out infinite}
/* every other star just shines: each one that twinkles is a layer of its own */
.star:nth-of-type(even){animation:none;opacity:.7}
@keyframes twinkle{50%{opacity:.15;transform:scale(.6)}}
.bubble{bottom:-90px;border-radius:50%;border:3px solid color-mix(in srgb,var(--pri) 26%,transparent);background:color-mix(in srgb,var(--surf) 34%,transparent);animation:rise linear infinite}
@keyframes rise{0%{transform:translate(0,0)}25%{transform:translate(14px,-30vh)}50%{transform:translate(-10px,-60vh)}75%{transform:translate(12px,-90vh)}100%{transform:translate(0,-125vh)}}
.blob{width:70cqi;height:70cqi;min-width:380px;min-height:380px;border-radius:50%;opacity:.55;background:radial-gradient(circle,color-mix(in srgb,var(--pc) 42%,transparent),transparent 66%);animation:roam 26s ease-in-out infinite alternate}
.blob+.blob{background:radial-gradient(circle,color-mix(in srgb,var(--pri) 36%,transparent),transparent 66%);animation-duration:34s;animation-direction:alternate-reverse}
@keyframes roam{0%{transform:translate(-30%,-30%)}50%{transform:translate(45%,10%) scale(1.15)}100%{transform:translate(5%,55%) scale(.9)}}
@keyframes sway{from{transform:rotate(var(--a,-4deg))}to{transform:rotate(var(--b,4deg))}}
@keyframes hover{50%{transform:translateY(var(--y,-14px)) rotate(var(--t,2deg))}}
@keyframes across{to{transform:translateX(calc(100cqi + 320px))}}
@keyframes back{to{transform:translateX(calc(-100cqi - 320px))}}
.sky svg{position:absolute;display:block;overflow:visible}
.land{left:0;bottom:0;width:100%}
.balloon{left:46%;top:92px;width:50px;animation:hover 9s ease-in-out infinite;--y:-26px;--t:3deg}
/* meadow */
.hill{fill:color-mix(in srgb,var(--good) 26%,var(--bg))}.hill+.hill{fill:color-mix(in srgb,var(--good) 38%,var(--bg))}
.flower{bottom:-4px;width:44px;transform-origin:50% 100%;animation:sway 4s ease-in-out infinite alternate}
.flower path{fill:none;stroke:color-mix(in srgb,var(--good) 70%,var(--bg));stroke-width:4;stroke-linecap:round}.flower g{fill:var(--f)}.flower circle.y{fill:#FFD23F}
.bf{width:34px;height:28px;animation:wander 22s ease-in-out infinite alternate}
.bf b{position:absolute;top:0;width:17px;height:28px;background:var(--f);animation:flap .42s ease-in-out infinite alternate}
.bf b:first-child{left:0;border-radius:80% 20% 30% 70%;transform-origin:100% 50%}.bf b:last-child{right:0;border-radius:20% 80% 70% 30%;transform-origin:0 50%}
@keyframes flap{to{transform:scaleX(.25)}}
@keyframes wander{0%{transform:translate(0,0) rotate(12deg)}25%{transform:translate(24cqi,-70px) rotate(-8deg)}50%{transform:translate(48cqi,30px) rotate(16deg)}75%{transform:translate(30cqi,110px) rotate(-14deg)}100%{transform:translate(66cqi,-20px) rotate(10deg)}}
.spark{width:14px;height:14px;border-radius:50%;background:radial-gradient(circle,#FFF6B0 0 18%,rgba(255,224,102,.5) 30%,transparent 70%);animation:wander 30s ease-in-out infinite alternate,twinkle 2.6s ease-in-out infinite}
/* space */
.dark .star{background:color-mix(in srgb,var(--ink) 70%,var(--pc))}.space:not(.dark) .star{background:#fff;width:7px;height:7px}
.planet{right:-34px;top:70px;width:clamp(150px,34cqi,260px);animation:hover 14s ease-in-out infinite;--y:-18px;--t:-4deg}
.planet .a{fill:var(--pc)}.planet .b{fill:color-mix(in srgb,var(--pc) 72%,var(--acc))}.planet .r{fill:none;stroke:color-mix(in srgb,var(--acc) 55%,var(--bg));stroke-width:7}
.moon{left:8%;bottom:12%;width:86px;animation:hover 11s ease-in-out infinite;--t:8deg}.moon .a{fill:color-mix(in srgb,var(--mute) 45%,var(--bg))}.moon .b{fill:color-mix(in srgb,var(--mute) 62%,var(--bg))}
.rocket{left:-90px;bottom:-120px;width:64px;height:110px;animation:launch 26s cubic-bezier(.45,.05,.6,1) infinite}
@keyframes launch{0%,12%{transform:translate(0,0) rotate(38deg)}70%,100%{transform:translate(calc(100cqi + 200px),-120vh) rotate(48deg)}}
.rocket svg{width:100%;inset:0}.rocket .fl{transform-origin:50% 72%;transform-box:view-box;animation:burn .16s linear infinite alternate}@keyframes burn{to{transform:scaleY(1.35)}}
/* under the sea */
.weed{bottom:-6px;width:46px;transform-origin:50% 100%;animation:sway 5s ease-in-out infinite alternate;--a:-6deg;--b:6deg}.weed path{fill:none;stroke:color-mix(in srgb,var(--good) 45%,var(--bg));stroke-width:9;stroke-linecap:round}
.fish{left:-120px;width:72px;height:44px;animation:across 34s linear infinite}.fish.l{left:auto;right:-120px;animation-name:back}.fish.l svg{scale:-1 1}
.fish svg{width:100%;inset:0;animation:hover 3.4s ease-in-out infinite;--y:-12px;--t:0deg}.fish .a{fill:color-mix(in srgb,var(--f) 62%,var(--bg))}.fish .tail{transform-origin:22px 22px;animation:tail .5s ease-in-out infinite alternate}@keyframes tail{to{transform:scaleX(.6)}}
/* jungle */
.leaf{width:clamp(130px,30cqi,240px);transform-origin:50% 100%;animation:sway 7s ease-in-out infinite alternate}.leaf .a{fill:color-mix(in srgb,var(--good) var(--m,30%),var(--bg))}.leaf .v{fill:none;stroke:var(--bg);stroke-width:2.4;opacity:.55}
.vine{top:-10px;width:40px;transform-origin:50% 0;animation:sway 6s ease-in-out infinite alternate}.vine path{fill:none;stroke:color-mix(in srgb,var(--good) 40%,var(--bg));stroke-width:4}.vine ellipse{fill:color-mix(in srgb,var(--good) 40%,var(--bg))}
/* arcade */
.pix{left:-200px;width:150px;animation:across 60s steps(150) infinite}.pix rect{fill:color-mix(in srgb,var(--pc) 42%,var(--bg))}
.brick{left:0;right:-64px;bottom:0;height:48px;background:linear-gradient(color-mix(in srgb,var(--pri) 46%,var(--bg)) 0 8px,transparent 8px),repeating-linear-gradient(90deg,color-mix(in srgb,var(--pri) 24%,var(--bg)) 0 28px,color-mix(in srgb,var(--pri) 34%,var(--bg)) 28px 32px);animation:roll 3s steps(16) infinite}@keyframes roll{to{transform:translateX(-32px)}}
.inv{bottom:48px;width:48px;animation:hop 1.1s steps(6) infinite alternate}.inv rect{fill:color-mix(in srgb,var(--f) 60%,var(--bg))}@keyframes hop{to{transform:translateY(-34px)}}
.dot{width:8px;height:8px;background:color-mix(in srgb,var(--acc) 50%,var(--bg));animation:blink 1.8s steps(2) infinite}@keyframes blink{50%{opacity:.2}}
/* glow */
.blob+.blob+.blob{background:radial-gradient(circle,color-mix(in srgb,var(--acc) 30%,transparent),transparent 66%);animation-duration:42s;animation-direction:alternate;animation-delay:-14s}
/* sunset drive */
.haze{inset:0;background:linear-gradient(transparent 30%,color-mix(in srgb,var(--pc) 42%,transparent) 72%,transparent 73%)}
.disc{left:50%;bottom:27%;width:clamp(180px,52cqi,360px);aspect-ratio:1;translate:-50% 38%;border-radius:50%;background:linear-gradient(color-mix(in srgb,var(--pc) 72%,var(--bg)),color-mix(in srgb,var(--pri) 58%,var(--bg)) 70%);-webkit-mask:linear-gradient(#000 44%,transparent 44% 46%,#000 46% 54%,transparent 54% 57.5%,#000 57.5% 64%,transparent 64%);mask:linear-gradient(#000 44%,transparent 44% 46%,#000 46% 54%,transparent 54% 57.5%,#000 57.5% 64%,transparent 64%);animation:glow 9s ease-in-out infinite}
.floor{left:0;right:0;bottom:0;height:27%;overflow:hidden;background:color-mix(in srgb,var(--pri) 14%,var(--bg));perspective:160px;perspective-origin:50% 0}
.floor b{position:absolute;left:-150%;right:-150%;top:-48px;height:480px;transform-origin:50% 48px;transform:rotateX(58deg);background:linear-gradient(color-mix(in srgb,var(--pri) 50%,var(--bg)) 0 2px,transparent 2px) 0 0/48px 48px,linear-gradient(90deg,color-mix(in srgb,var(--pri) 50%,var(--bg)) 0 2px,transparent 2px) 50% 0/48px 48px;animation:drive 1.8s linear infinite}@keyframes drive{to{transform:rotateX(58deg) translateY(48px)}}
.palm{bottom:20%;width:clamp(110px,26cqi,200px);transform-origin:50% 100%;animation:sway 6s ease-in-out infinite alternate;--a:-1.5deg;--b:2deg}.palm *{fill:color-mix(in srgb,var(--acc) 38%,var(--bg))}
/* night city */
.tower{fill:color-mix(in srgb,var(--mute) 20%,var(--bg))}.tower.f{fill:color-mix(in srgb,var(--mute) 34%,var(--bg))}
.win{fill:color-mix(in srgb,#FFD64F 72%,var(--bg))}.win.on{animation:lamp 7s steps(1) infinite}@keyframes lamp{0%,60%{opacity:1}61%,100%{opacity:.12}}
.city:not(.dark) .win{fill:color-mix(in srgb,var(--surf) 80%,var(--bg))}
.orb{right:12%;top:80px;width:96px;height:96px;border-radius:50%;background:color-mix(in srgb,#FFD64F 46%,var(--bg));box-shadow:0 0 0 22px color-mix(in srgb,#FFD64F 12%,transparent),0 0 0 50px color-mix(in srgb,#FFD64F 6%,transparent);animation:glow 8s ease-in-out infinite}
.plane{left:-40px;top:24%;width:6px;height:6px;border-radius:50%;background:var(--acc);animation:across 38s linear infinite}.plane:after{content:"";position:absolute;right:6px;top:2px;width:70px;height:2px;background:linear-gradient(90deg,transparent,color-mix(in srgb,var(--acc) 60%,transparent))}
/* garden */
.branch{right:-30px;top:-20px;width:clamp(190px,44cqi,380px);transform-origin:100% 0;animation:sway 9s ease-in-out infinite alternate;--a:-2deg;--b:3deg}.branch path{fill:none;stroke:color-mix(in srgb,var(--pri) 24%,var(--bg));stroke-width:3;stroke-linecap:round}.branch ellipse{fill:color-mix(in srgb,var(--pri) 20%,var(--bg))}
.fall{top:-40px;width:18px;height:11px;border-radius:80% 0;background:color-mix(in srgb,var(--pri) 34%,var(--bg));animation:fall 24s linear infinite}
@keyframes fall{0%{transform:translate(0,0) rotate(0)}25%{transform:translate(50px,28vh) rotate(150deg)}50%{transform:translate(-20px,56vh) rotate(260deg)}75%{transform:translate(40px,84vh) rotate(420deg)}100%{transform:translate(0,115vh) rotate(560deg)}}
/* northern lights */
.aur{left:-25%;width:150%;height:46%;border-radius:50%;filter:blur(34px);opacity:.5;background:linear-gradient(90deg,transparent,color-mix(in srgb,var(--c) 60%,transparent) 30%,color-mix(in srgb,var(--c) 30%,transparent) 50%,color-mix(in srgb,var(--c) 64%,transparent) 72%,transparent);animation:veil 19s ease-in-out infinite alternate;will-change:transform}
@keyframes veil{0%{transform:translate(-10%,0) rotate(-9deg) scaleY(.5)}50%{transform:translate(6%,26px) rotate(-3deg) scaleY(.95)}100%{transform:translate(12%,-12px) rotate(-13deg) scaleY(.65)}}
.nordic{--l1:#5FE3C0;--l2:#B79CFF;--l3:#8FE8A8}.nordic.dark{--l1:#2BE5A8;--l2:#8A63FF;--l3:#43E67E}.nordic:not(.dark) .aur{opacity:.62}
.pine{fill:color-mix(in srgb,var(--pri) 16%,var(--bg))}.pine.f{fill:color-mix(in srgb,var(--pri) 26%,var(--bg))}
/* mountains */
.ridge{fill:color-mix(in srgb,var(--m) var(--q),var(--bg))}
.dawn{left:58%;top:22%;width:clamp(110px,26cqi,190px);aspect-ratio:1;border-radius:50%;background:color-mix(in srgb,var(--pc) 78%,var(--bg));animation:dawn 40s ease-in-out infinite alternate}@keyframes dawn{to{transform:translateY(-70px)}}
.mist{left:-40%;width:180%;height:90px;background:radial-gradient(closest-side,color-mix(in srgb,var(--bg) 85%,transparent),transparent);animation:mist 30s ease-in-out infinite alternate}@keyframes mist{to{transform:translateX(24%)}}
/* sand and blueprint: hardly there */
.rake{inset:auto 0 0 0;width:100%;height:100%}.rake g{fill:none;stroke:color-mix(in srgb,var(--mute) 24%,var(--bg));stroke-width:1.6;animation:rake 18s ease-in-out infinite alternate}.rake g+g{animation-direction:alternate-reverse}.rake .st{fill:color-mix(in srgb,var(--mute) 38%,var(--bg))}@keyframes rake{to{transform:translate(10px,-6px)}}
.squares{inset:0;background:linear-gradient(color-mix(in srgb,var(--pri) 11%,transparent) 1px,transparent 1px) 0 0/28px 28px,linear-gradient(90deg,color-mix(in srgb,var(--pri) 11%,transparent) 1px,transparent 1px) 0 0/28px 28px}
.draft{right:-90px;bottom:4%;width:clamp(260px,60cqi,460px);animation:turn 120s linear infinite}.draft *{fill:none;stroke:color-mix(in srgb,var(--pri) 24%,var(--bg));stroke-width:1}.draft.k{right:auto;left:-60px;top:18%;bottom:auto;width:180px;animation-duration:80s;animation-direction:reverse}
.flame{transform-origin:50% 90%;animation:flame 1.5s ease-in-out infinite;color:var(--acc)}
@keyframes flame{0%,100%{transform:none}30%{transform:scale(1.08,.94) rotate(-3deg)}60%{transform:scale(.95,1.1) rotate(3deg)}}

/* a new level, or a goal reached */
.cheer{position:fixed;inset:0;z-index:30;display:grid;place-items:center;align-content:center;gap:20px;text-align:center;background:color-mix(in srgb,var(--bg) 88%,transparent);animation:fade .3s;font-family:var(--font)}
.cheer.bye{opacity:0;transition:opacity .35s}
.cheer .medal{position:relative;width:min(56vw,260px);aspect-ratio:1;display:grid;place-items:center;animation:medal 1s var(--spring)}
.cheer .medal>*{grid-area:1/1}.cheer .medal .shape{width:100%;height:100%;fill:var(--pc);animation:turn 14s linear infinite}
.cheer .medal b{font-size:min(24vw,110px);font-weight:800;line-height:1;color:var(--on-pc);position:relative}.cheer .medal ha-icon{--mdc-icon-size:min(24vw,110px);color:var(--on-pc);position:relative}
.cheer h1{animation:pop .6s .25s var(--spring) both}
@keyframes medal{0%{transform:scale(0) rotate(-200deg)}}
@keyframes turn{to{transform:rotate(360deg)}}

/* the cast of the newer looks: an outer part that travels and an inner part that wiggles */
.sky .act{position:absolute}.act svg{inset:0;width:100%;height:100%}
.a-go{left:-330px;animation:a-go 40s linear infinite}@keyframes a-go{to{transform:translateX(calc(100cqi + 660px))}}
.a-come{right:-330px;animation:a-come 40s linear infinite}@keyframes a-come{to{transform:translateX(calc(-100cqi - 660px))}}
.a-drop{top:-100px;animation:a-drop 20s linear infinite}@keyframes a-drop{to{transform:translateY(calc(var(--sh,100vh) + 200px)) rotate(var(--spin,200deg))}}
.a-lift{bottom:-120px;animation:a-lift 34s linear infinite}@keyframes a-lift{25%{transform:translate(16px,calc(var(--sh,100vh)*-.3))}50%{transform:translate(-12px,calc(var(--sh,100vh)*-.6))}75%{transform:translate(14px,calc(var(--sh,100vh)*-.9))}to{transform:translate(0,calc(var(--sh,100vh)*-1.1 - 160px))}}
.a-peek{animation:a-peek 12s ease-in-out infinite}@keyframes a-peek{0%,8%,92%,100%{transform:translateY(86%)}20%,78%{transform:none}}
.act .a-wad{transform-origin:50% 100%;animation:a-wad .62s ease-in-out infinite alternate}@keyframes a-wad{from{transform:rotate(-4deg)}to{transform:rotate(4deg) translateY(-2px)}}
.act .a-hop{animation:a-hop 1.1s cubic-bezier(.3,0,.5,1) infinite}@keyframes a-hop{0%,30%,100%{transform:none}60%{transform:translateY(-34px) rotate(-6deg)}}
.act .a-leap{animation:a-leap 2.2s cubic-bezier(.3,0,.5,1) infinite}@keyframes a-leap{0%,20%,100%{transform:none}55%{transform:translateY(-90px) rotate(18deg)}}
.act .a-bob{animation:hover 3.6s ease-in-out infinite;--y:-9px;--t:3deg}.act .a-float{animation:hover 5s ease-in-out infinite;--y:-26px;--t:-6deg}
.act .a-chug{animation:a-chug .3s ease-in-out infinite alternate}@keyframes a-chug{to{transform:translateY(-2px)}}
.act .a-rock{transform-origin:50% 90%;animation:sway 4.4s ease-in-out infinite alternate;--a:-5deg;--b:5deg}
.act .a-swing{transform-origin:50% 100%;animation:sway 5s ease-in-out infinite alternate;--a:-2.5deg;--b:2.5deg}
.act .a-nod{transform-origin:50% 100%;animation:sway .8s ease-in-out infinite alternate;--a:-2deg;--b:2deg}
.act .a-spin{animation:turn 3.4s linear infinite}.act .a-whirl{animation:turn .7s linear infinite}
.act .a-flit{animation:a-flit .5s ease-in-out infinite alternate}@keyframes a-flit{to{transform:scaleY(.5) translateY(-4px)}}
.act .a-squish{transform-origin:50% 100%;animation:a-squish 1.7s ease-in-out infinite}@keyframes a-squish{0%,100%{transform:scale(1.08,.9)}45%{transform:scale(.94,1.08) translateY(-20px)}70%{transform:none}}
.act [data-k="1"]{animation-delay:-1.1s}.act [data-k="2"]{animation-delay:-.5s}.act [data-k="3"]{animation-delay:-1.4s}
.a-eye,.a-turn,.a-wing,.a-tail,.a-arm,.a-paw,.a-oar{transform-box:fill-box;transform-origin:50% 50%}
/* drawn parts are repainted at every step, so a blink is two steps and a lamp six */
.a-eye{animation:a-eye 4.7s step-end infinite}@keyframes a-eye{0%,97%{transform:none}94%{transform:scaleY(.08)}}
.a-turn{animation:turn 2.2s linear infinite}.a-wing{transform-origin:100% 100%;animation:a-wing .7s ease-in-out infinite alternate}@keyframes a-wing{to{transform:scaleY(.35) rotate(-14deg)}}
.a-tail{transform-origin:100% 100%;animation:sway 1.8s ease-in-out infinite alternate;--a:-9deg;--b:9deg}.a-arm{transform-origin:0 100%;animation:sway .7s ease-in-out infinite alternate;--a:-24deg;--b:18deg}
.a-paw{transform-origin:0 50%;animation:a-paw 7s ease-in-out infinite}@keyframes a-paw{0%,50%,100%{transform:scaleX(.55)}60%{transform:none}66%{transform:scaleX(.7)}74%{transform:scaleX(1.12)}}
.a-nudge{animation:a-nudge 7s ease-in-out infinite}@keyframes a-nudge{0%,56%{transform:none}62%{transform:translateX(5px) rotate(4deg)}70%{transform:translateX(5px)}78%,92%{transform:translateX(15px) rotate(-3deg)}100%{transform:none}}
.a-oar{transform-origin:0 0;animation:sway 1.9s ease-in-out infinite alternate;--a:-16deg;--b:14deg}
.a-lamp{animation:a-lamp 1.6s steps(6) infinite}@keyframes a-lamp{50%{opacity:.3}}.a-glint{animation:a-glint 2.8s ease-in-out infinite}@keyframes a-glint{0%,100%{opacity:.08}50%{opacity:.9}}
.a-stalk{bottom:-6px;transform-origin:50% 100%;animation:sway 5s ease-in-out infinite alternate;--a:-3.5deg;--b:3.5deg}
.a-gear{animation:turn 26s linear infinite}.a-gear.b{animation-direction:reverse;animation-duration:15s}.a-gear.slow{animation-duration:150s}
.a-breath{transform-origin:50% 100%;animation:a-breath 13s ease-in-out infinite alternate}@keyframes a-breath{to{transform:scale(1.07)}}
.a-drift{animation:a-drift 40s ease-in-out infinite alternate}@keyframes a-drift{to{transform:translateX(-25%)}}
.a-sea{animation:a-sea 9s linear infinite}@keyframes a-sea{to{transform:translateX(-12.5%)}}
.a-puff{width:22px;height:22px;border-radius:50%;background:color-mix(in srgb,var(--mute) 26%,var(--bg));animation:a-puff 6s ease-out infinite}@keyframes a-puff{from{transform:none;opacity:.9}to{transform:translate(-34px,-130px) scale(2.8);opacity:0}}
.a-steam{width:26px;height:70px;border-radius:50%;background:radial-gradient(closest-side,rgba(255,255,255,.85),transparent);opacity:0;animation:a-steam 8s ease-in-out infinite}.dark .a-steam{background:radial-gradient(closest-side,rgba(255,255,255,.26),transparent)}@keyframes a-steam{30%{opacity:.8}100%{transform:translate(12px,-150px) scale(2.2,1.6);opacity:0}}
.bit{width:7px;height:20px;border-radius:4px;background:color-mix(in srgb,var(--f) 72%,var(--bg))}.flake{width:11px;height:11px;border-radius:50%;background:#fff;opacity:.85}.dark .flake{opacity:.4}
.a-goo{left:0;top:0;width:100%;height:150px;transform-origin:50% 0;animation:a-goo 7s ease-in-out infinite alternate}@keyframes a-goo{from{transform:scaleY(.72)}to{transform:scaleY(1.12)}}
.a-rain{top:-60px;width:2px;height:34px;border-radius:2px;background:linear-gradient(transparent,color-mix(in srgb,var(--pri) 42%,var(--bg)));animation:a-rain 1.8s linear infinite}@keyframes a-rain{to{transform:translateY(calc(var(--sh,100vh) + 80px))}}
.sill{left:0;right:0;bottom:0;height:28px;background:color-mix(in srgb,var(--pc) 34%,var(--bg))}
.a-note{font:700 24px var(--font);color:color-mix(in srgb,var(--acc) 72%,var(--bg));opacity:0;animation:a-note 4.8s ease-out infinite}@keyframes a-note{20%{opacity:1}100%{transform:translate(34px,-120px) rotate(20deg);opacity:0}}
.sky .bars{left:0;right:0;bottom:0;height:120px;display:flex;align-items:flex-end;gap:5px;padding:0 6px}.bars b{flex:1;height:100%;border-radius:5px 5px 0 0;background:color-mix(in srgb,var(--f) 36%,var(--bg));transform-origin:50% 100%;animation:a-bar 1s ease-in-out infinite alternate}@keyframes a-bar{from{transform:scaleY(.14)}to{transform:scaleY(.86)}}
.a-lava{border-radius:46% 54% 52% 48%/54% 48% 52% 46%;top:100%;background:radial-gradient(circle at 36% 28%,color-mix(in srgb,var(--f) 34%,var(--bg)),color-mix(in srgb,var(--f) 54%,var(--bg)));opacity:.72;animation:a-lava 24s ease-in-out infinite}.a-lava.b{animation-direction:reverse}
@keyframes a-lava{0%,100%{transform:translateY(-20px) scale(1.2,.7)}25%{transform:translate(16px,calc(var(--sh,100vh)*-.5)) scale(.92,1.14) rotate(16deg)}50%{transform:translate(-8px,calc(var(--sh,100vh)*-1 - 40px)) scale(1.2,.75)}75%{transform:translate(-18px,calc(var(--sh,100vh)*-.6)) scale(1.06,.96) rotate(-14deg)}}
.pool{left:-10%;right:-10%;bottom:-40px;height:90px;border-radius:50%;background:color-mix(in srgb,var(--pri) 46%,var(--bg));animation:glow 8s ease-in-out infinite}.pool.t{bottom:auto;top:-56px;height:80px;background:color-mix(in srgb,var(--pc) 40%,var(--bg))}
.a-pearl{bottom:-60px;border-radius:50%;background:radial-gradient(circle at 34% 28%,#8A5B47,#4A2C22 60%);opacity:.6;animation:a-lift 20s linear infinite}.a-pearl svg{inset:0;width:100%}
.a-spot{aspect-ratio:1;border-radius:50%;background:radial-gradient(circle,color-mix(in srgb,var(--f) 52%,transparent),transparent 68%);animation:a-spot 11s ease-in-out infinite alternate}@keyframes a-spot{25%{transform:translate(30cqi,-60px) scale(1.3)}60%{transform:translate(-24cqi,90px) scale(.8)}100%{transform:translate(18cqi,160px) scale(1.2)}}
.a-ball{right:9%;top:-30px;width:clamp(96px,26cqi,150px);transform-origin:50% 0;animation:sway 4.6s ease-in-out infinite alternate;--a:-5deg;--b:5deg}
.paper{inset:0;background:linear-gradient(color-mix(in srgb,var(--pri) 16%,transparent) 1px,transparent 1px) 0 0/100% 30px,linear-gradient(90deg,transparent 34px,color-mix(in srgb,var(--acc) 30%,transparent) 34px 35.5px,transparent 35.5px)}
.a-scrib{animation:a-scrib .9s steps(1) infinite}@keyframes a-scrib{33%{transform:rotate(2.4deg) scale(1.02)}66%{transform:rotate(-2deg) skewX(2deg)}}
.water{left:0;right:0;bottom:0;height:28.4%;background:linear-gradient(color-mix(in srgb,var(--pc) 44%,var(--bg)),color-mix(in srgb,var(--pri) 24%,var(--bg)))}.water b{position:absolute;height:2.5px;border-radius:2px;background:color-mix(in srgb,var(--surf) 70%,var(--pc));opacity:.7;animation:a-shim 7s ease-in-out infinite}@keyframes a-shim{50%{transform:translateX(34px) scaleX(.4);opacity:.2}}
.rope{left:0;right:0;height:100px}.a-peg{transform-origin:50% 0;animation:sway 3.2s ease-in-out infinite alternate;--a:-5deg;--b:7deg}
.shelf{left:0;right:0;height:9px;background:color-mix(in srgb,var(--pri) 26%,var(--bg));box-shadow:0 5px 0 color-mix(in srgb,var(--pri) 12%,var(--bg))}
.beam{right:calc(4% + 70px);bottom:calc(5% + 198px);width:0;height:0;animation:a-beam 12s ease-in-out infinite alternate}.beam:before{content:"";position:absolute;right:0;top:-60px;width:min(560px,120cqi);height:120px;background:linear-gradient(270deg,color-mix(in srgb,#FFE3A0 46%,transparent),transparent);clip-path:polygon(100% 46%,100% 54%,0 100%,0 0)}@keyframes a-beam{from{transform:rotate(-14deg)}to{transform:rotate(52deg)}}
.lake .dawn{background:color-mix(in srgb,#FFDFA6 62%,var(--bg))}.ghosts .orb,.ninjas .orb{right:10%}
/* the coloured clean looks: a little more than black and white */
:is(.sage,.fog,.rose,.lavender,.clay,.butter,.plum).app{--r:20px;--rs:12px;--coin:var(--pri);--gem:var(--pri)}:is(.sage,.fog,.rose,.lavender,.clay,.butter,.plum) .pic{color:var(--pri)}
:is(.sage,.fog,.rose,.lavender,.clay,.butter,.plum).app :is(.btn,.chip,.tabs,.tabs button){border-radius:22px}

/* sections */
.sec{display:grid;gap:10px;grid-template-columns:minmax(0,1fr)}
.sec>header{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:48px;padding:0 4px}
.sec{gap:4px}
.box{background:var(--surf);border-radius:var(--r);padding:20px}
.clean .box{padding:16px}
.empty{display:flex;align-items:center;gap:14px;padding:20px;border-radius:var(--r);background:var(--surf);color:var(--mute)}
.renew{padding:10px 10px 10px 16px}.renew .btn{min-height:44px}
.wave{display:flex;align-items:center;gap:6px;width:100%;height:14px;flex:none}
.wave i{height:14px;flex:none;max-width:100%;background:var(--pri);transition:width 1s var(--glide);--w:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='32' height='14'%3E%3Cpath d='M-8 7Q0 -2 8 7T24 7T40 7' fill='none' stroke='%23000' stroke-width='4.6'/%3E%3C/svg%3E");-webkit-mask:var(--w) 0 50%/32px 14px repeat-x;mask:var(--w) 0 50%/32px 14px repeat-x}
.wave s{flex:1;height:5px;border-radius:3px;background:color-mix(in srgb,var(--pri) 24%,transparent)}
.chips{display:flex;flex-wrap:wrap;gap:8px}
.chip{display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:0 16px;border-radius:14px;background:var(--surf2);font-weight:550;overflow:hidden;transition:border-radius .35s var(--spring),background .2s}
.chip[aria-pressed=true]{background:var(--pri);color:var(--on-pri);border-radius:22px}
.chip .av{margin-left:-10px;--s:32px}
.chip.sq{width:48px;height:48px;padding:0;justify-content:center}
.stats{display:flex;flex-wrap:wrap;gap:8px 10px}
.stat{display:inline-flex;align-items:center;gap:8px;min-height:40px;padding:0 16px 0 12px;border-radius:20px;background:var(--surf);font-weight:600}
.stat ha-icon{color:var(--acc)}
.adult .stat,.clean .stat{background:none;padding:0 12px 0 0}

/* bottom sheet */
dialog{border:0;padding:0;margin:auto auto 0;width:min(640px,100%);max-width:none;max-height:92dvh;background:var(--bg);color:inherit;border-radius:32px 32px 0 0;overflow:hidden;font:inherit}
dialog[open]{display:flex;flex-direction:column;animation:up .45s var(--glide)}
dialog::backdrop{background:rgba(0,0,0,.5);animation:fade .3s}
@keyframes up{from{transform:translateY(60%);opacity:.4}}
@keyframes fade{from{opacity:0}}
.sheet{display:grid;gap:20px;padding:0 24px 16px;overflow:auto;grid-template-columns:minmax(0,1fr)}
dialog{touch-action:pan-y}
/* kept in the window, also when the dashboard behind it is scrolled */
dialog,.sky~dialog{position:fixed}
dialog:before{content:"";flex:none;width:36px;height:4px;border-radius:2px;background:var(--mute);opacity:.6;margin:12px auto}
.bar{display:flex;justify-content:flex-end;align-items:center;gap:8px;flex-wrap:wrap;padding:12px 24px calc(16px + var(--safe-area-inset-bottom,env(safe-area-inset-bottom,0px)));flex:none}
.bar .btn{white-space:nowrap}.bar .danger{margin-right:auto}
@media(min-width:720px){dialog{margin:auto;border-radius:32px;max-height:86dvh}@keyframes up{from{transform:scale(.92);opacity:0}}dialog:before{visibility:hidden;margin:6px}}
.oops{margin:0;padding:12px 24px 0;color:var(--bad);font-weight:600}
.f{display:grid;gap:8px;min-width:0}
.f>span,.f>label{font-weight:600;font-size:.92em}
.in{width:100%;min-height:52px;padding:12px 16px;border-radius:16px;border:2px solid transparent;background:var(--surf);outline:0;color-scheme:light}
.dark .in{color-scheme:dark}.dark option{background:var(--surf)}
.in:focus{border-color:var(--pri)}
textarea.in{resize:vertical;min-height:76px}
.two{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.sw{display:flex;align-items:center;gap:16px;min-height:48px;width:100%}
.sw i{width:52px;height:32px;border-radius:16px;border:2px solid var(--mute);position:relative;flex:none;transition:background .25s,border-color .25s}
.sw i:after{content:"";position:absolute;left:6px;top:50%;width:16px;height:16px;margin-top:-8px;border-radius:50%;background:var(--mute);transition:transform .35s var(--spring),background .2s,box-shadow .2s}
.sw[aria-checked=true] i{background:var(--pri);border-color:var(--pri)}
.sw[aria-checked=true] i:after{transform:translateX(20px);background:var(--on-pri);box-shadow:0 0 0 4px var(--on-pri)}

/* message with undo */
.app.layer{background:none;container-type:normal;position:static}
.snack{position:fixed;z-index:20;left:50%;bottom:calc(24px + var(--safe-area-inset-bottom,env(safe-area-inset-bottom,0px)));translate:-50% 0;display:flex;align-items:center;gap:8px;width:max-content;max-width:min(560px,calc(100vw - 32px));min-height:52px;padding:6px 8px 6px 20px;border-radius:18px;background:var(--ink);color:var(--bg);font-weight:500;animation:pop .45s var(--spring)}
.snack .btn{color:inherit;text-decoration:underline;text-underline-offset:4px;min-height:44px;white-space:nowrap}
@keyframes pop{from{transform:translateY(80px) scale(.9);opacity:0}}

/* looks to choose from */
.looks{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}@media(min-width:560px){.looks{grid-template-columns:repeat(auto-fill,minmax(128px,1fr))}.lookb{min-height:176px}}dialog:has(>.s-looks){width:min(860px,100%)}
.lookb{display:flex;align-items:flex-end;min-height:148px;padding:10px;background:var(--bg);color:var(--ink);font-family:var(--font);font-weight:650;border-radius:22px;box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--ink) 14%,transparent);overflow:hidden;container-type:inline-size;transition:transform .35s var(--spring);content-visibility:auto;contain-intrinsic-size:auto 148px}
.lookb:active{transform:scale(.96)}
.lookb .sky{--sh:440px;inset:0 auto auto 0;width:250%;height:250%;transform:scale(.4);transform-origin:0 0}
.lookb>span:not(.rip){display:flex;align-items:center;gap:6px;max-width:100%;padding:6px min(10px,7cqi);border-radius:12px;background:var(--surf);line-height:1.15;font-size:clamp(11px,12cqi,14px);overflow-wrap:anywhere}
.lookb>i{position:absolute;right:10px;top:10px;width:18px;height:18px;border-radius:50%;background:var(--pri);box-shadow:-13px 0 0 -1px var(--pc),-24px 0 0 -2px var(--acc);z-index:1}
.lookb[aria-pressed=true]:after{content:"";position:absolute;inset:0;border-radius:inherit;box-shadow:inset 0 0 0 4px var(--pri);z-index:2}

.vh{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
@media (prefers-reduced-motion:reduce){*,*:before,*:after{animation-duration:.01ms!important;animation-delay:0s!important;transition-duration:.01ms!important}}
`;

// ── the scenery ──────────────────────────────────────────────────────────
const many = (n, f) => Array.from({ length: n }, (_, k) => f(k)).join('');
const draw = (cls, w, hh, body, style = '', fit = 'xMidYMax meet') => `<svg class="${cls}" viewBox="0 0 ${w} ${hh}" preserveAspectRatio="${fit}" style="${style}">${body}</svg>`;
const stars = (n, high = 420) => many(n, (k) => `<i class="star" style="left:${(k * 37 + 9) % 97}%;top:${(k * 53) % high + 16}px;animation-delay:-${((k * 7) % 30) / 10}s"></i>`);
const sparks = (n) => many(n, (k) => `<i class="spark" style="left:${(k * 29) % 60}%;top:${18 + (k * 23) % 66}%;animation-delay:-${k * 5}s,-${(k * 0.7).toFixed(1)}s;animation-duration:${26 + k * 3}s,${2 + (k % 4) * 0.6}s"></i>`);
const INVADER = ['00100000100', '00010001000', '00111111100', '01101110110', '11111111111', '10111111101', '10100000101', '00011011000'];
const pixels = (rows) => rows.map((row, y) => [...row].map((c, x) => (c === '1' ? `<rect x="${x}" y="${y}" width="1.04" height="1.04"/>` : '')).join('')).join('');
const LEAF = '<path class="a" d="M100 240C60 200 4 170 12 100 40 104 44 92 24 74 34 40 60 14 100 2c40 12 66 38 76 72-20 18-16 30 12 26 8 70-48 100-88 140z"/><path class="v" d="M100 236V24M100 180L40 128M100 180l60-52M100 124L46 76M100 124l54-48M100 76L68 42M100 76l32-34"/>';
const towers = (seed, wide, tall, cls) => many(Math.ceil(400 / wide), (k) => { const t = tall * (0.45 + ((k * seed) % 11) / 18); return `<rect class="tower ${cls}" x="${k * wide}" y="${(160 - t).toFixed(1)}" width="${wide - (k % 3)}" height="${t.toFixed(1)}"/>`; });
const PINES = (n, seed, cls) => `<path class="pine ${cls}" d="M0 90V70${many(n, (k) => { const w = 400 / n, x = k * w, t = 18 + ((k * seed) % 26); return `L${(x + w * 0.1).toFixed(1)} 70L${(x + w / 2).toFixed(1)} ${70 - t}L${(x + w * 0.9).toFixed(1)} 70`; })}L400 70V90z"/>`;
// drawing helpers: a colour mixed into the background, so text on top stays easy to read
const tint = (f, p = 60) => `fill="color-mix(in srgb,${f} ${p}%,var(--bg))"`;
const line = (f, w = 3, p = 60) => `fill="none" stroke="color-mix(in srgb,${f} ${p}%,var(--bg))" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"`;
const eye = (x, y, r = 4) => `<g class="a-eye"><circle cx="${x}" cy="${y}" r="${r}" fill="#fff"/><circle cx="${x + r * 0.2}" cy="${y}" r="${r * 0.55}" fill="#26203A"/></g>`;
const bead = (x, y, r = 2.4) => `<circle class="a-eye" cx="${x}" cy="${y}" r="${r}" fill="#26203A"/>`;
const smile = (x, y, w = 8, c = '#26203A') => `<path d="M${x - w / 2} ${y}q${w / 2} ${w * 0.6} ${w} 0" fill="none" stroke="${c}" stroke-width="2.2" stroke-linecap="round"/>`;
// something that moves: the outer part travels, the inner part (its own class) wiggles
const actor = (cls, w, hh, body, css = '', inner = '') => `<i class="act ${cls}" style="width:${w}px;height:${hh}px;${css}">${draw(inner, w, hh, body)}</i>`;
const slow = (s, d = 0) => `animation-duration:${s}s;animation-delay:-${d}s;`;
const sea = (f, p, tall, s = 9, d = 0) => draw('land a-sea', 800, 60, `<path ${tint(f, p)} d="M0 14${'q25-14 50 0t50 0'.repeat(8)}V60H0z"/>`, `width:200%;height:${tall};${slow(s, d)}`, 'none');
const hills = (a = '30%', b = '22%') => `${draw('land hill', 400, 120, '<path d="M0 60C70 10 130 20 200 52s140 30 200-8v76H0z"/>', `height:${a}`, 'none')}${draw('land hill', 400, 120, '<path d="M0 78c60-26 120-26 190 0s150 24 210-10v52H0z"/>', `height:${b}`, 'none')}`;
const ground = (f, p, tall) => draw('land', 400, 60, `<path ${tint(f, p)} d="M0 18C80 0 150 4 220 14s120 8 180-6v52H0z"/>`, `height:${tall}`, 'none');
const clouds = (n = 2) => many(n, (k) => `<i class="cloud" style="top:${120 + k * 150}px"></i>`);
const ring = (n, f) => many(n, (k) => f(Math.cos((k * 2 * Math.PI) / n), Math.sin((k * 2 * Math.PI) / n), k));
const SHEEP = `<g ${tint('#FFFFFF', 88)}>${ring(8, (x, y) => `<circle cx="${(38 + x * 20).toFixed(1)}" cy="${(28 + y * 11).toFixed(1)}" r="11"/>`)}<ellipse cx="38" cy="28" rx="22" ry="13"/></g><path ${line('#4A3B52', 5, 80)} d="M28 42v12M48 42v12"/><ellipse cx="64" cy="25" rx="10" ry="12" ${tint('#4A3B52', 80)}/><path ${line('#4A3B52', 5, 80)} d="M57 17l-6-3M71 17l6-3"/>${eye(66, 22, 3.4)}<circle cx="62" cy="13" r="6" ${tint('#FFFFFF', 88)}/>`;
const DUCK = (cool) => `<path ${tint('#FFCB2E', 88)} d="M8 40c2-10 12-12 20-8 2-8-2-10 0-18C31 4 46 2 52 12c4 8 0 14-2 18 12 2 18 12 12 20-6 9-20 10-32 10S6 54 8 40z"/><path ${tint('#FF8A2B', 90)} d="M52 14l14 4-14 5z"/><path ${line('#E8A400', 3, 80)} d="M22 42q10 8 20 0"/>${cool ? '<path fill="#26203A" d="M36 11h9v5q-4 4-8 0zM47 11h8v5q-4 4-7 0zM34 10h22v2H34z"/>' : bead(45, 14, 2.8)}`;
const PENGUIN = `<ellipse cx="26" cy="38" rx="21" ry="27" ${tint('#2C3A63', 82)}/><ellipse cx="26" cy="44" rx="14" ry="19" ${tint('#FFFFFF', 92)}/><path ${tint('#2C3A63', 82)} d="M6 34q-8 12-2 22l7-9zM46 34q8 12 2 22l-7-9z"/><path ${tint('#FF9A2B', 90)} d="M12 66h11l-5-6zM29 66h11l-5-6zM21 27h10l-5 7z"/>${eye(19, 21, 4)}${eye(33, 21, 4)}`;
const CAPY = (hat) => `<path ${tint('#A9744A', 78)} d="M14 60c-6-20 6-36 28-36 6-10 20-16 34-12 14 3 18 14 16 24-2 9-10 12-20 12 4 6 4 10 3 14z"/><path ${tint('#7E5232', 80)} d="M80 18c10 0 14 8 12 16-2 6-8 8-14 6-4-8-4-16 2-22z"/><circle cx="50" cy="16" r="5" ${tint('#7E5232', 80)}/><path d="M62 24q5 3 9 0" fill="none" stroke="#3A2415" stroke-width="2.4" stroke-linecap="round"/><path d="M84 26v5" stroke="#3A2415" stroke-width="2"/>${hat ? `<circle cx="60" cy="4" r="9" ${tint('#FF9A2B', 92)}/><path ${tint('#3E8E3E', 90)} d="M60-5q6-6 10-2-4 5-10 2z"/>` : ''}`;
const CAT = (body, extra = '') => `<path class="a-tail" ${line(body, 7, 78)} d="M16 62C-4 60 0 38 10 34"/><path ${tint(body, 78)} d="M14 66c-2-24 8-36 24-36l-3-22 11 8q7-2 14 0l11-8-3 24c6 8 6 24 2 34z"/>`;
const GHOST = (f) => `<path ${tint(f, 84)} d="M8 74V34C8 14 20 4 34 4s26 10 26 30v40l-9-8-8 8-9-8-9 8-8-8z"/>${eye(26, 30, 5)}${eye(44, 30, 5)}<ellipse cx="35" cy="45" rx="5" ry="6.5" fill="#26203A" opacity=".8"/><circle cx="17" cy="41" r="4" ${tint('#FF8FA8', 70)}/><circle cx="52" cy="41" r="4" ${tint('#FF8FA8', 70)}/>`;
const ROBOT = (f, g) => `<path ${line(f, 4)} d="M40 16V6"/><circle class="a-lamp" cx="40" cy="5" r="5" ${tint(g, 95)}/><rect x="16" y="16" width="48" height="34" rx="9" ${tint(f, 72)}/><rect x="23" y="23" width="34" height="19" rx="7" fill="#26203A"/><g class="a-eye" ${tint(g, 95)}><circle cx="33" cy="32" r="4"/><circle cx="47" cy="32" r="4"/></g><rect x="20" y="54" width="40" height="32" rx="8" ${tint(f, 58)}/><circle cx="32" cy="66" r="4" ${tint(g, 85)}/><path ${line(g, 3, 85)} d="M42 63h11M42 70h8"/><path class="a-arm" ${line(f, 7, 66)} d="M62 60l12-12"/><path ${line(f, 7, 66)} d="M18 60L8 72M30 88v12M50 88v12"/>`;
const WHEEL = (x, y, r = 9) => `<g class="a-turn"><circle cx="${x}" cy="${y}" r="${r}" ${tint('#3B3550', 82)}/><path ${line('#FFFFFF', 2.4, 70)} d="M${x - r + 3} ${y}h${2 * r - 6}M${x} ${y - r + 3}v${2 * r - 6}"/></g>`;
const GEAR = (f) => `<g ${tint(f, 34)}>${many(8, (k) => `<rect x="42" y="0" width="16" height="22" rx="4" transform="rotate(${k * 45} 50 50)"/>`)}<path fill-rule="evenodd" d="M50 12a38 38 0 1 0 .1 0zM50 36a14 14 0 1 1-.1 0z"/></g>`;
const FOOD = [
  `<path ${tint('#F2A33C', 88)} d="M6 14Q36-4 66 14L36 74z"/><path ${tint('#FFD75E', 92)} d="M11 20Q36 6 61 20L36 68z"/><g ${tint('#D8402F', 86)}><circle cx="25" cy="25" r="6"/><circle cx="46" cy="27" r="6"/><circle cx="36" cy="51" r="5"/></g>${eye(30, 38, 4)}${eye(42, 38, 4)}${smile(36, 43)}`,
  `<circle cx="36" cy="38" r="33" ${tint('#E0A15A', 88)}/><path ${tint('#FF7FB0', 90)} d="M36 9c16 0 29 12 29 28 0 8-6 6-9 12s-9 2-14 7-10 0-16-1-6-8-12-11-7-4-7-9C7 20 20 9 36 9z"/><circle cx="36" cy="37" r="10" fill="var(--bg)"/><path ${line('#FFFFFF', 4, 92)} d="M18 26l4 4M52 22l4 5M20 45l5-2M50 50l4-4"/>${eye(27, 21, 4)}${eye(45, 21, 4)}`,
  `<path ${tint('#E0963E', 90)} d="M4 34C6 12 20 6 36 6s30 6 32 28z"/><path ${tint('#6FBF4B', 90)} d="M2 38q8-7 17 0t17 0 17 0 17 0v6H2z"/><rect x="4" y="44" width="64" height="11" rx="5" ${tint('#7A3F22', 90)}/><path ${tint('#E0963E', 90)} d="M5 58h62c0 10-6 13-14 13H19C11 71 5 68 5 58z"/>${eye(27, 23, 4.4)}${eye(45, 23, 4.4)}${smile(36, 28)}`,
  `<g ${tint('#FFD24A', 90)}><rect x="16" y="6" width="8" height="40" rx="2" transform="rotate(-10 20 26)"/><rect x="28" y="0" width="8" height="44" rx="2"/><rect x="40" y="4" width="8" height="40" rx="2" transform="rotate(6 44 24)"/><rect x="52" y="8" width="8" height="36" rx="2" transform="rotate(14 56 26)"/></g><path ${tint('#E5383B', 88)} d="M8 30q28 12 56 0l-7 44H15z"/>${eye(29, 50, 4.4)}${eye(43, 50, 4.4)}${smile(36, 56)}`,
];
const DOODLES = ['M20 4a16 16 0 1 0 .1 0M14 16v3M26 16v3M12 25q8 8 16 0', 'M20 3l5 11 12 1-9 8 3 12-11-6-11 6 3-12-9-8 12-1z', 'M4 32l-1-21 9 9 8-15 8 15 9-9-1 21z', 'M23 2L8 22h11l-4 16 17-22H21z', 'M20 35C-4 18 8 2 20 13 32 2 44 18 20 35z', 'M14 38V10q6-9 12 0v28M14 25H6v-9M26 22h8v-9M8 38h24', 'M20 9a11 11 0 1 0 .1 0M4 26C-4 34 14 32 28 22S42 8 32 11', 'M5 22q8-14 16 0t16 0M5 32q8-14 16 0t16 0M5 12q8-14 16 0t16 0'];
const SHIRT = (f) => `<path ${tint(f, 58)} d="M22 6l-18 10 7 16 9-4v42h40V28l9 4 7-16L58 6q-18 12-36 0z"/>`, PANTS = (f) => `<path ${tint(f, 58)} d="M20 6h40l6 68H48l-8-42-8 42H14z"/>`, SOCK = (f) => `<path ${tint(f, 62)} d="M28 6h20v34c0 6 14 10 16 18 2 9-6 12-14 10C36 64 28 56 28 44z"/><path ${line('#FFFFFF', 4, 60)} d="M28 14h20M28 22h20"/>`;
const PLAIN_SUN = '<i class="sun"></i>';
const SCENES = {
  tots: ({ dark }) => `<i class="cloud" style="top:120px"></i><i class="cloud" style="top:260px"></i><i class="cloud" style="top:460px"></i>${PLAIN_SUN}${dark ? stars(14) : ''}
    ${draw('balloon', 80, 112, '<path fill="var(--acc)" opacity=".5" d="M40 2c22 0 36 16 36 36 0 22-20 36-28 46H32C24 74 4 60 4 38 4 18 18 2 40 2z"/><path fill="var(--pc)" opacity=".8" d="M40 2c10 0 15 16 15 36 0 22-7 36-10 46H35c-3-10-10-24-10-46 0-20 5-36 15-36z"/><path stroke="var(--mute)" stroke-width="1.5" d="M33 84l2 12M47 84l-2 12"/><rect x="32" y="95" width="16" height="13" rx="4" fill="var(--mute)"/>')}`,
  meadow: ({ night, dark }) => `${PLAIN_SUN}${dark ? stars(10) : ''}
    ${draw('land hill', 400, 120, '<path d="M0 60C70 10 130 20 200 52s140 30 200-8v76H0z"/>', 'height:30%', 'none')}${draw('land hill', 400, 120, '<path d="M0 78c60-26 120-26 190 0s150 24 210-10v52H0z"/>', 'height:22%', 'none')}
    ${many(9, (k) => draw('flower', 40, 90, `<path d="M20 88Q${16 + (k % 3) * 4} 60 20 30M20 66q10-2 14-12"/><g style="--f:${['#FF8FB8', '#FFFFFF', '#B78CFF', '#FFA24D'][k % 4]}">${many(5, (j) => `<circle cx="${(20 + 9 * Math.sin(j * 1.2566)).toFixed(1)}" cy="${(20 - 9 * Math.cos(j * 1.2566)).toFixed(1)}" r="7.4"/>`)}</g><circle class="y" cx="20" cy="20" r="5.4"/>`, `left:${(k * 43 + 4) % 95}%;width:${30 + (k * 11) % 22}px;animation-delay:-${k * 0.9}s;animation-duration:${3.4 + (k % 4) * 0.7}s`))}
    ${night ? sparks(8) : many(3, (k) => `<i class="bf" style="--f:${['#FF7FB0', '#7C8CFF', '#FF9F43'][k]};left:${4 + k * 12}%;top:${26 + k * 19}%;animation-delay:-${k * 8}s"><b></b><b></b></i>`)}`,
  space: ({ dark }) => `${stars(dark ? 34 : 18, 900)}
    ${draw('planet', 200, 140, '<path class="r" d="M28 92C-14 112 20 122 90 98s110-66 82-70c-10-2-24 2-40 8"/><circle class="a" cx="100" cy="68" r="46"/><path class="b" d="M57 52c30 8 58 4 84-6 3 7 5 14 5 22-30 12-62 14-92 6 0-8 1-15 3-22z"/><path class="r" d="M28 92c-24 22 20 26 74 8 44-15 80-42 84-58"/>')}
    ${draw('moon', 80, 80, '<circle class="a" cx="40" cy="40" r="38"/><circle class="b" cx="28" cy="30" r="8"/><circle class="b" cx="54" cy="46" r="11"/><circle class="b" cx="32" cy="58" r="5"/>')}
    <i class="rocket">${draw('', 64, 110, '<path class="fl" fill="#FFB13D" d="M22 78h20L32 108z"/><path fill="var(--acc)" d="M14 82c-4-16 2-26 8-30v30zM50 82c4-16-2-26-8-30v30z"/><path fill="var(--surf)" stroke="var(--mute)" stroke-width="2" d="M32 2c14 14 18 34 14 78H18C14 36 18 16 32 2z"/><circle cx="32" cy="38" r="8" fill="var(--pri)"/>')}</i>`,
  kids: () => `${many(7, (k) => draw('weed', 40, 140, `<path d="M20 138C${4 + (k % 2) * 30} 110 ${36 - (k % 2) * 30} 80 20 ${40 + (k * 13) % 34}"/>`, `left:${(k * 31 + 2) % 94}%;animation-delay:-${k * 1.3}s`))}
    ${many(4, (k) => `<i class="fish${k % 2 ? ' l' : ''}" style="--f:${['var(--pc)', 'var(--pri)', 'var(--acc)', 'var(--good)'][k]};top:${22 + k * 18}%;scale:${1 - k * 0.12};animation-delay:-${k * 11 + 4}s;animation-duration:${30 + k * 7}s">${draw('', 72, 44, '<path class="a tail" d="M24 22L4 6q6 16 0 32z"/><path class="a" d="M16 22C28 4 52 2 68 22 52 42 28 40 16 22z"/><circle cx="56" cy="18" r="3.4" fill="var(--bg)"/>')}</i>`)}
    ${many(9, (k) => `<i class="bubble" style="left:${(k * 41 + 6) % 94}%;width:${18 + (k * 17) % 46}px;height:${18 + (k * 17) % 46}px;animation-duration:${17 + (k * 5) % 14}s;animation-delay:-${(k * 7) % 27}s"></i>`)}`,
  jungle: () => `${many(4, (k) => draw('vine', 40, 200, `<path d="M20 0Q${8 + (k % 2) * 24} 70 20 ${120 + k * 16}"/>${many(5, (j) => `<ellipse cx="${j % 2 ? 29 : 11}" cy="${24 + j * 24}" rx="10" ry="5.5" transform="rotate(${j % 2 ? -24 : 24} ${j % 2 ? 29 : 11} ${24 + j * 24})"/>`)}`, `left:${[12, 46, 63, 88][k]}%;animation-delay:-${k * 1.7}s`))}
    ${[['left:-70px;bottom:-60px;rotate:32deg;--m:32%', 0], ['right:-70px;bottom:-50px;rotate:-34deg;--m:26%', 2], ['left:12%;bottom:-150px;rotate:8deg;--m:20%', 4], ['right:14%;bottom:-160px;rotate:-10deg;--m:34%', 1], ['right:-90px;top:120px;rotate:-78deg;--m:18%', 3]].map(([css, d]) => draw('leaf', 200, 244, LEAF, `${css};animation-delay:-${d}s`)).join('')}
    ${sparks(9)}`,
  arcade: () => `${many(3, (k) => draw('pix', 15, 6, pixels(['000011110000000', '001111111110000', '011111111111110', '111111111111111']), `top:${[90, 230, 420][k]}px;scale:${1 - k * 0.2};animation-delay:-${k * 24}s;animation-duration:${60 + k * 18}s`))}
    ${many(12, (k) => `<i class="dot" style="left:${(k * 37 + 5) % 96}%;top:${(k * 61) % 640 + 30}px;animation-delay:-${(k * 0.37).toFixed(2)}s"></i>`)}
    ${many(4, (k) => draw('inv', 11, 8, pixels(INVADER), `--f:${['var(--pri)', 'var(--pc)', 'var(--acc)', 'var(--good)'][k]};left:${[8, 34, 62, 86][k]}%;animation-delay:-${k * 0.45}s`))}<i class="brick"></i>`,
  teen: () => '<i class="blob"></i><i class="blob"></i><i class="blob"></i>',
  sunset: ({ dark }) => `${dark ? stars(22, 380) : ''}<i class="haze"></i><i class="disc"></i><i class="floor"><b></b></i>
    ${[['left:-18px', 0], ['right:-26px;scale:-1 1', 3]].map(([css, d]) => draw('palm', 120, 200, '<path d="M56 200q-2-80 8-132l6 1q-8 60-4 131z"/><path d="M66 70C40 44 16 50 4 74c18-14 40-14 62-4zM66 70C52 36 30 22 8 28c26 6 42 20 58 42zM66 70C70 32 92 16 114 22 92 32 78 48 66 70zM66 70c26-22 46-16 54 6-16-12-34-12-54-6zM66 70C62 40 50 14 38 4c26 10 34 40 28 66z"/>', `${css};animation-delay:-${d}s`)).join('')}`,
  city: ({ dark }) => `${dark ? stars(20, 300) : ''}<i class="orb"></i><i class="plane"></i>
    ${draw('land', 400, 160, towers(7, 34, 150, ''), 'height:46%;min-height:150px', 'xMidYMax slice')}${draw('land', 400, 160, towers(5, 46, 104, 'f') + many(46, (k) => { const c = k % 9, x = c * 46 + 7 + ((k * 3) % 4) * 9, y = 156 - ((k * 7) % 5) * 11 - 10; return `<rect class="win${k % 3 ? '' : ' on'}" x="${x}" y="${y}" width="4.6" height="6" style="animation-delay:-${(k * 1.3) % 7}s"/>`; }), 'height:46%;min-height:150px', 'xMidYMax slice')}`,
  adult: () => `${draw('branch', 300, 240, `<path d="M300 6C230 30 150 70 60 190M206 52q-20 50-10 100M150 96q-50-4-90 14"/>${[[232, 30, 20], [200, 66, -50], [196, 100, 70], [198, 140, 88], [174, 66, 10], [150, 110, -40], [120, 92, 8], [90, 98, 160], [62, 108, 150], [120, 136, -44], [98, 156, 100], [70, 176, -52], [252, 40, 80]].map(([x, y, a]) => `<ellipse cx="${x}" cy="${y}" rx="21" ry="9" transform="rotate(${a} ${x} ${y})"/>`).join('')}`)}
    ${many(6, (k) => `<i class="fall" style="left:${(k * 31 + 10) % 92}%;scale:${0.8 + (k % 3) * 0.3};animation-delay:-${k * 4.3}s;animation-duration:${22 + (k % 4) * 4}s"></i>`)}`,
  nordic: ({ dark }) => `${dark ? stars(24, 520) : ''}${[['--c:var(--l1);top:2%', 0], ['--c:var(--l2);top:18%', 7], ['--c:var(--l3);top:32%', 13]].map(([css, d]) => `<i class="aur" style="${css};animation-delay:-${d}s;animation-duration:${19 + d}s"></i>`).join('')}
    ${draw('land', 400, 90, PINES(19, 7, ''), 'height:20%;min-height:90px', 'xMidYMax slice')}${draw('land', 400, 90, `<g transform="translate(0 14)">${PINES(13, 5, 'f')}</g>`, 'height:18%;min-height:80px', 'xMidYMax slice')}`,
  peaks: () => `<i class="dawn"></i>${[['M0 120L60 50 96 84 160 20 214 78 262 44 330 100 400 52V200H0z', 14, '58%'], ['M0 130l70-46 60 40 70-60 74 62 58-34 68 44v64H0z', 22, '44%'], ['M0 140l54-24 76 28 84-50 60 40 66-26 60 30v62H0z', 32, '30%'], ['M0 150c60-20 100 10 160-4s120-34 240 4v50H0z', 44, '18%']].map(([d, q, tall], k) => draw('land ridge', 400, 200, `<path d="${d}"/>`, `height:${tall};--m:${k % 2 ? 'var(--pri)' : 'var(--acc)'};--q:${q}%`, 'none') + (k < 3 ? `<i class="mist" style="bottom:${[30, 20, 10][k]}%;animation-delay:-${k * 9}s;animation-duration:${26 + k * 8}s"></i>` : '')).join('')}`,
  sand: () => draw('rake', 400, 600, `<g>${many(9, (k) => `<ellipse cx="330" cy="470" rx="${46 + k * 17}" ry="${30 + k * 14}"/>`)}</g><g>${many(7, (k) => `<ellipse cx="40" cy="150" rx="${30 + k * 16}" ry="${20 + k * 13}"/>`)}</g><path class="st" d="M300 476c0-22 18-34 36-32s30 16 26 32-62 18-62 0z"/><path class="st" d="M24 152c2-12 12-18 22-14s14 14 8 20-32 6-30-6z"/>`, '', 'xMidYMid slice'),
  blueprint: () => `<i class="squares"></i>${['', ' k'].map((c) => draw('draft' + c, 200, 200, `<circle cx="100" cy="100" r="96"/><circle cx="100" cy="100" r="78" stroke-dasharray="6 5"/><circle cx="100" cy="100" r="44"/><circle cx="100" cy="100" r="10"/><path d="M100 0v200M0 100h200M32 32l136 136M168 32L32 168"/>${many(12, (k) => `<circle cx="${(100 + 61 * Math.cos(k * 0.5236)).toFixed(1)}" cy="${(100 + 61 * Math.sin(k * 0.5236)).toFixed(1)}" r="8"/>`)}`)).join('')}`,
  // small kids
  dinos: ({ dark, night }) => `${PLAIN_SUN}${dark ? stars(10) : ''}${clouds(1)}
    ${draw('land', 200, 120, `<path ${tint('var(--acc)', 26)} d="M96 120l38-84q6 6 12 0t12 0l40 84z"/><path ${tint('#FF7A3D', 62)} d="M134 36q6 6 12 0t12 0l7 16q-6 12-10 0-5 20-10 2-6 12-13-4z"/>`, 'height:42%', 'xMaxYMax meet')}
    ${many(3, (k) => `<i class="a-puff" style="right:${76 + k * 6}px;bottom:36%;animation-delay:-${k * 2}s"></i>`)}${hills('24%', '17%')}
    ${actor('a-go', 150, 130, `<path ${tint('#4DB37A', 78)} d="M30 88C34 66 60 62 84 66c10-14 12-30 14-44C100 8 118 2 130 10c10 7 6 18-4 18-8 0-10 4-11 12-2 18-4 32-12 46v34H89v-20H61v20H47V94C32 96 14 104 2 118c0-16 12-28 28-30z"/><g ${tint('#2E8B57', 74)}><circle cx="58" cy="76" r="6"/><circle cx="76" cy="80" r="5"/><circle cx="104" cy="50" r="4"/></g>${eye(120, 16, 4.4)}${smile(130, 21, 7)}`, `bottom:9%;${slow(58, 6)}`, 'a-wad')}
    ${actor('a-go', 100, 112, `<path ${tint('#F08A4B', 80)} d="M36 60C28 34 38 8 62 6c22-2 34 10 32 24-1 8-14 10-26 10 0 6 4 10 6 16 6 18 2 32-4 36v16H56V96H44v12H30V84C20 82 8 74 2 58c14 8 24 8 34 2z"/><path ${line('#C9602A', 5, 80)} d="M70 58l12 2M70 66l10 5"/>${eye(68, 18, 5)}<path fill="#fff" d="M74 31l3 6 3-6zM83 30l3 5 3-6z"/>`, `bottom:3%;${slow(44, 30)}`, 'a-wad')}`,
  farm: ({ dark }) => `${PLAIN_SUN}${dark ? stars(12) : ''}${clouds(2)}${hills('30%', '20%')}
    ${actor('', 130, 120, `<path ${tint('#D9483B', 66)} d="M14 120V50L65 12l51 38v70z"/><path ${line('#FFFFFF', 5, 66)} d="M8 54L65 12l57 42M42 120V78h46v42M42 78l46 42M88 78l-46 42"/><rect x="53" y="42" width="24" height="20" rx="3" ${tint('#4A2530', 70)}/>${eye(60, 52, 3.4)}${eye(70, 52, 3.4)}`, 'right:5%;bottom:17%')}
    ${many(3, (k) => actor('a-go', 84, 60, SHEEP, `bottom:${[7, 3, 11][k]}%;${slow(38 + k * 7, k * 14)}`, 'a-hop'))}
    ${draw('land', 400, 40, `<path ${line('#A9774B', 5, 60)} d="M0 14h400M0 27h400${many(11, (k) => `M${k * 40 + 8} 4v36`)}"/>`, 'height:46px;bottom:-4px', 'xMidYMax slice')}`,
  candy: ({ dark }) => `${dark ? stars(12) : ''}${clouds(3)}
    ${many(16, (k) => `<i class="a-drop bit" style="--f:${['#FF6FA8', '#FFC93C', '#5CC8F2', '#9B7BFF', '#6FD08C'][k % 5]};left:${(k * 37 + 5) % 96}%;${slow(13 + (k * 5) % 9, (k * 7) % 21)}"></i>`)}
    ${ground('#FF8FBE', 42, '13%')}
    ${many(5, (k) => { const f = ['#FF5C8A', '#5CC8F2', '#FFB02E', '#9B7BFF', '#5CCB8A'][k]; return draw('a-stalk', 70, 170, `<path ${line('#FFFFFF', 6, 90)} d="M35 60v110"/><circle cx="35" cy="35" r="32" ${tint(f, 70)}/><path ${line('#FFFFFF', 6, 74)} d="M35 35c4-8 14-2 11 7-4 11-21 11-26 0-5-15 10-28 25-22 13 5 18 20 12 31"/>${k % 2 ? '' : eye(28, 30, 4) + eye(42, 30, 4) + smile(35, 38)}`, `left:${[2, 24, 47, 68, 86][k]}%;width:${[62, 46, 70, 50, 60][k]}px;animation-delay:-${k * 1.1}s`); })}`,
  choochoo: ({ dark }) => `${PLAIN_SUN}${dark ? stars(12) : ''}${clouds(2)}${hills('26%', '15%')}
    ${draw('land', 400, 16, `<path ${line('#8A6A54', 3, 62)} d="M0 4h400${many(26, (k) => `M${k * 16 + 4} 4v8`)}"/>`, 'height:18px;bottom:0', 'xMidYMax slice')}
    ${actor('a-go', 290, 110, `<path ${line('#3B3550', 4, 70)} d="M80 86h20M176 86h16"/><rect x="6" y="50" width="76" height="38" rx="8" ${tint('#5CB8E6', 82)}/><rect x="100" y="50" width="76" height="38" rx="8" ${tint('#FFC93C', 86)}/><g transform="translate(18 6) scale(.72)">${CAT('#8C6BD6')}${eye(46, 34, 4)}${eye(60, 34, 4)}</g><rect x="6" y="58" width="76" height="30" rx="8" ${tint('#5CB8E6', 82)}/><g transform="translate(122 4) scale(.76)">${PENGUIN}</g><rect x="100" y="58" width="76" height="30" rx="8" ${tint('#FFC93C', 86)}/><path ${tint('#E8483F', 84)} d="M192 88V24h40v26h40c10 0 14 8 14 20v18z"/><rect x="186" y="16" width="52" height="11" rx="5" ${tint('#A92C2C', 84)}/><rect x="200" y="32" width="24" height="18" rx="4" ${tint('#DDF3FF', 90)}/><path ${tint('#A92C2C', 84)} d="M252 50l-4-24h20l-4 24z"/>${eye(262, 64, 5)}${eye(275, 64, 5)}${smile(269, 73, 10)}${[22, 64, 116, 158, 208, 236, 268].map((x) => WHEEL(x, 92)).join('')}`, `bottom:6px;${slow(34, 12)}`, 'a-chug')}`,
  monsters: ({ dark }) => `${dark ? stars(16) : clouds(2)}
    ${[['#8E6BF0', '4%', 128, 'M12 150V70C12 30 34 14 64 14s52 16 52 56v80z', [[64, 60, 17]], 0], ['#54C27A', '30%', 104, 'M10 150V80Q8 40 30 36L22 14l20 16q10-4 20 0L82 14l-8 22q22 6 20 44v70z', [[38, 64, 10], [66, 64, 10]], 3], ['#FF7E9D', '54%', 118, 'M8 150V66C8 34 30 22 58 22s50 12 50 44v84z', [[34, 56, 9], [58, 48, 11], [82, 56, 9]], 6], ['#FFB02E', '80%', 100, 'M8 150V84L20 40 32 58 48 26 62 58 78 40 92 84v66z', [[36, 78, 9], [62, 78, 9]], 4.4]].map(([f, x, w, d, eyes, t]) => actor('a-peek', w, 150, `<path ${tint(f, 72)} d="${d}"/>${eyes.map((e) => eye(...e)).join('')}<path d="M${w / 2 - 20} ${98}q20 22 40 0z" fill="#26203A" opacity=".82"/><path fill="#fff" d="M${w / 2 - 12} 99h9l-4 8zM${w / 2 + 4} 99h9l-5 8z"/>`, `left:${x};bottom:-24px;${slow(11 + t, 3 + t * 2.7)}`, 'a-bob')).join('')}`,
  ducks: ({ dark }) => `${dark ? stars(10) : ''}${many(10, (k) => `<i class="bubble" style="left:${(k * 41 + 6) % 94}%;width:${16 + (k * 17) % 44}px;height:${16 + (k * 17) % 44}px;${slow(17 + (k * 5) % 14, (k * 7) % 27)}"></i>`)}
    ${sea('#5CC0EE', 34, '21%', 12)}
    ${actor('a-go', 76, 64, DUCK(true), `bottom:13%;scale:1.5;${slow(70, 24)}`, 'a-bob')}${many(3, (k) => actor('a-go', 76, 64, DUCK(false), `bottom:12%;scale:${0.72 + k * 0.05};${slow(70, 19.6 - k * 2.8)}`, 'a-bob'))}
    ${sea('#3FA7E0', 46, '14%', 8, 3)}${actor('a-come', 76, 64, `<g transform="matrix(-1 0 0 1 76 0)">${DUCK(false)}</g>`, `bottom:5%;scale:1.15;${slow(54, 40)}`, 'a-bob')}${sea('#2F92D0', 52, '7%', 6, 1)}`,
  penguins: ({ dark }) => `${dark ? stars(16) : clouds(1)}${many(16, (k) => `<i class="a-drop flake" style="left:${(k * 37 + 5) % 96}%;scale:${0.6 + (k % 4) * 0.25};${slow(15 + (k * 5) % 12, (k * 7) % 25)}"></i>`)}
    ${ground('#FFFFFF', 60, '20%')}${actor('', 130, 78, `<path ${tint('#CFE6FA', 88)} d="M4 78C4 34 30 8 62 8s58 26 58 70z"/><path ${line('#8FB8DC', 2.6, 70)} d="M12 50h100M26 28h72M46 50v28M84 50v28M62 28v22M36 28l-6 22M88 28l6 22"/><path ${tint('#3A4C78', 78)} d="M44 78V62q18-18 36 0v16z"/>${eye(56, 66, 3.6)}${eye(68, 66, 3.6)}`, 'right:6%;bottom:12%')}
    ${ground('#EAF5FF', 88, '12%')}${many(4, (k) => actor('a-go', 52, 70, PENGUIN, `bottom:${4 + (k % 2) * 3}%;scale:${[1.1, 0.7, 0.75, 1][k]};${slow(48, [10, 7.4, 5.4, 34][k])}`, 'a-wad'))}
    ${actor('a-go', 70, 54, `<g transform="rotate(90 35 35)">${PENGUIN}</g>`, `bottom:1%;${slow(13, 5)}`)}`,
  // bigger kids
  pirates: ({ dark }) => `${dark ? stars(20) : clouds(3)}
    ${actor('', 210, 200, `<path ${tint('#8A5A36', 72)} d="M8 138h194c-6 34-24 54-46 54H58C34 192 14 172 8 138z"/><path ${line('#5E3B22', 5, 70)} d="M20 154h170M104 138V8M56 138V44M154 138V44"/><path ${tint('#FFFFFF', 82)} d="M72 24q34 14 66 0 8 36 0 66-32 12-66 0-8-32 0-66zM36 58q20 8 40 0 4 26 0 46-20 8-40 0-6-24 0-46zM134 58q20 8 40 0 4 26 0 46-20 8-40 0-6-24 0-46z"/><path fill="#26203A" opacity=".85" d="M104 0h34q-8 8 0 18h-34z"/><g ${tint('#26203A', 80)}><circle cx="105" cy="52" r="13"/><rect x="97" y="60" width="16" height="10" rx="3"/></g><circle cx="100" cy="52" r="3.6" fill="#fff"/><circle cx="110" cy="52" r="3.6" fill="#fff"/>${[50, 84, 118, 152].map((x) => `<circle cx="${x}" cy="166" r="6" ${tint('#26203A', 70)}/>`).join('')}`, 'left:calc(50% - 105px);bottom:10%', 'a-rock')}
    ${sea('#3A9BC9', 40, '17%', 11)}${actor('a-go', 80, 60, `<path ${tint('#5D7794', 84)} d="M14 60Q24 14 58 4q-8 28 10 56z"/><path ${line('#26203A', 3, 80)} d="M26 26l32 10"/><ellipse cx="42" cy="32" rx="8" ry="7" fill="#26203A"/>`, `bottom:7%;${slow(30, 8)}`, 'a-bob')}${sea('#2A86B8', 48, '10%', 8, 3)}
    ${actor('a-come', 60, 60, `<path ${tint('#B98146', 82)} d="M8 26h44v28H8zM8 24Q8 10 22 10h16q14 0 14 14z"/><path ${line('#FFC93C', 4, 86)} d="M8 26h44M18 10v44M42 10v44"/><circle cx="30" cy="30" r="5" ${tint('#FFC93C', 92)}/>`, `bottom:3%;${slow(62, 30)}`, 'a-rock')}${sea('#1F74A6', 52, '5%', 6, 1)}`,
  slime: () => `${draw('a-goo', 400, 160, `<path ${tint('#7ED957', 62)} d="M0 0h400v34c-14 0-14 60-28 60s-10-50-26-50-10 92-26 92-10-88-28-88-12 34-26 34-10-40-26-40-12 78-28 78-12-84-28-84-10 44-26 44-12-52-28-52-10 104-28 104S48 40 32 40 18 84 0 84z"/>`, '', 'none')}
    ${many(10, (k) => `<i class="bubble" style="left:${(k * 41 + 6) % 94}%;width:${14 + (k * 17) % 40}px;height:${14 + (k * 17) % 40}px;${slow(15 + (k * 5) % 12, (k * 7) % 27)}"></i>`)}
    ${ground('#7ED957', 52, '11%')}${[['#7ED957', 8, 84, 2], ['#B277F2', 38, 66, 3], ['#FF8FC0', 62, 96, 1], ['#52C7E8', 86, 60, 2]].map(([f, x, w, n], k) => actor('', w, w * 0.8, `<path ${tint(f, 74)} d="M4 ${w * 0.8}C2 ${w * 0.3} ${w * 0.24} 4 ${w / 2} 4s${w * 0.52} ${w * 0.26} ${w * 0.46} ${w * 0.76}z"/><ellipse cx="${w * 0.32}" cy="${w * 0.2}" rx="7" ry="4" fill="#fff" opacity=".6" transform="rotate(-30 ${w * 0.32} ${w * 0.2})"/>${many(n, (j) => eye(w / 2 + (j - (n - 1) / 2) * 19, w * 0.42, 7))}${smile(w / 2, w * 0.58, 14)}`, `left:calc(${x}% - ${w / 2}px);bottom:${3 + (k % 2) * 3}%`, `a-squish" data-k="${esc(k)}`)).join('')}`,
  robots: ({ dark }) => `${dark ? stars(12) : ''}${[['left:-60px;top:16%', 190, 'var(--pc)', 0], ['left:96px;top:30%', 110, 'var(--acc)', 1], ['right:-50px;top:44%', 170, 'var(--pri)', 0], ['right:88px;top:35%', 90, 'var(--pc)', 1]].map(([css, w, f, back]) => draw(`a-gear${back ? ' b' : ''}`, 100, 100, GEAR(f), `${css};width:${w}px;height:${w}px`)).join('')}
    ${draw('land', 400, 40, `<rect width="400" height="40" y="12" ${tint('var(--mute)', 34)}/><path ${line('var(--pc)', 5, 60)} stroke-dasharray="16 14" d="M0 13h400"/>`, 'height:44px', 'xMidYMax slice')}
    ${actor('', 80, 104, ROBOT('#5AA9E6', '#FFD23F'), 'left:7%;bottom:28px', 'a-bob')}${actor('', 80, 104, ROBOT('#F2784B', '#7DF0C8'), 'right:9%;bottom:28px;scale:1.25;transform-origin:50% 100%', 'a-bob')}
    ${actor('a-go', 90, 90, `<circle cx="45" cy="58" r="27" ${tint('#9B7BFF', 72)}/><g class="a-turn"><path ${line('#FFFFFF', 4, 74)} d="M45 34v48M21 58h48"/></g><path ${tint('#B9A2FF', 84)} d="M24 36C26 16 64 16 66 36z"/><path ${line('#B9A2FF', 3, 84)} d="M52 20l6-14"/>${eye(48, 29, 5)}`, `bottom:24px;${slow(26, 9)}`)}`,
  ghosts: ({ dark }) => `${dark ? stars(20) : ''}<i class="orb"></i>
    ${draw('land', 300, 200, `<path ${tint('#6B4FA8', 34)} d="M0 176q80-22 150-10t150-8v42H0zM86 172V92l-10-2 34-40 30 34V52l-8-2 28-34 28 34-8 2v44l34-10v86z"/><g ${tint('#FFC93C', 80)}><path class="win on" d="M100 128v-14q8-10 16 0v14z"/><path class="win" d="M152 76V64q8-10 16 0v12z"/><path class="win on" style="animation-delay:-3s" d="M192 136v-14q8-10 16 0v14zM146 170v-26q12-14 24 0v26z"/></g>`, 'height:48%', 'xMidYMax meet')}
    ${many(5, (k) => actor(k % 2 ? 'a-come' : 'a-go', 70, 80, GHOST(['#FFFFFF', '#E9DCFF', '#FFE3EE', '#DFF6EE', '#FFFFFF'][k]) + (k === 0 ? `<path ${tint('#E8483F', 84)} d="M14 14q20-16 40 0l-3 5q-17-8-34 0z"/><circle cx="34" cy="3" r="5" ${tint('#FFFFFF', 95)}/>` : ''), `top:${[24, 40, 58, 70, 12][k]}%;scale:${[1.15, 0.8, 1, 0.65, 0.6][k]};${slow(40 + k * 8, k * 13 + 5)}`, 'a-float'))}
    ${many(4, (k) => actor('a-go', 50, 24, `<path ${tint('#5B4391', 74)} d="M25 8l3-4v5q10-10 21-4-4 2-5 9-5-2-8 1-5-1-11 7-6-8-11-7-3-3-8-1Q5 7 1 5q11-6 21 4V4z"/>`, `top:${10 + k * 9}%;scale:${0.8 + k * 0.15};${slow(22 + k * 5, k * 9)}`, 'a-flit'))}`,
  snacks: ({ dark }) => `${dark ? stars(18, 900) : ''}${many(9, (k) => actor('a-drop', 72, 76, FOOD[k % 4], `left:${[4, 70, 36, 84, 18, 54, 78, 8, 44][k]}%;scale:${[1, 0.75, 1.15, 0.65, 0.7, 0.9, 1.1, 0.6, 0.7][k]};--spin:${[40, -60, 30, 90, -40, 70, -30, 120, -80][k]}deg;${slow(24 + (k * 5) % 13, k * 6.7)}`, 'a-bob'))}
    ${actor('a-go', 120, 80, `<ellipse cx="60" cy="50" rx="56" ry="16" ${tint('#9AA7C7', 70)}/><g transform="translate(24 -4)">${FOOD[2]}</g><ellipse cx="60" cy="58" rx="56" ry="13" ${tint('#7787B0', 76)}/><g class="a-lamp" ${tint('#FFE45C', 95)}>${[18, 46, 74, 102].map((x) => `<circle cx="${x}" cy="60" r="4"/>`).join('')}</g>`, `top:30%;${slow(29, 9)}`, 'a-bob')}`,
  dragons: ({ dark }) => `${dark ? stars(20) : clouds(3)}${hills('22%', '14%')}
    ${draw('land', 300, 200, `<g ${tint('var(--acc)', 28)}><path d="M160 200V104h10v10h12v-10h12v10h12v-10h12v10h12v-10h10v96zM140 200V74h34v126zM244 200V84h34v116z"/><path d="M134 76l23-40 23 40zM238 86l23-40 23 40z"/></g><path ${tint('var(--pri)', 62)} d="M157 38V18l20 7-20 7zM261 48V28l20 7-20 7z"/><path ${tint('#3A2A4A', 60)} d="M190 200v-30q12-18 24 0v30zM152 108q5-10 10 0v12h-10zM256 118q5-10 10 0v12h-10z"/>`, 'height:40%', 'xMaxYMax meet')}
    ${actor('a-go', 160, 110, `<path class="a-wing" ${tint('var(--pc)', 62)} d="M84 54Q78-6 22-22q12 22 4 38 14-2 18 14 14-4 18 12 12-2 22 12z"/><path ${tint('#48B07A', 82)} d="M4 74C20 60 40 60 52 50c14-10 36-8 48-2 6-12 14-22 28-22 18 0 28 10 28 20 0 9-14 10-24 10-4 0-6 8-12 14-12 14-38 16-54 8C46 70 26 74 4 74z"/><path ${tint('#48B07A', 82)} d="M70 74l-4 16h11l5-14zM96 74l2 16h11l-1-20z"/><path ${tint('#FFE08A', 80)} d="M124 28l-6-14 14 10zM138 26l2-14 8 14z"/>${eye(138, 38, 5)}<path ${tint('var(--pc)', 66)} d="M62 46l6-10 6 9 8-10 5 10 8-8 3 11z"/>`, `top:26%;${slow(32, 10)}`, 'a-bob')}
    ${actor('a-come', 90, 64, `<g transform="matrix(-.56 0 0 .56 90 0)"><path class="a-wing" ${tint('#FFB02E', 62)} d="M70 52Q56 8 20 2q8 14 4 24 12 0 16 12 14-2 30 14z"/><path ${tint('#A77BEA', 82)} d="M4 74C20 60 40 60 52 50c14-10 36-8 48-2 6-12 14-22 28-22 18 0 28 10 28 20 0 9-14 10-24 10-4 0-6 8-12 14-12 14-38 16-54 8C46 70 26 74 4 74z"/>${eye(138, 38, 6)}</g>`, `top:48%;${slow(41, 28)}`, 'a-bob')}`,
  ninjas: ({ dark }) => `${dark ? stars(24) : ''}<i class="orb"></i>
    ${draw('land', 400, 160, `<path ${tint('var(--pri)', 18)} d="M0 160V84l40-20h70l40 20v30l44-18h80l44 18V70l36-16h46v106z"/>`, 'height:44%', 'none')}
    ${draw('land', 400, 130, `${[[92, 1], [306, 0.86]].map(([x, z]) => `<g transform="translate(${x} 130) scale(${z})"><path ${tint('var(--pri)', 24)} d="M-70 0V-56H70V0z"/><path ${tint('var(--pri)', 44)} d="M-104-48q26-4 38-28H66q12 24 38 28 2 8-4 10H-100q-6-2-4-10z"/><path ${line('var(--pri)', 3, 58)} d="M-66-76H66"/><g ${tint('#FFC93C', 66)}><path class="win on" d="M-50-36h22v24h-22z"/><path class="win" d="M28-36h22v24H28z"/></g><path ${line('var(--pri)', 2, 44)} d="M-39-36v24M-50-24h22M39-36v24M28-24h22"/><path class="a-lamp" ${tint('#E8483F', 74)} d="M-8-34q8-6 16 0 4 10 0 20-8 6-16 0-4-10 0-20z"/></g>`).join('')}`, 'height:26%', 'xMidYMax slice')}
    ${actor('', 80, 70, `${CAT('#3A3358')}${eye(47, 27, 5)}${eye(63, 27, 5)}<path ${tint('#E8483F', 88)} d="M33 15h42l-1 7H34zM34 17l-16-7 2 9-9 2 22 1z"/>`, 'left:14%;bottom:14.6%', 'a-bob')}
    ${actor('a-go', 80, 70, `${CAT('#6A6390')}${eye(47, 27, 5)}${eye(63, 27, 5)}<path ${tint('#48C2B0', 88)} d="M33 32h42l-3 11H36zM34 34l-18 2 4 6-8 4 23-3z"/>`, `bottom:5%;${slow(17, 6)}`, 'a-leap')}
    ${many(4, (k) => actor(k % 2 ? 'a-come' : 'a-go', 44, 44, `<path ${tint('var(--mute)', 74)} d="M22 0l6 16 16 6-16 6-6 16-6-16-16-6 16-6z"/><circle cx="22" cy="22" r="4" fill="var(--bg)"/>`, `top:${[20, 36, 52, 64][k]}%;scale:${0.7 + k * 0.1};${slow(9 + k * 4, k * 3)}`, 'a-whirl'))}`,
  // teen
  lofi: ({ dark }) => `<i class="blob"></i>${dark ? stars(12, 300) : ''}${draw('land', 400, 160, towers(7, 34, 120, ''), 'height:40%;min-height:140px', 'xMidYMax slice')}
    ${many(13, (k) => `<i class="a-rain" style="left:${(k * 37 + 3) % 99}%;${slow(1.6 + (k % 5) * 0.3, (k * 0.37) % 2)}"></i>`)}
    <i class="sill"></i>${actor('', 80, 70, `${CAT('#4B3F72')}<path d="M43 28q4 3 8 0M59 28q4 3 8 0" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/><path ${line('var(--acc)', 5, 86)} d="M35 26C32 2 78 2 75 26"/><rect x="29" y="20" width="11" height="17" rx="5" ${tint('var(--acc)', 90)}/><rect x="70" y="20" width="11" height="17" rx="5" ${tint('var(--acc)', 90)}/>`, 'left:12%;bottom:26px;scale:1.5;transform-origin:0 100%', 'a-nod')}
    ${actor('', 70, 90, `<path ${tint('#6FBF8B', 60)} d="M35 60C10 54 6 30 12 14c14 6 22 20 23 34C36 26 44 10 58 4c6 20 0 46-23 56z"/><path ${tint('var(--pc)', 74)} d="M14 58h42l-6 32H20z"/>`, 'right:12%;bottom:26px', 'a-swing')}
    ${many(3, (k) => `<i class="a-note" style="left:calc(12% + ${104 + k * 12}px);bottom:130px;animation-delay:-${k * 1.6}s">${['♪', '♫', '♪'][k]}</i>`)}`,
  mixtape: () => `<i class="blob"></i><i class="blob"></i>
    ${[['right:-46px;top:16%;rotate:14deg', 1.25, 'var(--pri)'], ['left:-60px;top:46%;rotate:-16deg', 1, 'var(--acc)']].map(([css, z, f], k) => actor('', 200, 128, `<rect width="200" height="128" rx="14" ${tint(f, 46)}/><rect x="14" y="12" width="172" height="74" rx="8" ${tint('var(--surf)', 80)}/><path ${line(f, 5, 60)} d="M24 24h110M24 34h60"/><rect x="44" y="44" width="112" height="34" rx="17" ${tint('#26203A', 72)}/>${[64, 136].map((x) => `<g class="a-turn"><circle cx="${x}" cy="61" r="13" ${tint('#FFFFFF', 86)}/><path ${line('#26203A', 4, 80)} d="M${x} 50v22M${x - 11} 61h22"/></g>`).join('')}<path ${tint('var(--pc)', 56)} d="M46 128l8-28h92l8 28z"/>`, `${css};scale:${z}`, `a-bob" data-k="${esc(k)}`)).join('')}
    <i class="bars">${many(18, (k) => `<b style="--f:${['var(--pri)', 'var(--pc)', 'var(--acc)'][k % 3]};${slow(0.9 + ((k * 7) % 9) / 10, (k * 0.31) % 2)}"></b>`)}</i>`,
  lavalamp: () => `${many(9, (k) => `<i class="a-lava${k % 2 ? ' b' : ''}" style="--f:${['var(--pri)', 'var(--pc)', 'var(--acc)'][k % 3]};left:${[2, 60, 30, 78, 12, 48, 70, 22, 88][k] - 8}%;width:${[150, 110, 190, 90, 80, 130, 170, 60, 120][k]}px;height:${[170, 120, 210, 110, 90, 150, 190, 70, 140][k]}px;${slow(19 + (k * 5) % 14, k * 5.3)}"></i>`)}<i class="pool"></i><i class="pool t"></i>`,
  capybara: ({ dark }) => `${dark ? stars(16) : ''}${many(5, (k) => draw('a-stalk', 30, 300, `<path ${line('#6FA85A', 9, 40)} d="M15 300V0"/><path ${line('var(--bg)', 3, 100)} d="M9 60h12M9 130h12M9 200h12"/><path ${tint('#6FA85A', 44)} d="M15 62q18-22 14-34-14 10-14 34zM15 134q-18-20-15-32 14 8 15 32z"/>`, `left:${[1, 9, 82, 90, 96][k]}%;bottom:8%;width:26px;animation-delay:-${k}s`))}
    ${many(4, (k) => `<i class="a-steam" style="left:${10 + k * 24}%;bottom:${12 + (k % 3) * 4}%;${slow(9 + k, k * 2.1)}"></i>`)}
    ${sea('#58B7B0', 34, '19%', 14)}${actor('', 100, 64, CAPY(true), 'left:12%;bottom:12%;scale:1.25;transform-origin:0 100%', 'a-bob')}${actor('', 100, 64, `<g transform="matrix(-1 0 0 1 100 0)">${CAPY(false)}</g>`, 'right:12%;bottom:11%', 'a-bob" data-k="1')}
    ${sea('#46A7A2', 42, '14%', 10, 4)}${actor('a-go', 100, 70, `<g transform="translate(0 8)">${CAPY(true)}</g>`, `bottom:6%;scale:.8;${slow(80, 34)}`, 'a-bob')}${actor('a-come', 76, 64, `<g transform="matrix(-1 0 0 1 76 0)">${DUCK(true)}</g>`, `bottom:5%;scale:.6;${slow(66, 30)}`, 'a-bob')}${sea('#379490', 48, '7%', 7, 1)}`,
  boba: () => `<i class="blob"></i>${many(16, (k) => { const w = 18 + (k * 11) % 26; return `<i class="a-pearl" style="left:${(k * 41 + 6) % 94}%;width:${w}px;height:${w}px;${slow(14 + (k * 5) % 13, (k * 7) % 27)}">${k % 4 ? '' : draw('', 30, 30, `${eye(10, 14, 3.4)}${eye(20, 14, 3.4)}<path d="M12 20q3 3 6 0" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/>`)}</i>`; })}
    ${[['left:8%', 1, '#D9A679'], ['right:7%', 1.3, 'var(--pc)']].map(([css, z, f], k) => actor('', 110, 170, `<path ${line('var(--acc)', 10, 66)} d="M66 60L82-14"/><path ${tint(f, 52)} d="M12 44h86l-10 116q-2 8-10 8H32q-8 0-10-8z"/><path ${tint('#FFFFFF', 60)} d="M12 44h86l-3 30q-22 12-42 0t-38 2z"/><g ${tint('#4A2C22', 80)}>${many(11, (j) => `<circle cx="${[32, 46, 60, 75, 39, 54, 69, 30, 47, 63, 78][j]}" cy="${[151, 153, 151, 152, 140, 141, 139, 129, 129, 128, 131][j]}" r="6.8"/>`)}</g><path ${tint(f, 78)} d="M6 34q0-6 6-6h86q6 0 6 6v10H6z"/>${eye(44, 98, 6)}${eye(66, 98, 6)}${smile(55, 108, 12)}`, `${css};bottom:-10px;scale:${z};transform-origin:50% 100%`, `a-swing" data-k="${esc(k)}`)).join('')}`,
  disco: () => `${many(10, (k) => `<i class="a-spot" style="--f:${['var(--pri)', 'var(--pc)', 'var(--acc)', '#FFD23F'][k % 4]};left:${(k * 37) % 90}%;top:${(k * 23) % 80}%;width:${50 + (k * 29) % 80}px;${slow(9 + (k * 3) % 8, k * 2.3)}"></i>`)}
    ${draw('a-ball', 120, 260, `<path ${line('var(--mute)', 2, 70)} d="M60 0v132"/><circle cx="60" cy="186" r="54" ${tint('var(--pri)', 46)}/><path ${line('var(--bg)', 2.4, 100)} d="M6 186h108M12 162h96M12 210h96M27 142h66M27 230h66M60 132v108M60 132q-38 54 0 108M60 132q38 54 0 108M60 132q-78 54 0 108M60 132q78 54 0 108"/><g fill="#fff">${[[42, 156], [70, 174], [84, 200], [50, 200], [34, 180], [66, 222]].map(([x, y], k) => `<rect class="a-glint" x="${x}" y="${y}" width="11" height="9" rx="2" style="animation-delay:-${k * 0.6}s"/>`).join('')}</g><path d="M38 188l16-2 3 5 6 0 3-5 16 2-2 9q-9 5-14-4h-3q-6 9-14 4z" fill="#26203A" opacity=".85"/>${smile(60, 208, 16)}`)}
    <i class="floor"><b></b></i>`,
  doodles: () => `<i class="paper"></i>${many(15, (k) => draw('a-scrib', 40, 40, `<path ${line(['var(--pri)', 'var(--acc)', 'var(--mute)', '#E0A100'][k % 4], 2.2, 58)} d="${DOODLES[k % 8]}"/>`, `left:${(k * 37 + 4) % 88}%;top:${8 + (k * 23) % 86}%;width:${40 + (k * 13) % 38}px;rotate:${(k * 17) % 40 - 20}deg;animation-delay:-${(k * 0.23).toFixed(2)}s`))}`,
  // adult
  coffee: () => `${[['left:-40px;top:22%', 190], ['right:-60px;top:44%', 240], ['left:34%;top:70%', 130]].map(([css, w]) => draw('', 100, 100, `<g ${line('var(--pri)', 3, 14)}><path d="M50 6a44 44 0 1 0 30 12"/><path d="M50 12a38 38 0 1 0 22 8" stroke-width="1"/></g>`, `${css};width:${w}px`)).join('')}
    ${many(9, (k) => actor('a-drop', 22, 30, `<ellipse cx="11" cy="15" rx="9.5" ry="13" ${tint('var(--pri)', 38)}/><path ${line('var(--bg)', 2, 90)} d="M12 3q-6 6 0 12t-1 12"/>`, `left:${(k * 37 + 8) % 92}%;--spin:${k % 2 ? 260 : -220}deg;${slow(26 + (k * 5) % 13, k * 5.1)}`))}
    ${many(3, (k) => `<i class="a-steam" style="right:${54 + k * 24}px;bottom:128px;${slow(7 + k, k * 2.4)}"></i>`)}
    ${actor('', 170, 130, `<path ${line('var(--pri)', 11, 40)} d="M126 44c36-8 38 42-4 44"/><path ${tint('var(--pri)', 46)} d="M16 26h114v50c0 28-18 44-40 44H56c-22 0-40-16-40-44z"/><ellipse cx="73" cy="26" rx="57" ry="13" ${tint('var(--pri)', 60)}/><ellipse cx="73" cy="27" rx="48" ry="9" ${tint('var(--ink)', 62)}/><path d="M50 66q6 5 12 0M84 66q6 5 12 0" fill="none" stroke="var(--bg)" stroke-width="3.4" stroke-linecap="round"/><path d="M64 84q9 8 18 0" fill="none" stroke="var(--bg)" stroke-width="3.4" stroke-linecap="round"/><ellipse cx="73" cy="124" rx="70" ry="7" ${tint('var(--pri)', 30)}/>`, 'right:16px;bottom:8px')}`,
  lake: ({ dark }) => `${dark ? stars(20, 380) : ''}<i class="dawn"></i>
    ${draw('land', 400, 100, `<path ${tint('var(--pri)', 20)} d="M0 70Q60 20 120 50t110-14 100 20 70-12v56H0z"/><path ${tint('var(--pri)', 32)} d="M0 84q70-26 140-6t130-10 130 4v28H0z"/>`, 'height:20%;bottom:28%', 'none')}
    <i class="water">${many(7, (k) => `<b style="left:${(k * 31) % 70}%;top:${8 + k * 13}%;width:${60 + (k * 37) % 120}px;${slow(6 + (k % 4) * 2, k * 1.7)}"></b>`)}</i>
    ${actor('a-go', 110, 60, `<path ${tint('var(--acc)', 54)} d="M8 36h94q-8 20-24 20H32Q14 56 8 36z"/><path ${tint('var(--ink)', 48)} d="M50 36q-2-20 8-22 10 2 8 22z"/><circle cx="58" cy="8" r="7" ${tint('var(--ink)', 48)}/><path ${tint('var(--acc)', 54)} d="M44 6q14-14 28 0z"/><path class="a-oar" ${line('var(--ink)', 3, 44)} d="M66 26L92 54"/>`, `bottom:17%;${slow(95, 34)}`, 'a-bob')}
    ${many(9, (k) => draw('a-stalk', 20, 120, `<path ${line('var(--good)', 3, 40)} d="M10 120Q8 60 10 14"/><rect x="6" y="6" width="8" height="26" rx="4" ${tint('var(--pri)', 46)}/>`, `left:${[1, 5, 9, 14, 80, 85, 89, 93, 97][k]}%;width:${14 + (k * 5) % 8}px;animation-delay:-${k * 0.8}s`))}`,
  laundry: ({ dark }) => `${dark ? stars(14, 300) : clouds(2)}${hills('16%', '11%')}
    ${[18, 50].map((top, r) => `<i class="rope" style="top:${top}%">${draw('', 400, 40, `<path ${line('var(--mute)', 1.6, 60)} vector-effect="non-scaling-stroke" d="M0 2Q200 30 400 2"/>`, 'width:100%;height:40px', 'none')}${[SHIRT, SOCK, PANTS, SHIRT, SOCK].map((f, k) => actor('a-peg', 80, 78, `${(r + k) % 5 === 4 ? SOCK('#E3A1B0') : f(['#7FA6D9', '#E0A97A', '#8FB78C', '#C99BC7', '#D98F8F'][(k + r * 2) % 5])}<path ${line('var(--mute)', 4, 70)} d="M30 2v10M50 2v10"/>`, `left:${3 + k * 20}%;top:${[8, 14, 16, 14, 8][k]}px;scale:.86;animation-delay:-${(k * 0.7 + r).toFixed(1)}s`)).join('')}</i>`).join('')}
    ${actor('a-go', 80, 84, `${SOCK('#E08E45')}${eye(36, 34, 4)}${eye(46, 34, 4)}<path ${line('var(--mute)', 3, 80)} d="M40 64v14M56 68v10"/>`, `bottom:2%;scale:.8;${slow(46, 16)}`, 'a-wad')}`,
  housecat: () => `<i class="shelf" style="top:34%"></i><i class="shelf" style="top:68%"></i>
    ${actor('', 90, 80, `<path ${tint('#6FA37A', 44)} d="M45 48C14 46 4 28 10 8c18 4 30 18 34 32C46 22 56 6 78 4c4 22-10 42-33 44z"/><path ${tint('var(--pri)', 38)} d="M24 46h42l-6 34H30z"/>`, 'left:6%;top:calc(34% - 80px)', 'a-swing')}
    ${actor('', 110, 60, [['#7FA6D9', 0, 14, 52], ['#D98F6A', 16, 18, 60], ['#8FB78C', 36, 12, 46], ['#C9A24B', 50, 20, 56]].map(([f, x, w, t]) => `<rect x="${x}" y="${60 - t}" width="${w}" height="${t}" rx="2" ${tint(f, 44)}/>`).join('') + `<rect x="70" y="14" width="14" height="50" rx="2" transform="rotate(14 77 60)" ${tint('#B07FB0', 44)}/>`, 'right:8%;top:calc(34% - 60px)')}
    ${actor('', 150, 84, `<path class="a-tail" ${line('var(--pri)', 10, 52)} d="M18 74C-6 70-2 40 14 40"/><path ${tint('var(--pri)', 52)} d="M10 84c-4-30 26-42 56-38l-4-34 15 11q9-3 18 0l15-11-2 38c4 10 2 24-4 34z"/><path class="a-paw" ${line('var(--pri)', 12, 52)} d="M96 74h30"/><path d="M74 40q4 3 9 0M91 40q4 3 9 0M85 48l2 2 2-2" fill="none" stroke="var(--ink)" stroke-width="2.2" stroke-linecap="round"/>`, 'left:20%;top:calc(68% - 84px)')}
    ${actor('a-nudge', 40, 40, `<path ${tint('var(--acc)', 54)} d="M4 6h26v20q0 14-13 14T4 26z"/><path ${line('var(--acc)', 5, 54)} d="M30 12q9 0 8 8t-9 6"/>`, 'left:calc(20% + 136px);top:calc(68% - 40px)')}
    ${actor('a-go', 46, 46, `<circle cx="23" cy="23" r="22" ${tint('#C98BA0', 50)}/><path ${line('var(--bg)', 2, 60)} d="M4 16q18 4 34-8M2 26q22 6 42-10M8 38q20-2 34-18M20 44q14-6 24-20"/>`, `bottom:1%;${slow(24, 7)}`, 'a-spin')}`,
  autumn: () => `${draw('land', 400, 160, `${many(8, (k) => { const x = 24 + k * 52, r = 26 + (k * 7) % 16; return `<path ${line('var(--mute)', 5, 34)} d="M${x} 160V96"/><ellipse cx="${x}" cy="${88 - (k % 3) * 8}" rx="${r}" ry="${r * 1.25}" ${tint(['#D9743A', '#E0A73A', '#B9503A', '#C98B3A'][k % 4], 34)}/>`; })}`, 'height:36%', 'xMidYMax slice')}${ground('#C98B3A', 28, '9%')}
    ${many(14, (k) => actor('a-drop', 26, 26, `<path ${tint(['#D9743A', '#E0A73A', '#B9503A', '#8F9A4A'][k % 4], 60)} d="M13 1l3 6 5-2-1 6 5 1-4 5-8 1-8-1-4-5 5-1-1-6 5 2z"/><path ${line('#8A5A36', 1.6, 60)} d="M13 9v16"/>`, `left:${(k * 37 + 4) % 95}%;scale:${1 + (k % 4) * 0.28};--spin:${k % 2 ? 320 : -280}deg;${slow(17 + (k * 5) % 14, k * 3.7)}`, 'a-float'))}
    ${actor('a-go', 84, 56, `<path ${tint('#7A5A48', 74)} d="M10 46L4 38l8-2-4-9 10 1-1-10 9 5 3-10 8 8 6-9 5 11 9-6v11l9-1c10 4 14 12 18 18 1 5-4 6-10 6H14z"/><path ${tint('#D9B18F', 84)} d="M54 48q-2-18 10-20 12 4 18 16 1 5-6 6z"/><circle cx="82" cy="43" r="3" fill="#2A1C14"/>${bead(68, 38, 2.4)}<path ${line('#7A5A48', 5, 74)} d="M22 50v4M56 50v4"/><path ${tint('#D9743A', 86)} d="M28 10l5-8 4 7 8-1-5 8-9 1z"/>`, `bottom:2%;${slow(64, 22)}`, 'a-wad')}`,
  lanterns: ({ dark }) => `${dark ? stars(22, 500) : ''}${draw('land', 400, 100, `<path ${tint('var(--pri)', 22)} d="M0 60q60-34 120-10t120-16 160 18v48H0z"/>`, 'height:22%', 'none')}
    ${many(8, (k) => actor('a-lift', 50, 74, `<circle cx="25" cy="38" r="34" fill="#FFC36B" opacity=".16"/><path ${tint(['#F2A24B', '#E88A5A', '#EFC06A', '#D97F8C'][k % 4], 66)} d="M9 16q16-9 32 0 8 20 0 42-16 8-32 0-8-22 0-42z"/><path ${line('var(--bg)', 1.8, 60)} d="M18 13q-6 24 0 48M32 13q6 24 0 48"/><ellipse cx="25" cy="50" rx="8" ry="6" fill="#FFF0B8" opacity=".85"/>`, `left:${(k * 37 + 3) % 90}%;scale:${[1.1, 0.6, 0.85, 0.45, 1.3, 0.7, 0.5, 0.95, 0.6, 0.8, 0.4][k]};${slow(30 + (k * 7) % 22, k * 6.1)}`, 'a-swing'))}${sea('var(--pri)', 26, '8%', 16)}${sea('var(--pri)', 34, '4%', 11, 3)}`,
  coast: ({ night, dark }) => `${dark ? stars(20, 400) : clouds(2)}${night ? '<i class="beam"></i>' : ''}
    ${actor('', 140, 260, `<path ${tint('var(--mute)', 34)} d="M0 260q10-40 44-44l54-2q34 6 42 46z"/><path ${tint('#FFFFFF', 74)} d="M52 82h36l10 136H42z"/><path ${tint('var(--acc)', 56)} d="M50 108h40l3 32H47zM45 172h50l3 32H43z"/><rect x="46" y="74" width="48" height="9" rx="3" ${tint('var(--ink)', 48)}/><rect x="54" y="48" width="32" height="26" ${tint('#FFD98A', 78)}/><path ${tint('var(--acc)', 62)} d="M48 50q22-34 44 0z"/>`, 'right:4%;bottom:5%')}
    ${sea('var(--pri)', 24, '13%', 15)}${actor('a-go', 90, 84, `<path ${tint('var(--ink)', 40)} d="M8 62h72q-6 18-20 18H28Q14 80 8 62z"/><path ${tint('#FFFFFF', 74)} d="M42 6v52H12q22-20 30-52z"/><path ${tint('var(--acc)', 46)} d="M48 16v42h26Q58 42 48 16z"/>`, `bottom:6%;${slow(88, 30)}`, 'a-rock')}${sea('var(--pri)', 32, '8%', 11, 4)}${sea('var(--pri)', 40, '4%', 8, 1)}
    ${many(3, (k) => actor('a-go', 44, 20, `<path ${line('var(--ink)', 3, 50)} d="M2 8q10-8 20 6Q32 0 42 8"/>`, `top:${16 + k * 10}%;scale:${1 - k * 0.2};${slow(36 + k * 9, k * 13)}`, 'a-flit'))}`,
  // clean: one quiet shape each
  sage: () => `${[['right:-10px;bottom:-20px;rotate:-8deg', 220, 0], ['left:-30px;bottom:-30px;rotate:16deg', 170, 3], ['right:26%;bottom:-60px;rotate:4deg', 150, 5]].map(([css, w, d]) => draw('a-stalk', 160, 320, `<path ${line('var(--pri)', 2, 34)} d="M80 320Q74 160 84 10"/>${many(11, (k) => { const y = 290 - k * 26, r = 60 - k * 4.2; return `<path ${tint('var(--pri)', 13 + (k % 3) * 3)} d="M80 ${y}q${-r * 0.5} ${-r * 0.7} ${-r} ${-r * 0.5}q${r * 0.3} ${r * 0.7} ${r} ${r * 0.5}zM80 ${y - 8}q${r * 0.5} ${-r * 0.7} ${r} ${-r * 0.5}q${-r * 0.3} ${r * 0.7} ${-r} ${r * 0.5}z"/>`; })}`, `${css};width:${w}px;${slow(9 + d, d)}`)).join('')}`,
  fog: () => many(6, (k) => draw('land a-drift', 800, 200, `<path ${tint(k % 2 ? 'var(--acc)' : 'var(--pri)', 7 + k * 3)} d="M0 ${40 + (k * 17) % 30}q100-${50 + k * 6} 200 0t200 0 200 0 200 0V200H0z"/>`, `width:200%;height:${62 - k * 10}%;${slow(46 - k * 4, k * 7)}${k % 2 ? 'animation-direction:alternate-reverse' : ''}`, 'none')),
  rose: () => [['right:-120px;top:-60px', 380, 0], ['left:-150px;bottom:-110px', 420, 1]].map(([css, w, b]) => draw(`a-gear slow${b ? ' b' : ''}`, 200, 200, [[92, 9, 9], [70, 8, 13], [48, 6, 17], [26, 5, 22]].map(([r, n, p]) => ring(n, (x, y) => `<circle cx="${(100 + x * r * 0.56).toFixed(1)}" cy="${(100 + y * r * 0.56).toFixed(1)}" r="${(r * 0.46).toFixed(1)}" ${tint('var(--pri)', p)}/>`)).join(''), `${css};width:${w}px;height:${w}px`)).join(''),
  lavender: () => many(17, (k) => draw('a-stalk', 40, 260, `<path ${line('var(--good)', 2, 30)} d="M20 260Q16 150 20 60"/><g ${tint(k % 3 ? 'var(--pri)' : 'var(--acc)', 26 + (k % 4) * 6)}>${many(8, (j) => `<ellipse cx="${j % 2 ? 26 : 14}" cy="${18 + j * 12}" rx="6.4" ry="8" transform="rotate(${j % 2 ? 24 : -24} ${j % 2 ? 26 : 14} ${18 + j * 12})"/>`)}<ellipse cx="20" cy="9" rx="5" ry="9"/></g>`, `left:${(k * 6.1 - 1).toFixed(1)}%;bottom:-${(k * 29) % 70}px;width:${32 + (k * 7) % 14}px;${slow(5 + (k % 4), k * 0.7)}`)),
  clay: () => [['left:-70px;bottom:-10px', 300, 'var(--pri)', 0], ['right:-60px;bottom:-10px', 240, 'var(--acc)', 5], ['right:16%;bottom:-10px', 130, 'var(--pri)', 9]].map(([css, w, f, d]) => draw('a-breath', 200, 200, [96, 78, 60, 42, 24].map((r, k) => `<path ${k % 2 ? 'fill="var(--bg)"' : tint(f, 18 + k * 7)} d="M${100 - r} 200V${100}a${r} ${r} 0 0 1 ${r * 2} 0v100z"/>`).join(''), `${css};width:${w}px;animation-delay:-${d}s`)).join(''),
  butter: () => `${draw('a-gear slow', 400, 400, `${many(24, (k) => `<path ${tint('var(--acc)', k % 2 ? 9 : 15)} d="M200 200L186 4q14-6 28 0z" transform="rotate(${k * 15} 200 200)"/>`)}`, 'left:calc(50% - 330px);bottom:-330px;width:660px;height:660px')}${draw('a-breath', 200, 200, [96, 74, 52].map((r, k) => `<circle cx="100" cy="100" r="${r}" ${tint('#E8B95A', 26 + k * 16)}/>`).join(''), 'left:calc(50% - 150px);bottom:-150px;width:300px')}`,
  plum: () => [['right:-130px;top:6%', 380, 0], ['left:-160px;bottom:-60px', 420, 1]].map(([css, w, b]) => [96, 70, 44].map((r, k) => draw(`a-gear slow${(k + b) % 2 ? ' b' : ''}`, 200, 200, `<circle cx="100" cy="100" r="${r}" ${line('var(--pri)', 1.2, 26)}/><circle cx="${100 + r}" cy="100" r="${[4, 7, 5][k]}" ${tint(k % 2 ? 'var(--acc)' : 'var(--pri)', 58)}/>${k === 2 ? `<circle cx="100" cy="100" r="20" ${tint('var(--pri)', 26)}/>` : ''}`, `${css};width:${w}px;height:${w}px;animation-duration:${90 - k * 22}s;animation-delay:-${k * 17 + b * 9}s`)).join('')).join(''),
};

// ── what the page and all cards share ────────────────────────────────────
const levelOf = (done) => Math.floor(Math.sqrt(done / 5)) + 1;
class Base extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' }).innerHTML = `<style>${CSS}${this.constructor.css || ''}</style><div class="app adult"></div><div class="layer"></div>`;
    this._app = this.shadowRoot.querySelector('.app');
    this._layer = this.shadowRoot.querySelector('.layer');
    this._sheet = null; this._drawn = false; this._seen = {};
    const r = this.shadowRoot;
    r.addEventListener('click', (e) => {
      if (e.target.nodeName === 'DIALOG') return this.close();
      const b = e.target.closest('[data-do]');
      if (e.target.closest('.cheer')) return this._cheerEnd?.();
      if (b && !b.disabled) this['do_' + b.dataset.do]?.(b.dataset, b);
    });
    r.addEventListener('pointerdown', (e) => {
      const b = e.target.closest('.btn,.ib,.chip,.who button,.row,.tile,.lookb');
      if (!b || b.disabled || calm()) return;
      const q = b.getBoundingClientRect(), d = Math.hypot(q.width, q.height) * 2, s = document.createElement('span');
      s.className = 'rip'; s.dataset.key = 'rip';
      s.style.cssText = `width:${d}px;height:${d}px;left:${e.clientX - q.left - d / 2}px;top:${e.clientY - q.top - d / 2}px`;
      b.append(s); setTimeout(() => s.remove(), 560);
    });
    // pull a sheet down by its top to put it away
    r.addEventListener('pointerdown', (e) => {
      const d = r.querySelector('dialog[open]'), top = d?.getBoundingClientRect().top;
      if (!d || e.target.closest('button,input,select,textarea') || e.clientY - top > 64) return;
      const y0 = e.clientY;
      const move = (m) => { d.style.transform = `translateY(${Math.max(0, m.clientY - y0)}px)`; };
      const end = (m) => { r.removeEventListener('pointermove', move); ['pointerup', 'pointercancel'].forEach((n) => r.removeEventListener(n, end)); if (m.clientY - y0 > 90) this.close(m.clientY - y0); else { d.animate([{ transform: d.style.transform }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.3,1.4,.5,1)' }); d.style.transform = ''; } };
      r.addEventListener('pointermove', move); ['pointerup', 'pointercancel'].forEach((n) => r.addEventListener(n, end));
    });
    r.addEventListener('input', (e) => { const k = e.target.dataset?.bind; if (k && this._sheet) { this._sheet[k] = e.target.value; if (e.target.nodeName === 'SELECT' || e.target.dataset.live) this.draw(); } });
    r.addEventListener('cancel', (e) => { e.preventDefault(); this.close(); }, true);
    r.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('input.in')) r.querySelector('dialog .fill')?.click(); });
  }
  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (first) { fonts(); this.store = Store.of(hass); }
    if (this._tongue !== hass.language) { this._tongue = hass.language; speak(hass.language, hass.connection).then(() => { this._ready = true; if (this.isConnected) this.join(); }); }
    const people = Object.keys(hass.states).filter((e) => e.startsWith('person.')).map((e) => e + hass.states[e].attributes.friendly_name + hass.states[e].attributes.entity_picture);
    const key = !!hass.themes?.darkMode + hass.language + people.join();
    if (key !== this._look) { this._look = key; this.draw(); }
  }
  get hass() { return this._hass; }
  connectedCallback() {
    if (this._ready) this.join();
    // time slots open and close while the page is showing
    this._clock = setInterval(() => { if (!document.hidden && !this._sheet && this.d?.tasks.some((x) => x.time_from || x.time_to)) this.draw(); }, 30000);
  }
  disconnectedCallback() { this.store?.fans.delete(this._fan); clearInterval(this._clock); }
  join() { this.store.fans.add(this._fan ||= Object.assign(() => this.draw(), { el: this })); this.draw(); this.store.renew(); }

  get d() { return this.store?.data; }
  get me() { return this.d.me; }
  person(p) { return this.d.people[p]; }
  get earners() { return Object.keys(this.d.people).filter((p) => this.person(p).role !== 'tablet'); }
  name(p) { return this._hass.states[p]?.attributes.friendly_name || short(p || ''); }
  first(p) { return this.name(p).split(' ')[0]; }
  num(v) { return new Intl.NumberFormat(LANG, { maximumFractionDigits: 2 }).format(v || 0); }
  get unit() { return this.d.settings.unit; }
  // coins without a name of their own follow the reader's language
  called(u) { const n = this.d.settings[u]; return n === 'coins' ? t('coins') : n; }
  get cash() { return this.unit === 'money'; }
  say(v) { const u = this.called(this.unit), n = this.num(v); return this.cash && /^[^\w\s.]+$/.test(u) ? u + n : `${n} ${u}`; }
  // `count` is a name: the number runs up or down when it changes
  amt(v, count) { return `<span class="amt ${this.unit}"><i></i><span${count ? ` data-n="${v}" data-key="${esc(count)}"` : ''}${this.cash ? '' : ` title="${esc(this.called('coins'))}"`}>${this.cash ? esc(this.say(v)) : this.num(v)}</span></span>`; }
  day(iso) {
    const n = Math.round((asDate(iso.slice(0, 10)) - asDate(this.d.today)) / DAY), d = asDate(iso.slice(0, 10)), f = (o) => d.toLocaleDateString(LANG, o);
    return n === 0 ? t('Today') : n === 1 ? t('Tomorrow') : n === -1 ? t('Yesterday') : n > 1 && n < 7 ? f({ weekday: 'long' }) : f({ day: 'numeric', month: 'short' });
  }
  month(m) { return asDate(m + '-15').toLocaleDateString(LANG, { month: 'long' }); }
  Month(m) { const x = this.month(m); return x[0].toUpperCase() + x.slice(1); }

  // ── time slots ─────────────────────────────────────────────────────────
  clock() { return new Date().toLocaleTimeString('en-GB', { timeZone: this._hass.config?.time_zone, hour: '2-digit', minute: '2-digit' }); }
  // ahead (another day), soon (later today), due (its time is now), late, or free (any time)
  phase(x) {
    const now = this.clock();
    if (x.due > this.d.today) return 'ahead';
    if (x.due && x.due < this.d.today) return 'late';
    if (!x.time_from && !x.time_to) return 'free';
    if (x.time_from && now < x.time_from) return 'soon';
    return x.time_to && now >= x.time_to ? 'late' : 'due';
  }
  slotText(from, to) { return from && to ? t('{from} to {to}', { from, to }) : from ? t('from {from}', { from }) : t('before {to}', { to }); }
  can(p) { return this.me.manage || p === this.me.person; }
  // a parent can always do it; the others when a parent has left it on
  may(what) { return this.me.manage || this.d.settings[what]; }
  locked(p) { return !!this.person(p)?.locked; }
  // parents only have a bank when the family wants it
  banked(p) { return this.person(p)?.bank !== false; }
  get savers() { return this.earners.filter((p) => this.banked(p)); }
  get saver() { return this.savers.find((p) => this.person(p).role === 'member') || this.savers[0]; }
  lock(p) { return `<div class="empty">${icon('mdi:lock-outline')}<span>${h('Only {name} and the parents can see this bank', { name: this.first(p) })}</span></div>`; }
  // for the cards: there is a new version, and loading it means loading the whole dashboard again
  renewal() { return this.store.stale ? `<div class="empty renew" role="status">${icon('mdi:refresh')}<span class="grow">${h('Skilling has been updated')}</span><button class="btn tone" data-do="reload">${h('Reload')}</button></div>` : ''; }
  do_reload() { location.reload(); }
  // whether a parent has to say yes: for the family, for this chore and for this person
  needsOk(x) { return this.d.settings.approval && x.approve && !this.person(x.person)?.trusted; }
  // what a chore pays right now
  value(x) { if (x.person && !this.banked(x.person)) return 0; const late = !this.me.manage && x.status === 'open' && this.phase(x) === 'late'; return late ? x.value * ({ half: 0.5, none: 0 }[this.d.settings.late] ?? 1) : x.value; }

  av(p, size = 44, ring) {
    const pic = this._hass.states[p]?.attributes.entity_picture;
    return `<span class="av${ring === undefined ? '' : ' ring'}" style="--s:${size}px">${pic ? `<img src="${esc(pic)}" alt="">` : `<b>${esc(this.name(p)[0] || '?')}</b>`}${ring === undefined ? '' : `<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="45"/><circle cx="50" cy="50" r="45" pathLength="100" stroke-dasharray="${Math.max(0.01, ring * 100)} 200" ${ring ? '' : 'opacity="0"'}/></svg>`}</span>`;
  }

  // one coin for every chore paid this month
  coins(p) {
    const m = this.d.today.slice(0, 7), out = [];
    this.d.ledger.filter((r) => r.person === p && r.month === m).forEach((r) => {
      if (r.kind === 'chore') out.push(r);
      else if (r.kind === 'undo') { const i = out.findLastIndex((o) => o.task === r.task); if (i >= 0) out.splice(i, 1); }
    });
    return out;
  }
  // 36 coins fill it to the shoulders; the neck stays free
  jar(p, theme) {
    const all = this.coins(p), list = all.slice(-36), seen = (this._seen[p] ??= list.length);
    const at = (i) => {
      let row = 0, left = i;
      while (left >= (row % 2 ? 4 : 5)) { left -= row % 2 ? 4 : 5; row++; }
      const j = ((i * 7919) % 11) - 5;
      return [(row % 2 ? 62.5 : 50) + left * 25 + j * 0.4, 191 - row * 18.5 + j * 0.3, (i * 47) % 50 - 25];
    };
    const star = (r) => Array.from({ length: 10 }, (_, k) => { const a = k * Math.PI / 5, q = k % 2 ? r * 0.52 : r; return `${(q * Math.sin(a)).toFixed(1)},${(-q * Math.cos(a)).toFixed(1)}`; }).join(' ');
    const poly = (n, q) => Array.from({ length: n }, (_, k) => `${(q * Math.sin(k * 2 * Math.PI / n)).toFixed(1)},${(-q * Math.cos(k * 2 * Math.PI / n)).toFixed(1)}`).join(' ');
    const face = {
      tots: `<polygon class="f" points="${star(17)}" stroke-linejoin="round"/>`, space: `<polygon class="f" points="${star(17)}" stroke-linejoin="round"/>`,
      meadow: `<path class="f" d="M0-13C6-15 10-9 8-5 14-5 15 3 9 5 11 11 4 15 0 10-4 15-11 11-9 5-15 3-14-5-8-5-10-9-6-15 0-13z"/><circle class="n" r="4.6"/>`,
      arcade: '<path class="f" d="M-7-12H7V-7H12V7H7V12H-7V7H-12V-7H-7z"/><path class="n" d="M0-6V6"/>',
      dinos: '<path class="f" d="M0-14C8-14 12-2 11 4 10 11 5 13.5 0 13.5S-10 11-11 4C-12-2-8-14 0-14z"/><path class="n" d="M-9 1l4-4 5 4 5-4 4 4"/>',
      candy: '<path class="f" d="M-8-3l-6-5v16l6-5zM8-3l6-5v16l-6-5z"/><circle class="f" r="9.4"/><path class="n" d="M-5 4Q0-8 5-4"/>',
      ducks: `<circle class="f" r="13"/><path class="n" d="M-6-3v-1M6-3v-1M-6 4q6 5 12 0"/>`, monsters: `<circle class="f" r="13"/><circle class="n" r="6.5"/><circle class="n" r="1.5"/>`,
      robots: `<polygon class="f" points="${poly(8, 13.6)}"/><circle class="n" r="5"/>`, slime: '<path class="f" d="M-13 9C-13-4-8-12 0-12S13-4 13 9Q8 13 4 9 0 14-4 9-8 13-13 9z"/><path class="n" d="M-4-3v-1M4-3v-1"/>',
      ghosts: '<path class="f" d="M-11 12V-1C-11-9-6-13 0-13S11-9 11-1v13l-5.5-4L0 12l-5.5-4z"/><path class="n" d="M-4-3v-1M4-3v-1"/>', snacks: '<circle class="f" r="13"/><circle class="n" r="4.5"/><path class="n" d="M-8-4l2 1M7-6l-1 2M6 7l-2-1"/>',
      ninjas: '<path class="f" d="M0-14L4-4 14 0 4 4 0 14-4 4-14 0-4-4z"/><circle class="n" r="2.5"/>', mixtape: '<circle class="f" r="13"/><circle class="n" r="8.5"/><circle class="n" r="2.5"/>',
      capybara: '<circle class="f" r="12.5"/><path class="n" d="M0-6V6M-6 0H6M-4-4l8 8M4-4l-8 8"/>', doodles: `<polygon class="f" points="${star(14.5)}" stroke-linejoin="round"/>`,
      coffee: '<ellipse class="f" rx="10" ry="13.5"/><path class="n" d="M1-10q-6 5 0 10t-1 10"/>', housecat: '<path class="f" d="M0-1C6-1 10 5 8 10 5 14-5 14-8 10-10 5-6-1 0-1z"/><circle class="f" cx="-10" cy="-3" r="3.4"/><circle class="f" cx="-4" cy="-9.5" r="3.6"/><circle class="f" cx="4" cy="-9.5" r="3.6"/><circle class="f" cx="10" cy="-3" r="3.4"/>',
      autumn: '<path class="f" d="M0-14C10-8 12 4 0 13-12 4-10-8 0-14z"/><path class="n" d="M0-7V9"/>',
      teen: '<rect class="f" x="-12" y="-12" width="24" height="24" rx="8"/><path class="n" d="M-4 4L4-4"/>',
      city: `<polygon class="f" points="${poly(6, 13.6)}" stroke-linejoin="round"/><polygon class="n" points="${poly(6, 8)}"/>`,
    }[this._id] || '<circle class="f" r="13"/><circle class="n" r="8.6"/>';
    return `<svg class="jar" viewBox="0 0 200 222" role="img" aria-label="${h('{n} chores paid this month', { n: all.length })}">
      <clipPath id="inside"><path d="${GLASS}"/></clipPath><path class="glass" d="${GLASS}"/>
      <g clip-path="url(#inside)">${list.map((r, i) => { const [x, y, a] = at(i); return `<g data-key="${esc(r.id)}" class="c${this.cash ? '' : ' gem'}" style="--d:${i < seen ? i * 24 : 520}ms"><g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${a})">${face}</g></g>`; }).join('')}</g>
      <path class="shine" d="M42 96v62"/><rect class="lid" x="44" y="14" width="112" height="25" rx="12"/></svg>`;
  }

  // ── a chore ────────────────────────────────────────────────────────────
  row(x, opt = {}, n = 0) {
    const todo = x.status === 'open', ph = todo ? this.phase(x) : '', oldDay = x.due && x.due < this.d.today;
    const min = (c) => c.split(':').reduce((a, y) => a * 60 + +y, 0);
    const day = ph === 'ahead' ? `<span class="day">${esc(this.day(x.due))}</span>` : todo && oldDay ? `<span class="day late">${h('From {day}', { day: this.day(x.due).toLowerCase() })}</span>` : '';
    const slot = todo && (x.time_from || x.time_to) && !oldDay ? `<span class="time${ph === 'late' ? ' late' : ''}">${icon('mdi:clock-outline')}${esc(ph === 'late' ? t('Late, it was before {to}', { to: x.time_to }) : this.slotText(ph === 'due' && x.time_to ? '' : x.time_from, x.time_to))}</span>` : '';
    const part = ph === 'due' && x.time_from && x.time_to ? (min(x.time_to) - min(this.clock())) / (min(x.time_to) - min(x.time_from)) : null;
    const who = opt.who && x.person ? `<span>${esc(this.first(x.person))}</span>` : '';
    const mine = this.me.manage || this.me.role === 'tablet' || !x.person || x.person === this.me.person, title = x.title;
    let end = '';
    if (opt.approve) end = `<button class="ib" data-do="reject" data-id="${esc(x.id)}" aria-label="${h('Send {title} back', { title })}">${icon('mdi:undo-variant')}</button><button class="ib on" data-do="approve" data-id="${esc(x.id)}" aria-label="${h('Approve {title}', { title })}">${icon('mdi:check-bold')}</button>`;
    else if (!todo) end = mine && this.may('undo') && (x.status === 'pending' || this.me.manage || !this.needsOk(x)) ? `<button class="ib" data-do="undo" data-id="${esc(x.id)}" aria-label="${h('Undo {title}', { title })}">${icon('mdi:undo-variant')}</button>` : '';
    else if (mine && (this.may('early') || !['soon', 'ahead'].includes(ph))) end = `<button class="tick" data-do="tick" data-id="${esc(x.id)}" aria-label="${h('Done: {title}', { title })}">${COOKIE}${icon('mdi:check-bold')}</button>`;
    return `<article class="task${x.status === 'done' ? ' was' : ''}${ph === 'due' ? ' due' : ph === 'soon' ? ' soon' : ''}" data-key="${esc(x.id)}" style="--n:${n % 5}"><div class="pic">${COOKIE}${icon(x.icon)}</div>
      <div class="grow"><div class="t">${esc(title)}</div>${x.note && todo ? `<div class="mute small">${esc(x.note)}</div>` : ''}<div class="m">${who}${day}${slot}${opt.claim ? this.claimer(x) : ''}${opt.claim === undefined ? this.taken(x) : ''}</div></div>
      ${this.value(x) ? `<span class="price">${this.amt(this.value(x))}</span>` : ''}${end}${part === null ? '' : `<span class="left${part < 0.2 ? ' hurry' : ''}"><i style="width:${(part * 100).toFixed(1)}%"></i></span>`}</article>`;
  }
  claimer(t) {
    const p = this.focus;
    if (t.open && !t.person && p && this.may('claim') && (this.me.manage || this.me.role === 'tablet' || p === this.me.person)) return `<button class="btn bare small" style="min-height:44px;margin:-6px 0 -6px -12px" data-do="claim" data-id="${esc(t.id)}">${p === this.me.person ? h('Save it for me') : h('Save it for {name}', { name: this.first(p) })}</button>`;
    return '';
  }
  taken(x) { return x.open && x.person && x.status === 'open' && this.can(x.person) ? `<button class="btn bare small" style="min-height:44px;margin:-6px 0 -6px -12px" data-do="release" data-id="${esc(x.id)}">${h('Let someone else')}</button>` : ''; }
  list(tasks, opt = {}) { return `<div class="list${opt.plain ? '' : ' do'}">${tasks.map((x, i) => this.row(x, opt, i)).join('')}</div>`; }

  // the person this screen is about; null means the whole family
  get focus() { return this.me.role && this.me.role !== 'tablet' ? this.me.person : null; }
  mine(p) { return this.d.tasks.filter((t) => t.person === p && t.status === 'open').sort((a, b) => this.order(a).localeCompare(this.order(b))); }
  order(x) { return `${x.due || '9'} ${{ late: 0, due: 1, free: 2 }[this.phase(x)] ?? 3} ${x.time_from || x.time_to || '99'}`; }
  now(p) { return this.mine(p).filter((t) => !t.due || t.due <= this.d.today); }
  later(p) { return this.mine(p).filter((t) => t.due > this.d.today); }
  grabs(p) { return this.d.tasks.filter((t) => t.status === 'open' && !t.person && (!p || !t.for.length || t.for.includes(p))).sort((a, b) => this.order(a).localeCompare(this.order(b))); }
  waiting(p) { return this.d.tasks.filter((t) => t.status === 'pending' && (!p || t.person === p)); }
  finished(p) { return this.d.tasks.filter((t) => t.status === 'done' && (!p || t.person === p) && t.done_at?.slice(0, 10) === this.d.today); }

  // ── doing things ───────────────────────────────────────────────────────
  async run(action, data, said, undo) {
    try {
      const r = await this.store.do(action, data);
      if (said) this.snack(said, undo && { undo });
      return r ?? true;
    } catch (e) {
      const why = e?.message || t('That didn’t work. Try again');
      if (this._sheet) { this._sheet.error = why; this.draw(); } else this.snack(why);
      return null;
    }
  }
  snack(text, more) { clearTimeout(this._snackT); this._snack = { text, ...more, n: Date.now() }; this.draw(); this._snackT = setTimeout(() => { this._snack = null; this.draw(); }, more?.undo ? 7000 : 4200); }
  // save what a sheet holds, and close it when that worked
  async keep(action, data, said) { if (await this.run(action, data)) { await this.close(); this.snack(said); } }
  open(sheet) { this._sheet = sheet; this.draw(); }
  async close(from = 0) {
    const s = this._sheet, d = this.shadowRoot.querySelector('dialog');
    if (!s) return;
    if (d.open && !calm()) await d.animate([{ transform: `translateY(${from}px)` }, { transform: 'translateY(100%)', opacity: innerWidth < 720 ? 1 : 0 }], { duration: 200, easing: 'cubic-bezier(.3,0,1,1)' }).finished.catch(() => {});
    d.style.transform = '';
    if (this._sheet === s) { this._sheet = null; this.draw(); }
  }
  do_close() { this.close(); }
  do_set(x) { let v = x.v; if (v === 'true' || v === 'false') v = v === 'true'; this._sheet[x.k] = v; this.draw(); }
  do_toggle(x) { this._sheet[x.k] = !this._sheet[x.k]; this.draw(); }
  do_pick(x) { const a = this._sheet[x.k], v = x.n ? Number(x.v) : x.v; this._sheet[x.k] = a.includes(v) ? a.filter((y) => y !== v) : [...a, v]; this.draw(); }
  do_go(x) { go(x.path); }
  do_undoSnack() { const id = this._snack?.undo; this._snack = null; this.run('undo', { task: id }); this.draw(); }
  do_undo(x) { this.run('undo', { task: x.id }, t('Back on the list')); }
  do_release(x) { this.run('release', { task: x.id }); }
  do_claim(x) { this.run('claim', { task: x.id, person: this.focus }, t('Saved for {name}', { name: this.first(this.focus) })); }
  do_approve(x) { const y = this.d.tasks.find((z) => z.id === x.id); this.run('approve', { task: x.id }, this.value(y) ? t('{name} got {value}', { name: this.first(y.person), value: this.say(y.value) }) : t('Approved'), x.id); }
  async do_approveAll(x, b) { b.disabled = true; const all = this.waiting(); for (const y of all) if (!(await this.run('approve', { task: y.id }))) return; this.snack(tn(all.length, '{n} chore approved', '{n} chores approved')); }
  do_reject(x) { const y = this.d.tasks.find((z) => z.id === x.id); this.run('reject', { task: x.id }, t('Sent back to {name}', { name: this.first(y.person) })); }
  do_tick(x, b) {
    const t = this.d.tasks.find((y) => y.id === x.id);
    if (!t.person && !this.focus) return this.open({ type: 'who', task: t.id });
    this.finish(t, t.person || this.focus, b);
  }
  async do_by(x) { const y = this.d.tasks.find((z) => z.id === this._sheet.task); await this.close(); if (y) this.finish(y, x.p, this.shadowRoot.querySelector(`[data-key="${CSS.escape(y.id)}"] .tick`)); }
  async finish(y, p, b) {
    if (this._busy === y.id) return;
    this._busy = y.id;
    const from = b?.getBoundingClientRect(), card = b?.closest('.task');
    b?.classList.add('done');
    navigator.vibrate?.(18);
    window.dispatchEvent(new CustomEvent('haptic', { detail: 'success' }));
    if (!calm()) await new Promise((r) => setTimeout(r, 260));
    card?.classList.add('gone');
    const worth = this.value({ ...y, person: p }), direct = this.me.manage || !this.needsOk({ ...y, person: p }), value = this.say(worth);
    const said = !worth ? t('Done!') : !direct ? t('Done! {value} after a parent’s OK', { value }) : p === this.me.person ? t('{value} in your bank', { value }) : t('{value} in {whose} bank', { value, whose: of(this.first(p)) });
    const ok = await this.run('complete', { task: y.id, person: p }, said, this.may('undo') ? y.id : undefined);
    this._busy = null;
    if (!ok) { b?.classList.remove('done'); card?.classList.remove('gone'); return; }
    if (from) this.fly(from);
    if (!this.now(p).length && y.person) this.party(from);
  }
  coinSvg() { const s = document.createElement('div'); s.className = 'fly' + (this.cash ? '' : ' gem'); s.innerHTML = '<svg viewBox="-16 -16 32 32"><circle r="14"/><circle r="9" fill="none" style="fill:none"/></svg>'; this._layer.append(s); return s; }
  fly(from) {
    const jar = this.shadowRoot.querySelector('.jarbtn');
    if (calm() || !jar) return;
    const to = jar.getBoundingClientRect(), x0 = from.left + from.width / 2 - 17, y0 = from.top + from.height / 2 - 17, x1 = to.left + to.width / 2 - 17, y1 = Math.max(-40, to.top + 4);
    // around the jar and in from above, never across the glass
    const right = x0 > to.right + 60, side = right ? to.right + 56 : to.left - 90, far = right ? Math.max(x0, side + 60) : Math.min(x0, side - 60), top = Math.max(0, y1 - 150), steps = 24;
    const on = (k, p0, p1, p2, p3) => (1 - k) ** 3 * p0 + 3 * (1 - k) ** 2 * k * p1 + 3 * (1 - k) * k * k * p2 + k ** 3 * p3;
    const s = this.coinSvg();
    s.animate(Array.from({ length: steps + 1 }, (_, i) => { const k = i / steps; return { transform: `translate(${on(k, x0, far, side, x1)}px,${on(k, y0, y0 - 40, top, y1)}px) rotateY(${k * 900}deg) scale(${1 + Math.sin(k * Math.PI) * 0.4 - (k === 1 ? 0.4 : 0)})`, opacity: k === 1 ? 0 : 1 }; }), { duration: 760, easing: 'cubic-bezier(.3,0,.6,1)' })
      .finished.then(() => { s.remove(); jar.classList.add('gulp'); setTimeout(() => jar.classList.remove('gulp'), 620); }).catch(() => s.remove());
  }
  // the day's list is empty: one burst, from where the last chore was
  party(from) {
    if (calm() || !from || !this.d.settings.cheer) return;
    const x0 = from.left + from.width / 2, y0 = from.top;
    for (let i = 0; i < 22; i++) {
      const s = this.coinSvg(), a = -Math.PI / 2 + (i / 21 - 0.5) * 2.4, v = 150 + (i * 53) % 130, x = Math.cos(a) * v, y = Math.sin(a) * v;
      s.animate([{ transform: `translate(${x0}px,${y0}px) scale(.3)`, opacity: 1 }, { transform: `translate(${x0 + x}px,${y0 + y}px) rotateY(400deg) scale(.8)`, opacity: 1, offset: 0.4, easing: 'cubic-bezier(.5,0,1,1)' }, { transform: `translate(${x0 + x * 1.5}px,${y0 + 420}px) rotateY(1100deg) scale(.7)`, opacity: 0 }], { duration: 1500 + (i * 37) % 400, easing: 'cubic-bezier(0,.6,.4,1)' }).finished.finally(() => s.remove());
    }
  }

  cheer(text, inner) {
    if (calm() || !this.d.settings.cheer || this._layer.querySelector('.cheer')) return;
    this._layer.insertAdjacentHTML('beforeend', `<div class="cheer" role="status"><div class="medal">${COOKIE}${inner}</div><h1>${esc(text)}</h1></div>`);
    const el = this._layer.querySelector('.cheer');
    this._cheerEnd = () => { el.classList.add('bye'); setTimeout(() => el.remove(), 350); this._cheerEnd = null; };
    setTimeout(() => this.party({ left: innerWidth / 2, top: innerHeight / 2, width: 0, height: 0 }), 380);
    setTimeout(() => this._cheerEnd?.(), 3000);
  }
  // a new level or a goal within reach, for the person on the screen
  milestones(theme) {
    const p = this.focus, x = p && this.person(p);
    if (!x || !['tots', 'kids', 'teen'].includes(theme)) return;
    const now = { level: this.d.settings.levels ? levelOf(x.done) : 1, goal: !!x.goal && x.balance >= x.goal.amount, name: x.goal?.title }, was = (this._mile ||= {})[p];
    this._mile[p] = now;
    if (!was) return;
    if (now.level > was.level) this.cheer(t('Level {n}!', { n: now.level }), `<b>${now.level}</b>`);
    else if (now.goal && !was.goal && was.name === now.name) this.cheer(t('You can afford it!'), icon('mdi:flag-checkered'));
  }
  // numbers run to their new value
  count() {
    this._app.querySelectorAll('[data-n]').forEach((el) => {
      const to = +el.dataset.n, from = el._n;
      el._n = to;
      if (from === undefined || from === to || calm()) return;
      const t0 = performance.now(), whole = Number.isInteger(from) && Number.isInteger(to), id = (el._run = (el._run || 0) + 1);
      const step = (now) => {
        if (el._run !== id || !el.isConnected) return;
        const k = Math.min(1, (now - t0) / 900), v = from + (to - from) * (1 - (1 - k) ** 3), y = k === 1 ? to : whole ? Math.round(v) : Math.round(v * 10) / 10;
        el.textContent = this.cash ? this.say(y) : this.num(y);
        if (k < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
  }
  sky(id) {
    if (!this.d.settings.motion || !SCENES[id]) return '';
    const hour = +this.clock().slice(0, 2), dark = !!this._hass.themes?.darkMode, sun = this._hass.states['sun.sun']?.state, night = dark || (sun ? sun === 'below_horizon' : hour < 6 || hour >= 20);
    return `<div class="sky${night ? ' night' : ''}" aria-hidden="true">${SCENES[id]({ dark, night })}</div>`;
  }
  // the looks of a group, shown as they are
  lookTiles(now, act) {
    const dark = this._hass.themes?.darkMode ? ' dark' : '', mine = groupOf(now);
    return (g) => `<div class="looks">${inGroup(g).map((id) => `<button type="button" class="lookb ${g} ${id}${dark}" data-key="${esc(id)}" data-do="${act}" data-k="theme" data-v="${esc(id)}" aria-pressed="${g === mine && now === id}">${this.sky(id)}<i></i><span>${h(LOOKS[id][1])}</span></button>`).join('')}</div>`;
  }
  // things arrive one after another when a screen opens; from the side when it replaces another
  enter(dx = 0) {
    if (calm()) return;
    // everything moves: the parts named here as one piece each, and whatever isn't named or doesn't hold any of them as a whole
    const piece = '.top>*,h1,.hero .stat,.level,.jarbtn,.sec>header,.list>*,.tile,.box,.empty,.sum,.acts .btn,.people>.sec>.row,.tabs,.sec>.fold,.sec>.btn,.hd,.lookb', parts = [], seen = (e) => e.getClientRects().length && e.getBoundingClientRect().top < innerHeight;
    const walk = (e) => [...e.children].forEach((c) => {
      if (c.matches('.sky,nav,dialog,style')) return;
      if (getComputedStyle(c).display === 'contents') { walk(c); return; }
      if (!seen(c)) return;
      if (!c.matches(piece) && c.querySelector(piece)) walk(c); else parts.push(c);
    });
    walk(this._app.querySelector('main .wrap') || this._app);
    parts.forEach((e, i) => e.animate([{ opacity: 0, transform: dx ? `translateX(${dx}px)` : 'translateY(34px) scale(.94)' }, { opacity: 1, transform: 'none' }], { duration: dx ? 420 : 560, delay: Math.min(i, 16) * (dx ? 14 : 34), easing: dx ? 'cubic-bezier(.2,0,0,1)' : 'cubic-bezier(.2,1.3,.4,1)', fill: 'backwards' }));
  }

  // ── sheets every screen can open ───────────────────────────────────────
  sheetWho(s) {
    const y = this.d.tasks.find((x) => x.id === s.task);
    const people = this.earners.filter((p) => !y?.for.length || y.for.includes(p));
    return [t('Who did it?'), `<div class="chips" style="justify-content:center">${people.map((p) => `<button class="tile clip" data-do="by" data-p="${esc(p)}" style="display:grid;justify-items:center;gap:8px;padding:12px;border-radius:24px;font-weight:600">${this.av(p, 76)}${esc(this.first(p))}</button>`).join('')}</div>`, ''];
  }

  scene() { return 'card'; }
  draw() {
    if (!this._hass || !this._ready) return;
    const id = this.d && Object.keys(this.d.people).length ? this.theme() : 'adult', theme = groupOf(id);
    this._id = id;
    this._app.className = `app ${theme} ${id}${this._hass.themes?.darkMode ? ' dark' : ''}`;
    this._layer.className = this._app.className + ' layer';
    let html;
    if (!this.d) html = this.store?.error ? `<div class="empty" style="margin:16px">${icon('mdi:connection')}<span>${esc(this.store.error)}. ${h('Trying again…')}</span></div>` : '<div style="min-height:120px"></div>';
    else html = this.html(theme);
    const sheet = this._sheet && this.d ? this['sheet' + this._sheet.type[0].toUpperCase() + this._sheet.type.slice(1)](this._sheet) : null;
    html += `<dialog aria-label="${esc(sheet?.[0] || '')}">${sheet ? `<div class="sheet s-${this._sheet.type}"><h2>${esc(sheet[0])}</h2>${sheet[1]}</div>${this._sheet.error ? `<p class="oops" role="alert">${esc(this._sheet.error)}</p>` : ''}${sheet[2] ? `<div class="bar">${sheet[2]}</div>` : ''}` : ''}</dialog>`;
    const scene = this.d ? this.scene() : null, fresh = scene !== this._scene;
    const old = new Map([...this._app.querySelectorAll('.list>[data-key]')].map((n) => [n.dataset.key, n.getBoundingClientRect()]));
    const tpl = document.createElement('template');
    tpl.innerHTML = (this.d ? this.sky(id) : '') + html;
    morph(this._app, tpl.content);
    const n = this._snack, shown = this._layer.querySelector('.snack');
    if (shown?.dataset.n !== String(n?.n)) {
      shown?.remove();
      if (n) this._layer.insertAdjacentHTML('afterbegin', `<div class="snack" role="status" data-n="${n.n}"><span class="grow">${esc(n.text)}</span>${n.undo ? `<button class="btn bare" data-do="undoSnack">${h('Undo')}</button>` : '<span style="width:12px"></span>'}</div>`);
    }
    const dlg = this.shadowRoot.querySelector('dialog');
    if (sheet && !dlg.open) { dlg.showModal(); if (matchMedia('(pointer:coarse)').matches) dlg.querySelector('.in')?.blur(); } else if (!sheet && dlg.open) dlg.close();
    if (this.d) { this.count(); this.milestones(theme); }
    if (fresh && this.d) { this.enter(this._drawn ? this._from || 0 : 0); this._scene = scene; } else if (this._drawn && this.d && !calm()) {
      this._app.querySelectorAll('.list>[data-key]').forEach((n) => {
        const a = old.get(n.dataset.key), b = n.getBoundingClientRect();
        if (!a) n.animate([{ opacity: 0, transform: 'scale(.9)' }, { opacity: 1, transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.2,1.2,.4,1)' });
        else if (Math.abs(a.top - b.top) + Math.abs(a.left - b.left) > 1) n.animate([{ transform: `translate(${a.left - b.left}px,${a.top - b.top}px)` }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.2,0,0,1)' });
      });
    }
    this._drawn = !!this.d;
  }
}

// ── the page: /skilling, /skilling/bank/emma, /skilling/family, /skilling/manage ─
// What each version added, newest first. Every version needs a line of its own here; a test checks it.
const ADDED = [
  ['0.3.3', 'mdi:storefront-outline', 'In the Marketplace', 'Skilling is now in Home Assistant’s official list. Nothing else has changed'],
  ['0.3.2', 'mdi:refresh', 'Dashboards stay put', 'After an update, the cards show a Reload button instead of reloading the dashboard by themselves'],
  ['0.3.1', 'mdi:phone-rotate-landscape', 'Pop-ups on a phone held sideways', 'The card fits the screen, and large text no longer hides a tab'],
  ['0.3.0', 'mdi:hand-coin-outline', 'Ask to be paid', 'Children can ask for their money before the month ends, and a parent says yes or no'],
  ['0.3.0', 'mdi:check-decagram-outline', 'Approval, child by child', 'Choose under Settings whose chores a parent approves, or turn it off for everyone'],
  ['0.3.0', 'mdi:cellphone', 'Every size of phone', 'Small and folding phones, large text, and phones held sideways'],
  ['0.2.2', 'mdi:gesture-tap-button', 'Buttons in reach', 'With the whole app in a pop-up on a phone, buttons, messages and the menu stay on the screen'],
  ['0.2.1', 'mdi:view-dashboard-outline', 'Scenery that fits its card', 'With the whole app on a dashboard, what floats up in the background keeps to the card'],
  ['0.2.0', 'mdi:check-decagram-outline', 'The first finished version', 'New betas are now only offered to those who ask for them'],
  ['0.2.0b7', 'mdi:view-dashboard-outline', 'The whole app on a dashboard', 'A new card holds every page, for a pop-up or a screen on the wall'],
  ['0.2.0b6', 'mdi:palette', '50 looks', 'Ten for each age. Meet the ninja cats, the capybaras and the sock that got away'],
  ['0.2.0b6', 'mdi:piggy-bank-outline', 'No bank for parents', 'Parents do chores without being paid for them, unless you turn their bank on under Settings'],
  ['0.2.0b5', 'mdi:refresh', 'Always the latest', 'After an update, open pages renew themselves'],
  ['0.2.0b3', 'mdi:cellphone', 'Made for phones', 'Much less scrolling, and the menu stays clear of the phone’s own buttons'],
  ['0.2.0b2', 'mdi:hand-coin', 'Just coins', 'Coins are simply called coins, unless you give them a name'],
  ['0.2.0b1', 'mdi:cash-multiple', 'Money or coins', 'The family picks one, and each person has one balance'],
  ['0.2.0b1', 'mdi:auto-fix', 'A setup guide', 'Goes through every setting. Run it again with Reconfigure, on Skilling under Devices & services'],
];
const NEWS = ADDED[0][0];
const VIEWS = { today: ['Today', 'mdi:checkbox-marked-circle-auto-outline'], bank: ['Bank', 'mdi:piggy-bank-outline'], family: ['Family', 'mdi:account-group-outline'], manage: ['Manage', 'mdi:tune-variant'] };
class Panel extends Base {
  static css = `
:host{height:100vh;height:100dvh;overflow:hidden;margin:calc(-1*var(--pt,0px)) 0 calc(-1*var(--pb,0px))}
.app{height:100%;display:grid;grid-template:minmax(0,1fr) auto/minmax(0,1fr);transition:background .6s}
.app.layer{display:block;height:0}
main{overflow:auto;overflow-x:clip;padding:0 16px 120px;position:relative;z-index:1;grid-row:1}
.sky{grid-area:1/1/-1/-1;position:absolute}
@media ((max-width:599px) or ((max-width:899px) and (min-height:501px))){.sky{bottom:calc(58px + var(--safe-area-inset-bottom,env(safe-area-inset-bottom,0px)))}}
.wrap{display:grid;gap:28px;max-width:1180px;margin:0 auto;grid-template-columns:minmax(0,1fr)}
.top{display:flex;align-items:center;gap:8px;min-height:64px;padding-top:var(--safe-area-inset-top,env(safe-area-inset-top,0px))}
.top .who{flex:1;min-width:0}
.top h1{padding:16px 0}
nav{position:relative;display:flex;justify-content:center;gap:4px;padding:10px 8px calc(12px + var(--safe-area-inset-bottom,env(safe-area-inset-bottom,0px)));background:var(--surf);z-index:3!important}
nav .n{flex:1;max-width:132px;display:grid;justify-items:center;gap:4px;font-size:13px;font-weight:600;color:var(--mute);position:relative}
nav .n span{display:grid;place-items:center;width:60px;height:34px;border-radius:17px;position:relative}
nav .n span:before{content:"";position:absolute;inset:0;border-radius:inherit;background:var(--pc);transform:scaleX(.3);opacity:0;transition:transform .4s var(--spring),opacity .15s}
nav .n span ha-icon{position:relative;transition:transform .4s var(--spring)}
nav .n:active ha-icon{transform:scale(.8)}
nav .n[aria-current]{color:var(--ink)}nav .n[aria-current] span{color:var(--on-pc)}nav .n[aria-current] span:before{transform:none;opacity:1}nav .n[aria-current] ha-icon{transform:scale(1.08)}
nav em{position:absolute;right:8px;top:-3px;min-width:20px;height:20px;padding:0 5px;border-radius:10px;background:var(--acc);color:var(--on-acc);font:700 12px/20px var(--font);text-align:center;animation:pop .5s var(--spring)}
.fab{position:absolute;right:16px;bottom:calc(100% + 16px);width:64px;height:64px;border-radius:22px;background:var(--pri);color:var(--on-pri);display:grid;place-items:center;box-shadow:0 6px 18px rgba(0,0,0,.24);transition:border-radius .35s var(--spring),transform .3s var(--spring);animation:pop .5s var(--spring)}
.fab:active{border-radius:32px;transform:scale(.94) rotate(90deg)}.fab ha-icon{--mdc-icon-size:30px}
.snack{bottom:calc(100px + var(--safe-area-inset-bottom,env(safe-area-inset-bottom,0px)))}
.hero{display:grid;grid-template-columns:minmax(0,1fr) clamp(118px,32cqi,250px);gap:8px 20px;align-items:center}
.hero>div{display:grid;gap:18px}
.tots .hero{padding-top:40px}
.teen .hero{align-items:end}
.clean .hero{grid-template-columns:minmax(0,1fr)}
.level{display:grid;gap:8px;max-width:360px}.level p{display:flex;flex-wrap:wrap;justify-content:space-between;gap:0 12px;font-weight:600}.level span{white-space:nowrap}
.cols{display:grid;gap:28px;grid-template-columns:minmax(0,1fr);align-items:start}
.people{display:grid;gap:20px;grid-template-columns:repeat(auto-fill,minmax(min(100%,290px),1fr));align-items:start}
.spread .list{grid-template-columns:repeat(auto-fill,minmax(min(100%,320px),1fr));gap:8px}.spread .task{border-radius:var(--rs)!important}
.vault{display:grid;gap:20px;grid-template-columns:minmax(0,1fr);align-items:center}
.vault .jarbtn{max-width:min(280px,64cqi);margin:0 auto}
.sums{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px}
.sum{display:grid;gap:4px;align-content:start}
.acts{display:flex;flex-wrap:wrap;gap:8px}.acts:empty{display:none}
.shop{display:grid;grid-template-columns:repeat(auto-fill,minmax(148px,1fr));gap:10px}
.tile{display:grid;justify-items:start;align-content:space-between;gap:12px;min-height:148px;padding:18px;border-radius:var(--r);background:var(--surf);font-weight:600;overflow:hidden;transition:border-radius .35s var(--spring),transform .25s var(--spring)}
.tile:active:not(:disabled){transform:scale(.97)}
.tile .pic{width:52px;height:52px}.tile:not(:disabled) .pic .shape{animation:turn 16s linear infinite}
.tile:disabled{opacity:1}.tile:disabled .pic{filter:grayscale(1);opacity:.5}
.row{display:flex;align-items:center;gap:14px;width:100%;min-height:64px;padding:10px 16px;background:var(--surf);border-radius:var(--rs);overflow:hidden}
.list>.row:first-child{border-top-left-radius:var(--r);border-top-right-radius:var(--r)}.list>.row:last-child{border-bottom-left-radius:var(--r);border-bottom-right-radius:var(--r)}
.row .grow b{font-weight:600;display:block;overflow-wrap:break-word}
.right b{display:block;line-height:1.1}
.minus{color:var(--mute)}
.words .task.f{display:grid;gap:8px;padding:14px 16px}.words .in{min-height:48px;background:var(--surf2);field-sizing:content}.words span{overflow-wrap:anywhere;font-weight:400}
.news{display:grid;gap:18px}.news header{display:flex;align-items:center;gap:12px}.news header>ha-icon{color:var(--acc);animation:hover 3s ease-in-out infinite;--y:-3px;--t:12deg}
.news>div{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr));gap:16px 24px}.news p{display:flex;gap:12px;align-items:flex-start}.news .pic{width:42px!important;height:42px;color:var(--on-pc)!important}.news .pic .shape{display:block!important}
.words .late{color:var(--bad)}
.sheet .two{align-items:start}.sheet h3{font-size:16px;font-weight:600;margin-top:4px}
.both{display:flex;gap:4px}.kid{display:flex;align-items:center;gap:12px;font-weight:600}
.pay{display:flex;flex-wrap:wrap;align-items:center;gap:12px 16px}.pay .grow{min-width:140px}
/* tabs, and parts that fold on a phone */
.tabs{display:flex;flex-wrap:wrap;gap:4px;padding:4px;border-radius:26px;background:var(--surf)}.tabs span{display:flex;gap:4px;flex:1 0 auto;max-width:100%}
.tabs button{flex:1 0 auto;text-align:center;min-height:44px;padding:0 min(10px,1.9cqi);border-radius:22px;font-weight:600;font-size:clamp(11.5px,3.75cqi,14px);color:var(--mute);transition:background .25s,border-radius .35s var(--spring)}
.tabs button[aria-pressed=true]{background:var(--pri);color:var(--on-pri)}
.clean .tabs,.clean .tabs button{border-radius:4px}
.fold{display:flex;align-items:center;gap:12px;width:100%;min-height:48px;padding:0 4px;text-align:left}
.fold>ha-icon{color:var(--mute);transition:transform .35s var(--spring)}.fold[aria-expanded=true]>ha-icon{transform:rotate(180deg)}
.fold.who1{padding:8px 14px 8px 8px;min-height:60px;background:var(--surf);border-radius:var(--rs)}
.vin{display:grid;gap:24px}
@media ((max-width:599px) or ((max-width:899px) and (min-height:501px))){
main{padding-bottom:28px}
nav{padding-top:6px;padding-bottom:calc(6px + var(--safe-area-inset-bottom,env(safe-area-inset-bottom,0px)));align-items:center}
nav .n{order:1;gap:1px;font-size:12px}nav .n span{width:54px;height:30px}
nav .n:nth-of-type(n+3){order:3}
.fab{order:2;position:static;flex:none;width:52px;height:46px;border-radius:18px;margin:0 6px;box-shadow:none}.fab ha-icon{--mdc-icon-size:28px}
.snack{bottom:calc(74px + var(--safe-area-inset-bottom,env(safe-area-inset-bottom,0px)))}
.top{position:sticky;top:0;z-index:5;min-height:calc(56px + var(--safe-area-inset-top,env(safe-area-inset-top,0px)))}
.top:before{content:"";position:absolute;inset:0 -16px;background:var(--bg);opacity:0;transition:opacity .2s;box-shadow:0 1px 0 color-mix(in srgb,var(--ink) 10%,transparent)}
:host([data-down]) .top:before{opacity:1}
.top>*{position:relative}
}
/* a phone held sideways is wide but low, so it's a phone all the same */
@media ((max-width:719px) or (max-height:500px)){
main{padding-left:12px;padding-right:12px}
.wrap,.cols{gap:14px}.people{gap:8px}
.top:before{inset:0 -12px}.top h1{padding:0;font-size:24px}
.tabs{box-shadow:0 0 0 5px var(--bg);position:sticky;top:calc(56px + var(--safe-area-inset-top,env(safe-area-inset-top,0px)));z-index:4}
.sec>header{min-height:36px}h2,.tots h2{font-size:17px}
h1{font-size:26px}.teen h1{font-size:34px}.tots h1{font-size:30px}
.app{--row:60px}.app.kids,.app.teen{--row:62px}.app.tots{--r:28px}
.hero{grid-template-columns:minmax(0,1fr) 88px;gap:4px 14px}.hero>div{gap:10px}.tots .hero{padding-top:0}
.stats{gap:6px}.stat{min-height:32px;padding:0 12px 0 8px;font-size:14px}
.task{padding:6px 8px 6px 12px;gap:12px}.pic{width:40px;height:40px}.tick{width:48px;height:48px}
.tots .list.do{gap:8px}.tots .list.do .task{min-height:0;padding:10px 10px 10px;gap:4px}
.tots .list.do .pic{width:62px;height:62px}.tots .list.do .pic ha-icon{--mdc-icon-size:36px}.tots .list.do .tick{height:48px}
.row{min-height:56px;padding:6px 14px;gap:12px}.box{padding:14px 16px}.empty{padding:14px 16px}
.pay{gap:10px}.pay .grow{min-width:0}.pay .btn{min-height:44px;padding:0 14px}
.row.pay,.box.pay:has(.both){display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:0 12px}.pay:has(.both) .av,.row.pay .av{grid-row:1/3}
.row.pay .grow,.pay:has(.both) .grow{display:flex;flex-wrap:wrap;align-items:baseline;gap:0 8px;align-self:end}.row.pay strong,.pay:has(.both) strong{grid-area:2/2;justify-self:start}.row.pay>.btn,.pay .both{grid-area:1/3/3/4}
.bar .btn{padding:0 16px}
.vault{grid-template-columns:minmax(0,1fr) 96px;gap:10px 14px}.vault .jarbtn{grid-area:1/2/3/3}.clean .vault{grid-template-columns:minmax(0,1fr)}
.kids .sky .fish{opacity:.4}.vin{display:contents}.vin>*{grid-column:1/-1}.vin>h1,.vin>.sums{grid-column:1}.vin>h1{font-size:22px}
.shop{display:flex;overflow-x:auto;gap:8px;margin:0 -12px;padding:0 12px;scroll-snap-type:x proximity;scroll-padding:12px;scrollbar-width:none}
.tile{min-height:116px;padding:12px;gap:8px}.shop .tile{flex:0 0 128px;scroll-snap-align:start}.shop .tile .pic{width:40px;height:40px}
.news{gap:6px}.news>div{gap:10px}
.sheet{gap:14px;padding:0 16px 12px}.bar{padding:10px 16px calc(10px + var(--safe-area-inset-bottom,env(safe-area-inset-bottom,0px)))}.in{min-height:48px;padding:10px 14px}
}
@container (min-width:760px){
.vault{grid-template-columns:minmax(200px,300px) minmax(0,1fr);gap:48px}
.vault .jarbtn{max-width:none}
.clean .vault{grid-template-columns:minmax(0,1fr)}
}
@container (min-width:1000px){
.cols.split{grid-template-columns:minmax(0,1.3fr) minmax(0,1fr);gap:40px}
.hero{grid-template-columns:minmax(0,1fr) 250px}
}
@media ((min-width:900px) or ((min-width:600px) and (max-height:500px))){
.snack{bottom:28px}
.app{grid-template:minmax(0,1fr)/96px minmax(0,1fr)}
main{grid-area:1/2;padding:0 32px 48px}
nav{grid-area:1/1;flex-direction:column;justify-content:flex-start;align-items:center;gap:16px;padding:16px 0}
nav .n{flex:none}
.fab{position:static;width:60px;height:60px;box-shadow:none;order:-1;margin-bottom:12px}
}
@media ((min-width:600px) and (max-height:500px)){
.app{grid-template-columns:76px minmax(0,1fr)}main{padding:0 16px 20px}
nav{gap:2px;padding:6px 0;justify-content:safe center;overflow-y:auto;scrollbar-width:none}nav .n{gap:0;font-size:12px}nav .n span{width:52px;height:30px}
.fab{width:52px;height:44px;border-radius:16px;margin-bottom:6px}
.top{min-height:52px}.tabs{top:4px}
.vault{grid-template-columns:minmax(0,1fr) 96px;gap:10px 14px}.clean .vault,.clean .hero{grid-template-columns:minmax(0,1fr)}.hero{grid-template-columns:minmax(0,1fr) 88px}
}
@media (max-width:374px){
.task{gap:8px;padding:6px 6px 6px 10px}.pic{width:36px;height:36px}.tick{width:46px;height:46px}.price{padding:3px 8px}.adult .price,.clean .price{padding:0}
.chip{padding:0 13px}.bar{gap:2px;padding-left:10px;padding-right:10px}.bar .btn{padding:0 11px}.who button{padding-right:12px}
.row{gap:10px;padding:6px 12px}nav{padding-left:2px;padding-right:2px;gap:0}nav .n{font-size:11.5px;min-width:0}nav .n span{width:min(54px,100%)}.fab{width:48px;margin:0 2px}
}
`;
  constructor() {
    super();
    this.shadowRoot.addEventListener('change', (e) => { const k = e.target.dataset?.word; if (k !== undefined) this.word(k, e.target.value); });
    this.shadowRoot.addEventListener('scroll', (e) => { if (e.target.localName === 'main') this.toggleAttribute('data-down', e.target.scrollTop > 6); }, { capture: true, passive: true });
    this._open = {};
    this._small = matchMedia('((max-width:719px) or (max-height:500px))');
    this._resized = () => this.draw();
    this._room = new ResizeObserver(() => this.fit());
    this.shadowRoot.addEventListener('input', (e) => { if (e.target.dataset?.find) this.find(e.target.value); });
  }
  connectedCallback() {
    super.connectedCallback();
    this._small.addEventListener('change', this._resized);
    this._around = this.parentElement || this.getRootNode().host;
    if (this._around) this._room.observe(this._around, { box: 'border-box' });
    this.fit();
  }
  disconnectedCallback() { super.disconnectedCallback(); this._small.removeEventListener('change', this._resized); this._room.disconnect(); }
  // Home Assistant makes room for the phone's own bars around the page. The page fills that room itself, so nothing ends up behind them.
  fit() {
    if (!this._around) return;
    const c = getComputedStyle(this._around);
    this.style.setProperty('--pt', c.paddingTop); this.style.setProperty('--pb', c.paddingBottom);
  }
  // the chosen person is always in sight in the row at the top
  draw() {
    super.draw();
    const on = this.shadowRoot.querySelector('.who [aria-pressed=true]'), key = on?.dataset.path;
    if (on && key !== this._shown) { const w = on.parentElement, a = on.getBoundingClientRect(), b = w.getBoundingClientRect(); w.scrollLeft += a.left - b.left - (b.width - a.width) / 2; }
    this._shown = key;
  }
  get phone() { return this._small.matches; }
  get wide() { return innerWidth >= 900 || (innerWidth >= 600 && innerHeight <= 500); }
  // a part that's folded on a phone and always open elsewhere
  fold(key, title, n, body) {
    if (!this.phone) return this.sec(title, body);
    const on = !!this._open[key];
    return `<section class="sec" data-key="f-${esc(key)}"><button class="fold" data-do="fold" data-v="${esc(key)}" aria-expanded="${on}"><h2 class="grow">${title}</h2><span class="mute">${n}</span>${icon('mdi:chevron-down')}</button>${on ? body : ''}</section>`;
  }
  do_fold(x) { this._open[x.v] = !this._open[x.v]; this.draw(); }
  do_tab(x) { this._tab = x.v; this.draw(); this.shadowRoot.querySelector('main').scrollTo(0, 0); }
  set route(r) {
    const p = r?.path;
    if (p === this._path) return;
    const i = this.d ? Object.keys(VIEWS).indexOf(this.view) : 0;
    this._path = p; this._sheet = null; this._open = {};
    this._from = this.d ? Math.sign(Object.keys(VIEWS).indexOf(this.view) - i) * 48 : 0;
    this.draw();
    this.shadowRoot.querySelector('main')?.scrollTo(0, 0);
  }
  set narrow(n) { if (n !== this._narrow) { this._narrow = n; this.draw(); } }
  set panel(p) { this._panel = p; }
  get parts() { return (this._path || location.pathname.replace(/^\/skilling/, '')).split('/').filter(Boolean); }
  get view() { const v = this.parts[0]; if (v === 'translate' && this.me.manage) return v; return VIEWS[v] && this.shows(v) ? v : 'today'; }
  shows(v) {
    if (v === 'bank' && (this.me.manage ? !this.savers.length : !this.banked(this.me.person))) return false;
    if (this.me.manage) return true;
    if (v === 'bank') return this.me.role !== 'tablet' || !this.d.settings.bank_private;
    return v === 'family' ? this.d.settings.family || this.me.role === 'tablet' : v !== 'manage';
  }
  get free() { return this.me.manage || this.me.role === 'tablet'; }
  // a bank page is about somebody who has one
  get focus() { const p = this.who; return p && this.view === 'bank' && !this.banked(p) ? this.saver : p; }
  get who() {
    const seg = this.parts[1], p = 'person.' + seg;
    if (this.free && seg === 'all') return null;
    if (this.free && seg && this.person(p)) return p;
    return super.focus;
  }
  scene() { return this.view + this.focus + (this.view === 'translate' ? this.parts[1] + !!this._tr : ''); }
  theme() { const p = ['family', 'manage', 'translate'].includes(this.view) ? this.me.person : this.focus || this.me.person; return this.person(p)?.theme || 'adult'; }
  to(view, p) { return `/skilling/${view}${p === undefined ? '' : '/' + (p ? short(p) : 'all')}`; }

  html(theme) {
    if (!Object.keys(this.d.people).length) return this.setup();
    if (!this.me.role && !this.me.manage) return `<main><div class="wrap"><div class="top">${this.menu()}</div>${this.none('mdi:account-question', h('You aren’t part of the family here yet. Ask a parent to add you under Manage'))}</div></main>`;
    const v = this.view, wait = this.me.manage ? this.waiting().length + this.wishes().length + this.d.claims.filter((c) => !c.given).length : 0;
    const seg = this.parts[1] && this.free ? '/' + this.parts[1] : '';
    return `<main><div class="wrap">${this[v](theme)}</div></main>
      <nav aria-label="Skilling">${Object.entries(VIEWS).filter(([k]) => this.shows(k)).map(([k, [n, i]]) => `<button class="n" data-do="go" data-path="/skilling/${esc(k)}${k === 'today' || k === 'bank' ? esc(seg) : ''}"${k === v || (v === 'translate' && k === 'manage') ? ' aria-current="page"' : ''}><span>${icon(i)}</span>${h(n)}${k === 'family' && wait ? `<em>${wait}</em>` : ''}</button>`).join('')}
      ${this.me.manage && (!this.wide || v === 'today' || v === 'manage') ? `<button class="fab clip" data-do="newChore" aria-label="${h('Add a chore')}">${icon('mdi:plus')}</button>` : ''}</nav>`;
  }
  menu() { return this._narrow || this._hass.dockedSidebar === 'always_hidden' ? `<button class="ib" data-do="menu" aria-label="${h('Open the Home Assistant menu')}">${icon('mdi:menu')}</button>` : ''; }
  do_menu() { this.dispatchEvent(new CustomEvent('hass-toggle-menu', { bubbles: true, composed: true })); }
  top(view, all, title) {
    const people = this.free && view ? `<div class="who">${all ? `<button data-do="go" data-path="${esc(this.to(view, null))}" aria-pressed="${!this.focus}"><span class="ib">${icon('mdi:home-heart')}</span>${h('Everyone')}</button>` : ''}${(view === 'bank' ? this.savers : this.earners).map((p) => `<button data-do="go" data-path="${esc(this.to(view, p))}" aria-pressed="${p === this.focus}">${this.av(p, 44)}${esc(this.first(p))}</button>`).join('')}</div>` : title ? `<h1 class="grow">${title}</h1>` : '<span class="grow"></span>';
    const p = this.focus || this.me.person;
    return `<div class="top">${this.menu()}${people}${this.person(p) && this.can(p) && this.may('looks') ? `<button class="ib" data-do="looks" data-p="${esc(p)}" aria-label="${h('Change the look')}">${icon('mdi:palette-outline')}</button>` : ''}</div>`;
  }
  none(i, text) { return `<div class="empty">${icon(i)}<span>${text}</span></div>`; }
  sec(title, body, more = '', cls = '') { return `<section class="sec ${cls}" data-key="s-${esc(title)}"><header><h2>${title}</h2>${more}</header>${body}</section>`; }
  jarFor(p, theme) { return groupOf(theme) === 'clean' || this.locked(p) || !this.banked(p) ? '' : `<button class="jarbtn" data-do="go" data-path="${esc(this.to('bank', this.free ? p : undefined))}" aria-label="${h('Open the bank')}">${this.jar(p, theme)}</button>`; }

  // ── today ──────────────────────────────────────────────────────────────
  today(theme) {
    const p = this.focus;
    if (!p) return this.everyone();
    const me = this.person(p), all = this.now(p), now = all.filter((x) => this.phase(x) !== 'soon'), soon = all.filter((x) => this.phase(x) === 'soon'), later = this.later(p), grabs = this.grabs(p), wait = this.waiting(p), done = this.finished(p);
    const n = all.length, name = this.first(p), did = done.length + wait.length;
    const head = theme === 'tots' ? (n || !did ? h('Hi {name}!', { name }) : h('You did it!')) : n ? (theme === 'kids' ? h('{name}, {n} to go', { name, n }) : esc(tn(n, '{n} chore left today', '{n} chores left today'))) : did ? h('All done for today') : h('Nothing to do today');
    const level = levelOf(me.done), from = 5 * (level - 1) ** 2, next = 5 * level ** 2, stats = [];
    if (me.streak > 1) stats.push(`<span class="stat">${icon('mdi:fire', 'flame')}${h('{n} days in a row', { n: me.streak })}</span>`);
    if (theme !== 'tots' && !me.locked && this.banked(p)) stats.push(`<span class="stat">${this.amt(me.month_sum, 'm' + p)} ${h('this month')}</span>`);
    const own = p === this.me.person ? h('Your chores') : h('{whose} chores', { whose: of(name) });
    return `${this.top('today', true)}
      <section class="hero"><div><h1>${head}</h1>${theme === 'kids' && this.d.settings.levels ? `<div class="level"><p><span>${h('Level {n}', { n: level })}</span><span class="mute">${h('{n} more to level {next}', { n: next - me.done, next: level + 1 })}</span></p>${wave((me.done - from) / (next - from))}</div>` : ''}${stats.length ? `<div class="stats">${stats.join('')}</div>` : ''}</div>${this.jarFor(p, theme)}</section>
      ${me.away ? this.none('mdi:beach', h('{name} is away, so no new chores are added', { name })) : ''}
      <div class="cols${all.length && grabs.length && theme !== 'tots' ? ' split' : ''}">
        ${all.length || !grabs.length ? `<div class="cols">${now.length || !soon.length ? this.sec(own, now.length ? this.list(now) : this.none('mdi:party-popper', did ? h('The list is empty. Enjoy the rest of your day') : h('No chores right now'))) : ''}${soon.length ? this.sec(h('Later today'), this.list(soon)) : ''}</div>` : ''}
        ${grabs.length ? this.sec(h('Up for grabs'), this.list(grabs, { claim: theme !== 'tots' })) : ''}
      </div>
      ${wait.length ? this.sec(h('Waiting for a parent’s OK'), this.list(wait, { plain: 1, approve: this.me.manage })) : ''}
      ${later.length ? this.fold('later', h('Coming up'), later.length, this.list(later, { plain: 1 })) : ''}
      ${done.length ? this.fold('done', h('Done today'), done.length, this.list(done, { plain: 1 })) : ''}`;
  }
  do_unfold(x) { if (this.now(x.p).length) { this._open[x.p] = !(this._open[x.p] ?? this.d.tasks.filter((t) => t.status === 'open' && this.phase(t) !== 'ahead').length < 6); this.draw(); } else this.do_go({ path: this.to('today', x.p) }); }
  everyone() {
    const people = this.earners.filter((p) => this.mine(p).length || this.waiting(p).length || this.finished(p).length || this.person(p).role === 'member'), grabs = this.grabs().filter((x) => this.phase(x) !== 'ahead'), left = this.d.tasks.filter((x) => x.status === 'open' && this.phase(x) !== 'ahead').length;
    return `${this.top('today', true)}<h1>${left ? esc(tn(left, '{n} chore left at home', '{n} chores left at home')) : h('The house is done for today')}</h1>
      ${grabs.length ? this.sec(h('Up for grabs'), this.list(grabs), '', 'spread') : ''}
      <div class="people">${people.map((p) => { const n = this.now(p), did = this.waiting(p).length + this.finished(p).length, on = this._open[p] ?? left < 6;
        if (this.phone) return `<section class="sec" data-key="${esc(p)}"><button class="fold who1" data-do="unfold" data-p="${esc(p)}" aria-expanded="${on && !!n.length}">${this.av(p, 44, n.length + did ? did / (n.length + did) : 0)}<span class="grow"><b>${esc(this.first(p))}</b></span><span class="mute">${n.length ? h('{n} left', { n: n.length }) : did ? h('All done') : h('Free today')}</span>${n.length ? icon('mdi:chevron-down') : ''}</button>${on && n.length ? this.list(n) : ''}</section>`;
        return `<section class="sec" data-key="${esc(p)}"><button class="row" style="background:none;padding:0" data-do="go" data-path="${esc(this.to('today', p))}">${this.av(p, 60, n.length + did ? did / (n.length + did) : 0)}<span class="grow"><b style="font-size:20px">${esc(this.first(p))}</b><span class="mute">${n.length ? h('{n} left', { n: n.length }) : did ? h('All done') : h('Free today')}</span></span></button>${n.length ? this.list(n) : ''}</section>`; }).join('')}</div>`;
  }

  // ── bank ───────────────────────────────────────────────────────────────
  entry(r) {
    const text = { allowance: t('Fixed pocket money'), payout: t('Paid out'), statement: t('{month} paid', { month: r.kind === 'statement' ? this.Month(r.text) : '' }), undo: t('{title} undone', { title: r.text }) }[r.kind];
    return text || r.text || (r.amount > 0 ? t('Bonus') : t('Deduction'));
  }
  bank(theme) {
    const p = this.focus || this.saver, me = this.person(p), own = p === this.me.person, name = this.first(p), s = this.d.settings;
    const now = asDate(this.d.today), days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate() + 1, month = this.month(this.d.today.slice(0, 7));
    const due = this.d.statements.filter((x) => x.person === p && !x.paid && x.amount > 0 && this.cash), goal = me.goal, have = me.balance;
    const rows = this.d.ledger.filter((r) => r.person === p).slice(-60).reverse(), all = !this.phone || this._open.history || rows.length <= 8, groups = [];
    rows.slice(0, all ? 60 : 8).forEach((r) => { const d = r.at.slice(0, 10); if (groups.at(-1)?.[0] !== d) groups.push([d, []]); groups.at(-1)[1].push(r); });
    const KIND = { allowance: 'mdi:calendar-star', bonus: 'mdi:gift', deduct: 'mdi:minus-circle', payout: 'mdi:cash-fast', statement: 'mdi:cash-check', undo: 'mdi:undo-variant' };
    const gifts = this.d.claims.filter((c) => c.person === p && !c.given);
    return `${this.top('bank')}
      <section class="vault">${this.jarFor(p, theme)}<div class="vin">
        <h1>${own ? h('Your bank') : h('{whose} bank', { whose: of(name) })}</h1>
        <div class="sums"><div class="sum"><span class="big">${this.amt(me.balance, 'bank' + p)}</span><span class="mute">${h('in the bank')}</span></div></div>
        <p class="mute">${esc(tn(me.month_chores, '{n} chore so far in {month}.', '{n} chores so far in {month}.', { month }))} ${days > 1 ? h('The month is added up in {n} days.', { n: days }) : h('The month is added up tonight.')}</p>
        ${due.map((x) => `<div class="box pay" data-key="${esc(x.id)}"><span class="grow"><b>${esc(this.Month(x.month))}</b><br><span class="mute">${esc(tn(x.chores, '{n} chore, ready to be paid', '{n} chores, ready to be paid'))}</span></span><strong style="font-size:22px">${this.amt(Math.min(x.amount, Math.max(0, me.balance)))}</strong>${this.me.manage ? `<button class="btn fill" data-do="pay" data-id="${esc(x.id)}">${h('Mark as paid')}</button>` : ''}</div>`).join('')}
        ${this.wishes(p).map((x) => (this.me.manage ? this.wish(x, 'box') : `<div class="box pay" data-key="${esc(x.id)}">${icon('mdi:hand-coin-outline')}<span class="grow"><b>${h('You’ve asked for {value}', { value: this.say(x.amount) })}</b><br><span class="mute">${h('Waiting for a parent’s answer')}</span></span>${this.can(p) ? `<button class="btn bare" data-do="unask" data-p="${esc(p)}">${h('Take back')}</button>` : ''}</div>`)).join('')}
        <div class="acts">${this.mayAsk(p) ? `<button class="btn fill" data-do="wish" data-p="${esc(p)}"${me.balance > 0 ? '' : ' disabled'}>${icon('mdi:hand-coin-outline')}${h('Ask to be paid')}</button>` : ''}${this.me.manage ? `<button class="btn fill" data-do="bonus" data-p="${esc(p)}">${h('Add or take out')}</button>${this.cash ? `<button class="btn" data-do="payout" data-p="${esc(p)}"${me.balance > 0 ? '' : ' disabled'}>${h('Pay out')}</button>` : ''}` : ''}</div>
      </div></section>
      ${!s.goals ? '' : this.sec(own ? h('Saving for') : h('{name} is saving for', { name }), goal ? `<div class="box" style="display:grid;gap:12px"><div style="display:flex;justify-content:space-between;gap:16px;align-items:baseline"><b style="font-size:20px">${esc(goal.title)}</b><span class="mute">${this.amt(goal.amount)}</span></div>${wave(have / goal.amount)}<span class="mute">${have >= goal.amount ? h('You can afford it!') : h('{amount} to go', { amount: this.say(goal.amount - have) })}</span></div>`
        : this.can(p) ? `<button class="empty clip" style="width:100%" data-do="aim" data-p="${esc(p)}">${icon('mdi:flag-plus-outline')}<span>${h('Choose something to save for')}</span></button>` : this.none('mdi:flag-outline', h('No goal yet')), goal && this.can(p) ? `<button class="btn bare" data-do="aim" data-p="${esc(p)}">${h('Change')}</button>` : '')}
      ${s.shop && this.d.rewards.length ? this.sec(h('Reward shop'), `<div class="shop">${this.d.rewards.map((r) => `<button class="tile" data-key="${esc(r.id)}" data-do="buy" data-id="${esc(r.id)}" data-p="${esc(p)}"${me.balance >= r.cost && this.can(p) ? '' : ' disabled'}><span class="pic">${CLOVER}${icon(r.icon)}</span><span>${esc(r.title)}<br><span class="mute">${this.amt(r.cost)}</span></span></button>`).join('')}</div>
        ${gifts.length ? `<div class="list" style="margin-top:8px">${gifts.map((c) => `<div class="row" data-key="${esc(c.id)}">${icon(c.icon)}<span class="grow"><b>${esc(c.title)}</b><span class="mute">${h('Waiting for a parent to hand it over')}</span></span></div>`).join('')}</div>` : ''}`) : ''}
      ${this.sec(h('History'), groups.length ? groups.map(([d, list]) => `<div class="sec" data-key="h${esc(d)}"><span class="mute small" style="padding:4px">${esc(this.day(d))}</span><div class="list">${list.map((r) => `<div class="row" data-key="l${esc(r.id)}">${icon(r.icon || KIND[r.kind] || 'mdi:check')}<span class="grow"><b>${esc(this.entry(r))}</b></span><span class="${r.amount < 0 ? 'minus' : ''}" style="font-weight:600">${r.amount > 0 ? '+' : ''}${this.amt(r.amount, r.unit)}</span></div>`).join('')}</div></div>`).join('') + (all ? '' : `<button class="btn" data-do="fold" data-v="history">${h('Show more')}</button>`) : this.none('mdi:piggy-bank-outline', h('The first finished chore shows up here')))}`;
  }

  // ── family ─────────────────────────────────────────────────────────────
  family() {
    const boss = this.me.manage, wait = this.waiting(), gifts = this.d.claims.filter((c) => !c.given), due = this.d.statements.filter((x) => !x.paid && (x.amount > 0 || x.chores > 0) && this.person(x.person)), months = [...new Set(due.map((x) => x.month))];
    const race = this.d.settings.ranking, ranked = [...this.earners].sort((a, b) => (race ? this.person(b).month_chores - this.person(a).month_chores : 0) || this.first(a).localeCompare(this.first(b))), top = Math.max(1, ...ranked.map((p) => this.person(p).month_chores));
    return `${this.top('', 0, boss && wait.length ? h('{n} to approve', { n: wait.length }) : h('The family'))}
      ${boss && wait.length ? `<section class="sec" data-key="s-wait">${this.list(wait, { plain: 1, approve: 1, who: 1 })}${wait.length > 1 ? `<div style="margin-top:8px"><button class="btn tone" data-do="approveAll">${icon('mdi:check-all')}${h('Approve all')}</button></div>` : ''}</section>` : ''}
      ${boss && this.wishes().length ? this.sec(h('Asking to be paid'), `<div class="list">${this.wishes().map((x) => this.wish(x, 'row')).join('')}</div>`) : ''}
      ${boss && gifts.length ? this.sec(h('Rewards to hand over'), `<div class="list">${gifts.map((c) => `<div class="row" data-key="${esc(c.id)}">${icon(c.icon)}<span class="grow"><b>${esc(c.title)}</b><span class="mute">${esc(this.first(c.person))}</span></span><button class="btn tone" data-do="give" data-id="${esc(c.id)}">${h('Given')}</button></div>`).join('')}</div>`) : ''}
      ${boss ? months.map((m) => { const rows = due.filter((x) => x.month === m); return this.sec(this.cash ? h('{month} is ready to pay', { month: this.Month(m) }) : h('{month} is over', { month: this.Month(m) }), `<div class="list">${rows.map((x) => `<div class="row pay" data-key="${esc(x.id)}">${this.av(x.person, 44)}<span class="grow"><b>${esc(this.first(x.person))}</b><span class="mute">${esc(tn(x.chores, '{n} chore', '{n} chores'))}</span></span><strong>${this.amt(x.amount)}</strong><button class="btn fill" data-do="pay" data-id="${esc(x.id)}">${this.cash && x.amount > 0 ? h(this.phone ? 'Paid' : 'Mark as paid') : h('Got it')}</button></div>`).join('')}</div>`, `<strong>${this.amt(rows.reduce((a, x) => a + x.amount, 0))}</strong>`); }).join('') : ''}
      ${this.sec(h('This month'), `<div class="list">${ranked.map((p) => { const x = this.person(p), all = x.left + x.done_today; return `<button class="row" data-key="${esc(p)}" ${this.free ? `data-do="go" data-path="${esc(this.to('today', p))}"` : 'data-do=""'}>${this.av(p, 56, all ? x.done_today / all : 0)}<span class="grow" style="display:grid;gap:6px"><span style="display:flex;gap:12px;align-items:center;flex-wrap:wrap"><b>${esc(this.first(p))}</b>${x.streak > 1 ? `<span style="display:inline-flex;align-items:center;gap:2px;color:var(--acc)">${icon('mdi:fire', 'flame')}${x.streak}</span>` : ''}${x.away ? `<span class="mute">${h('Away')}</span>` : ''}</span>${race ? wave(x.month_chores / top) : ''}</span><span class="right" style="min-width:64px"><b style="font-size:22px">${x.month_chores}</b><span class="mute small">${x.month_chores === 1 ? h('chore') : h('chores')}</span></span></button>`; }).join('')}</div>`)}`;
  }

  // ── manage ─────────────────────────────────────────────────────────────
  plan(c) {
    const all = listed(c.people.map((p) => this.first(p)));
    const who = c.assign === 'open' ? (all ? t('Open to {names}', { names: all }) : t('Anyone')) : c.assign === 'rotate' ? t('{names} take turns', { names: all }) : c.assign === 'each' ? t('{names}, one each', { names: all }) : all;
    const when = c.repeat === 'weekly' ? (c.days.length === 7 ? t('every day') : c.days.join() === '0,1,2,3,4' ? t('every weekday') : listed(c.days.map((d) => weekday(d, 'short')))) : c.repeat === 'monthly' ? t('on day {n} of the month', { n: c.month_day }) : c.repeat === 'interval' ? t('every {n} days', { n: c.every }) : c.repeat === 'daily' ? t('every day') : c.due ? this.day(c.due) : t('once');
    return [who, when, ...(c.time_from || c.time_to ? [this.slotText(c.time_from, c.time_to)] : [])].join(', ');
  }
  news() {
    const items = ADDED.filter(([v]) => v.split('b')[0] === NEWS.split('b')[0]).map(([, i, name, about]) => [i, t(name), t(about)]);
    let seen = this._news; try { seen ??= localStorage.getItem('skilling-news') === NEWS; } catch { /* private window */ }
    if (seen) return `<button class="btn tone" data-key="news" data-do="news" data-v="" style="justify-self:start">${icon('mdi:creation')}${h('What’s new in {version}', { version: NEWS })}</button>`;
    return `<section class="box news" data-key="news"><header>${icon('mdi:creation')}<h2 class="grow">${h('What’s new in {version}', { version: NEWS })}</h2><button class="btn tone" data-do="news" data-v="1">${h('Got it')}</button></header>
      ${this.phone && !this._open.news ? `<button class="fold" data-do="fold" data-v="news" aria-expanded="false"><span class="grow mute">${esc(listed(items.map((x) => x[1])))}</span>${icon('mdi:chevron-down')}</button></section>` : `<div>${items.map(([i, name, about]) => `<p><span class="pic">${COOKIE}${icon(i)}</span><span><b>${esc(name)}</b><br><span class="mute">${esc(about)}</span></span></p>`).join('')}</div></section>`}`;
  }
  do_news(x) { this._news = !!x.v; try { x.v ? localStorage.setItem('skilling-news', NEWS) : localStorage.removeItem('skilling-news'); } catch { /* private window */ } this.draw(); }
  manage() {
    const { chores, rewards, settings: s } = this.d, add = (act) => `<button class="btn bare" data-do="${act}">${h('Add')}</button>`;
    const part = {
      chores: () => `${this.sec(h('Chores'), chores.length ? `<div class="list">${chores.map((c) => `<button class="row" data-key="${esc(c.id)}" data-do="editChore" data-id="${esc(c.id)}"><span class="pic">${COOKIE}${icon(c.icon)}</span><span class="grow"><b>${esc(c.title)}</b><span class="mute">${esc(this.plan(c))}</span></span>${c.value ? `<strong>${this.amt(c.value)}</strong>` : ''}</button>`).join('')}</div>` : `<button class="empty clip" style="width:100%" data-do="newChore">${icon('mdi:plus')}<span>${h('Add your first chore')}</span></button>`)}`,
      people: () => `${this.sec(h('People'), `<div class="list">${Object.keys(this.d.people).map((p) => `<button class="row" data-key="${esc(p)}" data-do="editPerson" data-p="${esc(p)}">${this.av(p, 44)}<span class="grow"><b>${esc(this.name(p))}</b><span class="mute">${h(ROLES[this.person(p).role])}, ${h('look: {look}', { look: t(LOOKS[this.person(p).theme]?.[1] || 'Garden') })}${this.person(p).away ? ', ' + h('Away').toLowerCase() : ''}</span></span>${icon('mdi:chevron-right')}</button>`).join('')}</div>`, add('addPerson'))}`,
      rewards: () => `${this.sec(h('Reward shop'), rewards.length ? `<div class="list">${rewards.map((r) => `<button class="row" data-key="${esc(r.id)}" data-do="editReward" data-id="${esc(r.id)}">${icon(r.icon)}<span class="grow"><b>${esc(r.title)}</b></span><strong>${this.amt(r.cost)}</strong></button>`).join('')}</div>` : this.none('mdi:gift-outline', h('Add something to save up for, like a movie night')), add('newReward'))}`,
      languages: () => `${this.sec(h('Languages'), `<div class="list">${[...new Set(['da', ...Object.keys(this.d.languages)])].map((l) => `<button class="row" data-key="l-${esc(l)}" data-do="go" data-path="/skilling/translate/${esc(l)}">${icon('mdi:translate')}<span class="grow"><b>${esc(this.tongue(l))}</b><span class="mute">${LANGS.includes(l) ? h('Included') + (this.d.languages[l] ? ', ' + esc(tn(this.d.languages[l], '{n} text of your own', '{n} texts of your own')) : '') : esc(tn(this.d.languages[l], '{n} text translated', '{n} texts translated'))}</span></span>${icon('mdi:chevron-right')}</button>`).join('')}</div>`, add('addLanguage'))}`,
      settings: () => `${this.sec(h('Settings'), `<div class="list">${Object.entries(this.sets()).map(([k, g]) => `<button class="row" data-key="set-${esc(k)}" data-do="settings" data-v="${esc(k)}">${icon(g.icon)}<span class="grow"><b>${esc(g.name)}</b><span class="mute">${esc(g.about)}</span></span>${icon('mdi:chevron-right')}</button>`).join('')}</div>`)}`,
    };
    if (this.phone) {
      const tabs = { chores: h('Chores'), people: h('People'), rewards: h('Rewards'), settings: h('Settings') }, on = this._tab || 'chores';
      return `${this.top('', 0, h('Manage'))}${this.news()}<div class="tabs">${[0, 2].map((i) => `<span>${Object.entries(tabs).slice(i, i + 2).map(([k, n]) => `<button data-do="tab" data-v="${esc(k)}" aria-pressed="${k === on}">${n}</button>`).join('')}</span>`).join('')}</div>${part[on]()}${on === 'settings' ? part.languages() : ''}`;
    }
    return `${this.top('', 0, h('Manage'))}${this.news()}<div class="cols split">${part.chores()}<div class="cols">${part.people()}${part.rewards()}${part.languages()}${part.settings()}</div></div>`;
  }

  // ── translate ──────────────────────────────────────────────────────────
  tongue(l) { const n = this._hass.translationMetadata?.translations?.[l]?.nativeName || new Intl.DisplayNames([LANG], { type: 'language' }).of(l) || l; return n[0].toUpperCase() + n.slice(1); }
  do_addLanguage() { this.open({ type: 'language', find: '' }); }
  sheetLanguage(s) {
    const have = new Set(['en', ...LANGS, ...Object.keys(this.d.languages)]), all = [...new Set(Object.keys(this._hass.translationMetadata?.translations || { de: 1, sv: 1, nb: 1, fr: 1, es: 1, nl: 1, pl: 1, fi: 1, it: 1 }).map((l) => l.toLowerCase().split('-')[0]))].filter((l) => !have.has(l) && /^[a-z]{2,3}$/.test(l));
    const list = all.map((l) => [l, this.tongue(l)]).filter(([l, n]) => (n + l).toLowerCase().includes(s.find.toLowerCase())).sort((a, b) => a[1].localeCompare(b[1]));
    return [t('Translate into'), `${this.field('find', h('Find a language'), 'data-live="1"')}<div class="chips">${list.map(([l, n]) => `<button class="chip" data-do="go" data-path="/skilling/translate/${esc(l)}" data-key="${esc(l)}">${esc(n)}</button>`).join('')}</div>`, `<button class="btn bare" data-do="close">${h('Cancel')}</button>`];
  }
  async loadWords(l) {
    this._trBusy = l;
    const r = await this._hass.connection.sendMessagePromise({ type: 'skilling/words', language: l, all: true }).catch((e) => ({ error: e.message }));
    this._trBusy = null;
    if (this.view !== 'translate' || this.parts[1] !== l) return;
    if (r.error) return this.snack(r.error);
    this._tr = { l, ...r, find: '', only: true, todo: null };
    this.sieve(); this.draw();
  }
  // which texts to list is decided when a filter changes, so nothing jumps away while writing
  sieve() { const x = this._tr, f = x.find.toLowerCase(); x.todo = x.texts.filter((k) => (!x.only || !(x.words[k] || x.built_in[k])) && (!f || (k + ' ' + (x.words[k] || x.built_in[k] || '')).toLowerCase().includes(f))); if (x.only && !f && !x.todo.length) { x.only = false; x.todo = x.texts; } }
  translate() {
    const l = this.parts[1], x = this._tr?.l === l ? this._tr : null, back = `<button class="ib" data-do="go" data-path="/skilling/manage" aria-label="${h('Back')}">${icon('mdi:arrow-left')}</button>`;
    if (!l) return this.manage();
    if (!x) { this._tr = null; if (this._trBusy !== l) this.loadWords(l); return `<div class="top">${back}<h1 class="grow">${esc(this.tongue(l))}</h1></div>`; }
    const done = x.texts.filter((k) => x.words[k] || x.built_in[k]).length;
    return `<div class="top">${back}<h1 class="grow">${esc(this.tongue(l))}</h1></div>
      <div style="display:grid;gap:12px;max-width:560px">${wave(done / x.texts.length)}<p class="mute">${h('{done} of {all} texts. What you write is saved as you go, and everyone who uses Home Assistant in this language sees it. Leave a text empty to use English or the included one. Words in {braces} are filled in, so keep them.', { done, all: x.texts.length, braces: '{braces}' })}</p></div>
      <div class="acts"><button class="btn" data-do="copyWords">${icon('mdi:content-copy')}${h('Copy all')}</button><button class="btn" data-do="pasteWords">${icon('mdi:content-paste')}${h('Paste')}</button><button class="btn" data-do="shareWords">${icon('mdi:share-variant')}${h('Share with others')}</button></div>
      <section class="sec"><div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:8px"><input class="in" type="search" style="flex:1 1 200px" data-find="1" value="${esc(x.find)}" placeholder="${h('Search')}" aria-label="${h('Search')}">${[[true, 'Missing'], [false, 'All']].map(([v, n]) => `<button class="chip" data-do="only" data-v="${esc(v)}" aria-pressed="${x.only === v}">${h(n)}</button>`).join('')}</div>
      ${x.todo.length ? `<div class="list words">${x.todo.slice(0, x.more || 60).map((k) => `<label class="task f" data-key="w${esc(k)}" style="align-items:stretch"><span class="${x.bad === k ? 'late' : ''}">${esc(k)}</span><textarea class="in" rows="1" data-word="${esc(k)}" lang="${esc(l)}" placeholder="${esc(x.built_in[k] || '')}">${esc(x.words[k] || '')}</textarea></label>`).join('')}</div>${x.todo.length > (x.more || 60) ? `<div style="margin-top:8px"><button class="btn" data-do="moreWords">${h('Show more')}</button></div>` : ''}` : this.none('mdi:magnify', h('No texts like that'))}</section>`;
  }
  do_only(x) { this._tr.only = x.v === 'true'; this._tr.more = 60; this.sieve(); this.draw(); }
  do_moreWords() { this._tr.more = (this._tr.more || 60) + 100; this.draw(); }
  find(v) { this._tr.find = v; this._tr.more = 60; this.sieve(); this.draw(); }
  async word(k, v) {
    const x = this._tr;
    if ((x.words[k] || '') === v.trim()) return;
    const ok = await this.run('words', { language: x.l, words: { [k]: v } });
    x.bad = ok ? null : k;
    if (ok) { if (v.trim()) x.words[k] = v.trim(); else delete x.words[k]; }
    this.draw();
  }
  get wordFile() { const x = this._tr; return JSON.stringify(Object.fromEntries(x.texts.map((k) => [k, x.words[k] || x.built_in[k] || ''])), null, 2); }
  async do_copyWords() { const ok = await copy(this.wordFile); this.snack(ok ? t('Copied. Paste it into a file or a message') : t('That didn’t work. Try again')); return ok; }
  async do_shareWords() { if (await this.do_copyWords()) window.open(`https://github.com/TheRealBatBro/Skilling/issues/new?title=${encodeURIComponent('Translation: ' + this._tr.l)}&body=${encodeURIComponent('Paste the copied translation here:\n\n```json\n\n```')}`, '_blank', 'noopener'); }
  do_pasteWords() { this.open({ type: 'paste', text: '' }); }
  sheetPaste(s) { return [t('Paste a translation'), `<textarea class="in" data-bind="text" rows="8" placeholder='{"Today": "…"}'>${esc(s.text)}</textarea>`, this.foot('savePaste', h('Use it'))]; }
  async do_savePaste() {
    const x = this._tr, s = this._sheet; let got;
    try { got = JSON.parse(s.text); } catch { got = null; }
    const words = Object.fromEntries(Object.entries(got && typeof got === 'object' ? got : {}).filter(([k, v]) => x.texts.includes(k) && typeof v === 'string' && v.trim() && v !== x.built_in[k]));
    const n = Object.keys(words).length;
    if (!n) { s.error = t('There are no translations in that text'); return this.draw(); }
    await this.keep('words', { language: x.l, words }, tn(n, '{n} text added', '{n} texts added'));
    if (!this._sheet) { Object.assign(x.words, words); this.sieve(); this.draw(); }
  }

  // ── first time ─────────────────────────────────────────────────────────
  setup() {
    if (!this.me.manage) return `<main><div class="wrap"><div class="top">${this.menu()}</div>${this.none('mdi:account-supervisor', h('A parent needs to set this up first'))}</div></main>`;
    const all = Object.keys(this._hass.states).filter((e) => e.startsWith('person.')), pick = this._pick ||= {};
    all.forEach((p) => { pick[p] ||= { role: p === this.me.person ? 'parent' : '', theme: 'adult' }; });
    return `<main><div class="wrap" style="max-width:760px"><div class="top">${this.menu()}</div><h1>${h('Who’s in the family?')}</h1><p class="mute">${h('Parents add chores, approve them and pay out. A shared screen, like a tablet on the wall, can tick off chores for anyone.')}</p>
      ${all.length ? `<div class="list">${all.map((p) => `<div class="row" data-key="${esc(p)}" style="flex-wrap:wrap;padding:16px">${this.av(p, 52)}<b class="grow" style="font-size:20px;min-width:120px">${esc(this.name(p))}</b><div class="chips">${Object.entries({ '': 'Not included', ...ROLES }).map(([k, n]) => `<button class="chip" data-do="role" data-p="${esc(p)}" data-v="${esc(k)}" aria-pressed="${pick[p].role === k}">${h(n)}</button>`).join('')}</div>${pick[p].role ? `<div class="chips" style="width:100%">${Object.entries(THEMES).map(([k, n]) => `<button class="chip" data-do="roleLook" data-p="${esc(p)}" data-v="${esc(k)}" aria-pressed="${groupOf(pick[p].theme) === k}">${h(n)}</button>`).join('')}</div>` : ''}</div>`).join('')}</div>` : this.none('mdi:account-plus', h('Home Assistant has no people yet. Add them under Settings, People'))}
      <div><button class="btn fill" data-do="begin"${Object.values(pick).some((x) => x.role === 'parent') ? '' : ' disabled'}>${h('Start with these')}</button></div></div></main>`;
  }
  do_role(x) { this._pick[x.p] = { role: x.v, theme: { member: 'kids', tablet: 'clean' }[x.v] || 'adult' }; this.draw(); }
  do_roleLook(x) { this._pick[x.p].theme = x.v; this.draw(); }
  do_begin() { this.run('setup', { people: Object.entries(this._pick).filter(([, x]) => x.role).map(([person, x]) => ({ person, ...x })) }).then((ok) => ok && this.do_go({ path: '/skilling/manage' })); }

  // ── sheets ─────────────────────────────────────────────────────────────
  chip(k, v, label, on, act = 'set', more = '', cls = '') { return `<button type="button" class="chip ${cls}" data-do="${act}" data-k="${esc(k)}" data-v="${esc(v)}" aria-pressed="${!!on}" ${more}>${label}</button>`; }
  sw(k, label) { return `<button class="sw" role="switch" aria-checked="${!!this._sheet[k]}" data-do="toggle" data-k="${esc(k)}"><span class="grow">${label}</span><i></i></button>`; }
  field(k, label, attrs = '') { return `<label class="f"><span>${label}</span><input class="in" data-bind="${k}" value="${esc(this._sheet[k])}" ${attrs}></label>`; }
  sure(s, what) { return `<button class="btn danger" data-do="${s.sure ? what : 'ask'}">${s.sure ? h('Delete for good') : h('Delete')}</button>`; }
  foot(act, label, first = '') { return `${first}<button class="btn bare" data-do="close">${h('Cancel')}</button><button class="btn fill" data-do="${act}">${label}</button>`; }
  do_ask() { this._sheet.sure = true; this.draw(); }

  do_newChore() { this.open({ type: 'chore', title: '', note: '', icon: 'mdi:broom', value: String(this.d.settings.value), assign: 'open', people: [], repeat: 'once', days: [], month_day: 1, every: 2, due: '', time_from: '', time_to: '', approve: this.d.settings.approve }); }
  do_editChore(x) { const c = this.d.chores.find((y) => y.id === x.id); if (c) this.open({ ...c, type: 'chore', value: String(c.value), due: c.due || '', people: [...c.people], days: [...c.days], own: !!(c.time_from || c.time_to) && !SLOTS.some(([, a, b]) => a === c.time_from && b === c.time_to) }); }
  do_idea(x) { const other = x.v === 'Something else'; Object.assign(this._sheet, { title: other ? '' : t(x.v), icon: x.i, named: true }); this.draw(); if (other) this.shadowRoot.querySelector('[data-bind=title]')?.focus(); }
  do_slot(x) { const [, a, b] = SLOTS[x.v]; Object.assign(this._sheet, { time_from: a, time_to: b, own: false }); this.draw(); }
  do_ownSlot() { const s = this._sheet; s.own = true; if (!s.time_from && !s.time_to) Object.assign(s, { time_from: '07:00', time_to: '08:00' }); this.draw(); }
  sheetChore(s) {
    if (!s.id && !s.named) return [t('Add a chore'), `<div class="chips">${IDEAS.map(([n, i]) => `<button class="chip" data-do="idea" data-v="${esc(n)}" data-i="mdi:${i}">${icon('mdi:' + i)}${h(n)}</button>`).join('')}</div>`, `<button class="btn bare" data-do="close">${h('Cancel')}</button>`];
    const icons = [...new Set([s.icon, ...IDEAS.map(([, i]) => 'mdi:' + i)])];
    return [s.id ? t('Change chore') : t('Add a chore'), `
      ${this.field('title', h('Name'), `maxlength="120" placeholder="${h('What needs doing?')}"`)}
      <div class="f"><span>${h('Picture')}</span><div class="who">${icons.map((i) => this.chip('icon', i, icon(i), s.icon === i, 'set', `aria-label="${esc(i.slice(4))}" style="padding:0;border-radius:16px"`, 'sq')).join('')}</div></div>
      ${this.field('value', h('Worth in {unit}', { unit: this.called(this.unit) }), 'type="number" inputmode="decimal" min="0" step="any"')}
      <div class="f"><span>${h('Who does it?')}</span><div class="chips">${Object.entries(ASSIGNS).map(([k, n]) => this.chip('assign', k, h(n), s.assign === k)).join('')}</div></div>
      <div class="f"><span>${s.assign === 'open' ? h('Only for some? Choose who may take it') : h('Choose who')}</span><div class="chips">${this.earners.map((p) => this.chip('people', p, this.av(p, 32) + esc(this.first(p)), s.people.includes(p), s.assign === 'person' ? 'one' : 'pick')).join('')}</div></div>
      <div class="f"><span>${h('How often?')}</span><div class="chips">${Object.entries(REPEATS).map(([k, n]) => this.chip('repeat', k, h(n), s.repeat === k)).join('')}</div></div>
      ${s.repeat === 'weekly' ? `<div class="chips">${[0, 1, 2, 3, 4, 5, 6].map((i) => this.chip('days', i, esc(weekday(i, 'short')), s.days.includes(i), 'pick', `data-n="1" aria-label="${esc(weekday(i, 'long'))}"`)).join('')}</div>` : ''}
      ${s.repeat === 'monthly' ? this.field('month_day', h('Day of the month'), 'type="number" min="1" max="31" inputmode="numeric"') : ''}
      ${s.repeat === 'interval' ? this.field('every', h('Days between'), 'type="number" min="1" max="365" inputmode="numeric"') : ''}
      ${s.repeat === 'once' ? this.field('due', h('Do it by (you can leave this empty)'), 'type="date"') : ''}
      <div class="f"><span>${h('What time of day?')}</span><div class="chips">${SLOTS.map(([n, a, b, i], k) => this.chip('slot', k, icon(i) + h(n), !s.own && s.time_from === a && s.time_to === b, 'slot')).join('')}${this.chip('slot', 'own', icon('mdi:clock-edit-outline') + h('Choose times'), s.own, 'ownSlot')}</div></div>
      ${s.time_from || s.time_to || s.own ? `<div class="two">${this.field('time_from', h('From'), 'type="time" data-live="1"')}${this.field('time_to', h('Before'), 'type="time" data-live="1"')}</div>` : ''}
      <label class="f"><span>${h('Note')}</span><textarea class="in" data-bind="note" maxlength="500" placeholder="${h('Anything they should know')}">${esc(s.note)}</textarea></label>
      ${this.d.settings.approval ? this.sw('approve', h('A parent approves it before it’s paid')) : ''}`,
      this.foot('saveChore', s.id ? h('Save changes') : h('Add chore'), s.id ? this.sure(s, 'dropChore') : '')];
  }
  do_one(x) { this._sheet[x.k] = [x.v]; this.draw(); }
  do_saveChore() {
    const s = this._sheet, { title, note, icon: i, assign, people, repeat, days, approve } = s;
    this.keep('save_chore', { ...(s.id && { id: s.id }), title, note, icon: i, assign, people, repeat, days, approve, value: Number(s.value) || 0, month_day: Number(s.month_day) || 1, every: Number(s.every) || 1, due: repeat === 'once' && s.due ? s.due : null, time_from: (s.time_from || '').slice(0, 5), time_to: (s.time_to || '').slice(0, 5) }, s.id ? t('Changes saved') : t('Chore added'));
  }
  do_dropChore() { this.keep('delete_chore', { id: this._sheet.id }, t('Chore deleted')); }

  do_newReward() { this.open({ type: 'reward', title: '', cost: '50', icon: 'mdi:gift' }); }
  do_editReward(x) { const r = this.d.rewards.find((y) => y.id === x.id); this.open({ ...r, cost: String(r.cost), type: 'reward' }); }
  sheetReward(s) {
    return [s.id ? t('Change reward') : t('Add a reward'), `${this.field('title', h('Name'), `maxlength="120" placeholder="${h('Choose the movie on Friday')}"`)}${this.field('cost', h('Price in {unit}', { unit: this.called(this.unit) }), 'type="number" min="1" step="any" inputmode="decimal"')}
      <div class="f"><span>${h('Picture')}</span><div class="chips">${GIFTS.map((g) => this.chip('icon', 'mdi:' + g, icon('mdi:' + g), s.icon === 'mdi:' + g, 'set', `aria-label="${g}"`, 'sq')).join('')}</div></div>`,
      this.foot('saveReward', s.id ? h('Save changes') : h('Add reward'), s.id ? this.sure(s, 'dropReward') : '')];
  }
  do_saveReward() { const s = this._sheet; this.keep('save_reward', { ...(s.id && { id: s.id }), title: s.title, cost: Number(s.cost) || 0, icon: s.icon }, s.id ? t('Changes saved') : t('Reward added')); }
  do_dropReward() { this.keep('delete_reward', { id: this._sheet.id }, t('Reward deleted')); }
  do_buy(x) { this.open({ type: 'buy', id: x.id, person: x.p }); }
  sheetBuy(s) {
    const r = this.d.rewards.find((y) => y.id === s.id);
    if (!r) return [t('That reward is gone'), '', `<button class="btn bare" data-do="close">${h('Close')}</button>`];
    const have = this.person(s.person).balance;
    return [t('Get {title}?', { title: r.title }), `<p>${h('It costs {cost}. {name} has {have}, and will have {left} left.', { cost: this.say(r.cost), name: this.first(s.person), have: this.num(have), left: this.num(have - r.cost) })}</p>`, this.foot('bought', h('Get it'))];
  }
  async do_bought() { const r = this.d.rewards.find((y) => y.id === this._sheet.id); await this.keep('redeem', { person: this._sheet.person, reward: this._sheet.id }, t('It’s yours! A parent will hand it over')); if (!this._sheet && r) this.cheer(r.title, icon(r.icon)); }
  do_give(x) { this.run('give', { id: x.id }, t('Marked as given')); }

  do_editPerson(x) { const p = this.person(x.p); this.open({ type: 'person', person: x.p, role: p.role, theme: p.theme, notify: p.notify, away: p.away, ok: !p.trusted, may: p.may_ask, allowance: p.allowance ? String(p.allowance) : '', parents: [...p.parents] }); }
  do_addPerson() { this.open({ type: 'person', person: '', role: 'member', theme: 'kids', notify: '', away: false, ok: true, may: true, allowance: '', parents: [] }); }
  sheetPerson(s) {
    const known = this.person(s.person), rest = Object.keys(this._hass.states).filter((e) => e.startsWith('person.') && !this.person(e)), parents = this.earners.filter((p) => this.person(p).role === 'parent');
    if (!known && !rest.length) return [t('Add a person'), `<p>${h('Everyone from Home Assistant is already here. New people are added in Home Assistant, under Settings, People.')}</p>`, `<button class="btn bare" data-do="close">${h('Close')}</button>`];
    return [known ? this.name(s.person) : t('Add a person'), `
      ${known ? '' : `<div class="f"><span>${h('Who?')}</span><div class="chips">${rest.map((p) => this.chip('person', p, this.av(p, 32) + esc(this.name(p)), s.person === p)).join('')}</div></div>`}
      <div class="f"><span>${h('Role')}</span><div class="chips">${Object.entries(ROLES).map(([k, n]) => this.chip('role', k, h(n), s.role === k)).join('')}</div></div>
      <div class="f"><span>${h('Look')}</span><div class="chips">${Object.entries(THEMES).map(([k, n]) => this.chip('theme', k, h(n), groupOf(s.theme) === k)).join('')}</div>${this.lookTiles(s.theme, 'set')(groupOf(s.theme))}</div>
      ${s.role === 'member' && parents.length > 1 ? `<div class="f"><span>${h('Who approves and pays? Nobody chosen means every parent')}</span><div class="chips">${parents.map((p) => this.chip('parents', p, this.av(p, 32) + esc(this.first(p)), s.parents.includes(p), 'pick')).join('')}</div></div>` : ''}
      ${s.role !== 'tablet' ? `<label class="f"><span>${h('Send notifications to')}</span><select class="in" data-bind="notify"><option value="">${h('No notifications')}</option>${[...new Set([...(this.d.notify || []), ...(s.notify ? [s.notify] : [])])].map((n) => `<option value="${esc(n)}"${n === s.notify ? ' selected' : ''}>${esc(n.replace('mobile_app_', '').replace(/_/g, ' '))}</option>`).join('')}</select></label>${s.notify && known ? `<div><button class="btn" data-do="ping">${icon('mdi:bell-ring-outline')}${s.pinged ? h('Sent. Did it arrive?') : h('Send a test')}</button></div>` : ''}${s.role === 'parent' && !this.d.settings.parent_bank ? '' : this.field('allowance', h('Fixed pocket money each month, in {unit}', { unit: this.called(this.unit) }), 'type="number" min="0" step="any" inputmode="decimal"')}${s.role === 'member' && this.d.settings.approval ? this.sw('ok', h('A parent approves their chores')) : ''}${s.role === 'member' && this.d.settings.ask_payout && this.cash ? this.sw('may', h('Can ask to be paid before the month ends')) : ''}${this.sw('away', h('Away: no new chores, and the streak is safe'))}` : ''}`,
      `${known ? `<button class="btn danger" data-do="${s.sure ? 'dropPerson' : 'ask'}">${s.sure ? h('Remove, and empty the bank') : h('Remove')}</button>` : ''}<button class="btn bare" data-do="close">${h('Cancel')}</button><button class="btn fill" data-do="savePerson"${s.person ? '' : ' disabled'}>${h('Save changes')}</button>`];
  }
  async do_ping() { const s = this._sheet; if (await this.run('test_notify', { person: s.person, notify: s.notify })) { s.pinged = true; this.draw(); } }
  do_savePerson() { const { person, role, theme, notify, away, ok, may, allowance, parents } = this._sheet; this.keep('save_person', { person, role, theme, notify, away, trusted: !ok, may_ask: may, allowance: Number(allowance) || 0, parents }, t('Changes saved')); }
  do_dropPerson() { this.keep('remove_person', { person: this._sheet.person }, t('Removed')); }

  do_looks(x) { this.open({ type: 'looks', person: x.p }); }
  sheetLooks(s) {
    const now = this.person(s.person)?.theme, g = s.group || groupOf(now);
    return [t('Choose a look'), `<div class="chips ages">${Object.entries(THEMES).map(([k, n]) => this.chip('group', k, h(n), g === k)).join('')}</div>${this.lookTiles(now, 'wear')(g)}`, `<button class="btn fill" data-do="close">${h('Done')}</button>`];
  }
  // the new look spreads out from where it was chosen
  do_wear(x, b) {
    const wear = () => this.run('theme', { person: this._sheet.person, theme: x.v });
    if (calm() || !document.startViewTransition) return wear();
    const q = b.getBoundingClientRect(), cx = q.left + q.width / 2, cy = q.top + q.height / 2, far = Math.hypot(Math.max(cx, innerWidth - cx), Math.max(cy, innerHeight - cy));
    document.startViewTransition(wear).ready.then(() => {
      document.documentElement.animate({ clipPath: [`circle(0 at ${cx}px ${cy}px)`, `circle(${far}px at ${cx}px ${cy}px)`], opacity: [1, 1], mixBlendMode: ['normal', 'normal'] }, { duration: 650, easing: 'cubic-bezier(.3,0,.1,1)', pseudoElement: '::view-transition-new(root)' });
      document.documentElement.animate({ opacity: [1, 1], mixBlendMode: ['normal', 'normal'] }, { duration: 650, pseudoElement: '::view-transition-old(root)' });
    }).catch(() => {});
  }

  do_bonus(x) { this.open({ type: 'bonus', person: x.p, sign: 'add', amount: '', text: '' }); }
  sheetBonus(s) { const add = s.sign === 'add'; return [t('{whose} bank', { whose: of(this.first(s.person)) }), `<div class="chips">${this.chip('sign', 'add', h('Put in'), add)}${this.chip('sign', 'take', h('Take out'), !add)}</div>${this.field('amount', h('Amount in {unit}', { unit: this.called(this.unit) }), 'type="number" min="0" step="any" inputmode="decimal"')}${this.field('text', h('What for?'), `maxlength="120" placeholder="${add ? h('Extra help with dinner') : h('Lost library book')}"`)}`, this.foot('saveBonus', add ? h('Put in') : h('Take out'))]; }
  do_saveBonus() { const s = this._sheet, n = Number(s.amount) || 0, add = s.sign === 'add'; this.keep('adjust', { person: s.person, amount: add ? n : -n, text: s.text }, t(add ? '{value} put in' : '{value} taken out', { value: this.say(n) })); }
  // ── being paid before the month ends ───────────────────────────────────
  wishes(p) { return this.d.requests.filter((x) => (!p || x.person === p) && this.person(x.person)); }
  mayAsk(p) { return !this.me.manage && p === this.me.person && this.cash && this.d.settings.ask_payout && this.person(p).may_ask && !this.wishes(p).length; }
  wish(x, kind) {
    return `<div class="${kind} pay" data-key="${esc(x.id)}">${this.av(x.person, 44)}<span class="grow"><b>${esc(this.first(x.person))}</b>${kind === 'box' ? `<span class="mute">${h('would like to be paid')}</span>` : ''}</span><strong>${this.amt(x.amount)}</strong><span class="both"><button class="btn bare" data-do="answer" data-id="${esc(x.id)}">${h('Not now')}</button><button class="btn fill" data-do="answer" data-id="${esc(x.id)}" data-v="1">${h('Paid')}</button></span></div>`;
  }
  do_wish(x) { this.open({ type: 'wish', person: x.p, amount: String(this.person(x.p).balance) }); }
  sheetWish(s) { const have = this.person(s.person).balance; return [t('Ask to be paid'), `<p>${h('You have {value}. A parent gets your request, and gives you the money if they say yes.', { value: this.say(have) })}</p>${this.field('amount', h('Amount in {unit}', { unit: this.called(this.unit) }), `type="number" min="0" max="${have}" step="any" inputmode="decimal"`)}`, this.foot('saveWish', h('Ask'))]; }
  do_saveWish() { const s = this._sheet, n = Number(s.amount) || 0; if (n <= 0) { s.error = t('Write how much you would like'); return this.draw(); } this.keep('ask_payout', { person: s.person, amount: n }, t('You’ve asked for {value}', { value: this.say(n) })); }
  do_unask(x) { this.run('cancel_payout', { person: x.p }, t('Request taken back')); }
  do_answer(x) { const y = this.d.requests.find((r) => r.id === x.id); if (y) this.run('answer_payout', { id: y.id, paid: !!x.v }, x.v ? t('{value} paid out', { value: this.say(y.amount) }) : t('{name} has been told', { name: this.first(y.person) })); }
  do_payout(x) { this.open({ type: 'payout', person: x.p, amount: String(this.person(x.p).balance) }); }
  sheetPayout(s) { const name = this.first(s.person); return [t('Pay out to {name}', { name }), `<p>${h('Give {name} the money, then write down how much here.', { name })}</p>${this.field('amount', h('Amount in {unit}', { unit: this.called(this.unit) }), 'type="number" min="0" step="any" inputmode="decimal"')}`, this.foot('savePayout', h('Paid out'))]; }
  do_savePayout() { const s = this._sheet, n = Number(s.amount) || 0; this.keep('pay_out', { person: s.person, amount: n }, t('{value} paid out', { value: this.say(n) })); }
  do_pay(x) { this.run('pay_statement', { id: x.id }, t('Paid and settled')); }
  do_aim(x) { const g = this.person(x.p).goal; this.open({ type: 'aim', person: x.p, title: g?.title || '', amount: g ? String(g.amount) : '', had: !!g }); }
  sheetAim(s) { return [t('Save for something'), `${this.field('title', h('What?'), `maxlength="120" placeholder="${h('A new skateboard')}"`)}${this.field('amount', h('What does it cost?'), 'type="number" min="0" step="any" inputmode="decimal"')}`, this.foot('saveAim', h('Save goal'), s.had ? `<button class="btn danger" data-do="dropAim">${h('Remove goal')}</button>` : '')]; }
  do_saveAim() { const s = this._sheet, n = Number(s.amount) || 0; if (!s.title.trim() || !n) { s.error = t('Write what it is and what it costs'); return this.draw(); } this.keep('goal', { person: s.person, title: s.title, amount: n }, t('Goal saved')); }
  do_dropAim() { this.keep('goal', { person: this._sheet.person, title: '', amount: 0 }, t('Goal removed')); }

  // every setting, in groups; only parents get here, and Home Assistant refuses anyone else
  sets() {
    const s = this.d.settings, kids = this.earners.filter((p) => this.person(p).role === 'member'), on = (...keys) => keys.filter((k) => s[k]).length;
    return {
      money: { icon: 'mdi:cash-multiple', name: t('Money or coins'), about: t('Everything is paid in {unit}', { unit: this.called(s.unit) }), keys: ['unit', 'money', 'coins', 'value', 'parent_bank'] },
      approval: { icon: 'mdi:check-decagram-outline', name: t('Approval'), about: !s.approval ? t('Chores count right away') : kids.some((p) => this.person(p).trusted) ? t('A parent approves for {names}', { names: listed(kids.filter((p) => !this.person(p).trusted).map((p) => this.first(p))) || t('Nobody') }) : t('A parent approves for everyone'), keys: ['approval', 'approve'], each: 'ok' },
      ...(this.cash && { payout: { icon: 'mdi:hand-coin-outline', name: t('Being paid early'), about: s.ask_payout ? t('Children can ask before the month ends') : t('Only at the end of the month'), keys: ['ask_payout'], each: 'may' } }),
      privacy: { icon: 'mdi:shield-lock-outline', name: t('Who can see what'), about: s.bank_private ? t('Banks are private') : t('Everyone sees every bank'), keys: ['bank_private', 'bank_sensors', 'family'] },
      children: { icon: 'mdi:account-child-outline', name: t('What children can do'), about: t('{n} of {all} are on', { n: on('looks', 'claim', 'undo', 'early', 'goals', 'shop'), all: 6 }), keys: ['looks', 'undo', 'early', 'goals', 'shop', 'claim', 'claim_max', 'open_max'] },
      time: { icon: 'mdi:clock-outline', name: t('Time and late chores'), about: { full: t('Late chores pay in full'), half: t('Late chores pay half'), none: t('Late chores pay nothing') }[s.late], keys: ['late', 'carry', 'warn', 'reminder'] },
      tell: { icon: 'mdi:bell-outline', name: t('Notifications'), about: t('{n} of {all} are on', { n: on('tell_new', 'tell_start', 'tell_answer', 'tell_bonus', 'tell_waiting', 'tell_month'), all: 6 }), keys: ['tell_new', 'tell_start', 'tell_answer', 'tell_bonus', 'tell_waiting', 'tell_month'] },
      fun: { icon: 'mdi:party-popper', name: t('Fun and motion'), about: t('{n} of {all} are on', { n: on('levels', 'streaks', 'ranking', 'cheer', 'motion'), all: 5 }), keys: ['levels', 'streaks', 'ranking', 'cheer', 'motion'] },
    };
  }
  do_settings(x) {
    const s = this.d.settings, now = Object.fromEntries(this.sets()[x.v].keys.map((k) => [k, typeof s[k] === 'number' ? (s[k] ? String(s[k]) : '') : s[k]]));
    this.open({ type: 'settings', group: x.v, rate: '', ...now, ...(x.v === 'money' && { coins: this.called('coins') }), ...this.eachOf(this.sets()[x.v].each) });
  }
  // the switches for each child: ok = a parent approves, may = can ask to be paid
  eachOf(kind) { return kind ? Object.fromEntries(this.earners.filter((p) => this.person(p).role === 'member').map((p) => [kind + p, kind === 'ok' ? !this.person(p).trusted : this.person(p).may_ask])) : {}; }
  sheetSettings(s) {
    const many = 'type="number" min="0" max="99" step="1" inputmode="numeric"', pick = (k, label, list) => `<div class="f"><span>${label}</span><div class="chips">${list.map(([v, n]) => this.chip(k, v, esc(n), String(s[k] || (k === 'warn' ? '0' : '')) === String(v))).join('')}</div></div>`;
    const kids = this.earners.filter((p) => this.person(p).role === 'member'), each = (label) => (kids.length ? `<h3>${label}</h3>${kids.map((p) => this.sw(this.sets()[s.group].each + p, `<span class="kid">${this.av(p, 36)}${esc(this.first(p))}</span>`)).join('')}` : '');
    const body = {
      money: () => `<div class="f"><span>${h('What does the family use?')}</span><div class="chips">${[['money', t('Money')], ['coins', t('Coins')]].map(([u, n]) => this.chip('unit', u, `<span class="amt ${u}"><i></i></span>${esc(n)}`, s.unit === u)).join('')}</div></div>
        <div class="two">${s.unit === 'money' ? this.field('money', h('Currency'), 'maxlength="12"') : this.field('coins', h('What are the coins called?'), 'maxlength="24"')}${s.unit === this.unit ? this.field('value', h('A new chore is worth'), 'type="number" min="0" step="any" inputmode="decimal"') : this.field('rate', h('What is one coin worth in {money}?', { money: s.money }), 'type="number" min="0" step="any" inputmode="decimal"')}</div>
        ${s.unit === this.unit ? '' : `<p class="mute">${h('Banks, chores, goals and rewards are all changed over, so everyone keeps what they have.')}</p>`}
        ${this.sw('parent_bank', h('Parents have a bank too'))}${s.parent_bank ? '' : `<p class="mute">${h('Parents do chores without being paid for them.')}</p>`}`,
      approval: () => `${this.sw('approval', h('Parents approve what children finish'))}${s.approval ? `${each(h('Whose chores need approval?'))}${this.sw('approve', h('New chores need a parent’s approval'))}
        <p class="mute">${h('What a parent ticks off is approved right away.')}</p>` : `<p class="mute">${h('Every chore counts as soon as it’s ticked off.')}</p>`}`,
      payout: () => `${this.sw('ask_payout', h('Children can ask to be paid before the month ends'))}${s.ask_payout ? `${each(h('Who can ask?'))}<p class="mute">${h('A parent gets the request and decides.')}</p>` : ''}`,
      privacy: () => `${this.sw('bank_private', h('A bank can only be seen by the person it belongs to, and the parents'))}
        ${this.sw('family', h('Children can see how the others are doing'))}
        ${this.sw('bank_sensors', h('Make sensors of the balances'))}
        <p class="mute">${h('Sensors can be used on dashboards and in automations, but everyone who can sign in to Home Assistant can read them, also when banks are private.')}</p>`,
      children: () => `${this.sw('looks', h('Choose their own look'))}${this.sw('undo', h('Undo a chore they ticked off'))}${this.sw('early', h('Finish a chore before its time'))}${this.sw('goals', h('Save for a goal'))}${this.sw('shop', h('Buy in the reward shop'))}${this.sw('claim', h('Save an open chore for themselves'))}
        <div class="two">${s.claim ? this.field('claim_max', h('Saved at a time, at most (empty for no limit)'), many) : ''}${this.field('open_max', h('Open chores a day, at most (empty for no limit)'), many)}</div>`,
      time: () => `${pick('late', h('A chore finished too late pays'), [['full', t('Everything')], ['half', t('Half')], ['none', t('Nothing')]])}
        <p class="mute">${h('If a parent ticks it off, it always pays everything.')}</p>
        ${this.sw('carry', h('Keep repeating chores that weren’t done, until the next time they come up'))}
        ${pick('warn', h('Remind before a time slot ends'), [[0, t('Never')], ...[5, 10, 15, 30, 60].map((n) => [n, t('{n} min', { n })])])}
        ${this.field('reminder', h('Remind everyone about chores left at (empty for never)'), 'type="time"')}`,
      tell: () => `<h3>${h('To the person')}</h3>${this.sw('tell_new', h('A new chore'))}${this.sw('tell_start', h('A time slot starts'))}${this.sw('tell_answer', h('A chore is approved or sent back, or an answer about being paid'))}${this.sw('tell_bonus', h('A bonus'))}
        <h3>${h('To the parents')}</h3>${this.sw('tell_waiting', h('A chore to approve, a reward to hand over, or a wish to be paid'))}${this.sw('tell_month', h('The month is ready to pay'))}
        <p class="mute">${h('Choose which phone each person gets them on under People.')}</p>`,
      fun: () => `${this.sw('levels', h('Levels'))}${this.sw('streaks', h('Days in a row'))}${this.sw('ranking', h('Sort the family by most chores this month'))}${this.sw('cheer', h('Celebrate new levels, goals and an empty list'))}${this.sw('motion', h('Moving backgrounds'))}`,
    }[s.group];
    return [this.sets()[s.group].name, body(), this.foot('saveSettings', h('Save changes'))];
  }
  async do_saveSettings() {
    const s = this._sheet, old = this.d.settings, turn = s.group === 'money' && s.unit !== old.unit;
    if (turn && !(Number(s.rate) > 0)) { s.error = t('Write what one coin is worth, so everyone keeps what they have'); return this.draw(); }
    const kind = this.sets()[s.group].each;
    for (const [k, was] of Object.entries(this.eachOf(kind))) {
      if (s[k] !== was && !(await this.run('save_person', { person: k.slice(kind.length), ...(kind === 'ok' ? { trusted: !s[k] } : { may_ask: s[k] }) }))) return;
    }
    this.keep('settings', Object.fromEntries((turn ? [['rate', Number(s.rate)]] : []).concat(this.sets()[s.group].keys.filter((k) => !turn || k !== 'value').map((k) => [k, typeof old[k] === 'number' ? Number(s[k]) || 0 : k === 'reminder' ? s[k].slice(0, 5) : k === 'coins' && [t('coins'), 'coins'].includes(s[k].trim().toLowerCase()) ? 'coins' : s[k]]))), t('Changes saved'));
  }
}

// ── dashboard cards ──────────────────────────────────────────────────────
const PERSON = { name: 'person', selector: { entity: { filter: { domain: 'person' } } } };
const LOOK = { name: 'look', selector: { select: { mode: 'dropdown', options: Object.entries(LOOKS).map(([value, [group, name]]) => ({ value, get label() { return `${t(THEMES[group])}: ${t(name)}`; } })) } } };
class Card extends Base {
  static css = `.app{border-radius:var(--r);padding:16px;overflow:hidden}.app.layer{padding:0;overflow:visible}
.sky .bubble{animation-duration:24s}.sky .balloon{display:none!important}
.in-card{display:grid;gap:14px;grid-template-columns:minmax(0,1fr)}
.hd{display:flex;align-items:center;gap:14px;width:100%}.hd h2{font-size:22px}.teen .hd h2{font-weight:800;letter-spacing:-.03em;font-size:26px}.tots .hd h2{font-size:28px}
.box,.empty{padding:16px}
`;
  static getConfigForm() { return { schema: this.form, computeLabel: (s) => ({ person: t('Person (empty: whoever is looking)'), look: t('Look (empty: the person’s own)'), show_open: t('Also show chores up for grabs') })[s.name] }; }
  static getStubConfig() { return {}; }
  static form = [PERSON, LOOK];
  setConfig(c) { this._config = c || {}; this.draw(); }
  getCardSize() { return 5; }
  getGridOptions() { return { columns: 12, min_columns: 6 }; }
  get focus() { const p = this._config?.person; return p && this.person(p) ? p : super.focus; }
  theme() { return this._config.look || this.person(this.focus || this.me.person)?.theme || 'adult'; }
  html(theme) {
    if (!Object.keys(this.d.people).length) return `<div class="in-card">${this.renewal()}<button class="empty clip" style="width:100%" data-do="go" data-path="/skilling">${icon('mdi:account-group')}<span>${h('Choose who’s in the family to get started')}</span></button></div>`;
    return `<div class="in-card">${this.renewal()}${this.body(theme)}</div>`;
  }
  // a card about one person needs one
  whose() { return this.focus || this.earners.find((p) => this.person(p).role === 'member') || this.earners[0]; }
  link(view, p) { return `/skilling/${view}${p && (this.me.manage || this.me.role === 'tablet') ? '/' + short(p) : ''}`; }
}

class TodayCard extends Card {
  static form = [PERSON, LOOK, { name: 'show_open', default: true, selector: { boolean: {} } }];
  body() {
    const p = this.whose(), all = this.now(p), did = this.waiting(p).length + this.finished(p).length, grabs = this._config.show_open === false ? [] : this.grabs(p).filter((x) => this.phase(x) !== 'ahead').slice(0, 4), streak = this.person(p).streak;
    return `<button class="hd" data-do="go" data-path="${esc(this.link('today', p))}">${this.av(p, 60, all.length + did ? did / (all.length + did) : 0)}<span class="grow"><h2>${esc(this.first(p))}</h2><span class="mute">${all.length ? h('{n} left today', { n: all.length }) : did ? h('All done for today') : h('Nothing to do today')}</span></span>${streak > 1 ? `<span class="stat" style="background:none;padding:0">${icon('mdi:fire', 'flame')}${streak}</span>` : ''}</button>
      ${all.length ? this.list(all) : ''}${grabs.length ? `<section class="sec"><header><h2>${h('Up for grabs')}</h2></header>${this.list(grabs)}</section>` : ''}${!all.length && !grabs.length ? `<div class="empty">${icon('mdi:party-popper')}<span>${h('The list is empty')}</span></div>` : ''}`;
  }
}
class BankCard extends Card {
  static css = Card.css + `
.bk{display:grid;grid-template-columns:clamp(96px,36cqi,190px) minmax(0,1fr);gap:20px;align-items:center}.clean .bk{grid-template-columns:minmax(0,1fr)}
.bk>div{display:grid;gap:8px;min-width:0}`;
  whose() { const p = this._config.person || super.whose(); return this.person(p) && (this._config.person || this.banked(p)) ? p : this.saver || p; }
  body(theme) {
    const p = this.whose(), me = this.person(p), g = this.d.settings.goals && me.goal;
    if (me.locked) return `<h2>${esc(this.first(p))}</h2>${this.lock(p)}`;
    if (!this.banked(p)) return `<h2>${esc(this.first(p))}</h2><div class="empty">${icon('mdi:piggy-bank-outline')}<span>${h('{name} has no bank. Parents only have one when it’s turned on under Settings', { name: this.first(p) })}</span></div>`;
    const now = asDate(this.d.today), days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate() + 1;
    return `<div class="bk">${groupOf(theme) === 'clean' ? '' : `<button class="jarbtn" data-do="go" data-path="${esc(this.link('bank', p))}" aria-label="${h('Open the bank')}">${this.jar(p, theme)}</button>`}<div><h2>${esc(this.first(p))}</h2>
      <span class="big">${this.amt(me.balance, 'bank' + p)}</span>
      <span class="mute small">${esc(tn(days, 'Added up tonight', 'Added up in {n} days'))}</span></div></div>
      ${g ? `<div><div style="display:flex;justify-content:space-between;gap:12px;font-weight:600;margin-bottom:6px"><span>${esc(g.title)}</span><span class="mute">${Math.min(100, Math.floor(Math.max(0, me.balance) / g.amount * 100))} %</span></div>${wave(me.balance / g.amount)}</div>` : ''}`;
  }
}
class OpenCard extends Card {
  static form = [LOOK];
  static css = Card.css + `
.reel{display:flex!important;gap:10px!important;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;margin:0 -16px;padding:0 16px;scroll-padding:16px}.reel::-webkit-scrollbar{display:none}
.reel .task{flex:0 0 min(210px,72cqi);scroll-snap-align:start;flex-direction:column;align-items:flex-start!important;text-align:left!important;justify-content:space-between;min-height:188px!important;padding:18px!important;border-radius:var(--r)!important}
.reel .task .grow{flex:none}.reel .task .m{justify-content:flex-start!important}.reel .pic{width:56px!important;height:56px!important}.reel .pic ha-icon{--mdc-icon-size:28px!important}
.reel .tick{position:absolute;right:10px;top:16px;width:52px!important;height:52px!important}`;
  body() {
    const list = this.grabs(this.focus).filter((x) => this.phase(x) !== 'ahead');
    return `<div class="hd"><h2 class="grow">${h('Up for grabs')}</h2><span class="mute">${list.length || ''}</span></div>${list.length ? `<div class="reel list">${list.map((x, i) => this.row(x, {}, i)).join('')}</div>` : `<div class="empty">${icon('mdi:hand-back-right-off-outline')}<span>${h('Every chore is taken')}</span></div>`}`;
  }
}
class FamilyCard extends Card {
  static form = [LOOK];
  static css = Card.css + `
.fam{display:grid;grid-template-columns:repeat(auto-fit,minmax(88px,1fr));gap:8px}
.fam .tile{display:grid;justify-items:center;gap:6px;padding:10px 4px;border-radius:var(--rs);text-align:center;font-weight:600;overflow:hidden;min-width:0}`;
  theme() { return this._config.look || this.person(this.me.person)?.theme || 'adult'; }
  body() {
    const wait = this.waiting().length;
    if (!this.may('family') && this.me.role !== 'tablet') return `<div class="empty">${icon('mdi:lock-outline')}<span>${h('A parent has turned this off')}</span></div>`;
    return `<div class="hd"><h2 class="grow">${h('Chores today')}</h2>${this.me.manage && wait ? `<button class="btn tone" style="min-height:40px" data-do="go" data-path="/skilling/family">${h('{n} to approve', { n: wait })}</button>` : ''}</div>
      <div class="fam">${this.earners.filter((p) => !this.person(p).hidden).filter((p) => this.person(p).role === 'member' || this.person(p).left || this.person(p).month_chores).map((p) => { const x = this.person(p), all = x.left + x.done_today; return `<button class="tile" data-key="${esc(p)}" data-do="go" data-path="${esc(this.link('today', p))}">${this.av(p, 72, all ? x.done_today / all : 0)}<span>${esc(this.first(p))}</span><span class="mute small">${x.away ? h('Away') : x.left ? h('{n} left', { n: x.left }) : all ? h('All done') : h('Free today')}</span></button>`; }).join('')}</div>`;
  }
}
class ApproveCard extends Card {
  static form = [LOOK];
  theme() { return this._config.look || this.person(this.me.person)?.theme || 'adult'; }
  draw() { if (this.d) this.toggleAttribute('hidden', !this.me.manage); super.draw(); }
  body() {
    const list = this.waiting(), asks = this.d.requests.filter((x) => this.person(x.person)), due = this.d.statements.filter((x) => !x.paid && x.amount > 0 && this.cash), sum = due.reduce((a, x) => a + x.amount, 0);
    return `<div class="hd"><h2 class="grow">${list.length ? h('{n} to approve', { n: list.length }) : h('Nothing to approve')}</h2>${list.length > 1 ? `<button class="btn tone" style="min-height:40px" data-do="approveAll">${h('Approve all')}</button>` : ''}</div>${list.length ? this.list(list, { plain: 1, approve: 1, who: 1 }) : ''}
      ${asks.length ? `<button class="empty clip" style="width:100%;color:inherit" data-do="go" data-path="/skilling/family">${icon('mdi:hand-coin-outline')}<span class="grow">${esc(t('{names} would like to be paid', { names: listed(asks.map((x) => this.first(x.person))) }))}</span></button>` : ''}
      ${due.length ? `<button class="empty clip" style="width:100%;color:inherit" data-do="go" data-path="/skilling/family">${icon('mdi:cash-clock')}<span class="grow">${h('Pocket money is ready to pay')}</span><strong>${this.amt(sum)}</strong></button>` : ''}`;
  }
}

// the whole page as a card: it finds its own way around, so a dashboard in kiosk mode never has to be left
class AppCard extends Panel {
  // the page adapts to the screen, the card to the room it's given
  static css = Panel.css.replace(/@media (?=\(+m\w+-width)/g, '@container skilling-app ') + `
:host{--sab:var(--safe-area-inset-bottom,env(safe-area-inset-bottom,0px));--sh:var(--app-h);position:relative;margin:0;height:var(--app-h);min-height:var(--app-min,min(420px,100dvh));border-radius:var(--ha-card-border-radius,24px);container:skilling-app/size}
.app:not(.layer){--safe-area-inset-top:0px;--safe-area-inset-bottom:0px}
/* the card ends above the phone's own buttons, but a sheet reaches the edge of the screen */
.app dialog{--safe-area-inset-bottom:var(--sab)}
main{overscroll-behavior:contain}
main .renew{margin-top:12px}
.snack{position:absolute;max-width:calc(100% - 32px);bottom:80px}
/* a pop-up on a phone held sideways leaves very little height: the menu keeps only its icons, and nothing stays on top of the list */
@container skilling-app ((min-width:600px) and (max-height:300px)){
nav{gap:2px;padding:4px 0;justify-content:safe center}nav .n{font-size:0}nav .n span{height:32px}nav em{top:-2px}.fab{flex:none;height:38px;margin-bottom:2px}
.top{position:relative;min-height:48px}.tabs{position:relative;top:0}
}
@container skilling-app ((min-width:600px) and (max-height:200px)){nav{gap:1px;padding:2px 0}nav .n span{height:28px}.fab{height:32px;margin-bottom:0}}
@container skilling-app ((min-width:900px) or ((min-width:600px) and (max-height:500px))){.snack{bottom:28px}}
`;
  static getConfigForm() {
    return {
      schema: [{ name: 'page', selector: { select: { mode: 'dropdown', options: Object.entries(VIEWS).map(([value, [n]]) => ({ value, label: t(n) })) } } }, { name: 'height', selector: { text: {} } }],
      computeLabel: (s) => ({ page: t('Start page'), height: t('Height, such as 600px (empty: fills a pop-up)') })[s.name],
    };
  }
  static getStubConfig() { return {}; }
  setConfig(c) {
    this._config = c || {};
    this.style.setProperty('--app-h', /^[\w.%()+\-*/, ]+$/.test(c?.height || '') ? c.height : 'calc(100dvh - var(--app-top,120px) - var(--sab))');
    this._path = '/' + (VIEWS[c?.page] ? c.page : 'today');
    this.draw();
  }
  getCardSize() { return 12; }
  getGridOptions() { return { columns: 'full', min_columns: 6 }; }
  connectedCallback() { super.connectedCallback(); this._room.observe(this); }
  fit() {
    const w = this.clientWidth, was = [this.phone, this.wide];
    // a closed pop-up has no width
    if (!w) return;
    this.settle();
    if (w === this._w && this.clientHeight === this._h) return;
    this._w = w; this._h = this.clientHeight;
    if (was[0] !== this.phone || was[1] !== this.wide) this.draw();
  }
  // the card ends where the screen does, whatever is above it; a pop-up slides in first, so wait until it lies still
  settle() {
    if (this._config?.height || this._still) return;
    let n = 0, same = 0, last;
    const look = () => {
      const top = this.isConnected && this.clientWidth ? Math.round(this.above()) : null;
      same = top === last ? same + 1 : 0; last = top;
      if (top !== null && ++n < 240 && (n < 24 || same < 6)) { this._still = requestAnimationFrame(look); return; }
      this._still = 0;
      if (top === null) return;
      // far down a long dashboard it can't end with the screen, so it's just a good height
      // in a pop-up there is nothing further down, so there it always ends with the screen
      const fits = top >= 0 && (top <= innerHeight * 0.45 || (this._fixed && innerHeight - top >= 150));
      for (const [k, v] of [['--app-top', `${top + 8}px`], ['--app-min', '140px']]) fits ? this.style.setProperty(k, v) : this.style.removeProperty(k);
    };
    this._still = requestAnimationFrame(look);
  }
  // how far down the screen the card starts when nothing is scrolled
  above() {
    let top = this.getBoundingClientRect().top;
    this._fixed = false;
    for (let e = this.assignedSlot || this.parentNode; e; e = e.assignedSlot || e.parentNode || e.host) {
      if (e.nodeType !== 1) continue;
      top += e.scrollTop;
      if (getComputedStyle(e).position === 'fixed') { this._fixed = true; break; }
    }
    return top;
  }
  disconnectedCallback() { super.disconnectedCallback(); cancelAnimationFrame(this._still); this._still = 0; }
  get phone() { return (this._w || 400) < 720 || this._h <= 500; }
  get wide() { return this._w >= 900 || (this._w >= 600 && this._h <= 500); }
  menu() { return ''; }
  html(theme) { return super.html(theme).replace('<main><div class="wrap">', (x) => x + this.renewal()); }
  do_go(x) { if (x.path.startsWith('/skilling')) this.route = { path: x.path.slice(9) || '/today' }; else go(x.path); }
}

const define = (name, cls) => { if (!customElements.get(name)) customElements.define(name, cls); };
define('skilling-panel', Panel);
[['app', AppCard, 'Skilling: the whole app', 'Every page in one card, for a pop-up or a screen on the wall'],
  ['today', TodayCard, 'Skilling: my list', 'One person’s chores for today, with a tick for each'],
  ['bank', BankCard, 'Skilling: savings jar', 'The jar that fills up, the bank and the savings goal'],
  ['open', OpenCard, 'Skilling: up for grabs', 'Open chores anyone can take'],
  ['family', FamilyCard, 'Skilling: the family', 'How far everyone is today'],
  ['approve', ApproveCard, 'Skilling: to approve', 'Finished chores and pocket money waiting for a parent']].forEach(([id, cls, name, description]) => {
  const type = `skilling-${id}-card`;
  define(type, cls);
  window.customCards = window.customCards || [];
  // looked up when the card picker opens, so it's in the reader's language
  if (!window.customCards.some((c) => c.type === type)) window.customCards.push({ type, get name() { return t(name); }, get description() { return t(description); }, preview: true, documentationURL: 'https://github.com/TheRealBatBro/Skilling' });
});
// the picker needs the words before any card is on the page
customElements.whenDefined('home-assistant').then(() => { if (!Object.keys(WORDS).length) speak(document.documentElement.lang || navigator.language); });
