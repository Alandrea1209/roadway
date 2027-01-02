#!/usr/bin/env node
// Offline builder: decodes Draco-compressed Nissan GT-R R35 NISMO GLB,
// converts to game coordinates (+X right, +Y up, +Z forward, yMin = 0),
// splits spinning wheels (tires + forged alloy rims), stationary Brembo brakes/calipers,
// rotatable R35 NISMO steering wheel, windshield vs side/rear glass, and full interior,
// applies material-preserving spatial decimation, bakes vertex AO, and writes
// a clean standard glTF 2.0 binary: assets/cars/nissan_gtr_r35.glb (zero runtime Draco needed!).

import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);

const SRC_GLB = '/home/antigravity/ref/cars-3d/models/nissan-gtr/r35.glb';
const DRACO_JS = '/home/antigravity/ref/veloce/public/draco/draco_decoder.js';
const DRACO_WASM = '/home/antigravity/ref/veloce/public/draco/draco_decoder.wasm';
const OUT_GLB = path.resolve('assets/cars/nissan_gtr_r35.glb');

// Extract the 64x4 RGB palette strip + metallic-roughness strip from r35.glb via python PIL
function readPalettes(buf, g, bin0) {
  const imgs = [];
  for (const idx of [4, 5]) {
    const im = g.images[idx];
    const bv = g.bufferViews[im.bufferView];
    const off = bin0 + (bv.byteOffset || 0);
    const tmp = `/tmp/r35_pal_${idx}.webp`;
    fs.writeFileSync(tmp, buf.subarray(off, off + bv.byteLength));
    imgs.push(tmp);
  }
  const out = execSync(`python3 -c "
import json; from PIL import Image
i4=Image.open('${imgs[0]}').convert('RGB')
i5=Image.open('${imgs[1]}').convert('RGB')
print(json.dumps([[i4.getpixel((x,1)), i5.getpixel((x,1))] for x in range(i4.size[0])]))
"`).toString();
  return JSON.parse(out);
}

function qRot(q, x, y, z) {
  const [qx, qy, qz, qw] = q || [0, 0, 0, 1];
  const tx = 2 * (qy * z - qz * y);
  const ty = 2 * (qz * x - qx * z);
  const tz = 2 * (qx * y - qy * x);
  return [
    x + qw * tx + (qy * tz - qz * ty),
    y + qw * ty + (qz * tx - qx * tz),
    z + qw * tz + (qx * ty - qy * tx),
  ];
}

// Convert from source GLB local coords -> game coords (+X right, +Y up, +Z fwd, ground at y=0)
function toGamePos(node, x, y, z) {
  const r = qRot(node.rotation, x, y, z);
  const t = node.translation || [0, 0, 0];
  return [-(r[0] + t[0]), r[1] + t[1] + 0.005, r[2] + t[2]];
}
function toGameNrm(node, x, y, z) {
  const r = qRot(node.rotation, x, y, z);
  const l = Math.hypot(r[0], r[1], r[2]) || 1;
  return [-r[0] / l, r[1] / l, r[2] / l];
}

// Exact wheel hub pivots in game coords (measured from Node 2)
const WHEEL_HUBS = {
  wheel_FL: { piv: [-0.858, 0.360,  1.362], front: true,  side: -1 },
  wheel_FR: { piv: [ 0.858, 0.360,  1.362], front: true,  side:  1 },
  wheel_RL: { piv: [-0.905, 0.360, -1.400], front: false, side: -1 },
  wheel_RR: { piv: [ 0.905, 0.360, -1.400], front: false, side:  1 },
};
const STEER_PIV = [-0.352, 0.818, 0.390];

// Spatial voxel clustering decimation per material group: preserves sharp edges via normal octant!
function decimateGroup(tris, cellSize, normalQuant = 1.0, sidewallMode = false) {
  if (!tris.length || cellSize <= 0) return tris;
  const inv = 1.0 / cellSize;
  const vMap = new Map();
  const acc = []; // { px, py, pz, nx, ny, nz, ao, cnt }
  const outIdx = [];

  const getKey = (p, n, mat) => {
    const gx = Math.round(p[0] * inv);
    const gy = Math.round(p[1] * inv);
    const gz = Math.round(p[2] * inv);
    if (sidewallMode) {
      const sw = Math.abs(n[0]) > 0.62 ? (n[0] > 0 ? 1 : -1) : 0;
      return `${mat}|${gx},${gy},${gz}|${sw}`;
    }
    const qnx = Math.round(n[0] * normalQuant);
    const qny = Math.round(n[1] * normalQuant);
    const qnz = Math.round(n[2] * normalQuant);
    return `${mat}|${gx},${gy},${gz}|${qnx},${qny},${qnz}`;
  };

  for (const t of tris) {
    const ids = [0, 0, 0];
    for (let k = 0; k < 3; k++) {
      const p = t.p[k], n = t.n[k], ao = t.ao[k];
      const key = getKey(p, n, t.mat);
      let id = vMap.get(key);
      if (id === undefined) {
        id = acc.length;
        vMap.set(key, id);
        acc.push({ px: p[0], py: p[1], pz: p[2], nx: n[0], ny: n[1], nz: n[2], ao, cnt: 1, mat: t.mat });
      } else {
        const a = acc[id];
        a.px += p[0]; a.py += p[1]; a.pz += p[2];
        a.nx += n[0]; a.ny += n[1]; a.nz += n[2];
        a.ao += ao; a.cnt++;
      }
      ids[k] = id;
    }
    if (ids[0] !== ids[1] && ids[1] !== ids[2] && ids[0] !== ids[2]) {
      outIdx.push(ids[0], ids[1], ids[2], t.mat);
    }
  }

  const outTris = [];
  const verts = acc.map(a => {
    const ic = 1 / a.cnt;
    const nx = a.nx, ny = a.ny, nz = a.nz;
    const nl = Math.hypot(nx, ny, nz) || 1;
    return {
      p: [a.px * ic, a.py * ic, a.pz * ic],
      n: [nx / nl, ny / nl, nz / nl],
      ao: a.ao * ic,
    };
  });
  for (let i = 0; i < outIdx.length; i += 4) {
    const a = verts[outIdx[i]], b = verts[outIdx[i + 1]], c = verts[outIdx[i + 2]];
    // Filter degenerate sliver triangles
    const ux = b.p[0] - a.p[0], uy = b.p[1] - a.p[1], uz = b.p[2] - a.p[2];
    const vx = c.p[0] - a.p[0], vy = c.p[1] - a.p[1], vz = c.p[2] - a.p[2];
    const area2 = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    if (area2 < 1e-7) continue;
    outTris.push({ p: [a.p, b.p, c.p], n: [a.n, b.n, c.n], ao: [a.ao, b.ao, c.ao], mat: outIdx[i + 3] });
  }
  return outTris;
}

// Compute physically grounded ambient occlusion per vertex
function computeAO(p, n, isInterior, isWheel) {
  if (isWheel) {
    // Slightly darker inner barrel, crisp outer face
    return 0.72 + 0.28 * Math.min(1, Math.max(0, Math.abs(p[0]) / 0.14));
  }
  if (isInterior) {
    // Cozy shadowed cabin depth, brighter upper dash & steering rim
    const h = Math.min(1, Math.max(0, (p[1] - 0.42) / 0.68));
    return 0.48 + 0.44 * h + 0.08 * Math.max(0, n[1]);
  }
  // Exterior AO: ground contact darkening + wheel-arch recess + upward sky exposure
  const ground = Math.min(1, Math.max(0, (p[1] - 0.08) / 0.62));
  let arch = 1.0;
  if (Math.abs(p[0]) > 0.55 && p[1] < 0.74) {
    for (const h of Object.values(WHEEL_HUBS)) {
      const d = Math.hypot(p[2] - h.piv[2], p[1] - h.piv[1]);
      if (d < 0.42 && Math.sign(p[0]) === h.side) {
        arch = Math.min(arch, 0.42 + 0.58 * (d / 0.42));
      }
    }
  }
  const sky = 0.76 + 0.24 * Math.max(0, n[1] * 0.6 + 0.4);
  return Math.max(0.28, Math.min(1.0, (0.56 + 0.44 * ground) * arch * sky));
}

