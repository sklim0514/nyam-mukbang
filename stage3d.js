/* 냠냠 먹방 스튜디오 — 3D 무대
   방, 식탁, 주인공, 음식을 three.js 로 그린다. index.html 의 버튼과 글자는 그대로 위에 얹힌다.
   이 파일이나 three.js 를 못 불러오면(WebGL 이 없는 기기 등) 게임은 예전 2D 그림으로 그대로 돌아간다. */
import * as T from 'https://cdnjs.cloudflare.com/ajax/libs/three.js/0.160.0/three.module.min.js';

const PI = Math.PI, TAU = PI * 2;
const v3 = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = t => t < .5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
function rng(a){ return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// index.html 과 같은 순서의 꾸미기 색
const SKINS = ['#FFE0C4', '#F8CBA0', '#E0A877', '#A96F47'];
const HAIRC = ['#2B2140', '#6B4226', '#F2C14E', '#FF8FB3', '#5AA9E6', '#9B6BD6'];
const SHIRTS = ['#FF5A4F', '#FFC531', '#4FC38A', '#4D9DE0', '#B56BE0', '#FF8FB3'];
const MALA_COL = ['#EBD9B4', '#E9A24E', '#D2481F', '#A81F14'];

/* ================= 재료: 무늬, 겉면, 모양 ================= */
function tex(w, h, draw, o = {}){
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c);
  t.colorSpace = o.data ? T.NoColorSpace : T.SRGBColorSpace;
  t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 4;
  if (o.repeat) t.repeat.set(o.repeat[0], o.repeat[1]);
  return t;
}
const TX = {}, MT = {}, GE = {};
const texOf = (k, make) => TX[k] || (TX[k] = make());
const geoOf = (k, make) => { if (!GE[k]) { GE[k] = make(); GE[k].userData.keep = true; } return GE[k]; };
const std = (k, o) => MT[k] || (MT[k] = new T.MeshStandardMaterial(o));
const phy = (k, o) => MT[k] || (MT[k] = new T.MeshPhysicalMaterial(o));
const own = m => { m.userData.own = true; return m; };   // 물건 하나만 쓰는 겉면: 치울 때 같이 지운다

const clothTex = () => texOf('cloth', () => tex(256, 256, (g, w, h) => {
  g.fillStyle = '#FFF6EF'; g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(214,44,36,.62)'; g.fillRect(0, 0, w / 2, h); g.fillRect(0, 0, w, h / 2);
  for (let i = 0; i < w; i += 2) { g.fillStyle = i % 4 ? 'rgba(0,0,0,.035)' : 'rgba(255,255,255,.05)'; g.fillRect(i, 0, 1, h); g.fillRect(0, i, w, 1); }
}));
const woodTex = () => texOf('wood', () => tex(512, 512, (g, w, h) => {
  g.fillStyle = '#B98450'; g.fillRect(0, 0, w, h);
  const r = rng(7);
  for (let i = 0; i < 300; i++) {
    const y = r() * h, x = r() * w - 100, l = 120 + r() * 420;
    g.strokeStyle = `rgba(${r() < .55 ? '84,48,18' : '240,196,140'},${(0.05 + r() * 0.14).toFixed(3)})`; g.lineWidth = 1 + r() * 3;
    g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + l * .3, y + (r() - .5) * 10, x + l * .6, y + (r() - .5) * 10, x + l, y + (r() - .5) * 6); g.stroke();
  }
}));
const bumpTex = () => texOf('bump', () => tex(256, 256, (g, w, h) => {
  g.fillStyle = '#808080'; g.fillRect(0, 0, w, h);
  const r = rng(3);
  for (let i = 0; i < 2600; i++) { const c = Math.floor(r() * 255); g.fillStyle = `rgba(${c},${c},${c},.55)`; g.beginPath(); g.arc(r() * w, r() * h, 1 + r() * 5, 0, TAU); g.fill(); }
}, { data: true }));
const steamTex = () => texOf('steam', () => tex(64, 64, g => {
  const gr = g.createRadialGradient(32, 32, 2, 32, 32, 30); gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
}));

function mesh(geo, mat, o = {}){
  const m = new T.Mesh(geo, mat);
  if (o.order) m.rotation.order = o.order;
  if (o.p) m.position.set(o.p[0], o.p[1], o.p[2]);
  if (o.r) m.rotation.set(o.r[0], o.r[1], o.r[2]);
  if (o.s != null) { if (typeof o.s === 'number') m.scale.setScalar(o.s); else m.scale.set(o.s[0], o.s[1], o.s[2]); }
  m.castShadow = o.cast !== false; m.receiveShadow = o.recv !== false;
  return m;
}
function grp(...kids){ const g = new T.Group(); kids.forEach(k => k && g.add(k)); return g; }
const lathe = (pts, seg = 40) => new T.LatheGeometry(pts.map(p => new T.Vector2(p[0], p[1])), seg);
const sph = () => geoOf('sph', () => new T.SphereGeometry(1, 24, 16));
const disc = () => geoOf('disc', () => new T.CircleGeometry(1, 44));
// 두 점 사이를 잇는 둥근 막대
function rod(a, b, r, mat){
  const d = v3().subVectors(b, a), len = d.length();
  const m = mesh(new T.CapsuleGeometry(r, Math.max(.001, len), 6, 14), mat);
  m.position.copy(a).addScaledVector(d, .5);
  m.quaternion.setFromUnitVectors(v3(0, 1, 0), d.normalize());
  return m;
}
// 울퉁불퉁한 덩어리 (튀김옷). drum 이면 한쪽이 가늘어지는 닭다리 모양
function lumpGeo(key, seed, amp, drum){
  return geoOf(key, () => {
    const g = new T.SphereGeometry(1, 32, 24), a = g.attributes.position, p = v3(), r = rng(seed), o = [r() * 9, r() * 9, r() * 9];
    for (let i = 0; i < a.count; i++) {
      p.fromBufferAttribute(a, i);
      const n = Math.sin(p.x * 3.1 + o[0]) * Math.sin(p.y * 3.3 + o[1]) * Math.sin(p.z * 2.9 + o[2]) * amp
        + Math.sin(p.x * 8 + o[1]) * Math.sin(p.y * 7.5 + o[2]) * Math.sin(p.z * 8.4 + o[0]) * amp * .5
        + Math.sin(p.x * 17 + o[2]) * Math.sin(p.y * 16 + o[0]) * Math.sin(p.z * 18 + o[1]) * amp * .22;
      p.multiplyScalar(1 + n);
      if (drum) { const k = 1 - .42 * (p.x + 1) / 2; p.y *= k; p.z *= k; }
      a.setXYZ(i, p.x, p.y, p.z);
    }
    g.computeVertexNormals(); return g;
  });
}
function dispose(obj){
  obj.traverse(o => {
    if (o.geometry && !o.geometry.userData.keep) o.geometry.dispose();
    const m = o.material; if (m && m.userData && m.userData.own) { if (m.map && m.map.userData.own) m.map.dispose(); m.dispose(); }
  });
}

/* ================= 그릇 ================= */
const ceramic = () => phy('ceramic', { color: 0xF6F3EC, roughness: .22, clearcoat: .7, clearcoatRoughness: .14, side: T.DoubleSide });
const plateGeo = () => geoOf('plate', () => lathe([[0, 0], [.25, 0], [.29, .012], [.41, .052], [.435, .066], [.425, .073], [.29, .031], [0, .024]], 52));
function plate(sx = 1, sz = 1){ const m = mesh(plateGeo(), ceramic()); m.scale.set(sx, 1, sz); return m; }
const bowlGeo = (key, R, H) => geoOf(key, () => lathe([[0, 0], [R * .5, 0], [R * .52, .02], [R * .8, H * .5], [R * .96, H * .86], [R, H], [R - .025, H + .004], [R * .9, H * .84], [R * .74, H * .5], [R * .46, .05], [0, .04]], 52));
function innerR(R, H, y){
  const p = [[R * .46, .05], [R * .74, H * .5], [R * .9, H * .84], [R - .025, H]];
  for (let i = 1; i < p.length; i++) if (y <= p[i][1]) return lerp(p[i - 1][0], p[i][0], clamp((y - p[i - 1][1]) / (p[i][1] - p[i - 1][1]), 0, 1));
  return R - .025;
}
const liquid = mat => mesh(disc(), mat, { r: [-PI / 2, 0, 0], cast: false });
// 모락모락 김
function addSteam(g, y, spread){
  const list = [];
  for (let i = 0; i < 7; i++) {
    const s = new T.Sprite(own(new T.SpriteMaterial({ map: steamTex(), transparent: true, opacity: 0, depthWrite: false, toneMapped: false })));
    s.userData = { ph: i / 7, x: (Math.random() - .5) * spread, z: (Math.random() - .5) * spread };
    g.add(s); list.push(s);
  }
  g.userData.tick = (t, off) => list.forEach(s => {
    s.visible = !off; if (off) return;   // 손에 들고 있을 때는 접시에서 김이 나지 않는다
    const u = s.userData, k = (t * .00033 + u.ph) % 1;
    s.position.set(u.x + Math.sin(k * 6 + u.ph * 9) * .05, y + k * .55, u.z);
    const sc = .13 + k * .24; s.scale.set(sc, sc * 1.25, 1); s.material.opacity = Math.sin(k * PI) * .8;
  });
}

/* ================= 음식 ================= */
/* ---- 피자 ---- */
const PIZZA_TOP = { pepperoni: 0xB3261E, cheese: 0xFFF1B0, bulgogi: 0x7A4226, sweet: 0xF29F3D, potato: 0xF3E2A0 };
function pizzaSlice(variant, i){
  const N = 6, gap = .03, a0 = i * TAU / N + gap / 2, a1 = (i + 1) * TAU / N - gap / 2, mid = (a0 + a1) / 2;
  const wedge = (key, r, depth, bevel) => geoOf(key + i, () => {
    const s = new T.Shape(); s.moveTo(0, 0); s.absarc(0, 0, r, a0, a1, false); s.lineTo(0, 0);
    const e = new T.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 10 });
    e.rotateX(-PI / 2); return e;
  });
  const g = new T.Group();
  g.add(mesh(wedge('pzD', .385, .02, .008), std('pzDough', { color: 0xE2B272, roughness: .85 })));
  g.add(mesh(wedge('pzC', .335, .012, .004), std('pzCheese', { color: 0xFFC53D, roughness: .42, bumpMap: bumpTex(), bumpScale: .6 }), { p: [0, .024, 0] }));
  // 도톰한 빵 끝
  const pts = []; for (let k = 0; k <= 8; k++) { const a = lerp(a0 + .02, a1 - .02, k / 8); pts.push(v3(Math.cos(a) * .37, .03, -Math.sin(a) * .37)); }
  const crustM = std('pzCrust', { color: 0xD6964A, roughness: .7, bumpMap: bumpTex(), bumpScale: .5 });
  g.add(mesh(geoOf('pzR' + i, () => new T.TubeGeometry(new T.CatmullRomCurve3(pts), 14, .032, 8)), crustM));
  g.add(mesh(sph(), crustM, { p: pts[0].toArray(), s: .032 })); g.add(mesh(sph(), crustM, { p: pts[8].toArray(), s: .032 }));
  // 토핑
  const topM = std('pzTop' + variant, { color: PIZZA_TOP[variant] || PIZZA_TOP.pepperoni, roughness: .45 });
  const topG = geoOf('pzPep', () => new T.CylinderGeometry(.046, .05, .012, 18));
  [[.5, .14], [.25, .25], [.75, .24]].forEach(([k, r]) => { const a = lerp(a0, a1, k); g.add(mesh(topG, topM, { p: [Math.cos(a) * r, .046, -Math.sin(a) * r], r: [0, a, 0] })); });
  // 칼집이 보이게 조금씩 벌려 놓는다
  g.position.set(Math.cos(mid) * .012, 0, -Math.sin(mid) * .012);
  g.userData.mid = mid;
  return g;
}
function mkPizza(it){
  const g = new T.Group();
  g.add(mesh(geoOf('board', () => new T.CylinderGeometry(.45, .44, .03, 52)), std('board', { map: woodTex(), color: 0xE8C9A0, roughness: .7 }), { p: [0, .015, 0] }));
  const parts = [];
  for (let i = 0; i < 6; i++) { const s = pizzaSlice(it.variant, i); s.position.y = .03; parts.push(s); g.add(s); }
  g.userData.setBites = b => parts.forEach((s, i) => { s.visible = i < b; });
  g.userData.top = .16;
  return g;
}

/* ---- 떡볶이 ---- */
const cakeMat = jj => phy(jj ? 'cakeJ' : 'cakeT', { color: jj ? 0x7A4A28 : 0xEE5A30, roughness: .3, clearcoat: .9, clearcoatRoughness: .1 });
const cakeGeo = () => geoOf('cake', () => new T.CapsuleGeometry(.042, .15, 5, 14));
function mkTteok(it, o){
  const g = new T.Group(), R = .42, H = .17, jj = it.variant === 'jjajang';
  g.add(mesh(bowlGeo('bowlT', R, H), ceramic()));
  const sauce = liquid(phy(jj ? 'sauceJ' : 'sauceT', { color: jj ? 0x3A2212 : 0xC22A14, roughness: .2, clearcoat: 1, clearcoatRoughness: .06 }));
  g.add(sauce);
  const r = rng(11), parts = [];
  const put = (m, dy) => { const a = r() * TAU, d = Math.sqrt(r()); m.userData.u = [Math.cos(a) * d, Math.sin(a) * d]; m.userData.dy = dy; parts.push(m); g.add(m); };
  const fishG = geoOf('fish', () => {
    const s = new T.Shape(); s.moveTo(-.07, -.05); s.lineTo(.08, -.04); s.lineTo(-.01, .08); s.closePath();
    const e = new T.ExtrudeGeometry(s, { depth: .012, bevelEnabled: true, bevelThickness: .004, bevelSize: .004, bevelSegments: 1 }); e.rotateX(-PI / 2); return e;
  });
  const fishM = phy(jj ? 'fishJ' : 'fishT', { color: jj ? 0x8A5A34 : 0xE8853E, roughness: .35, clearcoat: .8 });
  const paM = std('pa', { color: 0x6DBE45, roughness: .5 }), paG = geoOf('paS', () => new T.CylinderGeometry(.022, .022, .014, 10));
  for (let i = 0; i < 14; i++) {
    if (i % 4 === 3) put(mesh(fishG, fishM, { r: [r() * .5 - .25, r() * TAU, r() * .4 - .2] }), .03 + r() * .02);
    else put(mesh(cakeGeo(), cakeMat(jj), { r: [r() * .5 - .25, r() * TAU, PI / 2 + r() * .3 - .15] }), .012 + r() * .03);
  }
  for (let i = 0; i < 7; i++) put(mesh(paG, paM, { r: [r() * .6, r() * TAU, r() * .6] }), .045 + r() * .02);
  // 삶은 달걀 반쪽
  const egg = grp(mesh(sph(), std('eggW', { color: 0xFFFCF2, roughness: .35 }), { s: [.066, .045, .085] }), mesh(sph(), std('eggY', { color: 0xF6A51C, roughness: .5 }), { s: [.038, .02, .042], p: [0, .034, 0] }));
  egg.rotation.y = .6; egg.userData.u = [.45, -.35]; egg.userData.dy = .03; g.add(egg);
  let cheese = null;
  if (it.variant === 'cheese') { cheese = mesh(lumpGeo('melt', 5, .12), phy('melt', { color: 0xFFDD66, roughness: .3, clearcoat: .5 }), { s: [.24, .03, .24] }); g.add(cheese); }
  g.userData.setBites = (b, max) => {
    const k = b / max, lv = lerp(.06, .118, k), rr = innerR(R, H, lv);
    sauce.position.y = lv; sauce.scale.set(rr, rr, 1);
    const n = Math.ceil(parts.length * k);
    parts.forEach((m, i) => { m.visible = i < n; m.position.set(m.userData.u[0] * (rr - .07), lv + m.userData.dy, m.userData.u[1] * (rr - .07)); });
    egg.visible = b > 1; egg.position.set(egg.userData.u[0] * (rr - .04), lv + .03, egg.userData.u[1] * (rr - .04));
    if (cheese) { cheese.visible = b > 0; cheese.position.y = lv + .05; cheese.scale.set(.1 + .14 * k, .03, .1 + .14 * k); }
  };
  g.userData.top = .25;
  return g;
}

