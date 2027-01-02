// Main pure WebGL 2 engine loop, HDR post-processing, responsive portrait/landscape camera,
// pro two-thumb analog touch steering + auto-gas, and minimalist JDM Touge HUD.

import { Program, makeTarget, freeTarget, makeShadowTarget, makeEnvCube, ENV_CUBE_FACES, perspective, ortho, lookAt, mul4 } from './glx.js?v=20270102v35';
import {
  SKY_VS, SKY_FS, OCEAN_VS, OCEAN_FS, TERRAIN_VS, TERRAIN_FS,
  ROAD_VS, ROAD_FS, PROP_VS, PROP_FS, BUILDING_VS, BUILDING_FS, LEAF_VS, LEAF_FS, CAR_VS, CAR_FS,
  SIGN_VS, DECAL_VS, SIGN_FS, DECAL_FS, COCKPIT_VS, COCKPIT_FS, WINDSHIELD_VS, WINDSHIELD_FS,
  SHADOW_STATIC_VS, SHADOW_INST_VS, SHADOW_CAR_VS, SHADOW_FS,
  FX_VS, FX_FS, FS_VS, BLOOM_DOWN_FS, POST_FS
} from './shaders.js?v=20270102v36';
import { BEIYI_DATA } from './beiyi_data.js?v=20261230v27';
import { BeiyiWorld } from './road_world.js?v=20270102v35';
import { createVehicleFleet, VEHICLE_SPECS } from './jdm_car.js?v=20270102v37';
import { GlbCarModel } from './glb_car.js?v=20270102v37';
import { JdmPhysics } from './physics.js?v=20270102v35';
import { JdmAudio } from './audio.js?v=20270102v35';
import { buildCockpitMarkup } from './cockpits.js';
import { createCockpitFleet3D } from './cockpit3d.js?v=20270102v35';

function invert4(out, m) {
  const m00=m[0],m01=m[1],m02=m[2],m03=m[3], m10=m[4],m11=m[5],m12=m[6],m13=m[7];
  const m20=m[8],m21=m[9],m22=m[10],m23=m[11], m30=m[12],m31=m[13],m32=m[14],m33=m[15];
  const b00=m00*m11-m01*m10, b01=m00*m12-m02*m10, b02=m00*m13-m03*m10;
  const b03=m01*m12-m02*m11, b04=m01*m13-m03*m11, b05=m02*m13-m03*m12;
  const b06=m20*m31-m21*m30, b07=m20*m32-m22*m30, b08=m20*m33-m23*m30;
  const b09=m21*m32-m22*m31, b10=m21*m33-m23*m31, b11=m22*m33-m23*m32;
  let det = b00*b11 - b01*b10 + b02*b09 + b03*b08 - b04*b07 + b05*b06;
  if (!det) return out;
  det = 1 / det;
  out[0]  = (m11*b11 - m12*b10 + m13*b09) * det;
  out[1]  = (m02*b10 - m01*b11 - m03*b09) * det;
  out[2]  = (m31*b05 - m32*b04 + m33*b03) * det;
  out[3]  = (m22*b04 - m21*b05 - m23*b03) * det;
  out[4]  = (m12*b08 - m10*b11 - m13*b07) * det;
  out[5]  = (m00*b11 - m02*b08 + m03*b07) * det;
  out[6]  = (m32*b02 - m30*b05 - m33*b01) * det;
  out[7]  = (m20*b05 - m22*b02 + m23*b01) * det;
  out[8]  = (m10*b10 - m11*b08 + m13*b06) * det;
  out[9]  = (m01*b08 - m00*b10 - m03*b06) * det;
  out[10] = (m30*b04 - m31*b02 + m33*b00) * det;
  out[11] = (m21*b02 - m20*b04 - m23*b00) * det;
  out[12] = (m11*b07 - m10*b09 - m12*b06) * det;
  out[13] = (m00*b09 - m01*b07 + m02*b06) * det;
  out[14] = (m31*b01 - m30*b03 - m32*b00) * det;
  out[15] = (m20*b03 - m21*b01 + m22*b00) * det;
  return out;
}

const norm3 = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0]/l, v[1]/l, v[2]/l]; };

const TIME_MODES = [
  {
    name: '晨曦日出',
    sunDir: norm3([0.92, 0.165, 0.24]),
    sunCol: [2.55, 1.50, 0.78],
    skyZenith: [0.11, 0.30, 0.68],
    skyHorizon: [0.90, 0.58, 0.38],
    fogCol: [0.64, 0.49, 0.41],
    fogDensity: 0.00011, night: 0.0, wet: 0.32, headlights: 0.45, rain: 0.0,
    exposure: 1.04, bloomK: 0.42, grade: [1.04, 0.24, 0.16], veil: 0.95, veilCol: [1.0, 0.72, 0.42],
  },
  {
    name: '北宜夕陽',
    sunDir: norm3([-0.76, 0.19, 0.62]),
    sunCol: [2.42, 1.38, 0.70],
    skyZenith: [0.13, 0.26, 0.58],
    skyHorizon: [0.86, 0.50, 0.36],
    fogCol: [0.54, 0.42, 0.44],
    fogDensity: 0.00012, night: 0.12, wet: 0.25, headlights: 0.65, rain: 0.0,
    exposure: 1.06, bloomK: 0.46, grade: [1.06, 0.28, 0.22], veil: 1.05, veilCol: [1.0, 0.66, 0.38],
  },
  {
    name: '蘭陽夜景',
    sunDir: norm3([0.55, 0.42, 0.72]),
    sunCol: [0.42, 0.54, 0.82],
    skyZenith: [0.008, 0.015, 0.042],
    skyHorizon: [0.032, 0.046, 0.095],
    fogCol: [0.018, 0.028, 0.055],
    fogDensity: 0.00009, night: 1.0, wet: 0.78, headlights: 1.0, rain: 0.0,
    exposure: 1.24, bloomK: 0.72, grade: [1.08, 0.22, -0.14], veil: 0.0, veilCol: [0.55, 0.75, 1.0],
  },
  {
    name: '山嵐濃霧',
    sunDir: norm3([0.65, 0.38, 0.35]),
    sunCol: [1.55, 1.48, 1.35],
    skyZenith: [0.34, 0.44, 0.54],
    skyHorizon: [0.64, 0.68, 0.72],
    fogCol: [0.55, 0.60, 0.64],
    fogDensity: 0.00058, night: 0.15, wet: 0.92, headlights: 0.95, rain: 0.0,
    exposure: 1.05, bloomK: 0.38, grade: [0.92, 0.18, -0.08], veil: 0.35, veilCol: [0.88, 0.92, 0.96],
  },
  {
    name: '實景日間',
    sunDir: norm3([0.66, 0.48, 0.58]),
    sunCol: [2.65, 2.38, 1.98],
    skyZenith: [0.10, 0.34, 0.78],
    skyHorizon: [0.70, 0.80, 0.90],
    fogCol: [0.64, 0.72, 0.80],
    fogDensity: 0.00008, night: 0.0, wet: 0.08, headlights: 0.05, rain: 0.0,
    exposure: 1.04, bloomK: 0.28, grade: [1.02, 0.19, 0.02], veil: 0.52, veilCol: [1.0, 0.94, 0.82],
  },
  {
    name: '北宜雨天',
    sunDir: norm3([0.45, 0.55, 0.35]),
    sunCol: [1.05, 1.12, 1.24],
    skyZenith: [0.14, 0.19, 0.27],
    skyHorizon: [0.34, 0.40, 0.47],
    fogCol: [0.30, 0.36, 0.42],
    fogDensity: 0.00038, night: 0.28, wet: 1.0, headlights: 0.95, rain: 1.0,
    exposure: 1.08, bloomK: 0.44, grade: [0.94, 0.20, -0.14], veil: 0.10, veilCol: [0.74, 0.82, 0.92],
  },
];

const JDM_PAINTS = [
  { name: '灣岸藍', main: [0.015, 0.105, 0.48], accent: [0.015, 0.105, 0.48] },
  { name: '熊貓白', main: [0.86, 0.87, 0.85], accent: [0.03, 0.03, 0.035] },
  { name: '日落黃', main: [0.92, 0.64, 0.03], accent: [0.92, 0.64, 0.03] },
  { name: '冠軍白', main: [0.88, 0.87, 0.82], accent: [0.88, 0.87, 0.82] },
  { name: '赤紅',   main: [0.70, 0.04, 0.04], accent: [0.70, 0.04, 0.04] },
];

let SECTORS = [
  { label: '56.5K 石牌縣界', s: 24 },
  { label: '59.0K 九彎上段', s: 2500 },
  { label: '62.0K 跑馬全景', s: 5500 },
  { label: '65.0K 九彎髮夾', s: 8500 },
  { label: '68.5K 頭城入口', s: 11850 },
];

