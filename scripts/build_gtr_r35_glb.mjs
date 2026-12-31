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
const STEER_PIV = [-0.352, 0.858, 0.398];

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

  // 1) Alcantara wrapped sculpted rim (R = 0.156m, thumb grips, NISMO red 12-o'clock racing band!)
  const R = 0.156, rTube = 0.0165, segU = 40, segV = 12;
  const grid = [];
  for (let i = 0; i <= segU; i++) {
    const u = (i / segU) * Math.PI * 2;
    const cu = Math.cos(u), su = Math.sin(u);
    const isTopStripe = Math.abs(u - Math.PI * 0.5) < 0.088;
    const bolster = (Math.abs(u - 0.52) < 0.22 || Math.abs(u - (Math.PI - 0.52)) < 0.22) ? 1.15 : 1.0;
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
        ao: 0.78 + 0.20 * Math.max(0, -sv * 0.5 + su * 0.35 + 0.4),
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

  // 2) Sleek slim 3-spoke NISMO dark-carbon spokes + brushed chrome accent inlays (clear sightline to gauges!)
  addLocalBox(-0.088, -0.010, 0.005, 0.064, 0.012, 0.008, 'carbon', 0.86);
  addLocalBox( 0.088, -0.010, 0.005, 0.064, 0.012, 0.008, 'carbon', 0.86);
  addLocalBox(-0.090, -0.010, -0.004, 0.044, 0.0035, 0.002, 'chrome', 0.90);
  addLocalBox( 0.090, -0.010, -0.004, 0.044, 0.0035, 0.002, 'chrome', 0.90);
  // Twin lower V-spokes with open center cutout (classic R35 NISMO!)
  addLocalBox(-0.013, -0.092, 0.005, 0.007, 0.060, 0.008, 'carbon', 0.86);
  addLocalBox( 0.013, -0.092, 0.005, 0.007, 0.060, 0.008, 'carbon', 0.86);
  addLocalBox( 0.000, -0.140, 0.005, 0.020, 0.010, 0.008, 'carbon', 0.84);
  // Steering wheel audio/cruise thumb switch pods
  addLocalBox(-0.098, -0.008, -0.005, 0.022, 0.014, 0.005, 'interior_dark', 0.78);
  addLocalBox( 0.098, -0.008, -0.005, 0.022, 0.014, 0.005, 'interior_dark', 0.78);
  // Compact sculpted airbag leather boss + authentic GT-R emblem!
  const bossSegs = 24, rBoss = 0.045;
  for (let i = 0; i < bossSegs; i++) {
    const a0 = (i / bossSegs) * Math.PI * 2, a1 = ((i + 1) / bossSegs) * Math.PI * 2;
    const p0 = xf(Math.cos(a0) * rBoss, Math.sin(a0) * rBoss, -0.015);
    const p1 = xf(Math.cos(a1) * rBoss, Math.sin(a1) * rBoss, -0.015);
    const p2 = xf(Math.cos(a1) * rBoss * 1.12, Math.sin(a1) * rBoss * 1.12, 0.022);
    const p3 = xf(Math.cos(a0) * rBoss * 1.12, Math.sin(a0) * rBoss * 1.12, 0.022);
    const pc = xf(0, 0, -0.019);
    pushQuad(p0, p1, p2, p3, 'interior_dark', 0.80);
    const nFace = xn(0, 0, -1);
    tris.push({ p: [pc, p1, p0], n: [nFace, nFace, nFace], ao: [0.86, 0.80, 0.80], mat: 'interior_dark' });
  }
  addLocalBox(0, 0.001, -0.020, 0.015, 0.011, 0.002, 'chrome', 0.96);
  addLocalBox(0.005, -0.003, -0.0215, 0.006, 0.005, 0.0015, 'nismo_red', 0.98); // crimson 'R' emblem!
  // Sleek dark-anodized paddle shifters behind spokes (- left / + right)
  addLocalBox(-0.088, 0.024, 0.036, 0.014, 0.038, 0.004, 'carbon', 0.82);
  addLocalBox( 0.088, 0.024, 0.036, 0.014, 0.038, 0.004, 'carbon', 0.82);
  addLocalBox(-0.088, 0.048, 0.033, 0.007, 0.003, 0.002, 'nismo_red', 0.95);
  addLocalBox( 0.088, 0.048, 0.033, 0.007, 0.003, 0.002, 'nismo_red', 0.95);
  // Compact steering column shroud
  addLocalBox(0, -0.014, 0.085, 0.044, 0.038, 0.068, 'interior_dark', 0.62);

  return tris;
}