/* ---- 라면 ---- */
function mkRamen(it, o){
  const g = new T.Group(), tops = it.tops || [];
  const potM = std('pot', { color: 0xE6B43A, metalness: .9, roughness: .3, side: T.DoubleSide });
  g.add(mesh(geoOf('pot', () => lathe([[0, 0], [.29, 0], [.325, .022], [.345, .245], [.362, .255], [.34, .262], [.325, .24], [.305, .035], [0, .03]], 52)), potM));
  [-1, 1].forEach(s => g.add(mesh(geoOf('handle', () => new T.TorusGeometry(.062, .013, 8, 18, PI)), potM, { order: 'YXZ', p: [s * .355, .215, 0], r: [PI / 2, s * PI / 2, 0] })));
  const broth = liquid(phy('brothR', { color: 0xC64616, roughness: .12, clearcoat: 1, clearcoatRoughness: .04 })); g.add(broth);
  const r = rng(5), nood = [], float = [];
  const nM = std('noodle', { color: 0xF3D56E, roughness: .5 });
  for (let i = 0; i < 14; i++) {
    const pts = []; let a = r() * TAU, x = (r() - .5) * .3, z = (r() - .5) * .3;
    for (let j = 0; j < 9; j++) {
      const d = Math.hypot(x, z);
      if (d > .21) a = Math.atan2(-z, -x) + (r() - .5);
      pts.push(v3(x, .012 + .04 * Math.max(0, 1 - d / .25) + Math.sin(j * 1.7 + i) * .008, z));
      a += (r() - .5) * 2.2; x += Math.cos(a) * .075; z += Math.sin(a) * .075;
    }
    const m = mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 44, .013, 6), nM); nood.push(m); g.add(m);
  }
  const oilM = std('oil', { color: 0xFF8A2E, roughness: .1, transparent: true, opacity: .7 });
  for (let i = 0; i < 7; i++) { const a = r() * TAU, d = .2 + r() * .09; const m = mesh(disc(), oilM, { r: [-PI / 2, 0, 0], p: [Math.cos(a) * d, .002, Math.sin(a) * d], s: .012 + r() * .014, cast: false }); float.push(m); g.add(m); }
  let egg = null, cheese = null; const pa = [];
  if (tops.includes('egg')) { egg = grp(mesh(sph(), std('eggW', { color: 0xFFFCF2, roughness: .35 }), { s: [.085, .03, .075] }), mesh(sph(), std('eggY', { color: 0xF6A51C, roughness: .4 }), { s: [.04, .03, .04], p: [0, .016, 0] })); egg.position.set(.1, 0, .06); g.add(egg); }
  if (tops.includes('cheese')) { cheese = mesh(geoOf('slice', () => new T.BoxGeometry(.15, .008, .15)), std('cheeseS', { color: 0xFFC93A, roughness: .4 }), { p: [-.08, 0, -.07], r: [0, .5, 0] }); g.add(cheese); }
  if (tops.includes('pa')) for (let i = 0; i < 9; i++) { const a = r() * TAU, d = r() * .2; const m = mesh(geoOf('paR', () => new T.TorusGeometry(.016, .007, 6, 12)), std('pa', { color: 0x6DBE45, roughness: .5 }), { r: [PI / 2 + r() * .5, 0, r() * .5], p: [Math.cos(a) * d, 0, Math.sin(a) * d] }); m.userData.dy = .03 + .035 * Math.max(0, 1 - d / .25); pa.push(m); g.add(m); }
  g.userData.setBites = (b, max) => {
    const k = b / max, lv = lerp(.1, .205, k), rr = lerp(.31, .327, k);
    broth.position.y = lv; broth.scale.set(rr, rr, 1);
    const n = Math.ceil(nood.length * k);
    nood.forEach((m, i) => { m.visible = i < n; m.position.y = lv; });
    float.forEach(m => { m.position.y = lv + .003; });
    if (egg) { egg.visible = b > 1; egg.position.y = lv + .035 * k + .01; }
    if (cheese) { cheese.visible = b > 2; cheese.position.y = lv + .05 * k + .01; }
    pa.forEach((m, i) => { m.visible = i < Math.ceil(pa.length * k); m.position.y = lv + m.userData.dy * k + .008; });
  };
  g.userData.top = .32;
  return g;
}

/* ---- 마라탕 ---- */
function malaPiece(k){
  switch (k) {
    case 'beef': return mesh(geoOf('beef', () => {
      const p = new T.PlaneGeometry(.17, .1, 10, 4), a = p.attributes.position;
      for (let i = 0; i < a.count; i++) a.setZ(i, Math.sin(a.getX(i) * 40) * .012 + Math.cos(a.getY(i) * 50) * .008);
      p.computeVertexNormals(); p.rotateX(-PI / 2); return p;
    }), std('beef', { color: 0x9A5A3E, roughness: .6, side: T.DoubleSide }));
    case 'bok': return grp(mesh(sph(), std('bokW', { color: 0xEAF2D8, roughness: .4 }), { s: [.03, .02, .06], p: [0, 0, .04] }), mesh(sph(), std('bokG', { color: 0x4FA548, roughness: .5 }), { s: [.055, .014, .075], p: [0, .004, -.04] }));
    case 'mush': return grp(mesh(geoOf('mcap', () => new T.SphereGeometry(.055, 18, 9, 0, TAU, 0, PI / 2)), std('mushC', { color: 0x8A5B38, roughness: .6, side: T.DoubleSide }), { p: [0, .02, 0] }), mesh(geoOf('mstem', () => new T.CylinderGeometry(.018, .022, .05, 12)), std('mushS', { color: 0xEADFC8, roughness: .7 })));
    case 'bunmo': return mesh(geoOf('bunmo', () => new T.CapsuleGeometry(.024, .13, 5, 14)), phy('bunmo', { color: 0xF4EEDF, roughness: .15, clearcoat: 1 }), { r: [0, 0, PI / 2] });
    case 'shrimp': return grp(mesh(geoOf('shrimp', () => new T.TorusGeometry(.045, .024, 10, 18, PI * 1.3)), std('shrimp', { color: 0xFF8A5A, roughness: .4 }), { r: [-PI / 2, 0, 0] }), mesh(geoOf('stail', () => new T.ConeGeometry(.024, .05, 8)), std('shrimpT', { color: 0xF2603A, roughness: .5 }), { p: [.05, 0, .01], r: [PI / 2, 0, 0] }));
    case 'sausage': return mesh(geoOf('ssg', () => new T.CapsuleGeometry(.028, .07, 5, 12)), phy('ssg', { color: 0xD9503A, roughness: .3, clearcoat: .6 }), { r: [0, 0, PI / 2] });
    case 'tofu': return mesh(geoOf('tofu', () => new T.BoxGeometry(.075, .06, .075)), std('tofu', { color: 0xE8C56C, roughness: .8 }));
    default: return mesh(geoOf('wnood', () => new T.TorusGeometry(.04, .014, 8, 16, PI * 1.6)), std('wnood', { color: 0xE6DCC6, roughness: .4 }), { r: [-PI / 2, 0, 0] });
  }
}
function mkMala(it, o){
  const g = new T.Group(), R = .44, H = .23, lvl = clamp(it.level == null ? 2 : it.level, 0, 3), ings = (it.ings && it.ings.length ? it.ings : ['beef', 'bok', 'mush', 'bunmo', 'shrimp', 'tofu']);
  g.add(mesh(bowlGeo('bowlM', R, H), ceramic()));
  const broth = liquid(phy('brothM' + lvl, { color: MALA_COL[lvl], roughness: .1, clearcoat: 1, clearcoatRoughness: .04 })); g.add(broth);
  const r = rng(23), parts = [], bits = [];
  for (let i = 0; i < 12; i++) {
    const m = malaPiece(ings[i % ings.length]), ring = i < 5 ? .38 : .82, a = (i < 5 ? i / 5 : (i - 5) / 7) * TAU + r() * .5;
    const h = grp(m); h.rotation.set(r() * .5 - .25, r() * TAU, r() * .5 - .25);
    h.userData.u = [Math.cos(a) * ring, Math.sin(a) * ring]; h.userData.dy = .02 + r() * .02; parts.push(h); g.add(h);
  }
  // 위에 뜬 고추기름과 깨, 파
  const oilM = std('oilM', { color: 0xE0401A, roughness: .08, transparent: true, opacity: .75 });
  for (let i = 0; i < 10; i++) { const a = r() * TAU, d = Math.sqrt(r()) * .9; const m = mesh(disc(), lvl ? oilM : std('oil0', { color: 0xFFF2C0, roughness: .1, transparent: true, opacity: .6 }), { r: [-PI / 2, 0, 0], s: .012 + r() * .02, cast: false }); m.userData.u = [Math.cos(a) * d, Math.sin(a) * d]; bits.push(m); g.add(m); }
  for (let i = 0; i < 8; i++) { const a = r() * TAU, d = Math.sqrt(r()) * .85; const m = mesh(geoOf('paS', () => new T.CylinderGeometry(.022, .022, .014, 10)), std('pa', { color: 0x6DBE45, roughness: .5 }), { r: [r() * .6, r() * TAU, r() * .6], s: .7 }); m.userData.u = [Math.cos(a) * d, Math.sin(a) * d]; m.userData.up = .008; bits.push(m); g.add(m); }
  g.userData.setBites = (b, max) => {
    const k = b / max, lv = lerp(.08, .178, k), rr = innerR(R, H, lv);
    broth.position.y = lv; broth.scale.set(rr, rr, 1);
    const n = Math.ceil(parts.length * k);
    parts.forEach((m, i) => { m.visible = i < n; m.position.set(m.userData.u[0] * (rr - .07), lv + m.userData.dy, m.userData.u[1] * (rr - .07)); });
    bits.forEach(m => m.position.set(m.userData.u[0] * (rr - .03), lv + .003 + (m.userData.up || 0), m.userData.u[1] * (rr - .03)));
  };
  g.userData.top = .3;
  return g;
}

/* ---- 치킨 ---- */
function chickMat(v){
  if (v === 'yangnyeom') return phy('chY', { color: 0xB02A18, roughness: .3, clearcoat: 1, clearcoatRoughness: .14, bumpMap: bumpTex(), bumpScale: .5 });
  if (v === 'soy') return phy('chS', { color: 0x70381A, roughness: .28, clearcoat: 1, clearcoatRoughness: .1, bumpMap: bumpTex(), bumpScale: .5 });
  return std('chF', { color: 0xD68A28, roughness: .8, bumpMap: bumpTex(), bumpScale: 3 });
}
function chickPiece(v, i = 0){
  const g = new T.Group(), k = i % 2;
  g.add(mesh(lumpGeo('drum' + k, 21 + k * 8, .19, true), chickMat(v), { s: [.15, .1, .105] }));
  const boneM = std('bone', { color: 0xF3E6D0, roughness: .6 });
  g.add(mesh(geoOf('boneC', () => new T.CylinderGeometry(.016, .018, .09, 10)), boneM, { p: [.16, 0, 0], r: [0, 0, PI / 2] }));
  g.add(mesh(sph(), boneM, { p: [.205, .012, 0], s: .022 })); g.add(mesh(sph(), boneM, { p: [.205, -.012, 0], s: .022 }));
  if (v !== 'fried') {   // 깨
    const r = rng(40 + i), seedM = std('sesame', { color: 0xF7EBCB, roughness: .6 });
    for (let j = 0; j < 9; j++) { const u = r() * 1.3 - .75, ph = r() * 2.2 - 1.1, tp = (1 - .42 * (u + 1) / 2) * 1.07; g.add(mesh(sph(), seedM, { p: [u * .15, Math.cos(ph) * .1 * tp, Math.sin(ph) * .105 * tp], s: [.012, .006, .008], r: [0, r() * 3, 0], cast: false })); }
    if (v === 'soy') for (let j = 0; j < 4; j++) { const u = r() * 1.2 - .7, ph = r() * 1.6 - .8, tp = (1 - .42 * (u + 1) / 2) * 1.08; g.add(mesh(geoOf('paS', () => new T.CylinderGeometry(.022, .022, .014, 10)), std('pa', { color: 0x6DBE45, roughness: .5 }), { p: [u * .15, Math.cos(ph) * .1 * tp, Math.sin(ph) * .105 * tp], s: .55, cast: false })); }
  }
  return g;
}
function mkChicken(it){
  const g = new T.Group(), v = it.variant || 'fried';
  const kraft = std('kraft', { color: 0xC79A5E, roughness: .95, side: T.DoubleSide });
  g.add(mesh(geoOf('cbox', () => { const b = new T.CylinderGeometry(.43, .34, .2, 4, 1, true); b.rotateY(PI / 4); return b; }), kraft, { p: [0, .1, 0] }));
  g.add(mesh(geoOf('cbot', () => new T.PlaneGeometry(.48, .48)), kraft, { p: [0, .004, 0], r: [-PI / 2, 0, 0] }));
  const linerT = texOf('liner', () => { const t = clothTex().clone(); t.repeat.set(10, 1.2); t.needsUpdate = true; return t; });
  g.add(mesh(geoOf('cliner', () => { const b = new T.CylinderGeometry(.425, .335, .225, 4, 1, true); b.rotateY(PI / 4); return b; }), std('liner', { map: linerT, roughness: .9, side: T.DoubleSide }), { p: [0, .1125, 0], cast: false }));
  const lay = [[-.11, .075, -.09, .5, .1], [.12, .075, -.06, 2.6, -.1], [-.1, .075, .11, -.4, .1], [.11, .08, .1, 3.4, 0], [-.03, .17, -.02, 1.2, .25], [.05, .18, .06, 2.2, -.2]], parts = [];
  lay.forEach(([x, y, z, ry, rz], i) => { const p = chickPiece(v, i); p.position.set(x, y, z); p.rotation.set(0, ry, rz); parts.push(p); g.add(p); });
  g.userData.setBites = b => parts.forEach((p, i) => { p.visible = i < b; });
  g.userData.top = .3;
  return g;
}

