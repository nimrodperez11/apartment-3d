import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import LZString from 'lz-string';
import '@fontsource/assistant/400.css';
import '@fontsource/assistant/600.css';
import '@fontsource/assistant/700.css';
import './style.css';
import CATALOG from '@catalog';
import { CEIL, T, WALLS, PILLARS, ROOMS, DEF, PRE, SHAPES } from './plan.js';
import { buildShape } from './models.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const KEY = 'apt3d-v2', OLD_KEY = 'apt3d-v1';
const HEX = /^#[0-9a-f]{6}$/i;
const SHAPE_IDS = new Set(SHAPES.map(s => s[0]));
const IKEA_URL = /^https:\/\/(www\.)?ikea\.com\/[^\s]*$/i;
const CAT_BY_ID = Object.fromEntries(CATALOG.categories.map(c => [c.id, c]));
const PROD_BY_ID = Object.fromEntries(CATALOG.products.map(p => [p.id, p]));
const shekel = n => '₪' + n.toLocaleString('he-IL', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
const r1 = n => Math.round(n * 10) / 10;
const isPhone = () => matchMedia('(max-width:820px)').matches;

/* ---------- state ---------- */
// item: n name, w d h size, e elevation, x y centre, r rotation, c colour, s shape, k locked,
// f fixed (part of the apartment), top worktop colour, u product link, p price, pid catalog id
let items = [], uid = 1, sel = null, hist = [], showNames = true, cut = false;
let shared = null; // while a shared link is being previewed: the user's own items, to restore on cancel

const norm = a => a.filter(o => o && typeof o === 'object').slice(0, 300).map(o => {
  const it = {
    id: uid++, n: String(o.n || 'רהיט').slice(0, 40),
    w: Math.max(1, +o.w || 50), d: Math.max(1, +o.d || 50), h: Math.max(0.5, +o.h || 50), e: Math.max(0, +o.e || 0),
    x: +o.x || 0, y: +o.y || 0, r: ((Math.round(+o.r || 0) % 360) + 360) % 360,
    c: HEX.test(o.c) ? o.c : '#888888', s: SHAPE_IDS.has(o.s) ? o.s : 'box', k: o.k ? 1 : 0
  };
  if (o.f) it.f = 1;
  if (HEX.test(o.top)) it.top = o.top;
  if (typeof o.u === 'string' && IKEA_URL.test(o.u)) it.u = o.u.slice(0, 300);
  if (+o.p > 0) it.p = Math.round(+o.p * 100) / 100;
  if (typeof o.pid === 'string') it.pid = o.pid.slice(0, 40);
  return it;
});
const strip = () => items.map(({ id, ...o }) => {
  for (const k of ['w', 'd', 'h', 'e', 'x', 'y']) o[k] = r1(o[k]);
  if (!o.e) delete o.e; if (!o.r) delete o.r; if (!o.k) delete o.k; if (o.s === 'box') delete o.s;
  return o;
});
function loadLocal() {
  for (const key of [KEY, OLD_KEY]) {
    try { const s = JSON.parse(localStorage.getItem(key)); if (Array.isArray(s)) return norm(s); } catch (e) { /* ignore */ }
  }
  return norm(DEF);
}
const save = () => { if (shared) return; try { localStorage.setItem(KEY, JSON.stringify(strip())); } catch (e) { /* storage full or blocked */ } };
const snap = () => { hist.push(JSON.stringify(strip())); if (hist.length > 60) hist.shift(); };
const get = id => items.find(i => i.id === id);
items = loadLocal();

/* ---------- three setup ---------- */
const view = $('view');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true });
} catch (e) {
  $('loading').textContent = 'הדפדפן הזה לא מצליח להציג תלת מימד. נסה דפדפן אחר או עדכן את הדפדפן.';
  throw e;
}
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
view.appendChild(renderer.domElement); $('loading').remove();
const scene = new THREE.Scene();
const dark = () => matchMedia('(prefers-color-scheme: dark)').matches;
const setBg = () => { scene.background = new THREE.Color(dark() ? 0x1a1b1d : 0xe9e6df); };
setBg(); matchMedia('(prefers-color-scheme: dark)').addEventListener('change', setBg);
const cam = new THREE.PerspectiveCamera(45, 1, 5, 20000);
const ctl = new OrbitControls(cam, renderer.domElement);
ctl.enableDamping = true; ctl.maxPolarAngle = Math.PI / 2 - 0.03; ctl.minDistance = 60; ctl.maxDistance = 3000;
scene.add(new THREE.HemisphereLight(0xffffff, 0xb8b2a6, 2.1));
const sun = new THREE.DirectionalLight(0xfff6e8, 1.9);
sun.position.set(150, 900, 500); sun.target.position.set(373, 0, -311);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -600, right: 600, top: 600, bottom: -600, near: 100, far: 2500 });
sun.shadow.bias = -0.0005;
scene.add(sun, sun.target);