export async function bootBeiyiGame() {
  const elLoadScreen = document.getElementById('loading-screen');
  const elLdFill  = document.getElementById('ld-fill');
  const elLdStage = document.getElementById('ld-stage');
  const elLdPct   = document.getElementById('ld-pct');
  const setLoadProgress = (pct, msg) => {
    if (elLdFill) elLdFill.style.width = `${pct}%`;
    if (elLdStage) elLdStage.textContent = msg;
    if (elLdPct) elLdPct.textContent = `${pct}%`;
  };
  setLoadProgress(18, '初始化 WebGL 2 渲染管線與著色器...');

  const isMobileGpu = /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent || '') || (window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
  const canvas = document.getElementById('gl-canvas');
  const tryGetGL = () => (
    canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, powerPreference: isMobileGpu ? 'default' : 'high-performance' })
    || canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false })
    || canvas.getContext('webgl2')
  );
  let gl = tryGetGL();
  for (let retry = 0; !gl && retry < 3; retry++) {
    setLoadProgress(18 + retry * 3, `等待瀏覽器釋放 GPU 資源 (${retry + 1}/3)...`);
    await new Promise(r => setTimeout(r, 300 + retry * 350));
    gl = tryGetGL();
  }
  if (!gl) {
    const eb = document.getElementById('err-banner');
    eb.innerHTML = 'WebGL 2 暫時無法啟動（手機分頁過多或 GPU 重啟中）。<br><button type="button" onclick="location.reload()" style="margin-top:10px;padding:7px 16px;border-radius:3px;border:1px solid rgba(255,255,255,0.45);background:rgba(255,255,255,0.14);color:#fff;font-weight:800;cursor:pointer;">↺ 重新載入</button>';
    eb.style.display = 'block';
    eb.style.pointerEvents = 'auto';
    elLoadScreen?.classList.add('fade-out');
    return;
  }

  // Release GPU context cleanly on page unload so Android Chrome reloads never exhaust the WebGL context pool!
  const loseExt = gl.getExtension('WEBGL_lose_context');
  window.addEventListener('pagehide', (e) => {
    if (!e.persisted && loseExt) {
      try { loseExt.loseContext(); } catch {}
    }
  });
  let contextLost = false;
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    contextLost = true;
    const eb = document.getElementById('err-banner');
    if (eb) {
      eb.innerHTML = 'GPU 畫面暫時中斷，正在嘗試恢復…<br><button type="button" onclick="location.reload()" style="margin-top:8px;padding:6px 14px;border-radius:3px;border:1px solid rgba(255,255,255,0.45);background:rgba(255,255,255,0.14);color:#fff;font-weight:800;cursor:pointer;">↺ 立即重載</button>';
      eb.style.display = 'block';
      eb.style.pointerEvents = 'auto';
    }
  });
  canvas.addEventListener('webglcontextrestored', () => {
    location.reload();
  });

  const hasFloat = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
  let useHDR = hasFloat;
  if (useHDR) {
    const testT = makeTarget(gl, 8, 8, true, true);
    if (!testT.ok) useHDR = false;
    freeTarget(gl, testT);
  }

  const P = {
    sky:      new Program(gl, SKY_VS, SKY_FS, 'sky'),
    ocean:    new Program(gl, OCEAN_VS, OCEAN_FS, 'ocean'),
    terrain:  new Program(gl, TERRAIN_VS, TERRAIN_FS, 'terrain'),
    road:     new Program(gl, ROAD_VS, ROAD_FS, 'road'),
    prop:     new Program(gl, PROP_VS, PROP_FS, 'prop'),
    building: new Program(gl, BUILDING_VS, BUILDING_FS, 'building'),
    leaf:     new Program(gl, LEAF_VS, LEAF_FS, 'leaf'),
    sign:     new Program(gl, SIGN_VS, SIGN_FS, 'sign'),
    decal:    new Program(gl, DECAL_VS, DECAL_FS, 'decal'),
    cockpit:    new Program(gl, COCKPIT_VS, COCKPIT_FS, 'cockpit'),
    windshield: new Program(gl, WINDSHIELD_VS, WINDSHIELD_FS, 'windshield'),
    car:        new Program(gl, CAR_VS, CAR_FS, 'car'),
    shStatic: new Program(gl, SHADOW_STATIC_VS, SHADOW_FS, 'sh-static'),
    shInst:   new Program(gl, SHADOW_INST_VS, SHADOW_FS, 'sh-inst'),
    shCar:    new Program(gl, SHADOW_CAR_VS, SHADOW_FS, 'sh-car'),
    fx:       new Program(gl, FX_VS, FX_FS, 'fx'),
    down:     new Program(gl, FS_VS, BLOOM_DOWN_FS, 'bloom-down'),
    post:     new Program(gl, FS_VS, POST_FS, 'post'),
  };
  const tShadow = makeShadowTarget(gl, isMobileGpu ? 768 : 1024);
  const tMirror = makeTarget(gl, isMobileGpu ? 384 : 512, isMobileGpu ? 128 : 160, useHDR, true);
  const tRoadMirror = makeTarget(gl, isMobileGpu ? 288 : 384, isMobileGpu ? 162 : 216, useHDR, true);
  const tEnvCube = makeEnvCube(gl, isMobileGpu ? 128 : 256, useHDR);

  setLoadProgress(54, '載入台9線 1:1 地形與 NLSC 國土圖資...');
  const routeCache = { shipei: BEIYI_DATA };
  let activeRouteId = 'shipei';
  let routeSwitching = false;
  let world = new BeiyiWorld(BEIYI_DATA);
  let gpu = world.buildGPU(gl, () => { sceneDirty = true; });
  setLoadProgress(82, '建置 7 款 3D 車輛、座艙與雙向車流...');
  const fleet = createVehicleFleet(gl);
  const heroGlb = new GlbCarModel(gl);
  const glbUrl = VEHICLE_SPECS[0]?.glbUrl;
  let glbPending = !!(glbUrl && !window.__BEIYI_STANDALONE__ && window.location.protocol !== 'file:');
  const glbWaitStart = performance.now();
  if (glbPending) {
    heroGlb.load(glbUrl, (p) => {
      if (gamePhase === 'loading') {
        setLoadProgress(92 + Math.round(p * 7), `載入 Nissan GT-R R35 1:1 車模 (${Math.round(p * 100)}%)...`);
      }
    }).then(() => {
      fleet[0].glb = heroGlb;
      glbPending = false;
      sceneDirty = true;
    }).catch((err) => {
      glbPending = false;
      console.warn('Nissan GT-R R35 GLB unavailable, using procedural mesh:', err?.message || err);
    });
  }
  const cockpit3D = createCockpitFleet3D(gl);
  let vehicleIdx = 0;
  const phys = new JdmPhysics(world, VEHICLE_SPECS[0]);
  const audio = new JdmAudio();

  const MAX_FX = 260;
  const fxData = new Float32Array(MAX_FX * 8);
  const fxVao = gl.createVertexArray();
  gl.bindVertexArray(fxVao);
  const fxBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, fxBuf);
  gl.bufferData(gl.ARRAY_BUFFER, fxData.byteLength, gl.DYNAMIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 32, 0);
  gl.vertexAttribDivisor(0, 1);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 16);
  gl.vertexAttribDivisor(1, 1);
  gl.bindVertexArray(null);
  const emptyVao = gl.createVertexArray();

  const elStage = document.getElementById('app-stage');
  const rainCanvas = document.getElementById('rain-canvas');
  const rainCtx = rainCanvas ? rainCanvas.getContext('2d') : null;
  const elCockpit = document.getElementById('cockpit-ui');
  let elFpWheel = null, elFpMoto = null, elFpSpd = null, elFpGear = null, elFpRpm = null, elFpThrottleHand = null;
  let builtCockpitId = '';
  function rebuildCockpit(vId) {
    if (!elCockpit || builtCockpitId === vId) return;
    builtCockpitId = vId;
    elCockpit.innerHTML = buildCockpitMarkup(vId);
    elFpWheel = elCockpit.querySelector('#fp-wheel-wrap');
    elFpMoto  = elCockpit.querySelector('#fp-moto-wrap');
    elFpSpd   = elCockpit.querySelector('#fp-spd-txt');
    elFpGear  = elCockpit.querySelector('#fp-gear-txt');
    elFpRpm   = elCockpit.querySelector('#fp-rpm-fill');
    elFpThrottleHand = elCockpit.querySelector('#fp-throttle-hand');
  }
  rebuildCockpit(VEHICLE_SPECS[0].id);
  const elFlashFx = document.getElementById('flash-fx');
  const elRadar   = document.getElementById('hud-radar');
  let forceLandscape = false;
  let isForcedRot = false;

  // ===== REALISTIC WINDSHIELD / HELMET-VISOR RAIN, WIPERS & DYNAMIC WEATHER ENGINE (v27.0) =====
  let wiperMode = 0; // 0=OFF, 1=INT, 2=LO, 3=HI (auto-starts on LO in rain; user can toggle anytime!)
  let wiperPhase = 0; // 0..1 sweep position (0=parked, 1=full sweep)
  let wiperDir = 1;
  let wiperWait = 0;
  let visorWipeAnim = 0; // 0..1 motorcycle glove visor wipe animation
  let hornHeldKey = false;
  let hornHeldBtn = false;
  let wxTime = Math.random() * 100;
  let dynRain = 0.65;      // 0.22 (毛毛雨) .. 1.0 (豪雨)
  let dynFogDensity = 0.00011;
  let dynFogLabel = '';
  let dynRainLabel = '';
  let lastWindshieldPoly = null; // projected 2D screen-space [tl, tr, br, bl] for exact glass clipping!

  const RAIN_STREAKS = [];
  for (let i = 0; i < 150; i++) {
    const layer = i < 45 ? 0 : (i < 110 ? 1 : 2); // 0=far misty, 1=mid varied, 2=near fast camera drops
    RAIN_STREAKS.push({
      x: Math.random(), y: Math.random(),
      layer,
      len: (layer === 0 ? 9 : layer === 1 ? 16 : 28) + Math.random() * (layer === 2 ? 26 : 16),
      w: layer === 0 ? 0.65 : (layer === 1 ? (0.85 + Math.random() * 0.5) : (1.15 + Math.random() * 0.85)),
      spd: (layer === 0 ? 0.68 : layer === 1 ? 1.12 : 1.75) + Math.random() * 0.55,
      a: (layer === 0 ? 0.08 : layer === 1 ? 0.14 : 0.22) + Math.random() * 0.18,
      angJitter: (Math.random() - 0.5) * 0.11,
      phase: Math.random() * 6.28,
    });
  }
  const GLASS_DROPS = [];
  for (let i = 0; i < 230; i++) {
    GLASS_DROPS.push({
      x: Math.random(), y: Math.random(),
      r: 1.2 + Math.random() * 3.4,
      vy: 0, vx: 0,
      stuck: Math.random() < 0.68,
      age: Math.random() * 6,
      splash: 0, // >0 briefly on fresh droplet impact for realistic splash micro-ring!
      wobble: Math.random() * 6.28,
      alpha: 0.42 + Math.random() * 0.48,
      trailLen: 0,
      hist: [], // recent [x, y] points for organic non-straight meandering rivulet trail!
    });
  }

  function stepDynamicWeather(dt, tm) {
    wxTime += dt;
    // 1) Organic random rain intensity waves (light drizzle <-> steady rain <-> heavy mountain downpour!)
    if ((tm.rain || 0) > 0.05) {
      const wave = 0.52
        + 0.28 * Math.sin(wxTime * 0.17 + 0.8)
        + 0.16 * Math.sin(wxTime * 0.41 + 2.1)
        + 0.10 * Math.cos(wxTime * 0.073);
      dynRain = Math.max(0.20, Math.min(1.0, wave));
      dynRainLabel = dynRain > 0.78 ? '豪雨' : (dynRain > 0.48 ? '中雨' : '毛毛雨');
    } else {
      dynRain = 0;
      dynRainLabel = '';
    }

    // 2) Authentic Beiyi Mountain Fog Banks (heavy pulsing fog in Fog/Rain + drifting high-altitude mountain mist!)
    const alt = phys.pos[1] || 0;
    const ridgeFactor = Math.max(0, Math.min(1, (alt - 340) / 180));
    const fogWave = 0.5 + 0.5 * Math.sin(wxTime * 0.11 + 1.3) * Math.cos(wxTime * 0.047 + 0.4);
    let targetFog = tm.fogDensity;
    if (timeIdx === 3) {
      // 山嵐濃霧: dense pulsing white-out fog banks!
      targetFog = 0.00052 + fogWave * 0.00088;
    } else if (timeIdx === 5) {
      // 北宜雨天: heavy rain brings low mountain cloud & mist
      targetFog = 0.00032 + dynRain * 0.00042 + fogWave * 0.00024;
    } else if (ridgeFactor > 0.15) {
      // Random drifting Beiyi mountain mist near Shipei County Line & upper ridge!
      const mistPatch = Math.max(0, Math.sin(wxTime * 0.095 + phys.s * 0.0008) - 0.35) / 0.65;
      targetFog = tm.fogDensity + ridgeFactor * mistPatch * 0.00048;
    }
    dynFogDensity += (targetFog - dynFogDensity) * Math.min(1, dt * 1.4);
    dynFogLabel = dynFogDensity > 0.00072 ? '濃霧' : (dynFogDensity > 0.00036 ? '山嵐薄霧' : '');
  }

  let wiperAutoForRain = false;
  function stepWipers(dt, rainLevel, isMoto) {
    if (visorWipeAnim > 0) {
      visorWipeAnim = Math.max(0, visorWipeAnim - dt * 1.85);
    }
    if (isMoto) return;
    if (rainLevel > 0.08 && !wiperAutoForRain) {
      wiperAutoForRain = true;
      if (wiperMode === 0) wiperMode = 2;
    } else if (rainLevel <= 0.02 && wiperAutoForRain) {
      wiperAutoForRain = false;
      wiperMode = 0;
    }
    if (wiperMode === 0) {
      // Smoothly return blades to parked position
      if (wiperPhase > 0.001) wiperPhase = Math.max(0, wiperPhase - dt * 2.2);
      wiperDir = 1;
      return;
    }
    if (wiperMode === 1 && wiperWait > 0) {
      wiperWait -= dt;
      return;
    }
    const spd = wiperMode === 3 ? 2.85 : (wiperMode === 2 ? 1.85 : 1.55);
    const prevPhase = wiperPhase;
    wiperPhase += wiperDir * dt * spd;
    if (wiperPhase >= 1.0) {
      wiperPhase = 1.0;
      wiperDir = -1;
      if (gamePhase === 'playing') audio.playWiperSwish(Math.min(1, rainLevel));
    } else if (wiperPhase <= 0.0) {
      wiperPhase = 0.0;
      wiperDir = 1;
      if (wiperMode === 1) wiperWait = 2.1; // intermittent pause
      if (prevPhase > 0.05 && gamePhase === 'playing') audio.playWiperSwish(Math.min(1, rainLevel));
    }
  }

  function drawGlassBead(ctx, x, y, r, alpha, trailLen, vx, vy, hist, splash = 0) {
    // 0) Brief impact splash micro-ring when a raindrop first hits glass
    if (splash > 0.05) {
      const sr = r * (1.2 + (1 - splash) * 2.1);
      ctx.strokeStyle = `rgba(225,242,255,${(splash * alpha * 0.42).toFixed(2)})`;
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.arc(x, y, sr, 0, Math.PI * 2);
      ctx.stroke();
    }
    // 1) Organic meandering glistening water rivulet trail behind sliding droplet!
    if (hist && hist.length >= 2) {
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (let k = 1; k < hist.length; k++) {
        const frac = k / hist.length;
        ctx.strokeStyle = `rgba(210,232,252,${(alpha * 0.34 * frac).toFixed(2)})`;
        ctx.lineWidth = Math.max(0.75, r * (0.28 + 0.34 * frac));
        ctx.beginPath();
        ctx.moveTo(hist[k - 1][0], hist[k - 1][1]);
        ctx.lineTo(hist[k][0], hist[k][1]);
        ctx.stroke();
      }
    } else if (trailLen > 2.5) {
      const sp = Math.hypot(vx, vy) || 1;
      const tx = x - (vx / sp) * trailLen;
      const ty = y - (vy / sp) * trailLen;
      const tg = ctx.createLinearGradient(x, y, tx, ty);
      tg.addColorStop(0, `rgba(215,235,255,${(alpha * 0.40).toFixed(2)})`);
      tg.addColorStop(1, 'rgba(215,235,255,0)');
      ctx.strokeStyle = tg;
      ctx.lineWidth = Math.max(0.9, r * 0.54);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(tx, ty);
      ctx.stroke();
    }
    // 2) Optical convex lens refraction: inverted sky-bright lower crescent + dark upper rim + crisp specular pinpoint!
    const stretch = 1.0 + Math.min(0.42, trailLen * 0.014);
    const rot = Math.hypot(vx, vy) > 12 ? Math.atan2(vy, vx) - Math.PI * 0.5 : 0;
    ctx.save();
    ctx.translate(x, y);
    if (rot) ctx.rotate(rot);
    // Subtle outer dark refraction shadow rim
    ctx.beginPath();
    ctx.ellipse(0, r * 0.10, r * 0.96, r * stretch * 1.04, 0, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(12,24,38,${(alpha * 0.28).toFixed(2)})`;
    ctx.fill();
    // Main optical lens body (inverted sky light focused in bottom half of bead, just like real glass!)
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.88, r * stretch, 0, 0, Math.PI * 2);
    const rg = ctx.createRadialGradient(0, r * 0.34, r * 0.08, 0, 0, r * 1.12);
    rg.addColorStop(0.0, `rgba(235,248,255,${(alpha * 0.72).toFixed(2)})`);
    rg.addColorStop(0.48, `rgba(155,190,224,${(alpha * 0.22).toFixed(2)})`);
    rg.addColorStop(0.84, `rgba(24,42,64,${(alpha * 0.44).toFixed(2)})`);
    rg.addColorStop(1.0, `rgba(205,228,250,${(alpha * 0.24).toFixed(2)})`);
    ctx.fillStyle = rg;
    ctx.fill();
    // Crisp top-left external sky reflection highlight
    ctx.fillStyle = `rgba(255,255,255,${Math.min(0.92, alpha * 1.02).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(-r * 0.28, -r * 0.32, Math.max(0.6, r * 0.24), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawRain(dt, rainLevel, isFirstPerson, isMoto) {
    if (!rainCanvas || !rainCtx) return;
    const showHelmetFrame = isFirstPerson && isMoto && gamePhase === 'playing';
    // Enclosed car/SUV/truck 1st-person now renders true 3D curved GPU windshield + 3D GPU wipers (Strada cockpit-weather.js)!
    // Keep 2D rain-canvas strictly for motorcycle/scooter helmet visor + gloved wipe and exterior 3D rain streaks!
    if ((isFirstPerson && !isMoto) || photoMode || (rainLevel <= 0.02 && !showHelmetFrame)) {
      if (rainCanvas.style.display !== 'none') rainCanvas.style.display = 'none';
      return;
    }
    if (rainCanvas.style.display !== 'block') rainCanvas.style.display = 'block';
    const w = rainCanvas.width, h = rainCanvas.height;
    rainCtx.clearRect(0, 0, w, h);
    const speedKmh = Math.abs(phys.v) * 3.6;

    // ===== MODE A: LEGACY 2D FALLBACK (DISABLED WHEN 3D GPU WINDSHIELD ACTIVE) =====
    if (false && isFirstPerson && !isMoto && lastWindshieldPoly) {
      const [tl, tr, br, bl] = lastWindshieldPoly;
      rainCtx.save();
      rainCtx.beginPath();
      rainCtx.moveTo(tl[0], tl[1]);
      rainCtx.lineTo(tr[0], tr[1]);
      rainCtx.lineTo(br[0], br[1]);
      rainCtx.lineTo(bl[0], bl[1]);
      rainCtx.closePath();
      rainCtx.clip();

      const minX = Math.min(tl[0], bl[0]), maxX = Math.max(tr[0], br[0]);
      const minY = Math.min(tl[1], tr[1]), maxY = Math.max(bl[1], br[1]);
      const gw = Math.max(60, maxX - minX), gh = Math.max(40, maxY - minY);

      // Wet windshield mist sheen & corner moisture film
      if (rainLevel > 0.02) {
        const mistA = (0.045 + rainLevel * 0.085) * (wiperMode === 0 ? 1.50 : 0.80);
        const mg = rainCtx.createLinearGradient(0, minY, 0, maxY);
        mg.addColorStop(0, `rgba(175,205,236,${(mistA * 1.25).toFixed(3)})`);
        mg.addColorStop(0.55, `rgba(145,176,210,${(mistA * 0.42).toFixed(3)})`);
        mg.addColorStop(1, `rgba(185,212,242,${(mistA * 1.30).toFixed(3)})`);
        rainCtx.fillStyle = mg;
        rainCtx.fillRect(minX, minY, gw, gh);
      }

      // Compute twin wiper pivots along bottom cowl edge (mirrors with LHD/RHD!)
      const dSide = seatCfg.driveSide || 1;
      const p1t = dSide > 0 ? 0.24 : 0.76;
      const p2t = dSide > 0 ? 0.68 : 0.32;
      const piv1 = [bl[0] + (br[0] - bl[0]) * p1t, bl[1] + (br[1] - bl[1]) * p1t + 6];
      const piv2 = [bl[0] + (br[0] - bl[0]) * p2t, bl[1] + (br[1] - bl[1]) * p2t + 6];
      const bladeLen = Math.min(gw * 0.46, gh * 0.92);
      const startAng = dSide > 0 ? (-Math.PI * 0.06) : (-Math.PI * 0.94);
      const sweepSpan = dSide > 0 ? (-Math.PI * 0.72) : (Math.PI * 0.72);
      const curAng = startAng + sweepSpan * wiperPhase;
      const wipeActive = wiperMode > 0 || wiperPhase > 0.01;

      // Update & draw refractive coalescing water beads strictly on windshield glass
      const activeCount = Math.floor(GLASS_DROPS.length * Math.min(1, 0.24 + rainLevel * 0.86));
      for (let i = 0; i < activeCount; i++) {
        const d = GLASS_DROPS[i];
        d.age += dt;
        d.splash = Math.max(0, d.splash - dt * 4.5);
        const px = minX + d.x * gw;
        const py = minY + d.y * gh;

        // Physically clear droplets swept by either wiper blade!
        if (wipeActive) {
          let wiped = false;
          for (const pv of [piv1, piv2]) {
            const dx = px - pv[0], dy = py - pv[1];
            const dist = Math.hypot(dx, dy);
            if (dist < bladeLen * 1.03 && dist > bladeLen * 0.14) {
              const ang = Math.atan2(dy, dx);
              if (Math.abs(ang - curAng) < 0.16) { wiped = true; break; }
            }
          }
          if (wiped) {
            d.x = Math.random(); d.y = Math.random();
            d.r = 1.2 + Math.random() * 2.5 * (0.55 + rainLevel * 0.65);
            d.vy = 0; d.vx = 0; d.trailLen = 0; d.stuck = true; d.age = 0; d.splash = 0.85; d.hist.length = 0;
            continue;
          }
        }

        if (rainLevel > 0.02) {
          d.r = Math.min(5.6, d.r + dt * (0.16 + rainLevel * 0.44));
          if (d.stuck && (d.r > 2.9 || speedKmh > 52 || Math.random() < dt * (0.16 + rainLevel * 0.36))) {
            d.stuck = false;
          }
          if (!d.stuck) {
            // Surface-tension jittery meandering path + highway airflow + lateral cornering G-force!
            const aeroUp = Math.max(0, (speedKmh - 36) / 82);
            const jitterX = Math.sin(wxTime * 7.5 + d.wobble + d.y * 28.0) * 0.048;
            const targetVy = (0.15 + d.r * 0.058) - aeroUp * 0.62;
            const targetVx = (-phys.steer * 0.18) + (d.x - 0.5) * aeroUp * 0.24 + jitterX;
            d.vy += (targetVy - d.vy) * Math.min(1, dt * 4.8);
            d.vx += (targetVx - d.vx) * Math.min(1, dt * 4.8);
            d.y += d.vy * dt;
            d.x += d.vx * dt;
            const npx = minX + d.x * gw, npy = minY + d.y * gh;
            d.hist.push([npx, npy]);
            if (d.hist.length > 9) d.hist.shift();
            d.trailLen = Math.min(38, d.trailLen + Math.hypot(d.vx * gw, d.vy * gh) * dt * 0.65);

            // Coalesce/merge with nearby smaller static drops in path (realistic growing beads!)
            if (i < activeCount - 1) {
              const nb = GLASS_DROPS[(i + 17) % activeCount];
              if (nb !== d && nb.stuck && Math.abs(nb.x - d.x) < 0.018 && Math.abs(nb.y - d.y) < 0.024) {
                d.r = Math.min(5.8, Math.hypot(d.r, nb.r * 0.72));
                nb.x = Math.random(); nb.y = Math.random(); nb.r = 1.2 + Math.random() * 2.0;
                nb.splash = 0.8; nb.hist.length = 0; nb.age = 0;
              }
            }
          } else {
            d.trailLen *= Math.max(0, 1 - dt * 2.4);
            if (d.hist.length > 0 && Math.random() < dt * 8) d.hist.shift();
          }
          if (d.y > 1.04 || d.y < -0.04 || d.x < -0.04 || d.x > 1.04 || d.age > 9.0) {
            d.x = Math.random(); d.y = Math.random();
            d.r = 1.2 + Math.random() * 2.5 * (0.55 + rainLevel * 0.65);
            d.vy = 0; d.vx = 0; d.trailLen = 0; d.stuck = Math.random() < 0.72; d.age = 0; d.splash = 0.9; d.hist.length = 0;
          }
          drawGlassBead(rainCtx, minX + d.x * gw, minY + d.y * gh, d.r, d.alpha * (0.45 + rainLevel * 0.55), d.trailLen, d.vx * gw, d.vy * gh, d.hist, d.splash);
        }
      }

      // Draw articulated twin windshield wiper arms, rubber blades & leading-edge water ridge!
      if (wipeActive || rainLevel > 0.02) {
        for (const pv of [piv1, piv2]) {
          const tipX = pv[0] + Math.cos(curAng) * bladeLen;
          const tipY = pv[1] + Math.sin(curAng) * bladeLen;
          const midX = pv[0] + Math.cos(curAng) * (bladeLen * 0.36);
          const midY = pv[1] + Math.sin(curAng) * (bladeLen * 0.36);
          if (wipeActive && wiperPhase > 0.03 && wiperPhase < 0.97) {
            // Swept water ridge & translucent evaporating mist behind blade
            const nx = -Math.sin(curAng) * wiperDir * 4.5, ny = Math.cos(curAng) * wiperDir * 4.5;
            rainCtx.strokeStyle = `rgba(215,238,255,${(0.14 + rainLevel * 0.14).toFixed(2)})`;
            rainCtx.lineWidth = 6.5;
            rainCtx.beginPath();
            rainCtx.moveTo(midX + nx, midY + ny);
            rainCtx.lineTo(tipX + nx, tipY + ny);
            rainCtx.stroke();
          }
          rainCtx.strokeStyle = 'rgba(18,22,28,0.92)';
          rainCtx.lineWidth = 4.2;
          rainCtx.lineCap = 'round';
          rainCtx.beginPath();
          rainCtx.moveTo(pv[0], pv[1]);
          rainCtx.lineTo(midX, midY);
          rainCtx.stroke();
          rainCtx.strokeStyle = 'rgba(10,12,16,0.96)';
          rainCtx.lineWidth = 3.0;
          rainCtx.beginPath();
          rainCtx.moveTo(midX, midY);
          rainCtx.lineTo(tipX, tipY);
          rainCtx.stroke();
          rainCtx.strokeStyle = 'rgba(165,180,200,0.42)';
          rainCtx.lineWidth = 1.0;
          rainCtx.beginPath();
          rainCtx.moveTo(midX, midY);
          rainCtx.lineTo(tipX, tipY);
          rainCtx.stroke();
        }
      }

      rainCtx.restore();
      return;
    }

    // ===== MODE B: MOTORCYCLE / SCOOTER FIRST-PERSON (FULL-FACE HELMET VISOR + RADIAL WINDBLAST + BREATH FOG!) =====
    if (isFirstPerson && isMoto) {
      const vig = rainCtx.createRadialGradient(w * 0.5, h * 0.50, Math.min(w, h) * 0.36, w * 0.5, h * 0.52, Math.max(w, h) * 0.64);
      vig.addColorStop(0.0, 'rgba(0,0,0,0)');
      vig.addColorStop(0.74, 'rgba(4,8,15,0.12)');
      vig.addColorStop(0.92, 'rgba(3,6,12,0.52)');
      vig.addColorStop(1.0, 'rgba(2,4,8,0.82)');
      rainCtx.fillStyle = vig;
      rainCtx.fillRect(0, 0, w, h);

      // Subtle low-speed chin-bar breath fog condensation in humid rain (clears dynamically above 25 km/h!)
      if (rainLevel > 0.12 && speedKmh < 32) {
        const fogAmt = (1 - speedKmh / 32) * rainLevel * (0.14 + 0.06 * Math.sin(wxTime * 1.9));
        const bg = rainCtx.createRadialGradient(w * 0.5, h * 0.96, h * 0.05, w * 0.5, h * 0.92, h * 0.42);
        bg.addColorStop(0, `rgba(215,232,248,${fogAmt.toFixed(3)})`);
        bg.addColorStop(1, 'rgba(215,232,248,0)');
        rainCtx.fillStyle = bg;
        rainCtx.fillRect(0, h * 0.5, w, h * 0.5);
      }

      rainCtx.strokeStyle = 'rgba(210,232,255,0.11)';
      rainCtx.lineWidth = 2;
      rainCtx.beginPath();
      rainCtx.ellipse(w * 0.5, h * 0.52, w * 0.49, h * 0.48, 0, Math.PI * 1.12, Math.PI * 1.88);
      rainCtx.stroke();

      if (rainLevel > 0.02) {
        const activeCount = Math.floor(GLASS_DROPS.length * Math.min(1, 0.25 + rainLevel * 0.85));
        const windBlast = 0.08 + Math.min(1.65, speedKmh / 62);
        const wipeX = visorWipeAnim > 0 ? (1.15 - visorWipeAnim * 1.3) : -2;

        for (let i = 0; i < activeCount; i++) {
          const d = GLASS_DROPS[i];
          d.age += dt;
          d.splash = Math.max(0, d.splash - dt * 4.5);
          if (visorWipeAnim > 0 && Math.abs(d.x - wipeX) < 0.14) {
            d.x = Math.random(); d.y = Math.random(); d.r = 1.2 + Math.random() * 2.2;
            d.vx = 0; d.vy = 0; d.trailLen = 0; d.age = 0; d.stuck = true; d.splash = 0.75; d.hist.length = 0;
            continue;
          }
          const rx = d.x - 0.5, ry = d.y - 0.46;
          const rDist = Math.hypot(rx, ry) || 0.01;
          d.r = Math.min(5.2, d.r + dt * (0.16 + rainLevel * 0.38));
          if (d.stuck && (d.r > 2.7 || speedKmh > 40 || Math.random() < dt * (0.2 + rainLevel * 0.4))) d.stuck = false;
          if (!d.stuck) {
            const jit = Math.sin(wxTime * 8.0 + d.wobble) * 0.04;
            const tvx = (rx / rDist) * windBlast * (0.24 + rDist * 0.58) - phys.steer * 0.20 + jit;
            const tvy = (ry / rDist) * windBlast * (0.16 + rDist * 0.40) + (speedKmh < 30 ? 0.17 : 0.02);
            d.vx += (tvx - d.vx) * Math.min(1, dt * 4.2);
            d.vy += (tvy - d.vy) * Math.min(1, dt * 4.2);
            d.x += d.vx * dt;
            d.y += d.vy * dt;
            d.hist.push([d.x * w, d.y * h]);
            if (d.hist.length > 8) d.hist.shift();
            d.trailLen = Math.min(44, d.trailLen + Math.hypot(d.vx * w, d.vy * h) * dt * 0.72);
          } else {
            d.trailLen *= Math.max(0, 1 - dt * 2.2);
            if (d.hist.length > 0 && Math.random() < dt * 8) d.hist.shift();
          }
          if (d.x < -0.04 || d.x > 1.04 || d.y < -0.04 || d.y > 1.04 || d.age > 7.5) {
            d.x = 0.08 + Math.random() * 0.84;
            d.y = 0.08 + Math.random() * 0.82;
            d.r = 1.2 + Math.random() * 2.6 * (0.55 + rainLevel * 0.6);
            d.vx = 0; d.vy = 0; d.trailLen = 0; d.age = 0; d.stuck = Math.random() < 0.6; d.splash = 0.85; d.hist.length = 0;
          }
          drawGlassBead(rainCtx, d.x * w, d.y * h, d.r, d.alpha * (0.48 + rainLevel * 0.52), d.trailLen, d.vx * w, d.vy * h, d.hist, d.splash);
        }

        if (visorWipeAnim > 0) {
          const gx = wipeX * w;
          const wg = rainCtx.createLinearGradient(gx - 36, 0, gx + 28, 0);
          wg.addColorStop(0, 'rgba(200,225,255,0)');
          wg.addColorStop(0.5, 'rgba(20,26,38,0.68)');
          wg.addColorStop(0.85, 'rgba(220,240,255,0.28)');
          wg.addColorStop(1, 'rgba(220,240,255,0)');
          rainCtx.fillStyle = wg;
          rainCtx.fillRect(gx - 36, 0, 64, h);
        }
      }
      return;
    }

    // ===== MODE C: CHASE / EXTERIOR CAMERAS (IRREGULAR MULTI-LAYER WIND-GUSTING RAIN + HEADLIGHT BACKSCATTER!) =====
    if (rainLevel <= 0.02) return;
    const speedFactor = 1.0 + Math.min(1.85, Math.abs(phys.v) * 0.048);
    const gustBase = -0.14 - phys.steer * 0.24 + Math.sin(wxTime * 0.85) * 0.09 + Math.cos(wxTime * 2.1) * 0.04;
    rainCtx.lineCap = 'round';
    const streakCount = Math.floor(RAIN_STREAKS.length * Math.min(1, 0.30 + rainLevel * 0.72));
    for (let i = 0; i < streakCount; i++) {
      const d = RAIN_STREAKS[i];
      const slant = gustBase + d.angJitter + Math.sin(wxTime * 2.4 + d.phase) * 0.03;
      d.y += d.spd * speedFactor * dt * (1.05 + d.layer * 0.25);
      d.x += slant * d.spd * dt * 0.52;
      if (d.y > 1.08) {
        d.y = -0.06 - Math.random() * 0.10;
        d.x = Math.random();
        d.len = (d.layer === 0 ? 8 : d.layer === 1 ? 15 : 26) + Math.random() * (d.layer === 2 ? 28 : 15);
      }
      if (d.x < -0.06) d.x += 1.12;
      if (d.x > 1.06) d.x -= 1.12;
      const px = d.x * w, py = d.y * h;
      const len = d.len * (0.78 + speedFactor * 0.26);
      // Raindrops entering the forward headlight cone glow brighter (authentic wet-night optical backscatter!)
      const inCone = (py > h * 0.36 && py < h * 0.88 && Math.abs(d.x - 0.5) < 0.24) ? 1.45 : 1.0;
      const alpha = Math.min(0.62, d.a * rainLevel * inCone);
      const ex = px + slant * len, ey = py + len;
      const lg = rainCtx.createLinearGradient(px, py, ex, ey);
      lg.addColorStop(0, 'rgba(195,218,245,0)');
      lg.addColorStop(0.55, `rgba(210,232,255,${(alpha * 0.72).toFixed(3)})`);
      lg.addColorStop(1, `rgba(235,246,255,${alpha.toFixed(3)})`);
      rainCtx.lineWidth = d.w;
      rainCtx.strokeStyle = lg;
      rainCtx.beginPath();
      rainCtx.moveTo(px, py);
      rainCtx.lineTo(ex, ey);
      rainCtx.stroke();
    }
  }

  let tScene = null, tBloom1 = null, tBloom2 = null;
  let curW = 0, curH = 0;
  let renderScale = 1.0;
  let emaFrameMs = 16.6;
  let scaleAdaptCd = 0;
  let photoMode = false;
  const photoCfg = { yaw: 0.68, pitch: 0.16, dist: 5.4, fov: 42, aperture: 0.48, focusDist: 5.5, dragging: false, lastX: 0, lastY: 0 };
  let roadMirReady = false;
  let roadMirFrame = 0;
  let wiperCycle = 0;
  const roadMirProjM = new Float32Array(16);
  const roadMirViewM = new Float32Array(16);
  const roadMirVpM   = new Float32Array(16);
  const roadMirInvM  = new Float32Array(16);
  function ensureTargets() {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const cssW = Math.max(320, Math.floor(canvas.clientWidth));
    const cssH = Math.max(200, Math.floor(canvas.clientHeight));
    // Strada fidelity.js adaptive pixel budget: cap high-DPI mobile screens (~1.28MP) and scale smoothly while driving,
    // snapping cleanly back to 100% native sharpness when parked, in Garage, or in Photo Mode!
    const isCoarse = matchMedia('(pointer: coarse)').matches;
    const pixelCap = isCoarse ? 1280000 : 2560000;
    const maxScale = Math.sqrt(pixelCap / Math.max(1, cssW * cssH));
    const effScale = Math.min(dpr, maxScale) * renderScale;
    const w = Math.max(320, Math.floor(cssW * effScale));
    const h = Math.max(200, Math.floor(cssH * effScale));
    if (rainCanvas && (rainCanvas.width !== cssW || rainCanvas.height !== cssH)) {
      rainCanvas.width = cssW;
      rainCanvas.height = cssH;
    }
    if (w === curW && h === curH) return;
    curW = w; curH = h;
    canvas.width = w; canvas.height = h;
    freeTarget(gl, tScene); freeTarget(gl, tBloom1); freeTarget(gl, tBloom2);
    tScene  = makeTarget(gl, w, h, useHDR, true, true);
    tBloom1 = makeTarget(gl, Math.max(2, w >> 1), Math.max(2, h >> 1), useHDR, false);
    tBloom2 = makeTarget(gl, Math.max(2, w >> 2), Math.max(2, h >> 2), useHDR, false);
  }
  function applyStageLayout() {
    const vw = window.innerWidth, vh = window.innerHeight;
    isForcedRot = forceLandscape && vh > vw;
    if (elStage) {
      if (isForcedRot) {
        elStage.style.width = `${vh}px`;
        elStage.style.height = `${vw}px`;
        elStage.style.transformOrigin = '0 0';
        elStage.style.transform = `translate(${vw}px, 0px) rotate(90deg)`;
      } else {
        elStage.style.width = '100%';
        elStage.style.height = '100%';
        elStage.style.transformOrigin = '';
        elStage.style.transform = '';
      }
      const isMobileLandscape = isForcedRot || (vw > vh && (vh <= 540 || matchMedia('(pointer: coarse)').matches));
      elStage.classList.toggle('landscape-ui', isMobileLandscape);
    }
    ensureTargets();
  }
  applyStageLayout();
  window.addEventListener('resize', applyStageLayout);
  window.addEventListener('orientationchange', () => setTimeout(applyStageLayout, 80));

  // State
  let gamePhase = 'loading'; // 'loading' -> 'menu' -> 'playing'
  let menuSub = 'home';      // 'home' | 'garage' | 'route'
  let garagePreview = 'ext'; // 'ext' | 'cockpit'
  let menuOrbitAngle = 0.44;
  // Iconic Ridgeline rear-3/4 sweeping mountain corner showcase (user can still drag 360° & scroll-zoom freely!)
  const showroomOrbit = { yaw: 0.48, pitch: 0.11, distMul: 1.02, fov: 42, dragging: false, lastX: 0, lastY: 0, idleSec: 5.0 };
  let camYawLag = 0;   // spring-damped drift yaw follow lag (swings camera to outer apex during drift & pendulum transitions!)
  let camFovDyn = 56;  // elastic rhythmic FOV breathing (brake compress -> drift widen -> exit turbo punch!)
  let camRollDyn = 0;  // subtle dynamic horizon banking synced to lateral drift momentum
  let menuNavIdx = 0;
  let flyTimer = 0;
  const FLY_DUR = 0.82;
  const flyStartEye = [0, 0, 0];
  const flyStartTgt = [0, 0, 0];
  let timeIdx = 1; // Golden mountain afternoon/sunset glow (matches Ridgeline touge cinema lighting!)
  let paintIdx = 0;
  let sectorIdx = 0;
  let camMode = 0; // Default to dynamic 3rd-person Touge Chase Cam so players feel drift/pendulum/FOV cinema immediately (C toggles cockpit!)
  let autoDrive = false;
  const isTouchFirst = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0) || matchMedia('(pointer: coarse)').matches || window.innerWidth <= 820;
  let autoGas = isTouchFirst;
  let trafficOn = true;
  let radarOn = true;
  let showMap = true;
  let menuOpen = false;
  let touchDbg = false;
  let activeTab = 'seat';
  let resetConfirmArmed = false;

  // First-person Seat, LHD/RHD & Side Mirror Customization (persisted in localStorage)
  const DEFAULT_SEAT = { yCm: 7, zCm: 4, pitchDeg: -4.5, fov: 68, driveSide: 1, mirLX: 0, mirLY: 0, mirRX: 0, mirRY: 0 };
  const seatCfg = { ...DEFAULT_SEAT };
  try {
    const savedSeat = JSON.parse(localStorage.getItem('beiyi_seat_v2') || 'null');
    if (savedSeat && typeof savedSeat === 'object') {
      if (Number.isFinite(savedSeat.yCm)) seatCfg.yCm = Math.max(-12, Math.min(22, savedSeat.yCm));
      if (Number.isFinite(savedSeat.zCm)) seatCfg.zCm = Math.max(-16, Math.min(18, savedSeat.zCm));
      if (Number.isFinite(savedSeat.pitchDeg)) seatCfg.pitchDeg = Math.max(-12, Math.min(6, savedSeat.pitchDeg));
      if (Number.isFinite(savedSeat.fov)) seatCfg.fov = Math.max(54, Math.min(84, savedSeat.fov));
      if (savedSeat.driveSide === 1 || savedSeat.driveSide === -1) seatCfg.driveSide = savedSeat.driveSide;
      for (const k of ['mirLX', 'mirLY', 'mirRX', 'mirRY']) {
        if (Number.isFinite(savedSeat[k])) seatCfg[k] = Math.max(-15, Math.min(15, savedSeat[k]));
      }
    }
  } catch {}
  function saveSeatCfg() {
    try { localStorage.setItem('beiyi_seat_v2', JSON.stringify(seatCfg)); } catch {}
  }

  // ===== STRICT NON-OVERLAPPING, NO-OVERTAKING NPC TRAFFIC + RANDOM TAIWAN CONVOYS =====
  const TRAFFIC_COLORS = [
    [0.82, 0.83, 0.85], [0.12, 0.13, 0.15], [0.05, 0.24, 0.68],
    [0.72, 0.08, 0.06], [0.88, 0.62, 0.04], [0.22, 0.42, 0.28], [0.55, 0.57, 0.60],
  ];
  function npcBaseSpeed(vIdx, rnd) {
    if (vIdx === 5) return 6.4 + rnd * 1.4;       // 6x4 gravel dump truck (~23-28 km/h)
    if (vIdx === 6) return 6.9 + rnd * 1.5;       // 6x4 box truck (~25-30 km/h)
    if (vIdx === 4) return 8.2 + rnd * 1.6;       // Taiwan blue mini-truck (~30-35 km/h)
    if (vIdx === 3) return 9.6 + rnd * 1.8;       // 4x4 SUV (~35-41 km/h)
    if (vIdx === 2) return 10.4 + rnd * 2.2;      // 150cc scooter (~37-45 km/h)
    if (vIdx === 0) return 11.4 + rnd * 2.4;      // JDM coupe (~41-50 km/h)
    return 13.0 + rnd * 2.6;                      // 1000cc superbike (~47-56 km/h)
  }
  function npcColor(vIdx, cIdx) {
    if (vIdx === 4) return [0.06, 0.28, 0.72];
    if (vIdx === 5) return [0.12, 0.36, 0.24];
    return TRAFFIC_COLORS[cIdx % TRAFFIC_COLORS.length];
  }
  function buildBeiyiTraffic() {
    const list = [];
    let convoySeq = 1;
    // Randomized authentic Taiwan Beiyi Highway convoys (superbikes, scooters, gravel trucks, JDM crew, logistics)
    const CONVOY_TEMPLATES = [
      { name: '重機跑山車隊', vList: [1, 1, 1, 1], base: 13.8, gap: 4.8 },
      { name: '砂石聯隊',     vList: [5, 5, 5],    base: 7.2,  gap: 6.2 },
      { name: '速克達團騎',   vList: [2, 2, 2, 2], base: 11.2, gap: 4.5 },
      { name: 'JDM 晨跑車隊', vList: [0, 0, 0],    base: 12.6, gap: 5.8 },
      { name: '大貨車物流隊', vList: [6, 4, 6],    base: 7.6,  gap: 6.0 },
    ];
    // Shuffle templates so every run spawns fresh random convoys in different sections!
    const lenScale = world.lengthM / 13194.0;
    const shuffled = CONVOY_TEMPLATES.slice().sort(() => Math.random() - 0.5);
    const convoyAnchors = [
      { dir:  1, s: (240 + Math.random() * 140) * lenScale },
      { dir: -1, s: (980 + Math.random() * 260) * lenScale },
      { dir:  1, s: (3100 + Math.random() * 500) * lenScale },
      { dir: -1, s: (5900 + Math.random() * 600) * lenScale },
      { dir:  1, s: (8200 + Math.random() * 700) * lenScale },
    ];
    for (let c = 0; c < convoyAnchors.length; c++) {
      const tpl = shuffled[c % shuffled.length];
      const anc = convoyAnchors[c];
      const cid = convoySeq++;
      const count = Math.max(2, tpl.vList.length - (Math.random() < 0.3 ? 1 : 0));
      let curS = anc.s;
      for (let m = 0; m < count; m++) {
        const vIdx = tpl.vList[m % tpl.vList.length];
        const sp = VEHICLE_SPECS[vIdx];
        if (m > 0) {
          const prevSp = VEHICLE_SPECS[tpl.vList[(m - 1) % tpl.vList.length]];
          curS -= anc.dir * (prevSp.halfL + sp.halfL + tpl.gap);
        }
        const spd = tpl.base + (m === 0 ? 0 : (Math.random() - 0.3) * 0.5);
        list.push({
          id: list.length,
          s: Math.max(80, Math.min(world.lengthM - 120, curS)),
          d: anc.dir < 0 ? -2.05 : 2.05,
          targetD: anc.dir < 0 ? -2.05 : 2.05,
          passTargetId: -1,
          passLean: 0,
          dir: anc.dir,
          vIdx,
          baseSpeed: spd,
          speed: spd,
          convoyId: cid,
          convoyName: tpl.name,
          braking: false,
          oncomingHoldTimer: 0,
          oncomingAwaitRev: false,
          burstTimer: 0,
          burstCooldown: 3 + Math.random() * 7,
          burstExtra: 0,
          postPassBoostTimer: 0,
          overtakeCooldown: 0,
          yieldSlowTimer: 0,
          color: npcColor(vIdx, c * 3 + m),
          spin: 0,
          rf: {},
        });
      }
    }
    // Solo varied-speed vehicles across both lanes — scaled proportionally to active route length!
    const SOLO_PLAN = [
      // dir = 1
      { dir:  1, vIdx: 2, s:  195, spd:  9.0 },
      { dir:  1, vIdx: 1, s:  155, spd: 16.2 },
      { dir:  1, vIdx: 2, s:  560, spd:  9.4 },
      { dir:  1, vIdx: 2, s:  518, spd: 13.4 },
      { dir:  1, vIdx: 5, s: 1280, spd:  7.4 },
      { dir:  1, vIdx: 1, s: 2190, spd: 11.4 },
      { dir:  1, vIdx: 1, s: 2145, spd: 17.0 },
      { dir:  1, vIdx: 4, s: 3750, spd:  8.5 },
      { dir:  1, vIdx: 2, s: 4720, spd:  9.2 },
      { dir:  1, vIdx: 1, s: 4675, spd: 16.5 },
      { dir:  1, vIdx: 6, s: 6150, spd:  7.6 },
      { dir:  1, vIdx: 3, s: 7400, spd: 10.2 },
      { dir:  1, vIdx: 2, s: 8620, spd:  9.5 },
      { dir:  1, vIdx: 1, s: 8575, spd: 16.0 },
      { dir:  1, vIdx: 0, s: 9850, spd: 12.4 },
      // dir = -1
      { dir: -1, vIdx: 2, s: 1750, spd:  9.2 },
      { dir: -1, vIdx: 1, s: 1795, spd: 16.3 },
      { dir: -1, vIdx: 4, s: 2950, spd:  8.6 },
      { dir: -1, vIdx: 2, s: 4380, spd:  9.4 },
      { dir: -1, vIdx: 2, s: 4425, spd: 13.4 },
      { dir: -1, vIdx: 5, s: 5250, spd:  7.3 },
      { dir: -1, vIdx: 1, s: 7320, spd: 11.2 },
      { dir: -1, vIdx: 1, s: 7368, spd: 16.8 },
      { dir: -1, vIdx: 0, s: 8900, spd: 12.2 },
      { dir: -1, vIdx: 6, s: 10350, spd: 7.8 },
      { dir: -1, vIdx: 3, s: 11350, spd: 10.1 },
      { dir: -1, vIdx: 2, s: 12820, spd:  9.1 },
      { dir: -1, vIdx: 1, s: 12865, spd: 16.4 },
    ];
    for (let i = 0; i < SOLO_PLAN.length; i++) {
      const p = SOLO_PLAN[i];
      const sp = VEHICLE_SPECS[p.vIdx];
      let sCand = Math.max(110, Math.min(world.lengthM - 120, p.s * lenScale));
      // Guarantee zero initial overlap with any existing NPC in the same lane
      for (let tries = 0; tries < 20; tries++) {
        const clash = list.some(o => o.dir === p.dir && Math.abs(o.s - sCand) < (VEHICLE_SPECS[o.vIdx].halfL + sp.halfL + 14));
        if (!clash) break;
        sCand = Math.max(110, Math.min(world.lengthM - 120, sCand - p.dir * 34));
      }
      list.push({
        id: list.length,
        s: sCand,
        d: p.dir < 0 ? -2.05 : 2.05,
        targetD: p.dir < 0 ? -2.05 : 2.05,
        passTargetId: -1,
        passSide: -1, // -1 = inner strip (near centerline, safe >=0.54m), +1 = outer strip (near shoulder)
        passPlayer: false,
        passLean: 0,
        paceTimer: 18 + (i % 7) * 4.5,
        dir: p.dir,
        vIdx: p.vIdx,
        baseSpeed: p.spd,
        speed: p.spd,
        convoyId: 0,
        convoyName: '',
        braking: false,
        oncomingHoldTimer: 0,
        oncomingAwaitRev: false,
        burstTimer: 0,
        burstCooldown: 2.5 + (i % 5) * 2.2,
        burstExtra: 0,
        postPassBoostTimer: 0,
        overtakeCooldown: 0,
        yieldSlowTimer: 0,
        color: npcColor(p.vIdx, i + 2),
        spin: 0,
        rf: {},
      });
    }
    return list;
  }
  let traffic = buildBeiyiTraffic();
  let laneDown = traffic.filter(tc => tc.dir === 1);
  let laneUp   = traffic.filter(tc => tc.dir === -1);
  let motoOvertakeCount = 0;
  let motoPlayerOvertakeCount = 0;

  function stepTraffic(rawDt) {
    const pSp = phys.spec;
    const lanes = [laneDown, laneUp];
    for (let li = 0; li < 2; li++) {
      const lane = lanes[li];
      const dir = li === 0 ? 1 : -1;
      // Sort strictly front-to-back along direction of travel (index 0 is furthest ahead!)
      lane.sort((a, b) => (b.s - a.s) * dir);

      // 1) Reset target lateral positions, tick superbike random speed bursts & plan clean anti-swap motorcycle overtakes!
      for (let i = 0; i < lane.length; i++) {
        const tc = lane[i];
        tc.targetD = dir * 2.05;
        if (tc.overtakeCooldown > 0) tc.overtakeCooldown = Math.max(0, tc.overtakeCooldown - rawDt);
        if (tc.postPassBoostTimer > 0) tc.postPassBoostTimer = Math.max(0, tc.postPassBoostTimer - rawDt);
        if (tc.yieldSlowTimer > 0) tc.yieldSlowTimer = Math.max(0, tc.yieldSlowTimer - rawDt);

        const tSp = VEHICLE_SPECS[tc.vIdx];
        // Random spirited acceleration bursts on NPC Superbikes (vIdx === 1): dynamically open throttle up to ~80-108 km/h!
        if (tc.vIdx === 1 && tc.oncomingHoldTimer <= 0) {
          if (tc.burstTimer > 0) {
            tc.burstTimer = Math.max(0, tc.burstTimer - rawDt);
            if (tc.burstTimer <= 0) {
              tc.burstExtra = 0;
              tc.burstCooldown = 6.5 + Math.random() * 10.0;
            }
          } else {
            tc.burstCooldown = (tc.burstCooldown ?? 5) - rawDt;
            if (tc.burstCooldown <= 0) {
              // 72% chance to burst hard like a real Beiyi superbike rider opening the throttle!
              if (Math.random() < 0.72) {
                tc.burstTimer = 4.2 + Math.random() * 5.2;
                tc.burstExtra = 5.5 + Math.random() * 6.5; // +20 to +43 km/h burst!
              } else {
                tc.burstCooldown = 4.0 + Math.random() * 5.0;
              }
            }
          }
        }

        // Organic rider pace shifts ONLY when NOT overtaking and NOT in post-overtake cooldown (prevents ping-pong swapping!)
        if (tSp.isMoto && tc.convoyId === 0 && tc.passTargetId < 0 && !tc.passPlayer && tc.overtakeCooldown <= 0 && tc.postPassBoostTimer <= 0) {
          tc.paceTimer = (tc.paceTimer ?? 20) - rawDt;
          if (tc.paceTimer <= 0) {
            tc.paceTimer = 20 + Math.random() * 18;
            const fastMood = tc.baseSpeed < (tc.vIdx === 1 ? 14.5 : 11.4);
            tc.baseSpeed = tc.vIdx === 1
              ? (fastMood ? 16.5 + Math.random() * 3.0 : 11.8 + Math.random() * 1.6)
              : (fastMood ? 13.0 + Math.random() * 1.4 : 8.8 + Math.random() * 1.1);
          }
        }
      }
      const byId = new Map();
      for (let i = 0; i < lane.length; i++) byId.set(lane[i].id, lane[i]);

      for (let i = 0; i < lane.length; i++) {
        const tc = lane[i];
        const tSp = VEHICLE_SPECS[tc.vIdx];
        if (!tSp.isMoto) { tc.passTargetId = -1; tc.passPlayer = false; continue; }

        // A) Track ongoing NPC-moto-overtaking-NPC-moto pass
        if (tc.passTargetId >= 0) {
          const tgt = byId.get(tc.passTargetId);
          if (!tgt) {
            tc.passTargetId = -1;
          } else {
            const relAhead = (tgt.s - tc.s) * dir; // negative means tc is now ahead of tgt!
            if (relAhead < -5.8) {
              motoOvertakeCount++;
              tc.passTargetId = -1;
              // Decisive post-overtake pull-away acceleration + long anti-swap cooldown on BOTH bikes!
              tc.postPassBoostTimer = 6.5;
              tc.overtakeCooldown = 14.0;
              tgt.overtakeCooldown = 18.0;
              tgt.yieldSlowTimer = 4.5;
              // Ensure passer maintains a higher cruise pace than the overtaken bike so they never immediately re-swap!
              if (tc.baseSpeed < tgt.baseSpeed + 1.6) {
                tc.baseSpeed = Math.min(tc.vIdx === 1 ? 21.5 : 14.8, tgt.baseSpeed + 2.0);
              }
            } else if (relAhead > 38) {
              tc.passTargetId = -1;
              tc.overtakeCooldown = 5.0;
            }
          }
        }

        // B) Track ongoing NPC-moto-overtaking-PLAYER-moto pass (when player is riding a slower scooter/superbike!)
        if (tc.passPlayer) {
          const pRel = (phys.s - tc.s) * dir;
          if (!pSp.isMoto || (phys.dir || 1) !== dir || pRel > 34) {
            tc.passPlayer = false;
          } else if (pRel < -5.8) {
            motoOvertakeCount++;
            motoPlayerOvertakeCount++;
            tc.passPlayer = false;
            tc.postPassBoostTimer = 6.0;
            tc.overtakeCooldown = 12.0;
          }
        }

        // C) Initiate pass on slower NPC motorcycle / superbike ahead (strictly gated by cooldown & genuine speed edge!)
        if (tc.passTargetId < 0 && !tc.passPlayer && tc.overtakeCooldown <= 0 && i > 0) {
          const ahead = lane[i - 1];
          const aSp = VEHICLE_SPECS[ahead.vIdx];
          const gap = (ahead.s - tc.s) * dir - (tSp.halfL + aSp.halfL);
          const tcDesire = tc.baseSpeed + (tc.burstExtra || 0);
          const ahDesire = ahead.baseSpeed + (ahead.burstExtra || 0);
          const faster = (tcDesire > ahDesire + 1.4) || (tcDesire > ahead.speed + 2.2);
          // ONLY motorcycles/scooters may overtake other motorcycles/scooters inside the SAME lane,
          // and NEVER counter-pass a bike that just overtook us (postPassBoostTimer > 0)!
          if (aSp.isMoto && ahead.postPassBoostTimer <= 0 && faster && gap < 28.0 && gap > 0.6) {
            const passD = dir * 1.02; // inner edge 1.02 - 0.48 = 0.54m (strictly NEVER crosses double-yellow line!)
            let corridorClear = true;
            for (let j = 0; j < lane.length; j++) {
              const o = lane[j];
              if (o.id === tc.id || o.id === ahead.id) continue;
              const oSp = VEHICLE_SPECS[o.vIdx];
              const relS = (o.s - tc.s) * dir;
              const relAheadS = (o.s - ahead.s) * dir;
              if (relS > -6 && relAheadS < 15) {
                if (!oSp.isMoto || Math.abs(o.d - passD) < 0.72) {
                  corridorClear = false;
                  break;
                }
              }
            }
            // Also check player isn't blocking the inner passing strip
            const pRel = (phys.s - tc.s) * dir;
            if (corridorClear && pRel > -6 && pRel < gap + 14 && Math.abs(phys.d - passD) < pSp.halfW + tSp.halfW + 0.24) {
              corridorClear = false;
            }
            if (corridorClear) {
              tc.passTargetId = ahead.id;
              tc.passSide = -1;
            }
          }
        }

        // D) Initiate in-lane pass around a slower PLAYER motorcycle/superbike (choosing inner OR outer strip inside the same lane!)
        if (tc.passTargetId < 0 && !tc.passPlayer && tc.overtakeCooldown <= 0 && pSp.isMoto && (phys.dir || 1) === dir) {
          const pGap = (phys.s - tc.s) * dir - (tSp.halfL + pSp.halfL);
          const pInSameLane = phys.d * dir > 0.4 && phys.d * dir < 4.1;
          const pSpeedAlong = Math.max(0, phys.v);
          const tcDesire = tc.baseSpeed + (tc.burstExtra || 0);
          if (pInSameLane && pGap > 1.0 && pGap < 26.0 && tcDesire > pSpeedAlong + 1.5) {
            const pAbsD = Math.abs(phys.d);
            let chosenSide = 0;
            if (pAbsD >= 2.15) chosenSide = -1;       // player on right -> pass cleanly on inner strip (1.00m)
            else if (pAbsD <= 1.82) chosenSide = 1;   // player near centerline -> pass cleanly on outer strip (3.06m)
            if (chosenSide !== 0) {
              const passD = dir * (chosenSide < 0 ? 1.00 : 3.06);
              let corridorClear = true;
              for (let j = 0; j < lane.length; j++) {
                const o = lane[j];
                if (o.id === tc.id) continue;
                const oSp = VEHICLE_SPECS[o.vIdx];
                const relS = (o.s - tc.s) * dir;
                const relP = (o.s - phys.s) * dir;
                if (relS > -6 && relP < 15 && (!oSp.isMoto || Math.abs(o.d - passD) < 0.78)) {
                  corridorClear = false;
                  break;
                }
              }
              if (corridorClear) {
                tc.passPlayer = true;
                tc.passSide = chosenSide;
              }
            }
          }
        }

        if (tc.passTargetId >= 0) {
          const tgt = byId.get(tc.passTargetId);
          if (tgt) {
            tc.targetD = dir * 1.02;  // inner half of own lane (strictly NEVER crosses d=0!)
            tgt.targetD = dir * 2.90; // slower bike yields smoothly right inside own lane
          }
        } else if (tc.passPlayer) {
          tc.targetD = dir * (tc.passSide < 0 ? 1.00 : 3.06);
        }
      }

      // 2) Smooth lateral steering + lateral merge-safety guard + HARD centerline & wall guard on every NPC
      for (let i = 0; i < lane.length; i++) {
        const tc = lane[i];
        const tSp = VEHICLE_SPECS[tc.vIdx];
        const prevD = tc.d;
        const maxStep = (tSp.isMoto ? 3.2 : 1.4) * rawDt;
        const diffD = tc.targetD - tc.d;
        let nextD = Math.abs(diffD) <= maxStep ? tc.targetD : (tc.d + Math.sign(diffD) * maxStep);
        // HARD MATHEMATICAL CENTERLINE & WALL GUARD: inner edge ALWAYS >= 0.44m away from d=0!
        const minAbsD = tSp.halfW + 0.44;
        const maxAbsD = 4.10 - tSp.halfW;
        nextD = dir * Math.max(minAbsD, Math.min(maxAbsD, Math.abs(nextD)));
        // Never steer laterally into another vehicle currently alongside us!
        let latBlocked = false;
        for (let j = 0; j < lane.length; j++) {
          if (j === i) continue;
          const o = lane[j];
          const oSp = VEHICLE_SPECS[o.vIdx];
          if (Math.abs(tc.s - o.s) < (tSp.halfL + oSp.halfL + 1.0)) {
            const curSep = Math.abs(tc.d - o.d);
            const nextSep = Math.abs(nextD - o.d);
            if (nextSep < (tSp.halfW + oSp.halfW + 0.24) && nextSep < curSep) {
              latBlocked = true;
              break;
            }
          }
        }
        if (!latBlocked) tc.d = nextD;
        const latV = (tc.d - prevD) / Math.max(0.001, rawDt);
        tc.passLean += (Math.max(-0.28, Math.min(0.28, -latV * dir * 0.12)) - tc.passLean) * Math.min(1, rawDt * 8);
      }

      // 3) Update front-to-back longitudinal motion with strict 2D non-overlap & ZERO-REVERSE invariant!
      const pDirNow = phys.dir || 1;
      const isOncomingLane = (dir !== pDirNow);
      for (let i = 0; i < lane.length; i++) {
        const tc = lane[i];
        const prevS = tc.s; // HARD INVARIANT: NPC must NEVER move backwards against `dir`!
        const tSp = VEHICLE_SPECS[tc.vIdx];

        // Oncoming yield-hold timer: after contacting an oncoming player (or nose-to-nose reverse),
        // hold completely stopped for a full 5.0 seconds before resuming forward movement.
        if (tc.oncomingHoldTimer > 0) {
          if (tc.oncomingAwaitRev && isOncomingLane && phys.v < -0.15) {
            tc.oncomingHoldTimer = 5.0;
            tc.oncomingAwaitRev = false;
          }
          tc.oncomingHoldTimer = Math.max(0, tc.oncomingHoldTimer - rawDt);
          if (tc.oncomingHoldTimer <= 0) tc.oncomingAwaitRev = false;
        }

        const kAhead = Math.abs(world.sampleRoad(tc.s + dir * 24, tc.rf).k);
        // Realistic per-vehicle mountain cornering pace + superbike random bursts + post-overtake pull-away!
        const isBursting = (tc.burstTimer > 0 && tc.vIdx === 1);
        const isPostPass = (tc.postPassBoostTimer > 0);
        const curveMul = tc.vIdx === 1
          ? (isBursting || isPostPass ? 1.72 : 1.48)
          : (tc.vIdx === 0 ? 1.22 : (tc.vIdx >= 5 ? 0.80 : (isPostPass ? 1.18 : 1.0)));
        const isPassing = (tc.passTargetId >= 0 || tc.passPlayer);
        const passBoost = isPassing ? 1.24 : (isPostPass ? 1.22 : 1.0);
        const burstAdd = isBursting ? tc.burstExtra : 0;
        const postAdd = isPostPass ? (tc.vIdx === 1 ? 4.4 : 2.6) : 0;
        const yieldDrop = tc.yieldSlowTimer > 0 ? 1.6 : 0;
        const curveCap = Math.max(5.8, (0.52 * curveMul * passBoost) / Math.sqrt(kAhead + 0.00042));
        const desiredSpd = Math.min(tc.vIdx === 1 ? 29.8 : 24.0, Math.max(5.5, tc.baseSpeed * passBoost + burstAdd + postAdd - yieldDrop));
        let targetV = Math.min(desiredSpd, curveCap);
        let minGap = 6.0;
        let followGap = 11.2;
        let blocker = null;
        let sumHalfL = 0;

        // Cancel motorcycle pass if player is blocking the active passing strip ahead or NPC is holding
        if (tc.oncomingHoldTimer > 0) {
          tc.passTargetId = -1;
          tc.passPlayer = false;
        } else if (tc.passTargetId >= 0) {
          const pRelPass = (phys.s - tc.s) * dir;
          if (pRelPass > -6 && pRelPass < 24 && Math.abs(phys.d - dir * 1.02) < pSp.halfW + tSp.halfW + 0.16) {
            tc.passTargetId = -1;
            tc.targetD = dir * 2.05;
          }
        } else if (tc.passPlayer) {
          // If player drifts into the NPC's passing strip, abort pass safely and brake cleanly behind player!
          const passD = dir * (tc.passSide < 0 ? 1.00 : 3.06);
          if (Math.abs(phys.d - passD) < pSp.halfW + tSp.halfW + 0.12) {
            tc.passPlayer = false;
            tc.targetD = dir * 2.05;
          }
        }

        // Find the nearest vehicle ahead (NPC OR blocking Player!) whose lateral footprint overlaps tc's path
        let blockerS = 0;
        let blockerSpeed = 0;
        let blockedByPlayer = false;
        let bestCenterDist = 1e9;
        for (let j = i - 1; j >= 0; j--) {
          const cand = lane[j];
          const cSp = VEHICLE_SPECS[cand.vIdx];
          const latPad = (tSp.isMoto && cSp.isMoto) ? 0.22 : 0.30;
          const latOverlap = Math.abs(tc.d - cand.d) < (tSp.halfW + cSp.halfW + latPad);
          if (!latOverlap) continue;
          blocker = cand;
          blockerS = cand.s;
          blockerSpeed = Math.max(0, cand.speed);
          sumHalfL = cSp.halfL + tSp.halfL;
          bestCenterDist = (cand.s - tc.s) * dir;
          const sameConvoy = tc.convoyId > 0 && tc.convoyId === cand.convoyId;
          minGap = sameConvoy ? 3.8 : (tSp.isMoto && cSp.isMoto ? 3.4 : 6.0);
          followGap = sameConvoy ? 5.6 : (tSp.isMoto && cSp.isMoto ? 6.2 : 11.2);
          break;
        }

        // Tighter lateral detection margin so skilled players can squeeze past NPCs cleanly without triggering phantom braking!
        const pCenterDist = (phys.s - tc.s) * dir;
        const pLatOverlap = Math.abs(tc.d - phys.d) < ((tSp.halfW + pSp.halfW) * 0.88 + 0.08);
        if (pCenterDist > 0.2 && pLatOverlap && pCenterDist < bestCenterDist) {
          // For oncoming traffic facing the player, NEVER treat a reversing player as moving forward to chase!
          const relPlayerSpd = isOncomingLane ? 0 : Math.max(0, phys.v * pDirNow * dir);
          blocker = { s: phys.s, speed: relPlayerSpd };
          blockerS = phys.s;
          blockerSpeed = relPlayerSpd;
          sumHalfL = pSp.halfL + tSp.halfL;
          minGap = 3.0;
          followGap = 8.2;
          blockedByPlayer = true;
          // Even in a close nose-to-nose face-off without heavy overlap, starting reverse triggers the 5s hold!
          if (isOncomingLane && (pCenterDist - sumHalfL) < 2.6 && phys.v < -0.15 && tc.oncomingHoldTimer <= 0) {
            tc.oncomingHoldTimer = 5.0;
            tc.oncomingAwaitRev = false;
          }
        }

        if (tc.oncomingHoldTimer > 0) {
          // Strictly stay stationary for the full 5-second oncoming reverse/yield window!
          targetV = 0;
          tc.speed = 0;
          tc.braking = true;
        } else {
          if (blocker) {
            const bumperGap = (blockerS - tc.s) * dir - sumHalfL;
            const lookDist = followGap + 28.0;
            if (bumperGap < lookDist) {
              if (blockerSpeed < 0.8 && bumperGap <= followGap + 1.5) {
                targetV = 0;
              } else if (bumperGap <= minGap + 0.35) {
                targetV = Math.min(targetV, Math.max(0, blockerSpeed * 0.85));
              } else if (bumperGap <= followGap) {
                const t = Math.max(0, (bumperGap - minGap) / Math.max(0.5, followGap - minGap));
                targetV = Math.min(targetV, blockerSpeed + (targetV - blockerSpeed) * (t * 0.35));
              } else {
                const blend = (bumperGap - followGap) / 28.0;
                targetV = Math.min(targetV, blockerSpeed + (targetV - blockerSpeed) * blend);
              }
            }
          }

          targetV = Math.max(0, targetV);
          if (targetV < tc.speed) {
            const decelRate = blockedByPlayer ? 16.5 : 11.5;
            tc.speed = Math.max(targetV, tc.speed - decelRate * rawDt);
          } else {
            // Superbikes bursting or pulling away after an overtake accelerate briskly!
            const accelRate = (tc.vIdx === 1 && (isBursting || isPassing || isPostPass))
              ? 7.8
              : (isPostPass || isPassing ? 5.8 : 3.9);
            tc.speed = Math.min(targetV, tc.speed + accelRate * rawDt);
          }
          if (tc.speed < 0.05 && targetV < 0.05) tc.speed = 0;
          tc.speed = Math.max(0, tc.speed);
          tc.s += dir * tc.speed * rawDt;

          // Hard 2D non-overlap clamp against EVERY laterally overlapping vehicle ahead — NEVER pushes tc backwards!
          if (blocker) {
            const minCenter = sumHalfL + minGap;
            const curCenter = (blockerS - tc.s) * dir;
            if (curCenter < minCenter) {
              const clampedS = blockerS - dir * minCenter;
              tc.s = dir === 1 ? Math.max(prevS, clampedS) : Math.min(prevS, clampedS);
              tc.speed = Math.max(0, Math.min(tc.speed, blockerSpeed));
              if (blockerSpeed < 0.5 || curCenter < sumHalfL + 0.5) tc.speed = 0;
            }
            const finalGap = (blockerS - tc.s) * dir - sumHalfL;
            tc.braking = (blockedByPlayer && finalGap < followGap + 14.0) ||
              (tc.speed < 0.4 && finalGap < followGap + 8.0) ||
              (tc.speed < tc.baseSpeed - 1.1 && finalGap < followGap + 10.0) ||
              (finalGap < followGap + 1.5 && tc.speed > blockerSpeed - 0.3);
          } else {
            tc.braking = targetV < tc.speed - 0.6;
          }
        }
        // Final mathematical no-reverse guard on NPC before rendering/collision
        if ((tc.s - prevS) * dir < 0) tc.s = prevS;
        if (tc.speed < 0) tc.speed = 0;
        tc.spin += (tc.speed / tSp.wheelR) * rawDt;

        // Tighter mountain-touge squeeze-past clearance: trim outer mirror padding (~20%) so skilled players can thread past NPCs cleanly!
        const sumL = (pSp.halfL + tSp.halfL) * 0.92;
        const sumW = (pSp.halfW + tSp.halfW) * 0.80;
        const dxS = phys.s - tc.s;
        const dxD = phys.d - tc.d;
        if (Math.abs(dxS) < sumL && Math.abs(dxD) < sumW) {
          // Contact with an oncoming NPC locks it completely for 5.0s (refreshing to 5.0s once player starts reversing!)
          if (isOncomingLane) {
            tc.speed = 0;
            tc.braking = true;
            tc.oncomingHoldTimer = 5.0;
            tc.oncomingAwaitRev = (phys.v >= -0.15);
          }
          const penS = sumL - Math.abs(dxS);
          const penD = sumW - Math.abs(dxD);
          if (penS <= penD + 0.40) {
            // Longitudinal bumper contact: NPC holds ground (NEVER reverses); player stops cleanly against bumper!
            const sSign = dxS >= 0 ? 1 : -1;
            const pDir = phys.dir || 1;
            const npcAheadOfPlayer = (tc.s - phys.s) * pDir > 0;
            if ((phys.s - tc.s) * dir > 0) {
              tc.speed = 0;
              tc.braking = true;
            }
            phys.s = tc.s + sSign * (sumL + 0.04);
            const vTowardNpc = phys.v * pDir * (-sSign);
            if (vTowardNpc > 0) {
              const npcAlongPlayer = tc.speed * dir * pDir;
              const relImpactV = vTowardNpc - Math.max(0, npcAlongPlayer);
              if (relImpactV > 4.2) {
                phys.camShake = Math.min(0.35, phys.camShake + Math.min(0.24, relImpactV * 0.022));
                phys._emitSparks(0);
                const locZ = npcAheadOfPlayer ? (phys.spec.halfL * 0.92) : (-phys.spec.halfL * 0.92);
                const locX = Math.max(-phys.spec.halfW, Math.min(phys.spec.halfW, (tc.d - phys.d) * pDir * 0.65));
                phys.registerImpact(locX, 0.58, locZ, relImpactV, false);
              }
              phys.v = npcAheadOfPlayer
                ? Math.min(phys.v, Math.max(0, npcAlongPlayer))
                : Math.max(0, phys.v);
            }
            phys._syncPose();
          } else {
            // Pure gentle side-brush: tight mirror-clearance slide without launching sideways
            const dSign = dxD >= 0 ? 1 : -1;
            const pDir = phys.dir || 1;
            phys.d = tc.d + dSign * (sumW + 0.02);
            phys.clampToWalls();
            phys._syncPose();
            if (Math.abs(phys.v) > 6.5) {
              phys.registerImpact(-dSign * pDir * phys.spec.halfW * 0.92, 0.56, phys.spec.halfL * 0.25, Math.abs(phys.v) * 0.24, true);
            }
            phys.v *= 0.96;
          }
        }
      }

      // 4) Safe wrap-around at route ends: place strictly BEHIND the rearmost vehicle in this lane!
      const lead = lane[0];
      if (lead && ((dir === 1 && lead.s > world.lengthM - 55) || (dir === -1 && lead.s < 40))) {
        const tail = lane[lane.length - 1];
        const sumH = VEHICLE_SPECS[lead.vIdx].halfL + VEHICLE_SPECS[tail.vIdx].halfL;
        if (dir === 1) {
          const safeStart = Math.min(60, tail.s - sumH - 18);
          if (safeStart >= 15) {
            lead.s = safeStart;
            lead.d = 2.05;
            lead.targetD = 2.05;
            lead.passTargetId = -1;
            lead.oncomingHoldTimer = 0;
            lead.oncomingAwaitRev = false;
            lead.postPassBoostTimer = 0;
            lead.overtakeCooldown = 0;
            lead.yieldSlowTimer = 0;
            lead.speed = Math.min(lead.baseSpeed, tail.speed);
          }
        } else {
          const safeStart = Math.max(world.lengthM - 80, tail.s + sumH + 18);
          if (safeStart <= world.lengthM - 25) {
            lead.s = safeStart;
            lead.d = -2.05;
            lead.targetD = -2.05;
            lead.passTargetId = -1;
            lead.oncomingHoldTimer = 0;
            lead.oncomingAwaitRev = false;
            lead.postPassBoostTimer = 0;
            lead.overtakeCooldown = 0;
            lead.yieldSlowTimer = 0;
            lead.speed = Math.min(lead.baseSpeed, tail.speed);
          }
        }
      }
    }
  }

  // ===== SPEED CAMERAS (8 TAIWAN FIXED RADAR POLES + SHUTTER ANIMATION + LIVE EVIDENCE PHOTO GALLERY) =====
  let ticketCount = 0;
  let totalFines = 0;
  let flashTimer = 0;
  let radarBannerTimer = 0;
  let radarBannerText = '';
  let radarBannerMode = '';
  let camFired = new Uint8Array(world.speedCameras.length);
  let prevPlayerS = phys.s;

  const ticketPhotos = []; // { id, km, limit, kmh, over, fine, vehicle, weather, timeStr, dataUrl }
  let pendingPhoto = null;
  let photoModalOpen = false;
  let activePhotoIdx = 0;
  let photoToastTimer = 0;
  let shutterTimer = 0;

  const elShutterFrame  = document.getElementById('shutter-frame');
  const elBtnPhotos     = document.getElementById('btn-photos');
  const elPhotoBadge    = document.getElementById('photo-badge');
  const elPhotoToast    = document.getElementById('photo-toast');
  const elPhotoToastImg = document.getElementById('photo-toast-img');
  const elPhotoToastSpd = document.getElementById('photo-toast-spd');
  const elPhotoModal    = document.getElementById('photo-modal');
  const elPmSummary     = document.getElementById('pm-summary');
  const elPmEmpty       = document.getElementById('pm-empty');
  const elPmContent     = document.getElementById('pm-content');
  const elPmFrame       = document.getElementById('pm-frame');
  const elPmImg         = document.getElementById('pm-img');
  const elPmZoomBtn     = document.getElementById('pm-zoom-btn');
  const elPmSaveHint    = document.getElementById('pm-save-hint');
  const elPmInfo        = document.getElementById('pm-info');
  const elPmThumbs      = document.getElementById('pm-thumbs');
  const elPmPrev        = document.getElementById('pm-prev');
  const elPmNext        = document.getElementById('pm-next');
  const elPmDl          = document.getElementById('pm-dl');
  const elOptOpenPhotos = document.getElementById('opt-open-photos');
  const elOptPhotosSub  = document.getElementById('opt-photos-sub');
  const elLightbox      = document.getElementById('photo-lightbox');
  const elLbStage       = document.getElementById('lb-stage');
  const elLbImg         = document.getElementById('lb-img');
  const elLbCaption     = document.getElementById('lb-caption');
  const elLbOut         = document.getElementById('lb-out');
  const elLbLvl         = document.getElementById('lb-lvl');
  const elLbIn          = document.getElementById('lb-in');
  const elLbReset       = document.getElementById('lb-reset');
  const elLbDl          = document.getElementById('lb-dl');
  const elLbClose       = document.getElementById('lb-close');

  // HD 800x450 Speed-Camera Evidence Capture Canvas
  const capCanvas = document.createElement('canvas');
  capCanvas.width = 800;
  capCanvas.height = 450;
  const capCtx = capCanvas.getContext('2d');

  // Full-Screen Interactive Lightbox Zoom Viewer (1.0x .. 4.0x via Buttons, Pinch, Wheel, Tap & Pan!)
  let lightboxOpen = false;
  let lbZoom = 1.0, lbPanX = 0, lbPanY = 0;
  let lbDrag = false, lbDragX = 0, lbDragY = 0, lbDragged = 0;
  let lbPinchDist = 0, lbPinchBaseZoom = 1.0;

  function applyLightboxTransform() {
    if (!elLbImg || !elLbStage) return;
    lbZoom = Math.max(1.0, Math.min(4.0, lbZoom));
    if (lbZoom <= 1.02) { lbZoom = 1.0; lbPanX = 0; lbPanY = 0; }
    const maxPanX = (elLbStage.clientWidth  || 480) * (lbZoom - 1) * 0.48;
    const maxPanY = (elLbStage.clientHeight || 280) * (lbZoom - 1) * 0.48;
    lbPanX = Math.max(-maxPanX, Math.min(maxPanX, lbPanX));
    lbPanY = Math.max(-maxPanY, Math.min(maxPanY, lbPanY));
    elLbImg.style.transform = `translate(${lbPanX.toFixed(1)}px, ${lbPanY.toFixed(1)}px) scale(${lbZoom.toFixed(2)})`;
    if (elLbLvl) elLbLvl.textContent = `🔍 ${lbZoom.toFixed(1)}x`;
  }
  function openLightbox() {
    const p = ticketPhotos[activePhotoIdx];
    if (!p || !elLightbox || !elLbImg) return;
    lightboxOpen = true;
    elLbImg.src = p.dataUrl;
    if (elLbCaption) elLbCaption.textContent = `台9線 ${p.km} · 實測 ${p.kmh} km/h（限速 ${p.limit}）· ${p.vehicle}`;
    lbZoom = 1.6; lbPanX = 0; lbPanY = 0; // Opens immediately magnified full-screen for crystal-clear inspection!
    elLightbox.classList.add('open');
    applyLightboxTransform();
  }
  function closeLightbox() {
    lightboxOpen = false;
    lbZoom = 1.0; lbPanX = 0; lbPanY = 0;
    elLightbox?.classList.remove('open');
    applyLightboxTransform();
  }
  function resetPhotoZoom() { closeLightbox(); }

  if (elPmZoomBtn) elPmZoomBtn.addEventListener('click', (e) => { e.stopPropagation(); openLightbox(); });
  if (elPmFrame)   elPmFrame.addEventListener('click', (e) => { e.stopPropagation(); openLightbox(); });
  if (elLbClose)   elLbClose.addEventListener('click', (e) => { e.stopPropagation(); closeLightbox(); });
  if (elLbIn)      elLbIn.addEventListener('click', (e) => { e.stopPropagation(); lbZoom = Math.min(4.0, lbZoom + 0.6); applyLightboxTransform(); });
  if (elLbOut)     elLbOut.addEventListener('click', (e) => { e.stopPropagation(); lbZoom = Math.max(1.0, lbZoom - 0.6); applyLightboxTransform(); });
  if (elLbReset)   elLbReset.addEventListener('click', (e) => { e.stopPropagation(); lbZoom = 1.0; lbPanX = 0; lbPanY = 0; applyLightboxTransform(); });
  if (elLbLvl)     elLbLvl.addEventListener('click', (e) => {
    e.stopPropagation();
    lbZoom = lbZoom < 1.5 ? 1.8 : (lbZoom < 2.4 ? 2.6 : (lbZoom < 3.4 ? 3.6 : 1.0));
    if (lbZoom <= 1.01) { lbPanX = 0; lbPanY = 0; }
    applyLightboxTransform();
  });
  if (elLbStage) {
    elLbStage.addEventListener('wheel', (e) => {
      if (!lightboxOpen) return;
      e.preventDefault();
      lbZoom = Math.max(1.0, Math.min(4.0, lbZoom + (e.deltaY < 0 ? 0.35 : -0.35)));
      applyLightboxTransform();
    }, { passive: false });
    elLbStage.addEventListener('touchstart', (e) => {
      if (!lightboxOpen) return;
      if (e.touches.length === 2) {
        e.preventDefault();
        lbDrag = false;
        lbPinchDist = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY) || 1;
        lbPinchBaseZoom = lbZoom;
      }
    }, { passive: false });
    elLbStage.addEventListener('touchmove', (e) => {
      if (!lightboxOpen) return;
      if (e.touches.length === 2 && lbPinchDist > 0) {
        e.preventDefault();
        const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
        lbZoom = Math.max(1.0, Math.min(4.0, lbPinchBaseZoom * (d / lbPinchDist)));
        applyLightboxTransform();
      }
    }, { passive: false });
    elLbStage.addEventListener('touchend', (e) => { if (e.touches.length < 2) lbPinchDist = 0; });
    elLbStage.addEventListener('pointerdown', (e) => {
      if (!lightboxOpen || lbPinchDist > 0) return;
      lbDrag = true; lbDragX = e.clientX; lbDragY = e.clientY; lbDragged = 0;
      elLbStage.classList.add('dragging');
    });
    window.addEventListener('pointermove', (e) => {
      if (!lbDrag || !lightboxOpen || lbPinchDist > 0) return;
      const dx = e.clientX - lbDragX, dy = e.clientY - lbDragY;
      lbDragX = e.clientX; lbDragY = e.clientY;
      lbDragged += Math.hypot(dx, dy);
      if (lbZoom > 1.01) { lbPanX += dx; lbPanY += dy; applyLightboxTransform(); }
    });
    window.addEventListener('pointerup', () => {
      if (!lbDrag) return;
      lbDrag = false;
      elLbStage.classList.remove('dragging');
      if (lbDragged < 8 && lightboxOpen) {
        lbZoom = lbZoom < 1.5 ? 2.0 : (lbZoom < 2.7 ? 3.2 : 1.0);
        if (lbZoom <= 1.01) { lbPanX = 0; lbPanY = 0; }
        applyLightboxTransform();
      }
    });
  }

  // Mobile-friendly Save / Share to Phone Gallery (Web Share File -> Blob Download -> Long-press fallback)
  let saveHintTimer = 0;
  function showSaveHint(msg) {
    if (!elPmSaveHint) return;
    elPmSaveHint.textContent = msg;
    elPmSaveHint.classList.add('show');
    clearTimeout(saveHintTimer);
    saveHintTimer = setTimeout(() => elPmSaveHint?.classList.remove('show'), 4500);
  }
  async function downloadActivePhoto() {
    const p = ticketPhotos[activePhotoIdx];
    if (!p || !p.dataUrl) return;
    const filename = `beiyi_${p.km}_${p.kmh}kmh.jpg`;
    try {
      const binStr = atob(p.dataUrl.split(',')[1]);
      const u8 = new Uint8Array(binStr.length);
      for (let i = 0; i < binStr.length; i++) u8[i] = binStr.charCodeAt(i);
      const blob = new Blob([u8], { type: 'image/jpeg' });
      const file = new File([blob], filename, { type: 'image/jpeg' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: `北宜測速舉發照 ${p.km} (${p.kmh} km/h)` });
          showSaveHint('已開啟手機分享／儲存相簿選單！');
          return;
        } catch (err) {
          if (err && err.name === 'AbortError') return;
        }
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      showSaveHint(`已下載 ${filename}！若預覽器攔截下載，請長按照片直接儲存。`);
    } catch {
      showSaveHint('請直接長按上方超速照片即可儲存至手機相簿！');
    }
  }
  if (elPmDl) elPmDl.addEventListener('click', (e) => { e.stopPropagation(); downloadActivePhoto(); });
  if (elLbDl) elLbDl.addEventListener('click', (e) => { e.stopPropagation(); downloadActivePhoto(); });

  function formatNowStr() {
    const d = new Date();
    const p2 = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}/${p2(d.getMonth() + 1)}/${p2(d.getDate())} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;
  }

  function updatePhotoCounters() {
    const n = ticketPhotos.length;
    if (elBtnPhotos) elBtnPhotos.classList.toggle('has-photos', n > 0);
    if (elPhotoBadge) elPhotoBadge.textContent = String(n);
    if (elOptPhotosSub) {
      elOptPhotosSub.textContent = n > 0
        ? `已拍攝 ${n} 張超速照 · 累計罰鍰 NT$${totalFines.toLocaleString()}`
        : '目前尚無違規紀錄（0 張）';
    }
  }

  function showPhotoToast(photo) {
    if (!elPhotoToast || !elPhotoToastImg) return;
    elPhotoToastImg.src = photo.dataUrl;
    if (elPhotoToastSpd) elPhotoToastSpd.textContent = `${photo.kmh} KM/H (${photo.km})`;
    elPhotoToast.classList.remove('show', 'exit');
    void elPhotoToast.offsetWidth; // restart Polaroid snap animation cleanly!
    elPhotoToast.classList.add('show');
    clearTimeout(photoToastTimer);
    photoToastTimer = setTimeout(() => {
      if (!elPhotoToast) return;
      elPhotoToast.classList.add('exit');
      setTimeout(() => elPhotoToast?.classList.remove('show', 'exit'), 360);
    }, 4600);
  }

  function renderPhotoModal() {
    if (!elPhotoModal) return;
    elPhotoModal.classList.toggle('open', photoModalOpen);
    if (!photoModalOpen) return;
    resetPhotoZoom();
    elPmSaveHint?.classList.remove('show');
    const n = ticketPhotos.length;
    if (elPmSummary) elPmSummary.textContent = `累計舉發 ${ticketCount} 張 · 總罰鍰 NT$${totalFines.toLocaleString()}`;
    if (n === 0) {
      if (elPmEmpty) elPmEmpty.style.display = 'block';
      if (elPmContent) elPmContent.style.display = 'none';
      if (elPmPrev) elPmPrev.disabled = true;
      if (elPmNext) elPmNext.disabled = true;
      if (elPmDl) elPmDl.style.display = 'none';
      return;
    }
    activePhotoIdx = Math.max(0, Math.min(n - 1, activePhotoIdx));
    const p = ticketPhotos[activePhotoIdx];
    if (elPmEmpty) elPmEmpty.style.display = 'none';
    if (elPmContent) elPmContent.style.display = 'flex';
    if (elPmImg) elPmImg.src = p.dataUrl;
    if (elPmInfo) {
      elPmInfo.innerHTML =
        `<div>舉發地點：<b>台9線 ${p.km}</b></div>` +
        `<div>舉發車種：<b>${p.vehicle}</b></div>` +
        `<div>實測／限速：<span class="red">${p.kmh}</span> / ${p.limit} km/h (+${p.over})</div>` +
        `<div>法定罰鍰：<span class="red">NT$${p.fine.toLocaleString()}</span></div>` +
        `<div>拍攝鏡頭：<b>固定測速桿鏡頭</b></div>` +
        `<div>採證編號：<b>#BY-${String(p.id).padStart(3, '0')}</b></div>`;
    }
    if (elPmDl) elPmDl.style.display = 'inline-flex';
    if (elPmPrev) elPmPrev.disabled = activePhotoIdx <= 0;
    if (elPmNext) elPmNext.disabled = activePhotoIdx >= n - 1;
    if (elPmThumbs) {
      elPmThumbs.innerHTML = '';
      for (let i = 0; i < n; i++) {
        const tp = ticketPhotos[i];
        const b = document.createElement('button');
        b.className = 'pm-thumb' + (i === activePhotoIdx ? ' active' : '');
        b.innerHTML = `<img src="${tp.dataUrl}" alt="${tp.km}"/><span>${tp.kmh}</span>`;
        b.onclick = () => { activePhotoIdx = i; renderPhotoModal(); };
        elPmThumbs.appendChild(b);
      }
    }
  }

  function openPhotoModal(idx = ticketPhotos.length - 1) {
    menuOpen = false;
    photoModalOpen = true;
    activePhotoIdx = Math.max(0, idx);
    clearAllTouchState();
    elPhotoToast?.classList.remove('show', 'exit');
    syncUI();
    renderPhotoModal();
  }
  function closePhotoModal() {
    photoModalOpen = false;
    resetPhotoZoom();
    if (elPhotoModal) elPhotoModal.classList.remove('open');
    syncUI();
  }

  function captureSpeedPhoto(meta) {
    if (!capCtx || !canvas.width || !canvas.height) return;
    const cw = capCanvas.width, ch = capCanvas.height;
    const sw = canvas.width, sh = canvas.height;
    const srcAsp = sw / sh, dstAsp = cw / ch;
    let sx = 0, sy = 0, sW = sw, sH = sh;
    if (srcAsp > dstAsp) {
      sW = Math.round(sh * dstAsp);
      sx = Math.round((sw - sW) * 0.5);
    } else {
      sH = Math.round(sw / dstAsp);
      sy = Math.round((sh - sH) * 0.5);
    }
    capCtx.fillStyle = '#020617';
    capCtx.fillRect(0, 0, cw, ch);
    capCtx.drawImage(canvas, sx, sy, sW, sH, 0, 0, cw, ch);

    // Subtle strobe flash glow + CCTV vignette + scanlines
    capCtx.fillStyle = 'rgba(255,255,255,0.06)';
    capCtx.fillRect(0, 0, cw, ch);
    const vig = capCtx.createRadialGradient(cw * 0.5, ch * 0.5, cw * 0.24, cw * 0.5, ch * 0.5, cw * 0.65);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.42)');
    capCtx.fillStyle = vig;
    capCtx.fillRect(0, 0, cw, ch);

    // Red radar target reticle brackets centered on the speeding vehicle (pole lens aims directly at player!)
    const rx = cw * 0.5, ry = ch * 0.50, rw = 196, rh = 132;
    capCtx.strokeStyle = 'rgba(239,68,68,0.92)';
    capCtx.lineWidth = 3;
    const br = 22;
    const corners = [
      [rx - rw * 0.5, ry - rh * 0.5, 1, 1],
      [rx + rw * 0.5, ry - rh * 0.5, -1, 1],
      [rx - rw * 0.5, ry + rh * 0.5, 1, -1],
      [rx + rw * 0.5, ry + rh * 0.5, -1, -1],
    ];
    for (const [cx0, cy0, dx, dy] of corners) {
      capCtx.beginPath();
      capCtx.moveTo(cx0 + dx * br, cy0);
      capCtx.lineTo(cx0, cy0);
      capCtx.lineTo(cx0, cy0 + dy * br);
      capCtx.stroke();
    }
    capCtx.fillStyle = 'rgba(220,38,38,0.92)';
    capCtx.fillRect(rx - 86, ry - rh * 0.5 - 26, 172, 22);
    capCtx.fillStyle = '#fff';
    capCtx.font = 'bold 14px monospace';
    capCtx.textAlign = 'center';
    capCtx.fillText(`RADAR LOCK ${meta.kmh} KM/H`, rx, ry - rh * 0.5 - 10);

    // Authentic Taiwan Police Fixed Radar CCTV Top & Bottom Telemetry Bars
    const timeStr = formatNowStr();
    capCtx.fillStyle = 'rgba(5,8,15,0.88)';
    capCtx.fillRect(0, 0, cw, 38);
    capCtx.fillRect(0, ch - 34, cw, 34);
    capCtx.textAlign = 'left';
    capCtx.font = 'bold 16px monospace';
    capCtx.fillStyle = '#f8fafc';
    capCtx.fillText(`宜蘭縣警局 固定式測速桿  台9線 ${meta.km}`, 14, 25);
    capCtx.textAlign = 'right';
    capCtx.fillStyle = '#fde047';
    capCtx.fillText(`限速:${meta.limit}`, cw - 175, 25);
    capCtx.fillStyle = '#f87171';
    capCtx.fillText(`實測:${meta.kmh}KM/H`, cw - 14, 25);

    capCtx.textAlign = 'left';
    capCtx.font = 'bold 14px monospace';
    capCtx.fillStyle = '#cbd5e1';
    capCtx.fillText(`${timeStr}  ${meta.vehicle}`, 14, ch - 11);
    capCtx.textAlign = 'right';
    capCtx.fillStyle = '#fca5a5';
    capCtx.fillText(`超速+${meta.over}  罰鍰 NT$${meta.fine.toLocaleString()}  #BY-${String(meta.id).padStart(3, '0')}`, cw - 14, ch - 11);

    const dataUrl = capCanvas.toDataURL('image/jpeg', 0.86);
    const rec = { ...meta, timeStr, dataUrl };
    ticketPhotos.push(rec);
    if (ticketPhotos.length > 24) ticketPhotos.shift();
    updatePhotoCounters();
    showPhotoToast(rec);
  }

  function triggerCameraFlash() {
    flashTimer = 0.42;
    audio.playShutter();
    if (elShutterFrame) {
      elShutterFrame.classList.remove('snap');
      void elShutterFrame.offsetWidth;
      elShutterFrame.classList.add('snap');
      clearTimeout(shutterTimer);
      shutterTimer = setTimeout(() => elShutterFrame?.classList.remove('snap'), 290);
    }
  }
  function updateSpeedCameras(dt) {
    if (flashTimer > 0) {
      flashTimer = Math.max(0, flashTimer - dt);
      let op = 0;
      if (flashTimer > 0.33) op = 0.92;
      else if (flashTimer > 0.24) op = 0.0;
      else if (flashTimer > 0.14) op = 0.80;
      else op = (flashTimer / 0.14) * 0.45;
      if (elFlashFx) elFlashFx.style.opacity = op.toFixed(2);
    } else if (elFlashFx && elFlashFx.style.opacity !== '0') {
      elFlashFx.style.opacity = '0';
    }
    if (radarBannerTimer > 0) radarBannerTimer = Math.max(0, radarBannerTimer - dt);

    const cams = world.speedCameras;
    const pDir = phys.dir || 1;
    for (let i = 0; i < cams.length; i++) {
      const sc = cams[i];
      // Classic Taiwan rear-shooting radar loop zone sits 10.5m past the fixed speed camera pole in travel direction!
      const triggerS = sc.s + pDir * 10.5;
      if (Math.abs(phys.s - triggerS) > 220) camFired[i] = 0;
      const crossed = pDir === 1
        ? (prevPlayerS <= triggerS && phys.s >= triggerS)
        : (prevPlayerS >= triggerS && phys.s <= triggerS);
      if (radarOn && !camFired[i] && crossed) {
        camFired[i] = 1;
        const kmh = Math.round(Math.abs(phys.v) * 3.6);
        if (kmh > sc.limit + 3) {
          triggerCameraFlash();
          const over = kmh - sc.limit;
          const fine = over >= 40 ? 12000 : (over >= 20 ? 2400 : 1800);
          ticketCount++;
          totalFines += fine;
          // Exact 3D world position of the fixed speed camera radar lens on the roadside pole!
          const rfPole = world.sampleRoad(sc.s, {});
          const poleEye = [
            rfPole.x + rfPole.rx * 4.75 + rfPole.ux * 3.10,
            rfPole.y + rfPole.ry * 4.75 + rfPole.uy * 3.10,
            rfPole.z + rfPole.rz * 4.75 + rfPole.uz * 3.10,
          ];
          const poleTgt = [
            phys.pos[0],
            phys.pos[1] + (phys.spec.halfL > 3.0 ? 1.45 : 0.72),
            phys.pos[2],
          ];
          pendingPhoto = {
            id: ticketCount,
            km: sc.km,
            limit: sc.limit,
            kmh,
            over,
            fine,
            vehicle: phys.spec.name,
            weather: TIME_MODES[timeIdx].name,
            poleEye,
            poleTgt,
          };
          radarBannerText = `📸 ${sc.km} 超速拍照！${kmh} km/h（限速 ${sc.limit}）· 罰鍰 NT$${fine.toLocaleString()} (累計${ticketCount}張)`;
          radarBannerMode = 'ticket';
          radarBannerTimer = 3.6;
        } else {
          radarBannerText = `✓ ${sc.km} 測速通過 · ${kmh} km/h（限速 ${sc.limit}）`;
          radarBannerMode = 'ok';
          radarBannerTimer = 2.0;
        }
      }
    }
    prevPlayerS = phys.s;
  }

  const keys = Object.create(null);
  const touchInput = { gas: false, brake: false, left: false, right: false, handbrake: false, steerAnalog: 0 };

  const camEye = [0, 0, 0];
  const camTgt = [0, 0, 0];
  function snapCamera() {
    const sp = phys.spec;
    const port = curW < curH;
    const back = port ? sp.camBackPort : sp.camBack;
    const hUp  = port ? sp.camHighPort : sp.camHigh;
    camEye[0] = phys.pos[0] - phys.fwd[0] * back;
    camEye[1] = phys.pos[1] + hUp;
    camEye[2] = phys.pos[2] - phys.fwd[2] * back;
    camTgt[0] = phys.pos[0] + phys.fwd[0] * 14;
    camTgt[1] = phys.pos[1] + (sp.halfL > 3.0 ? 1.85 : 0.95);
    camTgt[2] = phys.pos[2] + phys.fwd[2] * 14;
  }
  snapCamera();
  function setCam(mode) {
    camMode = ((mode % 4) + 4) % 4;
    snapCamera();
    sceneDirty = true;
    syncUI();
  }
  let routeDir = 1; // +1 = 石牌→頭城(下坡), -1 = 頭城→石牌(反向出發上坡)

  // ===== RACING START LIGHTS COUNTDOWN (RED -> GREEN) & FINISH LINE CELEBRATION =====
  const elStartLights = document.getElementById('start-lights');
  const elSlBulbs = [0, 1, 2, 3, 4].map(i => document.getElementById(`sl-b${i}`));
  const elSlText  = document.getElementById('sl-text');
  const elFinishBanner = document.getElementById('finish-banner');
  const elFbSub   = document.getElementById('fb-sub');
  const elFinishModal  = document.getElementById('finish-modal');
  const elFmTitle = document.getElementById('fm-title');
  const elFmRoute = document.getElementById('fm-route');
  const elFmRank  = document.getElementById('fm-rank');
  const elFmTime  = document.getElementById('fm-time');
  const elFmBest  = document.getElementById('fm-best');
  const elFmGrid  = document.getElementById('fm-grid');
  const elFmRetry = document.getElementById('fm-retry');
  const elFmRev   = document.getElementById('fm-reverse');
  const elFmPhotos = document.getElementById('fm-photos');

  let startTimer = -1; // -1 = inactive; 0..2.75 = red hold; 2.75..3.75 = GREEN GO!
  let startStage = -1;
  let finishTriggered = false;
  let finishTimer = 0;
  let finishModalOpen = false;
  let finishOrbitAngle = 0;

  function clearStartLights() {
    startTimer = -1;
    startStage = -1;
    if (elStartLights) elStartLights.classList.remove('show', 'go');
    for (const b of elSlBulbs) b?.classList.remove('red', 'green');
  }

  function startRaceCountdown() {
    clearFinishState();
    startTimer = 0;
    startStage = 0;
    if (elStartLights) {
      elStartLights.classList.remove('go');
      elStartLights.classList.add('show');
    }
    for (const b of elSlBulbs) b?.classList.remove('red', 'green');
    if (elSlText) {
      const m = world.meta;
      elSlText.textContent = routeDir === -1
        ? `⬆ ${m.endShort}反向起跑準備 · 可先拉轉！`
        : `⬇ ${m.startShort}${m.fwdDirTag}起跑準備 · 可先拉轉！`;
    }
  }

  function stepStartLights(dt) {
    if (startTimer < 0) return;
    startTimer += dt;
    let nextStage = 0;
    if (startTimer >= 3.75) {
      clearStartLights();
      return;
    } else if (startTimer >= 2.75) {
      nextStage = 4; // GREEN GO!
    } else if (startTimer >= 1.95) {
      nextStage = 3; // 5 RED (1)
    } else if (startTimer >= 1.25) {
      nextStage = 2; // 3 RED (2)
    } else if (startTimer >= 0.55) {
      nextStage = 1; // 1 RED (3)
    }
    if (nextStage !== startStage) {
      startStage = nextStage;
      if (nextStage === 1) {
        elSlBulbs[0]?.classList.add('red');
        if (elSlText) elSlText.textContent = '3 · 準備起步';
        audio.playStartBeep(false);
      } else if (nextStage === 2) {
        for (let i = 0; i < 3; i++) elSlBulbs[i]?.classList.add('red');
        if (elSlText) elSlText.textContent = '2 · 引擎待命';
        audio.playStartBeep(false);
      } else if (nextStage === 3) {
        for (let i = 0; i < 5; i++) elSlBulbs[i]?.classList.add('red');
        if (elSlText) elSlText.textContent = '1 · 蓄勢待發！';
        audio.playStartBeep(false);
      } else if (nextStage === 4) {
        for (let i = 0; i < 5; i++) {
          elSlBulbs[i]?.classList.remove('red');
          elSlBulbs[i]?.classList.add('green');
        }
        elStartLights?.classList.add('go');
        if (elSlText) elSlText.textContent = '🟢 GO!! 全力出發！';
        audio.playStartBeep(true);
        // Launch-control takeoff surge if driver revved during red lights!
        if (phys.throttle > 0.35 && phys.v < 1.5) {
          phys.v = phys.spec.id === 'superbike' ? 3.2 : (phys.spec.halfL > 3.0 ? 1.0 : 2.2);
          phys.backfire = Math.max(phys.backfire, 0.75);
        }
      }
    }
  }

  function clearFinishState() {
    finishTriggered = false;
    finishTimer = 0;
    finishModalOpen = false;
    finishOrbitAngle = 0;
    elFinishBanner?.classList.remove('show');
    elFinishModal?.classList.remove('open');
  }

  function formatRaceTime(sec) {
    const mm = Math.floor(sec / 60);
    const ss = (sec % 60).toFixed(1).padStart(4, '0');
    return `${String(mm).padStart(2, '0')}:${ss}`;
  }

  function openFinishModal() {
    if (!elFinishModal) return;
    finishModalOpen = true;
    elFinishBanner?.classList.remove('show');
    clearAllTouchState();
    const pDir = phys.dir || 1;
    const m = world.meta;
    const tStr = formatRaceTime(phys.runTime);
    const bestKey = `beiyi_best_${m.id}_${pDir === -1 ? 'rev' : 'fwd'}`;
    let isNewBest = false;
    let bestStr = tStr;
    try {
      const prev = parseFloat(localStorage.getItem(bestKey) || '0');
      if (phys.runTime > 5 && (!prev || phys.runTime < prev)) {
        localStorage.setItem(bestKey, String(phys.runTime));
        isNewBest = true;
      } else if (prev > 0) {
        bestStr = formatRaceTime(prev);
      }
    } catch {}
    const parScale = world.lengthM / 13194.0;
    const normT = phys.runTime / parScale;
    const rank = normT < 340 ? 'S+' : (normT < 460 ? 'S' : (normT < 620 ? 'A' : 'B'));
    if (elFmTitle) elFmTitle.textContent = pDir === -1 ? `🏁 抵達${m.startName}！` : `🏁 抵達${m.endName}！`;
    if (elFmRoute) elFmRoute.textContent = pDir === -1 ? `⬆ ${m.revDirTag} · ${m.revLabel}` : `⬇ ${m.fwdDirTag} · ${m.fwdLabel}`;
    if (elFmRank)  elFmRank.textContent  = rank;
    if (elFmTime)  elFmTime.textContent  = tStr;
    if (elFmBest)  elFmBest.textContent  = isNewBest ? '🏆 刷新最佳紀錄！' : `最佳紀錄 ${bestStr}`;
    if (elFmGrid) {
      elFmGrid.innerHTML =
        `<div class="fm-stat">使用載具<b>${phys.spec.icon} ${phys.spec.name}</b></div>` +
        `<div class="fm-stat">最高時速<b>${Math.round(phys.topSpeed)} KM/H</b></div>` +
        `<div class="fm-stat">甩尾總分<b>${Math.round(phys.totalDriftScore).toLocaleString()} PTS</b></div>` +
        `<div class="fm-stat">測速舉發<b class="${ticketCount > 0 ? 'red' : ''}">${ticketCount > 0 ? `${ticketCount} 張 · NT$${totalFines.toLocaleString()}` : '0 張 · 完美守法 🎉'}</b></div>`;
    }
    if (elFmRev) elFmRev.textContent = pDir === -1 ? `⬇ ${m.fwdDirTag}（${m.startShort}出發）` : `⬆ ${m.revDirTag}（${m.endShort}出發）`;
    if (elFmPhotos) elFmPhotos.style.display = ticketPhotos.length > 0 ? 'inline-flex' : 'none';
    elFinishModal.classList.add('open');
  }

  function stepFinishSequence(dt) {
    if (!phys.finished) return;
    if (!finishTriggered) {
      finishTriggered = true;
      finishTimer = 0;
      finishOrbitAngle = 0;
      clearStartLights();
      audio.playFinishFanfare();
      const m = world.meta;
      if (elFbSub) elFbSub.textContent = (phys.dir === -1)
        ? `抵達${m.startName}！成績 ${formatRaceTime(phys.runTime)}`
        : `抵達${m.endName}！成績 ${formatRaceTime(phys.runTime)}`;
      elFinishBanner?.classList.add('show');
    }
    finishTimer += dt;
    finishOrbitAngle += dt * 0.65;
    if (!finishModalOpen && finishTimer >= 1.85) {
      openFinishModal();
    }
  }

  const jumpTo = (s, idx = sectorIdx, dir = routeDir, withCountdown = false) => {
    routeDir = dir < 0 ? -1 : 1;
    sectorIdx = idx;
    clearFinishState();
    const clampedS = Math.max(24, Math.min(world.lengthM - 80, s));
    phys.reset(clampedS, routeDir);
    prevPlayerS = phys.s;
    camFired.fill(0);
    flyTimer = 0;
    camYawLag = 0;
    camRollDyn = 0;
    camFovDyn = 56;
    snapCamera();
    if (withCountdown && gamePhase === 'playing') startRaceCountdown();
    else clearStartLights();
    sceneDirty = true;
    syncUI();
  };
  function setDirection(dir, jumpStart = true) {
    const nextDir = dir < 0 ? -1 : 1;
    routeDir = nextDir;
    if (jumpStart) {
      if (nextDir === -1) jumpTo(world.lengthM - 85, 4, -1, true);
      else jumpTo(SECTORS[0].s, 0, 1, true);
    } else {
      jumpTo(phys.s, sectorIdx, nextDir, false);
    }
  }
  elFmRetry?.addEventListener('click', (e) => {
    e.stopPropagation();
    setDirection(routeDir, true);
  });
  elFmRev?.addEventListener('click', (e) => {
    e.stopPropagation();
    setDirection(-routeDir, true);
  });
  document.getElementById('fm-mainmenu')?.addEventListener('click', (e) => {
    e.stopPropagation();
    clearFinishState();
    openMainMenu('home');
  });
  elFmPhotos?.addEventListener('click', (e) => {
    e.stopPropagation();
    elFinishModal?.classList.remove('open');
    finishModalOpen = false;
    openPhotoModal();
  });
  function selectVehicle(idx) {
    vehicleIdx = ((idx % VEHICLE_SPECS.length) + VEHICLE_SPECS.length) % VEHICLE_SPECS.length;
    phys.setVehicle(VEHICLE_SPECS[vehicleIdx]);
    rebuildCockpit(VEHICLE_SPECS[vehicleIdx].id);
    snapCamera();
    sceneDirty = true;
    syncUI();
  }

  const takeManual = () => {
    if (gamePhase !== 'playing') return;
    if (autoDrive) { autoDrive = false; syncUI(); }
    audio.start();
  };

  // DOM References
  const elMainMenu     = document.getElementById('main-menu');
  const elMmHome       = document.getElementById('mm-home');
  const elMmGarage     = document.getElementById('mm-garage');
  const elMmRoute      = document.getElementById('mm-route');
  const elMmPrevExt    = document.getElementById('mm-prev-ext');
  const elMmPrevCk     = document.getElementById('mm-prev-ck');
  const elMmSumVeh     = document.getElementById('mm-sum-veh');
  const elMmSumRoute   = document.getElementById('mm-sum-route');
  const elMmSumEnv     = document.getElementById('mm-sum-env');
  const elMmStageVeh   = document.getElementById('mm-stage-veh');
  const elMmStageSub   = document.getElementById('mm-stage-sub');
  const elMmRecSub     = document.getElementById('mm-rec-sub');
  const elDrawerBackdrop = document.getElementById('drawer-backdrop');
  const elMapWrap  = document.getElementById('minimap-wrap');
  const elAutoPill = document.getElementById('auto-pill');
  const elBtnRot   = document.getElementById('btn-rot');
  const elBtnMap   = document.getElementById('btn-map');
  const elBtnCam   = document.getElementById('btn-cam');
  const elBtnMenu  = document.getElementById('btn-menu');
  const elDirFwdTitle = document.getElementById('dir-fwd-title');
  const elDirFwdSub   = document.getElementById('dir-fwd-sub');
  const elDirRevTitle = document.getElementById('dir-rev-title');
  const elDirRevSub   = document.getElementById('dir-rev-sub');
  const elDataSourceNote = document.getElementById('data-source-note');
  const elBtnSmartGas  = document.getElementById('btn-smartgas');
  const elOptLandscape = document.getElementById('opt-landscape');
  const elOptAutoGas   = document.getElementById('opt-autogas');
  const elOptAutoDrive = document.getElementById('opt-autodrive');
  const elOptTraffic   = document.getElementById('opt-traffic');
  const elOptRadar     = document.getElementById('opt-radar');
  const elOptMute      = document.getElementById('opt-mute');
  const elOptTouchDbg  = document.getElementById('opt-touchdbg');
  const elBtnResume    = document.getElementById('btn-resume');
  const elTouchDbg     = document.getElementById('touch-dbg');
  const elWebviewWarn  = document.getElementById('webview-warn');
  if (elWebviewWarn) elWebviewWarn.addEventListener('click', () => { elWebviewWarn.style.display = 'none'; });
  const elLeftCtrl     = document.getElementById('left-ctrl');
  const elJoyPad       = document.getElementById('joy-pad');
  const elJoyKnob      = document.getElementById('joy-knob');
  const elWheelPad     = document.getElementById('wheel-pad');
  const elWheelSvg     = document.getElementById('wheel-svg');
  const elLeftBtn      = document.getElementById('t-left');
  const elRightBtn     = document.getElementById('t-right');
  const elGasPedal     = document.getElementById('t-gas');
  const elBrakePedal   = document.getElementById('t-brake');
  const elDriftPedal   = document.getElementById('t-drift');

  let ctrlMode = 'joy'; // 'joy' (2D Thumbstick) | 'arrows' (Split Keys) | 'wheel' (3-Spoke JDM Wheel)
  const SENS_LEVELS = [0.72, 1.0, 1.32]; // 柔和 / 標準 / 銳利
  let sensIdx = 1;
  let sceneDirty = true;

  function refreshRouteUI() {
    const m = world.meta;
    SECTORS = (world.landmarks || []).slice(0, 5).map((lm, i) => ({
      label: `${lm.km.toFixed(1)}K ${lm.name.split('·')[0].trim()}`,
      s: i === 0 ? 24 : (i === 4 ? Math.max(24, world.lengthM - 85) : Math.round(lm.data[0])),
    }));
    const secBtns = document.querySelectorAll('#drawer-sectors .opt-btn');
    secBtns.forEach((btn, i) => {
      if (SECTORS[i]) {
        btn.textContent = i === 4 ? `${SECTORS[i].label}（反向起點）` : SECTORS[i].label;
      }
    });
    if (elDirFwdTitle) elDirFwdTitle.textContent = `⬇ ${m.fwdDirTag}`;
    if (elDirFwdSub)   elDirFwdSub.textContent   = m.fwdLabel;
    if (elDirRevTitle) elDirRevTitle.textContent = `⬆ ${m.revDirTag}`;
    if (elDirRevSub)   elDirRevSub.textContent   = m.revLabel;
    if (elDataSourceNote) {
      const audit = m.dataAudit;
      const auditParts = [];
      if (audit) {
        if (audit.penetrationCount === 0) auditParts.push('✓ 0 穿模稽核');
        if (audit.verifiedAt) auditParts.push(audit.verifiedAt);
      }
      const wideTag = gpu.hasWideLandTex ? ' · 遠景 NLSC' : '';
      const auditTxt = auditParts.length ? `（${auditParts.join(' · ')}）` : '';
      elDataSourceNote.replaceChildren();
      const row1 = document.createElement('div');
      const b1 = document.createElement('b');
      b1.textContent = `開放圖資：${m.dataSource}${wideTag}`;
      row1.appendChild(b1);
      if (auditTxt) {
        const spA = document.createElement('span');
        spA.className = 'audit-ok';
        spA.textContent = ` ${auditTxt}`;
        row1.appendChild(spA);
      }
      const row2 = document.createElement('div');
      row2.textContent = '© NLSC / data.gov.tw / OpenStreetMap (ODbL) · 政府資料開放授權第 1 版';
      elDataSourceNote.appendChild(row1);
      elDataSourceNote.appendChild(row2);
    }
  }

  async function switchRoute(nextRouteId) {
    const id = nextRouteId === 'pinglin' ? 'pinglin' : 'shipei';
    if (routeSwitching) return;
    if (id === activeRouteId) {
      jumpTo(SECTORS[0].s, 0, 1, true);
      menuOpen = false;
      syncUI();
      return;
    }
    routeSwitching = true;
    const pingBtn = document.querySelector('#drawer-routes button[data-route="pinglin"]');
    if (id === 'pinglin' && pingBtn) pingBtn.style.opacity = '0.65';
    try {
      let data = routeCache[id];
      if (!data && id === 'pinglin') {
        if (typeof PINGLIN_DATA !== 'undefined') {
          data = PINGLIN_DATA;
        } else {
          const mod = await import('./pinglin_data.js?v=20261230v26');
          data = mod.PINGLIN_DATA;
        }
        routeCache[id] = data;
      }
      if (!data) throw new Error('Route dataset missing: ' + id);
      const oldWorld = world;
      const oldGpu = gpu;
      activeRouteId = id;
      world = new BeiyiWorld(data);
      gpu = world.buildGPU(gl, () => { sceneDirty = true; });
      oldWorld.disposeGPU(gl, oldGpu);
      phys.world = world;
      traffic = buildBeiyiTraffic();
      laneDown = traffic.filter(tc => tc.dir === 1);
      laneUp   = traffic.filter(tc => tc.dir === -1);
      camFired = new Uint8Array(world.speedCameras.length);
      refreshRouteUI();
      updateMinimapBounds();
      if (window.__beiyi) {
        window.__beiyi.world = world;
        window.__beiyi.traffic = traffic;
      }
      menuOpen = false;
      jumpTo(SECTORS[0].s, 0, 1, true);
    } catch (err) {
      console.error('switchRoute failed:', err);
    } finally {
      routeSwitching = false;
      if (pingBtn) pingBtn.style.opacity = '';
      sceneDirty = true;
      syncUI();
    }
  }

  function setTab(tab) {
    activeTab = tab;
    document.querySelectorAll('#drawer-tabs .tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
    document.querySelectorAll('.tab-pane').forEach(p => p.classList.toggle('active', p.dataset.pane === tab));
  }

  function toggleLandscape() {
    forceLandscape = !forceLandscape;
    try {
      if (forceLandscape) {
        screen.orientation?.lock?.('landscape')?.catch?.(() => {});
      } else {
        screen.orientation?.unlock?.();
      }
    } catch {}
    applyStageLayout();
    syncUI();
  }

  const CAM_LABELS = ['🎥 跟車視角', '👁 第一人稱', '🚘 引擎蓋', '⚡ 保桿'];

  function updateGarageSpecs() {
    const sp = VEHICLE_SPECS[vehicleIdx];
    const maxKmh = Math.round(sp.maxSpeed * 3.6);
    const spdPct = Math.min(100, Math.round((maxKmh / 225) * 100));
    const accPct = Math.min(100, Math.round((sp.accelBase / 7.2) * 100));
    const hanPct = Math.min(100, Math.round((sp.maxLatA / 12.0) * 100));
    const brkPct = Math.min(100, Math.round((sp.brakeDecel / 14.0) * 100));
    const setBar = (id, pct, txt) => {
      const f = document.getElementById(id);
      const v = document.getElementById(`${id}-v`);
      if (f) f.style.width = `${pct}%`;
      if (v) v.textContent = txt;
    };
    setBar('sp-spd', spdPct, `${maxKmh} km/h`);
    setBar('sp-acc', accPct, sp.isCvt ? 'CVT 自動' : `${sp.gearRatios.length}MT${sp.hasTurbo ? ' 渦輪' : ''}`);
    setBar('sp-han', hanPct, `${sp.maxLatA.toFixed(1)} m/s²`);
    setBar('sp-brk', brkPct, `${sp.brakeDecel.toFixed(1)} m/s²`);
  }

  const WIPER_LABELS = ['雨刷關', '雨刷間', '雨刷低', '雨刷高'];
  function syncSeatUI() {
    const fmtCm = (v) => `${v >= 0 ? '+' : ''}${v} cm`;
    const fmtDeg = (v) => `${v >= 0 ? '+' : ''}${Number(v).toFixed(1)}°`;
    const pairs = [
      ['mm-seat-y', 'mm-seat-y-val', seatCfg.yCm, fmtCm],
      ['mm-seat-z', 'mm-seat-z-val', seatCfg.zCm, fmtCm],
      ['mm-seat-p', 'mm-seat-p-val', seatCfg.pitchDeg, fmtDeg],
      ['mm-seat-f', 'mm-seat-f-val', seatCfg.fov, (v) => `${v}°`],
      ['p-seat-y',  'p-seat-y-val',  seatCfg.yCm, fmtCm],
      ['p-seat-z',  'p-seat-z-val',  seatCfg.zCm, fmtCm],
      ['p-seat-p',  'p-seat-p-val',  seatCfg.pitchDeg, fmtDeg],
      ['p-seat-f',  'p-seat-f-val',  seatCfg.fov, (v) => `${v}°`],
    ];
    for (const [inpId, valId, val, fmt] of pairs) {
      const inp = document.getElementById(inpId);
      const out = document.getElementById(valId);
      if (inp && Number(inp.value) !== val) inp.value = String(val);
      if (out) out.textContent = fmt(val);
    }
    const mirPairs = [
      ['mm-mirl-x', seatCfg.mirLX], ['mm-mirl-y', seatCfg.mirLY],
      ['mm-mirr-x', seatCfg.mirRX], ['mm-mirr-y', seatCfg.mirRY],
      ['p-mirl-x',  seatCfg.mirLX], ['p-mirl-y',  seatCfg.mirLY],
      ['p-mirr-x',  seatCfg.mirRX], ['p-mirr-y',  seatCfg.mirRY],
    ];
    for (const [id, val] of mirPairs) {
      const inp = document.getElementById(id);
      if (inp && Number(inp.value) !== val) inp.value = String(val);
    }
    const fmtM = (x, y) => `${x >= 0 ? '+' : ''}${x} / ${y >= 0 ? '+' : ''}${y}`;
    for (const id of ['mm-mirl-val', 'p-mirl-val']) {
      const el = document.getElementById(id);
      if (el) el.textContent = fmtM(seatCfg.mirLX, seatCfg.mirLY);
    }
    for (const id of ['mm-mirr-val', 'p-mirr-val']) {
      const el = document.getElementById(id);
      if (el) el.textContent = fmtM(seatCfg.mirRX, seatCfg.mirRY);
    }
    document.querySelectorAll('#mm-drive-side .opt-btn, #p-drive-side .opt-btn').forEach(b => {
      b.classList.toggle('sel', +b.dataset.dside === seatCfg.driveSide);
    });
    const elWip = document.getElementById('btn-wiper');
    if (elWip) {
      if (phys.spec.isMoto) {
        elWip.textContent = '擦面罩';
        elWip.classList.toggle('active', visorWipeAnim > 0);
      } else {
        elWip.textContent = WIPER_LABELS[wiperMode] || '雨刷關';
        elWip.classList.toggle('active', wiperMode > 0);
      }
    }
  }

  const elBcRoute = document.getElementById('bc-route');
  const elBcVeh   = document.getElementById('bc-veh');
  const elBcEnv   = document.getElementById('bc-env');
  const elElevMap = document.getElementById('route-elev-map');
  const elElevLbl = document.getElementById('elev-range-lbl');
  const elOrbitPad = document.getElementById('mm-orbit-pad');

  // Strada-inspired Real-Time Route Elevation Profile Chart (altitude + named bridges + OSM viewpoints/pullouts!)
  function drawRouteElevationProfile() {
    if (!elElevMap) return;
    const ctx = elElevMap.getContext('2d');
    if (!ctx) return;
    const W = elElevMap.width, H = elElevMap.height;
    ctx.clearRect(0, 0, W, H);
    const n = world.n;
    if (n < 4) return;
    let minY = 1e9, maxY = -1e9;
    for (let i = 0; i < n; i += 4) {
      const y = world.ry[i];
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const spanY = Math.max(40, maxY - minY);
    if (elElevLbl) {
      const sY = Math.round(routeDir === 1 ? world.ry[0] : world.ry[n - 1]);
      const eY = Math.round(routeDir === 1 ? world.ry[n - 1] : world.ry[0]);
      elElevLbl.textContent = `${sY}m → ${eY}m (${(world.lengthM / 1000).toFixed(1)}km)`;
    }
    const padL = 12, padR = 12, padT = 10, padB = 18;
    const plotW = W - padL - padR, plotH = H - padT - padB;
    const toX = (s) => {
      const frac = Math.max(0, Math.min(1, s / Math.max(1, world.lengthM)));
      return padL + (routeDir === 1 ? frac : (1 - frac)) * plotW;
    };
    const toY = (y) => padT + (1 - (y - minY) / spanY) * plotH;

    // Subtle elevation grid lines
    ctx.strokeStyle = 'rgba(255,255,255,0.10)';
    ctx.lineWidth = 1;
    for (let g = 0; g <= 2; g++) {
      const gy = padT + (g / 2) * plotH;
      ctx.beginPath(); ctx.moveTo(padL, gy); ctx.lineTo(W - padR, gy); ctx.stroke();
    }

    // Altitude polygon gradient fill (Strada amber-gold profile)
    const samples = 140;
    ctx.beginPath();
    ctx.moveTo(padL, padT + plotH);
    for (let k = 0; k <= samples; k++) {
      const frac = k / samples;
      const idx = Math.min(n - 1, Math.round((routeDir === 1 ? frac : (1 - frac)) * (n - 1)));
      ctx.lineTo(padL + frac * plotW, toY(world.ry[idx]));
    }
    ctx.lineTo(padL + plotW, padT + plotH);
    ctx.closePath();
    const grad = ctx.createLinearGradient(0, padT, 0, padT + plotH);
    grad.addColorStop(0, 'rgba(239,68,68,0.42)');
    grad.addColorStop(1, 'rgba(239,68,68,0.02)');
    ctx.fillStyle = grad;
    ctx.fill();

    // Real OSM named bridge spans (cyan bars under the profile)
    const bridges = world.corridorMeta?.bridges || world.meta.bridges || [];
    ctx.fillStyle = 'rgba(56,189,248,0.85)';
    for (const br of bridges) {
      const xA = toX(br.s0), xB = toX(br.s1);
      ctx.fillRect(Math.min(xA, xB), padT + plotH + 3, Math.max(3, Math.abs(xB - xA)), 4);
    }

    // Altitude spine curve
    ctx.beginPath();
    for (let k = 0; k <= samples; k++) {
      const frac = k / samples;
      const idx = Math.min(n - 1, Math.round((routeDir === 1 ? frac : (1 - frac)) * (n - 1)));
      const px = padL + frac * plotW, py = toY(world.ry[idx]);
      if (k === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 2.2;
    ctx.stroke();

    // Real OSM pullouts / viewpoints (crisp pearl-white diamond beacons!)
    const pullouts = world.corridorMeta?.pullouts || [];
    ctx.fillStyle = '#f8fafc';
    for (const po of pullouts) {
      const px = toX(po.s);
      const rf = world.sampleRoad(po.s, {});
      const py = toY(rf.y);
      ctx.beginPath();
      ctx.moveTo(px, py - 3.5); ctx.lineTo(px + 3.5, py); ctx.lineTo(px, py + 3.5); ctx.lineTo(px - 3.5, py);
      ctx.closePath(); ctx.fill();
    }

    // Active starting sector glowing beacon
    const startS = sectorIdx === 4 ? Math.max(24, world.lengthM - 85) : (SECTORS[sectorIdx]?.s ?? 24);
    const sx = toX(startS);
    const sy = toY(world.sampleRoad(startS, {}).y);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(sx, sy, 5.5, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#ffbf31';
    ctx.beginPath(); ctx.arc(sx, sy, 3.0, 0, Math.PI * 2); ctx.fill();

    // Kilometer labels along bottom
    ctx.fillStyle = 'rgba(226,232,240,0.75)';
    ctx.font = '700 9px system-ui, sans-serif';
    ctx.textAlign = 'left';
    const kmA = routeDir === 1 ? world.meta.startKm : world.meta.endKm;
    const kmB = routeDir === 1 ? world.meta.endKm : world.meta.startKm;
    ctx.fillText(`${kmA.toFixed(1)}K`, padL, H - 3);
    ctx.textAlign = 'right';
    ctx.fillText(`${kmB.toFixed(1)}K`, W - padR, H - 3);
  }

  function openMainMenu(sub = 'home') {
    gamePhase = 'menu';
    menuSub = sub;
    menuOpen = false;
    resetConfirmArmed = false;
    flyTimer = 0;
    clearStartLights();
    clearAllTouchState();
    // Park vehicle cleanly at selected starting point for live 3D showroom
    const startS = sectorIdx === 4 ? Math.max(24, world.lengthM - 85) : (SECTORS[sectorIdx]?.s ?? 24);
    phys.reset(startS, routeDir);
    snapCamera();
    sceneDirty = true;
    syncUI();
  }

  function startDriveFromMenu() {
    // Capture live showroom camera pose for seamless cinematic swoop-in transition!
    const wasInMenu = (gamePhase === 'menu' && garagePreview !== 'cockpit');
    if (wasInMenu) {
      flyStartEye[0] = camEye[0]; flyStartEye[1] = camEye[1]; flyStartEye[2] = camEye[2];
      flyStartTgt[0] = camTgt[0]; flyStartTgt[1] = camTgt[1]; flyStartTgt[2] = camTgt[2];
      flyTimer = FLY_DUR;
    } else {
      flyTimer = 0;
    }
    gamePhase = 'playing';
    menuOpen = false;
    resetConfirmArmed = false;
    clearFinishState();
    clearAllTouchState();
    audio.start();
    const startS = sectorIdx === 4 ? Math.max(24, world.lengthM - 85) : (SECTORS[sectorIdx]?.s ?? 24);
    jumpTo(startS, sectorIdx, routeDir, true);
    sceneDirty = true;
    syncUI();
  }

  function syncMenuSelection() {
    const btns = document.querySelectorAll('#mm-home-nav .mm-btn');
    if (!btns.length) return;
    menuNavIdx = ((menuNavIdx % btns.length) + btns.length) % btns.length;
    btns.forEach((b, i) => b.classList.toggle('selected', i === menuNavIdx));
  }

  function syncUI() {
    document.body.classList.toggle('in-loading', gamePhase === 'loading');
    document.body.classList.toggle('in-menu', gamePhase === 'menu');
    elMainMenu?.classList.toggle('open', gamePhase === 'menu');
    elMainMenu?.classList.toggle('is-home', gamePhase === 'menu' && menuSub === 'home');
    elMainMenu?.classList.toggle('cockpit-preview', gamePhase === 'menu' && menuSub === 'garage' && garagePreview === 'cockpit');
    elMmHome?.classList.toggle('active', menuSub === 'home');
    elMmGarage?.classList.toggle('active', menuSub === 'garage');
    elMmRoute?.classList.toggle('active', menuSub === 'route');
    elMmPrevExt?.classList.toggle('sel', garagePreview === 'ext');
    elMmPrevCk?.classList.toggle('sel', garagePreview === 'cockpit');

    const sp = VEHICLE_SPECS[vehicleIdx];
    const paint = JDM_PAINTS[paintIdx];
    const tm = TIME_MODES[timeIdx];
    const m = world.meta;
    const dirLabel = routeDir === -1 ? m.revLabel : m.fwdLabel;
    if (elMmSumVeh) elMmSumVeh.textContent = `${sp.icon} ${sp.name} · ${paint.name}`;
    if (elMmSumRoute) elMmSumRoute.textContent = `${activeRouteId === 'pinglin' ? '🍵' : '⛰'} ${dirLabel}`;
    if (elMmSumEnv) elMmSumEnv.textContent = `${tm.name} · ${CAM_LABELS[camMode]}`;
    if (elMmStageVeh) elMmStageVeh.textContent = sp.name.toUpperCase();
    if (elMmStageSub) elMmStageSub.textContent = `${SECTORS[sectorIdx]?.label || m.startName} · ${tm.name} · ${paint.name}`;
    if (elBcRoute) elBcRoute.textContent = SECTORS[sectorIdx]?.label || m.shortName;
    if (elBcVeh) elBcVeh.textContent = sp.name.toUpperCase();
    if (elBcEnv) elBcEnv.textContent = tm.name.replace(/^[^\s]+\s*/, '');
    if (elMmRecSub) elMmRecSub.textContent = `超速舉發 ${ticketPhotos.length} 張 · 操控模式與畫質選項`;

    // Sync v33.0 Ridgeline (越嶺) full-bleed editorial home menu elements
    const isPinglin = activeRouteId === 'pinglin';
    const elRdNum = document.getElementById('rd-route-num');
    const elRdReg = document.getElementById('rd-region');
    const elRdRegSub = document.getElementById('rd-region-sub');
    const elRdVtitle = document.getElementById('rd-vtitle');
    const elRdVen = document.getElementById('rd-ven');
    const elRdMeta = document.getElementById('rd-meta');
    const elRdBest = document.getElementById('rd-best-val');
    const elRdCarName = document.getElementById('rd-car-name');
    const elRdCarSub = document.getElementById('rd-car-sub');
    const elRdMute = document.getElementById('rd-mute-lbl');
    const setVertChars = (el, txt) => {
      if (!el || el.dataset.vtxt === txt) return;
      el.dataset.vtxt = txt;
      el.innerHTML = Array.from(txt).map(ch => `<span>${ch}</span>`).join('');
    };
    if (elRdNum) elRdNum.textContent = isPinglin ? '02' : '01';
    setVertChars(elRdReg, isPinglin ? '新北' : '宜蘭');
    setVertChars(elRdRegSub, isPinglin ? (routeDir === -1 ? '坪林茶鄉上坡' : '坪林茶鄉山道') : (routeDir === -1 ? '九彎上坡賽' : '九彎下坡賽'));
    setVertChars(elRdVtitle, isPinglin ? '坪林山道' : '九彎十八拐');
    if (elRdVen) elRdVen.textContent = isPinglin ? 'PINGLIN · HWY 9' : 'BEIYI NINE BENDS';
    if (elRdMeta) elRdMeta.textContent = isPinglin ? '19.1 km  ·  72 彎  ·  約 12 分鐘' : '13.2 km  ·  56 彎  ·  約 9 分鐘';
    if (elRdCarName) elRdCarName.textContent = (sp.short || sp.name).toUpperCase();
    const carSubMap = { jdm: 'NISMO · 600PS', superbike: '1000CC · 14.5K RPM', scooter: '150CC · CVT', suv: '4X4 · TURBO', truck: '山產發財車 · 5MT', dump: '6X4 · 重型砂石', bigtruck: '6X4 · 物流大卡' };
    if (elRdCarSub) elRdCarSub.textContent = `${carSubMap[sp.id] || paint.name} · ${paint.name}`;
    if (elRdBest) {
      const bKey = `beiyi_best_${activeRouteId}_${routeDir === -1 ? 'rev' : 'fwd'}`;
      const bVal = parseFloat(localStorage.getItem(bKey) || '0');
      if (bVal > 1) {
        const bm = Math.floor(bVal / 60), bs = Math.floor(bVal % 60), bcs = Math.floor((bVal % 1) * 100);
        elRdBest.textContent = `${String(bm).padStart(2, '0')}:${String(bs).padStart(2, '0')}.${String(bcs).padStart(2, '0')}`;
      } else {
        elRdBest.textContent = '--:--.--';
      }
    }
    if (elRdMute) elRdMute.textContent = audio.muted ? '已靜音' : '音效開';
    document.querySelectorAll('#rd-time-row [data-rd-time]').forEach(b => b.classList.toggle('sel', +b.dataset.rdTime === timeIdx));
    document.querySelectorAll('#rd-dir-row [data-rd-dir]').forEach(b => b.classList.toggle('sel', +b.dataset.rdDir === routeDir));

    syncMenuSelection();
    if (gamePhase === 'menu' && menuSub === 'route') drawRouteElevationProfile();

    updateGarageSpecs();
    syncSeatUI();

    elDrawerBackdrop.classList.toggle('open', menuOpen);
    elDrawerBackdrop.style.display = menuOpen ? 'flex' : 'none';
    elDrawerBackdrop.style.zIndex = '60';
    const elOptReset = document.getElementById('opt-reset');
    if (elOptReset) {
      elOptReset.classList.toggle('confirming', resetConfirmArmed);
      elOptReset.textContent = resetConfirmArmed ? '⚠ 確定重來？' : '↺ 重新起跑';
    }
    elMapWrap.classList.toggle('hidden', !showMap);
    elBtnRot?.classList.toggle('active', forceLandscape || isForcedRot);
    elBtnMap.classList.toggle('active', showMap);
    elBtnCam.classList.toggle('active', camMode === 1);
    const inCockpitView = (gamePhase === 'playing' && camMode === 1) || (gamePhase === 'menu' && menuSub === 'garage' && garagePreview === 'cockpit');
    document.body.classList.toggle('fp-cockpit-on', inCockpitView);
    document.body.classList.toggle('fp-car-mirror', inCockpitView && !phys.spec.isMoto);
    elBtnMenu.classList.toggle('active', menuOpen);
    elAutoPill.classList.toggle('hidden', !autoDrive || gamePhase !== 'playing');
    if (elLeftCtrl) elLeftCtrl.dataset.mode = ctrlMode;

    document.querySelectorAll('#drawer-routes .opt-btn').forEach(b => b.classList.toggle('sel', b.dataset.route === activeRouteId));
    document.querySelectorAll('#drawer-vehicles .opt-btn').forEach(b => b.classList.toggle('sel', +b.dataset.veh === vehicleIdx));
    document.querySelectorAll('#drawer-dir .opt-btn').forEach(b => b.classList.toggle('sel', +b.dataset.dir === routeDir));
    document.querySelectorAll('#drawer-cams .opt-btn').forEach(b => b.classList.toggle('sel', +b.dataset.cam === camMode));
    document.querySelectorAll('#drawer-ctrls .opt-btn').forEach(b => b.classList.toggle('sel', b.dataset.ctrl === ctrlMode));
    document.querySelectorAll('#drawer-sens .opt-btn').forEach(b => b.classList.toggle('sel', +b.dataset.sens === sensIdx));
    document.querySelectorAll('#drawer-sectors .opt-btn').forEach(b => b.classList.toggle('sel', +b.dataset.sec === sectorIdx));
    document.querySelectorAll('#drawer-times .opt-btn').forEach(b => b.classList.toggle('sel', +b.dataset.time === timeIdx));
    document.querySelectorAll('#drawer-paints .swatch').forEach(b => b.classList.toggle('sel', +b.dataset.paint === paintIdx));

    // Toggle switches keep their inner HTML labels & switch-pill intact!
    elOptLandscape?.classList.toggle('sel', forceLandscape);
    elOptAutoGas?.classList.toggle('sel', autoGas);
    elBtnSmartGas?.classList.toggle('active', autoGas);
    elOptAutoDrive?.classList.toggle('sel', autoDrive);
    elOptTraffic?.classList.toggle('sel', trafficOn);
    elOptRadar?.classList.toggle('sel', radarOn);
    elOptMute?.classList.toggle('sel', !audio.muted);
    elOptTouchDbg?.classList.toggle('sel', touchDbg);

    if (elTouchDbg) elTouchDbg.style.display = touchDbg ? 'block' : 'none';
    elGasPedal?.classList.toggle('auto-on', autoGas && !autoDrive);
    if (elDriftPedal) elDriftPedal.textContent = phys.spec.isMoto ? '急煞' : '甩尾';
    updatePhotoCounters();
  }

  // Interactive 360° Showroom Drag-to-Orbit & Scroll-to-Zoom (Strada OrbitGesture!)
  if (elOrbitPad) {
    elOrbitPad.addEventListener('pointerdown', (e) => {
      if (gamePhase !== 'menu' || garagePreview === 'cockpit') return;
      showroomOrbit.dragging = true;
      showroomOrbit.lastX = e.clientX;
      showroomOrbit.lastY = e.clientY;
      showroomOrbit.idleSec = 0;
      elOrbitPad.classList.add('dragging');
      try { elOrbitPad.setPointerCapture(e.pointerId); } catch {}
    });
    elOrbitPad.addEventListener('pointermove', (e) => {
      if (!showroomOrbit.dragging) return;
      const dx = e.clientX - showroomOrbit.lastX;
      const dy = e.clientY - showroomOrbit.lastY;
      showroomOrbit.lastX = e.clientX;
      showroomOrbit.lastY = e.clientY;
      showroomOrbit.yaw -= dx * 0.0075;
      showroomOrbit.pitch = Math.max(0.02, Math.min(0.68, showroomOrbit.pitch + dy * 0.0055));
      showroomOrbit.idleSec = 0;
      sceneDirty = true;
    });
    const endOrbit = () => {
      if (!showroomOrbit.dragging) return;
      showroomOrbit.dragging = false;
      elOrbitPad.classList.remove('dragging');
    };
    elOrbitPad.addEventListener('pointerup', endOrbit);
    elOrbitPad.addEventListener('pointercancel', endOrbit);
    elOrbitPad.addEventListener('wheel', (e) => {
      if (gamePhase !== 'menu' || garagePreview === 'cockpit') return;
      e.preventDefault();
      showroomOrbit.distMul = Math.max(0.68, Math.min(1.55, showroomOrbit.distMul + e.deltaY * 0.0007));
      showroomOrbit.idleSec = 0;
      sceneDirty = true;
    }, { passive: false });
  }

  // Hover syncs keyboard highlight row cleanly in Home Menu
  document.querySelectorAll('#mm-home-nav .mm-btn').forEach((btn, i) => {
    btn.addEventListener('pointerenter', () => { menuNavIdx = i; syncMenuSelection(); });
  });

  // Main Menu & Garage Showroom Interactions
  document.getElementById('mm-btn-play')?.addEventListener('click', (e) => { e.stopPropagation(); startDriveFromMenu(); });
  document.getElementById('mm-garage-go')?.addEventListener('click', (e) => { e.stopPropagation(); startDriveFromMenu(); });
  document.getElementById('mm-route-go')?.addEventListener('click', (e) => { e.stopPropagation(); startDriveFromMenu(); });
  document.getElementById('mm-btn-garage')?.addEventListener('click', (e) => { e.stopPropagation(); menuSub = 'garage'; sceneDirty = true; syncUI(); });
  document.getElementById('mm-btn-route')?.addEventListener('click', (e) => { e.stopPropagation(); menuSub = 'route'; sceneDirty = true; syncUI(); });
  document.getElementById('mm-btn-records')?.addEventListener('click', (e) => {
    e.stopPropagation();
    menuOpen = true;
    setTab('ctrl');
    syncUI();
  });
  document.getElementById('rd-switch-route')?.addEventListener('click', (e) => {
    e.stopPropagation();
    switchRoute(activeRouteId === 'shipei' ? 'pinglin' : 'shipei');
  });
  document.querySelectorAll('#rd-time-row [data-rd-time]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      timeIdx = +btn.dataset.rdTime;
      sceneDirty = true;
      syncUI();
    });
  });
  document.querySelectorAll('#rd-dir-row [data-rd-dir]').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      setDirection(+btn.dataset.rdDir, true);
    });
  });
  document.getElementById('rd-mute-btn')?.addEventListener('click', (e) => {
    e.stopPropagation();
    audio.start();
    audio.toggleMute();
    syncUI();
  });
  document.querySelectorAll('[data-mm-back]').forEach(btn => {
    btn.addEventListener('click', (e) => { e.stopPropagation(); menuSub = 'home'; garagePreview = 'ext'; sceneDirty = true; syncUI(); });
  });
  elMmPrevExt?.addEventListener('click', (e) => { e.stopPropagation(); garagePreview = 'ext'; sceneDirty = true; syncUI(); });
  elMmPrevCk?.addEventListener('click', (e) => { e.stopPropagation(); garagePreview = 'cockpit'; camMode = 1; sceneDirty = true; syncUI(); });

  // Live Seat & Cockpit Angle Sliders (both Garage and Pause Menu stay synced!)
  const bindSeatSlider = (id, key, autoSwitchCockpit) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('input', () => {
      seatCfg[key] = parseFloat(el.value);
      saveSeatCfg();
      if (autoSwitchCockpit && gamePhase === 'menu' && menuSub === 'garage') {
        garagePreview = 'cockpit';
      }
      if (gamePhase === 'playing' && camMode !== 1) {
        camMode = 1;
      }
      sceneDirty = true;
      syncUI();
    });
  };
  bindSeatSlider('mm-seat-y', 'yCm', true);
  bindSeatSlider('mm-seat-z', 'zCm', true);
  bindSeatSlider('mm-seat-p', 'pitchDeg', true);
  bindSeatSlider('mm-seat-f', 'fov', true);
  bindSeatSlider('mm-mirl-x', 'mirLX', true);
  bindSeatSlider('mm-mirl-y', 'mirLY', true);
  bindSeatSlider('mm-mirr-x', 'mirRX', true);
  bindSeatSlider('mm-mirr-y', 'mirRY', true);
  bindSeatSlider('p-seat-y',  'yCm', false);
  bindSeatSlider('p-seat-z',  'zCm', false);
  bindSeatSlider('p-seat-p',  'pitchDeg', false);
  bindSeatSlider('p-seat-f',  'fov', false);
  bindSeatSlider('p-mirl-x',  'mirLX', false);
  bindSeatSlider('p-mirl-y',  'mirLY', false);
  bindSeatSlider('p-mirr-x',  'mirRX', false);
  bindSeatSlider('p-mirr-y',  'mirRY', false);
  document.querySelectorAll('#mm-drive-side .opt-btn, #p-drive-side .opt-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      seatCfg.driveSide = +btn.dataset.dside < 0 ? -1 : 1;
      saveSeatCfg();
      if (gamePhase === 'menu' && menuSub === 'garage') garagePreview = 'cockpit';
      sceneDirty = true;
      syncUI();
    });
  });
  const resetSeat = (e) => {
    e.stopPropagation();
    Object.assign(seatCfg, DEFAULT_SEAT);
    saveSeatCfg();
    sceneDirty = true;
    syncUI();
  };
  document.getElementById('mm-seat-reset')?.addEventListener('click', resetSeat);
  document.getElementById('p-seat-reset')?.addEventListener('click', resetSeat);

  // Horn & Wiper HUD Controls (100% Non-Destructive!)
  const elBtnHorn  = document.getElementById('btn-horn');
  const elBtnWiper = document.getElementById('btn-wiper');
  const setHornBtn = (on) => {
    hornHeldBtn = on;
    elBtnHorn?.classList.toggle('active', on || hornHeldKey);
    audio.setHorn(hornHeldKey || hornHeldBtn, phys.spec.audioType);
  };
  if (elBtnHorn) {
    elBtnHorn.addEventListener('pointerdown', (e) => { e.stopPropagation(); e.preventDefault(); setHornBtn(true); });
    elBtnHorn.addEventListener('pointerup',   (e) => { e.stopPropagation(); setHornBtn(false); });
    elBtnHorn.addEventListener('pointerleave', () => setHornBtn(false));
    elBtnHorn.addEventListener('pointercancel', () => setHornBtn(false));
    elBtnHorn.addEventListener('touchstart',  (e) => { e.stopPropagation(); e.preventDefault(); setHornBtn(true); }, { passive: false });
    elBtnHorn.addEventListener('touchend',    (e) => { e.stopPropagation(); setHornBtn(false); });
    elBtnHorn.addEventListener('touchcancel', () => setHornBtn(false));
  }
  const toggleWiper = () => {
    audio.start();
    if (phys.spec.isMoto) {
      visorWipeAnim = 1.0;
      audio.playWiperSwish(0.8);
    } else {
      wiperMode = (wiperMode + 1) % 4;
      wiperWait = 0;
    }
    syncUI();
  };
  elBtnWiper?.addEventListener('click', (e) => { e.stopPropagation(); toggleWiper(); });

  // Top bar, Photo Gallery & Non-Destructive Pause Menu interactions
  elBtnPhotos?.addEventListener('click', (e) => { e.stopPropagation(); openPhotoModal(); });
  elPhotoToast?.addEventListener('click', (e) => { e.stopPropagation(); openPhotoModal(); });
  if (elOptOpenPhotos) elOptOpenPhotos.onclick = () => { openPhotoModal(); };
  document.getElementById('pm-x')?.addEventListener('click', (e) => { e.stopPropagation(); closePhotoModal(); });
  document.getElementById('pm-close')?.addEventListener('click', (e) => { e.stopPropagation(); closePhotoModal(); });
  elPhotoModal?.addEventListener('click', (e) => { if (e.target === elPhotoModal) closePhotoModal(); });
  elPmPrev?.addEventListener('click', (e) => { e.stopPropagation(); if (activePhotoIdx > 0) { activePhotoIdx--; renderPhotoModal(); } });
  elPmNext?.addEventListener('click', (e) => { e.stopPropagation(); if (activePhotoIdx < ticketPhotos.length - 1) { activePhotoIdx++; renderPhotoModal(); } });

  elBtnRot?.addEventListener('click', (e) => { e.stopPropagation(); toggleLandscape(); });
  elBtnMap.addEventListener('click', (e) => { e.stopPropagation(); showMap = !showMap; syncUI(); });
  elBtnCam.addEventListener('click', (e) => { e.stopPropagation(); setCam(camMode + 1); });
  elBtnMenu.addEventListener('click', (e) => {
    e.stopPropagation();
    menuOpen = !menuOpen;
    resetConfirmArmed = false;
    if (menuOpen) { photoModalOpen = false; closeLightbox(); elPhotoModal?.classList.remove('open'); clearAllTouchState(); }
    syncUI();
  });
  elBtnSmartGas?.addEventListener('click', (e) => { e.stopPropagation(); takeManual(); autoGas = !autoGas; syncUI(); });
  document.getElementById('btn-close').addEventListener('click', (e) => { e.stopPropagation(); menuOpen = false; resetConfirmArmed = false; syncUI(); });
  elBtnResume?.addEventListener('click', (e) => { e.stopPropagation(); menuOpen = false; resetConfirmArmed = false; syncUI(); });
  document.getElementById('btn-to-main')?.addEventListener('click', (e) => { e.stopPropagation(); openMainMenu('home'); });
  elDrawerBackdrop.addEventListener('click', (e) => {
    if (e.target === elDrawerBackdrop) { menuOpen = false; resetConfirmArmed = false; syncUI(); }
  });
  elAutoPill.addEventListener('click', () => { takeManual(); });

  document.querySelectorAll('#drawer-tabs .tab-btn').forEach(btn => {
    btn.onclick = () => setTab(btn.dataset.tab);
  });
  document.querySelectorAll('#drawer-routes .opt-btn').forEach(btn => {
    btn.onclick = () => { if (gamePhase === 'menu') switchRoute(btn.dataset.route); };
  });
  document.querySelectorAll('#drawer-vehicles .opt-btn').forEach(btn => {
    btn.onclick = () => { if (gamePhase === 'menu') selectVehicle(+btn.dataset.veh); };
  });
  document.querySelectorAll('#drawer-dir .opt-btn').forEach(btn => {
    btn.onclick = () => {
      if (gamePhase !== 'menu') return;
      routeDir = +btn.dataset.dir < 0 ? -1 : 1;
      sectorIdx = routeDir === -1 ? 4 : 0;
      const startS = sectorIdx === 4 ? Math.max(24, world.lengthM - 85) : (SECTORS[0]?.s ?? 24);
      phys.reset(startS, routeDir);
      snapCamera();
      sceneDirty = true;
      syncUI();
    };
  });
  document.querySelectorAll('#drawer-cams .opt-btn').forEach(btn => {
    btn.onclick = () => { setCam(+btn.dataset.cam); };
  });
  document.querySelectorAll('#drawer-ctrls .opt-btn').forEach(btn => {
    btn.onclick = () => { ctrlMode = btn.dataset.ctrl; clearAllTouchState(); syncUI(); };
  });
  document.querySelectorAll('#drawer-sens .opt-btn').forEach(btn => {
    btn.onclick = () => { sensIdx = +btn.dataset.sens; syncUI(); };
  });
  document.querySelectorAll('#drawer-sectors .opt-btn').forEach(btn => {
    btn.onclick = () => {
      if (gamePhase !== 'menu') return;
      const i = +btn.dataset.sec;
      sectorIdx = i;
      routeDir = i === 4 ? -1 : (i === 0 ? 1 : routeDir);
      const targetS = i === 4 ? Math.max(24, world.lengthM - 85) : SECTORS[i].s;
      phys.reset(targetS, routeDir);
      snapCamera();
      sceneDirty = true;
      syncUI();
    };
  });
  document.querySelectorAll('#drawer-times .opt-btn').forEach(btn => {
    btn.onclick = () => { timeIdx = +btn.dataset.time; sceneDirty = true; syncUI(); };
  });
  document.querySelectorAll('#drawer-paints .swatch').forEach(btn => {
    btn.onclick = () => { if (gamePhase === 'menu') { paintIdx = +btn.dataset.paint; sceneDirty = true; syncUI(); } };
  });
  if (elOptLandscape) elOptLandscape.onclick = () => { toggleLandscape(); };
  if (elOptAutoGas) elOptAutoGas.onclick = () => { autoGas = !autoGas; syncUI(); };
  if (elOptAutoDrive) elOptAutoDrive.onclick = () => { autoDrive = !autoDrive; syncUI(); };
  if (elOptTraffic) elOptTraffic.onclick = () => { trafficOn = !trafficOn; sceneDirty = true; syncUI(); };
  if (elOptRadar) elOptRadar.onclick = () => { radarOn = !radarOn; syncUI(); };
  if (elOptMute) elOptMute.onclick = () => { audio.start(); audio.toggleMute(); syncUI(); };
  if (elOptTouchDbg) elOptTouchDbg.onclick = () => { touchDbg = !touchDbg; syncUI(); };
  document.getElementById('opt-reset').onclick = () => {
    if (!resetConfirmArmed) {
      resetConfirmArmed = true;
      syncUI();
      return;
    }
    resetConfirmArmed = false;
    menuOpen = false;
    const startS = sectorIdx === 4 ? Math.max(24, world.lengthM - 85) : (SECTORS[sectorIdx]?.s ?? 24);
    jumpTo(startS, sectorIdx, routeDir, true);
  };

  // Keyboard bindings (destructive vehicle/route/direction/teleport keys are LOCKED during active driving!)
  window.addEventListener('keydown', (e) => {
    const k = e.code;
    if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(k) || (k === 'Tab' && gamePhase === 'menu')) e.preventDefault();
    keys[k] = true;
    if (gamePhase === 'playing' && !menuOpen && ['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space','ShiftLeft','ShiftRight'].includes(k)) {
      takeManual();
    }
    if (k === 'KeyH' && gamePhase === 'playing' && !menuOpen) {
      hornHeldKey = true;
      elBtnHorn?.classList.add('active');
      audio.setHorn(true, phys.spec.audioType);
    }
    if (!e.repeat) {
      if (k === 'Escape') {
        if (photoMode) setPhotoMode(false);
        else if (lightboxOpen) closeLightbox();
        else if (photoModalOpen) closePhotoModal();
        else if (menuOpen) { menuOpen = false; resetConfirmArmed = false; syncUI(); }
        else if (gamePhase === 'playing') { menuOpen = true; clearAllTouchState(); syncUI(); }
        else if (gamePhase === 'menu' && menuSub !== 'home') { menuSub = 'home'; garagePreview = 'ext'; sceneDirty = true; syncUI(); }
      }
      if (gamePhase === 'playing' && !menuOpen) {
        if (k === 'KeyP') { setPhotoMode(!photoMode); }
        if (!photoMode) {
          if (k === 'KeyC') { setCam(camMode + 1); }
          if (k === 'KeyI') { toggleWiper(); }
          if (k === 'KeyR') { repairVehicle(); }
          if (k === 'KeyM') { audio.start(); audio.toggleMute(); syncUI(); }
          if (k === 'KeyV') { autoDrive = !autoDrive; syncUI(); }
        }
      } else if (gamePhase === 'menu') {
        if (k === 'Tab') {
          switchRoute(activeRouteId === 'shipei' ? 'pinglin' : 'shipei');
        } else if (k === 'Enter') {
          startDriveFromMenu();
        } else if (k === 'KeyG') {
          menuSub = (menuSub === 'garage') ? 'home' : 'garage';
          garagePreview = 'ext';
          sceneDirty = true;
          syncUI();
        } else if (k === 'KeyH') {
          menuOpen = !menuOpen;
          if (menuOpen) setTab('ctrl');
          syncUI();
        } else if (k === 'KeyL') {
          setDirection(routeDir === 1 ? -1 : 1, true);
        } else if (k === 'KeyM') {
          audio.start(); audio.toggleMute(); syncUI();
        } else if (k === 'KeyP') {
          paintIdx = (paintIdx + 1) % JDM_PAINTS.length; sceneDirty = true; syncUI();
        } else if (k === 'KeyT') {
          timeIdx = (timeIdx + 1) % TIME_MODES.length; sceneDirty = true; syncUI();
        }
      }
    }
  });
  window.addEventListener('keyup', (e) => {
    keys[e.code] = false;
    if (e.code === 'KeyH') {
      hornHeldKey = false;
      elBtnHorn?.classList.toggle('active', hornHeldBtn);
      audio.setHorn(hornHeldBtn, phys.spec.audioType);
    }
  });
  window.addEventListener('blur', () => {
    for (const k in keys) keys[k] = false;
    hornHeldKey = false; hornHeldBtn = false;
    audio.setHorn(false, phys.spec.audioType);
    clearAllTouchState();
  });

  // ===== v31.0: REPAIR & CINEMATIC PHOTO MODE (360° ORBIT + APERTURE BOKEH + PNG EXPORT) =====
  const elDmgPill = document.getElementById('damage-pill');
  const elDmgText = document.getElementById('damage-pill-text');
  const elPhotoBar = document.getElementById('photo-bar');
  const elBtnPhotoMode = document.getElementById('btn-photo-mode');
  const elPbFov = document.getElementById('pb-fov'), elPbFovV = document.getElementById('pb-fov-v');
  const elPbAp  = document.getElementById('pb-ap'),  elPbApV  = document.getElementById('pb-ap-v');
  const elPbFoc = document.getElementById('pb-foc'), elPbFocV = document.getElementById('pb-foc-v');

  function repairVehicle() {
    phys.repair();
    sceneDirty = true;
    syncDamagePill();
  }
  function syncDamagePill() {
    if (!elDmgPill || !elDmgText) return;
    const flatLabels = ['左前輪', '右前輪', '左後輪', '右後輪'];
    const flats = (phys.tyreFlat || []).map((f, i) => f ? flatLabels[i] : null).filter(Boolean);
    const leaks = (phys.tyreLeak || []).map((l, i) => (!phys.tyreFlat?.[i] && l > 0.01) ? flatLabels[i] : null).filter(Boolean);
    const damaged = (phys.bodyWear || 0) > 0.14 || (phys.glassCrack || 0) > 0.08 || flats.length > 0 || leaks.length > 0;
    const show = gamePhase === 'playing' && !menuOpen && !photoMode && damaged;
    elDmgPill.classList.toggle('show', show);
    if (!show) return;
    if (flats.length > 0) elDmgText.textContent = `⚠ ${flats.join('、')}爆胎！操駕受阻`;
    else if (leaks.length > 0) elDmgText.textContent = `⚠ ${leaks.join('、')}胎壓洩漏中`;
    else if ((phys.glassCrack || 0) > 0.08) elDmgText.textContent = '⚠ 前擋玻璃龜裂 / 車體受損';
    else elDmgText.textContent = `⚠ 車身鈑金刮傷 (${Math.round((phys.bodyWear || 0) * 100)}%)`;
  }
  elDmgPill?.addEventListener('click', (e) => { e.stopPropagation(); repairVehicle(); });

  function syncPhotoUI() {
    document.body.classList.toggle('in-photo', photoMode);
    elPhotoBar?.classList.toggle('show', photoMode);
    if (elPbFovV) elPbFovV.textContent = `${Math.round(photoCfg.fov)}°`;
    if (elPbApV) {
      const fNum = photoCfg.aperture < 0.04 ? 'f/16' : `f/${(1.4 + (1.0 - photoCfg.aperture) * 7.6).toFixed(1)}`;
      elPbApV.textContent = fNum;
    }
    if (elPbFocV) elPbFocV.textContent = `${photoCfg.focusDist.toFixed(1)}m`;
    syncDamagePill();
  }
  function setPhotoMode(on) {
    const next = !!on && gamePhase === 'playing';
    if (next === photoMode) return;
    photoMode = next;
    if (photoMode) {
      clearAllTouchState();
      // Snap back to 100% native resolution immediately for razor-sharp photographs!
      renderScale = 1.0;
      ensureTargets();
    }
    sceneDirty = true;
    syncPhotoUI();
  }
  elBtnPhotoMode?.addEventListener('click', (e) => { e.stopPropagation(); setPhotoMode(!photoMode); });
  document.getElementById('pb-exit')?.addEventListener('click', () => setPhotoMode(false));
  document.getElementById('pb-reset')?.addEventListener('click', () => {
    Object.assign(photoCfg, { yaw: 0.68, pitch: 0.16, dist: 5.4, fov: 42, aperture: 0.48, focusDist: 5.5 });
    if (elPbFov) elPbFov.value = '42';
    if (elPbAp)  elPbAp.value = '48';
    if (elPbFoc) elPbFoc.value = '55';
    sceneDirty = true;
    syncPhotoUI();
  });
  document.getElementById('pb-weather')?.addEventListener('click', () => {
    timeIdx = (timeIdx + 1) % TIME_MODES.length;
    sceneDirty = true;
    syncUI();
  });
  document.getElementById('pb-save')?.addEventListener('click', () => {
    try {
      audio.playShutter();
      const a = document.createElement('a');
      a.download = `beiyi_gtr_photo_${Date.now()}.png`;
      a.href = canvas.toDataURL('image/png');
      a.click();
    } catch {}
  });
  elPbFov?.addEventListener('input', () => { photoCfg.fov = +elPbFov.value; sceneDirty = true; syncPhotoUI(); });
  elPbAp?.addEventListener('input',  () => { photoCfg.aperture = (+elPbAp.value) / 100; sceneDirty = true; syncPhotoUI(); });
  elPbFoc?.addEventListener('input', () => { photoCfg.focusDist = (+elPbFoc.value) / 10; sceneDirty = true; syncPhotoUI(); });

  // 360° Drag Orbit & Wheel Zoom on canvas while in Photo Mode
  canvas.addEventListener('pointerdown', (e) => {
    if (!photoMode) return;
    photoCfg.dragging = true;
    photoCfg.lastX = e.clientX;
    photoCfg.lastY = e.clientY;
  });
  window.addEventListener('pointermove', (e) => {
    if (!photoMode || !photoCfg.dragging) return;
    const dx = e.clientX - photoCfg.lastX;
    const dy = e.clientY - photoCfg.lastY;
    photoCfg.lastX = e.clientX;
    photoCfg.lastY = e.clientY;
    photoCfg.yaw -= dx * 0.0085;
    photoCfg.pitch = Math.max(-0.04, Math.min(0.85, photoCfg.pitch + dy * 0.0065));
    sceneDirty = true;
  });
  window.addEventListener('pointerup', () => { photoCfg.dragging = false; });
  canvas.addEventListener('wheel', (e) => {
    if (!photoMode) return;
    e.preventDefault();
    photoCfg.dist = Math.max(2.6, Math.min(14.0, photoCfg.dist + e.deltaY * 0.004));
    photoCfg.focusDist = Math.max(2.0, Math.min(16.0, photoCfg.dist));
    if (elPbFoc) elPbFoc.value = String(Math.round(photoCfg.focusDist * 10));
    sceneDirty = true;
    syncPhotoUI();
  }, { passive: false });

  // ===== STATELESS HARDWARE MULTI-TOUCH ENGINE (Raw e.touches Scanner + Strict Non-Touch PointerId Fallback) =====
  // On touchscreens, EVERY touchstart/touchmove/touchend/touchcancel rebuilds control state directly from
  // the OS's live `e.touches` array (all fingers physically on the glass right now).
  // Releasing, tapping, wiggling, or canceling GAS can NEVER clear a finger still resting on LEFT/RIGHT/JOY/WHEEL!
  const elArrowsPad = document.getElementById('arrows-pad');
  const hasNativeTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);

  const leftState  = { arrowL: false, arrowR: false, joyActive: false, joyX: 0, joyGas: 0, joyBrake: 0, knobX: 0, knobY: 0, wheelActive: false, wheelX: 0, wheelDeg: 0 };
  const rightState = { gas: false, brake: false, handbrake: false };

  // Touch identifier anchors + explicit liveTouches map so buggy WebViews that empty e.touches on GAS release NEVER drop LEFT/JOY!
  let joyTouchId = null;
  let wheelTouchId = null;
  const arrowTouchIds = new Set();
  const pedalTouchMap = new Map(); // touchId -> 'gas' | 'brake' | 'handbrake'
  const liveTouches = new Map();   // touchId -> { x, y }

  // Strict pointerId anchors for desktop mouse / stylus / pointer-only WebViews
  const pedalPtrSets = [];
  const arrowPtrs = new Map();
  let joyPtrId = null;
  let wheelPtrId = null;

  function hitBox(el, x, y, pad = 6) {
    if (!el) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad;
  }

  // Convert screen-space offset from element center into visual local (right, up) pixels (handles 90° forced landscape!)
  function localOffset(el, x, y) {
    const r = el.getBoundingClientRect();
    const cx = r.left + r.width * 0.5;
    const cy = r.top + r.height * 0.5;
    if (isForcedRot) {
      // Stage rotated +90° CW: visual Right = +screenY, visual Up = +screenX!
      return { dx: y - cy, dUp: x - cx };
    }
    return { dx: x - cx, dUp: -(y - cy) };
  }

  function clearJoy() {
    leftState.joyActive = false; leftState.joyX = 0; leftState.joyGas = 0; leftState.joyBrake = 0;
    leftState.knobX = 0; leftState.knobY = 0;
  }
  function clearWheel() {
    leftState.wheelActive = false; leftState.wheelX = 0; leftState.wheelDeg = 0;
  }
  function applyJoyPoint(x, y) {
    const { dx, dUp } = localOffset(elJoyPad, x, y);
    const maxR = 46;
    const mag = Math.hypot(dx, dUp);
    const cl = mag > maxR ? maxR / mag : 1;
    leftState.joyActive = true;
    leftState.knobX = dx * cl;
    leftState.knobY = -dUp * cl;
    const rawX = Math.max(-1, Math.min(1, dx / 54));
    const dz = dUp > 18 ? 0.16 : 0.11;
    const ax = Math.abs(rawX);
    leftState.joyX = ax <= dz ? 0 : Math.sign(rawX) * ((ax - dz) / (1 - dz));
    // Smooth 1-thumb throttle when pushing UP (even while turning L/R),
    // but ONLY trigger brake when deliberately pulling straight DOWN (never during normal L/R steering!).
    leftState.joyGas = dUp > 18 ? Math.min(1, (dUp - 18) / 26) : 0;
    leftState.joyBrake = (dUp < -30 && -dUp > Math.abs(dx) * 1.15) ? Math.min(1, (-dUp - 30) / 22) : 0;
  }
  function applyWheelPoint(x, y) {
    const { dx } = localOffset(elWheelPad, x, y);
    const rawX = Math.max(-1, Math.min(1, dx / 58));
    const dz = 0.08;
    const ax = Math.abs(rawX);
    leftState.wheelActive = true;
    leftState.wheelX = ax <= dz ? 0 : Math.sign(rawX) * ((ax - dz) / (1 - dz));
    leftState.wheelDeg = leftState.wheelX * 125;
  }

  function clearAllTouchState() {
    joyTouchId = null;
    wheelTouchId = null;
    arrowTouchIds.clear();
    pedalTouchMap.clear();
    liveTouches.clear();
    for (const s of pedalPtrSets) s.clear();
    arrowPtrs.clear();
    joyPtrId = null;
    wheelPtrId = null;
    leftState.arrowL = false; leftState.arrowR = false;
    clearJoy();
    clearWheel();
    rightState.gas = false; rightState.brake = false; rightState.handbrake = false;
    recomputeControls();
  }

  function recomputeControls() {
    let steerVal = 0;
    if (ctrlMode === 'arrows') {
      steerVal = (leftState.arrowR ? 1 : 0) - (leftState.arrowL ? 1 : 0);
    } else if (ctrlMode === 'joy') {
      steerVal = leftState.joyX;
    } else if (ctrlMode === 'wheel') {
      steerVal = leftState.wheelX;
    }

    const gasVal   = Math.max(rightState.gas ? 1.0 : 0.0, ctrlMode === 'joy' ? leftState.joyGas : 0.0);
    const brakeVal = Math.max(rightState.brake ? 1.0 : 0.0, ctrlMode === 'joy' ? leftState.joyBrake : 0.0);
    const hb       = rightState.handbrake;

    touchInput.steerAnalog = Math.max(-1, Math.min(1, steerVal));
    touchInput.gas = gasVal;
    touchInput.brake = brakeVal;
    touchInput.handbrake = hb;

    // Tactile Visual Feedback
    elJoyPad?.classList.toggle('active', leftState.joyActive);
    if (elJoyKnob) elJoyKnob.style.transform = `translate(${leftState.knobX.toFixed(1)}px, ${leftState.knobY.toFixed(1)}px)`;
    elLeftBtn?.classList.toggle('pressed', leftState.arrowL);
    elRightBtn?.classList.toggle('pressed', leftState.arrowR);
    if (elWheelSvg) elWheelSvg.style.transform = `rotate(${leftState.wheelDeg.toFixed(1)}deg)`;
    elGasPedal?.classList.toggle('pressed', rightState.gas || (ctrlMode === 'joy' && leftState.joyGas > 0.15));
    elBrakePedal?.classList.toggle('pressed', rightState.brake || (ctrlMode === 'joy' && leftState.joyBrake > 0.15));
    elDriftPedal?.classList.toggle('pressed', hb);
  }

  // ----- PATH 1: CHANGED-TOUCHES-SAFE CAPTURE-PHASE TOUCH ENGINE -----
  function isTouchOnControl(x, y) {
    if (hitBox(elGasPedal, x, y, 5) || hitBox(elBrakePedal, x, y, 5) || hitBox(elDriftPedal, x, y, 4)) return true;
    if (ctrlMode === 'arrows' && (hitBox(elLeftBtn, x, y, 6) || hitBox(elRightBtn, x, y, 6) || hitBox(elArrowsPad, x, y, 4))) return true;
    if (ctrlMode === 'joy' && hitBox(elJoyPad, x, y, 14)) return true;
    if (ctrlMode === 'wheel' && hitBox(elWheelPad, x, y, 14)) return true;
    return false;
  }

  function applyLiveTouchMap() {
    let rGas = false, rBrake = false, rHb = false;
    let aL = false, aR = false;
    let foundJoy = false, foundWheel = false;

    for (const [id, pt] of liveTouches.entries()) {
      const x = pt.x, y = pt.y;
      let pRole = pedalTouchMap.get(id);
      if (!pRole && id !== joyTouchId && id !== wheelTouchId && !arrowTouchIds.has(id)) {
        if (hitBox(elGasPedal, x, y, 5)) pRole = 'gas';
        else if (hitBox(elBrakePedal, x, y, 5)) pRole = 'brake';
        else if (hitBox(elDriftPedal, x, y, 4)) pRole = 'handbrake';
        if (pRole) pedalTouchMap.set(id, pRole);
      }
      if (pRole) {
        if (pRole === 'gas') rGas = true;
        else if (pRole === 'brake') rBrake = true;
        else if (pRole === 'handbrake') rHb = true;
        continue;
      }

      if (ctrlMode === 'arrows') {
        if (arrowTouchIds.has(id) || hitBox(elLeftBtn, x, y, 6) || hitBox(elRightBtn, x, y, 6) || hitBox(elArrowsPad, x, y, 4)) {
          arrowTouchIds.add(id);
          const { dx } = localOffset(elArrowsPad, x, y);
          if (dx < 0) aL = true; else aR = true;
        }
      } else if (ctrlMode === 'joy') {
        if (id === joyTouchId || (joyTouchId === null && hitBox(elJoyPad, x, y, 14))) {
          joyTouchId = id;
          applyJoyPoint(x, y);
          foundJoy = true;
        }
      } else if (ctrlMode === 'wheel') {
        if (id === wheelTouchId || (wheelTouchId === null && hitBox(elWheelPad, x, y, 14))) {
          wheelTouchId = id;
          applyWheelPoint(x, y);
          foundWheel = true;
        }
      }
    }

    if (!foundJoy) clearJoy();
    if (!foundWheel) clearWheel();
    leftState.arrowL = aL;
    leftState.arrowR = aR;
    rightState.gas = rGas;
    rightState.brake = rBrake;
    rightState.handbrake = rHb;

    if (rGas || rBrake || rHb || aL || aR || foundJoy || foundWheel) takeManual();
    recomputeControls();
  }

  let lastDbgTag = '';
  function showDbg(tag) {
    if (!touchDbg || !elTouchDbg) return;
    const cur = `${tag} G${rightState.gas?1:0}L${leftState.arrowL?1:0}R${leftState.arrowR?1:0}J${leftState.joyX.toFixed(1)}`;
    elTouchDbg.textContent = lastDbgTag ? `${lastDbgTag} → ${cur}` : cur;
    lastDbgTag = tag;
  }

  // Detect Android App previewer WebView bug where lifting 1 of 2 fingers causes host ViewGroup
  // to fire touchcancel ~100ms later on the remaining finger: smoothly decay steering (no wall jerk)
  // and show a one-time actionable hint.
  let lastMultiEndTs = 0;
  let cancelGraceSteer = 0;
  let cancelGraceUntil = 0;
  let webviewWarnShown = false;
  let webviewWarnTimer = 0;
  function notifyWebviewCancel() {
    if (webviewWarnShown || !elWebviewWarn) return;
    webviewWarnShown = true;
    elWebviewWarn.style.display = 'block';
    clearTimeout(webviewWarnTimer);
    webviewWarnTimer = setTimeout(() => { if (elWebviewWarn) elWebviewWarn.style.display = 'none'; }, 7500);
  }

  function onGlobalTouch(e) {
    if (menuOpen) return;
    let changedIsUiBtn = false;
    let changedHitsCtrl = false;
    if (e.changedTouches) {
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        const isBtn = !!(t.target && t.target.closest && t.target.closest('button'));
        if (isBtn) changedIsUiBtn = true;
        else if (isTouchOnControl(t.clientX, t.clientY)) changedHitsCtrl = true;
      }
    }
    const anyHeld = (liveTouches.size > 0);
    if (!changedHitsCtrl && !anyHeld) return;
    if (!changedIsUiBtn && e.cancelable) e.preventDefault();

    const prevCount = liveTouches.size;
    const prevSteer = touchInput.steerAnalog;

    if (e.type === 'touchstart' || e.type === 'touchmove') {
      cancelGraceUntil = 0;
      if (e.touches) {
        for (let i = 0; i < e.touches.length; i++) {
          const t = e.touches[i];
          liveTouches.set(t.identifier, { x: t.clientX, y: t.clientY });
        }
      }
      if (e.changedTouches) {
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          liveTouches.set(t.identifier, { x: t.clientX, y: t.clientY });
        }
      }
    } else if (e.type === 'touchend' || e.type === 'touchcancel') {
      // ONLY delete fingers explicitly listed in e.changedTouches!
      // Even if a buggy Android WebView sends empty e.touches when GAS lifts, held LEFT/JOY fingers stay alive!
      if (e.changedTouches) {
        for (let i = 0; i < e.changedTouches.length; i++) {
          const id = e.changedTouches[i].identifier;
          liveTouches.delete(id);
          pedalTouchMap.delete(id);
          arrowTouchIds.delete(id);
          if (joyTouchId === id) joyTouchId = null;
          if (wheelTouchId === id) wheelTouchId = null;
        }
      }
      // Also refresh coordinates of any fingers the OS still reports in e.touches
      if (e.touches) {
        for (let i = 0; i < e.touches.length; i++) {
          const t = e.touches[i];
          liveTouches.set(t.identifier, { x: t.clientX, y: t.clientY });
        }
      }
      const now = performance.now();
      if (e.type === 'touchend' && prevCount >= 2 && liveTouches.size >= 1) {
        lastMultiEndTs = now;
      } else if (e.type === 'touchcancel') {
        if (Math.abs(prevSteer) > 0.05) {
          cancelGraceSteer = prevSteer;
          cancelGraceUntil = now + 320;
        }
        if ((now - lastMultiEndTs) < 550) {
          notifyWebviewCancel();
        }
      }
    }

    applyLiveTouchMap();
    const tIds = e.touches ? Array.from(e.touches, t => t.identifier).join(',') : '';
    const cIds = e.changedTouches ? Array.from(e.changedTouches, t => t.identifier).join(',') : '';
    showDbg(`${e.type.replace('touch', 't')}[T:${tIds}|C:${cIds}]`);
  }
  window.addEventListener('touchstart', onGlobalTouch, { passive: false, capture: true });
  window.addEventListener('touchmove', onGlobalTouch, { passive: false, capture: true });
  window.addEventListener('touchend', onGlobalTouch, { passive: false, capture: true });
  window.addEventListener('touchcancel', onGlobalTouch, { passive: false, capture: true });

  // ----- PATH 2: DESKTOP MOUSE / NON-TOUCH POINTER FALLBACK -----
  // On touch-capable Android WebViews, DO NOT register PointerEvent listeners on controls so Blink
  // never sees dual TouchEvent + PointerEvent gesture ownership conflicts; only keep mouse fallback!
  const skipTouchPtr = (e) => hasNativeTouch && e.pointerType === 'touch';
  const isRightPedalPt = (x, y) => hitBox(elGasPedal, x, y, 16) || hitBox(elBrakePedal, x, y, 16) || hitBox(elDriftPedal, x, y, 14);
  const isPtrOnPedal = (id) => pedalPtrSets.some(s => s.has(id));
  let lastPedalUpId = null, lastPedalUpTs = 0;
  const justReleasedPedalSameId = (id) => id === lastPedalUpId && (performance.now() - lastPedalUpTs) < 25;

  for (const el of [elGasPedal, elBrakePedal, elDriftPedal, elJoyPad, elArrowsPad, elWheelPad]) {
    if (el) el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  if (!hasNativeTouch) {
    function bindPointerPedal(el, key) {
      if (!el) return;
      const ownIds = new Set();
      pedalPtrSets.push(ownIds);
      el.addEventListener('pointerdown', (e) => {
        if (menuOpen || skipTouchPtr(e)) return;
        e.preventDefault(); e.stopPropagation();
        ownIds.add(e.pointerId); takeManual();
        if (!rightState[key]) { rightState[key] = true; recomputeControls(); }
        showDbg(`pdown(${e.pointerId},${e.pointerType})`);
      });
      const endPtr = (e) => {
        if (skipTouchPtr(e) || !ownIds.delete(e.pointerId)) return;
        lastPedalUpId = e.pointerId; lastPedalUpTs = performance.now();
        const active = ownIds.size > 0;
        if (rightState[key] !== active) { rightState[key] = active; recomputeControls(); }
        showDbg(`${e.type}(${e.pointerId})`);
      };
      window.addEventListener('pointerup', endPtr);
      window.addEventListener('pointercancel', endPtr);
    }
    bindPointerPedal(elGasPedal, 'gas');
    bindPointerPedal(elBrakePedal, 'brake');
    bindPointerPedal(elDriftPedal, 'handbrake');

    if (elJoyPad) {
      elJoyPad.addEventListener('pointerdown', (e) => {
        if (menuOpen || skipTouchPtr(e) || joyPtrId !== null) return;
        e.preventDefault(); e.stopPropagation();
        joyPtrId = e.pointerId; takeManual(); applyJoyPoint(e.clientX, e.clientY); recomputeControls();
        showDbg(`joyDown(${e.pointerId})`);
      });
      window.addEventListener('pointermove', (e) => {
        if (skipTouchPtr(e) || e.pointerId !== joyPtrId) return;
        if (isPtrOnPedal(e.pointerId) && isRightPedalPt(e.clientX, e.clientY)) return;
        applyJoyPoint(e.clientX, e.clientY); recomputeControls();
      });
      const endJoy = (e) => {
        if (skipTouchPtr(e) || e.pointerId !== joyPtrId) return;
        if (justReleasedPedalSameId(e.pointerId)) return;
        joyPtrId = null; clearJoy(); recomputeControls();
        showDbg(`joyUp(${e.pointerId})`);
      };
      window.addEventListener('pointerup', endJoy);
      window.addEventListener('pointercancel', endJoy);
    }

    if (elArrowsPad) {
      const syncArrowPtrs = () => {
        let aL = false, aR = false;
        for (const side of arrowPtrs.values()) { if (side === 'L') aL = true; else aR = true; }
        if (leftState.arrowL !== aL || leftState.arrowR !== aR) {
          leftState.arrowL = aL; leftState.arrowR = aR; recomputeControls();
        }
      };
      elArrowsPad.addEventListener('pointerdown', (e) => {
        if (menuOpen || skipTouchPtr(e)) return;
        e.preventDefault(); e.stopPropagation(); takeManual();
        const { dx } = localOffset(elArrowsPad, e.clientX, e.clientY);
        arrowPtrs.set(e.pointerId, dx < 0 ? 'L' : 'R'); syncArrowPtrs();
        showDbg(`arrDown(${e.pointerId})`);
      });
      window.addEventListener('pointermove', (e) => {
        if (skipTouchPtr(e) || !arrowPtrs.has(e.pointerId)) return;
        if (isPtrOnPedal(e.pointerId) && isRightPedalPt(e.clientX, e.clientY)) return;
        const { dx } = localOffset(elArrowsPad, e.clientX, e.clientY);
        arrowPtrs.set(e.pointerId, dx < 0 ? 'L' : 'R'); syncArrowPtrs();
      });
      const endArr = (e) => {
        if (skipTouchPtr(e) || !arrowPtrs.has(e.pointerId)) return;
        if (justReleasedPedalSameId(e.pointerId)) return;
        arrowPtrs.delete(e.pointerId);
        syncArrowPtrs();
        showDbg(`arrUp(${e.pointerId})`);
      };
      window.addEventListener('pointerup', endArr);
      window.addEventListener('pointercancel', endArr);
    }

    if (elWheelPad) {
      elWheelPad.addEventListener('pointerdown', (e) => {
        if (menuOpen || skipTouchPtr(e) || wheelPtrId !== null) return;
        e.preventDefault(); e.stopPropagation();
        wheelPtrId = e.pointerId; takeManual(); applyWheelPoint(e.clientX, e.clientY); recomputeControls();
      });
      window.addEventListener('pointermove', (e) => {
        if (skipTouchPtr(e) || e.pointerId !== wheelPtrId) return;
        if (isPtrOnPedal(e.pointerId) && isRightPedalPt(e.clientX, e.clientY)) return;
        applyWheelPoint(e.clientX, e.clientY); recomputeControls();
      });
      const endWheel = (e) => {
        if (skipTouchPtr(e) || e.pointerId !== wheelPtrId) return;
        if (justReleasedPedalSameId(e.pointerId)) return;
        wheelPtrId = null; clearWheel(); recomputeControls();
      };
      window.addEventListener('pointerup', endWheel);
      window.addEventListener('pointercancel', endWheel);
    }
  }

  // Prevent iOS/Android pinch-zoom gestures on stage from ever cancelling active multi-touch controls
  if (elStage) {
    elStage.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });
  }

  refreshRouteUI();
  syncUI();

  // ===== FRAMELESS TRANSPARENT 1:1 GPS TRACK MINIMAP (Forza / CarX Style) =====
  const mapCanvas = document.getElementById('minimap');
  const mapCtx = mapCanvas.getContext('2d');
  let mapMinX = 1e9, mapMaxX = -1e9, mapMinZ = 1e9, mapMaxZ = -1e9, mapSpan = 1;
  const mapPad = 14;
  function updateMinimapBounds() {
    mapMinX = 1e9; mapMaxX = -1e9; mapMinZ = 1e9; mapMaxZ = -1e9;
    for (let i = 0; i < world.n; i++) {
      if (world.rx[i] < mapMinX) mapMinX = world.rx[i];
      if (world.rx[i] > mapMaxX) mapMaxX = world.rx[i];
      if (world.rz[i] < mapMinZ) mapMinZ = world.rz[i];
      if (world.rz[i] > mapMaxZ) mapMaxZ = world.rz[i];
    }
    mapSpan = Math.max(mapMaxX - mapMinX, mapMaxZ - mapMinZ) || 1;
  }
  updateMinimapBounds();
  const toMapX = (x) => mapPad + ((x - mapMinX) / mapSpan) * (mapCanvas.width - mapPad * 2);
  const toMapY = (z) => mapPad + ((z - mapMinZ) / mapSpan) * (mapCanvas.height - mapPad * 2);

  function drawMinimap() {
    if (!showMap) return;
    const ctx = mapCtx, w = mapCanvas.width, h = mapCanvas.height;
    ctx.clearRect(0, 0, w, h);

    // Subtle dark outer halo stroke so frameless track outline stays crisp over bright sky OR dark forest!
    ctx.beginPath();
    for (let i = 0; i < world.n; i += 4) {
      const mx = toMapX(world.rx[i]), my = toMapY(world.rz[i]);
      if (i === 0) ctx.moveTo(mx, my); else ctx.lineTo(mx, my);
    }
    ctx.strokeStyle = 'rgba(6, 10, 18, 0.72)';
    ctx.lineWidth = 7; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = 3.2; ctx.stroke();

    const curIdx = Math.min(world.n - 1, Math.floor(phys.s / world.ds));
    ctx.beginPath();
    if (phys.dir === -1) {
      for (let i = curIdx; i < world.n; i += 4) {
        const mx = toMapX(world.rx[i]), my = toMapY(world.rz[i]);
        if (i === curIdx) ctx.moveTo(mx, my); else ctx.lineTo(mx, my);
      }
    } else {
      for (let i = 0; i <= curIdx; i += 4) {
        const mx = toMapX(world.rx[i]), my = toMapY(world.rz[i]);
        if (i === 0) ctx.moveTo(mx, my); else ctx.lineTo(mx, my);
      }
    }
    ctx.strokeStyle = '#facc15'; ctx.lineWidth = 3.2; ctx.stroke();

    // Mark Taiwan 台9線 fixed speed cameras on minimap when radar is enabled
    if (radarOn && world.speedCameras) {
      for (const sc of world.speedCameras) {
        const si = Math.min(world.n - 1, Math.floor(sc.s / world.ds));
        const sx = toMapX(world.rx[si]), sy = toMapY(world.rz[si]);
        ctx.fillStyle = '#facc15';
        ctx.beginPath(); ctx.arc(sx, sy, 2.7, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#090d16'; ctx.lineWidth = 1.1; ctx.stroke();
      }
    }

    const cx = toMapX(phys.pos[0]), cy = toMapY(phys.pos[2]);
    ctx.fillStyle = '#ff3b30';
    ctx.beginPath(); ctx.arc(cx, cy, 5.2, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.0; ctx.stroke();
    // Subtle heading tick on minimap dot
    const hl = Math.hypot(phys.fwd[0], phys.fwd[2]) || 1;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + (phys.fwd[0] / hl) * 8.5, cy + (phys.fwd[2] / hl) * 8.5);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.0; ctx.stroke();
  }

  const projM = new Float32Array(16);
  const viewM = new Float32Array(16);
  const vpM   = new Float32Array(16);
  const invVpM = new Float32Array(16);

  const lookAheadRf = {};
  function computeAutoInput() {
    const dir = phys.dir || 1;
    const sNear = Math.max(0, Math.min(world.lengthM - 1, phys.s + dir * 22));
    const sFar  = Math.max(0, Math.min(world.lengthM - 1, phys.s + dir * 64));
    const rfNear = world.sampleRoad(sNear, lookAheadRf);
    const kNear = rfNear.k * dir; // driver-frame curvature!
    const rfFar = world.sampleRoad(sFar, {});
    const maxK = Math.max(Math.abs(kNear), Math.abs(rfFar.k), Math.abs(phys.rf.k));
    const targetV = Math.max(8.5, Math.min(19.5, 0.34 / Math.sqrt(maxK + 0.00028)));
    const targetLane = dir * (2.0 - Math.sign(kNear) * 0.60);
    const errD = (targetLane - phys.d) * dir; // driver-frame lateral error (+ = right)
    const desiredYaw = Math.max(-0.45, Math.min(0.45, errD * 0.14 + kNear * 18.0));
    const steerCmd = Math.max(-1, Math.min(1, (desiredYaw - phys.yawRel) * 2.6));
    return {
      gas: phys.v < targetV ? 1 : 0,
      brake: phys.v > targetV + 2.2 ? 1 : 0,
      handbrake: false,
      autoGas: false,
      left: false, right: false,
      steerAnalog: steerCmd,
    };
  }

  function readInput() {
    if (menuOpen || photoModalOpen || lightboxOpen) return { gas: 0, brake: 1, handbrake: false, autoGas: false, left: false, right: false, steerAnalog: 0, launchHold: false };
    const launchHold = (startTimer >= 0 && startTimer < 2.75);
    // Check ALL connected physical Bluetooth/USB gamepads first (auto-takes over from AI cruise!)
    let gpSteer = 0, gpGas = 0, gpBrake = 0, gpHb = false;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const gp of pads) {
      if (!gp || !gp.connected) continue;
      if (Math.abs(gp.axes[0] || 0) > 0.12) gpSteer = gp.axes[0];
      if ((gp.buttons[7]?.value || 0) > 0.08) gpGas = gp.buttons[7].value;
      if ((gp.buttons[6]?.value || 0) > 0.08) gpBrake = gp.buttons[6].value;
      if (gp.buttons[0]?.pressed || gp.buttons[1]?.pressed) gpHb = true;
      if (Math.abs(gpSteer) > 0.12 || gpGas > 0.1 || gpBrake > 0.1 || gpHb) {
        takeManual();
      }
      break;
    }
    if (autoDrive) {
      const ai = computeAutoInput();
      ai.launchHold = launchHold;
      // Playful AI engine revving right before green light!
      if (launchHold) ai.gas = startStage >= 2 ? 0.55 : 0.15;
      return ai;
    }
    let touchSteer = touchInput.steerAnalog;
    if (Math.abs(touchSteer) < 0.01 && cancelGraceUntil > 0) {
      const rem = cancelGraceUntil - performance.now();
      if (rem > 0) touchSteer = cancelGraceSteer * (rem / 320);
      else cancelGraceUntil = 0;
    }
    const steerAnalog = Math.abs(gpSteer) > 0.05 ? gpSteer : touchSteer;
    const keyGas = (keys.ArrowUp || keys.KeyW) ? 1 : 0;
    const keyBrk = (keys.ArrowDown || keys.KeyS) ? 1 : 0;
    return {
      gas: Math.max(keyGas, Number(touchInput.gas) || 0, gpGas),
      brake: Math.max(keyBrk, Number(touchInput.brake) || 0, gpBrake),
      handbrake: !!(keys.Space || keys.ShiftLeft || keys.ShiftRight || touchInput.handbrake || gpHb),
      autoGas: autoGas,
      left: !!(keys.ArrowLeft || keys.KeyA),
      right: !!(keys.ArrowRight || keys.KeyD),
      steerAnalog,
      steerSens: SENS_LEVELS[sensIdx],
      launchHold,
    };
  }

  // HUD updates (~24 Hz)
  const elKm     = document.getElementById('hud-km');
  const elZone   = document.getElementById('hud-zone');
  const elSub    = document.getElementById('hud-sub');
  const elSpeed  = document.getElementById('hud-speed');
  const elGear   = document.getElementById('hud-gear');
  const elRpmBar = document.getElementById('hud-rpm-bar');
  const elBoost  = document.getElementById('hud-boost');
  const elWarn   = document.getElementById('hud-warn');
  const elDrift  = document.getElementById('hud-drift');

  let hudAccum = 0;
  function updateHUD(dt) {
    hudAccum += dt;
    if (hudAccum < 0.04) return;
    hudAccum = 0;

    const pDir = phys.dir || 1;
    const km = (world.meta.startKm + phys.s / 1000).toFixed(1);
    elKm.textContent = `台9線 ${km}K ${pDir === -1 ? '▲上坡' : '▼'}`;
    let zone = world.landmarks[0].name;
    for (const lm of world.landmarks) {
      if (phys.s >= lm.data[0] - 400) zone = lm.name;
    }
    elZone.textContent = phys.finished
      ? (pDir === -1 ? `🏁 抵達${world.meta.startName}！` : `🏁 抵達${world.meta.endName}！`)
      : zone;
    const mm = Math.floor(phys.runTime / 60);
    const ss = (phys.runTime % 60).toFixed(1).padStart(4, '0');
    const tStr = ticketCount > 0 ? ` · 📸${ticketCount}` : '';
    const gradePct = phys.rf.grade * pDir * 100;
    const gradeStr = `${gradePct >= 0 ? '+' : ''}${gradePct.toFixed(1)}%`;
    const wxTag = dynRainLabel ? ` · 🌧${dynRainLabel}` : (dynFogLabel ? ` · 🌫${dynFogLabel}` : '');
    elSub.textContent = `${Math.round(phys.pos[1])}m · ${gradeStr} · ${String(mm).padStart(2, '0')}:${ss}${tStr}${wxTag}`;

    const sp = phys.spec;
    elSpeed.textContent = String(Math.round(Math.abs(phys.v) * 3.6));
    elGear.textContent = phys.v < -0.5 ? 'R' : (sp.isCvt ? 'CVT' : String(phys.gear));
    const redline = sp.redline || 8400;
    const rpmPct = Math.min(100, Math.max(0, (phys.rpm / redline) * 100));
    elRpmBar.style.width = `${rpmPct}%`;
    elRpmBar.style.background = phys.rpm > redline * 0.86
      ? 'linear-gradient(90deg, #f59e0b, #ef4444)'
      : 'linear-gradient(90deg, #38bdf8, #facc15)';
    if (sp.isMoto) {
      elBoost.textContent = phys.leanDeg >= 4 ? `LEAN ${phys.leanDeg}°` : `${Math.round(phys.rpm).toLocaleString()} RPM`;
    } else if (sp.hasTurbo) {
      elBoost.textContent = `${phys.boost >= 0 ? '+' : ''}${phys.boost.toFixed(1)} BAR`;
    } else {
      elBoost.textContent = `${Math.round(phys.rpm).toLocaleString()} RPM`;
    }

    let peakK = 0;
    for (let ahead = 55; ahead <= 170; ahead += 25) {
      const sLook = Math.max(0, Math.min(world.lengthM - 1, phys.s + pDir * ahead));
      const k = world.sampleRoad(sLook, lookAheadRf).k * pDir;
      if (Math.abs(k) > Math.abs(peakK)) peakK = k;
    }
    if (Math.abs(peakK) > 0.015) {
      const r = Math.round(1 / Math.abs(peakK));
      const tight = r < 55 ? '髮夾彎' : '急彎';
      elWarn.textContent = peakK > 0 ? `右${tight} R${r}m ➔` : `⬅ 左${tight} R${r}m`;
      elWarn.classList.add('show');
    } else {
      elWarn.classList.remove('show');
    }

    // Speed Camera Radar Approach / Overspeed Ticket Banner (works both downhill & reverse uphill!)
    if (elRadar) {
      if (radarBannerTimer > 0) {
        elRadar.textContent = radarBannerText;
        elRadar.classList.toggle('ticket', radarBannerMode === 'ticket');
        elRadar.classList.toggle('ok', radarBannerMode === 'ok');
        elRadar.classList.add('show');
      } else if (radarOn && world.speedCameras) {
        let nearCam = null, nearDist = 9999;
        for (const sc of world.speedCameras) {
          const dist = (sc.s - phys.s) * pDir;
          if (dist > 6 && dist <= 175 && dist < nearDist) { nearCam = sc; nearDist = dist; }
        }
        if (nearCam) {
          elRadar.textContent = `📸 前方 ${Math.round(nearDist)}m 測速照相（${nearCam.km}）· 限速 ${nearCam.limit}`;
          elRadar.classList.remove('ticket', 'ok');
          elRadar.classList.add('show');
        } else {
          elRadar.classList.remove('show', 'ticket', 'ok');
        }
      } else {
        elRadar.classList.remove('show', 'ticket', 'ok');
      }
    }

    // Transient drift popup ONLY during active drift or 2s after banking (never clutters screen!)
    if (phys.driftActive && phys.driftScore > 25) {
      elDrift.textContent = `DRIFT +${Math.round(phys.driftScore).toLocaleString()} · ${Math.round(phys.driftDist)}m`;
      elDrift.classList.add('show');
    } else if (phys.driftBannerTimer > 0 && phys.lastDriftBank > 0) {
      elDrift.textContent = `NICE DRIFT +${phys.lastDriftBank.toLocaleString()}`;
      elDrift.classList.add('show');
    } else {
      elDrift.classList.remove('show');
    }

    drawMinimap();
  }

  const lightViewM = new Float32Array(16);
  const lightProjM = new Float32Array(16);
  const lightVpM   = new Float32Array(16);
  let shadowActive = false;

  const envProjM = new Float32Array(16);
  const envViewM = new Float32Array(16);
  const envVpM   = new Float32Array(16);
  const envInvM  = new Float32Array(16);
  perspective(envProjM, Math.PI * 0.5, 1.0, 0.35, 18000);
  let envCubeReady = false;
  let envCubeTick = 0;
  let envLastX = 1e9, envLastZ = 1e9, envLastTime = -1, envLastRoute = '';

  function setCommonUniforms(prog, tm, tSec, eye = camEye, allowEnv = true) {
    prog.set('uCam', eye[0], eye[1], eye[2]);
    prog.set('uSunDir', tm.sunDir[0], tm.sunDir[1], tm.sunDir[2]);
    prog.set('uSunCol', tm.sunCol[0], tm.sunCol[1], tm.sunCol[2]);
    prog.set('uSkyZenith', tm.skyZenith[0], tm.skyZenith[1], tm.skyZenith[2]);
    prog.set('uSkyHorizon', tm.skyHorizon[0], tm.skyHorizon[1], tm.skyHorizon[2]);
    prog.set('uFogCol', tm.fogCol[0], tm.fogCol[1], tm.fogCol[2]);
    prog.set('uAtmo', dynFogDensity, tm.night, Math.max(tm.wet, dynRain * 0.95), tSec);
    prog.set('uCarPos', phys.pos[0], phys.pos[1], phys.pos[2]);
    prog.set('uCarFwd', phys.fwd[0], phys.fwd[1], phys.fwd[2]);
    prog.set('uCarRight', phys.right[0], phys.right[1], phys.right[2]);
    prog.set('uCarSize', phys.spec.halfW, phys.spec.halfL);
    prog.set('uCarLights', tm.headlights, Math.max(phys.brake, phys.handbrake * 0.8), Math.abs(phys.v), phys.backfire);
    prog.set('uLightVP', lightVpM);
    prog.set('uShadowMap', 3);
    prog.set('uShadowOn', shadowActive ? 1.0 : 0.0);
    prog.set('uEnv', 8);
    prog.set('uEnvOn', (allowEnv && envCubeReady) ? 1.0 : 0.0);
  }

  let envPendingFaces = [];
  function renderEnvCubePass(tm, tSecNow) {
    if (!tEnvCube || !tEnvCube.ok) return;
    const cx = phys.pos[0], cy = phys.pos[1] + 1.25, cz = phys.pos[2];
    const moved = Math.hypot(cx - envLastX, cz - envLastZ);
    const jumped = !envCubeReady || moved > 14 || envLastTime !== timeIdx || envLastRoute !== activeRouteId;
    if (jumped) {
      envPendingFaces = [0, 1, 2, 3, 4, 5];
      envLastX = cx; envLastZ = cz; envLastTime = timeIdx; envLastRoute = activeRouteId;
    }
    let faces;
    if (envPendingFaces.length > 0) {
      // On mobile GPUs, spread 6 cubemap faces across 3 frames (2 faces/frame) so Android never hits a GPU watchdog reset!
      faces = isMobileGpu ? envPendingFaces.splice(0, 2) : envPendingFaces.splice(0, 6);
    } else if (moved >= (isMobileGpu ? 2.8 : 1.2)) {
      faces = [envCubeTick % 6];
      envLastX = cx; envLastZ = cz; envLastTime = timeIdx; envLastRoute = activeRouteId;
    } else {
      return;
    }
    envCubeTick++;
    const ePos = [cx, cy, cz];

    // Unbind TEXTURE8 cubemap before rendering into tEnvCube FBOs (prevents WebGL2 feedback loop!) and bind shadow map on TEXTURE3
    gl.activeTexture(gl.TEXTURE8);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, null);
    if (tShadow && tShadow.ok) {
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, tShadow.tex);
    }

    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);

    for (const fi of faces) {
      const f = ENV_CUBE_FACES[fi];
      lookAt(envViewM, ePos, [cx + f.t[0], cy + f.t[1], cz + f.t[2]], f.u);
      mul4(envVpM, envProjM, envViewM);
      invert4(envInvM, envVpM);

      gl.bindFramebuffer(gl.FRAMEBUFFER, tEnvCube.fbs[fi]);
      gl.viewport(0, 0, tEnvCube.size, tEnvCube.size);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      gl.depthMask(false);
      P.sky.use().set('uInvViewProj', envInvM);
      setCommonUniforms(P.sky, tm, tSecNow, ePos, false);
      gl.bindVertexArray(emptyVao);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.depthMask(true);

      if (gpu.ocean) {
        P.ocean.use().set('uViewProj', envVpM);
        setCommonUniforms(P.ocean, tm, tSecNow, ePos, false);
        gl.bindVertexArray(gpu.ocean.vao);
        gl.drawArrays(gl.TRIANGLES, 0, gpu.ocean.count);
      }

      gl.activeTexture(gl.TEXTURE4);
      const wb = gpu.wideLandBounds;
      gl.bindTexture(gl.TEXTURE_2D, gpu.wideLandTex);
      P.terrain.use()
        .set('uViewProj', envVpM)
        .set('uLandTex', 4)
        .set('uLandBounds', wb[0], wb[1], wb[2], wb[3])
        .set('uHasLandTex', gpu.hasWideLandTex ? 1.0 : 0.0)
        .set('uIsWide', 1.0)
        .set('uLandMode', gpu.wideLandMode ? 1.0 : 0.0);
      setCommonUniforms(P.terrain, tm, tSecNow, ePos, false);
      gl.bindVertexArray(gpu.wideTerrain.vao);
      gl.drawElements(gl.TRIANGLES, gpu.wideTerrain.count, gl.UNSIGNED_INT, 0);

      // Render 1:1 local terrain + steep rock cut-slope corridor so reflections never show jagged distant wide-terrain edges!
      const lb = gpu.landBounds;
      gl.bindTexture(gl.TEXTURE_2D, gpu.landTex);
      P.terrain
        .set('uLandBounds', lb[0], lb[1], lb[2], lb[3])
        .set('uHasLandTex', gpu.hasLandTex ? 1.0 : 0.0)
        .set('uIsWide', 0.0)
        .set('uLandMode', gpu.landMode ? 1.0 : 0.0);
      gl.bindVertexArray(gpu.localTerrain.vao);
      gl.drawElements(gl.TRIANGLES, gpu.localTerrain.count, gl.UNSIGNED_INT, 0);
      if (gpu.corridorTerrain) {
        gl.bindVertexArray(gpu.corridorTerrain.vao);
        gl.drawElements(gl.TRIANGLES, gpu.corridorTerrain.count, gl.UNSIGNED_INT, 0);
      }

      P.road.use().set('uViewProj', envVpM).set('uHasRoadMir', 0.0);
      setCommonUniforms(P.road, tm, tSecNow, ePos, false);
      gl.bindVertexArray(gpu.road.vao);
      gl.drawElements(gl.TRIANGLES, gpu.road.count, gl.UNSIGNED_INT, 0);

      // Desktop GPUs also bake full instanced props, buildings & forest foliage into the 256px cubemap (mobile keeps sky+terrain+cut-slopes+road for fast, rock-solid GPU budget!)
      if (!isMobileGpu) {
        P.prop.use().set('uViewProj', envVpM);
        setCommonUniforms(P.prop, tm, tSecNow, ePos, false);
        for (const batch of gpu.props) {
          if (!batch.instCount || batch.isBuilding) continue;
          gl.bindVertexArray(batch.vao);
          gl.drawElementsInstanced(gl.TRIANGLES, batch.idxCount, gl.UNSIGNED_INT, 0, batch.instCount);
        }

        P.building.use().set('uViewProj', envVpM);
        setCommonUniforms(P.building, tm, tSecNow, ePos, false);
        for (const batch of gpu.props) {
          if (!batch.instCount || !batch.isBuilding) continue;
          gl.bindVertexArray(batch.vao);
          gl.drawElementsInstanced(gl.TRIANGLES, batch.idxCount, gl.UNSIGNED_INT, 0, batch.instCount);
        }

        if (gpu.leafTex && gpu.foliage) {
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, gpu.leafTex);
          P.leaf.use().set('uViewProj', envVpM).set('uLeafTex', 0);
          setCommonUniforms(P.leaf, tm, tSecNow, ePos, false);
          for (const batch of gpu.foliage) {
            if (!batch.instCount) continue;
            gl.bindVertexArray(batch.vao);
            gl.drawElementsInstanced(gl.TRIANGLES, batch.idxCount, gl.UNSIGNED_INT, 0, batch.instCount);
          }
        }
      }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE8);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, tEnvCube.tex);
    gl.generateMipmap(gl.TEXTURE_CUBE_MAP);
    if (envPendingFaces.length === 0) envCubeReady = true;
  }

  window.__beiyi = {
    phys, world, specs: VEHICLE_SPECS, traffic, audio,
    switchRoute(id) { return switchRoute(id); },
    getRouteId() { return activeRouteId; },
    setVehicle(i) { selectVehicle(i); },
    setDirection(d, jump = true) { setDirection(d, jump); },
    setTime(i) { timeIdx = i % TIME_MODES.length; sceneDirty = true; syncUI(); },
    setCam(i) { setCam(i); },
    setSector(s) { jumpTo(s, sectorIdx, routeDir); },
    setAuto(v) { autoDrive = !!v; syncUI(); },
    setRadar(v) { radarOn = !!v; syncUI(); },
    setTab(t) { setTab(t); },
    openMenu(v) { menuOpen = !!v; syncUI(); },
    openPhotos(i) { openPhotoModal(i); },
    openLightbox() { openLightbox(); },
    closePhotos() { closePhotoModal(); },
    getPhotos() { return ticketPhotos; },
    stepTraffic(dt) { stepTraffic(dt); },
    getMotoOvertakes() { return motoOvertakeCount; },
    getMotoPlayerOvertakes() { return motoPlayerOvertakeCount; },
    startCountdown() { startRaceCountdown(); },
    stepStart(dt) { stepStartLights(dt); },
    stepFinish(dt) { stepFinishSequence(dt); },
    getStartState() { return { timer: +startTimer.toFixed(2), stage: startStage, holding: startTimer >= 0 && startTimer < 2.75 }; },
    getFinishState() { return { finished: phys.finished, triggered: finishTriggered, timer: +finishTimer.toFixed(2), modalOpen: finishModalOpen }; },
    triggerFlash() { triggerCameraFlash(); },
    getTickets() { return { count: ticketCount, fines: totalFines }; },
    getGamePhase() { return { gamePhase, menuSub, garagePreview, seatCfg: { ...seatCfg }, wiperMode, dynRain, dynFogDensity, photoMode }; },
    openMainMenu(sub = 'home') { openMainMenu(sub); },
    setGaragePreview(mode) { garagePreview = mode === 'cockpit' ? 'cockpit' : 'ext'; sceneDirty = true; syncUI(); },
    setSeat(patch) { Object.assign(seatCfg, patch); saveSeatCfg(); sceneDirty = true; syncUI(); },
    setWiper(m) { wiperMode = ((m % 4) + 4) % 4; wiperWait = 0; syncUI(); },
    setHorn(on) { audio.setHorn(!!on, phys.spec.audioType); },
    startDrive() { startDriveFromMenu(); },
    setShowroomOrbit(patch) { Object.assign(showroomOrbit, patch); showroomOrbit.idleSec = 0; sceneDirty = true; },
    getCamState() { return { camMode, yawLag: +camYawLag.toFixed(4), fovDyn: +camFovDyn.toFixed(2), rollDyn: +camRollDyn.toFixed(4), slip: +(phys.slip || 0).toFixed(3), driftActive: !!phys.driftActive, pendulumBoost: +(phys.pendulumBoost || 0).toFixed(3), exitSurge: +(phys.exitSurge || 0).toFixed(3), speedKmh: +(Math.abs(phys.v) * 3.6).toFixed(1) }; },
    glbReady() { return !!(fleet[0].glb && fleet[0].glb.ready); },
    glbTris() { return fleet[0].glb ? fleet[0].glb.tris : 0; },
    setPhotoMode(on, cfg) {
      if (cfg && typeof cfg === 'object') {
        Object.assign(photoCfg, cfg);
        if (elPbFov) elPbFov.value = String(Math.round(photoCfg.fov));
        if (elPbAp)  elPbAp.value  = String(Math.round(photoCfg.aperture * 100));
        if (elPbFoc) elPbFoc.value = String(Math.round(photoCfg.focusDist * 10));
      }
      setPhotoMode(on);
      syncPhotoUI();
      sceneDirty = true;
    },
    repair() { repairVehicle(); },
    triggerImpact(lx, ly, lz, closingV = 14, scrape = false) {
      phys.damageCooldown = 0;
      phys.registerImpact(lx, ly, lz, closingV, scrape);
      sceneDirty = true;
      syncDamagePill();
      return this.getDamageState();
    },
    getDamageState() {
      return {
        bodyWear: +(phys.bodyWear || 0).toFixed(3),
        glassCrack: +(phys.glassCrack || 0).toFixed(3),
        scrapeSide: phys.scrapeSide || 0,
        tyrePressure: (phys.tyrePressure || [1, 1, 1, 1]).map(v => +v.toFixed(3)),
        tyreFlat: [...(phys.tyreFlat || [false, false, false, false])],
        hitSlots: (phys.hitSlots || [[0,0,0,0],[0,0,0,0]]).map(s => s.map(v => +v.toFixed(3))),
      };
    },
    getRenderScale() { return +renderScale.toFixed(3); },
    hdTileReady() { return !!(gpu && gpu.landHdReady); },
    corridorStats() {
      const b = world.sampleRoadBounds(phys.s);
      return {
        hasCorridorMesh: !!(gpu && gpu.corridorTerrain && gpu.corridorTerrain.count > 0),
        corridorTris: gpu?.corridorTerrain ? Math.round(gpu.corridorTerrain.count / 3) : 0,
        pullouts: (world.corridorMeta?.pullouts || []).length,
        bridges: (world.corridorMeta?.bridges || []).length,
        hereLeftW: +b.leftW.toFixed(2),
        hereRightW: +b.rightW.toFixed(2),
        hereIsBridge: b.isBridge,
        landHdReady: !!(gpu && gpu.landHdReady),
      };
    },
    setShowroomOrbit(cfg) {
      if (cfg && typeof cfg === 'object') Object.assign(showroomOrbit, cfg);
      showroomOrbit.idleSec = 0;
      sceneDirty = true;
    },
    skipFlyIn() { flyTimer = 0; },
  };

  // Mark 3D scene dirty whenever UI state changes (vehicle, paint, weather, camera, menu toggle)
  const markDirty = () => { sceneDirty = true; };
  elDrawerBackdrop.addEventListener('click', markDirty, true);
  window.addEventListener('resize', markDirty);

  const DT = 1 / 120;
  let accum = 0;
  let lastTs = performance.now();
  let tSec = 0;

  const ckProjM  = new Float32Array(16);
  const ckViewM  = new Float32Array(16);
  const ckVpM    = new Float32Array(16);
  const mirProjM = new Float32Array(16);
  const mirViewM = new Float32Array(16);
  const mirVpM   = new Float32Array(16);
  const mirInvM  = new Float32Array(16);
  const trafficRotM = new Float32Array(9);

  let lastShiftGear = 1;
  let shiftAnim = 0;

  function renderMirrorPass(eye, tm, tSecNow) {
    if (!tMirror || !tMirror.ok) return;
    const mEye = [
      eye[0] - phys.fwd[0] * 0.25,
      eye[1] + 0.14,
      eye[2] - phys.fwd[2] * 0.25,
    ];
    const mTgt = [
      mEye[0] - phys.fwd[0] * 32,
      mEye[1] - phys.fwd[1] * 32 - 0.65,
      mEye[2] - phys.fwd[2] * 32,
    ];
    perspective(mirProjM, (54 * Math.PI) / 180, tMirror.w / tMirror.h, 0.35, 2200);
    lookAt(mirViewM, mEye, mTgt, [0, 1, 0]);
    mul4(mirVpM, mirProjM, mirViewM);
    invert4(mirInvM, mirVpM);

    if (tShadow && tShadow.ok) {
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, tShadow.tex);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, tMirror.fb);
    gl.viewport(0, 0, tMirror.w, tMirror.h);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.depthMask(false);
    P.sky.use().set('uInvViewProj', mirInvM);
    setCommonUniforms(P.sky, tm, tSecNow, mEye);
    gl.bindVertexArray(emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthMask(true);

    gl.activeTexture(gl.TEXTURE4);
    const wbMir = gpu.wideLandBounds;
    gl.bindTexture(gl.TEXTURE_2D, gpu.wideLandTex);
    P.terrain.use()
      .set('uViewProj', mirVpM)
      .set('uLandTex', 4)
      .set('uLandBounds', wbMir[0], wbMir[1], wbMir[2], wbMir[3])
      .set('uHasLandTex', gpu.hasWideLandTex ? 1.0 : 0.0)
      .set('uIsWide', 1.0)
      .set('uLandMode', gpu.wideLandMode ? 1.0 : 0.0);
    setCommonUniforms(P.terrain, tm, tSecNow, mEye);
    gl.bindVertexArray(gpu.wideTerrain.vao);
    gl.drawElements(gl.TRIANGLES, gpu.wideTerrain.count, gl.UNSIGNED_INT, 0);

    const lb = gpu.landBounds;
    gl.bindTexture(gl.TEXTURE_2D, gpu.landTex);
    P.terrain
      .set('uLandBounds', lb[0], lb[1], lb[2], lb[3])
      .set('uHasLandTex', gpu.hasLandTex ? 1.0 : 0.0)
      .set('uIsWide', 0.0)
      .set('uLandMode', gpu.landMode ? 1.0 : 0.0);
    gl.bindVertexArray(gpu.localTerrain.vao);
    gl.drawElements(gl.TRIANGLES, gpu.localTerrain.count, gl.UNSIGNED_INT, 0);
    if (gpu.corridorTerrain) {
      gl.bindVertexArray(gpu.corridorTerrain.vao);
      gl.drawElements(gl.TRIANGLES, gpu.corridorTerrain.count, gl.UNSIGNED_INT, 0);
    }

    P.road.use().set('uViewProj', mirVpM).set('uHasRoadMir', 0.0);
    setCommonUniforms(P.road, tm, tSecNow, mEye);
    gl.bindVertexArray(gpu.road.vao);
    gl.drawElements(gl.TRIANGLES, gpu.road.count, gl.UNSIGNED_INT, 0);

    if (trafficOn) {
      P.car.use()
        .set('uViewProj', mirVpM)
        .set('uMirrorX', 1.0)
        .set('uSteerPiv', 0, 0, 0, 0)
        .set('uSteerRot', 0.0)
        .set('uGlassPass', 0.0)
        .set('uDamageHit0', 0, 0, 0, 0)
        .set('uDamageHit1', 0, 0, 0, 0)
        .set('uDamageState', 0, 0, 0, 0);
      setCommonUniforms(P.car, tm, tSecNow, mEye);
      for (const tc of traffic) {
        if (Math.abs(tc.s - phys.s) > 220) continue;
        const rf = world.sampleRoad(tc.s, tc.rf);
        const dir = tc.dir;
        const tMesh = fleet[tc.vIdx];
        const fx = rf.fx * dir, fy = rf.fy * dir, fz = rf.fz * dir;
        const rx = rf.rx * dir, ry = rf.ry * dir, rz = rf.rz * dir;
        trafficRotM[0] = rx; trafficRotM[1] = ry; trafficRotM[2] = rz;
        trafficRotM[3] = rf.ux; trafficRotM[4] = rf.uy; trafficRotM[5] = rf.uz;
        trafficRotM[6] = fx; trafficRotM[7] = fy; trafficRotM[8] = fz;
        const px = rf.x + rf.rx * tc.d, py = rf.y + rf.ry * tc.d, pz = rf.z + rf.rz * tc.d;
        P.car
          .set('uPos', px, py, pz)
          .set('uRot', trafficRotM)
          .set('uPaint', tc.color[0], tc.color[1], tc.color[2])
          .set('uPaintAccent', tc.color[0], tc.color[1], tc.color[2])
          .set('uCarLights', Math.max(0.6, tm.headlights), tc.braking ? 0.95 : 0.15, tc.speed, 0.0)
          .set('uWheelPiv', 0, 0, 0, 0)
          .set('uWheelSpin', 0, 0);
        gl.bindVertexArray(tMesh.body.vao);
        gl.drawElements(gl.TRIANGLES, tMesh.body.count, gl.UNSIGNED_INT, 0);
      }
    }
  }

  // Strada-style Planar Wet-Road Mirror Reflection Pass (renders sky + streetlights + buildings + trees + player vehicle!)
  function renderRoadMirrorPass(eye, tgt, vFov, tm, tSecNow, drawPlayerCar, paint, vMesh) {
    if (!tRoadMirror || !tRoadMirror.ok) { roadMirReady = false; return; }
    const planeY = phys.pos[1] + 0.02;
    const rEye = [eye[0], 2 * planeY - eye[1], eye[2]];
    const rTgt = [tgt[0], 2 * planeY - tgt[1], tgt[2]];
    const aspect = curW / curH;
    perspective(roadMirProjM, vFov, aspect, 0.4, 2400);
    lookAt(roadMirViewM, rEye, rTgt, [0, 1, 0]);
    mul4(roadMirVpM, roadMirProjM, roadMirViewM);
    invert4(roadMirInvM, roadMirVpM);

    gl.activeTexture(gl.TEXTURE9);
    gl.bindTexture(gl.TEXTURE_2D, null);
    if (tShadow && tShadow.ok) {
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, tShadow.tex);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, tRoadMirror.fb);
    gl.viewport(0, 0, tRoadMirror.w, tRoadMirror.h);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.depthMask(false);
    P.sky.use().set('uInvViewProj', roadMirInvM);
    setCommonUniforms(P.sky, tm, tSecNow, rEye, false);
    gl.bindVertexArray(emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthMask(true);

    P.prop.use().set('uViewProj', roadMirVpM);
    setCommonUniforms(P.prop, tm, tSecNow, rEye, false);
    for (const batch of gpu.props) {
      if (!batch.instCount || batch.isBuilding) continue;
      gl.bindVertexArray(batch.vao);
      gl.drawElementsInstanced(gl.TRIANGLES, batch.idxCount, gl.UNSIGNED_INT, 0, batch.instCount);
    }

    P.building.use().set('uViewProj', roadMirVpM);
    setCommonUniforms(P.building, tm, tSecNow, rEye, false);
    for (const batch of gpu.props) {
      if (!batch.instCount || !batch.isBuilding) continue;
      gl.bindVertexArray(batch.vao);
      gl.drawElementsInstanced(gl.TRIANGLES, batch.idxCount, gl.UNSIGNED_INT, 0, batch.instCount);
    }

    if (gpu.leafTex && gpu.foliage) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, gpu.leafTex);
      P.leaf.use().set('uViewProj', roadMirVpM).set('uLeafTex', 0);
      setCommonUniforms(P.leaf, tm, tSecNow, rEye, false);
      for (const batch of gpu.foliage) {
        if (!batch.instCount) continue;
        gl.bindVertexArray(batch.vao);
        gl.drawElementsInstanced(gl.TRIANGLES, batch.idxCount, gl.UNSIGNED_INT, 0, batch.instCount);
      }
    }

    if (drawPlayerCar && vMesh) {
      P.car.use()
        .set('uViewProj', roadMirVpM)
        .set('uPos', phys.pos[0], phys.pos[1], phys.pos[2])
        .set('uRot', phys.rotMat3)
        .set('uPaint', paint.main[0], paint.main[1], paint.main[2])
        .set('uPaintAccent', paint.accent[0], paint.accent[1], paint.accent[2])
        .set('uWheelPiv', 0, 0, 0, 0)
        .set('uWheelSpin', 0, 0)
        .set('uMirrorX', 1.0)
        .set('uSteerPiv', 0, 0, 0, 0)
        .set('uSteerRot', 0.0)
        .set('uGlassPass', 0.0)
        .set('uDamageHit0', phys.hitSlots[0][0], phys.hitSlots[0][1], phys.hitSlots[0][2], phys.hitSlots[0][3])
        .set('uDamageHit1', phys.hitSlots[1][0], phys.hitSlots[1][1], phys.hitSlots[1][2], phys.hitSlots[1][3])
        .set('uDamageState', phys.bodyWear || 0, phys.glassCrack || 0, phys.scrapeSide || 0, 0);
      setCommonUniforms(P.car, tm, tSecNow, rEye, false);
      if (vMesh.glb && vMesh.glb.ready) {
        vMesh.glb.render(P.car, {
          wheelSpin: phys.wheelSpin,
          steer: phys.steer,
          mirrorX: seatCfg.driveSide || 1,
          skipWindshield: false,
          interiorOnly: false,
        });
      } else {
        gl.bindVertexArray(vMesh.body.vao);
        gl.drawElements(gl.TRIANGLES, vMesh.body.count, gl.UNSIGNED_INT, 0);
      }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    roadMirReady = true;
  }

  function renderScenePass(eye, tgt, up, vFov, drawPlayer, tm, tSecNow, paint, vMesh, sp, expMul = 1.0, blurMul = 1.0, drawCockpit = false) {
    const aspect = curW / curH;
    perspective(projM, vFov, aspect, 0.28, 36000);
    lookAt(viewM, eye, tgt, up);
    mul4(vpM, projM, viewM);
    invert4(invVpM, vpM);

    // ========= PASS 1: HDR 3D SCENE =========
    gl.bindFramebuffer(gl.FRAMEBUFFER, tScene.fb);
    gl.viewport(0, 0, curW, curH);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (tShadow && tShadow.ok) {
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, tShadow.tex);
    } else {
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, null);
    }
    if (envCubeReady && tEnvCube && tEnvCube.ok) {
      gl.activeTexture(gl.TEXTURE8);
      gl.bindTexture(gl.TEXTURE_CUBE_MAP, tEnvCube.tex);
    }

    gl.depthMask(false);
    P.sky.use().set('uInvViewProj', invVpM);
    setCommonUniforms(P.sky, tm, tSecNow, eye);
    gl.bindVertexArray(emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.depthMask(true);

    if (gpu.ocean) {
      P.ocean.use().set('uViewProj', vpM);
      setCommonUniforms(P.ocean, tm, tSecNow, eye);
      gl.bindVertexArray(gpu.ocean.vao);
      gl.drawArrays(gl.TRIANGLES, 0, gpu.ocean.count);
    }

    gl.activeTexture(gl.TEXTURE4);
    const wb = gpu.wideLandBounds;
    gl.bindTexture(gl.TEXTURE_2D, gpu.wideLandTex);
    P.terrain.use()
      .set('uViewProj', vpM)
      .set('uLandTex', 4)
      .set('uLandBounds', wb[0], wb[1], wb[2], wb[3])
      .set('uHasLandTex', gpu.hasWideLandTex ? 1.0 : 0.0)
      .set('uIsWide', 1.0)
      .set('uLandMode', gpu.wideLandMode ? 1.0 : 0.0);
    setCommonUniforms(P.terrain, tm, tSecNow, eye);
    gl.bindVertexArray(gpu.wideTerrain.vao);
    gl.drawElements(gl.TRIANGLES, gpu.wideTerrain.count, gl.UNSIGNED_INT, 0);

    const lb = gpu.landBounds;
    gl.bindTexture(gl.TEXTURE_2D, gpu.landTex);
    P.terrain
      .set('uLandBounds', lb[0], lb[1], lb[2], lb[3])
      .set('uHasLandTex', gpu.hasLandTex ? 1.0 : 0.0)
      .set('uIsWide', 0.0)
      .set('uLandMode', gpu.landMode ? 1.0 : 0.0);
    gl.bindVertexArray(gpu.localTerrain.vao);
    gl.drawElements(gl.TRIANGLES, gpu.localTerrain.count, gl.UNSIGNED_INT, 0);
    if (gpu.corridorTerrain) {
      gl.bindVertexArray(gpu.corridorTerrain.vao);
      gl.drawElements(gl.TRIANGLES, gpu.corridorTerrain.count, gl.UNSIGNED_INT, 0);
    }

    const useRoadMir = !!(roadMirReady && tRoadMirror && tRoadMirror.ok && tm.wet > 0.24);
    if (useRoadMir) {
      gl.activeTexture(gl.TEXTURE9);
      gl.bindTexture(gl.TEXTURE_2D, tRoadMirror.tex);
    }
    P.road.use()
      .set('uViewProj', vpM)
      .set('uRoadMirror', 9)
      .set('uRoadMirVP', roadMirVpM)
      .set('uHasRoadMir', useRoadMir ? 1.0 : 0.0);
    setCommonUniforms(P.road, tm, tSecNow, eye);
    gl.bindVertexArray(gpu.road.vao);
    gl.drawElements(gl.TRIANGLES, gpu.road.count, gl.UNSIGNED_INT, 0);

    // Flush Taiwan asphalt road-surface markings (「慢」 & 「速限 40」)
    if (gpu.signTex && gpu.signs?.decals?.count) {
      gl.activeTexture(gl.TEXTURE5);
      gl.bindTexture(gl.TEXTURE_2D, gpu.signTex);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(-1.0, -1.0);
      P.decal.use().set('uViewProj', vpM).set('uSignTex', 5);
      setCommonUniforms(P.decal, tm, tSecNow, eye);
      gl.bindVertexArray(gpu.signs.decals.vao);
      gl.drawElements(gl.TRIANGLES, gpu.signs.decals.count, gl.UNSIGNED_INT, 0);
      gl.disable(gl.POLYGON_OFFSET_FILL);
    }

    P.prop.use().set('uViewProj', vpM);
    setCommonUniforms(P.prop, tm, tSecNow, eye);
    for (const batch of gpu.props) {
      if (!batch.instCount || batch.isBuilding) continue;
      gl.bindVertexArray(batch.vao);
      gl.drawElementsInstanced(gl.TRIANGLES, batch.idxCount, gl.UNSIGNED_INT, 0, batch.instCount);
    }
    P.building.use().set('uViewProj', vpM);
    setCommonUniforms(P.building, tm, tSecNow, eye);
    for (const batch of gpu.props) {
      if (!batch.instCount || !batch.isBuilding) continue;
      gl.bindVertexArray(batch.vao);
      gl.drawElementsInstanced(gl.TRIANGLES, batch.idxCount, gl.UNSIGNED_INT, 0, batch.instCount);
    }
    P.prop.use().set('uViewProj', vpM);
    if (gpu.signs?.poles?.instCount) {
      gl.bindVertexArray(gpu.signs.poles.vao);
      gl.drawElementsInstanced(gl.TRIANGLES, gpu.signs.poles.idxCount, gl.UNSIGNED_INT, 0, gpu.signs.poles.instCount);
    }
    if (gpu.signTex && gpu.signs?.panels?.instCount) {
      gl.activeTexture(gl.TEXTURE5);
      gl.bindTexture(gl.TEXTURE_2D, gpu.signTex);
      P.sign.use().set('uViewProj', vpM).set('uSignTex', 5);
      setCommonUniforms(P.sign, tm, tSecNow, eye);
      gl.bindVertexArray(gpu.signs.panels.vao);
      gl.drawElementsInstanced(gl.TRIANGLES, gpu.signs.panels.idxCount, gl.UNSIGNED_INT, 0, gpu.signs.panels.instCount);
    }

    if (gpu.leafTex && gpu.foliage) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, gpu.leafTex);
      P.leaf.use().set('uViewProj', vpM).set('uLeafTex', 0);
      setCommonUniforms(P.leaf, tm, tSecNow, eye);
      for (const batch of gpu.foliage) {
        if (!batch.instCount) continue;
        gl.bindVertexArray(batch.vao);
        gl.drawElementsInstanced(gl.TRIANGLES, batch.idxCount, gl.UNSIGNED_INT, 0, batch.instCount);
      }
    }

    if (drawPlayer) {
      P.car.use()
        .set('uViewProj', vpM)
        .set('uPos', phys.pos[0], phys.pos[1], phys.pos[2])
        .set('uRot', phys.rotMat3)
        .set('uPaint', paint.main[0], paint.main[1], paint.main[2])
        .set('uPaintAccent', paint.accent[0], paint.accent[1], paint.accent[2])
        .set('uWheelPiv', 0, 0, 0, 0)
        .set('uWheelSpin', 0, 0)
        .set('uMirrorX', 1.0)
        .set('uSteerPiv', 0, 0, 0, 0)
        .set('uSteerRot', 0.0)
        .set('uGlassPass', 0.0)
        .set('uIsGlb', 0.0)
        .set('uDamageHit0', phys.hitSlots[0][0], phys.hitSlots[0][1], phys.hitSlots[0][2], phys.hitSlots[0][3])
        .set('uDamageHit1', phys.hitSlots[1][0], phys.hitSlots[1][1], phys.hitSlots[1][2], phys.hitSlots[1][3])
        .set('uDamageState', phys.bodyWear || 0, phys.glassCrack || 0, phys.scrapeSide || 0, 0);
      setCommonUniforms(P.car, tm, tSecNow, eye);
      if (vMesh.glb && vMesh.glb.ready) {
        vMesh.glb.render(P.car, {
          wheelSpin: phys.wheelSpin,
          steer: phys.steer,
          mirrorX: seatCfg.driveSide || 1,
          skipWindshield: false,
          interiorOnly: false,
        });
      } else {
        gl.bindVertexArray(vMesh.body.vao);
        gl.drawElements(gl.TRIANGLES, vMesh.body.count, gl.UNSIGNED_INT, 0);

        for (const w of vMesh.wheels) {
          const wm = w.mesh || vMesh.wheel;
          gl.bindVertexArray(wm.vao);
          P.car.set('uWheelPiv', w.piv[0], w.piv[1], w.piv[2], 1);
          P.car.set('uWheelSpin', phys.wheelSpin, w.front ? phys.steer * 0.9 : 0);
          gl.drawElements(gl.TRIANGLES, wm.count, gl.UNSIGNED_INT, 0);
        }
      }
    }

    // Nearby mixed two-way Beiyi mountain traffic (convoys + in-lane overtaking motorcycles!)
    if (trafficOn) {
      const tRot = trafficRotM;
      P.car.use()
        .set('uViewProj', vpM)
        .set('uMirrorX', 1.0)
        .set('uSteerPiv', 0, 0, 0, 0)
        .set('uSteerRot', 0.0)
        .set('uGlassPass', 0.0)
        .set('uIsGlb', 0.0)
        .set('uDamageHit0', 0, 0, 0, 0)
        .set('uDamageHit1', 0, 0, 0, 0)
        .set('uDamageState', 0, 0, 0, 0);
      setCommonUniforms(P.car, tm, tSecNow, eye);
      for (const tc of traffic) {
        if (Math.abs(tc.s - phys.s) > 420) continue;
        const rf = world.sampleRoad(tc.s, tc.rf);
        const dir = tc.dir;
        const tSp = VEHICLE_SPECS[tc.vIdx];
        const tMesh = fleet[tc.vIdx];
        const fx = rf.fx * dir, fy = rf.fy * dir, fz = rf.fz * dir;
        let rx = rf.rx * dir, ry = rf.ry * dir, rz = rf.rz * dir;
        let ux = rf.ux, uy = rf.uy, uz = rf.uz;
        // Traffic motorcycles & scooters naturally lean into Nine Bends curves + in-lane overtakes!
        if (tSp.isMoto) {
          const lean = Math.max(-0.52, Math.min(0.52, -rf.k * dir * tc.speed * tc.speed * 0.085 + (tc.passLean || 0)));
          const cl = Math.cos(lean), sl = Math.sin(lean);
          const nrx = rx * cl + ux * sl, nry = ry * cl + uy * sl, nrz = rz * cl + uz * sl;
          const nux = ux * cl - rx * sl, nuy = uy * cl - ry * sl, nuz = uz * cl - rz * sl;
          rx = nrx; ry = nry; rz = nrz; ux = nux; uy = nuy; uz = nuz;
        }
        tRot[0] = rx; tRot[1] = ry; tRot[2] = rz;
        tRot[3] = ux; tRot[4] = uy; tRot[5] = uz;
        tRot[6] = fx; tRot[7] = fy; tRot[8] = fz;
        const px = rf.x + rf.rx * tc.d, py = rf.y + rf.ry * tc.d, pz = rf.z + rf.rz * tc.d;
        if (dynRain > 0.08 && Math.abs(tc.s - phys.s) < 95 && Math.random() < dynRain * 0.42) {
          phys.emitTrafficSpray(px, py, pz, fx, fy, fz, rx, ry, rz, tSp.halfW, tSp.halfL, tc.speed, dynRain);
        }
        P.car
          .set('uPos', px, py, pz)
          .set('uRot', tRot)
          .set('uPaint', tc.color[0], tc.color[1], tc.color[2])
          .set('uPaintAccent', tc.color[0], tc.color[1], tc.color[2])
          .set('uCarLights', Math.max(0.6, tm.headlights), tc.braking ? 0.95 : 0.15, tc.speed, 0.0)
          .set('uWheelPiv', 0, 0, 0, 0)
          .set('uWheelSpin', 0, 0);
        gl.bindVertexArray(tMesh.body.vao);
        gl.drawElements(gl.TRIANGLES, tMesh.body.count, gl.UNSIGNED_INT, 0);
        for (const w of tMesh.wheels) {
          const wm = w.mesh || tMesh.wheel;
          gl.bindVertexArray(wm.vao);
          P.car.set('uWheelPiv', w.piv[0], w.piv[1], w.piv[2], 1);
          P.car.set('uWheelSpin', tc.spin, 0);
          gl.drawElements(gl.TRIANGLES, wm.count, gl.UNSIGNED_INT, 0);
        }
      }
    }

    if (phys.particles.length > 0) {
      const nFx = Math.min(MAX_FX, phys.particles.length);
      for (let i = 0; i < nFx; i++) {
        const pt = phys.particles[i];
        const fade = 1 - pt.life / pt.maxLife;
        const o = i * 8;
        fxData[o] = pt.x; fxData[o+1] = pt.y; fxData[o+2] = pt.z; fxData[o+3] = pt.size;
        fxData[o+4] = pt.r; fxData[o+5] = pt.g; fxData[o+6] = pt.b; fxData[o+7] = pt.a * fade;
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, fxBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, fxData.subarray(0, nFx * 8));
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      P.fx.use()
        .set('uViewProj', vpM)
        .set('uCamR', viewM[0], viewM[4], viewM[8])
        .set('uCamU', viewM[1], viewM[5], viewM[9]);
      gl.bindVertexArray(fxVao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, nFx);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    // ========= PASS 1.5: TRUE 3D LIT FIRST-PERSON COCKPIT (CLOSE-RANGE DEPTH PASS) =========
    if (drawCockpit) {
      const useGlbCk = !!(sp.id === 'jdm' && vMesh.glb && vMesh.glb.ready && cockpit3D.map.jdm_r35);
      const ck = useGlbCk ? cockpit3D.map.jdm_r35 : (cockpit3D.map[sp.id] || cockpit3D.map.jdm);
      if (ck) {
        gl.clear(gl.DEPTH_BUFFER_BIT);
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LEQUAL);
        gl.depthMask(true);
        gl.disable(gl.BLEND);
        gl.disable(gl.CULL_FACE);

        perspective(ckProjM, vFov, aspect, 0.05, 6.0);
        lookAt(ckViewM, eye, tgt, up);
        mul4(ckVpM, ckProjM, ckViewM);

        // Orthonormal chassis frame so cockpit sits naturally with vehicle pitch/roll & sunlight direction
        const fLen = Math.hypot(phys.fwd[0], phys.fwd[1], phys.fwd[2]) || 1;
        const fx = phys.fwd[0] / fLen, fy = phys.fwd[1] / fLen, fz = phys.fwd[2] / fLen;
        const rLen = Math.hypot(phys.right[0], phys.right[1], phys.right[2]) || 1;
        const rx = phys.right[0] / rLen, ry = phys.right[1] / rLen, rz = phys.right[2] / rLen;
        const uLen = Math.hypot(phys.up[0], phys.up[1], phys.up[2]) || 1;
        const ux = phys.up[0] / uLen, uy = phys.up[1] / uLen, uz = phys.up[2] / uLen;

        gl.activeTexture(gl.TEXTURE6);
        gl.bindTexture(gl.TEXTURE_2D, cockpit3D.clusterTex);
        gl.activeTexture(gl.TEXTURE7);
        gl.bindTexture(gl.TEXTURE_2D, tMirror.tex);

        const gLat = Math.max(-0.012, Math.min(0.012, -phys.steer * Math.min(1, Math.abs(phys.v) * 0.04) * 0.011));
        const gLong = Math.max(-0.014, Math.min(0.016, (phys.accelG || 0) * 0.015));
        const vibY = ck.isMoto
          ? Math.sin(tSecNow * (sp.id === 'superbike' ? 24 : 15)) * Math.min(0.0038, Math.abs(phys.v) * 0.00012 + phys.throttle * 0.0014)
          : Math.sin(tSecNow * 19) * Math.min(0.0016, Math.abs(phys.v) * 0.000045);
        // Seat height (+Y) shifts cabin DOWN relative to driver eye; Seat forward (+Z) shifts cabin BACK toward eye!
        const seatOffY = -(seatCfg.yCm * 0.01);
        const seatOffZ = -(seatCfg.zCm * 0.01);
        const mirrorX = ck.isMoto ? 1.0 : (seatCfg.driveSide || 1);

        // Project exact 3D windshield corners into rain-canvas screen coordinates for 100% dry-cabin rain & wiper clipping!
        if (!ck.isMoto && ck.windshield && rainCanvas) {
          const rw = rainCanvas.width, rh = rainCanvas.height;
          const projPt = (p) => {
            const lx = p[0] * mirrorX + gLat;
            const ly = p[1] + vibY + seatOffY;
            const lz = p[2] - gLong + seatOffZ;
            const wx = eye[0] + rx * lx + ux * ly + fx * lz;
            const wy = eye[1] + ry * lx + uy * ly + fy * lz;
            const wz = eye[2] + rz * lx + uz * ly + fz * lz;
            const cx0 = ckVpM[0]*wx + ckVpM[4]*wy + ckVpM[8]*wz + ckVpM[12];
            const cy0 = ckVpM[1]*wx + ckVpM[5]*wy + ckVpM[9]*wz + ckVpM[13];
            const cw0 = Math.max(0.05, ckVpM[3]*wx + ckVpM[7]*wy + ckVpM[11]*wz + ckVpM[15]);
            return [(cx0 / cw0 * 0.5 + 0.5) * rw, (0.5 - cy0 / cw0 * 0.5) * rh];
          };
          const pTL = projPt(ck.windshield.tl), pTR = projPt(ck.windshield.tr);
          const pBR = projPt(ck.windshield.br), pBL = projPt(ck.windshield.bl);
          lastWindshieldPoly = mirrorX > 0 ? [pTL, pTR, pBR, pBL] : [pTR, pTL, pBL, pBR];
        } else {
          lastWindshieldPoly = null;
        }

        // Unified 1:1 Nissan GT-R R35 GLB interior (renders the EXACT SAME car mesh & steering wheel from inside the cabin!)
        if (useGlbCk) {
          const re = ck.r35Eye;
          const carOffX = gLat - re[0] * mirrorX;
          const carOffY = vibY + seatOffY - re[1];
          const carOffZ = -gLong + seatOffZ - re[2];
          const ckCarX = eye[0] + rx * carOffX + ux * carOffY + fx * carOffZ;
          const ckCarY = eye[1] + ry * carOffX + uy * carOffY + fy * carOffZ;
          const ckCarZ = eye[2] + rz * carOffX + uz * carOffY + fz * carOffZ;
          trafficRotM[0] = rx; trafficRotM[1] = ry; trafficRotM[2] = rz;
          trafficRotM[3] = ux; trafficRotM[4] = uy; trafficRotM[5] = uz;
          trafficRotM[6] = fx; trafficRotM[7] = fy; trafficRotM[8] = fz;
          P.car.use()
            .set('uViewProj', ckVpM)
            .set('uPos', ckCarX, ckCarY, ckCarZ)
            .set('uRot', trafficRotM)
            .set('uPaint', paint.main[0], paint.main[1], paint.main[2])
            .set('uPaintAccent', paint.accent[0], paint.accent[1], paint.accent[2])
            .set('uDamageHit0', 0, 0, 0, 0)
            .set('uDamageHit1', 0, 0, 0, 0)
            .set('uDamageState', 0, 0, 0, 0);
          setCommonUniforms(P.car, tm, tSecNow, eye);
          vMesh.glb.render(P.car, {
            wheelSpin: phys.wheelSpin,
            steer: phys.steer,
            mirrorX,
            skipWindshield: true,
            interiorOnly: true,
          });
        }

        P.cockpit.use()
          .set('uViewProj', ckVpM)
          .set('uCamPos', eye[0], eye[1], eye[2])
          .set('uFwd', fx, fy, fz)
          .set('uRight', rx, ry, rz)
          .set('uUp', ux, uy, uz)
          .set('uPaintMain', paint.main[0], paint.main[1], paint.main[2])
          .set('uClusterTex', 6)
          .set('uMirrorTex', 7)
          .set('uCabinOpen', ck.isMoto ? 1.0 : 0.0)
          .set('uMirrorX', mirrorX)
          .set('uMirAdj', seatCfg.mirLX, seatCfg.mirLY, seatCfg.mirRX, seatCfg.mirRY)
          .set('uPivot', 0, 0, 0)
          .set('uOffset', gLat, vibY + seatOffY, -gLong + seatOffZ)
          .set('uRot', 0, 0, 0, 0);
        setCommonUniforms(P.cockpit, tm, tSecNow, eye);

        // 1) 3D Cabin Shell / Dashboard / A-Pillars / Hood / Mirrors / Live TFT Cluster (or R35 live gauges/MFD/mirrors overlay)
        gl.bindVertexArray(ck.cabin.vao);
        gl.drawElements(gl.TRIANGLES, ck.cabin.count, gl.UNSIGNED_INT, 0);

        // 2) Rotating 3D Steering Wheel + Racing Gloves (skip when GLB renders its own live-rotating R35 steering wheel!)
        if (!ck.isGlbOverlay && ck.wheel && ck.wheel.count > 0) {
          const wp = ck.wheelPivot;
          P.cockpit
            .set('uPivot', wp[0], wp[1], wp[2])
            .set('uOffset', gLat, vibY + seatOffY, -gLong + seatOffZ)
            .set('uRot', ck.isMoto ? 0 : (-phys.steer * 2.15 * mirrorX), 0, ck.isMoto ? phys.steer * 0.28 : 0, 0);
          gl.bindVertexArray(ck.wheel.vao);
          gl.drawElements(gl.TRIANGLES, ck.wheel.count, gl.UNSIGNED_INT, 0);
        }

        // 3) Animated 6MT Shifter + Right Racing Glove (throws forward/back on gear changes!)
        if (ck.shifter) {
          const spiv = ck.shifterPivot;
          const gearSign = (phys.gear % 2 === 1) ? 1 : -1;
          const throwPitch = Math.sin(shiftAnim * Math.PI) * 0.14 * gearSign + (phys.gear % 2 === 1 ? 0.035 : -0.035);
          P.cockpit
            .set('uPivot', spiv[0], spiv[1], spiv[2])
            .set('uOffset', gLat, vibY + seatOffY, -gLong + seatOffZ)
            .set('uRot', 0, throwPitch, 0, 0);
          gl.bindVertexArray(ck.shifter.vao);
          gl.drawElements(gl.TRIANGLES, ck.shifter.count, gl.UNSIGNED_INT, 0);
        }

        // 4) Strada-inspired 3D Curved Laminated Windshield Glazing + Synchronized GPU Wipers + Rain + Fissures!
        if (!ck.isMoto && ck.glassMesh && ck.glassMesh.count > 0) {
          const wAct = (wiperMode > 0 || wiperPhase > 0.01) ? 1.0 : 0.0;
          const wHalf = Math.acos(Math.max(-1, Math.min(1, 1 - 2 * wiperPhase))) / (Math.PI * 2);
          wiperCycle = wiperDir > 0 ? wHalf : (1.0 - wHalf);
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
          gl.depthMask(false);
          P.windshield.use()
            .set('uViewProj', ckVpM)
            .set('uCamPos', eye[0], eye[1], eye[2])
            .set('uFwd', fx, fy, fz)
            .set('uRight', rx, ry, rz)
            .set('uUp', ux, uy, uz)
            .set('uOffset', gLat, vibY + seatOffY, -gLong + seatOffZ)
            .set('uMirrorX', mirrorX)
            .set('uWiperState', wiperPhase, wiperCycle, dynRain, tSecNow)
            .set('uGlassMeta', Math.min(1.0, Math.abs(phys.v) / 36.0), phys.glassCrack || 0.0, wAct, ck.glassMesh.aspect || 2.2);
          setCommonUniforms(P.windshield, tm, tSecNow, eye, false);
          gl.bindVertexArray(ck.glassMesh.vao);
          gl.drawElements(gl.TRIANGLES, ck.glassMesh.count, gl.UNSIGNED_INT, 0);
          gl.depthMask(true);
          gl.disable(gl.BLEND);
        }
      }
    }

    // ========= PASS 2: BLOOM PYRAMID =========
    gl.disable(gl.DEPTH_TEST);
    gl.bindVertexArray(emptyVao);

    gl.bindFramebuffer(gl.FRAMEBUFFER, tBloom1.fb);
    gl.viewport(0, 0, tBloom1.w, tBloom1.h);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tScene.tex);
    P.down.use().set('uTex', 0).set('uTexel', 1 / curW, 1 / curH).set('uFirst', 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.bindFramebuffer(gl.FRAMEBUFFER, tBloom2.fb);
    gl.viewport(0, 0, tBloom2.w, tBloom2.h);
    gl.bindTexture(gl.TEXTURE_2D, tBloom1.tex);
    P.down.use().set('uTex', 0).set('uTexel', 1 / tBloom1.w, 1 / tBloom1.h).set('uFirst', 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // ========= PASS 3: LOW-SUN ACES FILMIC COMPOSITE =========
    const sx = eye[0] + tm.sunDir[0] * 1000;
    const sy = eye[1] + tm.sunDir[1] * 1000;
    const sz = eye[2] + tm.sunDir[2] * 1000;
    const clipX = vpM[0]*sx + vpM[4]*sy + vpM[8]*sz + vpM[12];
    const clipY = vpM[1]*sx + vpM[5]*sy + vpM[9]*sz + vpM[13];
    const clipW = vpM[3]*sx + vpM[7]*sy + vpM[11]*sz + vpM[15];
    const camFx = tgt[0] - eye[0], camFy = tgt[1] - eye[1], camFz = tgt[2] - eye[2];
    const camFl = Math.hypot(camFx, camFy, camFz) || 1;
    const sunDot = (camFx * tm.sunDir[0] + camFy * tm.sunDir[1] + camFz * tm.sunDir[2]) / camFl;
    const sunFacing = clipW > 0.1 ? Math.max(0, Math.min(1, (sunDot - 0.12) / 0.85)) : 0;
    const sunU = clipW > 0.1 ? (clipX / clipW) * 0.5 + 0.5 : 0.5;
    const sunV = clipW > 0.1 ? (clipY / clipW) * 0.5 + 0.5 : 0.5;

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, curW, curH);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tScene.tex);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, tBloom1.tex);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, tBloom2.tex);
    if (tScene.depthTex) {
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, tScene.depthTex);
    }

    const speedBlur = Math.max(0, (Math.abs(phys.v) - 24) / 48) * 0.022 * blurMul;
    const rainWindSlant = -0.14 - phys.steer * 0.22;
    const dofBokeh = (photoMode && tScene.depthTex) ? photoCfg.aperture : 0.0;
    P.post.use()
      .set('uScene', 0).set('uBloom1', 1).set('uBloom2', 2).set('uDepthTex', 3)
      .set('uTexel', 1 / tScene.w, 1 / tScene.h)
      .set('uExposure', tm.exposure * expMul)
      .set('uBloomK', tm.bloomK)
      .set('uSpeedBlur', speedBlur)
      .set('uGrade', tm.grade[0], tm.grade[1], tm.grade[2])
      .set('uSunScreen', sunU, sunV, sunFacing, tm.veil ?? 0.5)
      .set('uSunVeilCol', tm.veilCol[0], tm.veilCol[1], tm.veilCol[2])
      .set('uTime', tSecNow)
      .set('uRainCfg', dynRain, aspect, rainWindSlant, Math.min(2.0, Math.abs(phys.v) * 0.036))
      .set('uPhotoDof', dofBokeh, photoCfg.focusDist, 0.28, 36000.0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  let bootFrames = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    if (contextLost) return;
    const rawDt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
    lastTs = now;
    const tm = TIME_MODES[timeIdx];
    stepDynamicWeather(rawDt, tm);
    const effRain = dynRain;
    const inMenuShowroom = (gamePhase === 'menu' || gamePhase === 'loading');
    const isPaused = !inMenuShowroom && (menuOpen || photoModalOpen || lightboxOpen || photoMode);
    stepWipers(isPaused ? 0 : rawDt, effRain, phys.spec.isMoto);

    // Strada-style Adaptive Dynamic Resolution Controller (keeps smooth FPS while driving, 100% native when parked/Menu/Photo Mode!)
    emaFrameMs = emaFrameMs * 0.92 + (rawDt * 1000) * 0.08;
    scaleAdaptCd = Math.max(0, scaleAdaptCd - rawDt);
    if (inMenuShowroom || photoMode || isPaused || Math.abs(phys.v) < 1.2) {
      if (renderScale < 0.999) { renderScale = 1.0; sceneDirty = true; }
    } else if (scaleAdaptCd <= 0) {
      if (emaFrameMs > 28 && renderScale > 0.75) {
        renderScale = Math.max(0.74, +(renderScale - 0.05).toFixed(2));
        scaleAdaptCd = 0.55;
      } else if (emaFrameMs < 19 && renderScale < 1.0) {
        renderScale = Math.min(1.0, +(renderScale + 0.04).toFixed(2));
        scaleAdaptCd = 0.70;
      }
    }

    if (inMenuShowroom) {
      tSec += rawDt;
      showroomOrbit.idleSec += rawDt;
      if (menuSub === 'garage' && !showroomOrbit.dragging && showroomOrbit.idleSec > 3.2) {
        showroomOrbit.yaw += rawDt * 0.19;
      }
      menuOrbitAngle = showroomOrbit.yaw;
      ensureTargets();
    } else if (isPaused) {
      updateHUD(rawDt);
      syncDamagePill();
      ensureTargets();
      if (!sceneDirty) return;
      sceneDirty = false;
    } else {
      sceneDirty = true;
      tSec += rawDt;
      stepStartLights(rawDt);
      accum += rawDt;
      const input = readInput();
      while (accum >= DT) {
        phys.step(input, DT, effRain);
        accum -= DT;
      }
      if (phys.gear !== lastShiftGear) {
        lastShiftGear = phys.gear;
        shiftAnim = 1.0;
      }
      if (shiftAnim > 0) shiftAnim = Math.max(0, shiftAnim - rawDt * 4.2);
      stepFinishSequence(rawDt);
      if (trafficOn) stepTraffic(rawDt);
      updateSpeedCameras(rawDt);
      const insideCabinAudio = !phys.spec.isMoto && !phys.finished && camMode === 1;
      audio.update(phys, effRain, insideCabinAudio);
      updateHUD(rawDt);
      syncDamagePill();
      ensureTargets();
    }

    const aspect = curW / curH;
    const portrait = aspect < 0.95;
    const sp = phys.spec;

    // Distinct per-vehicle acceleration camera surge & FOV punch (explosive on Superbike/JDM boost, heavy on Trucks!)
    const accelG = phys.accelG || 0;
    const surgeScale = sp.id === 'superbike' ? 1.18 : (sp.id === 'jdm' ? 0.88 : (sp.id === 'scooter' ? 0.55 : (sp.halfL > 3.0 ? 0.22 : 0.48)));
    const accelBack  = Math.max(-0.32, Math.min(1.15, accelG * surgeScale));
    const accelFov   = Math.max(-1.8,  Math.min(7.5,  accelG * surgeScale * 5.8));

    const shakeX = (inMenuShowroom || photoMode) ? 0 : (Math.random() - 0.5) * phys.camShake * 0.22;
    const shakeY = (inMenuShowroom || photoMode) ? 0 : (Math.random() - 0.5) * phys.camShake * 0.22;
    const isGarageCockpit = (gamePhase === 'menu' && menuSub === 'garage' && garagePreview === 'cockpit');
    const useCockpitCam = !photoMode && (isGarageCockpit || (!inMenuShowroom && !phys.finished && camMode === 1));

    let fovDeg;
    let camUp = [0, 1, 0];
    if (photoMode) {
      // Strada-inspired Free-Orbit Cinematic Photo Mode Camera (360° orbit + pitch + zoom + Bokeh DOF!)
      const cosP = Math.cos(photoCfg.pitch), sinP = Math.sin(photoCfg.pitch);
      const ox = (Math.cos(photoCfg.yaw) * phys.fwd[0] + Math.sin(photoCfg.yaw) * phys.right[0]) * cosP;
      const oz = (Math.cos(photoCfg.yaw) * phys.fwd[2] + Math.sin(photoCfg.yaw) * phys.right[2]) * cosP;
      const tgtH = sp.halfL > 3.0 ? 1.55 : (sp.isMoto ? 0.82 : 0.88);
      camTgt[0] = phys.pos[0];
      camTgt[1] = phys.pos[1] + tgtH;
      camTgt[2] = phys.pos[2];
      camEye[0] = camTgt[0] + ox * photoCfg.dist;
      camEye[1] = camTgt[1] + sinP * photoCfg.dist + 0.12;
      camEye[2] = camTgt[2] + oz * photoCfg.dist;
      const groundH = world.sampleLocalHeight(camEye[0], camEye[2]);
      if (groundH > 0 && camEye[1] < groundH + 0.52) camEye[1] = groundH + 0.52;
      fovDeg = photoCfg.fov;
    } else if (inMenuShowroom && !isGarageCockpit) {
      // Ridgeline + Strada Interactive 360° Showroom Camera (editorial rear-3/4 framing on Home, orbit showcase in Garage!)
      const baseR = sp.halfL > 3.0 ? 10.6 : (sp.isMoto ? 4.5 : 5.75);
      const orbitR = baseR * showroomOrbit.distMul;
      const cosP = Math.cos(showroomOrbit.pitch), sinP = Math.sin(showroomOrbit.pitch);
      const ang = showroomOrbit.yaw;
      const ox = (-Math.cos(ang) * phys.fwd[0] + Math.sin(ang) * phys.right[0]) * cosP;
      const oz = (-Math.cos(ang) * phys.fwd[2] + Math.sin(ang) * phys.right[2]) * cosP;
      // Offset target camera-left (+lat) so the entire hero car gleams cleanly in the open right composition third!
      const rightBias = portrait ? 0.0 : (menuSub === 'home' ? 1.38 : 1.48);
      const tgtY = phys.pos[1] + (sp.halfL > 3.0 ? 1.48 : 0.84);
      camEye[0] = phys.pos[0] + ox * orbitR;
      camEye[1] = tgtY + sinP * orbitR + 0.16;
      camEye[2] = phys.pos[2] + oz * orbitR;
      const groundH = world.sampleLocalHeight(camEye[0], camEye[2]);
      if (groundH > 0 && camEye[1] < groundH + 0.85) camEye[1] = groundH + 0.85;
      const latLen = Math.hypot(ox, oz) || 1;
      const latX = -oz / latLen, latZ = ox / latLen;
      camTgt[0] = phys.pos[0] + latX * rightBias;
      camTgt[1] = tgtY;
      camTgt[2] = phys.pos[2] + latZ * rightBias;
      fovDeg = showroomOrbit.fov;
    } else if (phys.finished) {
      // Cinematic Victory Orbit Camera gliding around the vehicle past the checkered finish gantry!
      const orbitR = sp.halfL > 3.0 ? 11.5 : (sp.isMoto ? 5.2 : 6.8);
      const orbitH = sp.halfL > 3.0 ? 3.6 : 2.15;
      const ang = finishOrbitAngle + 0.55;
      const ox = -Math.cos(ang) * phys.fwd[0] + Math.sin(ang) * phys.right[0];
      const oz = -Math.cos(ang) * phys.fwd[2] + Math.sin(ang) * phys.right[2];
      const desEye = [
        phys.pos[0] + ox * orbitR,
        phys.pos[1] + orbitH,
        phys.pos[2] + oz * orbitR,
      ];
      const groundH = world.sampleLocalHeight(desEye[0], desEye[2]);
      if (groundH > 0 && desEye[1] < groundH + 1.1) desEye[1] = groundH + 1.1;
      const desTgt = [phys.pos[0], phys.pos[1] + (sp.halfL > 3.0 ? 1.5 : 0.78), phys.pos[2]];
      fovDeg = 50;
      const kE = 1 - Math.exp(-rawDt * 3.8);
      for (let i = 0; i < 3; i++) {
        camEye[i] += (desEye[i] - camEye[i]) * kE;
        camTgt[i] += (desTgt[i] - camTgt[i]) * kE;
      }
    } else if (useCockpitCam) {
      // True Driver-Aligned First-Person POV (LHD = left seat, RHD = right seat, steering wheel dead-center!)
      const seatY = seatCfg.yCm * 0.01;
      const seatZ = seatCfg.zCm * 0.01;
      const isR35Glb = !!(sp.id === 'jdm' && fleet[0].glb && fleet[0].glb.ready);
      const fwdOff = (isR35Glb ? -0.260 : (sp.halfL > 3.0 ? sp.halfL * 0.72 : (sp.isMoto ? 0.25 : 0.28))) + seatZ;
      const sideOff = sp.isMoto ? 0.0 : ((isR35Glb ? -0.352 : -0.36) * (seatCfg.driveSide || 1));
      const eyeH = (sp.eyeY || 1.32) + seatY;
      camEye[0] = phys.pos[0] + phys.fwd[0] * fwdOff + phys.right[0] * sideOff + phys.up[0] * eyeH + shakeX * 0.26;
      camEye[1] = phys.pos[1] + phys.fwd[1] * fwdOff + phys.right[1] * sideOff + phys.up[1] * eyeH + shakeY * 0.26;
      camEye[2] = phys.pos[2] + phys.fwd[2] * fwdOff + phys.right[2] * sideOff + phys.up[2] * eyeH;
      const headLook = isGarageCockpit ? 0 : (sp.isMoto ? 2.0 : 1.35);
      const pitchRad = (seatCfg.pitchDeg * Math.PI) / 180;
      const pitchShift = Math.tan(pitchRad) * 28.0 - (sp.halfL > 3.0 ? 0.55 : 0.0);
      camTgt[0] = camEye[0] + phys.fwd[0] * 28 + phys.right[0] * (phys.steer * headLook);
      camTgt[1] = camEye[1] + phys.fwd[1] * 28 + pitchShift;
      camTgt[2] = camEye[2] + phys.fwd[2] * 28 + phys.right[2] * (phys.steer * headLook);
      if (sp.isMoto && !isGarageCockpit) {
        const b = phys.roll * 0.44;
        const cb = Math.cos(b), sb = Math.sin(b);
        camUp = [-phys.right[0] * sb, cb, -phys.right[2] * sb];
      }
      fovDeg = seatCfg.fov + (isGarageCockpit ? 0 : (Math.min(5, Math.abs(phys.v) * 0.12) + accelFov * 0.65));
    } else if (camMode === 0) {
      // v33.0: Spring-Lag Outer-Apex Touge Drift Chase Camera + Rhythmic FOV Breathing!
      const slipVal = phys.slip || 0;
      const absSlip = Math.abs(slipVal);
      const pendB = phys.pendulumBoost || 0;
      const exitS = phys.exitSurge || 0;
      const brkT  = phys.brakeTension || 0;

      // 1) Spring-damped yaw follow lag: swings smoothly toward outer apex during drifts & pendulum whips
      const tgtYawLag = Math.max(-0.46, Math.min(0.46,
        -slipVal * 0.58 - phys.steer * 0.14 - pendB * (phys.driftSign || Math.sign(slipVal)) * 0.16
      ));
      const kLag = 1 - Math.exp(-rawDt * (phys.driftActive ? 3.8 : 6.4));
      camYawLag += (tgtYawLag - camYawLag) * kLag;

      // 2) Subtle horizon banking synced to lateral drift momentum
      const tgtRoll = Math.max(-0.068, Math.min(0.068,
        slipVal * 0.088 + phys.steer * 0.032 + (sp.isMoto ? phys.roll * 0.24 : 0)
      ));
      camRollDyn += (tgtRoll - camRollDyn) * (1 - Math.exp(-rawDt * 5.8));
      const cR = Math.cos(camRollDyn), sR = Math.sin(camRollDyn);
      camUp = [-phys.right[0] * sR, cR, -phys.right[2] * sR];

      // 3) Elastic rhythmic FOV breathing: brake compress (-3.6°) -> drift widen (+5.0°) -> pendulum (+2.5°) -> exit surge (+6.2°)
      const baseFov = sp.halfL > 3.0 ? 58 : 54;
      const tgtFov = Math.max(47, Math.min(74,
        baseFov
        + Math.min(6.5, Math.abs(phys.v) * 0.15)
        + accelFov * 0.85
        - brkT * 3.6
        + Math.min(5.0, absSlip * 9.5)
        + pendB * 2.5
        + exitS * 6.2
      ));
      const kFov = 1 - Math.exp(-rawDt * (tgtFov > camFovDyn ? 6.8 : 4.2));
      camFovDyn += (tgtFov - camFovDyn) * kFov;
      fovDeg = camFovDyn;

      // 4) Arc-orbited chase eye with speed & exit-surge pullback + brake dive compression
      const baseBack = portrait ? sp.camBackPort : sp.camBack;
      const baseHigh = portrait ? sp.camHighPort : sp.camHigh;
      const back = baseBack + Math.min(1.75, Math.abs(phys.v) * 0.026) + accelBack * 0.82 - brkT * 0.42 + exitS * 0.65 + Math.min(0.55, absSlip * 0.95);
      const cosL = Math.cos(camYawLag), sinL = Math.sin(camYawLag);
      const orbX = -phys.fwd[0] * cosL + phys.right[0] * sinL;
      const orbZ = -phys.fwd[2] * cosL + phys.right[2] * sinL;
      const desEye = [
        phys.pos[0] + orbX * back + shakeX,
        phys.pos[1] + baseHigh - phys.fwd[1] * back * 0.35 - Math.min(0.16, absSlip * 0.28) + shakeY,
        phys.pos[2] + orbZ * back,
      ];
      // Keep chase camera cleanly inside roadside walls & above uphill cut-slope terrain (both directions)!
      const rfCam = world.sampleRoad(Math.max(0, Math.min(world.lengthM - 1, phys.s - (phys.dir || 1) * back)), {});
      const dxC = desEye[0] - rfCam.x, dzC = desEye[2] - rfCam.z;
      const camD = dxC * rfCam.rx + dzC * rfCam.rz;
      if (Math.abs(camD) > 4.35) {
        const pull = Math.sign(camD) * 4.35 - camD;
        desEye[0] += rfCam.rx * pull;
        desEye[2] += rfCam.rz * pull;
      }
      const groundH = world.sampleLocalHeight(desEye[0], desEye[2]);
      if (groundH > 0 && desEye[1] < groundH + 1.15) desEye[1] = groundH + 1.15;
      const tgtLift = sp.halfL > 3.0 ? 1.85 : (portrait ? 0.80 : 0.94);
      // Look ahead toward corner apex & drift trajectory so the road exit stays dead-center!
      const apexLead = phys.steer * 2.5 + slipVal * 3.8;
      const desTgt = [
        phys.pos[0] + phys.fwd[0] * 14.5 + phys.right[0] * apexLead,
        phys.pos[1] + tgtLift + phys.fwd[1] * 8,
        phys.pos[2] + phys.fwd[2] * 14.5 + phys.right[2] * apexLead,
      ];
      const kE = 1 - Math.exp(-rawDt * (phys.driftActive ? 7.6 : 9.8));
      const kT = 1 - Math.exp(-rawDt * 13.5);
      for (let i = 0; i < 3; i++) {
        camEye[i] += (desEye[i] - camEye[i]) * kE;
        camTgt[i] += (desTgt[i] - camTgt[i]) * kT;
      }
    } else if (camMode === 2) {
      // Exact per-vehicle clip-free Hood / Cab-Brow Cam (never clips inside SUV cabin or cab-over truck walls!)
      const fwdOff = sp.hoodZ ?? (sp.halfL * 0.42);
      const hoodH = sp.hoodY ?? (sp.eyeY || 1.18);
      camEye[0] = phys.pos[0] + phys.fwd[0] * fwdOff + phys.up[0] * hoodH + shakeX * 0.35;
      camEye[1] = phys.pos[1] + phys.fwd[1] * fwdOff + phys.up[1] * hoodH + shakeY * 0.35;
      camEye[2] = phys.pos[2] + phys.fwd[2] * fwdOff + phys.up[2] * hoodH;
      camTgt[0] = camEye[0] + phys.fwd[0] * 26;
      camTgt[1] = camEye[1] + phys.fwd[1] * 26 - (sp.halfL > 3.0 ? 1.35 : 0.85);
      camTgt[2] = camEye[2] + phys.fwd[2] * 26;
      fovDeg = 62 + Math.min(6, Math.abs(phys.v) * 0.14) + accelFov * 0.7;
    } else {
      // Unobstructed Front Bumper Cam strictly forward of front grille on every vehicle!
      const noseOff = sp.halfL + 0.14;
      const bumpH = sp.halfL > 3.0 ? 1.05 : 0.65;
      camEye[0] = phys.pos[0] + phys.fwd[0] * noseOff + phys.up[0] * bumpH + shakeX * 0.25;
      camEye[1] = phys.pos[1] + phys.fwd[1] * noseOff + phys.up[1] * bumpH + shakeY * 0.25;
      camEye[2] = phys.pos[2] + phys.fwd[2] * noseOff + phys.up[2] * bumpH;
      camTgt[0] = camEye[0] + phys.fwd[0] * 26;
      camTgt[1] = camEye[1] + phys.fwd[1] * 26 - 0.45;
      camTgt[2] = camEye[2] + phys.fwd[2] * 26;
      fovDeg = 64 + Math.min(7, Math.abs(phys.v) * 0.15) + accelFov * 0.7;
    }

    // Smooth Strada/Low-Sun Cinematic Camera Swoop-In when transitioning from Showroom -> Driving!
    let inFlySwoop = false;
    if (gamePhase === 'playing' && !isPaused && flyTimer > 0) {
      flyTimer = Math.max(0, flyTimer - rawDt);
      const u = 1.0 - flyTimer / FLY_DUR;
      const ease = 1.0 - Math.pow(1.0 - u, 3.0);
      for (let i = 0; i < 3; i++) {
        camEye[i] = flyStartEye[i] + (camEye[i] - flyStartEye[i]) * ease;
        camTgt[i] = flyStartTgt[i] + (camTgt[i] - flyStartTgt[i]) * ease;
      }
      if (flyTimer > 0.14) inFlySwoop = true;
    }

    // Legacy 2D SVG cockpit stays hidden — true 3D WebGL 2 cockpit now renders inside HDR scene!
    if (elCockpit) elCockpit.classList.remove('show');

    // Natural perspective FOV on tall portrait phones (avoids fish-eye speed distortion)
    let vFovRad = (fovDeg * Math.PI) / 180;
    if (aspect < 1.0) {
      const minHfov = (60 * Math.PI) / 180;
      const neededVfov = 2 * Math.atan(Math.tan(minHfov * 0.5) / Math.max(0.45, aspect));
      vFovRad = Math.min((92 * Math.PI) / 180, Math.max(vFovRad, neededVfov));
    }

    const paint = JDM_PAINTS[paintIdx];
    const vMesh = fleet[vehicleIdx];

    // ========= PASS 0: REAL-TIME 1024x1024 DIRECTIONAL SUN SHADOW MAP =========
    shadowActive = !!(tShadow && tShadow.ok && tm.night < 0.85);
    if (shadowActive) {
      const shR = 52;
      const cx = Math.round((phys.pos[0] + phys.fwd[0] * 18) * 4) * 0.25;
      const cy = Math.round((phys.pos[1] + phys.fwd[1] * 18) * 4) * 0.25;
      const cz = Math.round((phys.pos[2] + phys.fwd[2] * 18) * 4) * 0.25;
      const sd = tm.sunDir;
      lookAt(lightViewM, [cx + sd[0] * 85, cy + sd[1] * 85, cz + sd[2] * 85], [cx, cy, cz], [0, 1, 0]);
      ortho(lightProjM, -shR, shR, -shR, shR, 5, 195);
      mul4(lightVpM, lightProjM, lightViewM);

      gl.bindFramebuffer(gl.FRAMEBUFFER, tShadow.fb);
      gl.viewport(0, 0, tShadow.size, tShadow.size);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(1.8, 3.0);
      gl.clear(gl.DEPTH_BUFFER_BIT);

      P.shStatic.use().set('uLightVP', lightVpM);
      gl.bindVertexArray(gpu.road.vao);
      gl.drawElements(gl.TRIANGLES, gpu.road.count, gl.UNSIGNED_INT, 0);

      P.shInst.use().set('uLightVP', lightVpM);
      for (const batch of gpu.props) {
        if (!batch.instCount) continue;
        gl.bindVertexArray(batch.vao);
        gl.drawElementsInstanced(gl.TRIANGLES, batch.idxCount, gl.UNSIGNED_INT, 0, batch.instCount);
      }

      P.shCar.use()
        .set('uLightVP', lightVpM)
        .set('uPos', phys.pos[0], phys.pos[1], phys.pos[2])
        .set('uRot', phys.rotMat3)
        .set('uWheelPiv', 0, 0, 0, 0);
      if (vMesh.glb && vMesh.glb.ready) {
        vMesh.glb.renderShadow(P.shCar);
      } else {
        gl.bindVertexArray(vMesh.body.vao);
        gl.drawElements(gl.TRIANGLES, vMesh.body.count, gl.UNSIGNED_INT, 0);
        for (const w of vMesh.wheels) {
          const wm = w.mesh || vMesh.wheel;
          gl.bindVertexArray(wm.vao);
          P.shCar.set('uWheelPiv', w.piv[0], w.piv[1], w.piv[2], 1);
          gl.drawElements(gl.TRIANGLES, wm.count, gl.UNSIGNED_INT, 0);
        }
      }
      gl.disable(gl.POLYGON_OFFSET_FILL);
    }

    // ========= SPECIAL DEDICATED SPEED-CAMERA-POLE 3D CAPTURE PASS (NOT A SCREENSHOT OF PLAYER UI!) =========
    // Renders the full 3D player vehicle directly from the roadside fixed speed camera pole lens!
    if (pendingPhoto && pendingPhoto.poleEye && pendingPhoto.poleTgt) {
      const poleFov = (36 * Math.PI) / 180; // authentic 36° telephoto fixed radar surveillance lens!
      renderScenePass(pendingPhoto.poleEye, pendingPhoto.poleTgt, [0, 1, 0], poleFov, true, tm, tSec, paint, vMesh, sp, 1.18, 0.25, false);
      captureSpeedPhoto(pendingPhoto);
      pendingPhoto = null;
    }

    // ========= PASS 0.5: LIVE DYNAMIC ENVIRONMENT CUBEMAP (LOW-SUN STYLE REFLECTION PROBE!) =========
    renderEnvCubePass(tm, tSec);

    // ========= NORMAL PLAYER CAMERA RENDER PASS =========
    const drawCockpit = useCockpitCam && !inFlySwoop;
    if (drawCockpit) {
      cockpit3D.updateCluster(phys, now);
      renderMirrorPass(camEye, tm, tSec);
    }
    const drawPlayer = photoMode || inFlySwoop || (inMenuShowroom && !isGarageCockpit) || phys.finished || (camMode === 0) || (camMode === 2 && sp.hoodShowMesh);
    if (tm.wet > 0.24) {
      roadMirFrame++;
      if (!roadMirReady || photoMode || Math.abs(phys.v) < 6.0 || (roadMirFrame % 2 === 0)) {
        renderRoadMirrorPass(camEye, camTgt, vFovRad, tm, tSec, drawPlayer, paint, vMesh);
      }
    } else {
      roadMirReady = false;
    }
    renderScenePass(camEye, camTgt, camUp, vFovRad, drawPlayer, tm, tSec, paint, vMesh, sp, 1.0, 1.0, drawCockpit);
    // Draw helmet-visor rain & exterior droplets (enclosed cars use 3D GPU P.windshield in Pass 1.5!)
    drawRain(isPaused ? 0.001 : rawDt, effRain, drawCockpit, sp.isMoto);

    // Smooth Boot Loading Screen -> Racing Main Menu transition after GPU warms up AND hero GT-R R35 GLB finishes loading!
    if (gamePhase === 'loading') {
      bootFrames++;
      const glbTimedOut = (performance.now() - glbWaitStart) > 12000;
      if (bootFrames === 1) {
        setLoadProgress(92, glbPending ? '載入 Nissan GT-R R35 1:1 車模...' : '編譯著色器與暖機 3D 場景...');
      } else if (bootFrames >= 4 && (!glbPending || glbTimedOut)) {
        setLoadProgress(100, '載入完成 · 歡迎來到台9線北宜公路');
        gamePhase = 'menu';
        syncUI();
        setTimeout(() => { elLoadScreen?.classList.add('fade-out'); }, 220);
      }
    }
  }

  setLoadProgress(90, '啟動即時渲染與選單系統...');
  syncUI();
  requestAnimationFrame(frame);
}