/* ---- 핫도그 ---- */
const DOG_R = .088, DOG_L = .34, DOG_END = DOG_L / 2 + DOG_R;
const HD_IN = { basic: 0xC9614A, cheese: 0xFFD75E, potato: 0xC9614A };
const dogGeo = () => geoOf('dog', () => {
  const pts = [], n = 10;
  for (let i = 0; i <= n; i++) { const a = -PI / 2 + (i / n) * PI / 2; pts.push([Math.cos(a) * DOG_R, -DOG_L / 2 + Math.sin(a) * DOG_R]); }
  for (let i = 1; i < 16; i++) pts.push([DOG_R, -DOG_L / 2 + (i / 16) * DOG_L]);
  for (let i = 0; i <= n; i++) { const a = (i / n) * PI / 2; pts.push([Math.cos(a) * DOG_R, DOG_L / 2 + Math.sin(a) * DOG_R]); }
  const g = lathe(pts, 30), a = g.attributes.position, p = v3();
  for (let i = 0; i < a.count; i++) {   // 바삭한 튀김옷처럼 울퉁불퉁하게
    p.fromBufferAttribute(a, i);
    const k = 1 + Math.sin(p.x * 60 + p.y * 37) * Math.sin(p.z * 55 - p.y * 41) * .035 + Math.sin(p.y * 19 + p.x * 23) * .02;
    a.setXYZ(i, p.x * k, p.y, p.z * k);
  }
  g.computeVertexNormals(); g.rotateZ(PI / 2); return g;   // 길이 방향이 x, 베어 무는 쪽이 -x
});
function mkHotdog(it){
  const g = new T.Group(), v = it.variant || 'basic', dog = new T.Group();
  g.add(plate(1, .66));
  const lp = new T.Plane(v3(1, 0, 0), 1), wp = new T.Plane(v3(1, 0, 0), 1e3), clip = { clippingPlanes: [wp], clipShadows: true };
  dog.add(mesh(dogGeo(), own(new T.MeshStandardMaterial(Object.assign({ color: 0xD9942E, roughness: .85, bumpMap: bumpTex(), bumpScale: 1.6 }, clip)))));
  dog.add(mesh(geoOf('stick', () => new T.CylinderGeometry(.011, .011, .3, 8)), std('stick', { color: 0xE3C08C, roughness: .7 }), { p: [DOG_END + .12, 0, 0], r: [0, 0, PI / 2] }));
  const zig = (ph, key) => geoOf(key, () => { const pts = []; for (let i = 0; i <= 44; i++) { const x = lerp(-.2, .2, i / 44), z = .052 * Math.sin((x + .2) * 36 + ph); pts.push(v3(x, Math.sqrt(.096 * .096 - z * z) + .004, z)); } return new T.TubeGeometry(new T.CatmullRomCurve3(pts), 90, .012, 7); });
  dog.add(mesh(zig(0, 'zigK'), own(new T.MeshPhysicalMaterial(Object.assign({ color: 0xC8161A, roughness: .2, clearcoat: 1 }, clip))), { cast: false }));
  dog.add(mesh(zig(PI, 'zigM'), own(new T.MeshPhysicalMaterial(Object.assign({ color: 0xF2B90F, roughness: .25, clearcoat: 1 }, clip))), { cast: false }));
  if (v === 'potato') {
    const r = rng(9), pm = own(new T.MeshStandardMaterial(Object.assign({ color: 0xF0D386, roughness: .8 }, clip))), cube = geoOf('pcube', () => new T.BoxGeometry(.036, .036, .036));
    for (let i = 0; i < 34; i++) { const x = lerp(-.23, .2, r()), ph = r() * TAU; dog.add(mesh(cube, pm, { p: [x, Math.cos(ph) * (DOG_R + .012), Math.sin(ph) * (DOG_R + .012)], r: [r() * 3, r() * 3, r() * 3] })); }
  }
  // 베어 문 자리
  const cut = grp(
    mesh(disc(), std('dogBread', { color: 0xF4DDA6, roughness: .9 }), { r: [0, -PI / 2, 0], s: DOG_R * .97 }),
    mesh(disc(), std('dogIn' + v, { color: HD_IN[v] || HD_IN.basic, roughness: .45 }), { r: [0, -PI / 2, 0], p: [-.002, 0, 0], s: v === 'cheese' ? .058 : .047 })
  );
  if (v === 'cheese') cut.add(mesh(sph(), phy('melt', { color: 0xFFDD66, roughness: .3, clearcoat: .5 }), { p: [-.012, -.03, 0], s: [.02, .045, .04] }));
  dog.add(cut);
  dog.position.set(-.1, .03 + DOG_R + .012, 0); dog.rotation.y = -.42;
  g.add(dog);
  g.userData.setBites = (b, max) => {
    const full = b >= max, cx = lerp(.2, -DOG_END, b / max);
    lp.constant = full ? 1 : -cx; cut.visible = !full; cut.position.x = cx;
  };
  g.userData.sync = () => { dog.updateWorldMatrix(true, false); wp.copy(lp).applyMatrix4(dog.matrixWorld); };
  g.userData.top = .24;
  // 막대를 잡고 통째로 들어서 먹는다
  g.userData.hold = { part: dog, k: 1, grip: v3(DOG_END + .1, 0, 0), axis: v3(-1, 0, 0), tip: (b, max) => v3(lerp(.2, -DOG_END, b / max), 0, 0), holdD: [-.25, 1, .1], holdG: [.52, .16, .15], biteD: [-.6, .55, -.55], cheese: v === 'cheese' ? cut : null };
  return g;
}
function dogChunk(v){
  const g = new T.Group();
  g.add(mesh(geoOf('chunk', () => new T.CylinderGeometry(DOG_R, DOG_R, .09, 24)), std('dogCrust', { color: 0xD9942E, roughness: .85, bumpMap: bumpTex(), bumpScale: 1.6 }), { r: [0, 0, PI / 2] }));
  [-1, 1].forEach(s => { g.add(mesh(disc(), std('dogBread', { color: 0xF4DDA6, roughness: .9 }), { r: [0, s * PI / 2, 0], p: [s * .0455, 0, 0], s: DOG_R * .97 })); g.add(mesh(disc(), std('dogIn' + v, { color: HD_IN[v] || HD_IN.basic, roughness: .45 }), { r: [0, s * PI / 2, 0], p: [s * .047, 0, 0], s: v === 'cheese' ? .058 : .047 })); });
  return g;
}

/* ---- 손에 들고 베어 먹는 간식 (군고구마, 붕어빵, 호빵): 길이 방향이 x, 베어 무는 쪽이 -x ---- */
const squircle = () => geoOf('squircle', () => { const s = new T.Shape(), n = 40; for (let i = 0; i <= n; i++) { const a = i / n * TAU, c = Math.cos(a), d = Math.sin(a), x = Math.sign(c) * Math.sqrt(Math.abs(c)), y = Math.sign(d) * Math.sqrt(Math.abs(d)); if (i) s.lineTo(x, y); else s.moveTo(x, y); } return new T.ShapeGeometry(s); });
function snack(o){
  const g = new T.Group(), part = new T.Group(), lp = new T.Plane(v3(1, 0, 0), 1), wp = new T.Plane(v3(1, 0, 0), 1e3);
  const skin = (color, x = {}) => own(new T.MeshPhysicalMaterial(Object.assign({ color, roughness: .8, clippingPlanes: [wp], clipShadows: true }, x)));
  g.add(plate(1, .66)); o.build(part, skin);
  const face = new T.Group(), R = [0, -PI / 2, 0];
  face.add(mesh(squircleOr(o), o.bread, { r: R, cast: false }), mesh(squircleOr(o), o.filling, { r: R, p: [-.003, 0, 0], s: o.fill, cast: false }));
  part.add(face); part.position.set(o.at[0], o.at[1], 0); part.rotation.set(o.lie[0], o.lie[1], o.lie[2]); g.add(part);
  const cut = (b, max) => lerp(o.x1, o.x0, b / max);
  g.userData.setBites = (b, max) => {
    const full = b >= max, cx = cut(b, max), [ry, rz, dy] = o.sect(cx);
    lp.constant = full ? 1 : -cx; face.visible = !full; face.position.set(cx, dy || 0, 0); face.scale.set(1, Math.max(.01, ry), Math.max(.01, rz));
  };
  g.userData.sync = () => { part.updateWorldMatrix(true, false); wp.copy(lp).applyMatrix4(part.matrixWorld); };
  g.userData.top = .24;
  g.userData.hold = { part, k: 1, grip: o.grip, axis: v3(-1, 0, 0), tip: (b, max) => v3(cut(b, max), 0, 0), holdD: o.holdD, holdG: [.52, .2, .17], biteD: o.biteD, cheese: null };
  return g;
}
const squircleOr = o => o.square ? squircle() : disc();
const SWEET = { honey: [0x8A3540, 0xF7981D, .25], chestnut: [0x9A4A3E, 0xF7DF92, .85], purple: [0x54264F, 0x7B3BA6, .5] };
function mkSweet(it){
  const [sk, inn, ro] = SWEET[it.variant] || SWEET.honey, L = .28, R = .108;
  return snack({
    x0: -L, x1: .05, at: [-.02, .15], lie: [0, .5, 0], grip: v3(.24, 0, 0), holdD: [-.25, 1, .1], biteD: [-.6, .55, -.55], fill: .9,
    bread: std('swRim' + it.variant, { color: 0xE8C27A, roughness: .8 }), filling: phy('swIn' + it.variant, { color: inn, roughness: ro, clearcoat: ro < .4 ? .8 : 0, bumpMap: bumpTex(), bumpScale: .8 }),
    sect: x => { const k = Math.sqrt(Math.max(0, 1 - (x / L) * (x / L))); return [R * k, R * k]; },
    build(g, skin){
      g.add(mesh(lumpGeo('goguma', 57, .07), skin(sk, { roughness: .9, bumpMap: bumpTex(), bumpScale: 2.4 }), { s: [L, R, R] }));
      // 손으로 잡는 쪽을 감싼 종이
      g.add(mesh(geoOf('swPaper', () => { const c = new T.CylinderGeometry(.13, .09, .22, 22, 1, true); c.rotateZ(PI / 2); return c; }), std('swPaper', { color: 0xF3EAD6, roughness: .95, side: T.DoubleSide }), { p: [.19, 0, 0] }));
    }
  });
}
const BUNGEO = { pat: 0x4B1D1A, cream: 0xFFDF82, choco: 0x3A1C10 };
// 붕어 모양의 반 높이: 입 → 몸통 → 꼬리
const fishH = x => { const P = [[-.29, .035], [-.25, .075], [-.17, .115], [-.06, .13], [.05, .1], [.13, .05], [.16, .045], [.21, .085], [.27, .12]]; for (let i = 1; i < P.length; i++) if (x <= P[i][0]) return lerp(P[i - 1][1], P[i][1], clamp((x - P[i - 1][0]) / (P[i][0] - P[i - 1][0]), 0, 1)); return .12; };
function mkBungeo(it){
  return snack({
    x0: -.29, x1: .1, at: [-.02, .095], lie: [-PI / 2, 0, .4], grip: v3(.24, 0, 0), holdD: [-.25, 1, .1], biteD: [-.6, .55, -.55], fill: .68, square: true,
    bread: std('bunDough', { color: 0xF7E3B0, roughness: .9 }), filling: phy('bunIn' + it.variant, { color: BUNGEO[it.variant] || BUNGEO.pat, roughness: .5, clearcoat: .3, bumpMap: bumpTex(), bumpScale: .8 }),
    sect: x => [fishH(x) * .97, .05],
    build(g, skin){
      const geo = geoOf('bungeo', () => {
        const s = new T.Shape(), n = 34, up = []; for (let i = 0; i <= n; i++) { const x = lerp(-.29, .27, i / n); up.push([x, fishH(x) - .014]); }
        s.moveTo(up[0][0], up[0][1]); up.slice(1).forEach(p => s.lineTo(p[0], p[1])); s.lineTo(.225, 0); up.slice().reverse().forEach(p => s.lineTo(p[0], -p[1])); s.closePath();
        const e = new T.ExtrudeGeometry(s, { depth: .07, bevelEnabled: true, bevelThickness: .018, bevelSize: .016, bevelSegments: 4 }); e.translate(0, 0, -.035); e.computeVertexNormals(); return e;
      });
      g.add(mesh(geo, skin(0xCB8532, { roughness: .6, clearcoat: .25, bumpMap: bumpTex(), bumpScale: .5 })));
      const line = skin(0x8E5218), eye = skin(0x3A2010), arc = geoOf('bunArc', () => new T.TorusGeometry(.034, .006, 6, 14, PI));
      [-1, 1].forEach(z => {
        const Z = z * .054;
        g.add(mesh(sph(), eye, { p: [-.215, .035, Z], s: [.015, .015, .008], cast: false }));
        g.add(mesh(geoOf('bunGill', () => new T.TorusGeometry(.085, .006, 6, 18, PI * .8)), line, { p: [-.2, 0, Z], r: [0, 0, -PI * .4], cast: false }));
        [[-.06, .05], [-.06, -.02], [.0, .015], [-.0, -.055], [.055, .045], [.055, -.02]].forEach(([x, y]) => g.add(mesh(arc, line, { p: [x, y, Z], r: [0, 0, -PI / 2], cast: false })));
        [-.05, 0, .05].forEach(y => g.add(mesh(geoOf('bunTail', () => new T.CapsuleGeometry(.005, .06, 3, 6)), line, { p: [.215, y, Z], r: [0, 0, PI / 2 + y * 6], cast: false })));
      });
    }
  });
}
function mkHoppang(){
  const L = .215, H = .165, LOW = .4;   // LOW: 아래쪽은 납작하다
  return snack({
    x0: -L, x1: .09, at: [0, .11], lie: [0, .85, 0], grip: v3(.2, -.02, 0), holdD: [-.75, .5, -.1], biteD: [-.55, .2, -1], fill: .6,
    bread: std('hpBread', { color: 0xFFF6E2, roughness: .95, bumpMap: bumpTex(), bumpScale: 1 }), filling: phy('hpIn', { color: 0x4B1D1A, roughness: .45, clearcoat: .4, bumpMap: bumpTex(), bumpScale: .8 }),
    sect: x => { const k = Math.sqrt(Math.max(0, 1 - (x / L) * (x / L))) * .985; return [H * k * (1 + LOW) / 2, L * k, H * k * (1 - LOW) / 2]; },
    build(g, skin){
      const geo = geoOf('hoppang', () => {
        const e = new T.SphereGeometry(1, 72, 40), a = e.attributes.position;
        for (let i = 0; i < a.count; i++) {
          const x = a.getX(i), y = a.getY(i), z = a.getZ(i), r = Math.hypot(x, z), an = Math.atan2(z, x);
          const fold = y > 0 ? Math.exp(-Math.pow((r - .24) / .2, 2)) * (.5 + .5 * Math.cos(an * 10 + r * 6)) * .11 : 0, dip = y > 0 ? Math.exp(-r * r / .006) * .16 : 0;
          a.setXYZ(i, x * L, (y > 0 ? y - fold - dip : y * LOW) * H, z * L);
        }
        e.computeVertexNormals(); return e;
      });
      g.add(mesh(geo, skin(0xFFF3DC, { roughness: .6, clearcoat: .2, clearcoatRoughness: .5 })));
      g.add(mesh(geoOf('hpPaper', () => new T.CylinderGeometry(.19, .17, .012, 8)), skin(0xD9A566, { roughness: .95 }), { p: [0, -H * LOW, 0] }));
    }
  });
}

/* ---- 탕후루 ---- */
const fruitM = (k, color) => phy('fr' + k, { color, roughness: .22, clearcoat: 1, clearcoatRoughness: .05 });
const sugarM = () => phy('sugar', { color: 0xFFE6B0, roughness: .03, clearcoat: 1, clearcoatRoughness: .02, transparent: true, opacity: .3, depthWrite: false });
function fruit3(k, coated){
  const g = new T.Group();
  if (k === 'muscat') g.add(mesh(sph(), fruitM(k, 0xBFDD62), { s: [.068, .08, .068] }));
  else if (k === 'grape') g.add(mesh(sph(), fruitM(k, 0x5B2E8F), { s: .072 }));
  else if (k === 'apple') {
    g.add(mesh(sph(), fruitM(k, 0xD92B22), { s: [.078, .07, .078] }));
    g.add(mesh(sph(), std('leaf', { color: 0x4FA548, roughness: .5 }), { s: [.03, .006, .018], p: [.03, .07, 0], r: [0, 0, .5] }));
  } else if (k === 'pine') {
    g.add(mesh(geoOf('rcube', () => { const s = new T.SphereGeometry(1, 22, 16), a = s.attributes.position, p = v3(); for (let i = 0; i < a.count; i++) { p.fromBufferAttribute(a, i); const m = Math.pow(Math.pow(Math.abs(p.x), 4) + Math.pow(Math.abs(p.y), 4) + Math.pow(Math.abs(p.z), 4), .25); p.divideScalar(m); a.setXYZ(i, p.x, p.y, p.z); } s.computeVertexNormals(); return s; }), phy('frpine', { color: 0xF7C92E, roughness: .3, clearcoat: 1, clearcoatRoughness: .05, bumpMap: bumpTex(), bumpScale: .5 }), { s: .062 }));
  } else {
    g.add(mesh(geoOf('berry', () => lathe([[0, -.085], [.03, -.07], [.058, -.03], [.07, .02], [.06, .058], [.032, .076], [0, .08]], 24)), phy('frberry', { color: 0xE1263A, roughness: .25, clearcoat: 1, clearcoatRoughness: .05, bumpMap: bumpTex(), bumpScale: .7 })));
    g.add(mesh(sph(), std('leaf', { color: 0x4FA548, roughness: .5 }), { s: [.042, .012, .042], p: [0, .078, 0] }));
  }
  if (coated) g.add(mesh(sph(), sugarM(), { s: [.088, .094, .088], cast: false }));
  return g;
}
function mkTang(it, o){
  const g = new T.Group(), fruits = it.fruits || [], n = fruits.length, STEP = .162, HANDLE = .27;
  const sk = new T.Group(), parts = [];
  const len = HANDLE + Math.max(n, 1) * STEP + .04;
  sk.add(mesh(new T.CylinderGeometry(.011, .011, len, 8), std('stick', { color: 0xE3C08C, roughness: .7 }), { p: [0, len / 2, 0] }));
  fruits.forEach((f, i) => { const m = fruit3(f, o.coated !== false); m.position.y = HANDLE + (i + .5) * STEP; parts.push(m); sk.add(m); });
  const k = Math.min(1, 4.6 / (n + .6));
  sk.scale.setScalar(k);
  if (o.flat) { sk.rotation.z = -PI / 2; sk.position.set(-len * k / 2, .1, 0); }   // 눕힌 꼬치 (그림용)
  else {
    g.add(mesh(geoOf('cup', () => lathe([[0, 0], [.105, 0], [.14, .2], [.132, .2], [.1, .012], [0, .012]], 36)), ceramic()));
    g.add(mesh(geoOf('cupBand', () => new T.CylinderGeometry(.131, .118, .07, 36, 1, true)), std('cupBand', { color: 0xFF8FB3, roughness: .6 }), { p: [0, .1, 0] }));
    sk.position.set(-.03, .02, .03); sk.rotation.set(-.2, 0, -.42);   // 컵에 비스듬히 꽂힌 꼬치
  }
  g.add(sk);
  g.userData.setBites = b => parts.forEach((m, i) => { m.visible = i < b; });
  g.userData.top = .55;
  // 꼬치째 들어서 맨 위 과일부터 먹는다
  if (!o.flat) g.userData.hold = { part: sk, k, grip: v3(0, .1, 0), axis: v3(0, 1, 0), tip: b => v3(0, HANDLE + (Math.max(b, 1) - .5) * STEP, 0), holdD: [-.12, 1, .05], holdG: [.56, .2, .15], biteD: [-.6, .62, -.5] };
  return g;
}