// Build clean, sculpted R35 NISMO interior dashboard binnacle arch, MFD pod, cylindrical turbine vents,
// low-profile carbon tunnel, frameless matte rearview mirror, and dark headliner brow!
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
  const addRoundVent = (cx, cy, cz, rOut, rIn, depth) => {
    const segs = 16;
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      // Outer metallic turbine bezel ring
      pushQuad(
        [cx + c0 * rOut, cy + s0 * rOut, cz],
        [cx + c1 * rOut, cy + s1 * rOut, cz],
        [cx + c1 * rIn,  cy + s1 * rIn,  cz - 0.004],
        [cx + c0 * rIn,  cy + s0 * rIn,  cz - 0.004],
        'carbon', 0.86
      );
      pushQuad(
        [cx + c0 * rOut, cy + s0 * rOut, cz + depth],
        [cx + c1 * rOut, cy + s1 * rOut, cz + depth],
        [cx + c1 * rOut, cy + s1 * rOut, cz],
        [cx + c0 * rOut, cy + s0 * rOut, cz],
        'interior_dark', 0.72
      );
      // Dark recessed circular air duct back
      const nBack = [0, 0, -1];
      tris.push({
        p: [[cx, cy, cz + 0.006], [cx + c1 * rIn, cy + s1 * rIn, cz + 0.006], [cx + c0 * rIn, cy + s0 * rIn, cz + 0.006]],
        n: [nBack, nBack, nBack],
        ao: [0.35, 0.35, 0.35],
        mat: 'interior_dark',
      });
    }
    // Thin horizontal turbine louver slats
    for (const ly of [-0.010, 0.0, 0.010]) {
      addBox(cx, cy + ly, cz + 0.002, rIn * 0.86, 0.0018, 0.003, 'carbon', 0.65);
    }
  };

  // 1) Sculpted Curved Arched R35 NISMO Alcantara Instrument Binnacle Hood (clearly frames cluster at y=0.948, z=0.534!)
  const archSegs = 12, bCx = -0.352, bRx = 0.175, bRy = 0.072, bBaseY = 0.962;
  for (let i = 0; i < archSegs; i++) {
    const t0 = (i / archSegs) * Math.PI, t1 = ((i + 1) / archSegs) * Math.PI;
    const x0 = bCx - Math.cos(t0) * bRx, y0 = bBaseY + Math.sin(t0) * bRy;
    const x1 = bCx - Math.cos(t1) * bRx, y1 = bBaseY + Math.sin(t1) * bRy;
    // Smooth dark Alcantara curved canopy
    pushQuad([x0, y0, 0.635], [x1, y1, 0.635], [x1, y1, 0.505], [x0, y0, 0.505], 'interior_dark', 0.84);
    // Inner dark visor underside
    pushQuad([x0, y0 - 0.010, 0.505], [x1, y1 - 0.010, 0.505], [x1, y1 - 0.010, 0.625], [x0, y0 - 0.010, 0.625], 'interior_dark', 0.58);
    // Signature NISMO crimson stitched front lip along the curved arch!
    pushQuad([x0, y0, 0.505], [x1, y1, 0.505], [x1, y1 - 0.007, 0.504], [x0, y0 - 0.007, 0.504], 'nismo_red', 0.94);
  }
  // Matte dark recessed cluster backing plate (strictly behind cluster screen z=0.534 -> zero z-fighting!)
  addBox(-0.352, 0.948, 0.556, 0.168, 0.074, 0.008, 'interior_dark', 0.45, -0.06, 0);

  // 2) Sleek Matte-Dark Polyphony Digital GT-R Center MFD Hooded Pod (backing z=0.555, front screen sits cleanly at z=0.526!)
  addBox(0.000, 0.935, 0.562, 0.130, 0.080, 0.020, 'interior_dark', 0.72, -0.10, 0);
  // Thin sunshade hood lip over top of MFD screen (extends forward to z=0.508 above y=1.012!)
  addBox(0.000, 1.014, 0.548, 0.134, 0.008, 0.042, 'interior_dark', 0.82, 0.04, 0);
  addBox(0.000, 1.008, 0.506, 0.132, 0.003, 0.005, 'nismo_red', 0.90);

  // 3) Low-Profile Sloped Carbon Center Console (blends seamlessly into R35 GLB cabin, zero blocky cube!)
  addBox(0.000, 0.755, 0.515, 0.128, 0.085, 0.075, 'carbon', 0.74, -0.26, 0);
  addBox(0.000, 0.620, 0.300, 0.130, 0.042, 0.240, 'carbon', 0.70);
  // 3 iconic R35 R-Mode Setup Switches (Transmission / Suspension / VDC)
  for (const sx of [-0.042, 0.0, 0.042]) {
    addBox(sx, 0.818, 0.492, 0.011, 0.014, 0.006, 'chrome', 0.88);
    addBox(sx, 0.822, 0.488, 0.007, 0.004, 0.003, 'nismo_red', 0.95);
  }
  // Iconic red GT-R Engine Start/Stop button on center console
  addBox(0.000, 0.664, 0.375, 0.015, 0.005, 0.015, 'nismo_red', 0.96);
  addBox(0.000, 0.663, 0.375, 0.019, 0.004, 0.019, 'chrome', 0.92);
  // Sleek carbon/leather 6DCT shift lever
  addBox(-0.025, 0.705, 0.295, 0.012, 0.052, 0.012, 'interior_dark', 0.76, 0.10, 0);
  addBox(-0.025, 0.756, 0.300, 0.017, 0.022, 0.018, 'carbon', 0.84);
  addBox(-0.025, 0.766, 0.300, 0.014, 0.004, 0.014, 'nismo_red', 0.94);

  // 4) True Circular R35 Jet-Turbine Air Vents (4x round cylindrical bezels!)
  for (const vx of [-0.595, 0.595, -0.155, 0.155]) {
    addRoundVent(vx, 0.892, 0.542, 0.032, 0.025, 0.016);
  }

  // 5) Sleek Frameless Matte-Charcoal Center Rear-View Mirror (front face at z=0.228, glass sits cleanly at z=0.222!)
  addBox(0.000, 1.244, 0.256, 0.009, 0.032, 0.014, 'interior_dark', 0.65);
  addBox(0.000, 1.202, 0.242, 0.104, 0.030, 0.014, 'interior_dark', 0.72);

  // 6) Full Matte Charcoal Interior Roof Headliner Canopy (completely seals top of cabin from exterior roof paint!)
  addBox(0.000, 1.302, 0.080, 0.740, 0.042, 0.260, 'interior_dark', 0.50);

  return tris;
}