/* textures */
function tex(size, draw, rep) {
  const c = document.createElement('canvas'); c.width = c.height = size; draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; if (rep) t.repeat.set(rep[0], rep[1]);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
// terrazzo: white with black chips
const terr = tex(512, (g, s) => {
  g.fillStyle = '#e8e6e0'; g.fillRect(0, 0, s, s);
  for (let i = 0; i < 2600; i++) {
    const r = Math.random(); g.fillStyle = r < .45 ? '#2a2a2a' : r < .75 ? '#8a8780' : r < .9 ? '#b9b4aa' : '#6d6152';
    const z = Math.random() * 5 + 1; g.beginPath(); g.ellipse(Math.random() * s, Math.random() * s, z, z * (.5 + Math.random() * .6), Math.random() * 3, 0, 7); g.fill();
  }
}, [777 / 110, 653 / 110]);
// splash plaster
const spr = tex(256, (g, s) => {
  g.fillStyle = '#ecebe7'; g.fillRect(0, 0, s, s);
  for (let i = 0; i < 5000; i++) { const v = 200 + Math.random() * 50 | 0; g.fillStyle = `rgb(${v},${v},${v - 4})`; const z = Math.random() * 3 + .6; g.fillRect(Math.random() * s, Math.random() * s, z, z); }
}, [6, 3]);

/* floor + room labels */
const floor = new THREE.Mesh(new THREE.PlaneGeometry(777, 653), new THREE.MeshStandardMaterial({ map: terr, roughness: .85 }));
floor.rotation.x = -Math.PI / 2; floor.position.set(373.5, 0, -311.5); floor.receiveShadow = true; scene.add(floor);
function textPlane(lines, wcm, hcm, col) {
  const c = document.createElement('canvas'); c.width = wcm * 4; c.height = hcm * 4; const g = c.getContext('2d');
  g.direction = 'rtl'; g.textAlign = 'center'; g.textBaseline = 'middle';
  lines.forEach((l, i) => { g.font = `${l[2] || 700} ${l[1]}px Assistant, sans-serif`; g.fillStyle = col || 'rgba(40,38,34,.55)'; g.fillText(l[0], c.width / 2, c.height / 2 + (i - (lines.length - 1) / 2) * l[1] * 1.2); });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(wcm, hcm), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; return m;
}
const disposeTree = o => o.traverse(n => { if (n.geometry) n.geometry.dispose(); if (n.material) { if (n.material.map) n.material.map.dispose(); n.material.dispose(); } });
const decor = new THREE.Group(); scene.add(decor);
function buildDecor() {
  disposeTree(decor); decor.clear();
  ROOMS.forEach(r => { const p = textPlane([[r.n, 64], [r.d, 44, 400]], 180, 60); p.position.set(r.lx, .6, -r.ly); decor.add(p); });
  const wm = new THREE.Mesh(new THREE.PlaneGeometry(66, 60), new THREE.MeshBasicMaterial({ color: 0xc8553d, transparent: true, opacity: .18, depthWrite: false }));
  wm.rotation.x = -Math.PI / 2; wm.position.set(90, .5, -593); decor.add(wm);
  const wl = textPlane([['מקום למכונת כביסה', 30]], 66, 30, 'rgba(150,50,30,.8)'); wl.position.set(90, .7, -593); decor.add(wl);
  const en = textPlane([['כניסה', 44]], 80, 26, 'rgba(150,50,30,.8)'); en.position.set(210, .7, -22); decor.add(en);
}

/* walls */
const wallMat = new THREE.MeshStandardMaterial({ color: 0xf8f7f3, roughness: .95 });
const sprMat = new THREE.MeshStandardMaterial({ map: spr, roughness: 1 });
const frameMat = new THREE.MeshStandardMaterial({ color: 0x1e1e1e, roughness: .6 });
const glassMat = new THREE.MeshStandardMaterial({ color: 0xaec4cf, transparent: true, opacity: .35, roughness: .1 });
const walls = new THREE.Group(); scene.add(walls);
function box(w, h, d, mat, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z);
  m.castShadow = m.receiveShadow = true; walls.add(m); return m;
}
function buildWalls() {
  walls.children.forEach(m => m.geometry.dispose()); walls.clear(); const H = cut ? 105 : CEIL;
  WALLS.forEach(W => {
    const mats = W.sp ? [wallMat, sprMat, wallMat, wallMat, wallMat, wallMat] : wallMat;
    const seg = (s, e, y0, y1, mat) => {
      y1 = Math.min(y1, H); if (y1 <= y0 || e <= s) return; const mid = (s + e) / 2, off = W.c + W.n * T / 2;
      if (W.a === 'h') box(e - s, y1 - y0, T, mat, mid, (y0 + y1) / 2, -off); else box(T, y1 - y0, e - s, mat, off, (y0 + y1) / 2, -mid);
    };
    let cur = W.f;
    [...W.o].sort((a, b) => a[0] - b[0]).forEach(([s, e, b, t]) => {
      seg(cur, s, 0, CEIL, mats); if (b > 0) seg(s, e, 0, b, mats); seg(s, e, t, CEIL, mats);
      if (b > 0 && t <= H) { // window: black frame + glass
        const fw = 5, off = W.c + W.n * T / 2, mid = (s + e) / 2, L = e - s, hh = t - b;
        const put = (a, b2, c2, x, y) => W.a === 'h' ? box(a, b2, c2, frameMat, x, y, -off) : box(c2, b2, a, frameMat, off, y, -x);
        put(L, fw, T + 2, mid, b + fw / 2); put(L, fw, T + 2, mid, t - fw / 2); put(fw, hh, T + 2, s + fw / 2, (b + t) / 2); put(fw, hh, T + 2, e - fw / 2, (b + t) / 2); put(3, hh, T + 2, mid, (b + t) / 2);
        const g = W.a === 'h' ? box(L - 10, hh - 10, 1, glassMat, mid, (b + t) / 2, -off) : box(1, hh - 10, L - 10, glassMat, off, (b + t) / 2, -mid); g.castShadow = false;
      }
      cur = e;
    });
    seg(cur, W.t, 0, CEIL, mats);
  });
  PILLARS.forEach(p => box(p.x1 - p.x0, H, p.y1 - p.y0, wallMat, (p.x0 + p.x1) / 2, H / 2, -(p.y0 + p.y1) / 2));
}