/* ---- 음료수: 유리잔째 들고 꿀꺽꿀꺽 마신다 ---- */
const DRINK = { cola: 0x2A0B03, milk: 0xFFFDF6, juice: 0xFF8A08 };
const CUP_R = .118, CUP_H = .37;
function mkDrink(it){
  const g = new T.Group(), part = new T.Group(), v = DRINK[it.variant] ? it.variant : 'cola';
  g.add(mesh(geoOf('coaster', () => new T.CylinderGeometry(.17, .17, .014, 36)), std('coaster', { color: 0xC99A62, roughness: .95 }), { p: [0, .007, 0] }));
  // 마실 것: 잔을 기울여도 윗면은 늘 반듯하게 잘린다. wp 가 윗면이다
  const wp = new T.Plane(v3(0, -1, 0), 1e3), R0 = .086, BOT = .03, TOP = CUP_H - .045;
  const liq = mesh(geoOf('drinkIn', () => lathe([[0, BOT], [R0 - .008, BOT], [CUP_R - .012, CUP_H - .01], [0, CUP_H - .01]], 40)),
    own(new T.MeshStandardMaterial({ color: DRINK[v], roughness: .45, side: T.DoubleSide, clippingPlanes: [wp] })), { cast: false });
  const face = mesh(disc(), own(new T.MeshStandardMaterial({ color: v === 'cola' ? 0x4A1A0A : DRINK[v], roughness: .2 })), { r: [-PI / 2, 0, 0], cast: false });
  part.add(liq, face);
  const ice = [];
  if (v !== 'milk') {
    const im = phy('ice', { color: 0xEAF7FF, roughness: .08, clearcoat: 1, transparent: true, opacity: .72 }), ig = geoOf('ice', () => new T.BoxGeometry(.062, .062, .062));
    [[-.042, .5, .03], [.04, 1.1, .035], [.0, 2.2, -.045]].forEach(([x, a, z]) => { const m = mesh(ig, im, { p: [x, 0, z], r: [a * .5, a, .35], cast: false }); ice.push(m); part.add(m); });
  }
  if (v === 'juice') {   // 잔에 꽂은 오렌지 한 조각
    const slice = grp(mesh(geoOf('orA', () => new T.CylinderGeometry(.075, .075, .016, 32)), std('orA', { color: 0xFF8A12, roughness: .5 })), mesh(geoOf('orB', () => new T.CylinderGeometry(.065, .065, .019, 32)), std('orB', { color: 0xFFE3AE, roughness: .6 })));
    for (let i = 0; i < 8; i++) { const c = mesh(geoOf('orC', () => new T.CylinderGeometry(.057, .057, .022, 8, 1, false, .09, TAU / 8 - .18)), std('orC', { color: 0xFFA631, roughness: .35 }), { cast: false }); c.rotation.y = i * TAU / 8; slice.add(c); }
    slice.rotation.set(PI / 2, 0, 0); slice.scale.setScalar(.85); slice.position.set(CUP_R + .025, CUP_H - .005, .01); part.add(slice);
  }
  const glass = mesh(geoOf('cupG', () => lathe([[0, 0], [R0, 0], [R0 + .006, .008], [CUP_R, CUP_H], [CUP_R - .004, CUP_H + .004], [CUP_R - .008, CUP_H], [R0 - .004, .024], [0, .024]], 44)),
    phy('glass', { color: 0xDDF1FA, roughness: .05, transparent: true, opacity: .19, side: T.DoubleSide, depthWrite: false }), { cast: false });
  glass.renderOrder = 2; part.add(glass, mesh(geoOf('cupRim', () => new T.TorusGeometry(CUP_R - .003, .005, 8, 44)), std('cupRim', { color: 0xF4FBFF, roughness: .15 }), { p: [0, CUP_H, 0], r: [PI / 2, 0, 0], cast: false }));
  part.position.y = .014; g.add(part);
  let lv = null, want = 1; const up = v3(), pt = v3(), dir = v3(), qi = new T.Quaternion();
  g.userData.setBites = (b, max) => { want = b / max; if (lv == null) { lv = want; sync(); } };
  const sync = g.userData.sync = () => {
    lv = Math.abs(want - lv) < .004 ? want : lerp(lv, want, .05);
    part.updateWorldMatrix(true, true);
    const y = lerp(BOT, TOP, lv), on = lv > .01;
    liq.visible = on; pt.set(0, y, 0); part.localToWorld(pt);
    wp.normal.set(0, -1, 0); wp.constant = pt.y;
    // 윗면 뚜껑: 기울이면 숨긴다 (자른 면이 대신 보인다)
    part.getWorldQuaternion(qi); up.set(0, 1, 0).applyQuaternion(qi);
    face.visible = on && up.y > .985; face.position.y = y; face.scale.setScalar(lerp(R0 - .008, CUP_R - .012, (y - BOT) / (CUP_H - .01 - BOT)) * .995);
    ice.forEach((m, i) => { m.visible = lv > .12; m.position.y = Math.max(.07, y - .004 + (i - 1) * .008); });
  };
  g.userData.top = .36;
  // 남은 만큼만 기울인다: 많이 남으면 조금, 거의 비면 많이
  const tilt = (b, max) => { const a = Math.min(1.2, Math.atan((CUP_H - lerp(BOT, TOP, b / max)) / CUP_R) + .22); return dir.set(0, Math.cos(a), -Math.sin(a)).toArray(); };
  g.userData.hold = { part, k: 1, grip: v3(.125, .15, .03), twoSided: true, drink: true, stay: 1100, axis: v3(0, 1, 0), tip: () => v3(0, CUP_H, -CUP_R + .012), holdD: [0, 1, .02], holdG: [.5, .2, .17], tilt };
  return g;
}

// 뜨거운 음식: 김이 시작하는 높이와 퍼지는 넓이
const STEAM_AT = { pizza: [.06, .5], tteok: [.2, .3], ramen: [.28, .3], mala: [.25, .34], chicken: [.2, .34], hotdog: [.16, .34], sweet: [.16, .34], bungeo: [.12, .34], hoppang: [.24, .22] };
const MAKERS = { pizza: mkPizza, tteok: mkTteok, ramen: mkRamen, mala: mkMala, chicken: mkChicken, hotdog: mkHotdog, tang: mkTang, sweet: mkSweet, bungeo: mkBungeo, hoppang: mkHoppang, drink: mkDrink };
const maxOf = it => it.kind === 'tang' ? (it.max || (it.fruits || []).length || 1) : (it.max || 6);
function mkFood(it, o = {}){
  const g = MAKERS[it.kind] ? MAKERS[it.kind](it, o) : new T.Group();
  const max = maxOf(it);
  if (g.userData.setBites) g.userData.setBites(it.bites == null ? max : it.bites, max);
  if (STEAM_AT[it.kind] && !o.thumb) addSteam(g, STEAM_AT[it.kind][0], STEAM_AT[it.kind][1]);
  return g;
}

/* ---- 한입 조각 ---- */
function chopsticks(){
  const m = std('chop', { color: 0x9A6238, roughness: .6 }), g = new T.Group();
  g.add(rod(v3(-.012, -.01, 0), v3(.3, .42, .12), .009, m)); g.add(rod(v3(.012, .01, 0), v3(.33, .4, .1), .009, m));
  return g;
}
// 포크: 끝이 음식에 꽂혀 있고 손잡이는 오른쪽 위로 간다 (젓가락과 같은 쪽)
function fork(){
  const m = std('fork', { color: 0xDDE2EA, metalness: .95, roughness: .22 }), g = new T.Group();
  [-1, 0, 1].forEach(i => g.add(rod(v3(i * .022, -.03, 0), v3(i * .022, .09, 0), .006, m)));
  g.add(rod(v3(-.022, .09, 0), v3(.022, .09, 0), .009, m), rod(v3(0, .09, 0), v3(0, .5, 0), .011, m));
  g.quaternion.setFromUnitVectors(v3(0, 1, 0), v3(.3, .4, .1).normalize());
  return g;
}
// 어떤 도구로 먹나: 국물·면은 젓가락, 양념이 묻는 것은 포크, 나머지는 손
const toolOf = it => it.kind === 'ramen' || it.kind === 'mala' ? 'chop' : it.kind === 'tteok' || (it.kind === 'chicken' && it.variant !== 'fried') ? 'fork' : '';
function mkBite(it, piece){
  const g = new T.Group();
  if (toolOf(it) === 'fork') g.add(fork());
  switch (it.kind) {
    case 'pizza': { const s = pizzaSlice(it.variant, 0), mid = s.userData.mid; s.position.set(-Math.cos(mid) * .24, 0, Math.sin(mid) * .24); const h = grp(s); h.rotation.set(.9, mid - PI / 2, 0); g.add(h); g.scale.setScalar(.8); break; }
    case 'tteok': { const jj = it.variant === 'jjajang'; g.add(mesh(cakeGeo(), cakeMat(jj), { r: [0, 0, 1.1], s: 1.25 })); if (it.variant === 'cheese') g.add(mesh(lumpGeo('melt', 5, .12), phy('melt', { color: 0xFFDD66, roughness: .3, clearcoat: .5 }), { s: [.07, .03, .06], p: [0, .03, 0] })); break; }
    case 'ramen': {
      g.add(chopsticks());
      const r = rng(77), nM = std('noodle', { color: 0xF3D56E, roughness: .5 });
      for (let i = 0; i < 6; i++) { const x = (i - 2.5) * .012, pts = [v3(x, .01, 0)]; for (let j = 1; j <= 5; j++) pts.push(v3(x + Math.sin(j * 1.9 + i) * .022, -j * .052, (r() - .5) * .03)); g.add(mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 24, .012, 6), nM)); }
      break;
    }
    case 'mala': { g.add(chopsticks()); const m = grp(malaPiece(piece)); m.scale.setScalar(1.5); m.rotation.set(.5, .4, .3); g.add(m); break; }
    case 'chicken': { const c = chickPiece(it.variant, 0); c.rotation.set(0, .3, .5); g.add(c); break; }
    case 'hotdog': { const c = dogChunk(it.variant || 'basic'); c.rotation.set(0, .5, .3); g.add(c); break; }
    case 'tang': { const f = fruit3(piece, true); f.scale.setScalar(1.25); g.add(f); break; }
  }
  return g;
}