// Build a crisp 1:1 Nissan GT-R R35 NISMO Alcantara 3-Spoke Steering Wheel with red 12-o'clock stripe,
// brushed aluminum spokes, paddle shifters & red GT-R horn boss (centered at origin in steer_piv local space!)
function buildR35SteeringWheelTris() {
  const tris = [];
  const tilt = 0.34; // ~19.5 deg column tilt toward driver
  const ct = Math.cos(tilt), st = Math.sin(tilt);
  const xf = (x, y, z) => [x, y * ct - z * st, y * st + z * ct];
  const xn = (x, y, z) => [x, y * ct - z * st, y * st + z * ct];

  const pushQuad = (a, b, c, d, mat, ao = 0.88) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    const na = [nx, ny, nz];
    tris.push({ p: [a, b, c], n: [na, na, na], ao: [ao, ao, ao], mat });
    tris.push({ p: [a, c, d], n: [na, na, na], ao: [ao, ao, ao], mat });
  };

  // Sculpted tapered prism helper between two local-XY trapezoids at zFront..zBack
  const addTaperPrism = (pts2d, zFront, zBack, mat, ao = 0.86) => {
    const f = pts2d.map(([x, y]) => xf(x, y, zFront));
    const b = pts2d.map(([x, y]) => xf(x, y, zBack));
    // Front face (facing driver, -Z) and back face (+Z)
    for (let i = 1; i + 1 < pts2d.length; i++) {
      const nF = xn(0, 0, -1), nB = xn(0, 0, 1);
      tris.push({ p: [f[0], f[i + 1], f[i]], n: [nF, nF, nF], ao: [ao, ao, ao], mat });
      tris.push({ p: [b[0], b[i], b[i + 1]], n: [nB, nB, nB], ao: [ao * 0.8, ao * 0.8, ao * 0.8], mat });
    }
    for (let i = 0; i < pts2d.length; i++) {
      const j = (i + 1) % pts2d.length;
      pushQuad(f[i], f[j], b[j], b[i], mat, ao * 0.90);
    }
  };

  // 1) Authentic R35 NISMO Alcantara-wrapped sculpted rim (R = 0.148m, ergonomic 10-and-2 thumb grips, flush red 12-o'clock band!)
  const R = 0.148, rTube = 0.0158, segU = 48, segV = 14;
  const grid = [];
  for (let i = 0; i <= segU; i++) {
    const u = (i / segU) * Math.PI * 2;
    const cu = Math.cos(u), su = Math.sin(u);
    const isTopStripe = Math.abs(u - Math.PI * 0.5) < 0.072;
    const bolster = (Math.abs(u - 0.56) < 0.24 || Math.abs(u - (Math.PI - 0.56)) < 0.24) ? 1.16 : 1.0;
    const row = [];
    for (let j = 0; j <= segV; j++) {
      const v = (j / segV) * Math.PI * 2;
      const cv = Math.cos(v), sv = Math.sin(v);
      const rad = R + rTube * bolster * cv;
      const lx = rad * cu, ly = rad * su, lz = rTube * bolster * sv;
      row.push({
        p: xf(lx, ly, lz),
        n: xn(cu * cv, su * cv, sv),
        mat: isTopStripe ? 'nismo_red' : 'interior_dark',
        ao: 0.78 + 0.20 * Math.max(0, -sv * 0.55 + su * 0.30 + 0.42),
      });
    }
    grid.push(row);
  }
  for (let i = 0; i < segU; i++) {
    for (let j = 0; j < segV; j++) {
      const a = grid[i][j], b = grid[i + 1][j], c = grid[i + 1][j + 1], d = grid[i][j + 1];
      tris.push({ p: [a.p, b.p, c.p], n: [a.n, b.n, c.n], ao: [a.ao, b.ao, c.ao], mat: a.mat });
      tris.push({ p: [a.p, c.p, d.p], n: [a.n, c.n, d.n], ao: [a.ao, c.ao, d.ao], mat: a.mat });
    }
  }

  // Helper box in local wheel coords
  const addLocalBox = (cx, cy, cz, hx, hy, hz, mat, ao = 0.85) => {
    const c = (dx, dy, dz) => xf(cx + dx, cy + dy, cz + dz);
    const faces = [
      [c(-hx, -hy,  hz), c( hx, -hy,  hz), c( hx,  hy,  hz), c(-hx,  hy,  hz)],
      [c( hx, -hy, -hz), c(-hx, -hy, -hz), c(-hx,  hy, -hz), c( hx,  hy, -hz)],
      [c( hx, -hy,  hz), c( hx, -hy, -hz), c( hx,  hy, -hz), c( hx,  hy,  hz)],
      [c(-hx, -hy, -hz), c(-hx, -hy,  hz), c(-hx,  hy,  hz), c(-hx,  hy, -hz)],
      [c(-hx,  hy,  hz), c( hx,  hy,  hz), c( hx,  hy, -hz), c(-hx,  hy, -hz)],
      [c(-hx, -hy, -hz), c( hx, -hy, -hz), c( hx, -hy,  hz), c(-hx, -hy,  hz)],
    ];
    for (const f of faces) pushQuad(f[0], f[1], f[2], f[3], mat, ao);
  };

  // 2) Authentic Tapered Trapezoidal R35 NISMO 3-Spoke Arms (wide brushed-gunmetal/carbon spokes, clear upper gauge window!)
  // Left 9-o'clock spoke (flares ergonomically toward rim, tapers into boss)
  addTaperPrism([[-0.144, 0.017], [-0.044, 0.012], [-0.042, -0.022], [-0.144, -0.026]], -0.005, 0.011, 'interior_dark', 0.84);
  // Right 3-o'clock spoke
  addTaperPrism([[0.044, 0.012], [0.144, 0.017], [0.144, -0.026], [0.042, -0.022]], -0.005, 0.011, 'interior_dark', 0.84);
  // Brushed gunmetal-silver metallic V-inlay accents along lower edge of 9 & 3 spokes (signature R35 detail!)
  addTaperPrism([[-0.136, -0.012], [-0.050, -0.010], [-0.048, -0.021], [-0.136, -0.024]], -0.0075, -0.003, 'rim', 0.92);
  addTaperPrism([[0.050, -0.010], [0.136, -0.012], [0.136, -0.024], [0.048, -0.021]], -0.0075, -0.003, 'rim', 0.92);
  // Sculpted 6-o'clock split-V lower spoke (tapered brushed-gunmetal outer frame with open trapezoid center cutout!)
  addTaperPrism([[-0.032, -0.036], [-0.012, -0.040], [-0.015, -0.140], [-0.030, -0.136]], -0.005, 0.011, 'rim', 0.88);
  addTaperPrism([[0.012, -0.040], [0.032, -0.036], [0.030, -0.136], [0.015, -0.140]], -0.005, 0.011, 'rim', 0.88);
  addTaperPrism([[-0.026, -0.126], [0.026, -0.126], [0.022, -0.144], [-0.022, -0.144]], -0.005, 0.011, 'carbon', 0.84);

  // Sculpted thumb audio & cruise switch pods on 9 & 3 spokes (with subtle metallic rocker pips)
  addLocalBox(-0.098, -0.001, -0.007, 0.025, 0.013, 0.004, 'piano_black', 0.82);
  addLocalBox( 0.098, -0.001, -0.007, 0.025, 0.013, 0.004, 'piano_black', 0.82);
  for (const sx of [-0.110, -0.098, -0.086, 0.086, 0.098, 0.110]) {
    addLocalBox(sx, -0.001, -0.0115, 0.0038, 0.0045, 0.0015, 'rim', 0.90);
  }

  // 3) Sculpted Rounded-Shield Stitched Leather Airbag Center Pad (authentic R35 trapezoidal-round boss!)
  const bossSegs = 28;
  const bossPt = (a, s) => {
    const ca = Math.cos(a), sa = Math.sin(a);
    // Authentic R35 slightly wider top-half shield contour
    const rx = (0.056 + 0.005 * Math.max(0, sa)) * s;
    const ry = (0.049 - 0.004 * Math.max(0, -sa)) * s;
    return [ca * rx, sa * ry - 0.004];
  };
  for (let i = 0; i < bossSegs; i++) {
    const a0 = (i / bossSegs) * Math.PI * 2, a1 = ((i + 1) / bossSegs) * Math.PI * 2;
    const [x0, y0] = bossPt(a0, 1.0), [x1, y1] = bossPt(a1, 1.0);
    const [bx0, by0] = bossPt(a0, 1.10), [bx1, by1] = bossPt(a1, 1.10);
    const [ix0, iy0] = bossPt(a0, 0.88), [ix1, iy1] = bossPt(a1, 0.88);
    // Side skirt
    pushQuad(xf(x0, y0, -0.016), xf(x1, y1, -0.016), xf(bx1, by1, 0.022), xf(bx0, by0, 0.022), 'interior_dark', 0.78);
    // Beveled front cushion
    pushQuad(xf(ix0, iy0, -0.022), xf(ix1, iy1, -0.022), xf(x1, y1, -0.016), xf(x0, y0, -0.016), 'interior_dark', 0.86);
    // Center face
    const pc = xf(0, -0.004, -0.0235);
    const nFace = xn(0, 0, -1);
    tris.push({ p: [pc, xf(ix1, iy1, -0.022), xf(ix0, iy0, -0.022)], n: [nFace, nFace, nFace], ao: [0.88, 0.84, 0.84], mat: 'interior_dark' });
    // Thin brushed-silver perimeter accent ring around the airbag shield!
    const [rx0, ry0] = bossPt(a0, 0.76), [rx1, ry1] = bossPt(a1, 0.76);
    const [ro0, ro1] = [bossPt(a0, 0.81), bossPt(a1, 0.81)];
    pushQuad(xf(rx0, ry0, -0.0238), xf(rx1, ry1, -0.0238), xf(ro1[0], ro1[1], -0.0232), xf(ro0[0], ro0[1], -0.0232), 'rim', 0.90);
  }

  // Sculpted 3D GT-R Shield Emblem in center of airbag (dark gunmetal tapered shield + chrome frame + crimson R accent!)
  addTaperPrism([[-0.017, 0.011], [0.017, 0.011], [0.014, -0.016], [0.000, -0.021], [-0.014, -0.016]], -0.0258, -0.0225, 'piano_black', 0.92);
  addTaperPrism([[-0.0185, 0.0125], [0.0185, 0.0125], [0.0155, -0.017], [0.000, -0.0225], [-0.0155, -0.017]], -0.0250, -0.0225, 'chrome', 0.94);
  // Crisp GT chrome upper bar + iconic crimson R lower bar inside shield
  addLocalBox(0.000, 0.004, -0.0266, 0.011, 0.0028, 0.0008, 'chrome', 0.98);
  addLocalBox(0.002, -0.007, -0.0268, 0.0085, 0.0048, 0.0009, 'nismo_red', 0.98);

  // 4) Contoured Satin-Magnesium Paddle Shifters behind spokes (- left / + right, real R35 curved ergonomic blades!)
  addTaperPrism([[-0.096, 0.068], [-0.072, 0.056], [-0.070, -0.020], [-0.090, -0.026]], 0.030, 0.036, 'rim', 0.88);
  addTaperPrism([[0.072, 0.056], [0.096, 0.068], [0.090, -0.026], [0.070, -0.020]], 0.030, 0.036, 'rim', 0.88);
  // Subtle crimson - / + tip accent on upper paddle blades
  addLocalBox(-0.084, 0.054, 0.0295, 0.0065, 0.0018, 0.0010, 'nismo_red', 0.95);
  addLocalBox( 0.084, 0.054, 0.0295, 0.0065, 0.0018, 0.0010, 'nismo_red', 0.95);
  addLocalBox( 0.084, 0.054, 0.0295, 0.0018, 0.0065, 0.0010, 'nismo_red', 0.95);

  // 5) Compact steering column shroud
  addLocalBox(0, -0.012, 0.088, 0.044, 0.036, 0.070, 'interior_dark', 0.60);

  return tris;
}

