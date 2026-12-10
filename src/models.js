// Simple furniture shapes built from boxes. Each shape fills exactly w x d x h.
// Local frame: origin at floor centre, x across the width, y up, z across the depth.
// The back of the item is at +z (toward the entrance wall when not rotated), the front at -z.
import * as THREE from 'three';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function buildShape(it) {
  const g = new THREE.Group();
  const base = new THREE.Color(it.c);
  const tone = k => base.clone().multiplyScalar(k);
  const mats = new Map();
  const mat = (col, rough = 0.75) => {
    const key = (col.getHex ? col.getHex() : col) + ':' + rough;
    if (!mats.has(key)) mats.set(key, new THREE.MeshStandardMaterial({ color: col, roughness: rough }));
    return mats.get(key);
  };
  const dark = mat(new THREE.Color(0x2b2b2b), 0.6);
  // box by its extents: x0..x1, y0..y1, z0..z1
  const B = (x0, x1, y0, y1, z0, z1, m) => {
    if (x1 - x0 <= 0 || y1 - y0 <= 0 || z1 - z0 <= 0) return;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), m);
    mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    mesh.castShadow = mesh.receiveShadow = true;
    g.add(mesh);
  };
  const { w, d, h } = it;
  const X = w / 2, Z = d / 2;
  const legs = (lh, s, inset) => {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const cx = sx * (X - inset - s / 2), cz = sz * (Z - inset - s / 2);
      B(cx - s / 2, cx + s / 2, 0, lh, cz - s / 2, cz + s / 2, dark);
    }
  };

  switch (it.s) {
    case 'sofa': case 'armchair': {
      const arm = it.s === 'armchair' ? clamp(w * 0.15, 8, 20) : clamp(w * 0.08, 8, 24);
      const legH = Math.min(10, h * 0.12), baseTop = h * 0.4, seatTop = h * 0.52, armTop = h * 0.72;
      const backD = clamp(d * 0.22, 12, 30);
      const body = mat(base), cush = mat(tone(1.12));
      const chaise = it.s === 'sofa' && d >= 140 && w >= 200; // corner / chaise sofa: L shape
      const mainD = chaise ? Math.min(d, 98) : d;
      const zf = Z - mainD; // front of the main part
      const cw = chaise ? clamp(w * 0.34, 80, 105) : 0;
      // legs
      const lz = [Z - 4, zf + 4], lx = [-X + 4, X - 4];
      for (const x of lx) for (const z of lz) B(x - 2.5, x + 2.5, 0, legH, z - 2.5, z + 2.5, dark);
      if (chaise) B(-X + 2, -X + 7, 0, legH, -Z + 2, -Z + 7, dark);
      // base, back, arms
      B(-X, X, legH, baseTop, zf, Z, body);
      B(-X, X, legH, h, Z - backD, Z, body);
      B(-X, -X + arm, legH, armTop, zf, Z, body);
      B(X - arm, X, legH, armTop, zf, Z, body);
      if (chaise) {
        B(-X, -X + cw, legH, baseTop, -Z, zf, body);
        B(-X, -X + arm, legH, armTop * 0.82, -Z, zf, body);
      }
      // seat cushions
      const sx0 = -X + arm, sx1 = X - arm, n = clamp(Math.round((sx1 - sx0) / 70), 1, 4), gap = 1.5;
      const cwid = (sx1 - sx0 - gap * (n - 1)) / n;
      for (let i = 0; i < n; i++) {
        const a = sx0 + i * (cwid + gap);
        const front = chaise && a < -X + cw - 1 ? -Z + 1 : zf + 1;
        B(a, a + cwid, baseTop, seatTop, front, Z - backD, cush);
        B(a, a + cwid, seatTop, Math.min(h - 2, seatTop + (h - seatTop) * 0.8), Z - backD - 12, Z - backD, cush);
      }
      break;
    }
    case 'bed': {
      const body = mat(base), sheet = mat(new THREE.Color(0xf2f0eb), 0.9), pillow = mat(new THREE.Color(0xffffff), 0.9);
      if (h <= 60) { // no headboard given: frame + mattress
        B(-X, X, 0, h * 0.55, -Z, Z, body);
        B(-X + 2, X - 2, h * 0.55, h, -Z + 2, Z - 2, sheet);
        break;
      }
      const headT = clamp(d * 0.03, 4, 10), frameTop = Math.min(32, h * 0.32), matTop = Math.min(frameTop + 20, h - 5);
      B(-X, X, 0, h, Z - headT, Z, body);              // headboard
      legs(frameTop * 0.4, 6, 0);
      B(-X, X, frameTop * 0.4, frameTop, -Z, Z - headT, body); // frame
      B(-X + 3, X - 3, frameTop, matTop, -Z + 3, Z - headT - 1, sheet);
      const pw = Math.min(60, (w - 16) / 2);
      for (const sx of w > 120 ? [-1, 1] : [0]) {
        const cx = sx * (pw / 2 + 3);
        B(cx - pw / 2, cx + pw / 2, matTop, Math.min(h - 1, matTop + 10), Z - headT - 40, Z - headT - 6, pillow);
      }
      break;
    }
    case 'mattress': {
      B(-X, X, 0, h * 0.85, -Z, Z, mat(base, 0.9));
      B(-X + 1, X - 1, h * 0.85, h, -Z + 1, Z - 1, mat(tone(1.08), 0.9));
      break;
    }
    case 'drawers': case 'bench': case 'wardrobe': {
      const body = mat(base, 0.6), front = mat(tone(0.93), 0.55), top = mat(tone(1.05), 0.5);
      const legH = it.s === 'bench' ? Math.min(12, h * 0.2) : it.s === 'wardrobe' ? Math.min(8, h * 0.04) : 0;
      const fd = 2; // front panel thickness
      if (it.s === 'bench') legs(legH, 4, 3);
      else if (legH) B(-X + 2, X - 2, 0, legH, -Z + fd + 2, Z, dark); // plinth
      B(-X, X, legH, h - 2, -Z + fd, Z, body);
      B(-X, X, h - 2, h, -Z, Z, top);
      const gap = 0.8, y0 = legH + 1, y1 = h - 3;
      if (it.s === 'drawers') {
        const cols = w > 110 ? 2 : 1, rows = clamp(Math.round((y1 - y0) / 22), 1, 8);
        const fw = (w - 2 - gap * (cols - 1)) / cols, fh = (y1 - y0 - gap * (rows - 1)) / rows;
        for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
          const a = -X + 1 + c * (fw + gap), b = y0 + r * (fh + gap);
          B(a, a + fw, b, b + fh, -Z, -Z + fd, front);
          const hw = Math.min(16, fw * 0.4);
          B(-hw / 2 + a + fw / 2, hw / 2 + a + fw / 2, b + fh * 0.7, b + fh * 0.7 + 1.5, -Z - 1.2, -Z, dark);
        }
      } else {
        const n = it.s === 'wardrobe' ? Math.max(1, Math.round(w / 50)) : clamp(Math.round(w / 45), 1, 4);
        const fw = (w - 2 - gap * (n - 1)) / n;
        for (let i = 0; i < n; i++) {
          const a = -X + 1 + i * (fw + gap);
          B(a, a + fw, y0, y1, -Z, -Z + fd, front);
          const right = i % 2 === 0; // handles near the meeting edges
          const hx = right ? a + fw - 4 : a + 3;
          if (it.s === 'wardrobe') B(hx, hx + 1.5, (y0 + y1) / 2 - 15, (y0 + y1) / 2 + 15, -Z - 1.2, -Z, dark);
          else B(a + fw / 2 - 6, a + fw / 2 + 6, y1 - 6, y1 - 4.5, -Z - 1.2, -Z, dark);
        }
      }
      break;
    }
    case 'shelf': {
      const body = mat(base, 0.6), back = mat(tone(0.85), 0.8);
      const t = clamp(w * 0.03, 1.8, 4);
      let rows = Math.max(1, Math.round(h / 37)), cols = 1;
      const c2 = Math.max(1, Math.round(w / 38));
      if (c2 > 1 && h <= 160 && Math.abs(w / c2 - h / rows) < 7) cols = c2; // square-cell grid
      B(-X, -X + t, 0, h, -Z, Z, body); B(X - t, X, 0, h, -Z, Z, body);
      B(-X, X, 0, t + 4, -Z, Z, body); B(-X, X, h - t, h, -Z, Z, body);
      B(-X + t, X - t, t, h - t, Z - 1, Z, back);
      const ih = h - 2 * t - 4;
      for (let r = 1; r < rows; r++) { const y = t + 4 + (ih * r) / rows; B(-X + t, X - t, y - t / 2, y + t / 2, -Z, Z - 1, body); }
      for (let c = 1; c < cols; c++) { const x = -X + (w * c) / cols; B(x - t / 2, x + t / 2, t, h - t, -Z, Z - 1, body); }
      break;
    }
    case 'table': {
      const top = clamp(h * 0.05, 2.5, 4);
      B(-X, X, h - top, h, -Z, Z, mat(base, 0.5));
      legs(h - top, clamp(Math.min(w, d) * 0.07, 3, 6), clamp(Math.min(w, d) * 0.05, 2, 6));
      break;
    }
    case 'chair': {
      const seat = Math.min(h * 0.5, 46), body = mat(base, 0.6);
      legs(seat - 4, 3.5, 1);
      B(-X, X, seat - 4, seat, -Z, Z, body);
      B(-X + 2, X - 2, seat, h, Z - 4, Z, body);
      break;
    }
    case 'rug': {
      B(-X, X, 0, Math.max(0.6, h), -Z, Z, mat(base, 1));
      break;
    }
    case 'lamp': {
      const pole = 2.5, shadeH = clamp(h * 0.22, 15, 45);
      B(-X * 0.55, X * 0.55, 0, 3, -Z * 0.55, Z * 0.55, dark);
      B(-pole / 2, pole / 2, 3, h - shadeH + 3, -pole / 2, pole / 2, dark);
      const sm = new THREE.MeshStandardMaterial({ color: base, roughness: 0.9, emissive: base, emissiveIntensity: 0.35 });
      B(-X, X, h - shadeH, h, -Z, Z, sm);
      break;
    }
    default: { // plain box, optionally with a worktop
      const hb = it.top ? h - 4 : h;
      B(-X, X, 0, hb, -Z, Z, mat(base, 0.7));
      if (it.top) B(-X - 1, X + 1, h - 4, h, -Z - 1, Z + 1, mat(new THREE.Color(it.top), 0.3));
    }
  }
  return g;
}