/* ================= 주인공 ================= */
const HR = .36;   // 머리 크기
const ARM = .52;  // 위팔, 아래팔 길이
const UP = v3(0, 1, 0), _d = v3(), _e = v3(), _p = v3();
function setRod(m, A, B, r){
  _d.subVectors(B, A); const len = _d.length();
  m.position.copy(A).addScaledVector(_d, .5);
  m.quaternion.setFromUnitVectors(UP, _d.normalize());
  m.scale.y = (len + 2 * r) / (ARM + 2 * r);
}
// 손목이 W(몸 기준 자리)에 오도록 팔꿈치를 구부린다. 조금 모자라면 팔이 살짝 늘어난다
function poseArm(a, W){
  _d.subVectors(W, a.S); const d = Math.max(.05, _d.length()); _d.normalize();
  const l = Math.max(ARM, d / 2 * 1.002), h = Math.sqrt(Math.max(0, l * l - d * d / 4));
  _p.set(a.s * .8, -.45, -.5); _p.addScaledVector(_d, -_p.dot(_d)).normalize();   // 팔꿈치는 바깥·아래·뒤쪽으로
  _e.copy(a.S).addScaledVector(_d, d / 2).addScaledVector(_p, h);
  setRod(a.up, a.S, _e, .088); setRod(a.fo, _e, W, .064);
  a.hand.position.copy(W); a.hand.quaternion.copy(a.fo.quaternion);
}
function buildPerson(av){
  const skinC = SKINS[av.skin] || SKINS[0], hairC = HAIRC[av.hairColor] || HAIRC[0], shirtC = SHIRTS[av.shirt] || SHIRTS[0];
  const skin = own(new T.MeshPhysicalMaterial({ color: skinC, roughness: .6, sheen: .5, sheenColor: 0xFF9C8A, sheenRoughness: .5 }));
  const shirt = own(new T.MeshPhysicalMaterial({ color: shirtC, roughness: .9, sheen: .6, sheenColor: 0xffffff, sheenRoughness: .7, bumpMap: bumpTex(), bumpScale: .15 }));
  const hair = own(new T.MeshStandardMaterial({ color: hairC, roughness: .48, side: T.DoubleSide }));
  const ink = std('ink', { color: 0x2B2140, roughness: .2 }), white = std('white', { color: 0xffffff, roughness: .3 });
  const root = new T.Group();
  // 몸
  const body = mesh(lathe([[.3, -.8], [.33, -.2], [.345, .15], [.34, .38], [.3, .5], [.21, .585], [.13, .63], [.105, .66], [0, .66]], 36), shirt, { s: [1, 1, .68] });
  root.add(body);
  root.add(mesh(new T.TorusGeometry(.112, .022, 8, 28), shirt, { p: [0, .655, 0], r: [PI / 2, 0, 0], s: [1, .8, 1] }));
  root.add(mesh(new T.CylinderGeometry(.1, .11, .2, 20), skin, { p: [0, .72, 0] }));
  // 팔: 어깨 → 팔꿈치 → 식탁 위에 올린 손
  const arms = [-1, 1].map(s => {
    const up = mesh(new T.CapsuleGeometry(.088, ARM, 6, 14), shirt), fo = mesh(new T.CapsuleGeometry(.064, ARM, 6, 14), skin);
    // 손: 손바닥과 엄지 (팔뚝이 뻗은 쪽이 y)
    const hand = grp(mesh(sph(), skin, { p: [0, .06, 0], s: [.07, .088, .05] }), mesh(sph(), skin, { p: [-s * .058, .045, .022], s: [.026, .05, .026], r: [0, 0, -s * .5] }));
    root.add(up, fo, hand);
    const a = { s, S: v3(s * .33, .5, 0), rest: v3(s * .37, .085, .47), cur: v3(s * .37, .085, .47), up, fo, hand };
    poseArm(a, a.cur);
    return a;
  });
  // 머리
  const head = new T.Group(); head.position.set(0, 1.07, .02); root.add(head);
  const on = (a, b, k = 1) => v3(HR * Math.sin(a) * Math.cos(b) * k, HR * .94 * Math.sin(b) * k, HR * .96 * Math.cos(a) * Math.cos(b) * k);
  head.add(mesh(sph(), skin, { s: [HR, HR * .94, HR * .96] }));
  [-1, 1].forEach(s => head.add(mesh(sph(), skin, { p: [s * HR * .98, -.03, -.01], s: [.05, .075, .06] })));
  head.add(mesh(sph(), skin, { p: on(0, -.14, 1).toArray(), s: .026 }));
  const eyesOpen = new T.Group(), eyesHappy = new T.Group(), cheeks = [];
  [-1, 1].forEach(s => {
    const p = on(s * .37, .02);
    eyesOpen.add(mesh(sph(), ink, { p: p.toArray(), s: [.04, .054, .022], r: [0, s * .37, 0], cast: false }));
    eyesOpen.add(mesh(sph(), white, { p: [p.x + .012, p.y + .02, p.z + .018], s: .013, cast: false }));
    eyesHappy.add(mesh(geoOf('arc', () => new T.TorusGeometry(.042, .0095, 6, 16, PI)), ink, { p: [p.x, p.y - .012, p.z + .008], r: [0, s * .37, 0], cast: false }));
    head.add(rod(on(s * .24, .3, 1.005), on(s * .5, .29, 1.005), .0085, hair));   // 눈썹
    const c = mesh(disc(), own(new T.MeshStandardMaterial({ color: 0xFF7F96, roughness: .8, transparent: true, opacity: .5, depthWrite: false })), { s: .058, cast: false, recv: false });
    const cp = on(s * .66, -.24, 1.006); c.position.copy(cp); c.quaternion.setFromUnitVectors(v3(0, 0, 1), cp.clone().normalize()); c.renderOrder = 2;
    cheeks.push(c); head.add(c);
  });
  eyesHappy.visible = false; head.add(eyesOpen, eyesHappy);
  // 입: 웃는 입, 벌린 입, 씹는 입
  const mp = on(0, -.42, 1.0), dark = std('mouth', { color: 0x5A141F, roughness: .5 });
  const smile = mesh(geoOf('smile', () => new T.TorusGeometry(.08, .0095, 6, 22, PI * .8)), dark, { p: on(0, -.2, 1.022).toArray(), r: [.3, 0, PI * 1.1], cast: false });
  const open = grp(
    mesh(sph(), dark, { s: [.074, .084, .03], cast: false }),
    mesh(sph(), std('tongue', { color: 0xFF7A8A, roughness: .5 }), { p: [0, -.04, .014], s: [.046, .03, .02], cast: false }),
    mesh(new T.BoxGeometry(.074, .02, .012), white, { p: [0, .05, .02], cast: false })
  );
  open.position.copy(mp); open.rotation.x = .42;
  const chew = mesh(geoOf('chew', () => new T.CapsuleGeometry(.012, .06, 4, 10)), dark, { p: [mp.x, mp.y + .01, mp.z + .006], r: [.42, 0, PI / 2], cast: false });
  const blow = grp(mesh(geoOf('lips', () => new T.TorusGeometry(.027, .012, 8, 20)), std('lips', { color: 0xE87F86, roughness: .5 }), { cast: false }), mesh(disc(), dark, { s: .024, cast: false }));
  blow.position.set(mp.x, mp.y + .01, mp.z + .016); blow.rotation.x = .42;
  open.visible = chew.visible = blow.visible = false; head.add(smile, open, chew, blow);
  const anchor = new T.Object3D(); anchor.position.set(0, mp.y, mp.z + .04); head.add(anchor);

  // 머리카락: 뒤로 기운 반구 + 앞머리 + 모양마다 다른 부분
  const cap = mesh(new T.SphereGeometry(HR * 1.065, 36, 18, 0, TAU, 0, PI * .56), hair, { s: [1, .97, 1], r: [-.6, 0, 0] });
  head.add(cap);
  const band = (w, t0, tl, shift = 0) => mesh(new T.SphereGeometry(HR * 1.075, 28, 8, PI / 2 - w + shift, w * 2, PI * t0, PI * tl), hair, { s: [1, .97, 1] });
  const curtain = (h, top, rb, open) => mesh(new T.CylinderGeometry(HR * 1.08, HR * rb, h, 30, 1, true, open, TAU - open * 2), hair, { p: [0, top - h / 2, -.03] });
  switch (av.hair) {
    case 1:   // 양갈래
      head.add(band(.95, .26, .13));
      [-1, 1].forEach(s => {
        head.add(mesh(sph(), hair, { p: [s * (HR + .1), -.3, -.04], s: [.11, .27, .11], r: [0, 0, s * .3] }));
        head.add(mesh(sph(), std('tie', { color: 0xFF5A8A, roughness: .4 }), { p: [s * (HR + .02), -.07, -.03], s: .05 }));
      });
      break;
    case 2:   // 긴 머리
      head.add(band(.42, .25, .2, -.6)); head.add(band(.42, .25, .2, .6));
      head.add(curtain(.98, .1, 1.24, 1.05));
      break;
    case 3: { // 짧은 머리
      const cone = new T.ConeGeometry(.075, .17, 10);
      head.add(band(.95, .26, .085));   // 매끈하고 짧은 앞머리
      for (let i = 0; i < 4; i++) { const a = i * 1.7 + .4, p = v3(Math.sin(a) * .12, HR * .98, Math.cos(a) * .1 - .05); const m = mesh(cone, hair, { p: p.toArray() }); m.quaternion.setFromUnitVectors(v3(0, 1, 0), v3(Math.sin(a) * .5, 1, -.3).normalize()); head.add(m); }
      break;
    }
    case 4:   // 똥머리
      head.add(band(.95, .27, .1));
      head.add(mesh(sph(), hair, { p: [0, HR * 1.06, -.1], s: .16 }));
      head.add(mesh(new T.TorusGeometry(.085, .018, 8, 20), std('tie', { color: 0xFF5A8A, roughness: .4 }), { p: [0, HR * .93, -.08], r: [PI / 2 - .25, 0, 0] }));
      break;
    default:  // 단발
      head.add(band(.98, .26, .19));
      head.add(curtain(.43, .1, .98, 1.12));
  }
  // 꾸미개
  const pink = std('accPink', { color: 0xFF5A8A, roughness: .45 });
  switch (av.acc) {
    case 1: { // 리본
      const g = new T.Group(), cone = new T.ConeGeometry(.085, .15, 14);
      g.add(mesh(cone, pink, { p: [-.07, 0, 0], r: [0, 0, -PI / 2], s: [1, 1, .5] })); g.add(mesh(cone, pink, { p: [.07, 0, 0], r: [0, 0, PI / 2], s: [1, 1, .5] }));
      g.add(mesh(sph(), std('accPink2', { color: 0xFF8FB3, roughness: .4 }), { s: .042 }));
      g.position.set(.2, HR * .86, .16); g.rotation.set(-.3, 0, -.32); head.add(g); break;
    }
    case 2: { // 안경
      const fr = std('ink', { color: 0x2B2140, roughness: .2 }), lens = std('lens', { color: 0xffffff, roughness: .05, transparent: true, opacity: .2, depthWrite: false });
      const ps = [-1, 1].map(s => { const p = on(s * .37, .02, 1.1); head.add(mesh(new T.TorusGeometry(.08, .011, 8, 26), fr, { p: p.toArray(), r: [0, s * .25, 0] })); head.add(mesh(disc(), lens, { p: p.toArray(), r: [0, s * .25, 0], s: .078, cast: false })); head.add(rod(v3(p.x + s * .08, p.y, p.z), v3(s * HR * .99, p.y, 0), .008, fr)); return p; });
      head.add(rod(v3(ps[0].x + .08, ps[0].y, ps[0].z + .008), v3(ps[1].x - .08, ps[1].y, ps[1].z + .008), .009, fr)); break;
    }
    case 3:   // 고양이 귀
      [-1, 1].forEach(s => {
        const g = grp(mesh(new T.ConeGeometry(.105, .19, 16), std('white', { color: 0xffffff, roughness: .3 }), { s: [1, 1, .6] }), mesh(new T.ConeGeometry(.06, .12, 12), std('accPink2', { color: 0xFF8FB3, roughness: .4 }), { p: [0, -.02, .035], s: [1, 1, .4] }));
        g.position.set(s * .21, HR * .93, .02); g.rotation.z = -s * .38; head.add(g);
      });
      break;
    case 4: { // 왕관
      const gold = std('gold', { color: 0xFFC531, metalness: .9, roughness: .25, side: T.DoubleSide }), g = new T.Group();
      g.add(mesh(new T.CylinderGeometry(.16, .14, .09, 22, 1, true), gold));
      for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; g.add(mesh(new T.ConeGeometry(.04, .09, 8), gold, { p: [Math.sin(a) * .15, .085, Math.cos(a) * .15] })); }
      g.add(mesh(sph(), phy('gem', { color: 0xFF2E63, roughness: .1, clearcoat: 1 }), { p: [0, 0, .152], s: .03 }));
      g.position.set(0, HR * .96, -.02); g.rotation.x = -.12; head.add(g); break;
    }
    case 5: { // 헤드셋
      const dk = std('hsBand', { color: 0x4A4460, roughness: .5 }), red = std('hsCup', { color: 0xFF5A4F, roughness: .5 });
      head.add(mesh(new T.TorusGeometry(HR * 1.11, .026, 8, 36, PI), dk, { p: [0, -.02, -.02] }));
      [-1, 1].forEach(s => { head.add(mesh(new T.CylinderGeometry(.105, .105, .07, 22), red, { p: [s * HR * 1.08, -.05, -.02], r: [0, 0, PI / 2] })); head.add(mesh(new T.CylinderGeometry(.075, .075, .075, 22), dk, { p: [s * HR * 1.085, -.05, -.02], r: [0, 0, PI / 2] })); });
      head.add(mesh(new T.TubeGeometry(new T.CatmullRomCurve3([v3(-HR * 1.08, -.1, .02), v3(-.37, -.22, .2), v3(-.2, mp.y - .02, mp.z + .05)]), 18, .011, 6), dk));
      head.add(mesh(sph(), ink, { p: [-.2, mp.y - .02, mp.z + .05], s: .03 })); break;
    }
  }
  root.userData = { head, eyesOpen, eyesHappy, cheeks, smile, open, chew, blow, anchor, body, arms };
  return root;
}

/* ================= 장면 ================= */
const SX = [-.98, 0, .98], FZ = .5;     // 음식 세 자리
const stage = document.getElementById('stage');
const canvas = document.createElement('canvas'); canvas.id = 'c3d'; canvas.setAttribute('aria-hidden', 'true');
const renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
function tune(r){
  r.outputColorSpace = T.SRGBColorSpace; r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = .96;
  r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap; r.localClippingEnabled = true;
}
tune(renderer);
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
// 반짝임에 비칠 둘레 빛: 밝은 판 몇 장이 있는 빈 방을 한 번 찍어서 쓴다
function makeEnv(r){
  const s = new T.Scene();
  s.add(new T.Mesh(new T.BoxGeometry(12, 12, 12), new T.MeshBasicMaterial({ color: 0x5c5852, side: T.BackSide })));
  const panel = (x, y, z, w, h, c, k) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k), side: T.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  panel(0, 5.5, 0, 7, 7, 0xffffff, 2.4); panel(4.5, 2.5, 3.5, 4, 4, 0xfff1dd, 5); panel(-5, 1.5, 2, 3, 5, 0xdde8ff, 2); panel(0, 1.5, 5.5, 4, 3, 0xffffff, 1.6);
  const pm = new T.PMREMGenerator(r), t = pm.fromScene(s, .04).texture; pm.dispose();
  s.traverse(o => { if (o.geometry) { o.geometry.dispose(); o.material.dispose(); } });
  return t;
}
function addLights(sc, shadowSize){
  sc.add(new T.HemisphereLight(0xFFF4E6, 0x8A7F9A, .5));
  const key = new T.DirectionalLight(0xFFF1DC, 2.1); key.position.set(2.4, 4.4, 3.6); key.target.position.set(0, .2, 0);
  key.castShadow = true; key.shadow.mapSize.set(shadowSize, shadowSize);
  const c = key.shadow.camera; c.left = -3.2; c.right = 3.2; c.top = 3; c.bottom = -2.2; c.near = .5; c.far = 14;
  key.shadow.bias = -.0004; key.shadow.normalBias = .02; key.shadow.radius = 5;
  sc.add(key, key.target);
  const fill = new T.DirectionalLight(0xCFE2FF, .4); fill.position.set(-3.6, 2.2, 2.6); sc.add(fill);
  return key;
}
const scene = new T.Scene();
scene.background = new T.Color(0x9ED8CA);
scene.environment = makeEnv(renderer);
const small = Math.min(window.innerWidth, window.innerHeight) < 600;
const keyLight = addLights(scene, small ? 1024 : 2048);
const camera = new T.PerspectiveCamera(30, 1, .5, 60);

/* ---- 방 ---- */
const room = { neon: null, neonG: null, neonTex: null, shelf: null, ring: null, ringLight: null, award: null, bulbs: [], micLed: null };
(function buildRoom(){
  // 벽: 민트색 물방울무늬
  const wallT = tex(256, 256, (c, w, h) => { c.fillStyle = '#A6DDD0'; c.fillRect(0, 0, w, h); c.fillStyle = 'rgba(255,255,255,.55)'; [[64, 64], [192, 192]].forEach(([x, y]) => { c.beginPath(); c.arc(x, y, 14, 0, TAU); c.fill(); }); }, { repeat: [16, 9] });
  scene.add(mesh(new T.PlaneGeometry(18, 10), new T.MeshStandardMaterial({ map: wallT, roughness: .95 }), { p: [0, 2.6, -2.4], cast: false }));
  // 식탁: 빨간 체크무늬 식탁보
  const topT = clothTex().clone(); topT.repeat.set(8 * 2.9, 2 * 2.9); topT.needsUpdate = true;
  const skirtT = clothTex().clone(); skirtT.repeat.set(8 * 2.9, 3.4 * 2.9); skirtT.needsUpdate = true;
  const clothO = { roughness: .95, bumpMap: bumpTex(), bumpScale: .12 };
  scene.add(mesh(new T.PlaneGeometry(8, 2), new T.MeshStandardMaterial(Object.assign({ map: topT }, clothO)), { p: [0, 0, .3], r: [-PI / 2, 0, 0], cast: false }));
  scene.add(mesh(new T.PlaneGeometry(8, 3.4), new T.MeshStandardMaterial(Object.assign({ map: skirtT, color: 0xdcdcdc }, clothO)), { p: [0, -1.7, 1.3], cast: false }));
  scene.add(mesh(new T.CylinderGeometry(.02, .02, 8, 8), new T.MeshStandardMaterial({ color: 0xF3D9D2, roughness: .95 }), { p: [0, -.02, 1.3], r: [0, 0, PI / 2], cast: false }));
  // 선반
  const wood = new T.MeshStandardMaterial({ map: woodTex(), roughness: .6 }), shelf = new T.Group();
  scene.add(shelf); room.shelf = shelf;
  shelf.add(mesh(new T.BoxGeometry(1.3, .05, .32), wood, { p: [-1.42, .98, -2.23] }));
  [-1.95, -.9].forEach(x => shelf.add(mesh(new T.BoxGeometry(.04, .16, .26), wood, { p: [x, .88, -2.26] })));
  // 화분
  const plant = new T.Group(); plant.add(mesh(new T.CylinderGeometry(.09, .065, .14, 16), new T.MeshStandardMaterial({ color: 0xD9825B, roughness: .8 }), { p: [0, .07, 0] }));
  const leafM = new T.MeshStandardMaterial({ color: 0x3FA35A, roughness: .5 });
  for (let i = 0; i < 7; i++) { const a = i / 7 * TAU; plant.add(mesh(sph(), leafM, { p: [Math.cos(a) * .07, .2 + (i % 2) * .05, Math.sin(a) * .07], s: [.035, .11, .06], r: [Math.sin(a) * .5, a, Math.cos(a) * .5] })); }
  plant.position.set(-1.42, 1.005, -2.2); shelf.add(plant);
  // 곰 인형
  const bear = new T.Group(), fur = new T.MeshPhysicalMaterial({ color: 0xE8C9A0, roughness: .95, sheen: 1, sheenColor: 0xffffff, sheenRoughness: .6 }), inkM = std('ink', { color: 0x2B2140, roughness: .2 });
  bear.add(mesh(sph(), fur, { p: [0, .11, 0], s: [.11, .12, .1] })); bear.add(mesh(sph(), fur, { p: [0, .27, 0], s: .09 }));
  [-1, 1].forEach(s => { bear.add(mesh(sph(), fur, { p: [s * .07, .345, 0], s: .034 })); bear.add(mesh(sph(), fur, { p: [s * .1, .13, .05], s: [.035, .05, .035] })); bear.add(mesh(sph(), fur, { p: [s * .06, .02, .07], s: [.04, .03, .05] })); bear.add(mesh(sph(), inkM, { p: [s * .032, .285, .08], s: .011, cast: false })); });
  bear.add(mesh(sph(), new T.MeshStandardMaterial({ color: 0xFFF3E0, roughness: .9 }), { p: [0, .255, .075], s: [.035, .028, .025] })); bear.add(mesh(sph(), inkM, { p: [0, .265, .098], s: .01, cast: false }));
  bear.position.set(-1.08, 1.005, -2.2); bear.rotation.y = .25; shelf.add(bear);
  // 실버 버튼 액자 (선반 위)
  const aw = new T.Group();
  aw.add(mesh(new T.BoxGeometry(.34, .42, .03), new T.MeshStandardMaterial({ color: 0x3A2E52, roughness: .5 })));
  aw.add(mesh(new T.BoxGeometry(.28, .36, .012), new T.MeshStandardMaterial({ color: 0x1D1730, roughness: .8 }), { p: [0, 0, .012] }));
  const silver = new T.MeshStandardMaterial({ color: 0x8C8A96, roughness: .8, metalness: 0 });
  const btn = mesh(new T.CapsuleGeometry(.05, .1, 6, 16), silver, { p: [0, .03, .03], r: [0, 0, PI / 2], s: [1, 1, .4] });
  const tri = mesh(new T.CylinderGeometry(.03, .03, .012, 3), new T.MeshStandardMaterial({ color: 0x55526A, roughness: .6 }), { p: [0, .03, .052], r: [PI / 2, 0, 0], order: 'ZXY' });
  tri.rotation.set(PI / 2, -PI / 2, 0);
  const prize = grp(btn, tri, mesh(new T.BoxGeometry(.16, .035, .008), silver, { p: [0, -.11, .02] }));
  const lockM = new T.MeshStandardMaterial({ color: 0xA9A5BC, roughness: .35, metalness: .6 });
  const lock = grp(mesh(new T.BoxGeometry(.15, .12, .04), lockM, { p: [0, -.03, .035] }), mesh(new T.TorusGeometry(.045, .014, 8, 22, PI), lockM, { p: [0, .03, .035] }),
    mesh(sph(), std('ink', { color: 0x2B2140, roughness: .2 }), { p: [0, -.02, .056], s: [.016, .016, .006], cast: false }), mesh(new T.BoxGeometry(.012, .04, .006), std('ink', { color: 0x2B2140, roughness: .2 }), { p: [0, -.045, .056], cast: false }));
  prize.visible = false; aw.add(prize, lock);
  aw.position.set(-1.79, 1.005 + .2, -2.3); aw.rotation.x = -.14; shelf.add(aw);
  room.award = { g: aw, silver, tri, prize, lock };
  // 채널 이름 네온사인
  const nc = document.createElement('canvas'); nc.width = 1024; nc.height = 300;
  room.neonTex = new T.CanvasTexture(nc); room.neonTex.colorSpace = T.SRGBColorSpace; room.neonTex.anisotropy = 4;
  const neon = new T.Group();
  neon.add(mesh(new T.BoxGeometry(1.42, .46, .05), new T.MeshStandardMaterial({ color: 0x2B2140, roughness: .6 })));
  room.neon = mesh(new T.PlaneGeometry(1.36, .4), new T.MeshBasicMaterial({ map: room.neonTex, transparent: true, toneMapped: false }), { p: [0, 0, .028], cast: false, recv: false });
  neon.add(room.neon); neon.position.set(1.33, 1.0, -2.35); neon.rotation.z = .06; scene.add(neon); room.neonG = neon;
  // 꼬마전구 줄
  const bulbM = new T.MeshStandardMaterial({ color: 0xFFF1C2, emissive: 0xFFD27A, emissiveIntensity: 1.6, roughness: .4 }), wire = [];
  for (let i = 0; i <= 18; i++) { const k = i / 18, x = lerp(-4.2, 4.2, k), y = 2.15 - Math.sin(((k * 3) % 1) * PI) * .26; wire.push(v3(x, y, -2.33)); if (i % 1 === 0) { const b = mesh(sph(), bulbM, { p: [x, y - .05, -2.3], s: .038, cast: false }); room.bulbs.push(b); scene.add(b); } }
  scene.add(mesh(new T.TubeGeometry(new T.CatmullRomCurve3(wire), 80, .006, 5), new T.MeshStandardMaterial({ color: 0x4A4460, roughness: .7 }), { cast: false }));
  // 링 라이트
  const ring = new T.Group(), dark = new T.MeshStandardMaterial({ color: 0x2B2140, roughness: .5, metalness: .3 });
  const glow = new T.MeshStandardMaterial({ color: 0xF4F2EA, emissive: 0xFFF6DC, emissiveIntensity: .12, roughness: .4 });
  ring.add(mesh(new T.CylinderGeometry(.022, .022, 3.2, 10), dark, { p: [0, -1.6 + 1.0, 0], cast: false }));
  ring.add(mesh(new T.TorusGeometry(.4, .06, 14, 44), dark, { p: [0, 1.45, -.02], cast: false }));
  ring.add(mesh(new T.TorusGeometry(.4, .046, 14, 44), glow, { p: [0, 1.45, .012], cast: false }));
  ring.position.set(2.95, -.3, -1.5); ring.rotation.y = -.6; scene.add(ring);
  room.ring = glow;
  room.ringLight = new T.PointLight(0xFFF3D6, 0, 9, 1.6); room.ringLight.position.set(2.6, 1.15, -1.1); scene.add(room.ringLight);
  // ASMR 마이크
  const mic = new T.Group(), metal = new T.MeshStandardMaterial({ color: 0x8A869C, metalness: .85, roughness: .35 });
  mic.add(mesh(new T.CylinderGeometry(.1, .11, .022, 24), dark, { p: [0, .011, 0] }));
  mic.add(mesh(new T.CylinderGeometry(.012, .012, .26, 8), dark, { p: [0, .14, 0] }));
  const capG = grp(mesh(new T.CapsuleGeometry(.058, .1, 8, 18), new T.MeshStandardMaterial({ color: 0x9E9AB0, metalness: .8, roughness: .45, bumpMap: bumpTex(), bumpScale: .8 })), mesh(new T.CylinderGeometry(.061, .061, .022, 20), dark, { p: [0, -.02, 0] }), mesh(new T.CylinderGeometry(.04, .03, .05, 14), metal, { p: [0, -.11, 0] }));
  room.micLed = mesh(sph(), new T.MeshStandardMaterial({ color: 0x55526A, emissive: 0xFF2E63, emissiveIntensity: 0, roughness: .3 }), { p: [0, -.02, .062], s: .012, cast: false });
  capG.add(room.micLed); capG.position.set(0, .36, .02); capG.rotation.x = -.35; mic.add(capG);
  mic.position.set(-.13, 0, -.08); scene.add(mic);
})();
function drawNeon(text, live){
  const c = room.neonTex.image, g = c.getContext('2d'), w = c.width, h = c.height;
  g.clearRect(0, 0, w, h);
  let size = 170; g.textAlign = 'center'; g.textBaseline = 'middle';
  const font = s => `${s}px "Bagel Fat One","Jua",sans-serif`;
  g.font = font(size); while (size > 50 && g.measureText(text).width > w - 110) { size -= 8; g.font = font(size); }
  if (live) { g.shadowColor = '#FF2E63'; g.shadowBlur = 46; g.fillStyle = '#FF7AA5'; g.fillText(text, w / 2, h / 2 + 6); g.fillText(text, w / 2, h / 2 + 6); g.shadowBlur = 14; g.fillStyle = '#fff'; g.fillText(text, w / 2, h / 2 + 6); }
  else { g.shadowBlur = 0; g.fillStyle = '#9C8DB5'; g.fillText(text, w / 2, h / 2 + 6); }
  g.shadowBlur = 0; room.neonTex.needsUpdate = true;
}