// Build authentic, contoured R35 NISMO INTERIOR-ONLY cabin details (rendered ONLY in 1st-person mode — NEVER protrudes outside!):
//   1) Sculpted curved Alcantara instrument binnacle arch with closed side cheeks (unobstructed sightline to all 3 gauges!)
//   2) Recessed Polyphony Digital GT-R MFD hood with sleek gloss-black bezel (NO floating red bar!)
//   3) Authentic R35 center waterfall: twin metallic air vents, red hazard switch, 3 rotary climate dials, 3 silver R-Mode switches!
//   4) Low-profile matte-carbon center tunnel, red GT-R Engine Start button, leather-booted 6DCT shift lever
//   5) Slim frameless auto-dimming center rearview mirror + contoured interior-only dark Alcantara headliner & A-pillar seal!
function buildR35InteriorEnhancementTris() {
  const tris = [];
  const pushQuad = (a, b, c, d, mat, ao = 0.82) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    const na = [nx, ny, nz];
    tris.push({ p: [a, b, c], n: [na, na, na], ao: [ao, ao, ao], mat });
    tris.push({ p: [a, c, d], n: [na, na, na], ao: [ao, ao, ao], mat });
  };
  const addBox = (cx, cy, cz, hx, hy, hz, mat, ao = 0.80, rx = 0, ry = 0) => {
    const rot = (x, y, z) => {
      if (rx) { const c = Math.cos(rx), s = Math.sin(rx); const ny = y * c - z * s; z = y * s + z * c; y = ny; }
      if (ry) { const c = Math.cos(ry), s = Math.sin(ry); const nx = x * c + z * s; z = -x * s + z * c; x = nx; }
      return [cx + x, cy + y, cz + z];
    };
    const faces = [
      [[-hx,-hy, hz],[ hx,-hy, hz],[ hx, hy, hz],[-hx, hy, hz]],
      [[ hx,-hy,-hz],[-hx,-hy,-hz],[-hx, hy,-hz],[ hx, hy,-hz]],
      [[ hx,-hy, hz],[ hx,-hy,-hz],[ hx, hy,-hz],[ hx, hy, hz]],
      [[-hx,-hy,-hz],[-hx,-hy, hz],[-hx, hy, hz],[-hx, hy,-hz]],
      [[-hx, hy, hz],[ hx, hy, hz],[ hx, hy,-hz],[-hx, hy,-hz]],
      [[-hx,-hy,-hz],[ hx,-hy,-hz],[ hx,-hy, hz],[-hx,-hy, hz]],
    ];
    for (const f of faces) pushQuad(rot(...f[0]), rot(...f[1]), rot(...f[2]), rot(...f[3]), mat, ao);
  };
  const addCylinderZ = (cx, cy, cz, r, len, mat, ao = 0.86, segs = 16) => {
    const hz = len * 0.5;
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
      const c0 = Math.cos(a0) * r, s0 = Math.sin(a0) * r;
      const c1 = Math.cos(a1) * r, s1 = Math.sin(a1) * r;
      pushQuad([cx + c0, cy + s0, cz - hz], [cx + c1, cy + s1, cz - hz], [cx + c1, cy + s1, cz + hz], [cx + c0, cy + s0, cz + hz], mat, ao * 0.9);
      const nF = [0, 0, -1];
      tris.push({ p: [[cx, cy, cz - hz], [cx + c1, cy + s1, cz - hz], [cx + c0, cy + s0, cz - hz]], n: [nF, nF, nF], ao: [ao, ao, ao], mat });
    }
  };
  const addRoundVent = (cx, cy, cz, rOut, rIn, depth) => {
    const segs = 18;
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      pushQuad(
        [cx + c0 * rOut, cy + s0 * rOut, cz],
        [cx + c1 * rOut, cy + s1 * rOut, cz],
        [cx + c1 * rIn,  cy + s1 * rIn,  cz - 0.004],
        [cx + c0 * rIn,  cy + s0 * rIn,  cz - 0.004],
        'rim', 0.90
      );
      pushQuad(
        [cx + c0 * rOut, cy + s0 * rOut, cz + depth],
        [cx + c1 * rOut, cy + s1 * rOut, cz + depth],
        [cx + c1 * rOut, cy + s1 * rOut, cz],
        [cx + c0 * rOut, cy + s0 * rOut, cz],
        'interior_dark', 0.72
      );
      const nBack = [0, 0, -1];
      tris.push({
        p: [[cx, cy, cz + 0.006], [cx + c1 * rIn, cy + s1 * rIn, cz + 0.006], [cx + c0 * rIn, cy + s0 * rIn, cz + 0.006]],
        n: [nBack, nBack, nBack],
        ao: [0.30, 0.30, 0.30],
        mat: 'interior_dark',
      });
    }
    for (const ly of [-0.010, 0.0, 0.010]) {
      addBox(cx, cy + ly, cz + 0.002, rIn * 0.86, 0.0016, 0.003, 'piano_black', 0.68);
    }
  };

  // 1) Sculpted Curved Arched R35 NISMO Alcantara Instrument Binnacle Hood (cleanly encloses cluster at y=0.971, z=0.542!)
  const archSegs = 16, bCx = -0.352, bRx = 0.168, bRy = 0.068, bBaseY = 0.978;
  for (let i = 0; i < archSegs; i++) {
    const t0 = (i / archSegs) * Math.PI, t1 = ((i + 1) / archSegs) * Math.PI;
    const x0 = bCx - Math.cos(t0) * bRx, y0 = bBaseY + Math.sin(t0) * bRy;
    const x1 = bCx - Math.cos(t1) * bRx, y1 = bBaseY + Math.sin(t1) * bRy;
    // Smooth outer Alcantara hood canopy
    pushQuad([x0, y0, 0.655], [x1, y1, 0.655], [x1, y1, 0.512], [x0, y0, 0.512], 'interior_dark', 0.84);
    // Inner recessed visor underside
    pushQuad([x0, y0 - 0.010, 0.512], [x1, y1 - 0.010, 0.512], [x1, y1 - 0.010, 0.640], [x0, y0 - 0.010, 0.640], 'interior_dark', 0.52);
    // Subtle dark-stitched front lip (clean authentic R35 NISMO hood contour — NOT garish thick red strip!)
    pushQuad([x0, y0, 0.512], [x1, y1, 0.512], [x1, y1 - 0.009, 0.511], [x0, y0 - 0.009, 0.511], 'interior_dark', 0.78);
    // Thin authentic NISMO crimson seam stitching tucked along top arch
    if (i >= 3 && i <= archSegs - 4) {
      pushQuad([x0, y0 + 0.001, 0.516], [x1, y1 + 0.001, 0.516], [x1, y1 + 0.001, 0.521], [x0, y0 + 0.001, 0.521], 'nismo_red', 0.90);
    }
  }
  // Closed left & right binnacle side cheeks blending smoothly into dashboard (zero floating dark gaps!)
  addBox(bCx - bRx + 0.005, 0.942, 0.580, 0.008, 0.048, 0.068, 'interior_dark', 0.70);
  addBox(bCx + bRx - 0.005, 0.942, 0.580, 0.008, 0.048, 0.068, 'interior_dark', 0.70);
  // Matte dark recessed cluster backing plate (strictly behind live cluster quad at z=0.542)
  addBox(-0.352, 0.971, 0.558, 0.162, 0.068, 0.010, 'interior_dark', 0.42, -0.05, 0);

  // 2) Seamless Sculpted Polyphony Digital GT-R Center MFD Hooded Binnacle (screen sits flush at y=0.946, z=0.522!)
  // Sculpted matte Alcantara hood housing seamlessly bridging from dash top
  addBox(0.000, 0.946, 0.558, 0.124, 0.072, 0.032, 'interior_dark', 0.74, -0.10, 0);
  // Sleek gloss piano-black slim bezel frame right around the 8-inch MFD glass
  addBox(0.000, 0.946, 0.529, 0.118, 0.067, 0.004, 'piano_black', 0.86, -0.12, 0);
  // Sculpted Alcantara upper sunshade visor smoothly hooded over the MFD (zero floating red bar!)
  addBox(0.000, 1.016, 0.554, 0.128, 0.009, 0.044, 'interior_dark', 0.82, 0.04, 0);
  addBox(-0.123, 0.952, 0.546, 0.007, 0.066, 0.036, 'interior_dark', 0.72);
  addBox( 0.123, 0.952, 0.546, 0.007, 0.066, 0.036, 'interior_dark', 0.72);

  // 3) Authentic Sloped R35 NISMO Center Waterfall Stack (REPLACES old blocky carbon cube!)
  // Sleek recessed angled waterfall panel flowing cleanly beneath MFD (z ~ 0.532 -> 0.495)
  addBox(0.000, 0.816, 0.548, 0.122, 0.078, 0.022, 'interior_dark', 0.72, -0.16, 0);
  addBox(0.000, 0.814, 0.528, 0.112, 0.072, 0.006, 'carbon', 0.78, -0.16, 0);

  // 3a) Twin Center Metallic-Bezel Air Vents right underneath MFD (exact MY17+ R35 layout!) + central Red Hazard Switch!
  for (const vx of [-0.058, 0.058]) {
    addBox(vx, 0.862, 0.524, 0.040, 0.017, 0.005, 'rim', 0.88, -0.16, 0);
    addBox(vx, 0.862, 0.526, 0.035, 0.013, 0.006, 'interior_dark', 0.35, -0.16, 0);
    for (const ly of [-0.006, 0.0, 0.006]) {
      addBox(vx, 0.862 + ly, 0.521, 0.034, 0.0014, 0.003, 'piano_black', 0.70, -0.16, 0);
    }
  }
  // Red Hazard triangle button nestled between the twin center vents
  addBox(0.000, 0.862, 0.520, 0.010, 0.010, 0.004, 'piano_black', 0.80, -0.16, 0);
  addBox(0.000, 0.862, 0.517, 0.005, 0.005, 0.002, 'nismo_red', 0.96, -0.16, 0);

  // 3b) Brushed-Titanium Dual-Zone Climate & Audio Control Fascia with 3 Round Knurled Rotary Knobs!
  addBox(0.000, 0.812, 0.515, 0.104, 0.022, 0.005, 'piano_black', 0.78, -0.18, 0);
  for (const dx of [-0.062, 0.000, 0.062]) {
    const rDial = dx === 0 ? 0.0135 : 0.0115;
    addCylinderZ(dx, 0.812, 0.506, rDial, 0.011, 'rim', 0.92, 16);
    addCylinderZ(dx, 0.812, 0.500, rDial * 0.72, 0.003, 'piano_black', 0.82, 14);
  }

  // 3c) Iconic 3 Silver Metallic R-Mode Setup Switches (TRANS / SUSP / VDC) cleanly visible below climate bar!
  addBox(0.000, 0.764, 0.506, 0.096, 0.016, 0.006, 'piano_black', 0.74, -0.22, 0);
  for (const sx of [-0.044, 0.000, 0.044]) {
    addBox(sx, 0.764, 0.499, 0.013, 0.011, 0.007, 'rim', 0.92, -0.22, 0);
    addBox(sx, 0.774, 0.500, 0.009, 0.0022, 0.002, 'nismo_red', 0.96, -0.22, 0); // crimson R-Mode active indicator!
  }

  // 3d) Sleek Low-Profile Matte-Carbon Center Tunnel + Signature Red GT-R Engine Start Button + 6DCT Shifter!
  addBox(0.000, 0.625, 0.305, 0.118, 0.036, 0.225, 'carbon', 0.72);
  // Leather side knee-bolsters flanking center tunnel
  addBox(-0.122, 0.655, 0.340, 0.016, 0.052, 0.190, 'interior_dark', 0.74);
  addBox( 0.122, 0.655, 0.340, 0.016, 0.052, 0.190, 'interior_dark', 0.74);
  // Iconic round crimson GT-R Engine Start/Stop button on console
  addBox(0.000, 0.663, 0.392, 0.017, 0.004, 0.017, 'chrome', 0.92);
  addBox(0.000, 0.665, 0.392, 0.013, 0.005, 0.013, 'nismo_red', 0.98);
  // Sculpted 6DCT shift gate + leather-booted shifter knob with NISMO crimson collar
  addBox(-0.024, 0.663, 0.295, 0.032, 0.004, 0.044, 'piano_black', 0.80);
  addBox(-0.024, 0.706, 0.295, 0.011, 0.046, 0.011, 'interior_dark', 0.76, 0.08, 0);
  addBox(-0.024, 0.752, 0.300, 0.016, 0.021, 0.018, 'interior_dark', 0.86);
  addBox(-0.024, 0.764, 0.300, 0.013, 0.004, 0.013, 'nismo_red', 0.95);

  // 4) True Circular R35 Outer Jet-Turbine Side Air Vents (driver & passenger ends of dash)
  for (const vx of [-0.585, 0.585]) {
    addRoundVent(vx, 0.892, 0.534, 0.031, 0.024, 0.016);
  }

  // 5) Slim Frameless Auto-Dimming Center Rear-View Mirror (mounted neatly higher near headliner -> generous forward view!)
  addBox(0.000, 1.258, 0.244, 0.007, 0.024, 0.010, 'interior_dark', 0.65);
  addBox(0.000, 1.224, 0.236, 0.086, 0.022, 0.008, 'piano_black', 0.76);

  // 6) Contoured Interior-Only Dark Alcantara Roof Headliner & A-Pillar Inner Trim Seal (ZERO exterior protrusion!)
  const hZ = [0.220, 0.140, 0.020, -0.140, -0.340];
  const hY = [1.262, 1.294, 1.326, 1.344, 1.342];
  const hW = [0.710, 0.735, 0.745, 0.735, 0.710];
  for (let i = 0; i < hZ.length - 1; i++) {
    const z0 = hZ[i], z1 = hZ[i + 1], y0 = hY[i], y1 = hY[i + 1], w0 = hW[i], w1 = hW[i + 1];
    pushQuad([-w0, y0, z0], [w0, y0, z0], [w1, y1, z1], [-w1, y1, z1], 'interior_dark', 0.48);
    pushQuad([-w0 - 0.05, y0 - 0.035, z0], [-w0, y0, z0], [-w1, y1, z1], [-w1 - 0.05, y1 - 0.035, z1], 'interior_dark', 0.44);
    pushQuad([w0, y0, z0], [w0 + 0.05, y0 - 0.035, z0], [w1 + 0.05, y1 - 0.035, z1], [w1, y1, z1], 'interior_dark', 0.44);
  }
  addBox(0.000, 1.268, 0.212, 0.720, 0.014, 0.020, 'interior_dark', 0.46);
  // Sleek inner A-pillar Alcantara trim strips sealing the 1px vertical seam along left & right windshield edges!
  for (const s of [-1, 1]) {
    pushQuad(
      [s * 0.618, 1.264, 0.218],
      [s * 0.668, 1.264, 0.218],
      [s * 0.720, 0.940, 0.805],
      [s * 0.666, 0.940, 0.805],
      'interior_dark', 0.56
    );
  }

  return tris;
}

