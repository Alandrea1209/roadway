// Decodes real 1:1 OSM + DEM Beiyi Highway dataset and builds all pure WebGL 2 geometry:
// 1) 13.2 km 3D banked road ribbon + concrete curbs + 16m retaining wall skirts + W-beam steel guardrails
// 2) Carved 200x200 Nine Bends mountain terrain mesh + 160x160 Lanyang Plain & Guishan Island mesh
// 3) Instanced Taiwan roadside props: mountain trees, yellow/black hairpin chevrons, convex mirrors,
//    sodium streetlights, 台9線 KM marker posts, speed camera gantry, and Shipei County Line overlook!

import { BEIYI_DATA } from './beiyi_data.js';
import { CORRIDOR_META } from './corridor_meta.js';

function decodeB64(b64) {
  const bin = atob(b64);
  const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  return u8.buffer;
}

function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

export class BeiyiWorld {
  constructor(data = BEIYI_DATA) {
    this.data = data;
    const rawMeta = data.meta || {};
    this.meta = {
      id: rawMeta.id || 'shipei',
      shortName: rawMeta.shortName || '石牌 ⇄ 頭城',
      title: rawMeta.title || '台9線 北宜公路 · 石牌縣界 → 九彎十八拐 → 頭城',
      dataSource: rawMeta.dataSource || 'OSM + AWS Terrarium DEM',
      startKm: rawMeta.startKm ?? 56.5,
      endKm: rawMeta.endKm ?? 69.6,
      startName: rawMeta.startName || '石牌縣界公園',
      endName: rawMeta.endName || '頭城二城',
      startShort: rawMeta.startShort || '石牌',
      endShort: rawMeta.endShort || '頭城',
      fwdLabel: rawMeta.fwdLabel || '石牌 56.5K → 頭城 69.6K',
      revLabel: rawMeta.revLabel || '頭城 69.6K → 石牌 56.5K',
      fwdDirTag: rawMeta.fwdDirTag || '正向下坡',
      revDirTag: rawMeta.revDirTag || '反向挑戰',
      hasOcean: rawMeta.hasOcean !== false,
      hasNlscLand: !!(rawMeta.hasNlscLand || data.landPngB64),
      hasWideLandTex: !!(rawMeta.hasWideLandTex || data.wideLandPngB64),
      bridges: rawMeta.bridges || [],
      ...rawMeta,
    };
    this.landmarks = data.landmarks;
    this.hairpins = data.hairpins;
    this.n = this.meta.nPoints;
    this.ds = this.meta.ds;
    this.lengthM = this.meta.lengthM;
    // Authentic Taiwan 台9線 Fixed Radar Speed Cameras (route-specific!)
    this.speedCameras = rawMeta.speedCameras || [
      { s:   420, km: '56.9K', limit: 50 },
      { s:  1650, km: '58.1K', limit: 40 },
      { s:  2900, km: '59.4K', limit: 40 },
      { s:  4400, km: '60.9K', limit: 40 },
      { s:  5850, km: '62.3K', limit: 40 },
      { s:  7300, km: '63.8K', limit: 40 },
      { s:  9100, km: '65.6K', limit: 40 },
      { s: 10850, km: '67.3K', limit: 50 },
    ];

    const roadF32 = new Float32Array(decodeB64(data.roadB64));
    this.rx = new Float32Array(this.n);
    this.ry = new Float32Array(this.n);
    this.rz = new Float32Array(this.n);
    this.bank = new Float32Array(this.n);
    for (let i = 0; i < this.n; i++) {
      this.rx[i] = roadF32[i * 4];
      this.ry[i] = roadF32[i * 4 + 1];
      this.rz[i] = roadF32[i * 4 + 2];
      this.bank[i] = roadF32[i * 4 + 3];
    }

    // Precompute smooth forward tangents, right vectors, surface normals, curvature, and grade
    this.fx = new Float32Array(this.n);
    this.fy = new Float32Array(this.n);
    this.fz = new Float32Array(this.n);
    this.rtx = new Float32Array(this.n);
    this.rty = new Float32Array(this.n);
    this.rtz = new Float32Array(this.n);
    this.ux = new Float32Array(this.n);
    this.uy = new Float32Array(this.n);
    this.uz = new Float32Array(this.n);
    this.curv = new Float32Array(this.n);
    this.grade = new Float32Array(this.n);
    this.sArr = new Float32Array(this.n);

    for (let i = 1; i < this.n; i++) {
      this.sArr[i] = this.sArr[i - 1] + Math.hypot(this.rx[i] - this.rx[i - 1], this.rz[i] - this.rz[i - 1]);
    }
    this.lengthM = this.sArr[this.n - 1];

    for (let i = 0; i < this.n; i++) {
      const i0 = Math.max(0, i - 1), i1 = Math.min(this.n - 1, i + 1);
      let fx = this.rx[i1] - this.rx[i0];
      let fy = this.ry[i1] - this.ry[i0];
      let fz = this.rz[i1] - this.rz[i0];
      const hlen = Math.hypot(fx, fz) || 1;
      this.grade[i] = fy / hlen;
      const fl = Math.hypot(fx, fy, fz) || 1;
      fx /= fl; fy /= fl; fz /= fl;
      this.fx[i] = fx; this.fy[i] = fy; this.fz[i] = fz;

      // Horizontal right vector = forward × worldUp(0,1,0) = (-fz, 0, fx) normalized
      let r0x = -fz / (Math.hypot(fx, fz) || 1);
      let r0z =  fx / (Math.hypot(fx, fz) || 1);
      // Up vector perpendicular to forward & horizontal right
      let u0x = -fy * r0z;
      let u0y =  fx * r0z - fz * r0x;
      let u0z =  fy * r0x;
      const ul = Math.hypot(u0x, u0y, u0z) || 1;
      u0x /= ul; u0y /= ul; u0z /= ul;

      // Apply subtle banking roll around forward axis
      const cb = Math.cos(this.bank[i]), sb = Math.sin(this.bank[i]);
      this.rtx[i] = r0x * cb + u0x * sb;
      this.rty[i] = u0y * sb;
      this.rtz[i] = r0z * cb + u0z * sb;
      this.ux[i] = u0x * cb - r0x * sb;
      this.uy[i] = u0y * cb;
      this.uz[i] = u0z * cb - r0z * sb;

      // Local curvature
      const ia = Math.max(0, i - 3), ib = Math.min(this.n - 1, i + 3);
      const ax = this.rx[i] - this.rx[ia], az = this.rz[i] - this.rz[ia];
      const bx = this.rx[ib] - this.rx[i], bz = this.rz[ib] - this.rz[i];
      const la = Math.hypot(ax, az), lb = Math.hypot(bx, bz);
      if (la > 0.5 && lb > 0.5) {
        const ang = Math.atan2((ax * bz - az * bx) / (la * lb), (ax * bx + az * bz) / (la * lb));
        this.curv[i] = Math.max(-0.08, Math.min(0.08, ang / (0.5 * (la + lb))));
      }
    }

    // Phase 1 (1:1 Corridor): Per-station real OSM variable road widths (pullouts, viewpoints, hairpin aprons) + bridges!
    this.corridorMeta = CORRIDOR_META[this.meta.id] || { pullouts: [], bridges: this.meta.bridges || [], hdTile: null };
    if ((!this.meta.bridges || !this.meta.bridges.length) && this.corridorMeta.bridges?.length) {
      this.meta.bridges = this.corridorMeta.bridges;
    }
    this.halfWL = new Float32Array(this.n);
    this.halfWR = new Float32Array(this.n);
    this.isBridge = new Uint8Array(this.n);
    const bridges = this.corridorMeta.bridges || this.meta.bridges || [];
    const pullouts = this.corridorMeta.pullouts || [];
    for (let i = 0; i < this.n; i++) {
      const s = this.sArr[i];
      let onBr = 0;
      for (let b = 0; b < bridges.length; b++) {
        if (s >= bridges[b].s0 && s <= bridges[b].s1) { onBr = 1; break; }
      }
      this.isBridge[i] = onBr;
      // Tight hairpins subtly flare inner paved apron (+0.48m) like real Beiyi Highway
      const k = this.curv[i];
      const hpExtra = Math.max(0, Math.min(0.48, (Math.abs(k) - 0.018) * 18.0));
      let wL = 4.65 + (k < 0 ? hpExtra : 0);
      let wR = 4.65 + (k > 0 ? hpExtra : 0);
      if (!onBr) {
        for (let p = 0; p < pullouts.length; p++) {
          const po = pullouts[p];
          const dsP = Math.abs(s - po.s);
          const span = po.halfLen + 22.0;
          if (dsP < span) {
            let t = 1.0;
            if (dsP > po.halfLen) {
              const u = (dsP - po.halfLen) / 22.0;
              t = 0.5 * (1 + Math.cos(u * Math.PI));
            }
            if (po.side > 0) wR = Math.max(wR, 4.65 + po.extraW * t);
            else             wL = Math.max(wL, 4.65 + po.extraW * t);
          }
        }
      }
      this.halfWL[i] = wL;
      this.halfWR[i] = wR;
    }

    // Decode terrain heightmaps (Int16 decimeters -> Float32 meters)
    const locI16 = new Int16Array(decodeB64(data.localB64));
    this.localMeta = data.local;
    this.localH = new Float32Array(locI16.length);
    for (let i = 0; i < locI16.length; i++) this.localH[i] = locI16[i] * 0.1;

    const wideI16 = new Int16Array(decodeB64(data.wideB64));
    this.wideMeta = data.wide;
    this.wideH = new Float32Array(wideI16.length);
    for (let i = 0; i < wideI16.length; i++) this.wideH[i] = wideI16[i] * 0.1;
  }

  sampleRoadBounds(s) {
    const cl = Math.max(0, Math.min(this.lengthM - 0.01, s));
    let i = Math.min(this.n - 2, Math.max(0, Math.floor(cl / this.ds)));
    while (i < this.n - 2 && this.sArr[i + 1] < cl) i++;
    while (i > 0 && this.sArr[i] > cl) i--;
    const seg = Math.max(1e-4, this.sArr[i + 1] - this.sArr[i]);
    const t = Math.max(0, Math.min(1, (cl - this.sArr[i]) / seg));
    return {
      leftW: this.halfWL[i] + (this.halfWL[i + 1] - this.halfWL[i]) * t,
      rightW: this.halfWR[i] + (this.halfWR[i + 1] - this.halfWR[i]) * t,
      isBridge: this.isBridge[i] > 0 || this.isBridge[i + 1] > 0,
    };
  }

  // Exact O(1) interpolated road frame at arc-length s (meters)
  sampleRoad(s, out = {}) {
    const cl = Math.max(0, Math.min(this.lengthM - 0.01, s));
    // Fast estimate + small correction since spacing is nearly uniform ~4m
    let i = Math.min(this.n - 2, Math.max(0, Math.floor(cl / this.ds)));
    while (i < this.n - 2 && this.sArr[i + 1] < cl) i++;
    while (i > 0 && this.sArr[i] > cl) i--;
    const seg = Math.max(1e-4, this.sArr[i + 1] - this.sArr[i]);
    const t = Math.max(0, Math.min(1, (cl - this.sArr[i]) / seg));
    const lerp = (a, b) => a + (b - a) * t;

    out.s = cl;
    out.x = lerp(this.rx[i], this.rx[i + 1]);
    out.y = lerp(this.ry[i], this.ry[i + 1]);
    out.z = lerp(this.rz[i], this.rz[i + 1]);

    let fx = lerp(this.fx[i], this.fx[i + 1]);
    let fy = lerp(this.fy[i], this.fy[i + 1]);
    let fz = lerp(this.fz[i], this.fz[i + 1]);
    const fl = Math.hypot(fx, fy, fz) || 1;
    out.fx = fx / fl; out.fy = fy / fl; out.fz = fz / fl;

    let rx = lerp(this.rtx[i], this.rtx[i + 1]);
    let ry = lerp(this.rty[i], this.rty[i + 1]);
    let rz = lerp(this.rtz[i], this.rtz[i + 1]);
    const rl = Math.hypot(rx, ry, rz) || 1;
    out.rx = rx / rl; out.ry = ry / rl; out.rz = rz / rl;

    let ux = lerp(this.ux[i], this.ux[i + 1]);
    let uy = lerp(this.uy[i], this.uy[i + 1]);
    let uz = lerp(this.uz[i], this.uz[i + 1]);
    const ul = Math.hypot(ux, uy, uz) || 1;
    out.ux = ux / ul; out.uy = uy / ul; out.uz = uz / ul;

    out.k = lerp(this.curv[i], this.curv[i + 1]);
    out.grade = lerp(this.grade[i], this.grade[i + 1]);
    out.bank = lerp(this.bank[i], this.bank[i + 1]);
    return out;
  }

  sampleLocalHeight(x, z) {
    const m = this.localMeta;
    const fx = ((x - m.x0) / (m.x1 - m.x0)) * (m.n - 1);
    const fz = ((z - m.z0) / (m.z1 - m.z0)) * (m.n - 1);
    if (fx < 0 || fx >= m.n - 1 || fz < 0 || fz >= m.n - 1) return 0;
    const x0 = Math.floor(fx), z0 = Math.floor(fz);
    const wx = fx - x0, wz = fz - z0;
    const n = m.n, h = this.localH;
    const h00 = h[z0 * n + x0], h10 = h[z0 * n + x0 + 1];
    const h01 = h[(z0 + 1) * n + x0], h11 = h[(z0 + 1) * n + x0 + 1];
    return (h00 * (1 - wx) + h10 * wx) * (1 - wz) + (h01 * (1 - wx) + h11 * wx) * wz;
  }

  buildGPU(gl, onTexReady = null) {
    const road = this._buildRoadMesh(gl);
    const corridorTerrain = this._buildCorridorMesh(gl);
    const leafTex = this._createFoliageAtlas(gl);
    const foliage = this._buildBotanicalFoliage(gl);
    const signTex = this._createSignAtlas(gl);
    const signs = this._buildRoadSigns(gl);
    const lm = this.localMeta;
    const wm = this.wideMeta;
    const gpu = {
      road,
      corridorTerrain,
      localTerrain: this._buildHeightmapMesh(gl, this.localH, this.localMeta),
      wideTerrain: this._buildHeightmapMesh(gl, this.wideH, this.wideMeta),
      ocean: this.meta.hasOcean ? this._buildOceanQuad(gl) : null,
      props: this._buildInstancedProps(gl),
      foliage,
      leafTex,
      landTex: null,
      wideLandTex: null,
      signTex,
      signs,
      hasLandTex: !!this.data.landPngB64,
      landMode: 0,
      landHdReady: false,
      landBounds: [lm.x0, lm.z0, 1.0 / Math.max(1, lm.x1 - lm.x0), 1.0 / Math.max(1, lm.z1 - lm.z0)],
      hasWideLandTex: !!this.data.wideLandPngB64,
      wideLandMode: 1,
      wideLandBounds: [wm.x0, wm.z0, 1.0 / Math.max(1, wm.x1 - wm.x0), 1.0 / Math.max(1, wm.z1 - wm.z0)],
    };
    const hdTileUrl = (!window.__BEIYI_STANDALONE__ && this.corridorMeta?.hdTile) ? `./${this.corridorMeta.hdTile}` : null;
    gpu.landTex = this._createLandTex(gl, this.data.landPngB64, [56, 78, 46, 0], (m) => { gpu.landMode = m; }, () => { onTexReady?.(); }, hdTileUrl, () => { gpu.landHdReady = true; onTexReady?.(); });
    gpu.wideLandTex = this._createLandTex(gl, this.data.wideLandPngB64, [0, 0, 0, 0], (m) => { gpu.wideLandMode = m; }, onTexReady);
    this.gpu = gpu;
    return gpu;
  }