/* ---- 인테리어: 방을 꾸미는 물건 ---- */
const mat = (color, o) => new T.MeshStandardMaterial(Object.assign({ color, roughness: .7 }, o));
const DECO = {
  frame(){   // 그림 액자 두 개
    const wood = mat(0xF6E7C8, { roughness: .5 });
    const pic = (w, h, draw) => grp(mesh(new T.BoxGeometry(w + .06, h + .06, .03), wood), mesh(new T.PlaneGeometry(w, h), new T.MeshStandardMaterial({ map: tex(128, 128, draw), roughness: .9 }), { p: [0, 0, .017], cast: false }));
    const a = pic(.3, .38, (c, w, h) => { c.fillStyle = '#FFE9A8'; c.fillRect(0, 0, w, h); c.fillStyle = '#FF6F9C'; c.beginPath(); c.arc(47, 52, 20, 0, TAU); c.arc(81, 52, 20, 0, TAU); c.fill(); c.beginPath(); c.moveTo(29, 61); c.lineTo(99, 61); c.lineTo(64, 104); c.fill(); });
    const b = pic(.27, .27, (c, w, h) => { c.fillStyle = '#BFE6FF'; c.fillRect(0, 0, w, h); c.fillStyle = '#F2B24A'; c.beginPath(); c.arc(64, 66, 44, 0, TAU); c.fill(); c.fillStyle = '#FFE08A'; c.beginPath(); c.arc(64, 66, 36, 0, TAU); c.fill(); c.fillStyle = '#D8362B'; [[50, 52], [80, 58], [60, 82], [84, 84], [44, 74]].forEach(([x, y]) => { c.beginPath(); c.arc(x, y, 8, 0, TAU); c.fill(); }); });
    a.position.set(-.22, 0, 0); a.rotation.z = .04; b.position.set(.24, .1, 0); b.rotation.z = -.05;
    return grp(a, b);
  },
  vase(){    // 꽃병
    const g = new T.Group(), green = mat(0x4FA548), cols = [0xFF8FB3, 0xFFFFFF, 0xFFB03A];
    g.add(mesh(lathe([[0, 0], [.05, 0], [.078, .06], [.064, .14], [.036, .19], [.046, .225], [.036, .225], [.028, .19], [0, .19]], 28), new T.MeshPhysicalMaterial({ color: 0x8EC5F2, roughness: .2, clearcoat: .8, side: T.DoubleSide })));
    [[-.07, .44, 0], [.01, .52, -.02], [.08, .41, .02]].forEach((p, i) => {
      g.add(rod(v3(0, .2, 0), v3(p[0], p[1], p[2]), .007, green));
      const f = new T.Group(), pm = mat(cols[i], { roughness: .5 });
      for (let j = 0; j < 6; j++) { const a = j / 6 * TAU; f.add(mesh(sph(), pm, { p: [Math.cos(a) * .034, Math.sin(a) * .034, 0], s: [.024, .024, .012] })); }
      f.add(mesh(sph(), mat(0xFFD23F), { s: .02, p: [0, 0, .006] })); f.position.set(p[0], p[1], p[2] + .01); g.add(f);
    });
    return g;
  },
  lamp(){    // 달 무드등 (작은 받침 위)
    const g = new T.Group();
    g.add(mesh(new T.BoxGeometry(.4, .03, .2), mat(0xE9C590, { roughness: .6 })));
    g.add(mesh(new T.CylinderGeometry(.06, .075, .04, 20), mat(0x8A6A4A), { p: [0, .035, 0] }));
    g.add(mesh(sph(), new T.MeshStandardMaterial({ color: 0xFFF3C4, emissive: 0xFFD66B, emissiveIntensity: 1.5, roughness: .6, bumpMap: bumpTex(), bumpScale: .6 }), { p: [0, .18, 0], s: .14, cast: false }));
    return g;
  },
  cat(){     // 고양이 인형
    const g = new T.Group(), fur = new T.MeshPhysicalMaterial({ color: 0xFFF6EA, roughness: .95, sheen: 1, sheenColor: 0xffffff, sheenRoughness: .6 }), or = new T.MeshPhysicalMaterial({ color: 0xF2A24A, roughness: .95, sheen: 1, sheenRoughness: .6 }), ink = std('ink', { color: 0x2B2140, roughness: .2 });
    g.add(mesh(sph(), fur, { p: [0, .12, 0], s: [.115, .13, .1] })); g.add(mesh(sph(), fur, { p: [0, .3, .02], s: [.105, .095, .095] }));
    [-1, 1].forEach(k => { g.add(mesh(new T.ConeGeometry(.036, .07, 4), k < 0 ? or : fur, { p: [k * .062, .39, .02], r: [0, PI / 4, -k * .25] })); g.add(mesh(sph(), ink, { p: [k * .04, .31, .108], s: .012, cast: false })); g.add(mesh(sph(), fur, { p: [k * .055, .03, .08], s: [.036, .03, .045] })); });
    g.add(mesh(sph(), mat(0xFF8FB3), { p: [0, .285, .112], s: [.012, .009, .008], cast: false }));
    g.add(mesh(sph(), or, { p: [.05, .345, .03], s: [.06, .05, .07] }));
    g.add(rod(v3(.09, .04, -.03), v3(.19, .17, -.05), .022, or));
    return g;
  },
  plant(){   // 큰 화분
    const g = new T.Group(), leaf = mat(0x3FA35A, { roughness: .5 }), stem = mat(0x6B8F4E), r = rng(31);
    g.add(mesh(new T.CylinderGeometry(.19, .13, .3, 24), new T.MeshPhysicalMaterial({ color: 0xF6F3EC, roughness: .3, clearcoat: .5 }), { p: [0, .15, 0] }));
    g.add(mesh(new T.CylinderGeometry(.17, .17, .02, 24), mat(0x5A4030, { roughness: .95 }), { p: [0, .295, 0] }));
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * TAU + r() * .4, h = .6 + r() * .6, out = .14 + r() * .2, tip = v3(Math.cos(a) * out, .3 + h, Math.sin(a) * out * .6);
      g.add(rod(v3(0, .3, 0), tip, .012, stem));
      g.add(mesh(sph(), leaf, { p: [tip.x * 1.15, tip.y + .05, tip.z * 1.15], s: [.11, .17, .03], r: [Math.sin(a) * .5, -a + PI / 2, Math.cos(a) * -.5] }));
    }
    return g;
  },
  led(){     // LED 조명 (가게 그림용: 조명 띠)
    const g = new T.Group(), cols = [0xFF5FA8, 0xFFC531, 0x4FC38A, 0x4D9DE0, 0xB56BE0];
    g.add(mesh(new T.BoxGeometry(.62, .03, .05), mat(0x2B2140, { roughness: .5 })));
    cols.forEach((c, i) => g.add(mesh(sph(), new T.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 1.6, roughness: .4 }), { p: [(i - 2) * .13, .04, 0], s: .045, cast: false })));
    return g;
  }
};
const decoL = new T.Group(), decoR = new T.Group(), decoOn = {};
scene.add(decoL, decoR);
const DECO_AT = {
  frame(){ const g = DECO.frame(); g.position.set(1.3, .4, -2.37); decoR.add(g); return g; },
  vase(){ const g = DECO.vase(); g.position.set(-1.55, 0, -.34); decoL.add(g); return g; },
  lamp(){ const g = DECO.lamp(); g.position.set(-1.15, .28, -2.27); decoL.add(g); return g; },
  cat(){ const g = DECO.cat(); g.position.set(1.66, 0, -.3); g.rotation.y = -.35; decoR.add(g); return g; },
  plant(){ const g = DECO.plant(); g.position.set(-1.97, -.8, -2.05); decoL.add(g); return g; },
  led(){     // 벽 아래쪽이 분홍빛으로 물든다
    const t = tex(8, 128, (c, w, h) => { const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(180,107,224,0)'); gr.addColorStop(.45, 'rgba(214,100,214,.28)'); gr.addColorStop(1, 'rgba(255,95,168,.75)'); c.clearRect(0, 0, w, h); c.fillStyle = gr; c.fillRect(0, 0, w, h); });
    const g = mesh(new T.PlaneGeometry(18, 2.6), new T.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false }), { p: [0, .35, -2.39], cast: false, recv: false });
    scene.add(g); return g;
  }
};
function setDeco(ids){
  const want = new Set(ids || []);
  Object.keys(DECO_AT).forEach(id => { if (want.has(id) && !decoOn[id]) decoOn[id] = DECO_AT[id](); if (decoOn[id]) decoOn[id].visible = want.has(id); });
}

/* ---- 주인공과 식탁 위 ---- */
let person = null, mouth = 'smile', lookX = 0, chewT0 = 0;
const state = { name: '내 채널', live: false, av: null };
function setAvatar(av){
  if (person) { scene.remove(person); dispose(person); }
  state.av = Object.assign({}, av);
  person = buildPerson(av); person.position.set(0, 0, -.55); scene.add(person);
  setMouth(mouth);
}
function setMouth(m){
  mouth = m; if (!person) return;
  const u = person.userData;
  u.smile.visible = m === 'smile'; u.open.visible = m === 'open'; u.chew.visible = m === 'chew'; u.blow.visible = m === 'blow';
  u.eyesOpen.visible = m !== 'chew'; u.eyesHappy.visible = m === 'chew';
  if (m === 'chew') chewT0 = performance.now();
}
function setName(text){
  if (text === state.name && state.drawn) return;
  state.name = text; state.drawn = true; drawNeon(text, state.live); loadNeonFont(text);
}
function loadNeonFont(text){ if (document.fonts && document.fonts.load) document.fonts.load('80px "Bagel Fat One"', text).then(() => { if (state.name === text) drawNeon(text, state.live); }).catch(() => {}); }
function setLive(on){
  if (on === state.live) return; state.live = on;
  if (!on) { putDown(0); putDown(1); }
  drawNeon(state.name, on);
  room.ring.emissiveIntensity = on ? 3.2 : .12; room.ringLight.intensity = on ? 9 : 0;
  room.micLed.material.emissiveIntensity = on ? 3 : 0;
  renderer.toneMappingExposure = on ? 1.02 : .96;
}
function setSilver(on){
  const a = room.award; if (!a) return;
  a.prize.visible = !!on; a.lock.visible = !on;
  a.silver.color.set(on ? 0xE9EDF3 : 0x8C8A96); a.silver.metalness = on ? 1 : 0; a.silver.roughness = on ? .2 : .8;
  a.tri.material.color.set(on ? 0xffffff : 0x55526A);
}

const items = new Map();   // 음식 id → { obj, sig, slot, x, drop, out }
const ghosts = SX.map(x => { const p = plate(); p.position.set(x, 0, FZ); scene.add(p); return p; });
const leaving = [], flights = [];
const sigOf = it => JSON.stringify([it.kind, it.variant, it.fruits, it.tops, it.level, it.ings]);
function showBites(e, b){ e.want = null; e.shown = b; if (e.obj.userData.setBites) e.obj.userData.setBites(b, e.max); }