/* items */
const itemsG = new THREE.Group(); scene.add(itemsG);
let pick = [], gmap = {};
function label(txt) {
  const c = document.createElement('canvas'), g = c.getContext('2d'), fs = 40;
  g.font = `700 ${fs}px Assistant, sans-serif`; const w = Math.ceil(g.measureText(txt).width) + 40; c.width = w; c.height = 64;
  g.fillStyle = 'rgba(255,255,255,.93)'; g.fillRect(0, 0, w, 64); g.fillStyle = '#1d1d1b'; g.font = `700 ${fs}px Assistant, sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.direction = 'rtl'; g.fillText(txt, w / 2, 34);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false })); s.scale.set(w * .4, 64 * .4, 1); s.renderOrder = 10; return s;
}
const edgeMat = new THREE.LineBasicMaterial({ color: 0x2a2a2a, transparent: true, opacity: .28 });
const selEdgeMat = new THREE.LineBasicMaterial({ color: 0xc8553d });
function mk(it) {
  const g = new THREE.Group(), on = it.id === sel;
  const shape = buildShape(it);
  shape.traverse(m => {
    if (!m.isMesh) return;
    m.userData.id = it.id; pick.push(m);
    if (on) { m.material = m.material.clone(); m.material.emissive = new THREE.Color(0x3a1208); }
    const ed = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry), edgeMat); ed.position.copy(m.position); ed.raycast = () => {}; shape.add(ed);
  });
  g.add(shape);
  if (on) { // outline of the overall size
    const ob = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(it.w + 2, it.h + 2, it.d + 2)), selEdgeMat);
    ob.position.y = it.h / 2; ob.raycast = () => {}; g.add(ob);
  }
  if (showNames || on) { const s = label(it.n); s.position.y = it.h + 16; s.raycast = () => {}; g.add(s); }
  g.position.set(it.x, it.e, -it.y); g.rotation.y = -it.r * Math.PI / 180; return g;
}
function draw() {
  itemsG.traverse(o => {
    if (o.geometry) o.geometry.dispose();
    if (o.material && o.material !== edgeMat && o.material !== selEdgeMat) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); }
  });
  itemsG.clear(); pick = []; gmap = {};
  items.forEach(it => { const g = mk(it); gmap[it.id] = g; itemsG.add(g); });
  renderList(); renderEdit(); renderCosts();
}

/* ---------- panel: shared bits ---------- */
const shapeOpts = SHAPES.map(([id, n]) => `<option value="${id}">${esc(n)}</option>`).join('');
for (const id of ['eS', 'aS', 'iS']) $(id).innerHTML = shapeOpts;
$('aS').value = 'sofa'; $('iS').value = 'sofa';
function msg(t, el = $('msg')) { el.textContent = t; clearTimeout(el._t); el._t = setTimeout(() => { el.textContent = ''; }, 5000); }
function addItem(o) {
  snap();
  const [it] = norm([{ x: 215, y: 300, r: 0, k: 0, ...o }]);
  items.push(it); sel = it.id; draw(); save();
  msg('נוסף: ' + it.n + '. גרור אותו למקום.');
  if (isPhone()) view.scrollIntoView({ behavior: 'smooth', block: 'start' });
  return it;
}

/* tabs */
const tabs = [...document.querySelectorAll('.tab')];
function openTab(t, focus) {
  tabs.forEach(b => { const on = b === t; b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; $(b.getAttribute('aria-controls')).hidden = !on; });
  if (focus) t.focus();
}
tabs.forEach((b, i) => {
  b.addEventListener('click', () => openTab(b));
  b.addEventListener('keydown', e => {
    const d = e.key === 'ArrowLeft' ? 1 : e.key === 'ArrowRight' ? -1 : 0; // RTL: left = next
    if (d) { e.preventDefault(); openTab(tabs[(i + d + tabs.length) % tabs.length], true); }
  });
});

/* list of items */
function renderList() {
  $('list').innerHTML = items.map(i => `<li><button data-id="${i.id}" class="${i.id === sel ? 'cur' : ''}"><span class="sw" style="background:${i.c}"></span><span>${esc(i.n)}${i.k ? ' <span class="lock">· נעול</span>' : ''}</span><span class="dim">${Math.round(i.w)}×${Math.round(i.d)}×${Math.round(i.h)}</span></button></li>`).join('');
}
$('list').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { sel = +b.dataset.id; draw(); } });

/* selected item editor */
const F = { eN: 'n', eW: 'w', eD: 'd', eH: 'h', eE: 'e', eX: 'x', eY: 'y', eC: 'c', eS: 's' };
function renderEdit() {
  const it = get(sel); $('edit').hidden = !it; const tag = $('tag');
  if (!it) { tag.style.display = 'none'; return; }
  for (const k in F) if (document.activeElement !== $(k)) $(k).value = typeof it[F[k]] === 'number' ? r1(it[F[k]]) : it[F[k]];
  $('bLock').textContent = it.k ? 'שחרר נעילה' : 'נעל';
  $('lockNote').textContent = it.k ? 'נעול: אי אפשר לגרור אותו. אפשר לשנות מיקום בשדות.' : '';
  $('eLink').innerHTML = it.u ? `${it.p ? shekel(it.p) + ' · ' : ''}<a href="${esc(it.u)}" target="_blank" rel="noopener noreferrer">לדף המוצר באיקאה</a>` : '';
  tag.style.display = 'block'; tag.textContent = `${it.n} · ${Math.round(it.w)}×${Math.round(it.d)}`;
}
let editSnap = false;
for (const k in F) {
  $(k).addEventListener('input', () => {
    const it = get(sel); if (!it) return; if (!editSnap) { snap(); editSnap = true; }
    let v = $(k).value;
    if (!'ncs'.includes(F[k])) { v = parseFloat(v); if (!isFinite(v)) return; if ('wdh'.includes(F[k]) && v < 1) return; if (F[k] === 'e' && v < 0) return; }
    if (F[k] === 'n') v = v.slice(0, 40);
    it[F[k]] = v; draw(); save();
  });
  $(k).addEventListener('change', () => { editSnap = false; });
}
$('bRot').onclick = () => { const it = get(sel); if (!it) return; snap(); it.r = (it.r + 90) % 360; draw(); save(); };
$('bDup').onclick = () => { const it = get(sel); if (!it) return; snap(); const c = { ...it, id: uid++, k: 0, x: it.x + 20, y: it.y - 20 }; delete c.f; items.push(c); sel = c.id; draw(); save(); };
$('bLock').onclick = () => { const it = get(sel); if (!it) return; snap(); it.k = it.k ? 0 : 1; draw(); save(); };
$('bDel').onclick = () => { const i = items.findIndex(x => x.id === sel); if (i < 0) return; snap(); const n = items[i].n; items.splice(i, 1); sel = null; draw(); save(); msg('נמחק: ' + n + '. אפשר לבטל.'); };
$('bUndo').onclick = () => { const s = hist.pop(); if (!s) { msg('אין פעולה לבטל'); return; } items = norm(JSON.parse(s)); sel = null; draw(); save(); msg('הפעולה בוטלה'); };

/* generic add form */
$('pre').innerHTML = PRE.map((p, i) => `<button class="chip" type="button" data-i="${i}">${esc(p[0])}</button>`).join('');
$('pre').addEventListener('click', e => {
  const b = e.target.closest('.chip'); if (!b) return; const p = PRE[+b.dataset.i];
  $('aN').value = p[0]; $('aW').value = p[1]; $('aD').value = p[2]; $('aH').value = p[3]; $('aC').value = p[4]; $('aE').value = p[5] || 0; $('aS').value = p[6] || 'box';
});
$('add').addEventListener('submit', e => {
  e.preventDefault(); const w = +$('aW').value, d = +$('aD').value, h = +$('aH').value; if (!(w > 0 && d > 0 && h > 0)) return;
  addItem({ n: $('aN').value.trim() || 'רהיט', w, d, h, e: Math.max(0, +$('aE').value || 0), c: $('aC').value, s: $('aS').value });
});

/* ---------- IKEA catalog ---------- */
let qCat = '', shown = 0;
const PAGE = 30;
const usedCats = CATALOG.categories.filter(c => CATALOG.products.some(p => p.cat === c.id));
$('qCats').innerHTML = [['', 'הכל'], ...usedCats.map(c => [c.id, c.name])]
  .map(([id, n]) => `<button class="chip" type="button" data-c="${id}" aria-pressed="${id === qCat}">${esc(n)}</button>`).join('');
$('qCats').hidden = !usedCats.length;
$('qCats').addEventListener('click', e => {
  const b = e.target.closest('.chip'); if (!b) return; qCat = b.dataset.c;
  $('qCats').querySelectorAll('.chip').forEach(c => c.setAttribute('aria-pressed', c === b)); renderCatalog();
});
$('qText').addEventListener('input', () => renderCatalog());
function renderCatalog(keepShown) {
  if (!CATALOG.products.length) {
    $('qCount').textContent = '';
    $('results').innerHTML = '<li class="empty">הקטלוג עדיין ריק: המוצרים יתווספו אחרי בדיקה מול אתר איקאה. בינתיים אפשר להוסיף מוצר בטופס שלמטה.</li>';
    $('qText').disabled = true; return;
  }
  const q = $('qText').value.trim().toLowerCase();
  if (!keepShown) shown = PAGE;
  const list = CATALOG.products.filter(p => (!qCat || p.cat === qCat) &&
    (!q || (p.series + ' ' + p.desc + ' ' + (CAT_BY_ID[p.cat]?.name || '')).toLowerCase().includes(q)));
  $('qCount').textContent = list.length ? `${list.length} מוצרים` : 'לא נמצאו מוצרים. נסה מילה אחרת או קטגוריה אחרת.';
  const more = list.length - shown;
  $('results').innerHTML = list.slice(0, shown).map(p => `<li>
    <span class="sw" style="background:${p.color}"></span>
    <span class="nm">${esc(p.series)}</span><span class="pr">${shekel(p.price)}</span>
    <span class="ds">${esc(p.desc)} · <span dir="ltr">${p.w}×${p.d}×${p.h}</span> ס"מ</span>
    <span class="act"><button class="btn pri" type="button" data-add="${esc(p.id)}">הוסף לדירה</button>
    <a href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">לדף המוצר באיקאה</a></span></li>`).join('') +
    (more > 0 ? `<li class="moreRow"><button class="btn" type="button" id="bMore">הצג עוד ${Math.min(more, PAGE)} מתוך ${more}</button></li>` : '');
}
$('results').addEventListener('click', e => { if (e.target.id === 'bMore') { shown += PAGE; renderCatalog(true); } });
$('results').addEventListener('click', e => {
  const b = e.target.closest('[data-add]'); if (!b) return; const p = PROD_BY_ID[b.dataset.add]; if (!p) return;
  addItem({ n: `${p.series} ${p.desc}`.slice(0, 40), w: p.w, d: p.d, h: p.h, c: p.color, s: CAT_BY_ID[p.cat]?.shape || 'box', u: p.url, p: p.price, pid: p.id });
});