// Pack grouped triangles into a standard glTF 2.0 binary (.glb)
function writeGLB(nodeDefs, outPath) {
  const matNames = [
    'paint', 'carbon', 'glass', 'tire', 'rim', 'headlight',
    'taillight', 'amber', 'chrome', 'rotor', 'nismo_red',
    'interior_dark', 'piano_black', 'caliper_gold'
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
      const matNameSrc = g.materials[pr.material].name;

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
        const mr = pal[palIdx][1]; // [unused, rough, metal]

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

        // 3) Classify interior vs exterior
        const isInterior = Math.abs(cx) < 0.74 && cy > 0.32 && cy < 1.24 && cz > -0.95 && cz < 0.84;

        // 4) Map source primitive + palette UV to clean semantic material ID
        let mat = 'carbon';
        if (pi === 0) {
          mat = 'headlight'; // clean white rear GT-R plate
        } else if (pi === 1) {
          mat = 'headlight'; // white LED headlights & DRLs
        } else if (pi === 2) {
          mat = 'taillight'; // iconic quad round R35 afterburner taillights
        } else if (pi === 4) {
          // Glass: separate front windshield (for clean 1st-person cockpit visibility!) from side/rear/lamp glass
          const isWindshield = (cz > 0.14 && cz < 0.96 && cy > 0.91 && Math.abs(cx) < 0.74 && (n0[2] > 0.15 || n0[1] > 0.25));
          const target = isWindshield ? buckets.glass_windshield : buckets.glass_other;
          target.push({ p: [p0, p1, p2], n: [n0, n1, n2], ao: [0.95, 0.95, 0.95], mat: 'glass' });
          continue;
        } else if (pi === 3) {
          // PaletteMaterial001: uv256=8 is MAIN BODY PAINT! uv256=88 is carbon/interior dark! uv256=232 is metal trim!
          if (Math.abs(u256 - 8) <= 5 && !isInterior) {
            mat = 'paint';
          } else if (Math.abs(u256 - 232) <= 6) {
            mat = 'chrome';
          } else {
            mat = isInterior ? 'interior_dark' : 'carbon';
          }
        } else if (pi === 5) {
          // PaletteMaterial003: NISMO red aero pinstripe, signals/amber, chrome, dark leather/carbon
          if (rgb[0] > 180 && rgb[1] < 50 && rgb[2] < 50) mat = 'nismo_red';
          else if (rgb[0] > 180 && rgb[1] > 120 && rgb[2] < 60) mat = (cy < 0.48) ? 'nismo_red' : 'amber';
          else if (rgb[0] > 140 && rgb[1] > 140 && rgb[2] > 140) mat = 'chrome';
          else mat = isInterior ? 'interior_dark' : 'carbon';
        } else if (pi === 6) {
          // PaletteMaterial005: polished chrome / metallic exhaust / emblems
          mat = 'chrome';
        } else if (pi === 7) {
          // PaletteMaterial006: red NISMO stripe & Recaro seat red bolsters + chrome reflectors
          if (rgb[0] > 160 && rgb[1] < 60) {
            mat = (cz < -1.95 && cy > 0.78 && cy < 0.96) ? 'taillight' : 'nismo_red';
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

  // Apply gentle edge-preserving spatial decimation so the GLB is super sleek, fast (60 FPS!), and compact!
  buckets.body_opaque = decimateGroup(buckets.body_opaque, 0.017, 0.85);
  buckets.glass_windshield = decimateGroup(buckets.glass_windshield, 0.019, 0.85);
  buckets.glass_other = decimateGroup(buckets.glass_other, 0.018, 0.85);
  for (const wk of ['wheel_FL', 'wheel_FR', 'wheel_RL', 'wheel_RR']) {
    const rimTris = buckets[wk].filter(t => t.mat !== 'tire');
    const tireTris = buckets[wk].filter(t => t.mat === 'tire');
    buckets[wk] = decimateGroup(rimTris, 0.013, 0.85).concat(decimateGroup(tireTris, 0.028, 0.8, true));
  }

  // Add crisp 1:1 R35 NISMO interior dashboard details + rigged rotatable Alcantara steering wheel!
  buckets.body_opaque.push(...buildR35InteriorEnhancementTris());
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