/* ---- 손에 든 음식 (탕후루 꼬치, 핫도그): 한번 들면 내려놓지 않고 계속 들고 먹는다 ---- */
const hold = [null, null], putting = [], fading = [], strands = [];
const Qh = new T.Quaternion(), Qm = new T.Quaternion(), Ph = v3(), Pm = v3(), dv = v3(), cutW = v3(), midW = v3(), gripV = v3();
const gripOf = (h, side) => { gripV.copy(h.grip); if (h.twoSided && !side) gripV.x *= -1; return gripV; };   // 잔은 손이 있는 쪽 옆면을 잡는다
const holdOf = e => hold[0] && hold[0].e === e ? 0 : hold[1] && hold[1].e === e ? 1 : -1;
function putDown(side){   // 다른 음식을 집으려고, 들고 있던 것을 제자리에 내려놓는다
  const H = hold[side]; if (!H) return; hold[side] = null; H.e.biting = false;
  if (H.phase !== 'reach') putting.push({ H, t0: performance.now(), P: H.part.position.clone(), Q: H.part.quaternion.clone() });
}
function settle(H){ const h = H.h; H.e.obj.add(H.part); H.part.position.copy(h.homeP); H.part.quaternion.copy(h.homeQ); H.part.scale.setScalar(h.k); }
function forget(e){       // 음식이 통째로 바뀔 때: 들고 있던 것도 치운다
  [0, 1].forEach(i => { const H = hold[i]; if (H && H.e === e) { hold[i] = null; if (H.phase !== 'reach') { scene.remove(H.part); dispose(H.part); } } });
  for (let i = putting.length - 1; i >= 0; i--) if (putting[i].H.e === e) { scene.remove(putting[i].H.part); dispose(putting[i].H.part); putting.splice(i, 1); }
}
function letGo(e, now){   // 다 먹었을 때: 손에 든 빈 꼬치가 작아지며 사라진다
  const i = holdOf(e);
  if (i >= 0) { const H = hold[i]; hold[i] = null; if (H.phase !== 'reach') fading.push({ part: H.part, k: H.h.k, t0: now }); }
  for (let j = putting.length - 1; j >= 0; j--) if (putting[j].H.e === e) { fading.push({ part: putting[j].H.part, k: putting[j].H.h.k, t0: now }); putting.splice(j, 1); }
}
function placeRod(m, A, B, r){ _d.subVectors(B, A); const len = Math.max(1e-4, _d.length()); m.position.copy(A).addScaledVector(_d, .5); m.quaternion.setFromUnitVectors(UP, _d.normalize()); m.scale.set(r, len, r); m.visible = true; }
function cheesePull(k){   // 치즈가 입과 핫도그 사이에서 쭉 늘어났다가 끊어진다
  if (!strands.length) for (let i = 0; i < 4; i++) { const m = mesh(geoOf('unitCyl', () => new T.CylinderGeometry(1, 1, 1, 8)), phy('melt', { color: 0xFFDD66, roughness: .3, clearcoat: .5 }), { cast: false }); m.visible = false; scene.add(m); strands.push(m); }
  const r = lerp(.02, .004, k);
  for (let j = 0; j < 2; j++) {
    const dx = (j ? .013 : -.013);
    q.copy(cutW); q.x += dx * .6; Pm.copy(mouthW); Pm.x += dx; Pm.z += .02;
    midW.copy(q).lerp(Pm, .5); midW.y -= .035 + k * .09 + j * .02;
    placeRod(strands[j * 2], q, midW, r); placeRod(strands[j * 2 + 1], midW, Pm, r);
  }
}
function setTable(table, dropId){
  const now = performance.now(), seen = new Set();
  table.forEach((it, i) => {
    seen.add(it.id);
    let e = items.get(it.id);
    if (e && e.sig !== sigOf(it)) { forget(e); scene.remove(e.obj); dispose(e.obj); items.delete(it.id); e = null; }
    if (!e) {
      const obj = mkFood(it, {}); obj.position.set(SX[i], 0, FZ); scene.add(obj);
      e = { obj, sig: sigOf(it), slot: i, drop: it.id === dropId ? now : 0, max: maxOf(it) };
      items.set(it.id, e);
    }
    e.slot = i;
    const b = it.bites == null ? e.max : it.bites;
    if (e.obj.userData.hold && e.shown != null && b < e.shown) e.want = b; else showBites(e, b);
  });
  items.forEach((e, id) => { if (!seen.has(id)) { items.delete(id); e.out = now; leaving.push(e); letGo(e, now); } });
  ghosts.forEach((p, i) => { p.visible = i >= table.length; });
  layoutDOM();
}

/* ---- 화면 맞추기 ---- */
const DIR = v3(0, Math.sin(.36), Math.cos(.36)), target = v3(0, .6, .1), tmp = v3();
const KEY = [v3(0, 1.82, -.55), v3(-.5, 1.72, -.55), v3(.5, 1.72, -.55), v3(-1.5, .1, FZ), v3(1.5, .1, FZ), v3(-1.42, .6, FZ - .2), v3(1.42, .6, FZ - .2), v3(-1.4, 0, 1.0), v3(1.4, 0, 1.0), v3(0, 0, 1.0)];
let W = 0, H = 0;
function fit(){
  const w = stage.clientWidth, h = stage.clientHeight;
  if (!w || !h) return;
  W = w; H = h;
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  const top = 1 - 2 * Math.min(.12, 20 / h), bot = -1 + 2 * Math.min(.2, 34 / h), side = .955, tanH = Math.tan(camera.fov * PI / 360);
  const place = d => {
    let lo = 0, hi = 0, wide = 0;
    for (let k = 0; k < 4; k++) {
      camera.position.copy(target).addScaledVector(DIR, d); camera.lookAt(target); camera.updateMatrixWorld();
      lo = 9; hi = -9; wide = 0;
      KEY.forEach(p => { tmp.copy(p).project(camera); lo = Math.min(lo, tmp.y); hi = Math.max(hi, tmp.y); wide = Math.max(wide, Math.abs(tmp.x)); });
      const slack = Math.max(0, (top - bot) - (hi - lo));
      target.y += ((lo + hi) / 2 - ((top + bot) / 2 - slack * .3)) * d * tanH;   // 가운데보다 조금 아래로: 남는 자리는 벽 쪽에
    }
    return wide <= side && hi - lo <= top - bot;
  };
  let a = 3, b = 18;
  for (let i = 0; i < 16; i++) { const m = (a + b) / 2; if (place(m)) b = m; else a = m; }
  place(b);
  tmp.set(1, 1, -2.35).project(camera);
  const halfW = tmp.x > .01 ? 1 / tmp.x : 3;   // 벽에서 화면 끝까지의 거리
  room.shelf.position.x = 1.42 - clamp(halfW - .74, 1.12, 1.42);
  room.neonG.position.x = clamp(halfW - .78, 1.08, 1.33);
  decoL.position.x = room.shelf.position.x; decoR.position.x = room.neonG.position.x - 1.33;
  layoutDOM();
}
const toPx = p => { tmp.copy(p).project(camera); return { x: (tmp.x + 1) / 2 * W, y: (1 - tmp.y) / 2 * H }; };
// 눌러야 하는 버튼과 이름표를 3D 음식 위에 맞춰 놓는다
function layoutDOM(){
  if (!W) return;
  const box = document.getElementById('items'), tb = document.getElementById('table');
  if (!box || !tb) return;
  camera.updateMatrixWorld();
  const back = toPx(v3(0, 0, -.7));
  tb.style.height = Math.max(40, Math.round(H - back.y)) + 'px';
  const off = H - tb.offsetHeight;   // #items 는 #table 을 꽉 채운다
  Array.from(box.children).forEach((el, i) => {
    if (i > 2) return;
    const x = SX[i], tang = el.classList.contains('tang'), slot = el.classList.contains('slot');
    const l = toPx(v3(x - .47, 0, FZ + .1)), r = toPx(v3(x + .47, 0, FZ + .1)), t = toPx(v3(x, slot ? .12 : tang ? .92 : .46, FZ - .25)), bt = toPx(v3(x, 0, FZ + .47));
    el.style.left = Math.round(l.x) + 'px'; el.style.width = Math.round(r.x - l.x) + 'px';
    el.style.top = Math.round(t.y - off) + 'px'; el.style.height = Math.round(bt.y - t.y) + 'px';
  });
  const aw = document.getElementById('award');
  if (aw && room.award) { room.shelf.updateMatrixWorld(true); const p = toPx(room.award.g.getWorldPosition(v3())); aw.style.left = Math.round(p.x) + 'px'; aw.style.top = Math.round(p.y) + 'px'; }
}
function spot(id){ const e = items.get(id); return toPx(e ? v3(e.obj.position.x, e.obj.userData.top || .25, FZ) : v3(0, .25, FZ)); }
const mouthW = v3();
function mouthXY(){ if (!person) return { x: W / 2, y: H * .4 }; person.updateWorldMatrix(true, true); return toPx(person.userData.anchor.getWorldPosition(mouthW)); }

/* ---- 입김: 후후 불면 입에서 음식 쪽으로 나가고, 음식의 김도 같이 날린다 ---- */
const BLOW = 720, puffs = []; let puffT = 0;
function puff(x, y, z, vx, vy, vz, size, life, op){
  let p = puffs.find(k => !k.s.visible);
  if (!p) { if (puffs.length > 30) return; p = { s: new T.Sprite(new T.SpriteMaterial({ map: steamTex(), transparent: true, opacity: 0, depthWrite: false, toneMapped: false })), v: v3() }; scene.add(p.s); puffs.push(p); }
  p.s.visible = true; p.s.position.set(x, y, z); p.v.set(vx, vy, vz); p.size = size; p.life = life; p.op = op; p.t0 = performance.now(); p.last = p.t0;
}
function movePuffs(t){
  puffs.forEach(p => {
    if (!p.s.visible) return;
    const k = (t - p.t0) / p.life; if (k >= 1) { p.s.visible = false; return; }
    p.s.position.addScaledVector(p.v, Math.max(0, t - p.last) / 1000); p.last = t;
    const sc = p.size * (.5 + Math.max(0, k) * 1.5); p.s.scale.set(sc, sc, 1); p.s.material.opacity = Math.sin(clamp(k, 0, 1) * PI) * p.op;
  });
}
const J = a => (Math.random() - .5) * a;
function hotPuffs(t, F, blowing){   // F: 들고 있는 음식의 자리
  if (t - puffT < 65) return; puffT = t;
  if (blowing) {
    dv.subVectors(F, mouthW).normalize();
    puff(mouthW.x, mouthW.y, mouthW.z + .03, dv.x * .7 + J(.15), dv.y * .7 + J(.15), dv.z * .7 + .2, .11, 520, .75);
    puff(F.x + J(.08), F.y + .05, F.z + .06, dv.x * .6 + J(.3), .25, .5, .14, 560, .5);
  } else puff(F.x + J(.08), F.y + .06, F.z + .03, J(.08), .42, 0, .12, 620, .5);
}

/* ---- 한입 먹기: 조각이 음식에서 입으로 날아간다 ---- */
// onBlow 를 주면 뜨거운 음식이다: 입 앞에서 멈춰 후후 분 다음에 먹는다 (불기 시작할 때 onBlow 를 부른다)
function bite(it, piece, onBlow){
  const hot = typeof onBlow === 'function', wait = hot ? BLOW : 0, tell = ms => { if (hot) setTimeout(onBlow, ms); };
  const reach = 190, dur = 440;   // 손 뻗기 → 입으로 가져가기
  try {
    const e = items.get(it.id), from = e ? v3(e.obj.position.x * .93, (e.obj.userData.top || .25) * .8, FZ - .1) : v3(0, .25, FZ - .1);
    // 왼쪽 음식은 왼손, 나머지는 오른손. 젓가락·포크는 손잡이 끝을 잡는다
    const side = from.x < -.3 ? 0 : 1, s = side ? 1 : -1, tool = toolOf(it);
    const h = e && e.obj.userData.hold;
    if (h) {   // 탕후루·핫도그: 통째로 들어서 먹고, 먹은 뒤에도 계속 들고 있는다
      const now = performance.now();
      let i = holdOf(e), H = i >= 0 ? hold[i] : null, total = 380;
      if (!H) {
        i = side; putDown(i);
        const j = putting.findIndex(p => p.H.e === e);
        if (j >= 0) { H = putting[j].H; putting.splice(j, 1); }   // 내려놓던 것을 다시 집는다
        else { if (!h.homeP) { h.homeP = h.part.position.clone(); h.homeQ = h.part.quaternion.clone(); } H = { e, h, part: h.part, phase: 'reach', A: { P: v3(), Q: new T.Quaternion() } }; total = 190 + 440; }
        hold[i] = H;
      }
      if (H.phase !== 'reach') { H.A.P.copy(H.part.position); H.A.Q.copy(H.part.quaternion); H.phase = 'toMouth'; H.dur = 380; }
      H.hot = hot; if (hot) total += 200; tell(total - 200);
      H.t0 = now; H.pre = e.shown == null ? e.max : e.shown; e.biting = true;
      lookX = i ? .3 : -.3;
      return new Promise(res => setTimeout(res, total + wait));
    }
    putDown(side);
    const m = mkBite(it, piece); m.position.copy(from); m.visible = false; scene.add(m);
    lookX = clamp(from.x, -1, 1);
    flights.push({ m, from, t0: performance.now(), reach, dur, hot, side, sx: tool && s < 0 ? -1 : 1, off: tool === 'chop' ? v3(s * .31, .4, .11) : tool ? v3(s * .26, .33, .1) : v3(s * .045, -.075, .05) });
    tell(reach + 340);
  } catch (err) {}
  return new Promise(res => setTimeout(res, reach + dur + wait + (hot ? 100 : 0)));
}