  _detectLandMode(img) {
    // Auto-detect PNG encoding: 0 = RGB PHOTO2 orthophoto + A discrete biome (0..4/85/170/255); 1 = 4-channel RGBA masks (R=agri, G=urban, B=water, A=forest)
    try {
      const w = Math.min(64, img.width || 64);
      const h = Math.min(64, img.height || 64);
      const cv = document.createElement('canvas');
      cv.width = w; cv.height = h;
      const ctx = cv.getContext('2d', { willReadFrequently: true });
      if (!ctx) return 0;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, 0, 0, w, h);
      const d = ctx.getImageData(0, 0, w, h).data;
      const total = w * h;
      let discreteA = 0, pureForestA = 0;
      for (let i = 0; i < d.length; i += 4) {
        const r = d[i], g = d[i + 1], b = d[i + 2], a = d[i + 3];
        const distBio = Math.min(a, Math.abs(a - 85), Math.abs(a - 170), Math.abs(a - 255));
        if (distBio <= 6) discreteA++;
        if (a > 20 && r <= 8 && g <= 8 && b <= 8) pureForestA++;
      }
      if (pureForestA / total > 0.10) return 1;
      if (discreteA / total > 0.92) return 0;
      return 1;
    } catch {
      return 0;
    }
  }

  _createLandTex(gl, b64, fallbackRGBA, onMode = null, onTexReady = null, hdUrl = null, onHdReady = null) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(fallbackRGBA));
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    let hdLoaded = false;
    const uploadImg = (img, isHd) => {
      if (!gl.isTexture(tex)) return;
      if (!isHd && hdLoaded) return;
      if (isHd) hdLoaded = true;
      if (onMode) onMode(isHd ? 0 : this._detectLandMode(img));
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      if (isHd) {
        gl.generateMipmap(gl.TEXTURE_2D);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
        const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
        if (aniso) {
          const maxA = gl.getParameter(aniso.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 4;
          gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, maxA));
        }
        onHdReady?.();
      } else {
        onTexReady?.();
      }
    };
    if (b64 && typeof Image !== 'undefined') {
      const img = new Image();
      img.onload = () => uploadImg(img, false);
      img.src = 'data:image/png;base64,' + b64;
    }
    if (hdUrl && typeof Image !== 'undefined') {
      const hd = new Image();
      hd.onload = () => uploadImg(hd, true);
      hd.onerror = () => {};
      hd.src = hdUrl;
    }
    return tex;
  }

  disposeGPU(gl, gpu) {
    if (!gpu) return;
    const delMesh = (m) => {
      if (!m) return;
      if (m.vao) gl.deleteVertexArray(m.vao);
      if (m.vbo) gl.deleteBuffer(m.vbo);
      if (m.ebo) gl.deleteBuffer(m.ebo);
      if (m.ibo) gl.deleteBuffer(m.ibo);
    };
    delMesh(gpu.road);
    delMesh(gpu.corridorTerrain);
    delMesh(gpu.localTerrain);
    delMesh(gpu.wideTerrain);
    delMesh(gpu.ocean);
    for (const p of (gpu.props || [])) delMesh(p);
    for (const f of (gpu.foliage || [])) delMesh(f);
    if (gpu.signs) {
      delMesh(gpu.signs.panels);
      delMesh(gpu.signs.poles);
      delMesh(gpu.signs.decals);
    }
    if (gpu.leafTex) gl.deleteTexture(gpu.leafTex);
    if (gpu.landTex) gl.deleteTexture(gpu.landTex);
    if (gpu.wideLandTex) gl.deleteTexture(gpu.wideLandTex);
    if (gpu.signTex) gl.deleteTexture(gpu.signTex);
  }

  _buildRoadMesh(gl) {
    // Profile cross-section at every road station (right-handed, d from left to right):
    // 0: left retaining wall bottom (-5.6m, -14m)
    // 1: left curb outer (-5.2m, +0.20m)
    // 2: left asphalt edge (-4.6m, 0.0m)
    // 3: center crown (0.0m, +0.04m)
    // 4: right asphalt edge (+4.6m, 0.0m)
    // 5: right curb outer (+5.2m, +0.20m)
    // 6: right retaining wall bottom (+5.6m, -14m)
    // PLUS two continuous galvanized steel W-beam guardrails at d = ±4.95m (y = 0.42..0.76m)!
    const n = this.n;
    const pos = [], nrm = [], uv = [], idx = [];
    let voff = 0;

    const addStrip = (profileFn, closedSide = false) => {
      const kPts = profileFn(0).length;
      const base = voff;
      for (let i = 0; i < n; i++) {
        const s = this.sArr[i], c = this.curv[i];
        const rx = this.rx[i], ry = this.ry[i], rz = this.rz[i];
        const rtx = this.rtx[i], rty = this.rty[i], rtz = this.rtz[i];
        const ux = this.ux[i], uy = this.uy[i], uz = this.uz[i];
        const prof = profileFn(i);
        for (let j = 0; j < kPts; j++) {
          const [d, h, nxL, nyL, stype] = prof[j];
          pos.push(rx + rtx * d + ux * h, ry + rty * d + uy * h, rz + rtz * d + uz * h);
          nrm.push(rtx * nxL + ux * nyL, rty * nxL + uy * nyL, rtz * nxL + uz * nyL);
          uv.push(d, s, c, stype);
        }
      }
      for (let i = 0; i < n - 1; i++) {
        for (let j = 0; j < kPts - 1; j++) {
          const a = base + i * kPts + j;
          const b = a + 1;
          const c = base + (i + 1) * kPts + j + 1;
          const d = base + (i + 1) * kPts + j;
          idx.push(a, d, c, a, c, b);
        }
      }
      voff += n * kPts;
    };

    // Main road asphalt surface (smooth crown + real OSM variable pullout/viewpoint widths, stype = 0)
    addStrip((i) => {
      const wL = this.halfWL[i], wR = this.halfWR[i];
      return [
        [-wL,   0.00, 0, 1, 0],
        [-2.30, 0.02, 0, 1, 0],
        [ 0.00, 0.04, 0, 1, 0],
        [ 2.30, 0.02, 0, 1, 0],
        [ wR,   0.00, 0, 1, 0],
      ];
    });

    // Left & Right Concrete Curbs (stype = 1) tracking dynamic road width
    addStrip((i) => {
      const wL = this.halfWL[i];
      return [
        [-(wL + 0.60), 0.18, 0, 1, 1],
        [-(wL + 0.07), 0.18, 0, 1, 1],
        [-wL,          0.00, 1, 0.2, 1],
      ];
    });
    addStrip((i) => {
      const wR = this.halfWR[i];
      return [
        [ wR,          0.00, -1, 0.2, 1],
        [ wR + 0.07,   0.18,  0, 1, 1],
        [ wR + 0.60,   0.18,  0, 1, 1],
      ];
    });

    // Deep Concrete Retaining Wall / Embankment Skirts on BOTH sides (stype = 2) -> zero floating edges on Nine Bends!
    addStrip((i) => {
      const wL = this.halfWL[i];
      const drop = this.isBridge[i] ? -2.2 : -28.0;
      const outD = this.isBridge[i] ? -(wL + 0.85) : -(wL + 3.15);
      return [
        [outD, drop, -0.95, 0.3, 2],
        [-(wL + 0.60), 0.18, -0.95, 0.3, 2],
      ];
    });
    addStrip((i) => {
      const wR = this.halfWR[i];
      const drop = this.isBridge[i] ? -2.2 : -28.0;
      const outD = this.isBridge[i] ? (wR + 0.85) : (wR + 3.15);
      return [
        [wR + 0.60, 0.18,  0.95, 0.3, 2],
        [outD,      drop,  0.95, 0.3, 2],
      ];
    });

    // Determine uphill (mountain cut-slope) vs downhill (valley cliff) side from real DEM 50m outside carved road corridor!
    // Matches real Nine Bends footage (~92% asymmetric: uphill concrete toe-wall + downhill galvanized W-beam guardrail)
    const rawML = new Uint8Array(n);
    const rawMR = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const hL = this.sampleLocalHeight(this.rx[i] - this.rtx[i] * 50.0, this.rz[i] - this.rtz[i] * 50.0);
      const hR = this.sampleLocalHeight(this.rx[i] + this.rtx[i] * 50.0, this.rz[i] + this.rtz[i] * 50.0);
      rawML[i] = (hL > hR + 3.0) ? 1 : 0;
      rawMR[i] = (hR > hL + 3.0) ? 1 : 0;
    }
    // Majority smooth over ±4 stations (32m window) so guardrail / toe-wall transitions are clean and realistic
    this.mtnLeft = new Uint8Array(n);
    this.mtnRight = new Uint8Array(n);
    const railMaskL = new Uint8Array(n); // 0=guardrail, 1=toe-wall, 2=bridge parapet
    const railMaskR = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      let sL = 0, sR = 0, cnt = 0;
      for (let k = Math.max(0, i - 4); k <= Math.min(n - 1, i + 4); k++) {
        sL += rawML[k]; sR += rawMR[k]; cnt++;
      }
      this.mtnLeft[i] = sL * 2 >= cnt ? 1 : 0;
      this.mtnRight[i] = sR * 2 >= cnt ? 1 : 0;
      railMaskL[i] = this.isBridge[i] ? 2 : this.mtnLeft[i];
      railMaskR[i] = this.isBridge[i] ? 2 : this.mtnRight[i];
    }

    // Segmented strip helper: supports dynamic per-station profiles!
    const addMaskedStrip = (mask, targetVal, profileFn) => {
      const kPts = profileFn(0).length;
      let i = 0;
      while (i < n) {
        if (mask[i] !== targetVal) { i++; continue; }
        const start = i;
        while (i < n && mask[i] === targetVal) i++;
        const end = i - 1;
        if (end <= start) continue;
        const base = voff;
        for (let k = start; k <= end; k++) {
          const s = this.sArr[k], c = this.curv[k];
          const rx = this.rx[k], ry = this.ry[k], rz = this.rz[k];
          const rtx = this.rtx[k], rty = this.rty[k], rtz = this.rtz[k];
          const ux = this.ux[k], uy = this.uy[k], uz = this.uz[k];
          const prof = profileFn(k);
          for (let j = 0; j < kPts; j++) {
            const [d, h, nxL, nyL, stype] = prof[j];
            pos.push(rx + rtx * d + ux * h, ry + rty * d + uy * h, rz + rtz * d + uz * h);
            nrm.push(rtx * nxL + ux * nyL, rty * nxL + uy * nyL, rtz * nxL + uz * nyL);
            uv.push(d, s, c, stype);
          }
        }
        const segLen = end - start + 1;
        for (let k = 0; k < segLen - 1; k++) {
          for (let j = 0; j < kPts - 1; j++) {
            const a = base + k * kPts + j;
            const b = a + 1;
            const c = base + (k + 1) * kPts + j + 1;
            const d = base + (k + 1) * kPts + j;
            idx.push(a, d, c, a, c, b);
          }
        }
        voff += segLen * kPts;
      }
    };

    // Valley/Cliff Side: Galvanized Steel W-Beam Guardrail tracking dynamic shoulder width (stype = 3)
    addMaskedStrip(railMaskL, 0, (k) => {
      const e = -(this.halfWL[k] + 0.33);
      return [
        [e - 0.08, 0.44, -1, 0, 3],
        [e - 0.08, 0.78,  0, 1, 3],
        [e + 0.08, 0.78,  1, 0, 3],
        [e + 0.08, 0.44,  1, 0, 3],
      ];
    });
    addMaskedStrip(railMaskR, 0, (k) => {
      const e = this.halfWR[k] + 0.33;
      return [
        [e - 0.08, 0.44, -1, 0, 3],
        [e - 0.08, 0.78, -1, 0, 3],
        [e + 0.08, 0.78,  0, 1, 3],
        [e + 0.08, 0.44,  1, 0, 3],
      ];
    });

    // Mountain Cut-Slope Side: Low Weathered Concrete Toe-Wall tracking dynamic shoulder width (stype = 4)
    addMaskedStrip(railMaskL, 1, (k) => {
      const e = -this.halfWL[k];
      return [
        [e - 0.90, 0.92, 0.2, 0.98, 4],
        [e - 0.37, 0.88, 0.92, 0.38, 4],
        [e - 0.27, 0.16, 0.98, 0.18, 4],
      ];
    });
    addMaskedStrip(railMaskR, 1, (k) => {
      const e = this.halfWR[k];
      return [
        [e + 0.27, 0.16, -0.98, 0.18, 4],
        [e + 0.37, 0.88, -0.92, 0.38, 4],
        [e + 0.90, 0.92, -0.2, 0.98, 4],
      ];
    });

    // Real Taiwan Highway Bridges (坪林橋 / 碧湖橋 / 湖底橋 / 金面溪橋 / 二城高架橋): Solid Concrete Jersey Bridge Parapets (stype = 5)!
    addMaskedStrip(railMaskL, 2, (k) => {
      const e = -this.halfWL[k];
      return [
        [e - 0.62, 1.06, -0.85, 0.52, 5],
        [e - 0.32, 1.06,  0.00, 1.00, 5],
        [e - 0.24, 0.46,  0.94, 0.34, 5],
        [e - 0.08, 0.18,  0.98, 0.18, 5],
      ];
    });
    addMaskedStrip(railMaskR, 2, (k) => {
      const e = this.halfWR[k];
      return [
        [e + 0.08, 0.18, -0.98, 0.18, 5],
        [e + 0.24, 0.46, -0.94, 0.34, 5],
        [e + 0.32, 1.06,  0.00, 1.00, 5],
        [e + 0.62, 1.06,  0.85, 0.52, 5],
      ];
    });

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const bind = (loc, arr, size) => {
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    };
    bind(0, pos, 3);
    bind(1, nrm, 3);
    bind(2, uv, 4);
    const ib = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(idx), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, count: idx.length };
  }

  // Phase 1 (1:1 Real-World Corridor): High-Density ±54m Roadside Cut-Slope & Valley Cliff Mesh!
  // Replaces coarse ~25m DEM blobby hills right next to the highway with authentic Taiwan 60° fractured rock cut-slopes,
  // stepped benches, flat pullout shelves, and sheer valley drop-offs, guaranteed 0 road clipping across Nine Bends hairpins!
  _buildCorridorMesh(gl) {
    const n = this.n;
    const step = 2; // ~8m longitudinal spacing (~1650..2100 stations = crisp & super fast!)
    const stations = [];
    for (let i = 0; i < n; i += step) stations.push(i);
    if (stations[stations.length - 1] !== n - 1) stations.push(n - 1);
    const m = stations.length;

    // Fast 16m spatial hash of ALL road stations so corridor vertices NEVER clip into another hairpin leg!
    const CELL = 16.0;
    const roadGrid = new Map();
    for (let i = 0; i < n; i++) {
      const cx = Math.floor(this.rx[i] / CELL), cz = Math.floor(this.rz[i] / CELL);
      const key = `${cx},${cz}`;
      let arr = roadGrid.get(key);
      if (!arr) { arr = []; roadGrid.set(key, arr); }
      arr.push(i);
    }
    const minNearbyRoadY = (wx, wz, selfIdx) => {
      const cx = Math.floor(wx / CELL), cz = Math.floor(wz / CELL);
      let minY = 1e9;
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const arr = roadGrid.get(`${cx + dx},${cz + dz}`);
          if (!arr) continue;
          for (let k = 0; k < arr.length; k++) {
            const ri = arr[k];
            if (Math.abs(ri - selfIdx) < 10) continue;
            const ddx = wx - this.rx[ri], ddz = wz - this.rz[ri];
            if (ddx * ddx + ddz * ddz < 110.0) {
              if (this.ry[ri] < minY) minY = this.ry[ri];
            }
          }
        }
      }
      return minY;
    };

    const rockNoise = (x, z) => (
      Math.sin(x * 0.085 + z * 0.042) * 0.55 +
      Math.cos(x * 0.031 - z * 0.097) * 0.45 +
      Math.sin(x * 0.21 - z * 0.17) * 0.25
    );

    const RINGS = [0.65, 2.5, 6.0, 12.0, 22.0, 36.0, 54.0];
    const R = RINGS.length;
    const totalVerts = m * R * 2;
    const pos = new Float32Array(totalVerts * 3);
    const nrm = new Float32Array(totalVerts * 3);
    const idx = new Uint32Array((m - 1) * (R - 1) * 6 * 2);

    const buildSide = (sideSign, vertBase, idxBase) => {
      for (let si = 0; si < m; si++) {
        const i = stations[si];
        const rx = this.rx[i], ry = this.ry[i], rz = this.rz[i];
        const rtx = this.rtx[i], rtz = this.rtz[i];
        const rLen = Math.hypot(rtx, rtz) || 1;
        const nxH = (rtx / rLen) * sideSign;
        const nzH = (rtz / rLen) * sideSign;
        const wEdge = sideSign > 0 ? this.halfWR[i] : this.halfWL[i];
        const isMtn = sideSign > 0 ? (this.mtnRight[i] === 1) : (this.mtnLeft[i] === 1);
        const isBr = this.isBridge[i] === 1;
        const isPullout = wEdge > 5.4;

        // Prevent inner curve self-folding on tight Nine Bends hairpins!
        const curvInner = this.curv[i] * sideSign;
        const maxReach = curvInner > 0.008 ? Math.max(14.0, Math.min(54.0, 0.72 / curvInner)) : 54.0;
        const reachScale = maxReach / 54.0;

        for (let r = 0; r < R; r++) {
          const lat = RINGS[r] * reachScale;
          const distFromCenter = wEdge + lat;
          const wx = rx + nxH * distFromCenter;
          const wz = rz + nzH * distFromCenter;
          const demY = this.sampleLocalHeight(wx, wz);
          const rn = rockNoise(wx, wz);
          let wy;

          if (isBr) {
            // Beneath real highway bridge spans, drop terrain cleanly into creek/valley ravine
            const dip = r === 0 ? -3.2 : -6.5;
            wy = Math.min(ry + dip, demY - 0.35);
          } else if (isMtn) {
            // Authentic Taiwan mountain-pass steep 60° rock cut-slope with stepped bench ledge!
            const flatShelf = isPullout ? 0.38 : 1.0;
            let cutH;
            if (r === 0)      cutH = 0.86;
            else if (r === 1) cutH = 0.86 + (2.75 + 0.65 * rn) * flatShelf;
            else if (r === 2) cutH = 0.86 + (6.80 + 1.45 * rn) * flatShelf; // steep fractured rock wall!
            else if (r === 3) cutH = 0.86 + (10.2 + 1.95 * rn) * flatShelf; // stepped rock bench
            else if (r === 4) cutH = 0.86 + (15.5 + 2.40 * rn) * flatShelf;
            else              cutH = Math.max(0.86 + 18.0 * flatShelf, demY - ry);
            const targetCut = ry + cutH;
            // Seamlessly blend steep geometric rock cut into real DEM by outer rings
            const demBlend = r <= 2 ? 0.0 : (r === 3 ? 0.25 : (r === 4 ? 0.58 : (r === 5 ? 0.88 : 1.0)));
            wy = targetCut * (1 - demBlend) + (demY - 0.14) * demBlend;
            if (r >= 2 && demY > wy + 0.2) wy = Math.max(wy, demY - 0.10);
          } else {
            // Valley / cliff side: drop cleanly below steel guardrail & stitch into real DEM slope!
            const dropH = r === 0 ? -0.35 : (r === 1 ? -1.85 - 0.35 * rn : (r === 2 ? -4.8 - 0.8 * rn : -9.5));
            const targetDrop = ry + dropH;
            const demBlend = r === 0 ? 0.0 : (r === 1 ? 0.15 : (r === 2 ? 0.45 : (r === 3 ? 0.78 : 1.0)));
            wy = targetDrop * (1 - demBlend) + (demY - 0.14) * demBlend;
            // Never rise above road surface on valley side!
            if (r <= 2) wy = Math.min(wy, ry - 0.22);
          }

          // Switchback clearance guarantee: never poke through another nearby leg of a hairpin!
          const otherY = minNearbyRoadY(wx, wz, i);
          if (otherY < 1e8 && wy > otherY - 1.25) {
            wy = otherY - 1.25;
          }

          const vi = vertBase + si * R + r;
          pos[vi * 3] = wx;
          pos[vi * 3 + 1] = wy;
          pos[vi * 3 + 2] = wz;
        }
      }

      // Compute smooth geometric vertex normals so TERRAIN_FS renders sharp 60° rock cliff shading!
      for (let si = 0; si < m; si++) {
        const s0 = Math.max(0, si - 1), s1 = Math.min(m - 1, si + 1);
        for (let r = 0; r < R; r++) {
          const r0 = Math.max(0, r - 1), r1 = Math.min(R - 1, r + 1);
          const iS0 = (vertBase + s0 * R + r) * 3;
          const iS1 = (vertBase + s1 * R + r) * 3;
          const iR0 = (vertBase + si * R + r0) * 3;
          const iR1 = (vertBase + si * R + r1) * 3;
          const tsx = pos[iS1] - pos[iS0], tsy = pos[iS1 + 1] - pos[iS0 + 1], tsz = pos[iS1 + 2] - pos[iS0 + 2];
          const trx = pos[iR1] - pos[iR0], try_ = pos[iR1 + 1] - pos[iR0 + 1], trz = pos[iR1 + 2] - pos[iR0 + 2];
          // Cross product oriented upward (+Y)
          let nx = tsy * trz - tsz * try_;
          let ny = tsz * trx - tsx * trz;
          let nz = tsx * try_ - tsy * trx;
          if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
          const nl = Math.hypot(nx, ny, nz) || 1;
          const vi = (vertBase + si * R + r) * 3;
          nrm[vi] = nx / nl;
          nrm[vi + 1] = ny / nl;
          nrm[vi + 2] = nz / nl;
        }
      }

      let p = idxBase;
      for (let si = 0; si < m - 1; si++) {
        for (let r = 0; r < R - 1; r++) {
          const a = vertBase + si * R + r;
          const b = a + 1;
          const c = vertBase + (si + 1) * R + r + 1;
          const d = vertBase + (si + 1) * R + r;
          idx[p++] = a; idx[p++] = d; idx[p++] = c;
          idx[p++] = a; idx[p++] = c; idx[p++] = b;
        }
      }
      return p;
    };

    const pMid = buildSide(-1, 0, 0);
    buildSide(1, m * R, pMid);

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, pos, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    const nbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, nbo);
    gl.bufferData(gl.ARRAY_BUFFER, nrm, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
    const ebo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, vbo, ebo, count: idx.length };
  }

  _buildHeightmapMesh(gl, hArr, meta) {
    const N = meta.n;
    const dx = (meta.x1 - meta.x0) / (N - 1);
    const dz = (meta.z1 - meta.z0) / (N - 1);
    const pos = new Float32Array(N * N * 3);
    const nrm = new Float32Array(N * N * 3);
    const idx = new Uint32Array((N - 1) * (N - 1) * 6);

    for (let z = 0; z < N; z++) {
      const wz = meta.z0 + z * dz;
      for (let x = 0; x < N; x++) {
        const wx = meta.x0 + x * dx;
        const k = z * N + x;
        pos[k * 3] = wx;
        pos[k * 3 + 1] = hArr[k];
        pos[k * 3 + 2] = wz;

        const hL = hArr[z * N + Math.max(0, x - 1)];
        const hR = hArr[z * N + Math.min(N - 1, x + 1)];
        const hU = hArr[Math.max(0, z - 1) * N + x];
        const hD = hArr[Math.min(N - 1, z + 1) * N + x];
        let nx = (hL - hR) / (2 * dx);
        let ny = 1.0;
        let nz = (hU - hD) / (2 * dz);
        const l = Math.hypot(nx, ny, nz) || 1;
        nrm[k * 3] = nx / l;
        nrm[k * 3 + 1] = ny / l;
        nrm[k * 3 + 2] = nz / l;
      }
    }

    let p = 0;
    for (let z = 0; z < N - 1; z++) {
      for (let x = 0; x < N - 1; x++) {
        const a = z * N + x;
        const b = a + 1;
        const c = a + N + 1;
        const d = a + N;
        idx[p++] = a; idx[p++] = d; idx[p++] = c;
        idx[p++] = a; idx[p++] = c; idx[p++] = b;
      }
    }

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const bind = (loc, arr) => {
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0);
    };
    bind(0, pos);
    bind(1, nrm);
    const ib = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, count: idx.length };
  }

  _buildOceanQuad(gl) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);
    return { vao, count: 6 };
  }

  _buildInstancedProps(gl) {
    // Helper to build simple colored box-composite meshes for instancing
    const makeMesh = () => {
      const pos = [], nrm = [], col = [], idx = [];
      let vc = 0;
      const box = (cx, cy, cz, hx, hy, hz, r, g, b, e = 0) => {
        const x0 = cx - hx, x1 = cx + hx, y0 = cy - hy, y1 = cy + hy, z0 = cz - hz, z1 = cz + hz;
        const faces = [
          [[x0,y1,z0],[x1,y1,z0],[x1,y1,z1],[x0,y1,z1],[0,1,0]],
          [[x0,y0,z1],[x1,y0,z1],[x1,y0,z0],[x0,y0,z0],[0,-1,0]],
          [[x0,y0,z1],[x0,y1,z1],[x1,y1,z1],[x1,y0,z1],[0,0,1]],
          [[x1,y0,z0],[x1,y1,z0],[x0,y1,z0],[x0,y0,z0],[0,0,-1]],
          [[x1,y0,z1],[x1,y1,z1],[x1,y1,z0],[x1,y0,z0],[1,0,0]],
          [[x0,y0,z0],[x0,y1,z0],[x0,y1,z1],[x0,y0,z1],[-1,0,0]],
        ];
        for (const f of faces) {
          const base = vc;
          for (let k = 0; k < 4; k++) {
            pos.push(...f[k]); nrm.push(...f[4]); col.push(r, g, b, e);
          }
          idx.push(base, base+1, base+2, base, base+2, base+3);
          vc += 4;
        }
      };
      const cone = (cx, y0, cz, r0, h, segs, r, g, b, e = 0) => {
        const tip = [cx, y0 + h, cz];
        for (let i = 0; i < segs; i++) {
          const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
          const p0 = [cx + Math.cos(a0) * r0, y0, cz + Math.sin(a0) * r0];
          const p1 = [cx + Math.cos(a1) * r0, y0, cz + Math.sin(a1) * r0];
          const nx = Math.cos((a0 + a1) * 0.5), nz = Math.sin((a0 + a1) * 0.5);
          const nl = Math.hypot(nx, 0.45, nz);
          const base = vc;
          for (const p of [p0, tip, p1]) {
            pos.push(...p); nrm.push(nx/nl, 0.45/nl, nz/nl); col.push(r, g, b, e);
          }
          idx.push(base, base+1, base+2);
          vc += 3;
        }
      };
      // Helper for organic rounded broadleaf canopy cluster (replaces European pine cones!)
      const dome = (cx, cy, cz, rx, ry, rz, r, g, b, e = 0) => {
        const rings = 2, segs = 6;
        for (let ir = 0; ir < rings; ir++) {
          const t0 = -0.75 + (ir / rings) * 1.55;
          const t1 = -0.75 + ((ir + 1) / rings) * 1.55;
          const y0 = cy + Math.sin(t0) * ry, rad0 = Math.cos(t0);
          const y1 = cy + Math.sin(t1) * ry, rad1 = Math.cos(t1);
          for (let is = 0; is < segs; is++) {
            const a0 = (is / segs) * Math.PI * 2, a1 = ((is + 1) / segs) * Math.PI * 2;
            const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
            const p00 = [cx + c0 * rad0 * rx, y0, cz + s0 * rad0 * rz];
            const p10 = [cx + c1 * rad0 * rx, y0, cz + s1 * rad0 * rz];
            const p11 = [cx + c1 * rad1 * rx, y1, cz + s1 * rad1 * rz];
            const p01 = [cx + c0 * rad1 * rx, y1, cz + s0 * rad1 * rz];
            const nx = (c0 + c1) * 0.5, ny = (Math.sin(t0) + Math.sin(t1)) * 0.5 + 0.25, nz = (s0 + s1) * 0.5;
            const nl = Math.hypot(nx, ny, nz) || 1;
            const shade = 0.78 + 0.28 * (ny / nl);
            const base = vc;
            for (const p of [p00, p10, p11, p01]) {
              pos.push(...p); nrm.push(nx/nl, ny/nl, nz/nl); col.push(r * shade, g * shade, b * shade, e);
            }
            idx.push(base, base+1, base+2, base, base+2, base+3);
            vc += 4;
          }
        }
      };
      const cyl = (cx, y0, cz, r0, r1, h, segs, r, g, b, e = 0) => {
        for (let i = 0; i < segs; i++) {
          const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
          const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
          const p00 = [cx + c0 * r0, y0,     cz + s0 * r0];
          const p10 = [cx + c1 * r0, y0,     cz + s1 * r0];
          const p11 = [cx + c1 * r1, y0 + h, cz + s1 * r1];
          const p01 = [cx + c0 * r1, y0 + h, cz + s0 * r1];
          const nx = (c0 + c1) * 0.5, nz = (s0 + s1) * 0.5;
          const nl = Math.hypot(nx, nz) || 1;
          const base = vc;
          for (const p of [p00, p10, p11, p01]) {
            pos.push(...p); nrm.push(nx / nl, 0, nz / nl); col.push(r, g, b, e);
          }
          idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
          vc += 4;
        }
      };
      const tube = (ax, ay, az, bx, by, bz, r0, r1, segs, r, g, b, e = 0) => {
        const dx = bx - ax, dy = by - ay, dz = bz - az;
        const len = Math.hypot(dx, dy, dz) || 1;
        const tx = dx / len, ty = dy / len, tz = dz / len;
        // Orthonormal frame (u, v) perpendicular to segment
        const upx = Math.abs(ty) < 0.9 ? 0 : 1, upy = Math.abs(ty) < 0.9 ? 1 : 0, upz = 0;
        let ux = ty * upz - tz * upy, uy = tz * upx - tx * upz, uz = tx * upy - ty * upx;
        const ul = Math.hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul;
        const vx = ty * uz - tz * uy, vy = tz * ux - tx * uz, vz = tx * uy - ty * ux;
        for (let i = 0; i < segs; i++) {
          const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
          const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
          const n0x = ux * c0 + vx * s0, n0y = uy * c0 + vy * s0, n0z = uz * c0 + vz * s0;
          const n1x = ux * c1 + vx * s1, n1y = uy * c1 + vy * s1, n1z = uz * c1 + vz * s1;
          const base = vc;
          pos.push(
            ax + n0x * r0, ay + n0y * r0, az + n0z * r0,
            ax + n1x * r0, ay + n1y * r0, az + n1z * r0,
            bx + n1x * r1, by + n1y * r1, bz + n1z * r1,
            bx + n0x * r1, by + n0y * r1, bz + n0z * r1
          );
          const nx = (n0x + n1x) * 0.5, ny = (n0y + n1y) * 0.5, nz = (n0z + n1z) * 0.5;
          const nl = Math.hypot(nx, ny, nz) || 1;
          for (let k = 0; k < 4; k++) { nrm.push(nx / nl, ny / nl, nz / nl); col.push(r, g, b, e); }
          idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
          vc += 4;
        }
      };
      const discZ = (cx, cy, cz, rad, halfT, segs, r, g, b, e = 0) => {
        // Front face (+Z), back face (-Z), and circular rim
        const cFront = vc;
        pos.push(cx, cy, cz + halfT); nrm.push(0, 0, 1); col.push(r, g, b, e); vc++;
        const cBack = vc;
        pos.push(cx, cy, cz - halfT); nrm.push(0, 0, -1); col.push(r * 0.78, g * 0.78, b * 0.78, e * 0.3); vc++;
        const ringF = [], ringB = [];
        for (let i = 0; i < segs; i++) {
          const a = (i / segs) * Math.PI * 2;
          const px = cx + Math.cos(a) * rad, py = cy + Math.sin(a) * rad;
          ringF.push(vc); pos.push(px, py, cz + halfT); nrm.push(0, 0, 1); col.push(r, g, b, e); vc++;
          ringB.push(vc); pos.push(px, py, cz - halfT); nrm.push(0, 0, -1); col.push(r * 0.78, g * 0.78, b * 0.78, e * 0.3); vc++;
        }
        for (let i = 0; i < segs; i++) {
          const ni = (i + 1) % segs;
          idx.push(cFront, ringF[i], ringF[ni]);
          idx.push(cBack, ringB[ni], ringB[i]);
          const a = ((i + 0.5) / segs) * Math.PI * 2;
          const base = vc;
          const ax = cx + Math.cos((i / segs) * Math.PI * 2) * rad, ay = cy + Math.sin((i / segs) * Math.PI * 2) * rad;
          const bx = cx + Math.cos((ni / segs) * Math.PI * 2) * rad, by = cy + Math.sin((ni / segs) * Math.PI * 2) * rad;
          pos.push(ax, ay, cz + halfT, bx, by, cz + halfT, bx, by, cz - halfT, ax, ay, cz - halfT);
          for (let k = 0; k < 4; k++) { nrm.push(Math.cos(a), Math.sin(a), 0); col.push(r * 0.86, g * 0.86, b * 0.86, e * 0.4); }
          idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
          vc += 4;
        }
      };
      return { box, cone, dome, cyl, tube, discZ, pos, nrm, col, idx };
    };

    const uploadInstanced = (mesh, instances) => {
      const count = instances.length / 8;
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const bind = (loc, arr, size) => {
        const buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
      };
      bind(0, mesh.pos, 3);
      bind(1, mesh.nrm, 3);
      bind(2, mesh.col, 4);
      const ib = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(mesh.idx), gl.STATIC_DRAW);

      const instBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(instances), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(3);
      gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 32, 0);
      gl.vertexAttribDivisor(3, 1);
      gl.enableVertexAttribArray(4);
      gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 32, 16);
      gl.vertexAttribDivisor(4, 1);
      gl.bindVertexArray(null);
      return { vao, idxCount: mesh.idx.length, instCount: count };
    };

    // (Foliage trees, overhanging canopies, tree ferns & elephant-ear undergrowth moved to _buildBotanicalFoliage with alpha-cutout leaf cards!)

    // 3) (Legacy untextured chevron replaced by official vertical Taiwan 輔2 single-chevron boards in _buildRoadSigns!)
    const chevM = makeMesh();
    chevM.box(0, 0.1, 0, 0.01, 0.01, 0.01, 0.5, 0.5, 0.5, 0);

    // 4) Taiwan Orange Flexible Delineator Bollard (台灣山道必備橘白反光防撞軟桿)
    const bollardM = makeMesh();
    bollardM.cyl(0, 0.0, 0, 0.044, 0.040, 0.74, 8, 0.94, 0.30, 0.04, 0.18);
    bollardM.cyl(0, 0.50, 0, 0.044, 0.043, 0.11, 8, 0.95, 0.95, 0.97, 0.32); // reflective white band

    // 5) Authentic Taiwan Provincial Highway Galvanized Tapered Curved-Arm LED Streetlight (台灣省道熱浸鍍鋅圓錐型單臂弧形路燈)
    const lampM = makeMesh();
    lampM.cyl(0, 0.0,  0, 0.18, 0.16, 0.30, 8, 0.42, 0.44, 0.46, 0);       // concrete footing plinth
    lampM.cyl(0, 0.30, 0, 0.115, 0.055, 7.35, 8, 0.64, 0.67, 0.70, 0);    // tapered hot-dip galvanized steel pole
    lampM.cyl(0, 1.15, 0, 0.110, 0.107, 0.22, 8, 0.92, 0.72, 0.06, 0.16); // §17 yellow reflective warning wrap
    lampM.cyl(0, 1.37, 0, 0.107, 0.104, 0.20, 8, 0.08, 0.08, 0.09, 0);    // black warning wrap
    lampM.cyl(0, 1.57, 0, 0.104, 0.101, 0.22, 8, 0.92, 0.72, 0.06, 0.16); // yellow warning wrap
    // Graceful 5-segment arched gooseneck cantilever arm curving out over the highway lane
    const armPts = [
      [0.00, 7.55, 0.052],
      [0.24, 7.98, 0.046],
      [0.68, 8.28, 0.042],
      [1.24, 8.44, 0.038],
      [1.82, 8.48, 0.034],
      [2.26, 8.44, 0.030],
    ];
    for (let i = 0; i < armPts.length - 1; i++) {
      const [x0, y0, r0] = armPts[i], [x1, y1, r1] = armPts[i + 1];
      lampM.tube(x0, y0, 0, x1, y1, 0, r0, r1, 7, 0.64, 0.67, 0.70, 0);
    }
    // Streamlined cobra-head aluminum LED luminaire (dark metallic upper shell + downward-facing warm-white LED diffuser)
    lampM.box(2.44, 8.44, 0, 0.28, 0.048, 0.125, 0.42, 0.45, 0.49, 0);     // aluminum cobra-head housing
    lampM.box(2.50, 8.48, 0, 0.20, 0.025, 0.105, 0.36, 0.39, 0.43, 0);     // tapered top cooling fin shell
    lampM.box(2.48, 8.385, 0, 0.21, 0.014, 0.092, 1.25, 0.95, 0.68, 0.95); // recessed LED lens on underside only!

    // 6) Authentic Taiwan Round Orange-Hooded Convex Road Mirror (圓形橘框附遮雨罩彎道反光凸面鏡)
    const mirM = makeMesh();
    mirM.cyl(0, 0.0,  0, 0.045, 0.042, 2.58, 8, 0.62, 0.64, 0.67, 0);      // round galvanized post
    mirM.cyl(0, 0.95, 0, 0.048, 0.048, 0.20, 8, 0.92, 0.72, 0.05, 0.14);   // yellow hazard band
    mirM.cyl(0, 1.15, 0, 0.048, 0.048, 0.18, 8, 0.08, 0.08, 0.09, 0);      // black hazard band
    mirM.discZ(0, 2.58, 0.02, 0.42, 0.042, 14, 0.88, 0.30, 0.04, 0.03);    // round safety-orange housing (matte, no white glow!)
    mirM.discZ(0, 2.58, 0.055, 0.35, 0.022, 14, 0.46, 0.56, 0.64, 0.05);   // round reflective silver-blue convex glass!
    mirM.box(0, 2.97, 0.10, 0.28, 0.028, 0.10, 0.86, 0.28, 0.04, 0.02);    // curved orange top rain visor hood

    // 7) (Legacy blank 3-tier KM post replaced by 2048x2048 textured per-0.5KM mileposts in _buildRoadSigns!)
    const kmM = makeMesh();
    kmM.box(0, 0.1, 0, 0.01, 0.01, 0.01, 0.5, 0.5, 0.5, 0);

    // 7b) Compact Taiwan Guardrail-Top Orange Reflector Stud (鍍鋅護欄頂部小型橘色反光導標，不發白塊!)
    const reflM = makeMesh();
    reflM.box(0, 0.84, 0, 0.018, 0.07, 0.018, 0.65, 0.67, 0.70, 0);        // slim galvanized clip on guardrail
    reflM.discZ(0, 0.94, 0.0, 0.068, 0.018, 10, 0.94, 0.46, 0.04, 0.22);   // compact round amber-orange reflector disc!

    // 7c) (Legacy blank triangle replaced by high-res textured Taiwan warning signs in _buildRoadSigns!)
    const warnSignM = makeMesh();
    warnSignM.box(0, 0.1, 0, 0.01, 0.01, 0.01, 0.5, 0.5, 0.5, 0);

    // 7d) 56.5K / 37.4K Iconic Overhead Cantilever Gate Steel Mast & Arm (textured Taiwan signboards mounted in _buildRoadSigns!)
    const shipeiGateM = makeMesh();
    shipeiGateM.box(0, 3.0, 0, 0.14, 3.0, 0.14, 0.60, 0.62, 0.64, 0); // steel vertical mast on right edge
    shipeiGateM.box(-2.2, 5.4, 0, 2.3, 0.10, 0.10, 0.60, 0.62, 0.64, 0); // cantilever arm over right lane

    // 8) Beiyi Average Speed Camera Gantry Steel Truss + Dual Radar Lenses (textured overhead board mounted in _buildRoadSigns!)
    const gantryM = makeMesh();
    gantryM.box(-5.3, 3.0, 0, 0.18, 3.0, 0.18, 0.52, 0.54, 0.56, 0);
    gantryM.box( 5.3, 3.0, 0, 0.18, 3.0, 0.18, 0.52, 0.54, 0.56, 0);
    gantryM.box( 0.0, 5.8, 0, 5.6,  0.22, 0.22, 0.52, 0.54, 0.56, 0);
    gantryM.box(-2.0, 5.45, 0.22, 0.36, 0.22, 0.18, 0.12, 0.12, 0.14, 0);
    gantryM.box( 2.0, 5.45, 0.22, 0.36, 0.22, 0.18, 0.12, 0.12, 0.14, 0);
    gantryM.box(-2.0, 5.45, 0.42, 0.08, 0.08, 0.02, 1.4, 0.15, 0.10, 0.9);
    gantryM.box( 2.0, 5.45, 0.42, 0.08, 0.08, 0.02, 1.4, 0.15, 0.10, 0.9);

    // 9) Taiwan Real OSM Buildings (4 Authentic Detailed Archetypes shaded by BUILDING_FS procedural Taiwan facade shader!)
    // Alpha tag convention for BUILDING_FS: 0.0=tile facade, 0.15=corrugated tin, 0.30=concrete trim, 0.45=steel/tank/AC, 0.60=glass, 0.85=illuminated sign
    const addWaterTank = (m, tx, ty, tz) => {
      // Classic Taiwan rooftop cylindrical stainless-steel water tower (屋頂不鏽鋼水塔 + 腳架)
      m.cyl(tx, ty + 0.04, tz, 0.055, 0.055, 0.14, 10, 0.82, 0.84, 0.87, 0.45);
      m.dome(tx, ty + 0.18, tz, 0.055, 0.025, 0.055, 0.84, 0.86, 0.90, 0.45);
      for (const [lx, lz] of [[-0.038,-0.038],[0.038,-0.038],[-0.038,0.038],[0.038,0.038]]) {
        m.box(tx + lx, ty + 0.02, tz + lz, 0.008, 0.024, 0.008, 0.50, 0.52, 0.55, 0.45);
      }
    };
    const addAcUnits = (m, zFace, signZ) => {
      // Wall-mounted AC outdoor compressor boxes (冷氣室外機 + 支架)
      for (const [ax, ay] of [[-0.36, 0.44], [0.36, 0.44], [-0.36, 0.76]]) {
        m.box(ax, ay, zFace + signZ * 0.026, 0.048, 0.042, 0.026, 0.82, 0.82, 0.78, 0.45);
        m.box(ax - 0.014, ay, zFace + signZ * 0.054, 0.024, 0.028, 0.004, 0.16, 0.18, 0.20, 0.45); // fan grille
      }
    };

    // Archetype 0: 台灣透天厝 (Concrete/二丁掛 Tile Townhouse + Protruding Balconies + Rooftop 鐵皮加蓋 + 不鏽鋼水塔 + 冷氣室外機!)
    const bldHouseM = makeMesh();
    bldHouseM.box(0, 0.50, 0, 0.49, 0.50, 0.49, 0.74, 0.71, 0.65, 0.0);    // main facade volume (procedural tiles/windows/grilles/shutters!)
    // Protruding concrete floor cornice & front/back balcony slabs + railings
    for (const by of [0.36, 0.68]) {
      bldHouseM.box(0, by, 0.52, 0.46, 0.022, 0.06, 0.62, 0.60, 0.58, 0.30);     // balcony slab
      bldHouseM.box(0, by + 0.055, 0.57, 0.45, 0.042, 0.012, 0.56, 0.55, 0.53, 0.30); // front parapet
      bldHouseM.box(-0.45, by + 0.055, 0.52, 0.012, 0.042, 0.055, 0.56, 0.55, 0.53, 0.30);
      bldHouseM.box( 0.45, by + 0.055, 0.52, 0.012, 0.042, 0.055, 0.56, 0.55, 0.53, 0.30);
    }
    // Roof concrete parapet wall
    bldHouseM.box(0, 1.03,  0.48, 0.50, 0.035, 0.02, 0.58, 0.57, 0.55, 0.30);
    bldHouseM.box(0, 1.03, -0.48, 0.50, 0.035, 0.02, 0.58, 0.57, 0.55, 0.30);
    bldHouseM.box(-0.48, 1.03, 0, 0.02, 0.035, 0.48, 0.58, 0.57, 0.55, 0.30);
    bldHouseM.box( 0.48, 1.03, 0, 0.02, 0.035, 0.48, 0.58, 0.57, 0.55, 0.30);
    // Iconic Taiwan Rooftop 鐵皮加蓋 (corrugated green tin roof shed covering 70% of roof!)
    bldHouseM.box(0, 1.13, -0.05, 0.44, 0.10, 0.38, 0.48, 0.52, 0.50, 0.15);   // corrugated sheet walls
    bldHouseM.box(0, 1.24, -0.05, 0.52, 0.028, 0.46, 0.16, 0.34, 0.25, 0.15);  // Taiwan green tin roof!
    for (const px of [-0.45, 0.45]) {
      bldHouseM.box(px, 1.12, 0.36, 0.016, 0.11, 0.016, 0.36, 0.38, 0.40, 0.45); // steel roof posts
    }
    addWaterTank(bldHouseM, 0.30, 1.00, 0.34);
    addAcUnits(bldHouseM, 0.49, 1);

    // Archetype 1: 台灣山區鐵皮屋 / 茶廠 / 農舍 (Corrugated Tin Siding + Pitched Gabled Tin Roof + Awning + Exhaust Vent!)
    const bldShedM = makeMesh();
    bldShedM.box(0, 0.46, 0, 0.48, 0.46, 0.48, 0.56, 0.58, 0.60, 0.15);        // corrugated galvanized siding
    bldShedM.box(0, 0.08, 0, 0.50, 0.08, 0.50, 0.42, 0.42, 0.40, 0.30);        // concrete foundation plinth
    // Pitched two-slope corrugated blue-green tin roof (stepped gable profile, zero z-fighting!)
    bldShedM.box(0, 0.96, 0, 0.55, 0.032, 0.54, 0.14, 0.30, 0.48, 0.15);       // lower eave roof plate
    bldShedM.box(0, 1.03, 0, 0.40, 0.040, 0.53, 0.14, 0.30, 0.48, 0.15);       // mid pitch rise
    bldShedM.box(0, 1.10, 0, 0.22, 0.038, 0.52, 0.14, 0.30, 0.48, 0.15);       // upper pitch rise
    bldShedM.box(0, 1.14, 0, 0.06, 0.020, 0.53, 0.72, 0.74, 0.76, 0.45);       // galvanized ridge cap
    // Front corrugated awning canopy & sliding metal door frame
    bldShedM.box(0, 0.58, 0.56, 0.44, 0.020, 0.10, 0.16, 0.34, 0.50, 0.15);    // rain awning
    bldShedM.box(-0.40, 0.28, 0.64, 0.015, 0.28, 0.015, 0.42, 0.44, 0.46, 0.45);
    bldShedM.box( 0.40, 0.28, 0.64, 0.015, 0.28, 0.015, 0.42, 0.44, 0.46, 0.45);
    bldShedM.box(0, 0.26, 0.49, 0.22, 0.24, 0.015, 0.26, 0.30, 0.34, 0.45);    // sliding corrugated door
    // Roof turbine ventilator (通風球) & water tank
    bldShedM.dome(-0.22, 1.15, 0.12, 0.045, 0.045, 0.045, 0.80, 0.82, 0.85, 0.45);
    bldShedM.dome( 0.22, 1.15, -0.14, 0.045, 0.045, 0.045, 0.80, 0.82, 0.85, 0.45);

    // Archetype 2: 坪林 / 頭城街屋騎樓透天 (Recessed 騎樓 Arcade + 突出發光直橫招牌 + 採光罩雨棚 + 鐵皮加蓋 + 水塔!)
    const bldShopM = makeMesh();
    // Recessed ground floor core behind arcade pillars
    bldShopM.box(0, 0.18, -0.04, 0.48, 0.18, 0.40, 0.72, 0.68, 0.62, 0.0);
    // Upper stories overhanging arcade (騎樓!)
    bldShopM.box(0, 0.68, 0.0, 0.49, 0.32, 0.49, 0.76, 0.72, 0.65, 0.0);
    // Front 騎樓 concrete arcade columns
    for (const cx of [-0.45, 0.0, 0.45]) {
      bldShopM.box(cx, 0.18, 0.45, 0.045, 0.18, 0.045, 0.64, 0.62, 0.58, 0.30);
    }
    // Horizontal illuminated Taiwan storefront signboard (橫式店面招牌) + awning!
    bldShopM.box(0, 0.38, 0.52, 0.47, 0.068, 0.032, 0.14, 0.54, 0.28, 0.85);   // emerald green Taiwan tea-shop / grocer sign!
    bldShopM.box(0, 0.30, 0.56, 0.48, 0.015, 0.08, 0.18, 0.42, 0.66, 0.15);    // sloped blue polycarbonate canopy
    // Iconic Taiwan Vertical Protruding Illuminated Signboard (突出直式招牌 + 鐵架!)
    bldShopM.box(0.55, 0.68, 0.46, 0.07, 0.22, 0.025, 0.92, 0.72, 0.12, 0.85); // yellow/red glowing vertical sign!
    bldShopM.box(0.50, 0.82, 0.46, 0.03, 0.012, 0.012, 0.35, 0.36, 0.38, 0.45);
    bldShopM.box(0.50, 0.54, 0.46, 0.03, 0.012, 0.012, 0.35, 0.36, 0.38, 0.45);
    // Rooftop red-maroon Taiwan tin addition + twin water tanks + AC units
    bldShopM.box(0, 1.09, -0.02, 0.44, 0.09, 0.40, 0.52, 0.52, 0.50, 0.15);
    bldShopM.box(0, 1.19, -0.02, 0.51, 0.026, 0.46, 0.46, 0.16, 0.14, 0.15);   // maroon-red tin roof!
    addWaterTank(bldShopM, -0.28, 1.00, 0.36);
    addWaterTank(bldShopM,  0.28, 1.00, 0.36);
    addAcUnits(bldShopM, 0.49, 1);

    // Archetype 3: 現代山景農舍 / 民宿別墅 (Terraced Hilltop Residence + Ceramic Pitched Roof + Glass Balcony!)
    const bldVillaM = makeMesh();
    bldVillaM.box(0, 0.08, 0, 0.51, 0.08, 0.51, 0.38, 0.37, 0.35, 0.30);       // stone plinth
    bldVillaM.box(0, 0.52, 0, 0.48, 0.42, 0.48, 0.82, 0.80, 0.76, 0.0);        // clean light stucco facade
    // Wrap-around modern viewing balcony with dark glass balustrade
    bldVillaM.box(0, 0.48, 0.54, 0.48, 0.024, 0.07, 0.52, 0.50, 0.48, 0.30);
    bldVillaM.box(0, 0.56, 0.60, 0.46, 0.055, 0.008, 0.14, 0.22, 0.28, 0.60);  // glass railing
    // Sloped dark slate/ceramic hip roof with wide overhangs
    bldVillaM.box(0, 0.96, 0, 0.56, 0.036, 0.56, 0.22, 0.21, 0.22, 0.15);
    bldVillaM.box(0, 1.03, 0, 0.42, 0.045, 0.42, 0.24, 0.22, 0.23, 0.15);
    bldVillaM.box(0, 1.10, 0, 0.24, 0.042, 0.24, 0.26, 0.23, 0.24, 0.15);
    addWaterTank(bldVillaM, -0.34, 0.94, -0.34);

    // 10) Taipower High-Voltage Steel Lattice Tower (台電高壓輸電鐵塔: 錐形塔身 + 交叉鋼構斜撐 + 雙迴路礙子串!)
    const towerM = makeMesh();
    const tLegs = [
      [[-2.2, 0, -2.2], [-1.2, 14, -1.2], [-0.7, 29, -0.7]],
      [[ 2.2, 0, -2.2], [ 1.2, 14, -1.2], [ 0.7, 29, -0.7]],
      [[-2.2, 0,  2.2], [-1.2, 14,  1.2], [-0.7, 29,  0.7]],
      [[ 2.2, 0,  2.2], [ 1.2, 14,  1.2], [ 0.7, 29,  0.7]],
    ];
    for (const leg of tLegs) {
      towerM.tube(leg[0][0], leg[0][1], leg[0][2], leg[1][0], leg[1][1], leg[1][2], 0.16, 0.13, 6, 0.44, 0.47, 0.50, 0);
      towerM.tube(leg[1][0], leg[1][1], leg[1][2], leg[2][0], leg[2][1], leg[2][2], 0.13, 0.10, 6, 0.46, 0.49, 0.52, 0);
    }
    // Horizontal girts & diagonal X-bracing bays
    const tLevels = [0, 5, 10, 14, 19, 24, 29];
    const legAt = (y) => y <= 14 ? (2.2 - (y / 14) * 1.0) : (1.2 - ((y - 14) / 15) * 0.5);
    for (let li = 0; li < tLevels.length - 1; li++) {
      const y0 = tLevels[li], y1 = tLevels[li + 1];
      const w0 = legAt(y0), w1 = legAt(y1);
      // X-braces on all 4 tower faces
      for (const s of [-1, 1]) {
        towerM.tube(-w0, y0, s * w0,  w1, y1, s * w1, 0.06, 0.06, 4, 0.45, 0.48, 0.50, 0);
        towerM.tube( w0, y0, s * w0, -w1, y1, s * w1, 0.06, 0.06, 4, 0.45, 0.48, 0.50, 0);
        towerM.tube(s * w0, y0, -w0, s * w1, y1,  w1, 0.06, 0.06, 4, 0.45, 0.48, 0.50, 0);
        towerM.tube(s * w0, y0,  w0, s * w1, y1, -w1, 0.06, 0.06, 4, 0.45, 0.48, 0.50, 0);
        towerM.tube(-w1, y1, s * w1,  w1, y1, s * w1, 0.07, 0.07, 4, 0.46, 0.49, 0.52, 0);
        towerM.tube(s * w1, y1, -w1, s * w1, y1,  w1, 0.07, 0.07, 4, 0.46, 0.49, 0.52, 0);
      }
    }
    // 3-tier tapered truss crossarms + hanging ceramic insulator strings
    for (const [ay, span] of [[18.5, 5.4], [23.2, 6.4], [27.8, 4.8]]) {
      const tw = legAt(ay);
      towerM.tube(-span, ay, 0, span, ay, 0, 0.14, 0.14, 5, 0.46, 0.49, 0.52, 0);
      towerM.tube(-tw, ay + 1.6, 0, -span, ay, 0, 0.09, 0.08, 4, 0.46, 0.49, 0.52, 0);
      towerM.tube( tw, ay + 1.6, 0,  span, ay, 0, 0.09, 0.08, 4, 0.46, 0.49, 0.52, 0);
      for (const side of [-1, 1]) {
        towerM.cyl(side * (span - 0.35), ay - 1.35, 0, 0.11, 0.11, 1.35, 6, 0.68, 0.76, 0.78, 0.1);
      }
    }
    towerM.cone(0, 29.0, 0, 0.9, 2.4, 4, 0.46, 0.49, 0.52, 0); // lightning peak spire
    towerM.box(0, 31.6, 0, 0.24, 0.24, 0.24, 1.6, 0.12, 0.08, 0.95); // aviation red beacon!

    // 11) Shipei County Line Park Landmark Complex (石牌縣界公園：雙層金面棧台木造涼亭 + 細緻茶葉蛋攤棚 + 觀景木欄杆 + 紀念碑 + 繡球花海)
    const shipeiM = makeMesh();
    // Wide roadside asphalt rest-area apron + curb border
    shipeiM.box(0, -0.04, 0, 14.0, 0.12, 22.0, 0.14, 0.14, 0.15, 0);
    shipeiM.box(13.8, 0.08, 0, 0.35, 0.14, 22.0, 0.54, 0.54, 0.52, 0);
    // Wooden Jinmian Overlook Pavilion (金面棧台雙層涼亭: 圓柱 + 木欄杆 + 階梯 + 雙層斜瓦頂!)
    shipeiM.box(5.0, 0.36, 6.0, 5.2, 0.36, 5.2, 0.42, 0.28, 0.16, 0); // elevated timber deck
    shipeiM.box(5.0, 0.18, 0.5, 2.4, 0.18, 0.55, 0.38, 0.26, 0.15, 0); // front steps
    // Timber deck perimeter railings
    shipeiM.box(5.0, 1.15, 11.0, 5.1, 0.06, 0.08, 0.38, 0.24, 0.13, 0);
    shipeiM.box(10.0, 1.15, 6.0, 0.08, 0.06, 5.1, 0.38, 0.24, 0.13, 0);
    shipeiM.box(0.0, 1.15, 6.0, 0.08, 0.06, 5.1, 0.38, 0.24, 0.13, 0);
    for (let rk = -4; rk <= 4; rk += 2) {
      shipeiM.box(5.0 + rk, 0.78, 11.0, 0.06, 0.38, 0.06, 0.36, 0.22, 0.12, 0);
      shipeiM.box(10.0, 0.78, 6.0 + rk, 0.06, 0.38, 0.06, 0.36, 0.22, 0.12, 0);
    }
    for (const [px, pz] of [[1.4,2.4],[8.6,2.4],[1.4,9.6],[8.6,9.6]]) {
      shipeiM.cyl(px, 0.72, pz, 0.20, 0.18, 3.55, 10, 0.38, 0.22, 0.12, 0); // round timber columns
    }
    // Lower + upper double-tier pavilion roof with eaves beams
    shipeiM.box(5.0, 4.18, 6.0, 4.2, 0.14, 4.2, 0.34, 0.20, 0.11, 0);
    shipeiM.cone(5.0, 4.25, 6.0, 6.2, 1.35, 4, 0.22, 0.14, 0.11, 0); // lower wide eaves roof
    shipeiM.box(5.0, 5.45, 6.0, 2.2, 0.28, 2.2, 0.32, 0.20, 0.12, 0); // upper clerestory neck
    shipeiM.cone(5.0, 5.70, 6.0, 3.4, 1.15, 4, 0.20, 0.12, 0.10, 0); // upper finial roof
    // Iconic Shipei vendor stalls (茶葉蛋 / 香腸攤: 鋼管支架 + 攤車櫃檯 + 紅藍遮雨棚 + 暖黃燈管 + 招牌!)
    for (let k = 0; k < 3; k++) {
      const zs = -12.0 + k * 5.4;
      const isBlue = k % 2 === 1;
      // 4 steel canopy legs
      for (const [lx, lz] of [[-6.2, zs - 1.9], [-2.2, zs - 1.9], [-6.2, zs + 1.9], [-2.2, zs + 1.9]]) {
        shipeiM.cyl(lx, 0, lz, 0.045, 0.045, 2.85, 6, 0.56, 0.58, 0.60, 0);
      }
      // Vendor counter & back wall + hanging menu signboard
      shipeiM.box(-5.6, 1.35, zs, 0.55, 1.35, 1.85, 0.72, 0.72, 0.70, 0); // back storage wall
      shipeiM.box(-2.8, 0.55, zs, 0.48, 0.55, 1.75, 0.68, 0.66, 0.62, 0); // serving counter
      shipeiM.box(-2.8, 1.12, zs, 0.54, 0.04, 1.82, 0.76, 0.78, 0.80, 0); // stainless steel counter top
      shipeiM.box(-4.2, 2.95, zs, 2.55, 0.10, 2.25, isBlue ? 0.12 : 0.74, isBlue ? 0.34 : 0.15, isBlue ? 0.72 : 0.15, 0);
      shipeiM.cone(-4.2, 3.05, zs, 2.60, 0.68, 4, isBlue ? 0.12 : 0.74, isBlue ? 0.34 : 0.15, isBlue ? 0.72 : 0.15, 0); // pitched canopy tent!
      shipeiM.box(-1.95, 2.55, zs, 0.06, 0.24, 1.70, 0.98, 0.82, 0.22, 0.55); // illuminated stall sign!
      shipeiM.box(-2.85, 2.62, zs, 0.08, 0.06, 1.40, 1.1, 0.94, 0.62, 0.85);  // warm stall fluorescent light!
    }
    // White Beiyi Memorial Monument (北宜殉職先靈紀念碑: 雙層石基座 + 錐形紀念碑!)
    shipeiM.box(5.5, 0.25, -9.0, 2.4, 0.25, 2.4, 0.58, 0.58, 0.56, 0);
    shipeiM.box(5.5, 0.75, -9.0, 1.6, 0.35, 1.6, 0.72, 0.72, 0.70, 0);
    shipeiM.cyl(5.5, 1.10, -9.0, 0.56, 0.36, 4.4, 4, 0.88, 0.88, 0.86, 0);
    shipeiM.cone(5.5, 5.50, -9.0, 0.38, 0.65, 4, 0.88, 0.88, 0.86, 0);
    // Shipei Hydrangea flower beds (紫藍繡球花海!)
    for (let k = 0; k < 5; k++) {
      shipeiM.dome(9.5, 0.8, -14.0 + k * 3.8, 1.5, 0.85, 1.5, 0.34, 0.42, 0.85, 0);
      shipeiM.dome(8.8, 0.7, -12.2 + k * 3.8, 1.2, 0.75, 1.2, 0.55, 0.38, 0.82, 0);
    }

    // Spatial road clearance hash (guarantee zero trees/bushes ever clip onto ANY hairpin leg!)
    const CELL = 24;
    const roadGrid = new Map();
    for (let i = 0; i < this.n; i++) {
      const key = `${Math.floor(this.rx[i] / CELL)},${Math.floor(this.rz[i] / CELL)}`;
      let arr = roadGrid.get(key);
      if (!arr) { arr = []; roadGrid.set(key, arr); }
      arr.push(i);
    }
    const isClearOfRoad = (wx, wy, wz, minDist) => {
      const bx = Math.floor(wx / CELL), bz = Math.floor(wz / CELL);
      const md2 = minDist * minDist;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          const arr = roadGrid.get(`${bx + dx},${bz + dz}`);
          if (!arr) continue;
          for (let k = 0; k < arr.length; k++) {
            const ri = arr[k];
            const ddx = wx - this.rx[ri], ddz = wz - this.rz[ri];
            // Asymmetric vertical check: prevents lower-hairpin treetops poking through an upper road deck!
            if (ddx * ddx + ddz * ddz < md2 && wy > this.ry[ri] - 18.0 && wy < this.ry[ri] + 7.0) return false;
          }
        }
      }
      return true;
    };

    const rng = mulberry32(202609);
    const chevs = [], bollards = [], lamps = [], mirrors = [], kms = [], gantries = [];
    const houses = [], sheds = [], shops = [], villas = [], towers = [], shipeis = [], refls = [], warns = [], gates = [];
    const rf = {};

    // Place Shipei County Line Park Landmark at 56.5K (start on Shipei->Toucheng, finish on Pinglin->Shipei!)
    const isPinglin = this.meta.id === 'pinglin';
    const shS = isPinglin ? (this.lengthM - 55) : 32;
    this.sampleRoad(shS, rf);
    const shYaw = Math.atan2(rf.fx, rf.fz);
    shipeis.push(rf.x - rf.rx * 17.5, rf.y + 0.1, rf.z - rf.rz * 17.5, shYaw, 1, 1, 1, 0.5);

    // Place Iconic 56.5K Cantilever Gate + Fan Palms at Shipei County Line (and Pinglin start welcome gate!)
    const gateS = isPinglin ? (this.lengthM - 42) : 54;
    this.sampleRoad(gateS, rf);
    const gateYaw = Math.atan2(-rf.fx, -rf.fz);
    gates.push(rf.x + rf.rx * 5.2, rf.y, rf.z + rf.rz * 5.2, gateYaw, 1, 1, 1, 0.5);
    if (isPinglin) {
      this.sampleRoad(54, rf);
      gates.push(rf.x + rf.rx * 5.2, rf.y, rf.z + rf.rz * 5.2, Math.atan2(-rf.fx, -rf.fz), 1, 1, 1, 0.5);
    }

    // Authentic Centerline Orange Flexible Bollards RIGHT ON THE DOUBLE-YELLOW LINE (d = 0) on tight blind curves!
    // (Hairpin yellow/black directional chevron arrows are now rendered with crisp textured 《《 / 》》 boards in _buildRoadSigns!)
    for (let s = 40; s < this.lengthM - 40; s += 10) {
      this.sampleRoad(s, rf);
      if (Math.abs(rf.k) > 0.020) {
        bollards.push(rf.x, rf.y + 0.04, rf.z, 0, 1, 1, 1, 0.5);
      }
    }

    // Round Orange Guardrail-Top Reflectors along Valley-Side Steel Guardrails (f_02 / f_09 / f_11!)
    for (let s = 28; s < this.lengthM - 28; s += 10) {
      this.sampleRoad(s, rf);
      const stIdx = Math.min(this.n - 1, Math.round(s / this.ds));
      const dense = Math.abs(rf.k) > 0.010 || (Math.round(s) % 20 === 0);
      if (!dense) continue;
      const yaw = Math.atan2(-rf.fx, -rf.fz);
      if (this.mtnLeft[stIdx] === 0) {
        refls.push(rf.x - rf.rx * 4.98, rf.y - rf.ry * 4.98, rf.z - rf.rz * 4.98, yaw, 1, 1, 1, 0.5);
      }
      if (this.mtnRight[stIdx] === 0) {
        refls.push(rf.x + rf.rx * 4.98, rf.y + rf.ry * 4.98, rf.z + rf.rz * 4.98, yaw, 1, 1, 1, 0.5);
      }
    }

    // Convex Mirrors at all major hairpins! (Curve warning signs are rendered with crisp textured boards in _buildRoadSigns!)
    for (const [, ps, pk] of this.hairpins) {
      this.sampleRoad(ps, rf);
      const side = pk > 0 ? -1 : 1;
      const wx = rf.x + rf.rx * side * 5.35;
      const wy = rf.y + rf.ry * side * 5.35;
      const wz = rf.z + rf.rz * side * 5.35;
      const yaw = Math.atan2(-rf.fx, -rf.fz);
      mirrors.push(wx, wy, wz, yaw, 1, 1, 1, 0.5);
    }

    // Concrete Utility Poles + Sodium Streetlights every 48m + Sweeping 4-Wire Catenary Power Lines!
    const wireM = makeMesh();
    const addCable = (ax, ay, az, bx, by, bz, sag, thick) => {
      const segs = 7;
      let px = ax, py = ay, pz = az;
      for (let i = 1; i <= segs; i++) {
        const t = i / segs;
        const nx = ax + (bx - ax) * t;
        const ny = ay + (by - ay) * t - sag * 4 * t * (1 - t);
        const nz = az + (bz - az) * t;
        const dx = nx - px, dy = ny - py, dz = nz - pz;
        const len = Math.hypot(dx, dy, dz) || 1;
        // Horizontal ribbon perpendicular to cable direction (clearly legible against sky!)
        let sx = -dz / len, sz = dx / len;
        const sl = Math.hypot(sx, sz) || 1;
        sx = (sx / sl) * thick; sz = (sz / sl) * thick;
        const base = wireM.pos.length / 3;
        wireM.pos.push(
          px - sx, py - thick, pz - sz,
          px + sx, py + thick, pz + sz,
          nx + sx, ny + thick, nz + sz,
          nx - sx, ny - thick, nz - sz
        );
        for (let k = 0; k < 4; k++) {
          wireM.nrm.push(0, 1, 0);
          wireM.col.push(0.04, 0.042, 0.046, 0);
        }
        wireM.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
        px = nx; py = ny; pz = nz;
      }
    };
    let prevPole = null;
    for (let s = 18; s < this.lengthM - 20; s += 48) {
      this.sampleRoad(s, rf);
      const side = -1;
      const wx = rf.x + rf.rx * side * 5.4;
      const wy = rf.y + rf.ry * side * 5.4;
      const wz = rf.z + rf.rz * side * 5.4;
      const yaw = Math.atan2(-rf.rz, rf.rx);
      lamps.push(wx, wy, wz, yaw, 1, 1, 1, 0.5);
    }

    // (3-Tier 台9線 Highway KM Posts with real mileage numbers 38K..69.5K are now built with crisp Canvas textures in _buildRoadSigns!)

    // Average Speed Camera Gantries evenly along route + Finish/Start Line (with 85m runoff!)
    const gantrySpots = [160, Math.round(this.lengthM * 0.34), Math.round(this.lengthM * 0.68), this.lengthM - 95];
    for (const gs of gantrySpots) {
      this.sampleRoad(gs, rf);
      const yaw = Math.atan2(rf.fx, rf.fz);
      gantries.push(rf.x, rf.y, rf.z, yaw, 1, 1, 1, 0.5);
    }

    // Authentic Taiwan Mountain Highway Bridge Portals (坪林橋 / 石𥕢橋 / 青山橋 / 碧湖橋 / 湖底橋)
    const bridgeM = makeMesh();
    // Classic Taiwan red-and-white concrete bridge abutment pillars + overhead teal steel arch rib
    bridgeM.box(-5.25, 0.85, 0, 0.34, 0.85, 0.42, 0.86, 0.87, 0.88, 0.1);
    bridgeM.box( 5.25, 0.85, 0, 0.34, 0.85, 0.42, 0.86, 0.87, 0.88, 0.1);
    bridgeM.box(-5.25, 1.50, 0, 0.36, 0.16, 0.44, 0.82, 0.14, 0.12, 0.3);
    bridgeM.box( 5.25, 1.50, 0, 0.36, 0.16, 0.44, 0.82, 0.14, 0.12, 0.3);
    bridgeM.box(-5.25, 3.60, 0, 0.20, 2.00, 0.24, 0.78, 0.14, 0.12, 0.15);
    bridgeM.box( 5.25, 3.60, 0, 0.20, 2.00, 0.24, 0.78, 0.14, 0.12, 0.15);
    bridgeM.box( 0.00, 5.65, 0, 5.45, 0.24, 0.24, 0.78, 0.14, 0.12, 0.15);
    const bridgeInst = [];
    for (const br of (this.meta.bridges || [])) {
      const span = Math.max(12, br.s1 - br.s0);
      const step = span > 60 ? 28 : span;
      for (let bs = br.s0; bs <= br.s1 + 1; bs += step) {
        this.sampleRoad(bs, rf);
        bridgeInst.push(rf.x, rf.y, rf.z, Math.atan2(rf.fx, rf.fz), 1, 1, 1, 0.5);
      }
    }

    // Checkered Racing Start / Finish Line Asphalt Strip (placed at Start 68m & Finish lengthM - 95m!)
    const checkeredM = makeMesh();
    const tiles = 16;
    const tileW = 8.4 / tiles;
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < tiles; c++) {
        const isW = ((r + c) % 2) === 0;
        const cx = -4.2 + (c + 0.5) * tileW;
        const cz = (r - 0.5) * 0.58;
        const v = isW ? 0.96 : 0.06;
        checkeredM.box(cx, 0.045, cz, tileW * 0.5, 0.012, 0.29, v, v, v, isW ? 0.35 : 0.0);
      }
    }
    const finishLines = [];
    for (const fs of [68, this.lengthM - 95]) {
      this.sampleRoad(fs, rf);
      const fyaw = Math.atan2(rf.fx, rf.fz);
      finishLines.push(rf.x, rf.y, rf.z, fyaw, 1, 1, 1, 0.5);
    }

    // Real OSM Buildings along the active route — mapped to 4 authentic Taiwan archetypes using real footprint & elevation!
    for (const b of (this.data.buildings || [])) {
      const [bx, by, bz, bw, bh, bd, byaw, style] = b;
      const th = this.sampleLocalHeight(bx, bz) || by;
      const seed = rng();
      // Preserve real OSM height when explicitly tagged (!= default 6.8); otherwise diversify 2F–4F naturally for Taiwan towns!
      const isDefaultH = Math.abs(bh - 6.8) < 0.08;
      let realH = bh;
      let target = houses;
      if (style === 1 || (isDefaultH && Math.max(bw, bd) > 16.5 && seed < 0.55)) {
        target = sheds;
        realH = isDefaultH ? (4.4 + seed * 2.4) : bh;
      } else if (seed < 0.34) {
        // Pinglin/Toucheng roadside 騎樓街屋 (2F–4F shophouse with vertical signboards!)
        target = shops;
        realH = isDefaultH ? (6.6 + Math.floor(seed * 9) % 3 * 3.15) : bh;
      } else if (seed > 0.78 && Math.max(bw, bd) < 16.0) {
        // Modern hilltop farmstead / B&B villa (山景民宿農舍)
        target = villas;
        realH = isDefaultH ? (6.4 + (seed - 0.78) * 14.0) : bh;
      } else {
        // Classic Taiwan 透天厝 with rooftop 鐵皮加蓋 & stainless-steel water tank
        target = houses;
        realH = isDefaultH ? (6.5 + Math.floor(seed * 11) % 3 * 3.1) : bh;
      }
      // Sink foundation slightly (-0.85m) so hillside buildings never float on steep mountain slopes!
      target.push(bx, th - 0.85, bz, byaw, bw, realH, bd, seed);
    }

    // Real Taipower High-Voltage Steel Towers!
    for (const t of (this.data.towers || [])) {
      const [tx, ty, tz] = t;
      const th = this.sampleLocalHeight(tx, tz) || ty;
      towers.push(tx, th - 1.0, tz, 0.4, 1, 1, 1, 0.5);
    }

    // Authentic Taiwan Fixed Radar Speed Cameras (固定式測速照相桿) + Upstream 警52 Warning Signs!
    const speedCamM = makeMesh();
    speedCamM.box(0, 1.65, 0, 0.08, 1.65, 0.08, 0.62, 0.64, 0.66, 0);        // galvanized steel pole
    speedCamM.box(0, 0.95, 0, 0.095, 0.14, 0.095, 0.96, 0.78, 0.06, 0.35);   // yellow reflective band 1
    speedCamM.box(0, 1.25, 0, 0.095, 0.14, 0.095, 0.05, 0.05, 0.06, 0);      // black band
    speedCamM.box(0, 1.55, 0, 0.095, 0.14, 0.095, 0.96, 0.78, 0.06, 0.35);   // yellow reflective band 2
    speedCamM.box(0, 3.05, 0, 0.28, 0.44, 0.22, 0.56, 0.58, 0.60, 0);        // classic gray Taiwan radar housing
    speedCamM.box(0, 3.52, 0, 0.31, 0.05, 0.26, 0.36, 0.38, 0.40, 0);        // rain hood visor
    speedCamM.box(0, 3.24, 0.23, 0.14, 0.10, 0.02, 0.04, 0.05, 0.07, 0);     // upper radar lens
    speedCamM.box(0, 2.94, 0.23, 0.16, 0.11, 0.02, 0.92, 0.95, 1.00, 0.45);  // strobe flash window!
    speedCamM.box(0, 3.58, 0.20, 0.06, 0.05, 0.05, 0.98, 0.20, 0.12, 0.85);  // red active radar LED!

    const camWarnM = makeMesh();
    camWarnM.box(0, 1.15, 0, 0.045, 1.15, 0.045, 0.58, 0.60, 0.62, 0);       // sign pole
    camWarnM.box(0, 2.25, 0, 0.42, 0.42, 0.03, 0.98, 0.78, 0.06, 0.38);      // yellow reflective 警52 warning plate
    camWarnM.box(0, 2.25, 0.035, 0.22, 0.14, 0.015, 0.05, 0.05, 0.06, 0);    // black camera icon body
    camWarnM.box(0.02, 2.25, 0.045, 0.07, 0.07, 0.015, 0.95, 0.95, 0.95, 0.3); // camera lens dot
    camWarnM.box(0, 1.66, 0, 0.36, 0.15, 0.03, 0.96, 0.96, 0.96, 0.32);      // white lower speed-limit sub-plate

    const speedCamInst = [];
    const camWarnInst = []; // Replaced by high-res textured 警52 signs in _buildRoadSigns!
    for (const sc of this.speedCameras) {
      this.sampleRoad(sc.s, rf);
      const yaw = Math.atan2(-rf.fx, -rf.fz);
      speedCamInst.push(rf.x + rf.rx * 5.25, rf.y + rf.ry * 5.25, rf.z + rf.rz * 5.25, yaw, 1, 1, 1, 0.5);
    }

    const markBld = (b) => { b.isBuilding = true; return b; };
    return [
      uploadInstanced(chevM, chevs),
      uploadInstanced(bollardM, bollards),
      uploadInstanced(lampM, lamps),
      uploadInstanced(wireM, [0, 0, 0, 0, 1, 1, 1, 0.5]),
      uploadInstanced(mirM, mirrors),
      uploadInstanced(kmM, kms),
      uploadInstanced(gantryM, gantries),
      uploadInstanced(bridgeM, bridgeInst),
      uploadInstanced(checkeredM, finishLines),
      markBld(uploadInstanced(bldHouseM, houses)),
      markBld(uploadInstanced(bldShedM, sheds)),
      markBld(uploadInstanced(bldShopM, shops)),
      markBld(uploadInstanced(bldVillaM, villas)),
      uploadInstanced(towerM, towers),
      uploadInstanced(shipeiM, shipeis),
      uploadInstanced(reflM, refls),
      uploadInstanced(warnSignM, warns),
      uploadInstanced(shipeiGateM, gates),
      uploadInstanced(speedCamM, speedCamInst),
      uploadInstanced(camWarnM, camWarnInst),
    ];
  }

  // ===== PROCEDURAL 512x512 RGBA 2x2 BOTANICAL FOLIAGE ATLAS (NO EXTERNAL ASSETS!) =====
  // Q00: Taiwan Broadleaf Branch Cluster (相思樹／楠木鏤空枝葉簇)
  // Q10: Taiwan Tree Fern Frond (台灣筆筒樹羽狀複葉)
  // Q01: Giant Elephant Ear + Roadside Ferns + Silvergrass (姑婆芋＋腎蕨＋芒草)
  // Q11: Weathered Mossy Subtropical Bark (暗灰褐青苔樹皮)
  _createFoliageAtlas(gl) {
    if (typeof document === 'undefined' || !gl.createTexture) return null;
    const S = 512, H = 256;
    const cvs = document.createElement('canvas');
    cvs.width = S; cvs.height = S;
    const ctx = cvs.getContext('2d');
    ctx.clearRect(0, 0, S, S);
    const rng = mulberry32(90918);

    const drawLeaf = (x, y, ang, len, wid, col, veinCol) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(ang);
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(len * 0.48, -wid, len, 0);
      ctx.quadraticCurveTo(len * 0.48,  wid, 0, 0);
      ctx.fill();
      if (veinCol) {
        ctx.strokeStyle = veinCol;
        ctx.lineWidth = Math.max(0.8, wid * 0.14);
        ctx.beginPath();
        ctx.moveTo(len * 0.08, 0);
        ctx.lineTo(len * 0.86, 0);
        ctx.stroke();
      }
      ctx.restore();
    };

    // --- Q00 [0..256, 0..256]: Subtropical Broadleaf Twig & Leaf Cluster (相思樹 / 樟樹葉簇) ---
    ctx.save();
    ctx.beginPath(); ctx.rect(2, 2, H - 4, H - 4); ctx.clip();
    // Dark radiating twigs from bottom center
    ctx.strokeStyle = '#2d231a';
    ctx.lineCap = 'round';
    const twigs = [
      [128, 240, 128, 125, 68, 62],
      [128, 240, 128, 130, 192, 68],
      [128, 200, 96, 138, 42, 118],
      [128, 200, 162, 135, 216, 114],
      [128, 160, 124, 96, 132, 34],
    ];
    for (const [x0,y0,x1,y1,x2,y2] of twigs) {
      ctx.lineWidth = 4.2;
      ctx.beginPath(); ctx.moveTo(x0,y0); ctx.quadraticCurveTo(x1,y1,x2,y2); ctx.stroke();
    }
    // 185 layered pointed leaves (dense core -> ragged airy outer silhouette with real sky gaps!)
    const leafPalettes = [
      ['#152b12', '#1c3816', '#21421a'], // deep shadow interior leaves
      ['#264d1d', '#2f5c22', '#386a27'], // mid subtropical foliage
      ['#43782c', '#508931', '#629b39'], // sunlit upper leaf shoots
    ];
    for (let layer = 0; layer < 3; layer++) {
      const count = layer === 0 ? 70 : (layer === 1 ? 75 : 50);
      const pal = leafPalettes[layer];
      for (let i = 0; i < count; i++) {
        const ang = rng() * Math.PI * 2;
        const rad = Math.pow(rng(), 0.62) * (layer === 2 ? 96 : 108);
        const lx = 128 + Math.cos(ang) * rad * 0.96;
        const ly = 126 + Math.sin(ang) * rad * 0.90 - layer * 7;
        const dir = Math.atan2(ly - 165, lx - 128) + (rng() - 0.5) * 1.35;
        const len = 18 + rng() * 20;
        const wid = 6 + rng() * 6.5;
        const col = pal[Math.floor(rng() * pal.length)];
        drawLeaf(lx, ly, dir, len, wid, col, layer === 2 ? 'rgba(135,185,78,0.35)' : null);
      }
    }
    ctx.restore();

    // --- Q10 [256..512, 0..256]: Taiwan Tree Fern Pinnate Frond (台灣筆筒樹羽狀複葉) ---
    ctx.save();
    ctx.beginPath(); ctx.rect(H + 2, 2, H - 4, H - 4); ctx.clip();
    const fx0 = H + 128;
    // Central fern rachis stem
    ctx.strokeStyle = '#3a4a24';
    ctx.lineWidth = 4.5;
    ctx.beginPath(); ctx.moveTo(fx0, 248); ctx.quadraticCurveTo(fx0 + 4, 130, fx0, 14); ctx.stroke();
    // 22 pairs of serrated feathery pinnae tapering gracefully from base to tip
    for (let i = 0; i < 22; i++) {
      const t = i / 21; // 0 = base, 1 = tip
      const py = 236 - t * 214;
      const env = Math.sin(Math.pow(t, 0.72) * Math.PI * 0.94);
      const pLen = 22 + env * 84;
      const pWid = 4.2 + env * 4.0;
      const shade = Math.round(72 + t * 52);
      const col = `rgb(${Math.round(38 + t * 34)}, ${shade + 22}, ${Math.round(24 + t * 14)})`;
      for (const sgn of [-1, 1]) {
        const ang = sgn < 0 ? (Math.PI + 0.24 + t * 0.35) : (-0.24 - t * 0.35);
        // Sub-leaflets along each pinna for true lacy fern silhouette
        const subs = 5 + Math.round(env * 5);
        for (let k = 0; k < subs; k++) {
          const st = k / subs;
          const sx = fx0 + Math.cos(ang) * (pLen * st);
          const sy = py + Math.sin(ang) * (pLen * st);
          drawLeaf(sx, sy, ang + (k % 2 ? 0.35 : -0.35), pLen / subs * 1.55, pWid * (1 - st * 0.45), col, null);
        }
      }
    }
    ctx.restore();

    // --- Q01 [0..256, 256..512]: Giant Elephant Ear (姑婆芋) + Roadside Ferns + Subtle Miscanthus ---
    ctx.save();
    ctx.beginPath(); ctx.rect(2, H + 2, H - 4, H - 4); ctx.clip();
    // Subtle slender Miscanthus grass blades rising behind
    for (let i = 0; i < 16; i++) {
      const gx = 45 + rng() * 166;
      const gh = 110 + rng() * 95;
      ctx.strokeStyle = i % 3 === 0 ? '#787250' : '#325224';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(gx, S - 10);
      ctx.quadraticCurveTo(gx + (rng() - 0.5) * 40, S - gh * 0.55, gx + (rng() - 0.5) * 65, S - gh);
      ctx.stroke();
    }
    // Lush base fern leaves
    for (let i = 0; i < 36; i++) {
      const bx = 36 + rng() * 184;
      const by = H + 118 + rng() * 124;
      const dir = -Math.PI * 0.5 + (rng() - 0.5) * 1.9;
      drawLeaf(bx, by, dir, 28 + rng() * 34, 8 + rng() * 8, i % 2 ? '#1f4219' : '#2c5922', 'rgba(110,165,68,0.35)');
    }
    // 6 Iconic Giant Heart-Shaped Elephant Ear Leaves (姑婆芋大片闊葉 + 明顯葉脈!)
    const ears = [
      [128, H + 148, -1.55, 76, 36, '#2a5a20'],
      [76,  H + 178, -2.05, 68, 33, '#224b1b'],
      [182, H + 174, -1.08, 70, 34, '#326825'],
      [52,  H + 216, -2.35, 58, 28, '#1b3e16'],
      [204, H + 218, -0.78, 60, 29, '#28551f'],
      [126, H + 206, -1.42, 64, 32, '#3d762b'],
    ];
    for (const [ex, ey, ea, el, ew, ec] of ears) {
      drawLeaf(ex, ey, ea, el, ew, ec, 'rgba(148,196,92,0.55)');
    }
    ctx.restore();

    // --- Q11 [256..512, 256..512]: Weathered Dark Grey-Brown Mossy Subtropical Bark (青苔斑駁樹皮) ---
    ctx.save();
    ctx.fillStyle = '#383028';
    ctx.fillRect(H, H, H, H);
    // Vertical fibrous bark streaks & deep crevices
    for (let i = 0; i < 240; i++) {
      const bx = H + rng() * H;
      const by = H + rng() * H;
      const bw = 2 + rng() * 7;
      const bh = 25 + rng() * 85;
      const v = rng();
      ctx.fillStyle = v < 0.42 ? 'rgba(26,21,17,0.55)' : (v < 0.78 ? 'rgba(84,74,64,0.38)' : 'rgba(48,74,36,0.42)');
      ctx.fillRect(bx, by, bw, bh);
    }
    // Subtle pale forest lichen flecks
    for (let i = 0; i < 65; i++) {
      ctx.fillStyle = 'rgba(135,146,120,0.22)';
      ctx.beginPath();
      ctx.arc(H + rng() * H, H + rng() * H, 2 + rng() * 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Anti-halo mipmap dilation: fill alpha=0 pixels with deep foliage green RGB so mipmaps never create dark fringes!
    const img = ctx.getImageData(0, 0, S, S);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 16) {
        d[i] = 36; d[i + 1] = 68; d[i + 2] = 28; d[i + 3] = 0;
      }
    }
    ctx.putImageData(img, 0, 0);

    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cvs);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.generateMipmap(gl.TEXTURE_2D);
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    gl.bindTexture(gl.TEXTURE_2D, null);
    return tex;
  }

  // ===== 4-SPECIES ALPHA-CUTOUT BOTANICAL FOREST BUILDER (彎曲分岔樹幹 + 球形平滑法線葉片卡 + 台灣筆筒樹 + 姑婆芋) =====
  _buildBotanicalFoliage(gl) {
    const makeLeafMesh = () => {
      const pos = [], nrm = [], uvao = [], idx = [];
      let vc = 0;

      // Tapered curved cylindrical trunk/branch tube mapped to mossy bark (Q11, wind=0)
      const branchTube = (pts, rStart, rEnd, segs = 5) => {
        const rings = pts.length;
        const base = vc;
        for (let ir = 0; ir < rings; ir++) {
          const t = ir / (rings - 1);
          const r = rStart + (rEnd - rStart) * t;
          const p = pts[ir];
          const pPrev = pts[Math.max(0, ir - 1)];
          const pNext = pts[Math.min(rings - 1, ir + 1)];
          let tx = pNext[0] - pPrev[0], ty = pNext[1] - pPrev[1], tz = pNext[2] - pPrev[2];
          const tl = Math.hypot(tx, ty, tz) || 1;
          tx /= tl; ty /= tl; tz /= tl;
          // Build perpendicular basis
          const refX = Math.abs(ty) < 0.9 ? 0 : 1, refY = Math.abs(ty) < 0.9 ? 1 : 0, refZ = 0;
          let bx = ty * refZ - tz * refY, by = tz * refX - tx * refZ, bz = tx * refY - ty * refX;
          const bl = Math.hypot(bx, by, bz) || 1;
          bx /= bl; by /= bl; bz /= bl;
          const nx2 = ty * bz - tz * by, ny2 = tz * bx - tx * bz, nz2 = tx * by - ty * bx;
          const ao = 0.52 + 0.38 * t;
          for (let is = 0; is <= segs; is++) {
            const a = (is / segs) * Math.PI * 2;
            const ca = Math.cos(a), sa = Math.sin(a);
            const nx = bx * ca + nx2 * sa, ny = by * ca + ny2 * sa, nz = bz * ca + nz2 * sa;
            pos.push(p[0] + nx * r, p[1] + ny * r, p[2] + nz * r);
            nrm.push(nx, ny, nz);
            uvao.push(0.53 + (is / segs) * 0.44, 0.53 + t * 0.44, ao, 0.0);
            vc++;
          }
        }
        const stride = segs + 1;
        for (let ir = 0; ir < rings - 1; ir++) {
          for (let is = 0; is < segs; is++) {
            const a = base + ir * stride + is;
            const b = a + 1;
            const c = a + stride + 1;
            const d = a + stride;
            idx.push(a, d, c, a, c, b);
          }
        }
      };

      // Cupped alpha-cutout leaf card with SPHERICAL BENT SMOOTH NORMALS & interior-to-tip AO!
      // quad: 0 = Q00 Broadleaf, 1 = Q10 Fern Frond, 2 = Q01 Elephant Ear & Ferns
      const QUADS = [
        [0.01, 0.01, 0.49, 0.49],
        [0.51, 0.01, 0.99, 0.49],
        [0.01, 0.51, 0.49, 0.99],
      ];
      const leafCard = (cx, cy, cz, w, h, yaw, pitch, roll, quadIdx, sphC, windAmt, anchorBottom = false) => {
        const [u0, v0, u1, v1] = QUADS[quadIdx];
        const cyw = Math.cos(yaw), syw = Math.sin(yaw);
        const cp = Math.cos(pitch), sp = Math.sin(pitch);
        const cr = Math.cos(roll), sr = Math.sin(roll);
        // Lean mobile-friendly cards: 2x3 (4 tris) for arched fern fronds, 2x2 (2 tris) for crossed leaf clusters (4x faster GPU!)
        const nxG = 2, nyG = (quadIdx === 1) ? 3 : 2;
        const base = vc;
        for (let iy = 0; iy < nyG; iy++) {
          const ty = iy / (nyG - 1); // 0 = bottom, 1 = top
          for (let ix = 0; ix < nxG; ix++) {
            const tx = ix / (nxG - 1); // 0 = left, 1 = right
            const lx = (tx - 0.5) * w;
            const ly = (anchorBottom ? ty : (ty - 0.5)) * h;
            const lz = (anchorBottom ? -ty * ty * 0.28 : 0) * h;
            // Roll -> Pitch -> Yaw
            const x1 = lx * cr - ly * sr, y1 = lx * sr + ly * cr, z1 = lz;
            const y2 = y1 * cp - z1 * sp, z2 = y1 * sp + z1 * cp, x2 = x1;
            const wx = cx + x2 * cyw + z2 * syw;
            const wy = cy + y2;
            const wz = cz - x2 * syw + z2 * cyw;
            // Spherical bent normal pointing radially outward from canopy center (+ upward sky bias)
            let snx = wx - sphC[0], sny = (wy - sphC[1]) + 1.15, snz = wz - sphC[2];
            const sl = Math.hypot(snx, sny, snz) || 1;
            snx /= sl; sny /= sl; snz /= sl;
            // Interior AO: darker near canopy core & bottom, bright at sunlit outer crown
            const distFromCore = Math.hypot(wx - sphC[0], (wy - sphC[1]) * 0.85, wz - sphC[2]);
            const ao = Math.max(0.28, Math.min(1.0, 0.34 + distFromCore * 0.16 + (wy - sphC[1]) * 0.08 + ty * 0.14));
            const wgt = windAmt * (anchorBottom ? (0.15 + 0.85 * ty) : (0.55 + 0.45 * ty));
            pos.push(wx, wy, wz);
            nrm.push(snx, sny, snz);
            uvao.push(u0 + tx * (u1 - u0), v1 + ty * (v0 - v1), ao, wgt);
            vc++;
          }
        }
        for (let iy = 0; iy < nyG - 1; iy++) {
          for (let ix = 0; ix < nxG - 1; ix++) {
            const a = base + iy * nxG + ix;
            const b = a + 1;
            const c = a + nxG + 1;
            const d = a + nxG;
            idx.push(a, d, c, a, c, b);
          }
        }
      };

      return { branchTube, leafCard, pos, nrm, uvao, idx };
    };

    const uploadLeafBatch = (mesh, instances) => {
      const count = instances.length / 8;
      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const bind = (loc, arr, size) => {
        const buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
      };
      bind(0, mesh.pos, 3);
      bind(1, mesh.nrm, 3);
      bind(2, mesh.uvao, 4);
      const ib = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(mesh.idx), gl.STATIC_DRAW);
      const instBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(instances), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(3);
      gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 32, 0);
      gl.vertexAttribDivisor(3, 1);
      gl.enableVertexAttribArray(4);
      gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 32, 16);
      gl.vertexAttribDivisor(4, 1);
      gl.bindVertexArray(null);
      return { vao, idxCount: mesh.idx.length, instCount: count };
    };

    const mrng = mulberry32(7731);

    // 1) SPECIES A: Curved Branching Taiwan Acacia / Camphor Tree (彎曲分岔相思樹／樟樹，樹冠飽滿包覆枝幹)
    const acaciaM = makeLeafMesh();
    acaciaM.branchTube([[0,0,0], [0.12,1.3,0.06], [0.22,2.7,-0.08], [0.10,4.2,-0.12]], 0.30, 0.12, 5);
    acaciaM.branchTube([[0.18,2.9,-0.06], [1.05,4.1,0.55], [1.90,5.2,1.00]], 0.12, 0.04, 4);
    acaciaM.branchTube([[0.16,3.1,-0.08], [-0.90,4.3,-0.65], [-1.75,5.4,-1.05]], 0.11, 0.04, 4);
    acaciaM.branchTube([[0.10,3.8,-0.10], [-0.15,5.0,0.75], [-0.30,6.1,1.35]], 0.10, 0.04, 4);
    const acSph = [0.0, 5.6, 0.0];
    const acCenters = [
      [0.0, 5.5, 0.0, 4.8], [1.7, 4.9, 0.9, 4.2], [-1.6, 5.0, -0.9, 4.3],
      [-0.3, 5.8, 1.4, 3.9], [1.2, 6.4, -1.0, 3.9], [-1.3, 6.3, 0.9, 3.9],
      [0.2, 7.5, -0.1, 4.0], [2.1, 5.6, -0.4, 3.6], [-2.0, 5.5, 0.3, 3.6],
      [0.4, 4.3, 0.5, 3.6], [-0.7, 4.4, -0.4, 3.5],
    ];
    for (const [cx, cy, cz, sz] of acCenters) {
      const y0 = mrng() * Math.PI * 2;
      acaciaM.leafCard(cx, cy, cz, sz, sz * 0.92, y0, (mrng() - 0.5) * 0.55, (mrng() - 0.5) * 0.35, 0, acSph, 0.72);
      acaciaM.leafCard(cx, cy, cz, sz, sz * 0.92, y0 + Math.PI * 0.52, (mrng() - 0.5) * 0.55, (mrng() - 0.5) * 0.35, 0, acSph, 0.72);
    }

    // 2) SPECIES B: Overhanging Roadside Canopy Tree (傾伸車道上方的高大闊葉樹 — 濃密枝葉自然包覆樹岔!)
    const canopyM = makeLeafMesh();
    canopyM.branchTube([[0,0,0], [-0.08,1.5,0.14], [-0.04,3.2,0.34], [0.05,4.9,0.68]], 0.32, 0.13, 5);
    canopyM.branchTube([[0.02,4.1,0.50], [0.18,5.4,1.55], [0.32,6.6,2.65]], 0.14, 0.04, 4);
    canopyM.branchTube([[-0.04,4.0,0.45], [-1.25,5.3,0.95], [-2.05,6.4,1.45]], 0.11, 0.04, 4);
    canopyM.branchTube([[0.04,4.3,0.48], [1.30,5.5,0.18], [2.05,6.5,-0.45]], 0.11, 0.04, 4);
    const caSph = [0.0, 6.8, 1.0];
    const caCenters = [
      [0.0, 6.4, 0.5, 4.8], [0.3, 7.2, 2.4, 4.5], [-1.8, 6.1, 1.2, 4.2],
      [1.8, 6.2, 0.1, 4.2], [-0.4, 8.1, 1.6, 4.2], [1.1, 7.7, 2.1, 3.9],
      [-1.2, 7.6, 2.2, 3.8], [0.1, 8.8, 0.3, 3.9], [1.6, 6.8, 1.6, 3.7],
      [-1.5, 7.0, -0.4, 3.8], [0.0, 5.2, 0.9, 3.9], [-1.0, 5.0, 0.2, 3.6], [1.0, 5.1, -0.2, 3.6],
    ];
    for (const [cx, cy, cz, sz] of caCenters) {
      const y0 = mrng() * Math.PI * 2;
      canopyM.leafCard(cx, cy, cz, sz, sz * 0.90, y0, (mrng() - 0.5) * 0.50, (mrng() - 0.5) * 0.35, 0, caSph, 0.88);
      canopyM.leafCard(cx, cy, cz, sz, sz * 0.90, y0 + Math.PI * 0.48, (mrng() - 0.5) * 0.50, (mrng() - 0.5) * 0.35, 0, caSph, 0.88);
    }

    // 3) SPECIES C: Iconic Taiwan Tree Fern (台灣筆筒樹／蛇木 — 細長黑褐樹幹 + 放射狀羽狀複葉傘冠!)
    const fernTreeM = makeLeafMesh();
    fernTreeM.branchTube([[0,0,0], [0.06,1.5,0.04], [0.12,3.1,-0.05], [0.08,4.6,-0.02]], 0.16, 0.10, 5);
    const fnSph = [0.08, 4.4, -0.02];
    const nFronds = 10;
    for (let i = 0; i < nFronds; i++) {
      const fyaw = (i / nFronds) * Math.PI * 2 + (mrng() - 0.5) * 0.25;
      const droop = 0.72 + (i % 2) * 0.34 + mrng() * 0.18; // graceful arching umbrella fronds
      const flen = 2.4 + mrng() * 0.65;
      const fwid = 1.15 + mrng() * 0.25;
      fernTreeM.leafCard(0.08, 4.55, -0.02, fwid, flen, fyaw, droop, 0, 1, fnSph, 1.0, true);
    }

    // 4) SPECIES D: Roadside Giant Elephant Ear + Ferns + Silvergrass (compact radius so leaves NEVER clip onto asphalt!)
    const undergrowthM = makeLeafMesh();
    const ugSph = [0.0, 0.78, 0.0];
    for (let i = 0; i < 6; i++) {
      const uyaw = (i / 6) * Math.PI * 2 + mrng() * 0.4;
      const ox = Math.cos(uyaw) * 0.22, oz = Math.sin(uyaw) * 0.22;
      undergrowthM.leafCard(ox, 0.0, oz, 1.55 + mrng() * 0.42, 1.45 + mrng() * 0.38, uyaw, 0.12 + mrng() * 0.20, (mrng() - 0.5) * 0.18, 2, ugSph, 0.55, true);
    }

    // Spatial road clearance hash (strictly keeps all trunks off asphalt and lower treetops below upper decks!)
    const CELL = 24;
    const roadGrid = new Map();
    for (let i = 0; i < this.n; i++) {
      const key = `${Math.floor(this.rx[i] / CELL)},${Math.floor(this.rz[i] / CELL)}`;
      let arr = roadGrid.get(key);
      if (!arr) { arr = []; roadGrid.set(key, arr); }
      arr.push(i);
    }
    const isClearOfRoad = (wx, wy, wz, minDist) => {
      const bx = Math.floor(wx / CELL), bz = Math.floor(wz / CELL);
      const md2 = minDist * minDist;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          const arr = roadGrid.get(`${bx + dx},${bz + dz}`);
          if (!arr) continue;
          for (let k = 0; k < arr.length; k++) {
            const ri = arr[k];
            const ddx = wx - this.rx[ri], ddz = wz - this.rz[ri];
            if (ddx * ddx + ddz * ddz < md2 && wy > this.ry[ri] - 18.0 && wy < this.ry[ri] + 7.0) return false;
          }
        }
      }
      return true;
    };

    const rng = mulberry32(202609);
    const acacias = [], canopies = [], fernTrees = [], undergrowths = [];
    const rf = {};

    // ===== DENSE 3-ROW MULTI-SPECIES BEIYI SUBTROPICAL FOREST (環繞車道但嚴格保持在擋土牆與護欄外側!) =====
    for (let s = 48; s < this.lengthM - 16; s += 6.2) {
      this.sampleRoad(s, rf);
      const stIdx = Math.min(this.n - 1, Math.round(s / this.ds));
      for (const side of [-1, 1]) {
        const isMtn = (side < 0 ? this.mtnLeft[stIdx] : this.mtnRight[stIdx]) === 1;
        const dirX = rf.rx * side;
        // Selective scenic lookout windows (~20% of east valley cliffside, incl. 62K 跑馬全景) for Lanyang & Guishan vistas
        const isScenicWindow = !isMtn && dirX > 0.35 && (
          (s > 5350 && s < 5720) || (s > 180 && s < 320) || Math.sin(s * 0.0115) > 0.58
        );

        // --- ROW 1: Grounded Roadside Elephant-Ear/Fern Undergrowth + Organic Multi-Species Tree Line ---
        if (isMtn) {
          // Strict wall-outside clearance: minDist 6.85m - max bush radius ~1.50m = 5.35m (strictly outside ±4.9m wall!)
          const bDist = 6.95 + rng() * 2.1;
          const bx = rf.x + rf.rx * side * bDist;
          const bz = rf.z + rf.rz * side * bDist;
          const bth = this.sampleLocalHeight(bx, bz);
          const by = Math.max(rf.y + 0.55, bth - 0.35);
          if (bth > 10 && isClearOfRoad(bx, by, bz, 6.85)) {
            const bsc = 0.85 + rng() * 0.38;
            undergrowths.push(bx, by, bz, rng() * Math.PI * 2, bsc, bsc * (0.85 + rng() * 0.35), bsc, rng());
          }
          // Iconic Taiwan Tree Ferns (筆筒樹) nestled along damp mountain slopes (~32% chance!)
          if (rng() < 0.32) {
            const fDist = 7.9 + rng() * 3.6;
            const fx = rf.x + rf.rx * side * fDist;
            const fz = rf.z + rf.rz * side * fDist;
            const fth = this.sampleLocalHeight(fx, fz);
            const fy = Math.max(rf.y + 0.0, fth - 0.5);
            if (fth > 10 && isClearOfRoad(fx, fy, fz, 7.6)) {
              const fsc = 0.85 + rng() * 0.55;
              fernTrees.push(fx, fy, fz, rng() * Math.PI * 2, fsc, fsc * (0.88 + rng() * 0.35), fsc, rng());
            }
          }
          // Mix Acacia (random 360° yaw) + Overhanging Canopy (varied yaw & height) so silhouettes NEVER repeat!
          if (rng() < 0.88) {
            const wExtra = Math.max(0, (side > 0 ? this.halfWR[stIdx] : this.halfWL[stIdx]) - 4.65);
            const cDist = 8.4 + wExtra + rng() * 3.4;
            const cx = rf.x + rf.rx * side * cDist;
            const cz = rf.z + rf.rz * side * cDist;
            const cth = this.sampleLocalHeight(cx, cz);
            const cy = Math.max(rf.y - 0.6, cth - 0.9);
            if (cth > 10 && isClearOfRoad(cx, cy, cz, 8.0 + wExtra)) {
              const sc = 0.82 + rng() * 0.65;
              if (rng() < 0.52) {
                const inwardYaw = Math.atan2(-rf.rx * side, -rf.rz * side) + (rng() - 0.5) * 1.15;
                canopies.push(cx, cy, cz, inwardYaw, sc, sc * (0.86 + rng() * 0.38), sc, rng());
              } else {
                acacias.push(cx, cy, cz, rng() * Math.PI * 2, sc * 1.05, sc * (0.90 + rng() * 0.40), sc * 1.05, rng());
              }
            }
          }
        } else if (!isScenicWindow) {
          const wExtra = Math.max(0, (side > 0 ? this.halfWR[stIdx] : this.halfWL[stIdx]) - 4.65);
          // Grounded lush undergrowth tucked strictly BEHIND valley steel guardrail (zero leaves poking through!)
          const ubDist = 7.45 + wExtra + rng() * 2.1;
          const ubx = rf.x + rf.rx * side * ubDist;
          const ubz = rf.z + rf.rz * side * ubDist;
          const ubth = this.sampleLocalHeight(ubx, ubz);
          if (ubth > 8 && Math.abs(rf.y - ubth) < 2.6 && isClearOfRoad(ubx, ubth, ubz, 7.15 + wExtra)) {
            const bsc = 0.78 + rng() * 0.36;
            undergrowths.push(ubx, ubth - 0.25, ubz, rng() * Math.PI * 2, bsc, bsc * 0.92, bsc, rng());
          }
          // Valley/cliff side: grounded varied trees & tree ferns rising UP from lower slope strictly outside guardrail!
          const vDist = 8.9 + wExtra + rng() * 4.4;
          const vx = rf.x + rf.rx * side * vDist;
          const vz = rf.z + rf.rz * side * vDist;
          const vth = this.sampleLocalHeight(vx, vz);
          const drop = rf.y - vth;
          if (vth > 8 && drop < 12.0 && isClearOfRoad(vx, vth, vz, 8.3 + wExtra)) {
            const hMul = Math.min(2.15, 0.92 + Math.max(0, drop) * 0.11 + rng() * 0.34);
            const wMul = 0.85 + rng() * 0.58;
            const pick = rng();
            if (pick < 0.18 && drop < 3.5) {
              fernTrees.push(vx, vth - 0.5, vz, rng() * Math.PI * 2, wMul, hMul * 0.95, wMul, rng());
            } else if (pick < 0.62) {
              const inwardYaw = Math.atan2(-rf.rx * side, -rf.rz * side) + (rng() - 0.5) * 1.35;
              canopies.push(vx, vth - 0.9, vz, inwardYaw, wMul, hMul, wMul, rng());
            } else {
              acacias.push(vx, vth - 1.0, vz, rng() * Math.PI * 2, wMul * 1.08, hMul * 1.05, wMul * 1.08, rng());
            }
          }
        }

        // --- ROW 2: Mid-Slope Continuous Broadleaf Jungle Wall ---
        if (!isScenicWindow && rng() < 0.90) {
          const wExtra2 = Math.max(0, (side > 0 ? this.halfWR[stIdx] : this.halfWL[stIdx]) - 4.65);
          const d2 = 13.0 + wExtra2 + rng() * 14.5;
          const wx = rf.x + rf.rx * side * d2;
          const wz = rf.z + rf.rz * side * d2;
          const th = this.sampleLocalHeight(wx, wz);
          if (th > 12 && isClearOfRoad(wx, th, wz, 9.2 + wExtra2)) {
            const sc = 1.08 + rng() * 0.82;
            acacias.push(wx, th - 1.1, wz, rng() * Math.PI * 2, sc, sc * (0.90 + rng() * 0.38), sc, rng());
          }
        }

        // --- ROW 3: Deep Mountain Ridge Forest Carpet ---
        if ((isMtn || !isScenicWindow) && rng() < 0.58) {
          const d3 = 27.5 + rng() * 36.0;
          const wx = rf.x + rf.rx * side * d3;
          const wz = rf.z + rf.rz * side * d3;
          const th = this.sampleLocalHeight(wx, wz);
          if (th > 22 && isClearOfRoad(wx, th, wz, 11.5)) {
            const sc = 1.55 + rng() * 1.15;
            acacias.push(wx, th - 1.6, wz, rng() * Math.PI * 2, sc, sc * (0.88 + rng() * 0.34), sc, rng());
          }
        }
      }
    }

    // ===== STRADA-STYLE ROADSIDE FALLEN MOUNTAIN LEAF DRIFTS ALONG CURB/GUTTERS! =====
    const fallenM = makeLeafMesh();
    const fallenSph = [0, 0.5, 0];
    // Low flat scattered fallen leaf carpet card (3 tiny angled leaf clusters hugging asphalt shoulder)
    fallenM.leafCard(-0.22, 0.032,  0.14, 0.62, 0.48, 0.4,  1.46, 0.06, 0, fallenSph, 0.12);
    fallenM.leafCard( 0.24, 0.035, -0.18, 0.56, 0.44, 1.9,  1.48, -0.05, 0, fallenSph, 0.12);
    fallenM.leafCard( 0.02, 0.030,  0.34, 0.48, 0.40, 3.2,  1.47, 0.04, 0, fallenSph, 0.12);
    const fallenLeaves = [];
    for (let s = 32; s < this.lengthM - 24; s += 7.5) {
      if (rng() > 0.58) continue;
      this.sampleRoad(s, rf);
      const side = rng() < 0.5 ? -1 : 1;
      const lat = 3.72 + rng() * 0.52;
      const lx = rf.x + rf.rx * side * lat;
      const lz = rf.z + rf.rz * side * lat;
      const ly = rf.y + 0.015;
      const sc = 0.72 + rng() * 0.68;
      // High variant seed (> 0.78) gives warm golden-brown autumn/subtropical fallen leaf tint in LEAF_FS!
      fallenLeaves.push(lx, ly, lz, rng() * Math.PI * 2, sc, 0.85, sc, 0.84 + rng() * 0.16);
    }

    return [
      uploadLeafBatch(acaciaM, acacias),
      uploadLeafBatch(canopyM, canopies),
      uploadLeafBatch(fernTreeM, fernTrees),
      uploadLeafBatch(undergrowthM, undergrowths),
      uploadLeafBatch(fallenM, fallenLeaves),
    ];
  }

  // ===== PROCEDURAL 2048x2048 (8x8) TAIWAN 台9線 SIGNBOARD + PER-0.5KM MILEPOST + CHEVRON + ASPHALT STENCIL ATLAS =====
  _createSignAtlas(gl) {
    const W = 2048, H = 2048;
    const cw = 256, ch = 256;
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const c = cv.getContext('2d');
    c.clearRect(0, 0, W, H);
    c.textAlign = 'center';
    c.textBaseline = 'middle';

    // Helper: maps 256x128 wide sign layouts into a 256x256 cell with 2x vertical pixel density
    const inWideCell = (col, row, fn) => {
      c.save();
      c.translate(col * cw, row * ch);
      c.scale(1, 2);
      fn();
      c.restore();
    };

    // Official Taiwan Warning Sign: Exact Equilateral Triangle (白底、粗紅邊 7:90、黑色圖案) + Standard White Sub-Plate (白底黑框黑字附牌)
    const drawWarnTri = (col, row, drawIcon, label) => {
      c.save();
      c.translate(col * cw, row * ch);
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      // Exact equilateral triangle in 256x256 cell (when rendered at wM=1.06, hM=1.28 -> aspect 0.83:1, triangle width=220/256*1.06=0.91m, height=160/256*1.28=0.80m -> 0.88 exact!)
      const cx = 128, topY = 14, botY = 176, halfW = 110;
      c.beginPath();
      c.moveTo(cx, topY);
      c.lineTo(cx + halfW, botY);
      c.lineTo(cx - halfW, botY);
      c.closePath();
      c.fillStyle = '#ffffff';
      c.fill();
      c.lineWidth = 17;
      c.lineJoin = 'round';
      c.strokeStyle = '#dc2626';
      c.stroke();
      drawIcon(c, cx, 120);
      if (label) {
        // Official Taiwan white auxiliary sub-plate (白底黑框黑字附牌)
        c.fillStyle = '#ffffff';
        c.strokeStyle = '#0f172a';
        c.lineWidth = 5;
        c.fillRect(26, 194, 204, 52);
        c.strokeRect(26, 194, 204, 52);
        c.fillStyle = '#0f172a';
        c.font = '900 32px "Noto Sans TC", "PingFang TC", system-ui, sans-serif';
        c.fillText(label, 128, 221);
      }
      c.restore();
    };

    // Official Taiwan Circular Regulatory Sign (限5 / 禁22 / 遵29) + Standard White Sub-Plate
    const drawRegCircle = (col, row, bgHex, ringHex, drawIcon, label) => {
      c.save();
      c.translate(col * cw, row * ch);
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      const cx = 128, cy = 96, rx = 86, ry = 72; // Compensates wM=1.06, hM=1.28 so it renders as a PERFECT 3D circle!
      c.beginPath();
      c.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      c.fillStyle = bgHex;
      c.fill();
      if (ringHex) {
        c.lineWidth = 18;
        c.strokeStyle = ringHex;
        c.stroke();
      }
      drawIcon(c, cx, cy);
      if (label) {
        c.fillStyle = '#ffffff';
        c.strokeStyle = '#0f172a';
        c.lineWidth = 5;
        c.fillRect(26, 194, 204, 52);
        c.strokeRect(26, 194, 204, 52);
        c.fillStyle = '#0f172a';
        c.font = '900 32px "Noto Sans TC", "PingFang TC", system-ui, sans-serif';
        c.fillText(label, 128, 221);
      }
      c.restore();
    };

    const drawGreenDist = (col, row, kmBadge, line1, line2, bgHex = '#046a38') => {
      inWideCell(col, row, () => {
        c.fillStyle = bgHex;
        c.fillRect(6, 6, 244, 116);
        c.strokeStyle = '#f8fafc';
        c.lineWidth = 5;
        c.strokeRect(11, 11, 234, 106);
        c.fillStyle = '#1d4ed8';
        c.fillRect(20, 20, 88, 30);
        c.strokeStyle = '#ffffff';
        c.lineWidth = 2.5;
        c.strokeRect(20, 20, 88, 30);
        c.fillStyle = '#ffffff';
        c.font = '900 17px "Noto Sans TC", system-ui, sans-serif';
        c.fillText(kmBadge, 64, 36);
        c.fillStyle = '#fef08a';
        c.font = '900 17px "Noto Sans TC", system-ui, sans-serif';
        c.textAlign = 'right';
        c.fillText('北宜公路', 234, 36);
        c.textAlign = 'center';
        c.fillStyle = '#ffffff';
        c.font = '900 26px "Noto Sans TC", system-ui, sans-serif';
        c.fillText(line1, 128, 75);
        c.fillStyle = '#fde68a';
        c.font = '800 17px "Noto Sans TC", system-ui, sans-serif';
        c.fillText(line2, 128, 103);
      });
    };

    // Authentic Taiwan 3-Tier Provincial Highway 台9線 Milepost (Blue Shield 台9 + Green KM + Blue 北宜公路)
    const drawKmPost = (col, row, kmText, subText) => {
      c.save();
      c.translate(col * cw, row * ch);
      c.textAlign = 'center';
      c.textBaseline = 'middle';

      // Tier 1: Authentic Taiwan Provincial Highway inverted blue shield (台 9)
      c.beginPath();
      c.moveTo(72, 10);
      c.lineTo(184, 10);
      c.lineTo(184, 52);
      c.quadraticCurveTo(184, 78, 128, 90);
      c.quadraticCurveTo(72, 78, 72, 52);
      c.closePath();
      c.fillStyle = '#1d4ed8';
      c.fill();
      c.lineWidth = 6;
      c.strokeStyle = '#ffffff';
      c.stroke();
      c.fillStyle = '#ffffff';
      c.font = '900 40px "Noto Sans TC", "PingFang TC", system-ui, sans-serif';
      c.fillText('台 9', 128, 49);

      // Tier 2: Vivid Highway Green KM Plate (e.g. 57K / 57.5K)
      c.fillStyle = '#047857';
      c.fillRect(14, 100, 228, 76);
      c.lineWidth = 6;
      c.strokeStyle = '#ffffff';
      c.strokeRect(17, 103, 222, 70);
      c.fillStyle = '#ffffff';
      const fontSz = kmText.length >= 5 ? 44 : 52;
      c.font = `900 ${fontSz}px system-ui, sans-serif`;
      c.fillText(kmText, 128, 140);

      // Tier 3: Blue Highway Bureau Maintenance Sub-Plate (北宜公路 / 宜蘭頭城)
      c.fillStyle = '#1e40af';
      c.fillRect(14, 184, 228, 62);
      c.lineWidth = 5;
      c.strokeStyle = '#ffffff';
      c.strokeRect(17, 187, 222, 56);
      c.fillStyle = '#ffffff';
      c.font = '900 32px "Noto Sans TC", "PingFang TC", system-ui, sans-serif';
      c.fillText(subText, 128, 217);

      c.restore();
    };

    // Official Taiwan §134 「輔2」安全方向導引標誌: Vertical 45x60cm Yellow Reflective Plate + SINGLE Bold Black Chevron (> or <)
    const drawChevron = (col, row, dirSign) => {
      c.save();
      c.translate(col * cw, row * ch);
      // Full-bleed CNS yellow reflective sheeting with subtle clean outer rim (NO thick black box!)
      c.fillStyle = '#facc15';
      c.fillRect(6, 6, 244, 244);
      c.lineWidth = 4;
      c.strokeStyle = '#1e293b';
      c.strokeRect(10, 10, 236, 236);
      // Single bold black directional chevron arrow filling 74% height (法條明定：每鏡面只能有單一箭頭圖案)
      c.fillStyle = '#0f172a';
      c.save();
      c.translate(128, 128);
      c.scale(dirSign, 1);
      c.beginPath();
      c.moveTo(-66, -96);
      c.lineTo(  4, -96);
      c.lineTo( 78,   0);
      c.lineTo(  4,  96);
      c.lineTo(-66,  96);
      c.lineTo(  8,   0);
      c.closePath();
      c.fill();
      c.restore();
      c.restore();
    };

    // --- ROW 0 (cols 0..3): Official Taiwan Mountain Warning Triangles (警3, 警6, 警46, 警1) ---
    // (0,0) 警3 連續彎路先向右彎
    drawWarnTri(0, 0, (ctx, cx, cy) => {
      ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 14; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - 12, cy + 36);
      ctx.lineTo(cx - 12, cy + 16);
      ctx.bezierCurveTo(cx - 12, cy + 2, cx + 20, cy + 4, cx + 20, cy - 8);
      ctx.bezierCurveTo(cx + 20, cy - 20, cx - 12, cy - 22, cx - 12, cy - 34);
      ctx.lineTo(cx - 12, cy - 42);
      ctx.stroke();
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.moveTo(cx - 12, cy - 60);
      ctx.lineTo(cx - 28, cy - 36);
      ctx.lineTo(cx + 4, cy - 36);
      ctx.closePath();
      ctx.fill();
    }, '連續彎路');

    // (1,0) 警6 險降坡 (descending slope top-left -> bottom-right + 8%)
    drawWarnTri(1, 0, (ctx, cx, cy) => {
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.moveTo(cx - 50, cy + 36);
      ctx.lineTo(cx + 52, cy + 36);
      ctx.lineTo(cx - 50, cy - 8);
      ctx.closePath();
      ctx.fill();
      ctx.font = '900 32px system-ui, sans-serif';
      ctx.fillText('8%', cx + 14, cy - 12);
    }, '險降坡 8%');

    // (2,0) 警46 注意落石
    drawWarnTri(2, 0, (ctx, cx, cy) => {
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.moveTo(cx + 46, cy + 36);
      ctx.lineTo(cx + 46, cy - 28);
      ctx.lineTo(cx + 12, cy + 36);
      ctx.closePath();
      ctx.fill();
      for (const [rx, ry, rr] of [[-4, -14, 9], [-20, 6, 11], [-34, 24, 9], [-6, 22, 8], [-18, -2, 6]]) {
        ctx.beginPath(); ctx.arc(cx + rx, cy + ry, rr, 0, Math.PI * 2); ctx.fill();
      }
    }, '注意落石');

    // (3,0) 警1 右彎 (official curved right-turn arrow + white sub-plate)
    drawWarnTri(3, 0, (ctx, cx, cy) => {
      ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 15; ctx.lineCap = 'butt'; ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - 18, cy + 36);
      ctx.lineTo(cx - 18, cy - 4);
      ctx.quadraticCurveTo(cx - 18, cy - 24, cx + 6, cy - 24);
      ctx.lineTo(cx + 18, cy - 24);
      ctx.stroke();
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.moveTo(cx + 38, cy - 24);
      ctx.lineTo(cx + 12, cy - 42);
      ctx.lineTo(cx + 12, cy - 6);
      ctx.closePath();
      ctx.fill();
    }, '右急彎 慢');

    // --- ROW 0 (cols 4..7): Official 輔2 Single-Chevron Boards + Route-Accurate Gates ---
    const isPing = this.meta.id === 'pinglin';
    drawChevron(4, 0,  1); // 輔2 Right-turn single chevron >
    drawChevron(5, 0, -1); // 輔2 Left-turn single chevron <
    drawGreenDist(6, 0, '台9線 56.5K', '石牌縣界公園', 'SHIPEI · 新北 / 宜蘭縣界');
    if (isPing) {
      drawGreenDist(7, 0, '台9線 37.4K', '坪林老街 · 牌樓', 'PINGLIN · 往新店台北方向');
    } else {
      drawGreenDist(7, 0, '台9線 56.5K', '新北市 坪林區', 'PINGLIN · 往坪林新店方向');
    }

    // --- ROW 1 (cols 0..3): Official 限5, 警52 (Red Triangle!), 禁22, 遵29 (Blue Circle!) ---
    // (0,1) 限5 最高速限 40
    drawRegCircle(0, 1, '#ffffff', '#dc2626', (ctx, cx, cy) => {
      ctx.fillStyle = '#0f172a';
      ctx.font = '900 74px system-ui, sans-serif';
      ctx.fillText('40', cx, cy + 4);
    }, '速限 40');

    // (1,1) 警52 測速取締 (Official Taiwan §55-2 Red-Bordered White Triangle + Black Camera Icon + White Sub-Plate!)
    drawWarnTri(1, 1, (ctx, cx, cy) => {
      ctx.fillStyle = '#0f172a';
      // Classic Taiwan 警52 camera body + top viewfinder + lens + tripod stem
      ctx.fillRect(cx - 34, cy - 12, 68, 42);
      ctx.fillRect(cx - 18, cy - 24, 28, 14);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(cx + 2, cy + 9, 14, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#0f172a';
      ctx.beginPath(); ctx.arc(cx + 2, cy + 9, 8, 0, Math.PI * 2); ctx.fill();
      // Small flash dot
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(cx - 26, cy - 6, 10, 7);
    }, '前有測速照相');

    // (2,1) 禁22 禁止超車 (Official White Circle + Red Ring + 45° Slash + Left Red Car / Right Black Car)
    drawRegCircle(2, 1, '#ffffff', '#dc2626', (ctx, cx, cy) => {
      // Left red car silhouette
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(cx - 52, cy - 8, 40, 26);
      ctx.fillRect(cx - 46, cy - 22, 28, 16);
      ctx.fillRect(cx - 48, cy + 16, 10, 10);
      ctx.fillRect(cx - 26, cy + 16, 10, 10);
      // Right black car silhouette
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(cx + 12, cy - 8, 40, 26);
      ctx.fillRect(cx + 18, cy - 22, 28, 16);
      ctx.fillRect(cx + 16, cy + 16, 10, 10);
      ctx.fillRect(cx + 38, cy + 16, 10, 10);
      // Official 45° red prohibition slash (top-left -> bottom-right)
      ctx.strokeStyle = '#dc2626';
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.moveTo(cx - 54, cy - 48);
      ctx.lineTo(cx + 54, cy + 48);
      ctx.stroke();
    }, '禁止超車');

    // (3,1) 遵29 開亮頭燈 (Official Taiwan §78 Blue Circle + White Headlight & Beams + White Sub-Plate!)
    drawRegCircle(3, 1, '#1d4ed8', '#ffffff', (ctx, cx, cy) => {
      ctx.fillStyle = '#ffffff';
      // Headlight dome (left)
      ctx.beginPath();
      ctx.arc(cx - 6, cy, 28, Math.PI * 0.5, Math.PI * 1.5);
      ctx.closePath();
      ctx.fill();
      // 4 crisp white light beams pointing right-downward
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      for (const [y0, y1] of [[-22, -14], [-8, 0], [6, 14], [20, 28]]) {
        ctx.beginPath();
        ctx.moveTo(cx + 8, cy + y0);
        ctx.lineTo(cx + 46, cy + y1);
        ctx.stroke();
      }
    }, '請開頭燈');

    // --- ROW 2 & ROW 3 (cols 0..3): Route-Specific Taiwan 台9線 Green Highway Distance Signboards (Forward + Reverse!) ---
    if (isPing) {
      drawGreenDist(0, 2, '台9線 38K', '石牌縣界  18 km', '坪林橋 · 往宜蘭方向');
      drawGreenDist(1, 2, '台9線 43K', '石牌縣界  13 km', '水柳腳茶園 · 北宜八段');
      drawGreenDist(2, 2, '台9線 48K', '石牌縣界   8 km', '碧湖橋 · 連續山道');
      drawGreenDist(3, 2, '台9線 54K', '石牌縣界   2 km', '湖底橋 · 前方縣界公園');
      drawGreenDist(0, 3, '台9線 53K', '坪林市區  15 km', '往坪林 · 新店方向');
      drawGreenDist(1, 3, '台9線 47K', '坪林市區   9 km', '碧湖 · 石𥕢橋路段');
      drawGreenDist(2, 3, '台9線 41K', '坪林市區   3 km', '水柳腳 · 前方下坡');
      drawGreenDist(3, 3, '台9線 終點', '距離終點   1 km', '請依速限行駛 · 準備衝線');
    } else {
      drawGreenDist(0, 2, '台9線 57K', '頭城二城  12 km', '九彎十八拐 · 連續下坡');
      drawGreenDist(1, 2, '台9線 60K', '頭城二城   9 km', '九彎上段 · 減速慢行');
      drawGreenDist(2, 2, '台9線 63K', '頭城二城   6 km', '跑馬古道 · 蘭陽全景');
      drawGreenDist(3, 2, '台9線 67K', '頭城二城   2 km', '九彎下段 · 即將進頭城');
      drawGreenDist(0, 3, '台9線 67K', '石牌縣界  11 km', '往坪林 · 九彎十八拐上坡');
      drawGreenDist(1, 3, '台9線 63K', '石牌縣界   7 km', '跑馬古道 · 連續髮夾彎');
      drawGreenDist(2, 3, '台9線 59K', '石牌縣界   3 km', '九彎上段 · 往金面大觀');
      drawGreenDist(3, 3, '台9線 終點', '距離終點   1 km', '請依速限行駛 · 準備衝線');
    }

    // --- ROW 4 (cols 0..3): Overhead Welcome Gate + Average Speed Gantry + Asphalt Pavement Stencils ---
    if (isPing) {
      drawGreenDist(0, 4, '台9線 37.4K', '新北市 坪林區', 'PINGLIN · 往石牌縣界 19km');
    } else {
      drawGreenDist(0, 4, '台9線 56.5K', '宜蘭縣 頭城鎮', 'TOUCHENG · 九彎十八拐 13km');
    }
    drawGreenDist(1, 4, '區間測速', '平均速率執法 速限40', '請依速限行駛 · 違規自動拍照', '#0f3b68');

    inWideCell(2, 4, () => {
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillStyle = 'rgba(255, 255, 255, 0.96)';
      c.strokeStyle = 'rgba(255, 255, 255, 0.96)';
      c.lineWidth = 4;
      c.font = '900 100px "Noto Sans TC", "PingFang TC", system-ui, sans-serif';
      c.fillText('慢', 128, 66);
      c.strokeText('慢', 128, 66);
    });

    inWideCell(3, 4, () => {
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillStyle = 'rgba(255, 255, 255, 0.95)';
      c.font = '900 76px system-ui, sans-serif';
      c.fillText('40', 128, 48);
      c.font = '900 32px "Noto Sans TC", system-ui, sans-serif';
      c.fillText('速 限', 128, 102);
    });

    // --- (6,7) 警2 左彎 + (7,7) 警5 險升坡 (Directional Left-Turn & Uphill official warning triangles!) ---
    drawWarnTri(6, 7, (ctx, cx, cy) => {
      ctx.strokeStyle = '#0f172a'; ctx.lineWidth = 15; ctx.lineCap = 'butt'; ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(cx + 18, cy + 36);
      ctx.lineTo(cx + 18, cy - 4);
      ctx.quadraticCurveTo(cx + 18, cy - 24, cx - 6, cy - 24);
      ctx.lineTo(cx - 18, cy - 24);
      ctx.stroke();
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.moveTo(cx - 38, cy - 24);
      ctx.lineTo(cx - 12, cy - 42);
      ctx.lineTo(cx - 12, cy - 6);
      ctx.closePath();
      ctx.fill();
    }, '左急彎 慢');

    drawWarnTri(7, 7, (ctx, cx, cy) => {
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.moveTo(cx - 52, cy + 36);
      ctx.lineTo(cx + 50, cy + 36);
      ctx.lineTo(cx + 50, cy - 8);
      ctx.closePath();
      ctx.fill();
      ctx.font = '900 32px system-ui, sans-serif';
      ctx.fillText('8%', cx - 14, cy - 12);
    }, '險升坡 8%');

    // --- 38 DEDICATED SLOTS (cols 4..7 rows 1..4 + rows 5..7 except 6,7 & 7,7): Exact Per-0.5KM 3-Tier 台9線 Mileposts! ---
    const kmSlots = [];
    for (let r = 1; r <= 4; r++) for (let col = 4; col <= 7; col++) kmSlots.push([col, r]);
    for (let r = 5; r <= 6; r++) for (let col = 0; col <= 7; col++) kmSlots.push([col, r]);
    for (let col = 0; col <= 5; col++) kmSlots.push([col, 7]);

    this._kmPosts = [];
    const startKm = this.meta.startKm;
    const endKm = this.meta.endKm;
    const firstHalf = Math.ceil((startKm + 0.1) * 2);
    const lastHalf = Math.floor((endKm - 0.1) * 2);
    const subLabel = isPing ? '北宜公路' : '宜蘭頭城';
    let slotIdx = 0;
    for (let hk = firstHalf; hk <= lastHalf && slotIdx < kmSlots.length; hk++) {
      const km = hk / 2;
      const kmText = Number.isInteger(km) ? `${km}K` : `${km.toFixed(1)}K`;
      const [col, row] = kmSlots[slotIdx++];
      drawKmPost(col, row, kmText, subLabel);
      this._kmPosts.push({ km, s: (km - startKm) * 1000, col, row });
    }

    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }

  _buildRoadSigns(gl) {
    const rf = {};
    const panelInst = []; // 8 floats per sign: wx, wy, wz, yaw, wM, hM, tileCol, tileRow
    const poleInst = [];  // 8 floats per pole (PROP format): wx, wy, wz, yaw, sx, sy, sz, seed

    const addOverheadSign = (s, dOff, dir, wM, hM, tileCol, tileRow, liftY) => {
      if (s < 20 || s > this.lengthM - 20) return;
      this.sampleRoad(s, rf);
      const wx = rf.x + rf.rx * dOff;
      const wy = rf.y + rf.ry * dOff;
      const wz = rf.z + rf.rz * dOff;
      const yaw = Math.atan2(-dir * rf.fx, -dir * rf.fz);
      panelInst.push(wx, wy + liftY, wz, yaw, wM, hM, tileCol, tileRow);
    };

    const addSign = (s, dir, wM, hM, tileCol, tileRow, liftY = 1.65) => {
      if (s < 45 || s > this.lengthM - 45) return;
      this.sampleRoad(s, rf);
      const side = dir > 0 ? 1 : -1;
      const dOff = side * (wM > 1.8 ? 5.65 : 5.20);
      const wx = rf.x + rf.rx * dOff;
      const wy = rf.y + rf.ry * dOff;
      const wz = rf.z + rf.rz * dOff;
      const yaw = Math.atan2(-dir * rf.fx, -dir * rf.fz);
      panelInst.push(wx, wy + liftY, wz, yaw, wM, hM, tileCol, tileRow);
      if (wM > 1.8) {
        const px = Math.cos(yaw) * (wM * 0.34), pz = -Math.sin(yaw) * (wM * 0.34);
        poleInst.push(wx - px, wy, wz - pz, yaw, 1, liftY + hM * 0.48, 1, 0.5);
        poleInst.push(wx + px, wy, wz + pz, yaw, 1, liftY + hM * 0.48, 1, 0.5);
      } else {
        const poleTop = liftY + hM * (hM > 1.25 ? 0.80 : 0.62);
        poleInst.push(wx, wy, wz, yaw, 1, poleTop, 1, 0.5);
      }
    };

    const L = this.lengthM;
    const isPinglin = this.meta.id === 'pinglin';

    // 0) Mount CRISP DOUBLE-SIDED TEXTURED BOARDS onto Start/End Cantilever Gates & ALL 4 Overhead Gantries (ZERO blank backs!)
    const gateDefs = isPinglin
      ? [{ gs: 54, fwdTile: [0, 4], revTile: [7, 0] }, { gs: L - 42, fwdTile: [6, 0], revTile: [6, 0] }]
      : [{ gs: 54, fwdTile: [0, 4], revTile: [7, 0] }];
    for (const gd of gateDefs) {
      // Forward face
      addOverheadSign(gd.gs - 0.16, 2.35,  1, 2.85, 1.32, gd.fwdTile[0], gd.fwdTile[1], 4.74);
      addOverheadSign(gd.gs - 0.16, 4.10,  1, 0.92, 1.12, 0, 1, 4.82); // 限5 速限 40
      addOverheadSign(gd.gs - 0.16, 5.05,  1, 0.92, 1.12, 3, 1, 3.05); // 遵29 請開頭燈 on right mast!
      // Reverse face
      addOverheadSign(gd.gs + 0.16, 2.35, -1, 2.85, 1.32, gd.revTile[0], gd.revTile[1], 4.74);
      addOverheadSign(gd.gs + 0.16, 4.10, -1, 0.92, 1.12, 0, 1, 4.82);
      addOverheadSign(gd.gs + 0.16, 5.05, -1, 0.92, 1.12, 3, 1, 3.05);
    }
    const gantrySpots = [160, Math.round(L * 0.34), Math.round(L * 0.68), L - 95];
    gantrySpots.forEach((gs, gi) => {
      const isFin = gi === gantrySpots.length - 1;
      addOverheadSign(gs - 0.28, 0.0,  1, 4.20, 1.18, isFin ? 3 : 1, isFin ? 3 : 4, 5.68);
      addOverheadSign(gs + 0.28, 0.0, -1, 4.20, 1.18, gi === 0 ? 3 : 1, gi === 0 ? 3 : 4, 5.68);
    });

    // Immediate visible official warning signs right after start (警3 連續彎路 + 警6 險降坡 / 警5 險升坡)
    addSign(92,  1, 1.06, 1.28, 0, 0, 1.48); // 警3 連續彎路
    addSign(132, 1, 1.06, 1.28, isPinglin ? 7 : 1, isPinglin ? 7 : 0, 1.48); // 警5 險升坡 / 警6 險降坡

    // 1) Forward & Reverse Major Green Distance Signboards along the whole highway (every ~2.2-3.0km + 1km final countdown!)
    const fwdDistFracs = [0.025, 0.25, 0.52, 0.78];
    fwdDistFracs.forEach((f, idx) => addSign(Math.max(195, L * f), 1, 2.75, 1.38, idx, 2, 1.85));
    addSign(L - 1095, 1, 2.75, 1.38, 3, 3, 1.85); // 1 KM to finish (forward)!

    const revDistFracs = [0.96, 0.66, 0.34];
    revDistFracs.forEach((f, idx) => addSign(Math.min(L - 140, L * f), -1, 2.75, 1.38, idx, 3, 1.85));
    addSign(1068, -1, 2.75, 1.38, 3, 3, 1.85); // 1 KM to finish (reverse)!

    // 1b) Authentic Textured 3-Tier 台9線 Exact Per-0.5KM Mileposts along BOTH shoulders (BOTH directions!)
    for (const kp of (this._kmPosts || [])) {
      if (kp.s < 65 || kp.s > L - 65) continue;
      addSign(kp.s,  1, 0.88, 1.48, kp.col, kp.row, 1.38);
      addSign(kp.s, -1, 0.88, 1.48, kp.col, kp.row, 1.38);
    }

    // 1c) Official Taiwan §134 Vertical 「輔2」安全方向導引標誌 (45x60cm single chevron > / <) on outer curves along BOTH routes!
    for (let s = 40; s < L - 40; s += 13) {
      this.sampleRoad(s, rf);
      if (Math.abs(rf.k) > 0.012) {
        const side = rf.k > 0 ? -1 : 1; // outer shoulder of curve
        const wx = rf.x + rf.rx * side * 5.25;
        const wy = rf.y + rf.ry * side * 5.25;
        const wz = rf.z + rf.rz * side * 5.25;
        const yawF = Math.atan2(-rf.fx, -rf.fz);
        const yawR = Math.atan2(rf.fx, rf.fz);
        const colF = rf.k > 0 ? 4 : 5; // rf.k > 0 = right turn -> > (4,0); left turn -> < (5,0)
        const colR = rf.k > 0 ? 5 : 4; // reverse direction flips left/right turn!
        poleInst.push(wx, wy, wz, yawF, 1, 1.72, 1, 0.5);
        panelInst.push(wx - rf.fx * 0.01, wy + 1.15, wz - rf.fz * 0.01, yawF, 0.58, 0.78, colF, 0);
        panelInst.push(wx + rf.fx * 0.11, wy + 1.15, wz + rf.fz * 0.11, yawR, 0.58, 0.78, colR, 0);
      }
    }

    // 2) Official Directional Taiwan Warning Triangles before Hairpins (警1 右彎 / 警2 左彎 / 警3 連續彎路)
    for (let i = 0; i < this.hairpins.length; i++) {
      const [, ps, pk] = this.hairpins[i];
      const tight = Math.abs(pk) > 0.022;
      if (i % 2 === 0 || tight) {
        // Forward approach: pk > 0 is right turn (警1: 3,0), pk < 0 is left turn (警2: 6,7)
        const [fCol, fRow] = tight ? (pk > 0 ? [3, 0] : [6, 7]) : [0, 0];
        // Reverse approach flips turn direction!
        const [rCol, rRow] = tight ? (pk > 0 ? [6, 7] : [3, 0]) : [0, 0];
        addSign(ps - 52,  1, 1.06, 1.28, fCol, fRow, 1.48);
        addSign(ps + 52, -1, 1.06, 1.28, rCol, rRow, 1.48);
      }
    }

    // 3) Periodic Official Taiwan Mountain Safety Warnings (警5/警6 險坡, 警46 注意落石, 限5 速限40, 禁22 禁止超車, 遵29 請開頭燈)
    for (let s = 320; s < L - 300; s += 560) {
      this.sampleRoad(s, rf);
      const idx = Math.floor(s / 560);
      if (Math.abs(rf.grade) > 0.045 && idx % 2 === 0) {
        const fwdUp = rf.grade > 0;
        addSign(s,      1, 1.06, 1.28, fwdUp ? 7 : 1, fwdUp ? 7 : 0, 1.48); // 警5 險升坡 / 警6 險降坡
        addSign(s + 90, -1, 1.06, 1.28, fwdUp ? 1 : 7, fwdUp ? 0 : 7, 1.48);
      } else {
        const seq = [
          [2, 0], // 警46 注意落石
          [0, 1], // 限5 速限 40
          [2, 1], // 禁22 禁止超車
          [3, 1], // 遵29 請開頭燈
        ];
        const [tc, tr] = seq[idx % seq.length];
        addSign(s, 1, 1.06, 1.28, tc, tr, 1.48);
        const [tc2, tr2] = seq[(idx + 1) % seq.length];
        addSign(s + 110, -1, 1.06, 1.28, tc2, tr2, 1.48);
      }
    }

    // 4) Official Red-Triangle 警52 「前有測速照相」 signs 185m BEFORE every fixed speed camera (BOTH directions!)
    for (const sc of this.speedCameras) {
      addSign(sc.s - 185,  1, 1.08, 1.32, 1, 1, 1.48);
      addSign(sc.s + 185, -1, 1.08, 1.32, 1, 1, 1.48);
    }

    // 5) Flush World-Aligned Taiwan Asphalt Pavement Stencils: 「慢」 before hairpins + 「速限 40」 before speed cameras & starts!
    const decVerts = []; // 8 floats: pos(3), nrm(3), uv(2)
    const decIdx = [];
    const rfA = {};
    const addAsphaltDecal = (s, dir, tileCol, tileRow, halfW = 1.25, halfLen = 2.40) => {
      if (s < 32 || s > L - 35) return;
      const dLane = dir > 0 ? 2.05 : -2.05;
      const lift = 0.060;
      const lSign = dir > 0 ? 1 : -1;
      const u0 = (tileCol + 0.008) * 0.125, u1 = (tileCol + 0.992) * 0.125;
      const v0 = (tileRow + 0.008) * 0.125, v1 = (tileRow + 0.992) * 0.125;
      const SEGS = 4;
      const base = decVerts.length / 8;
      for (let i = 0; i <= SEGS; i++) {
        const f = i / SEGS; // 0 = back (closer to driver), 1 = front (ahead)
        const si = s + dir * (-halfLen + f * 2 * halfLen);
        this.sampleRoad(si, rfA);
        const vi = v1 + (v0 - v1) * f;
        for (const sideMul of [-1, 1]) {
          const dd = dLane + sideMul * lSign * halfW;
          const ui = sideMul < 0 ? u0 : u1;
          decVerts.push(
            rfA.x + rfA.rx * dd + rfA.ux * lift,
            rfA.y + rfA.ry * dd + rfA.uy * lift,
            rfA.z + rfA.rz * dd + rfA.uz * lift,
            rfA.ux, rfA.uy, rfA.uz,
            ui, vi
          );
        }
      }
      for (let i = 0; i < SEGS; i++) {
        const r0 = base + i * 2;
        const r1 = r0 + 2;
        decIdx.push(r0, r0 + 1, r1 + 1, r0, r1 + 1, r1);
      }
    };

    // Place 「慢」 & 「速限 40」 right near start + before every major hairpin (both directions!)
    addAsphaltDecal(44, 1, 2, 4, 1.25, 2.40);
    addAsphaltDecal(82, 1, 2, 4, 1.25, 2.40);
    addAsphaltDecal(114, 1, 3, 4, 1.25, 2.40);
    for (let i = 0; i < this.hairpins.length; i++) {
      const [, ps] = this.hairpins[i];
      addAsphaltDecal(ps - 38,  1, 2, 4, 1.25, 2.35);
      addAsphaltDecal(ps + 38, -1, 2, 4, 1.25, 2.35);
    }
    // Place 「速限 40」 right on asphalt before every speed camera (both directions!)
    for (const sc of this.speedCameras) {
      addAsphaltDecal(sc.s - 120,  1, 3, 4, 1.25, 2.35);
      addAsphaltDecal(sc.s + 120, -1, 3, 4, 1.25, 2.35);
    }

    // Upload Sign Panel Instanced Quad (unit quad x in [-0.5, 0.5], y in [0, 1], z = 0)
    const quadPos = new Float32Array([
      -0.5, 0.0, 0.0,   0.5, 0.0, 0.0,   0.5, 1.0, 0.0,  -0.5, 1.0, 0.0,
    ]);
    const quadUv = new Float32Array([
      0.0, 1.0,   1.0, 1.0,   1.0, 0.0,   0.0, 0.0,
    ]);
    const quadIdx = new Uint32Array([0, 1, 2, 0, 2, 3]);

    const pVao = gl.createVertexArray();
    gl.bindVertexArray(pVao);
    const pVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, pVbo);
    const vertBuf = new Float32Array(4 * 5);
    for (let i = 0; i < 4; i++) {
      vertBuf[i * 5 + 0] = quadPos[i * 3 + 0];
      vertBuf[i * 5 + 1] = quadPos[i * 3 + 1];
      vertBuf[i * 5 + 2] = quadPos[i * 3 + 2];
      vertBuf[i * 5 + 3] = quadUv[i * 2 + 0];
      vertBuf[i * 5 + 4] = quadUv[i * 2 + 1];
    }
    gl.bufferData(gl.ARRAY_BUFFER, vertBuf, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12);

    const pEbo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, pEbo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, quadIdx, gl.STATIC_DRAW);

    const pIbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, pIbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(panelInst), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, 0);
    gl.vertexAttribDivisor(2, 1);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 32, 16);
    gl.vertexAttribDivisor(3, 1);
    gl.bindVertexArray(null);

    // Upload Asphalt Pavement Stencils Static Mesh (for DECAL_VS + SIGN_FS!)
    const dVao = gl.createVertexArray();
    gl.bindVertexArray(dVao);
    const dVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, dVbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(decVerts), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 32, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 32, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 32, 24);
    const dEbo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, dEbo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(decIdx), gl.STATIC_DRAW);
    gl.bindVertexArray(null);

    // Upload Galvanized Steel Signpost Instanced Mesh (compatible with PROP_VS/PROP_FS!)
    const polePos = [], poleNrm = [], poleCol = [], poleIdx = [];
    const addBox = (cx, cy, cz, sx, sy, sz, r, g, b) => {
      const faces = [
        { n: [0,0,1],  v: [[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]] },
        { n: [0,0,-1], v: [[1,-1,-1],[-1,-1,-1],[-1,1,-1],[1,1,-1]] },
        { n: [1,0,0],  v: [[1,-1,1],[1,-1,-1],[1,1,-1],[1,1,1]] },
        { n: [-1,0,0], v: [[-1,-1,-1],[-1,-1,1],[-1,1,1],[-1,1,-1]] },
        { n: [0,1,0],  v: [[-1,1,1],[1,1,1],[1,1,-1],[-1,1,-1]] },
      ];
      for (const f of faces) {
        const base = polePos.length / 3;
        for (const [vx, vy, vz] of f.v) {
          polePos.push(cx + vx * sx, cy + vy * sy, cz + vz * sz);
          poleNrm.push(f.n[0], f.n[1], f.n[2]);
          poleCol.push(r, g, b, 0);
        }
        poleIdx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    };
    addBox(0, 0.5, -0.05, 0.048, 0.5, 0.048, 0.58, 0.60, 0.63);
    const nv = polePos.length / 3;
    const pv = new Float32Array(nv * 10);
    for (let i = 0; i < nv; i++) {
      pv[i * 10 + 0] = polePos[i * 3 + 0]; pv[i * 10 + 1] = polePos[i * 3 + 1]; pv[i * 10 + 2] = polePos[i * 3 + 2];
      pv[i * 10 + 3] = poleNrm[i * 3 + 0]; pv[i * 10 + 4] = poleNrm[i * 3 + 1]; pv[i * 10 + 5] = poleNrm[i * 3 + 2];
      pv[i * 10 + 6] = poleCol[i * 4 + 0]; pv[i * 10 + 7] = poleCol[i * 4 + 1]; pv[i * 10 + 8] = poleCol[i * 4 + 2]; pv[i * 10 + 9] = 0;
    }
    const sVao = gl.createVertexArray();
    gl.bindVertexArray(sVao);
    const sVbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, sVbo);
    gl.bufferData(gl.ARRAY_BUFFER, pv, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 40, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 40, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 40, 24);
    const sEbo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, sEbo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(poleIdx), gl.STATIC_DRAW);
    const sIbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, sIbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(poleInst), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 32, 0); gl.vertexAttribDivisor(3, 1);
    gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 32, 16); gl.vertexAttribDivisor(4, 1);
    gl.bindVertexArray(null);

    return {
      panels: { vao: pVao, vbo: pVbo, ebo: pEbo, ibo: pIbo, idxCount: 6, instCount: panelInst.length / 8 },
      poles:  { vao: sVao, vbo: sVbo, ebo: sEbo, ibo: sIbo, idxCount: poleIdx.length, instCount: poleInst.length / 8 },
      decals: { vao: dVao, vbo: dVbo, ebo: dEbo, count: decIdx.length },
    };
  }
}