// product not in the catalog: paste a link, fill in the rest by hand
$('iU').addEventListener('change', () => {
  const m = $('iU').value.match(/\/p\/([a-z0-9-]+?)-(?:s|)\d{8}\/?/i); // product slug starts with the series name
  if (m && !$('iN').value) $('iN').value = m[1].split('-')[0].toUpperCase();
});
$('addIkea').addEventListener('submit', e => {
  e.preventDefault();
  const u = $('iU').value.trim();
  if (!IKEA_URL.test(u)) { msg('הקישור צריך להיות לדף מוצר באתר איקאה (ikea.com).', $('iMsg')); $('iU').focus(); return; }
  const w = +$('iW').value, d = +$('iD').value, h = +$('iH').value; if (!(w > 0 && d > 0 && h > 0)) return;
  addItem({ n: $('iN').value.trim() || 'מוצר איקאה', w, d, h, c: $('iC').value, s: $('iS').value, u, p: +$('iP').value || 0 });
  $('addIkea').reset(); $('iS').value = 'sofa'; $('iC').value = '#d9d4cb';
});

/* ---------- share + costs ---------- */
function renderCosts() {
  const groups = new Map();
  items.filter(i => i.u).forEach(i => {
    const key = i.pid || i.u; const g = groups.get(key) || { n: i.n, u: i.u, p: i.p || 0, q: 0 }; g.q++; groups.set(key, g);
  });
  const rows = [...groups.values()], total = rows.reduce((s, g) => s + g.p * g.q, 0), noPrice = rows.some(g => !g.p);
  $('costTotal').textContent = rows.length ? `סה"כ ${shekel(total)}` : '';
  $('shop').innerHTML = rows.length ? rows.map(g => `<li><span>${esc(g.n)}</span>
    <p class="q">${g.q} × ${g.p ? shekel(g.p) : 'מחיר לא ידוע'}</p><span class="sum">${g.p ? shekel(g.p * g.q) : '—'}</span>
    <a href="${esc(g.u)}" target="_blank" rel="noopener noreferrer">לדף המוצר</a></li>`).join('') + (noPrice ? '<li class="note">למוצרים בלי מחיר אין סכום בסיכום.</li>' : '')
    : '<li class="note">עוד אין בדירה מוצרי איקאה. מוסיפים אותם בלשונית "איקאה".</li>';
}
const shareLink = () => location.origin + location.pathname + '#s=' + LZString.compressToEncodedURIComponent(JSON.stringify(strip()));
$('bShare').onclick = async () => {
  const url = shareLink();
  $('shareBox').hidden = false; $('shareUrl').value = url;
  if (navigator.share && isPhone()) {
    try { await navigator.share({ title: 'הסידור שלי בדירה', url }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(url); msg('הקישור הועתק. אפשר להדביק אותו בוואטסאפ.'); }
  catch (e) { $('shareUrl').select(); msg('סמן את הקישור בתיבה והעתק אותו.'); }
};
$('shareUrl').addEventListener('focus', () => $('shareUrl').select());

function readSharedHash() {
  const m = location.hash.match(/^#s=(.+)$/); if (!m) return;
  let a;
  try { a = JSON.parse(LZString.decompressFromEncodedURIComponent(m[1]) || 'null'); } catch (e) { a = null; }
  if (!Array.isArray(a) || !a.length) { msg('הקישור ששותף לא תקין. אולי הוא נחתך בהעתקה.'); history.replaceState(null, '', location.pathname); return; }
  if (!shared) shared = strip();
  items = norm(a); sel = null; hist = []; $('sharedBar').hidden = false; draw();
}
function endShared(keep) {
  if (!shared) return;
  if (!keep) items = norm(shared);
  shared = null; hist = []; sel = null; $('sharedBar').hidden = true;
  history.replaceState(null, '', location.pathname + location.search);
  draw(); save(); msg(keep ? 'הסידור נשמר אצלך' : 'חזרת לסידור שלך');
}
$('bKeep').onclick = () => endShared(true);
$('bDrop').onclick = () => endShared(false);
addEventListener('hashchange', readSharedHash);

$('bReset').onclick = () => { $('resetAsk').hidden = false; };
$('bResetNo').onclick = () => { $('resetAsk').hidden = true; };
$('bResetYes').onclick = () => { snap(); items = norm(DEF); sel = null; $('resetAsk').hidden = true; draw(); save(); msg('חזרנו למצב ההתחלתי'); };
$('bCopy').onclick = async () => {
  const code = JSON.stringify(strip()); $('code').value = code;
  try { await navigator.clipboard.writeText(code); msg('הקוד הועתק.'); } catch (e) { $('code').select(); msg('סמן את הקוד בתיבה והעתק אותו ידנית.'); }
};
$('bLoad').onclick = () => {
  try { const a = JSON.parse($('code').value.trim()); if (!Array.isArray(a) || !a.length) throw 0; snap(); items = norm(a); sel = null; draw(); save(); msg('הסידור נטען'); }
  catch (e) { msg('הקוד לא תקין. בדוק שהעתקת את כולו.'); }
};
const tog = (b, v) => { b.classList.toggle('on', v); b.setAttribute('aria-pressed', v); };
$('tCut').onclick = () => { cut = !cut; tog($('tCut'), cut); buildWalls(); };
$('tNames').onclick = () => { showNames = !showNames; tog($('tNames'), showNames); draw(); };
$('disc').textContent = 'האפליקציה לא קשורה לאיקאה. מידות ומחירים נכונים לתאריך הבדיקה' +
  (CATALOG.checked ? ` (${CATALOG.checked.split('-').reverse().join('.')}).` : '.');

/* ---------- camera presets ---------- */
const V = { over: [[373, 780, 560], [373, 0, -311]], top: [[373, 1250, -310], [373, 0, -311]], door: [[215, 160, -35], [215, 110, -600]], bed: [[520, 165, -245], [650, 100, -560]] };
function go(name) {
  const [p, t] = V[name]; cam.position.set(...p); ctl.target.set(...t);
  if (name === 'over' || name === 'top') { // narrow screens: step back so the whole apartment fits
    const k = Math.min(2.2, Math.max(1, 1.12 / cam.aspect));
    cam.position.sub(ctl.target).multiplyScalar(k).add(ctl.target);
  }
  ctl.update();
}
$('vOver').onclick = () => go('over'); $('vTop').onclick = () => go('top'); $('vDoor').onclick = () => go('door'); $('vBed').onclick = () => go('bed');

/* ---------- picking & dragging (mouse and touch) ---------- */
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3();
let drag = null, down = null;
const el = renderer.domElement;
function setNdc(e) { const r = el.getBoundingClientRect(); ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); ray.setFromCamera(ndc, cam); }
el.addEventListener('pointerdown', e => {
  if (e.button !== 0 || !e.isPrimary) return; setNdc(e); down = { x: e.clientX, y: e.clientY }; const h = ray.intersectObjects(pick, false)[0];
  if (!h) return;
  const it = get(h.object.userData.id); if (!it) return;
  if (sel !== it.id) { sel = it.id; draw(); }
  if (!it.k && ray.ray.intersectPlane(plane, hit)) {
    drag = { it, ox: hit.x - it.x, oy: -hit.z - it.y, moved: false, pid: e.pointerId };
    ctl.enabled = false; el.setPointerCapture(e.pointerId); e.stopImmediatePropagation();
  }
}, true);
el.addEventListener('pointermove', e => {
  if (!drag || e.pointerId !== drag.pid) return; setNdc(e); if (!ray.ray.intersectPlane(plane, hit)) return;
  if (!drag.moved) { snap(); drag.moved = true; }
  const it = drag.it;
  it.x = Math.round(Math.max(-20, Math.min(767, hit.x - drag.ox))); it.y = Math.round(Math.max(-20, Math.min(643, -hit.z - drag.oy)));
  gmap[it.id].position.set(it.x, it.e, -it.y);
  $('eX').value = it.x; $('eY').value = it.y;
});
const endDrag = e => {
  if (drag) { if (e.pointerId !== drag.pid) return; if (drag.moved) save(); drag = null; ctl.enabled = true; down = null; return; }
  if (down && e.type === 'pointerup' && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6) {
    setNdc(e); if (!ray.intersectObjects(pick, false).length && sel) { sel = null; draw(); }
  }
  down = null;
};
el.addEventListener('pointerup', endDrag); el.addEventListener('pointercancel', endDrag);
addEventListener('keydown', e => {
  if (e.target.closest('input,textarea,select')) return;
  if ((e.key === 'Delete' || e.key === 'Backspace') && sel) $('bDel').click();
  if ((e.key === 'r' || e.key === 'ר') && sel) $('bRot').click();
  if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ' && !e.shiftKey) { e.preventDefault(); $('bUndo').click(); }
  if (e.key === 'Escape' && sel) { sel = null; draw(); }
});
const coarse = matchMedia('(pointer: coarse)').matches;
$('hintTxt').textContent = coarse
  ? 'גרור רהיט כדי להזיז · גרירה ברקע מסובבת · צביטה לזום'
  : 'גרירת רהיט מזיזה אותו · גרירה ברקע מסובבת · גלגלת לזום · קליק ימני להזזת המבט';

/* ---------- size & loop ---------- */
let first = true;
new ResizeObserver(() => {
  const w = view.clientWidth, h = view.clientHeight; if (!w || !h) return;
  renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix();
  if (first) { first = false; go('over'); }
}).observe(view);
renderer.setAnimationLoop(() => { ctl.update(); renderer.render(scene, cam); });

buildDecor(); buildWalls(); renderCatalog(); draw();
readSharedHash();
(document.fonts ? document.fonts.load('700 40px Assistant').then(() => document.fonts.ready) : Promise.resolve())
  .then(() => { buildDecor(); draw(); }).catch(() => {});

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
window.__app = { get items() { return items; }, get sel() { return sel; }, get gmap() { return gmap; }, cam, ctl }; // used by the automated tests