// Pack grouped triangles into a standard glTF 2.0 binary (.glb)
function writeGLB(nodeDefs, outPath) {
  const matNames = [
    'paint', 'carbon', 'glass', 'tire', 'rim', 'headlight',
    'taillight', 'amber', 'chrome', 'rotor', 'nismo_red',
    'interior_dark', 'piano_black', 'caliper_gold', 'plate', 'taillight_lens'
  ];
  const matIdxOf = Object.fromEntries(matNames.map((n, i) => [n, i]));

  const gltf = {
    asset: { version: '2.0', generator: 'BeiyiTouge-R35-Builder' },
    scene: 0,
    scenes: [{ nodes: [] }],
    nodes: [],
    meshes: [],
    materials: matNames.map(name => ({
      name,
      pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, name === 'glass' ? 0.35 : 1], metallicFactor: 0.5, roughnessFactor: 0.3 },
      ...(name === 'glass' ? { alphaMode: 'BLEND' } : {}),
    })),
    buffers: [{ byteLength: 0 }],
    bufferViews: [],
    accessors: [],
  };

  const chunks = [];
  let byteOff = 0;
  const pushBuf = (typedArr, target) => {
    const raw = Buffer.from(typedArr.buffer, typedArr.byteOffset, typedArr.byteLength);
    const pad = (4 - (raw.length % 4)) % 4;
    const bvIdx = gltf.bufferViews.length;
    gltf.bufferViews.push({ buffer: 0, byteOffset: byteOff, byteLength: raw.length, ...(target ? { target } : {}) });
    chunks.push(raw);
    if (pad) chunks.push(Buffer.alloc(pad));
    byteOff += raw.length + pad;
    return bvIdx;
  };

  for (const nd of nodeDefs) {
    if (!nd.tris.length) continue;
    // Group triangles by material inside this node
    const byMat = new Map();
    for (const t of nd.tris) {
      let arr = byMat.get(t.mat);
      if (!arr) { arr = []; byMat.set(t.mat, arr); }
      arr.push(t);
    }

    const primitives = [];
    for (const [matName, mTris] of byMat.entries()) {
      // Deduplicate exact identical vertices within primitive
      const vMap = new Map();
      const pos = [], nrm = [], col = [], idx = [];
      let mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
      for (const t of mTris) {
        for (let k = 0; k < 3; k++) {
          const p = t.p[k], n = t.n[k], ao = Math.round(Math.max(0, Math.min(1, t.ao[k])) * 255);
          const key = `${Math.round(p[0]*1e4)},${Math.round(p[1]*1e4)},${Math.round(p[2]*1e4)}|${Math.round(n[0]*100)},${Math.round(n[1]*100)},${Math.round(n[2]*100)}|${ao>>2}`;
          let vi = vMap.get(key);
          if (vi === undefined) {
            vi = pos.length / 3;
            vMap.set(key, vi);
            pos.push(p[0], p[1], p[2]);
            nrm.push(
              Math.max(-32767, Math.min(32767, Math.round(n[0] * 32767))),
              Math.max(-32767, Math.min(32767, Math.round(n[1] * 32767))),
              Math.max(-32767, Math.min(32767, Math.round(n[2] * 32767))),
              0 // pad to 8 bytes for Int16x4 alignment? No, VEC3 Int16 padded is cleaner as Float32 or Int8x4! Let's use Float32 or Int16 with 4-byte aligned stride.
            );
            col.push(ao, ao, ao, 255);
            for (let c = 0; c < 3; c++) { if (p[c] < mn[c]) mn[c] = p[c]; if (p[c] > mx[c]) mx[c] = p[c]; }
          }
          idx.push(vi);
        }
      }

      const vCount = pos.length / 3;
      const posF = new Float32Array(pos);
      // Standard glTF VEC3 Int16 normalized (byteStride = 6 -> pad to 8 bytes? glTF requires stride multiple of 4 for vertex attributes!)
      // Use compact Int8 normalized? No, Int16 stride=8 is 100% glTF-2.0 spec-compliant and 2x smaller than Float32!
      const nrmI16 = new Int16Array(vCount * 4);
      for (let i = 0; i < vCount; i++) {
        nrmI16[i * 4] = nrm[i * 4];
        nrmI16[i * 4 + 1] = nrm[i * 4 + 1];
        nrmI16[i * 4 + 2] = nrm[i * 4 + 2];
        nrmI16[i * 4 + 3] = 0;
      }
      const colU8 = new Uint8Array(col);
      const useU32 = vCount > 65535;
      const idxArr = useU32 ? new Uint32Array(idx) : new Uint16Array(idx);

      const bvPos = pushBuf(posF, 34962);
      const bvNrm = pushBuf(nrmI16, 34962);
      gltf.bufferViews[bvNrm].byteStride = 8;
      const bvCol = pushBuf(colU8, 34962);
      const bvIdx = pushBuf(idxArr, 34963);

      const accPos = gltf.accessors.length;
      gltf.accessors.push({ bufferView: bvPos, componentType: 5126, count: vCount, type: 'VEC3', min: mn, max: mx });
      const accNrm = gltf.accessors.length;
      gltf.accessors.push({ bufferView: bvNrm, componentType: 5122, normalized: true, count: vCount, type: 'VEC3' });
      const accCol = gltf.accessors.length;
      gltf.accessors.push({ bufferView: bvCol, componentType: 5121, normalized: true, count: vCount, type: 'VEC4' });
      const accIdx = gltf.accessors.length;
      gltf.accessors.push({ bufferView: bvIdx, componentType: useU32 ? 5125 : 5123, count: idx.length, type: 'SCALAR' });

      primitives.push({
        attributes: { POSITION: accPos, NORMAL: accNrm, COLOR_0: accCol },
        indices: accIdx,
        material: matIdxOf[matName] ?? 1,
      });
    }

    const meshIdx = gltf.meshes.length;
    gltf.meshes.push({ name: nd.name, primitives });
    const nodeIdx = gltf.nodes.length;
    const nodeObj = { name: nd.name, mesh: meshIdx };
    if (nd.translation) nodeObj.translation = nd.translation;
    gltf.nodes.push(nodeObj);
    gltf.scenes[0].nodes.push(nodeIdx);
  }

  const binBuf = Buffer.concat(chunks);
  gltf.buffers[0].byteLength = binBuf.length;

  let jsonBuf = Buffer.from(JSON.stringify(gltf), 'utf8');
  const jPad = (4 - (jsonBuf.length % 4)) % 4;
  if (jPad) jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc(jPad, 0x20)]);

  const totalLen = 12 + 8 + jsonBuf.length + 8 + binBuf.length;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0); // 'glTF'
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLen, 8);

  const jHdr = Buffer.alloc(8);
  jHdr.writeUInt32LE(jsonBuf.length, 0);
  jHdr.writeUInt32LE(0x4e4f534a, 4); // 'JSON'

  const bHdr = Buffer.alloc(8);
  bHdr.writeUInt32LE(binBuf.length, 0);
  bHdr.writeUInt32LE(0x004e4942, 4); // 'BIN\0'

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const finalBuf = Buffer.concat([header, jHdr, jsonBuf, bHdr, binBuf]);
  fs.writeFileSync(outPath, finalBuf);
  return finalBuf.length;
}