/* ---- 매 장면 ---- */
const q = v3(), goals = [v3(), v3()], armGoal = [null, null];
let frame = 0, raf = 0;
function tick(now){
  raf = requestAnimationFrame(tick);
  if (document.hidden || !W) return;
  try { draw(now); } catch (e) {}
}
function draw(now){
  const busy = flights.length || leaving.length || hold[0] || hold[1] || putting.length || fading.length || mouth !== 'smile' || (person && (Math.abs(person.rotation.x) > .002 || person.userData.arms.some(a => a.cur.distanceToSquared(a.rest) > 1e-5))) || Array.from(items.values()).some(e => e.drop || Math.abs(e.obj.position.x - SX[e.slot]) > .002);
  if (!busy && (frame++ & 1)) return;   // 가만히 있을 때는 절반만 그려서 배터리를 아낀다
  const t = now;
  // 주인공: 숨쉬기, 눈 깜빡임, 씹기
  if (person) {
    const u = person.userData, h = u.head;
    const br = Math.sin(t * .0019);
    u.body.scale.set(1 + br * .006, 1 + br * .012, .68 + br * .008);
    let rx = Math.sin(t * .0011) * .02, ry = Math.sin(t * .0007) * .04, y = 1.07 + br * .008, rz = Math.sin(t * .0009) * .015;
    if (mouth === 'open') { rx += .2; ry += lookX * .28; }
    if (mouth === 'chew') { const c = Math.sin((t - chewT0) * .022); y += c * .012; rx += .06 + c * .03; u.chew.scale.set(1, 1 + c * .25, 1 + Math.abs(c) * .5); u.cheeks.forEach(k => k.scale.setScalar(.058 * (1.35 + c * .12))); rz += Math.sin((t - chewT0) * .011) * .03; }
    else u.cheeks.forEach(k => k.scale.setScalar(mouth === 'blow' ? .072 : .058));
    if (mouth === 'blow') { rx += .1 + Math.sin(t * .02) * .015; ry += lookX * .15; }
    if (hold.some(H => H && H.h.drink && H.phase === 'atMouth')) rx -= .2;   // 마실 때는 고개를 뒤로
    h.rotation.x = lerp(h.rotation.x, rx, .25); h.rotation.y = lerp(h.rotation.y, ry, .2); h.rotation.z = lerp(h.rotation.z, rz, .2); h.position.y = y;
    const bl = (t % 4300) < 130 ? .12 : 1; u.eyesOpen.scale.y = lerp(u.eyesOpen.scale.y, bl, .5);
  }
  // 음식: 자리 찾아가기, 툭 떨어지기, 김
  items.forEach(e => {
    const o = e.obj; o.position.x = lerp(o.position.x, SX[e.slot], .2);
    if (e.drop) { const k = (t - e.drop) / 520; if (k >= 1) { e.drop = 0; o.position.y = 0; o.scale.set(1, 1, 1); } else { const f = 1 - Math.pow(1 - k, 3), bounce = Math.sin(clamp((k - .62) / .38, 0, 1) * PI) * .06; o.position.y = (1 - f) * 1.5 + bounce; o.scale.set(1, 1 - Math.sin(clamp((k - .55) / .2, 0, 1) * PI) * .1, 1); } }
    if (o.userData.tick) o.userData.tick(t, holdOf(e) >= 0);
    if (e.want != null && !e.biting) showBites(e, e.want);
    if (o.userData.sync) o.userData.sync();
  });
  for (let i = leaving.length - 1; i >= 0; i--) { const e = leaving[i], k = (t - e.out) / 260; if (k >= 1) { scene.remove(e.obj); dispose(e.obj); leaving.splice(i, 1); } else { e.obj.scale.setScalar(1 - ease(k)); e.obj.position.y = -ease(k) * .02; if (e.obj.userData.sync) e.obj.userData.sync(); } }
  // 날아가는 한입
  if ((flights.length || hold[0] || hold[1]) && person) { person.updateWorldMatrix(true, true); person.userData.anchor.getWorldPosition(mouthW); }
  armGoal[0] = armGoal[1] = null; let leanX = 0, leanZ = 0;
  for (let i = flights.length - 1; i >= 0; i--) {
    const f = flights[i], el = t - f.t0;
    if (el >= f.reach + f.dur + (f.hot ? BLOW + 100 : 0)) { scene.remove(f.m); dispose(f.m); flights.splice(i, 1); continue; }
    if (!person) { f.m.visible = false; continue; }
    const g = goals[f.side];
    if (el < f.reach) {   // 손이 음식 쪽으로 간다
      const k = ease(el / f.reach);
      g.copy(person.userData.arms[f.side].rest); person.localToWorld(g); q.copy(f.from).add(f.off); g.lerp(q, k);
      f.m.visible = false; leanX = .2 * k; leanZ = -f.from.x * .09 * k;
    } else {              // 집은 조각을 입으로 가져간다
      const u = el - f.reach, NEAR = .8;   // NEAR: 후후 불 때 멈추는 자리 (입 바로 앞)
      const blowing = f.hot && u >= 340 && u < 340 + BLOW;
      const e = !f.hot ? ease(u / f.dur) : u < 340 ? ease(u / 340) * NEAR : blowing ? NEAR : lerp(NEAR, 1, clamp((u - 340 - BLOW) / 200, 0, 1));
      const sc = lerp(1, .55, clamp((e - .8) / .2, 0, 1));
      if (blowing && mouth !== 'blow') setMouth('blow'); else if (f.hot && !blowing && mouth === 'blow') setMouth('open');
      q.copy(f.from).lerp(mouthW, e); q.y += Math.sin(e * PI) * .26; q.z += Math.sin(e * PI) * .1;
      if (f.hot) { q.z += .1 * Math.sin(Math.min(1, e / NEAR) * PI / 2) * (1 - clamp((e - NEAR) / .2, 0, 1)); hotPuffs(t, q, blowing); }
      f.m.visible = true; f.m.position.copy(q); f.m.scale.set(f.sx * sc, sc, sc);
      g.copy(q).addScaledVector(f.off, sc); leanX = .2 * (1 - e); leanZ = -f.from.x * .09 * (1 - e);
    }
    armGoal[f.side] = g;
  }
  // 손에 든 꼬치·핫도그
  strands.forEach(m => { m.visible = false; });
  hold.forEach((H, side) => {
    if (!H || !person) return;
    const h = H.h, s = side ? 1 : -1, el = t - H.t0, part = H.part, e = H.e;
    if (H.phase === 'reach') {   // 손이 막대 쪽으로 간다
      const k = ease(Math.min(1, el / 190)), g = goals[side];
      part.updateWorldMatrix(true, false); q.copy(gripOf(h, side)); part.localToWorld(q);
      g.copy(person.userData.arms[side].rest); person.localToWorld(g); g.lerp(q, k); armGoal[side] = g;
      leanX = Math.max(leanX, .14 * k);
      if (el >= 190) { scene.attach(part); H.A.P.copy(part.position); H.A.Q.copy(part.quaternion); H.phase = 'toMouth'; H.t0 = t; H.dur = 440; }
      return;
    }
    // 들고 있는 자세와 입에 댄 자세
    dv.set(h.holdD[0] * s, h.holdD[1], h.holdD[2]).normalize(); Qh.setFromUnitVectors(h.axis, dv);
    Ph.copy(gripOf(h, side)).multiplyScalar(h.k).applyQuaternion(Qh).negate(); Ph.x += h.holdG[0] * s; Ph.y += h.holdG[1] + Math.sin(t * .0021 + side) * .01; Ph.z += h.holdG[2];
    const bd = h.tilt ? h.tilt(H.pre, e.max) : h.biteD;
    dv.set(bd[0] * s, bd[1], bd[2]).normalize(); Qm.setFromUnitVectors(h.axis, dv);
    Pm.copy(h.tip(H.pre, e.max)).multiplyScalar(h.k).applyQuaternion(Qm).negate().add(mouthW); Pm.z += .03;
    let pull = -1;
    if (H.phase === 'toMouth') {
      const k = ease(Math.min(1, el / H.dur));
      if (H.hot) { Pm.z += .17; Pm.y -= .05; }   // 뜨거우면 입 앞에서 멈춘다
      part.position.lerpVectors(H.A.P, Pm, k); part.position.y += Math.sin(k * PI) * .05; part.quaternion.slerpQuaternions(H.A.Q, Qm, k); leanX = Math.max(leanX, .14 * k);
      if (H.hot) { part.updateMatrixWorld(true); q.copy(h.tip(H.pre, e.max)); part.localToWorld(q); hotPuffs(t, q, false); if (el >= H.dur) { H.phase = 'blow'; H.t0 = t; setMouth('blow'); } }
      else if (el >= H.dur) { e.biting = false; if (e.want != null) showBites(e, e.want); H.phase = 'atMouth'; H.t0 = t; }
    } else if (H.phase === 'blow') {     // 후후~
      part.quaternion.copy(Qm); leanX = Math.max(leanX, .14);
      const k = clamp((el - BLOW) / 200, 0, 1); part.position.copy(Pm); part.position.z += .17 * (1 - k); part.position.y -= .05 * (1 - k);
      if (el < BLOW) { part.updateMatrixWorld(true); q.copy(h.tip(H.pre, e.max)); part.localToWorld(q); hotPuffs(t, q, true); } else if (mouth === 'blow') setMouth('open');
      if (k >= 1) { e.biting = false; if (e.want != null) showBites(e, e.want); H.phase = 'atMouth'; H.t0 = t; }
    } else if (H.phase === 'atMouth') {
      part.position.copy(Pm); part.quaternion.copy(Qm); leanX = Math.max(leanX, .14);
      if (el >= (h.stay || 160)) { H.A.P.copy(Pm); H.A.Q.copy(Qm); H.phase = 'back'; H.t0 = t; H.dur = h.cheese ? 900 : 460; }
    } else if (H.phase === 'back') {
      const kr = Math.min(1, el / H.dur), k = ease(kr);
      part.position.lerpVectors(H.A.P, Ph, k); part.quaternion.slerpQuaternions(H.A.Q, Qh, k); leanX = Math.max(leanX, .14 * (1 - k));
      if (h.cheese && kr < .8) pull = kr / .8;
      if (kr >= 1) H.phase = 'idle';
    } else { part.position.copy(Ph); part.quaternion.copy(Qh); }
    part.updateMatrixWorld(true);
    q.copy(gripOf(h, side)); part.localToWorld(q); q.y -= .04; armGoal[side] = goals[side].copy(q);
    if (e.obj.userData.sync) e.obj.userData.sync();
    if (pull >= 0) { h.cheese.getWorldPosition(cutW); cheesePull(pull); }
  });
  for (let i = putting.length - 1; i >= 0; i--) {   // 내려놓는 중
    const p = putting[i], H = p.H, k = (t - p.t0) / 280, obj = H.e.obj;
    if (k >= 1) { settle(H); putting.splice(i, 1); }
    else { obj.updateWorldMatrix(true, false); q.copy(H.h.homeP); obj.localToWorld(q); H.part.position.lerpVectors(p.P, q, ease(k)); H.part.position.y += Math.sin(k * PI) * .05; H.part.quaternion.slerpQuaternions(p.Q, H.h.homeQ, ease(k)); H.part.updateMatrixWorld(true); }
    if (obj.userData.sync) obj.userData.sync();
  }
  for (let i = fading.length - 1; i >= 0; i--) { const f = fading[i], k = (t - f.t0) / 260; if (k >= 1) { scene.remove(f.part); dispose(f.part); fading.splice(i, 1); } else f.part.scale.setScalar(f.k * (1 - ease(k))); }
  // 몸을 살짝 숙이고, 팔을 움직인다 (할 일이 없는 손은 식탁 위 제자리로 돌아간다)
  if (person) {
    person.rotation.x = lerp(person.rotation.x, leanX, .3); person.rotation.z = lerp(person.rotation.z, leanZ, .3);
    person.updateMatrixWorld(true);
    person.userData.arms.forEach((a, i) => {
      if (armGoal[i]) a.cur.copy(person.worldToLocal(q.copy(armGoal[i]))); else a.cur.lerp(a.rest, .16);
      poseArm(a, a.cur);
    });
  }
  movePuffs(t);
  // 방: 방송 중이면 전구가 반짝인다
  if (state.live) room.micLed.material.emissiveIntensity = 2 + Math.sin(t * .006) * 1.2;
  renderer.render(scene, camera);
}

/* ================= 작은 그림 (핸드폰 메뉴, 요청 쪽지, 꾸미기 미리보기) ================= */
let tR = null, tScene = null, tCam = null, tGround = null, tBand = 1;
const thumbs = new Map();
function ensureThumb(){
  if (tR) return;
  const c = document.createElement('canvas'); c.width = c.height = 320;
  tR = new T.WebGLRenderer({ canvas: c, antialias: true, alpha: true, preserveDrawingBuffer: true });
  tune(tR); tR.setPixelRatio(1); tR.setSize(320, 320, false); tR.setClearColor(0x000000, 0);
  tScene = new T.Scene(); tScene.environment = makeEnv(tR);
  const k = addLights(tScene, 1024); const sc = k.shadow.camera; sc.left = -1.6; sc.right = 1.6; sc.top = 1.6; sc.bottom = -1.6; sc.updateProjectionMatrix();
  tGround = mesh(new T.PlaneGeometry(6, 6), new T.ShadowMaterial({ opacity: .28 }), { r: [-PI / 2, 0, 0], cast: false }); tScene.add(tGround);
  tCam = new T.PerspectiveCamera(26, 1, .1, 40);
}
function snap(obj, o = {}){
  ensureThumb();
  // 보통은 네모난 그림, band 가 있으면 옆으로 긴 그림(꼬치)
  const band = o.band || 1;
  if (band !== tBand) { tBand = band; tR.setSize(band === 1 ? 320 : 640, band === 1 ? 320 : Math.round(640 / band), false); tCam.aspect = band; tCam.fov = band === 1 ? 26 : 7; tCam.updateProjectionMatrix(); }
  tScene.add(obj); obj.updateMatrixWorld(true);
  if (obj.userData.sync) obj.userData.sync();
  if (o.cam) { tCam.position.copy(o.cam); tCam.lookAt(o.look); tGround.visible = false; }
  else {
    const box = new T.Box3().setFromObject(obj), c = box.getCenter(v3()), rad = box.getSize(v3()).length() / 2;
    tCam.position.copy(c).addScaledVector(v3(0, o.up == null ? .62 : o.up, 1).normalize(), rad / Math.sin(tCam.fov * PI / 360) * 1.02); tCam.lookAt(c);
    tGround.visible = true; tGround.position.y = box.min.y;
  }
  tR.render(tScene, tCam);
  let url = '';
  try { url = o.cam ? tR.domElement.toDataURL('image/webp', .9) : trim(tR.domElement); } catch (e) {}
  tScene.remove(obj); dispose(obj);
  return url;
}
// 빈 둘레를 잘라 내어 음식이 그림에 꽉 차게 한다
let cut2 = null, out2 = null;
function trim(src){
  const n = src.width;
  if (!cut2) { cut2 = document.createElement('canvas'); cut2.width = cut2.height = n; out2 = document.createElement('canvas'); out2.width = out2.height = 256; }
  const g = cut2.getContext('2d', { willReadFrequently: true }); g.clearRect(0, 0, n, n); g.drawImage(src, 0, 0);
  const d = g.getImageData(0, 0, n, n).data;
  let x0 = n, y0 = n, x1 = -1, y1 = -1;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (d[(y * n + x) * 4 + 3] > 40) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return src.toDataURL('image/webp', .9);
  const side = Math.min(n, Math.max(x1 - x0, y1 - y0) * 1.08 + 4), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  const sx = clamp(cx - side / 2, 0, n - side), sy = clamp(cy - side / 2, 0, n - side);
  const o = out2.getContext('2d'); o.clearRect(0, 0, 256, 256); o.drawImage(cut2, sx, sy, side, side, 0, 0, 256, 256);
  return out2.toDataURL('image/webp', .9);
}
function keep(key, make){ if (!thumbs.has(key)) { if (thumbs.size > 90) thumbs.clear(); thumbs.set(key, make()); } return thumbs.get(key); }
// 음식 그림. 다 먹기 전 모습으로 그린다
function foodPic(it){
  // 속이 달라야 구별되는 것(군고구마, 붕어빵)은 종류를 고를 때 베어 문 모습으로 보여 준다
  const full = Object.assign({}, it, { bites: it.showIn ? 4 : null });
  return keep('f' + (it.showIn ? 'in' : '') + sigOf(full), () => snap(mkFood(full, { thumb: true })));
}
// 탕후루 만드는 창의 눕힌 꼬치 (cap 칸짜리 꼬치에 과일이 n개)
function skewerPic(fruits, coated, cap){
  return keep('s' + fruits.join() + (coated ? 'c' : '') + cap, () => {
    const g = new T.Group(), STEP = .162, HANDLE = .27, len = HANDLE + cap * STEP + .04;
    g.add(mesh(new T.CylinderGeometry(.011, .011, len, 8), std('stick', { color: 0xE3C08C, roughness: .7 }), { p: [len / 2, 0, 0], r: [0, 0, PI / 2] }));
    fruits.forEach((f, i) => { const m = fruit3(f, coated); m.rotation.z = -PI / 2; m.position.x = HANDLE + (i + .5) * STEP; g.add(m); });
    const BAND = 4.7, dist = (len / 2 + .07) / (Math.tan(3.5 * PI / 180) * BAND);
    return snap(g, { cam: v3(len / 2, dist * .3, dist * .954), look: v3(len / 2, 0, 0), band: BAND });
  });
}
function fruitPic(k){ return keep('fr' + k, () => snap(fruit3(k, false), { up: .35 })); }
function decoPic(id){ return DECO[id] ? keep('deco' + id, () => snap(DECO[id](), { up: .3 })) : ''; }
function avatarPic(av){
  return keep('a' + JSON.stringify([av.skin, av.hair, av.hairColor, av.shirt, av.acc]), () => snap(buildPerson(av), { cam: v3(0, 1.04, 3.35), look: v3(0, .9, 0) }));
}

/* ================= 켜기 ================= */
canvas.addEventListener('webglcontextlost', e => e.preventDefault());
canvas.addEventListener('webglcontextrestored', () => { try { scene.environment = makeEnv(renderer); } catch (e) {} });
stage.insertBefore(canvas, stage.firstChild);
stage.classList.add('three');
setAvatar({ skin: 0, hair: 0, hairColor: 0, shirt: 0, acc: 0 });
drawNeon(state.name, false); loadNeonFont(state.name);
fit();
if (window.ResizeObserver) new ResizeObserver(fit).observe(stage); else addEventListener('resize', fit);
// 3D 쪽에서 무슨 일이 나도 게임은 멈추지 않게, 밖에서 부르는 일은 모두 감싼다 (그림을 못 만들면 '' → 2D 그림을 쓴다)
const guard = (f, fb) => (...a) => { try { return f(...a); } catch (e) { return typeof fb === 'function' ? fb() : fb; } };
const mid = () => ({ x: W / 2, y: H * .5 });
window.Stage3D = {
  setAvatar: guard(setAvatar), setMouth: guard(setMouth), setName: guard(setName), setLive: guard(setLive), setSilver: guard(setSilver), setTable: guard(setTable), setDeco: guard(setDeco), decoPic: guard(decoPic, ''),
  spot: guard(spot, mid), mouthXY: guard(mouthXY, mid), bite,
  foodPic: guard(foodPic, ''), skewerPic: guard(skewerPic, ''), fruitPic: guard(fruitPic, ''), avatarPic: guard(avatarPic, '')
};
window.dispatchEvent(new Event('stage3d'));
renderer.render(scene, camera);
raf = requestAnimationFrame(tick);