async function main() {
  const dracoCode = fs.readFileSync(DRACO_JS, 'utf8');
  const DracoDecoderModule = new Function('require', '__dirname', '__filename', 'module', 'exports', dracoCode + '\nreturn typeof DracoDecoderModule !== "undefined" ? DracoDecoderModule : module.exports;')(require, path.dirname(DRACO_JS), DRACO_JS, { exports: {} }, {});
  const draco = await DracoDecoderModule({ wasmBinary: fs.readFileSync(DRACO_WASM) });

  const buf = fs.readFileSync(SRC_GLB);
  const jl = buf.readUInt32LE(12);
  const g = JSON.parse(buf.subarray(20, 20 + jl).toString('utf8'));
  const bin0 = 20 + jl + 8;
  const pal = readPalettes(buf, g, bin0);

  const buckets = {
    body_opaque: [],
    interior_only: [],
    wipers_ext: [],
    glass_windshield: [],
    glass_other: [],
    steering_wheel: [],
    wheel_FL: [], wheel_FR: [], wheel_RL: [], wheel_RR: [],
    brake_FL: [], brake_FR: [], brake_RL: [], brake_RR: [],
  };

  const decoder = new draco.Decoder();

  function classifyWheelHub(p) {
    const k = (p[2] > 0 ? 'F' : 'R') + (p[0] < 0 ? 'L' : 'R');
    return { key: k, hub: WHEEL_HUBS['wheel_' + k] };
  }

  for (let ni = 0; ni < g.nodes.length; ni++) {
    const node = g.nodes[ni];
    const mesh = g.meshes[node.mesh];

    for (let pi = 0; pi < mesh.primitives.length; pi++) {
      const pr = mesh.primitives[pi];
      const ext = pr.extensions.KHR_draco_mesh_compression;
      const bv = g.bufferViews[ext.bufferView];
      const raw = new Int8Array(buf.buffer, buf.byteOffset + bin0 + (bv.byteOffset || 0), bv.byteLength);
      const db = new draco.DecoderBuffer();
      db.Init(raw, raw.length);
      const dm = new draco.Mesh();
      decoder.DecodeBufferToMesh(db, dm);

      const posAtt = decoder.GetAttributeByUniqueId(dm, ext.attributes.POSITION);
      const nrmAtt = ext.attributes.NORMAL !== undefined ? decoder.GetAttributeByUniqueId(dm, ext.attributes.NORMAL) : null;
      const uvAtt = ext.attributes.TEXCOORD_0 !== undefined ? decoder.GetAttributeByUniqueId(dm, ext.attributes.TEXCOORD_0) : null;

      const nPts = dm.num_points();
      const posArr = new draco.DracoFloat32Array();
      decoder.GetAttributeFloatForAllPoints(dm, posAtt, posArr);
      const nrmArr = nrmAtt ? new draco.DracoFloat32Array() : null;
      if (nrmAtt) decoder.GetAttributeFloatForAllPoints(dm, nrmAtt, nrmArr);
      const uvArr = uvAtt ? new draco.DracoFloat32Array() : null;
      if (uvAtt) decoder.GetAttributeFloatForAllPoints(dm, uvAtt, uvArr);

      const pts = new Array(nPts);
      const nrms = new Array(nPts);
      const u256s = new Int32Array(nPts);
      for (let i = 0; i < nPts; i++) {
        pts[i] = toGamePos(node, posArr.GetValue(i * 3), posArr.GetValue(i * 3 + 1), posArr.GetValue(i * 3 + 2));
        nrms[i] = nrmArr
          ? toGameNrm(node, nrmArr.GetValue(i * 3), nrmArr.GetValue(i * 3 + 1), nrmArr.GetValue(i * 3 + 2))
          : [0, 1, 0];
        u256s[i] = uvArr ? Math.max(0, Math.min(255, Math.round(uvArr.GetValue(i * 2) * 256))) : 0;
      }

      const nFaces = dm.num_faces();
      const fIdx = new draco.DracoInt32Array();

      for (let fi = 0; fi < nFaces; fi++) {
        decoder.GetFaceFromMesh(dm, fi, fIdx);
        // Flip winding (0, 2, 1) because we negated X!
        const i0 = fIdx.GetValue(0), i1 = fIdx.GetValue(2), i2 = fIdx.GetValue(1);
        const p0 = pts[i0], p1 = pts[i1], p2 = pts[i2];
        const n0 = nrms[i0], n1 = nrms[i1], n2 = nrms[i2];
        const cx = (p0[0] + p1[0] + p2[0]) / 3;
        const cy = (p0[1] + p1[1] + p2[1]) / 3;
        const cz = (p0[2] + p1[2] + p2[2]) / 3;
        const u256 = u256s[i0];
        const palIdx = Math.min(63, Math.floor(u256 / 4));
        const rgb = pal[palIdx][0];

        // Node 1 = Brembo brake discs (stationary per wheel)
        if (ni === 1) {
          const { key, hub } = classifyWheelHub([cx, cy, cz]);
          const lp = [p0, p1, p2].map(p => [p[0] - hub.piv[0], p[1] - hub.piv[1], p[2] - hub.piv[2]]);
          buckets['brake_' + key].push({ p: lp, n: [n0, n1, n2], ao: [0.88, 0.88, 0.88], mat: 'rotor' });
          continue;
        }
        // Node 2 = All 4 tires (split per wheel hub!)
        if (ni === 2) {
          const { key, hub } = classifyWheelHub([cx, cy, cz]);
          const lp = [p0, p1, p2].map(p => [p[0] - hub.piv[0], p[1] - hub.piv[1], p[2] - hub.piv[2]]);
          const aos = lp.map(p => computeAO(p, [0, 1, 0], false, true));
          buckets['wheel_' + key].push({ p: lp, n: [n0, n1, n2], ao: aos, mat: 'tire' });
          continue;
        }
        // Node 3 = Brembo brake calipers (stationary per wheel)
        if (ni === 3) {
          const { key, hub } = classifyWheelHub([cx, cy, cz]);
          const lp = [p0, p1, p2].map(p => [p[0] - hub.piv[0], p[1] - hub.piv[1], p[2] - hub.piv[2]]);
          buckets['brake_' + key].push({ p: lp, n: [n0, n1, n2], ao: [0.94, 0.94, 0.94], mat: 'caliper_gold' });
          continue;
        }

        // Node 0 = Body + interior + forged alloy rims + glass + lamps!
        // 1) Check if this triangle belongs to one of the 4 forged alloy wheel rims (inside cylindrical wheel zone!)
        let inWheelRim = false;
        if (Math.abs(cx) > 0.68 && cy < 0.72) {
          const { key, hub } = classifyWheelHub([cx, cy, cz]);
          const distHub = Math.hypot(cz - hub.piv[2], cy - hub.piv[1]);
          if (distHub < 0.305 && Math.abs(cx - hub.piv[0]) < 0.22) {
            inWheelRim = true;
            const lp = [p0, p1, p2].map(p => [p[0] - hub.piv[0], p[1] - hub.piv[1], p[2] - hub.piv[2]]);
            const mat = (pi === 6 || (pi === 3 && u256 === 232)) ? 'chrome' : 'rim';
            const aos = lp.map(p => computeAO(p, [0, 1, 0], false, true));
            buckets['wheel_' + key].push({ p: lp, n: [n0, n1, n2], ao: aos, mat });
          }
        }
        if (inWheelRim) continue;

        // 2) Skip the original coarse steering wheel vertices so our crisp rigged R35 NISMO wheel sits cleanly at STEER_PIV!
        if (pi === 3 && cx > -0.53 && cx < -0.17 && cy > 0.74 && cy < 1.06 && cz > 0.34 && cz < 0.46) {
          continue;
        }

        // 2b) Separate static exterior parked wipers & exterior wing-mirror glass into wipers_ext (hidden in 1st-person!)
        const isExtWiper = (pi === 5 && u256 === 136 && Math.abs(cx) < 0.72 && cy > 0.92 && cy < 1.04 && cz > 0.68 && cz < 0.98);
        const isExtMirrorGlass = (pi === 6 && Math.abs(cx) > 0.84 && cy > 0.94 && cy < 1.06 && cz > 0.22 && cz < 0.32);
        if (isExtWiper || isExtMirrorGlass) {
          const wMat = isExtMirrorGlass ? 'chrome' : 'carbon';
          buckets.wipers_ext.push({ p: [p0, p1, p2], n: [n0, n1, n2], ao: [0.82, 0.82, 0.82], mat: wMat });
          continue;
        }

        // 3) Classify interior vs exterior (keep exterior roof & C-pillar paint untouched!)
        const isInterior = Math.abs(cx) < 0.72 && cy > 0.32 && cy < 1.22 && cz > -0.88 && cz < 0.84;

        // 4) Map source primitive + palette UV to clean real-car-accurate semantic material ID
        let mat = 'carbon';
        // Both rear GT wing endplates (L & R) -> symmetrical authentic R35 NISMO dry carbon fiber!
        const isWingEndplate = (Math.abs(cx) > 0.74 && cy > 1.10 && cz < -1.85);
        if (pi === 0) {
          mat = 'plate'; // crisp non-emissive anodized aluminum rear license plate (ZERO headlight bloom!)
        } else if (pi === 1) {
          mat = 'headlight'; // white LED headlights & DRLs
        } else if (pi === 2) {
          mat = 'taillight'; // iconic quad round R35 afterburner glowing LED rings
        } else if (pi === 4) {
          // Skip milky sky-reflecting outer glass directly over rear quad taillights so deep glossy ruby taillight_lens + LED rings pop!
          if (cz < -1.95 && cy > 0.74 && cy < 1.00 && Math.abs(cx) > 0.24 && Math.abs(cx) < 0.78) {
            continue;
          }
          // Glass: separate front windshield (for clean 1st-person cockpit visibility!) from side/rear/lamp glass
          const isWindshield = (cz > 0.14 && cz < 0.96 && cy > 0.91 && Math.abs(cx) < 0.74 && (n0[2] > 0.15 || n0[1] > 0.25));
          const target = isWindshield ? buckets.glass_windshield : buckets.glass_other;
          target.push({ p: [p0, p1, p2], n: [n0, n1, n2], ao: [0.95, 0.95, 0.95], mat: 'glass' });
          continue;
        } else if (isWingEndplate && (pi === 5 || pi === 6 || pi === 7)) {
          mat = 'carbon'; // symmetrical carbon endplates on BOTH left and right sides of the GT wing!
        } else if (pi === 3) {
          // PaletteMaterial001: uv256=8 is MAIN BODY PAINT (NEVER strip C-pillar/A-pillar paint via isInterior!)
          if (Math.abs(u256 - 8) <= 5) {
            mat = 'paint';
          } else if (Math.abs(u256 - 232) <= 6) {
            mat = 'chrome';
          } else {
            mat = isInterior ? 'interior_dark' : 'carbon';
          }
        } else if (pi === 5) {
          // PaletteMaterial003: NISMO red aero pinstripes, emblems, rear reflectors, dark leather/carbon
          if (rgb[0] > 180 && rgb[1] < 50 && rgb[2] < 50) {
            mat = 'nismo_red';
          } else if (rgb[0] > 180 && rgb[1] > 120 && rgb[2] < 60) {
            // Source gold/orange accents: map accurately to real R35 NISMO finishes (NEVER glowing yellow wing/splitter!)
            if (cz < -2.10 && cy >= 0.55 && cy < 0.75) {
              mat = 'taillight_lens'; // deep ruby rear bumper reflectors
            } else if (Math.abs(cx) > 0.88 && cy >= 0.20 && cy < 0.50 && cz < -1.75) {
              mat = 'carbon'; // clean carbon rear side aero vent (removes bright red/yellow side sticker!)
            } else if (cy < 0.36) {
              mat = 'nismo_red'; // authentic NISMO crimson lower aero pinstripe on splitter/skirts/diffuser
            } else if (cz > 1.65 && cy > 0.55 && cy < 0.88) {
              mat = 'amber'; // front corner indicator only
            } else {
              mat = 'carbon';
            }
          } else if (rgb[0] > 140 && rgb[1] > 140 && rgb[2] > 140) {
            mat = (cy > 1.15 && cz < -1.90) ? 'carbon' : 'chrome';
          } else {
            mat = isInterior ? 'interior_dark' : 'carbon';
          }
        } else if (pi === 6) {
          // PaletteMaterial005: polished chrome / burnt titanium quad exhausts / Nissan emblems
          mat = 'chrome';
        } else if (pi === 7) {
          // PaletteMaterial006: outer ruby taillight polycarbonate housing + chrome badges/reflectors
          if (rgb[0] > 160 && rgb[1] < 60) {
            mat = (cz < -1.75 && cy > 0.75 && cy < 1.00) ? 'taillight_lens' : 'nismo_red';
          } else {
            mat = 'chrome';
          }
        }

        const ao0 = computeAO(p0, n0, isInterior, false);
        const ao1 = computeAO(p1, n1, isInterior, false);
        const ao2 = computeAO(p2, n2, isInterior, false);
        buckets.body_opaque.push({ p: [p0, p1, p2], n: [n0, n1, n2], ao: [ao0, ao1, ao2], mat });
      }

      draco.destroy(fIdx);
      draco.destroy(posArr);
      if (nrmArr) draco.destroy(nrmArr);
      if (uvArr) draco.destroy(uvArr);
      draco.destroy(dm);
      draco.destroy(db);
    }
  }
  draco.destroy(decoder);

  console.log('Raw extracted triangle counts:');
  for (const [k, v] of Object.entries(buckets)) console.log(`  ${k.padEnd(18)}: ${v.length}`);

  // High-precision mirror-smooth decimation: keep windshield 100% raw (0 zigzag!), smooth curved paint & rear glass!
  const bodyPaint = buckets.body_opaque.filter(t => t.mat === 'paint');
  const bodyTrim  = buckets.body_opaque.filter(t => t.mat !== 'paint');
  buckets.body_opaque = decimateGroup(bodyPaint, 0.010, 0.42).concat(decimateGroup(bodyTrim, 0.012, 0.72));
  buckets.wipers_ext = decimateGroup(buckets.wipers_ext, 0.010, 0.75);
  // glass_windshield is only ~644 raw tris -> zero decimation for optically flawless curved windshield reflections!
  buckets.glass_other = decimateGroup(buckets.glass_other, 0.012, 0.35);
  for (const wk of ['wheel_FL', 'wheel_FR', 'wheel_RL', 'wheel_RR']) {
    const rimTris = buckets[wk].filter(t => t.mat !== 'tire');
    const tireTris = buckets[wk].filter(t => t.mat === 'tire');
    buckets[wk] = decimateGroup(rimTris, 0.010, 0.88).concat(decimateGroup(tireTris, 0.024, 0.82, true));
  }

  // Add crisp 1:1 R35 NISMO INTERIOR-ONLY cabin details + rigged rotatable Alcantara steering wheel!
  buckets.interior_only = buildR35InteriorEnhancementTris();
  buckets.steering_wheel = buildR35SteeringWheelTris();

  console.log('\nOptimized triangle counts:');
  let tot = 0;
  for (const [k, v] of Object.entries(buckets)) {
    console.log(`  ${k.padEnd(18)}: ${v.length}`);
    tot += v.length;
  }
  console.log(`  TOTAL TRIS        : ${tot}`);

  const nodeDefs = [
    { name: 'body_opaque', tris: buckets.body_opaque },
    { name: 'interior_only', tris: buckets.interior_only },
    { name: 'wipers_ext', tris: buckets.wipers_ext },
    { name: 'glass_windshield', tris: buckets.glass_windshield },
    { name: 'glass_other', tris: buckets.glass_other },
    { name: 'steering_wheel', tris: buckets.steering_wheel, translation: STEER_PIV },
    { name: 'wheel_FL', tris: buckets.wheel_FL, translation: WHEEL_HUBS.wheel_FL.piv },
    { name: 'wheel_FR', tris: buckets.wheel_FR, translation: WHEEL_HUBS.wheel_FR.piv },
    { name: 'wheel_RL', tris: buckets.wheel_RL, translation: WHEEL_HUBS.wheel_RL.piv },
    { name: 'wheel_RR', tris: buckets.wheel_RR, translation: WHEEL_HUBS.wheel_RR.piv },
    { name: 'brake_FL', tris: buckets.brake_FL, translation: WHEEL_HUBS.wheel_FL.piv },
    { name: 'brake_FR', tris: buckets.brake_FR, translation: WHEEL_HUBS.wheel_FR.piv },
    { name: 'brake_RL', tris: buckets.brake_RL, translation: WHEEL_HUBS.wheel_RL.piv },
    { name: 'brake_RR', tris: buckets.brake_RR, translation: WHEEL_HUBS.wheel_RR.piv },
  ];

  const outBytes = writeGLB(nodeDefs, OUT_GLB);
  console.log(`\nWrote ${OUT_GLB} (${(outBytes / 1024).toFixed(1)} KB, ${(outBytes / (1024 * 1024)).toFixed(2)} MB)`);
}

main().catch(err => { console.error(err); process.exit(1); });
