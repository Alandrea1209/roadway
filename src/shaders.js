// Pure WebGL 2 GLSL ES 3.00 Shaders for Beiyi Highway Nine Bends Eighteen Turns
// Inspired by Low Sun's HDR + ACES Filmic + Mie Scattering + Wet Asphalt Reflection pipeline.

export const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DShadow;
`;

export const COMMON_GLSL = `
const float PI = 3.14159265;
uniform vec3 uCam;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
uniform vec3 uFogCol;
uniform vec4 uAtmo;      // x: fogDensity, y: nightFactor (0..1), z: wetFactor (0..1), w: time
uniform vec3 uCarPos;
uniform vec3 uCarFwd;
uniform vec3 uCarRight;
uniform vec2 uCarSize;
uniform vec4 uCarLights; // x: headlightsOn, y: brakeIntensity, z: speed, w: boostFlash
uniform mat4 uLightVP;
uniform sampler2DShadow uShadowMap;
uniform float uShadowOn;

float sat(float x){ return clamp(x, 0.0, 1.0); }
float hash21(vec2 p){
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}
float fbm(vec2 p){
  float s = 0.0, a = 0.5;
  for(int i = 0; i < 4; i++){
    s += a * vnoise(p);
    p = mat2(1.6, 1.2, -1.2, 1.6) * p + vec2(13.1, 7.7);
    a *= 0.5;
  }
  return s;
}

// 5-tap hardware PCF directional sun shadow map with smooth frustum-edge fade
float sampleSunShadow(vec3 wp, vec3 N){
  if (uShadowOn < 0.5 || uAtmo.y > 0.85) return 1.0;
  float ndl = max(dot(N, uSunDir), 0.0);
  vec3 bp = wp + N * (0.09 + 0.14 * (1.0 - ndl)) + uSunDir * 0.06;
  vec4 lp = uLightVP * vec4(bp, 1.0);
  vec3 sc = lp.xyz / max(lp.w, 1e-5) * 0.5 + 0.5;
  if (sc.x <= 0.01 || sc.x >= 0.99 || sc.y <= 0.01 || sc.y >= 0.99 || sc.z >= 0.999) return 1.0;
  float edge = 1.0 - smoothstep(0.38, 0.49, max(abs(sc.x - 0.5), abs(sc.y - 0.5)));
  const float tx = 1.0 / 1024.0;
  float s = texture(uShadowMap, sc) * 0.40;
  s += texture(uShadowMap, sc + vec3( tx,  tx, 0.0)) * 0.15;
  s += texture(uShadowMap, sc + vec3(-tx,  tx, 0.0)) * 0.15;
  s += texture(uShadowMap, sc + vec3( tx, -tx, 0.0)) * 0.15;
  s += texture(uShadowMap, sc + vec3(-tx, -tx, 0.0)) * 0.15;
  return mix(1.0, s, edge * (1.0 - uAtmo.y * 0.85));
}

// Physically-inspired sky gradient + sun glow + Mie halo
vec3 skyColor(vec3 d){
  float y = max(d.y, 0.0);
  float mu = max(dot(d, uSunDir), 0.0);
  vec2 dh = normalize(d.xz + 1e-5);
  vec2 sh = normalize(uSunDir.xz + 1e-5);
  float sunAz = dot(dh, sh);
  vec3 hor = mix(uSkyHorizon * vec3(0.84, 0.88, 1.06), uSkyHorizon * vec3(1.22, 0.96, 0.82), smoothstep(-0.6, 0.9, sunAz));
  vec3 c = mix(hor, uSkyZenith, 1.0 - exp(-y * 2.8));
  float day = 1.0 - uAtmo.y;
  c += uSunCol * (0.28 * pow(mu, 10.0) + 1.15 * pow(mu, 56.0) + 7.5 * pow(mu, 420.0)) * (0.18 + 0.82 * day);
  return c;
}

// Height-exponential Mie aerial perspective + humid Taiwan mountain valley mist pooling
vec3 applyHaze(vec3 col, vec3 rd, float dist, float fragY){
  float mu = dot(rd, uSunDir);
  const float g = 0.72;
  float hg = (1.0 - g * g) / (12.566 * pow(max(0.05, 1.0 + g * g - 2.0 * g * mu), 1.5));
  vec3 haze = uFogCol + uSunCol * (hg * 0.16 + pow(max(mu, 0.0), 6.0) * 0.10) * (1.0 - uAtmo.y * 0.82);
  float altScale = exp(-max(fragY, 0.0) * 0.0014);
  // Subtle humid valley basin mist below ~280m (iconic Lanyang / Nine Bends mountain air)
  float valleyPool = exp(-max(fragY - 15.0, 0.0) * 0.0052) * smoothstep(140.0, 1200.0, dist) * (0.24 - 0.14 * uAtmo.y);
  float od = dist * uAtmo.x * (0.45 + 0.55 * altScale) + valleyPool;
  // Subtle wavelength-dependent extinction so distant Lanyang / Guishan stays atmospheric
  vec3 T = exp(-od * vec3(0.84, 0.98, 1.18));
  T = max(T, vec3(0.03));
  return col * T + haze * (1.0 - T);
}

// Car twin headlights + taillights illumination on road & guardrails
vec3 carHeadlights(vec3 wp, vec3 N){
  if (uCarLights.x < 0.05 && uCarLights.y < 0.05) return vec3(0.0);
  vec3 acc = vec3(0.0);
  // Twin warm-white HID/LED headlights + yellow JDM fogs
  if (uCarLights.x > 0.05) {
    for (int side = -1; side <= 1; side += 2) {
      vec3 lp = uCarPos + uCarFwd * 2.15 + uCarRight * (float(side) * 0.68) + vec3(0.0, 0.62, 0.0);
      vec3 toP = wp - lp;
      float d2 = dot(toP, toP);
      if (d2 < 3200.0 && d2 > 0.02) {
        float d = sqrt(d2);
        vec3 dir = toP / d;
        float aim = dot(dir, normalize(uCarFwd - vec3(0.0, 0.11, 0.0)));
        float cone = smoothstep(0.82, 0.965, aim);
        float fogCone = smoothstep(0.70, 0.92, dot(dir, normalize(uCarFwd - vec3(0.0, 0.18, 0.0))));
        float atten = 1.0 / (1.0 + 0.018 * d + 0.0022 * d2);
        float ndl = max(dot(N, -dir), 0.08);
        vec3 col = vec3(1.0, 0.95, 0.86) * cone * 4.2 + vec3(1.0, 0.78, 0.25) * fogCone * 1.15;
        acc += col * atten * ndl * uCarLights.x;
      }
    }
  }
  // Red taillights / brake glow behind the car
  vec3 tp = uCarPos - uCarFwd * 2.15 + vec3(0.0, 0.68, 0.0);
  vec3 toT = wp - tp;
  float td2 = dot(toT, toT);
  if (td2 < 90.0 && td2 > 0.02) {
    float td = sqrt(td2);
    vec3 dir = toT / td;
    float back = smoothstep(-0.1, 0.6, dot(dir, -uCarFwd));
    float strength = (0.35 + 1.45 * uCarLights.y) * (0.25 + 0.75 * uCarLights.x);
    acc += vec3(1.25, 0.09, 0.05) * back * strength / (1.0 + 0.35 * td2);
  }
  return acc;
}
`;

// ======================== SKY DOME (VOLUMETRIC-FEEL BACKLIT CLOUDS) ========================
export const SKY_VS = HEAD + `
out vec2 vNdc;
void main(){
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2)) * 2.0 - 1.0;
  vNdc = p;
  gl_Position = vec4(p, 0.9999, 1.0);
}
`;

export const SKY_FS = HEAD + COMMON_GLSL + `
in vec2 vNdc;
uniform mat4 uInvViewProj;
out vec4 o;
void main(){
  vec4 p0 = uInvViewProj * vec4(vNdc, -1.0, 1.0);
  vec4 p1 = uInvViewProj * vec4(vNdc,  1.0, 1.0);
  vec3 rd = normalize(p1.xyz / p1.w - p0.xyz / p0.w);
  vec3 col = skyColor(rd);

  // Two-layer procedural mountain clouds with directional sun self-shadowing & silver-lining!
  if (rd.y > 0.012) {
    vec2 uv = rd.xz / (rd.y + 0.13);
    float t = uAtmo.w * 0.007;
    vec2 drift = vec2(t, -t * 0.42);
    float c1 = fbm(uv * 1.15 + drift);
    float c2 = fbm(uv * 2.75 - drift * 0.65 + c1 * 0.36);
    float n = c1 * 0.64 + c2 * 0.36;
    // Directional self-shadow sample shifted toward sun -> crisp dark cloud undersides & glowing rims!
    vec2 sunStep = normalize(uSunDir.xz + 1e-5) * 0.14;
    float nSun = fbm((uv + sunStep) * 1.15 + drift) * 0.64 + fbm((uv + sunStep) * 2.75 - drift * 0.65 + c1 * 0.36) * 0.36;
    float selfLit = sat(0.55 + (n - nSun) * 3.4);

    float cov = smoothstep(0.45, 0.77, n) * smoothstep(0.012, 0.15, rd.y) * (0.82 - 0.32 * uAtmo.y);
    float mu = max(dot(rd, uSunDir), 0.0);
    float silverRim = smoothstep(0.44, 0.64, n) * (1.0 - smoothstep(0.60, 0.82, n)) * (0.35 + 1.45 * pow(mu, 4.0));
    vec3 cloudDark = mix(uSkyZenith * 0.56 + uSkyHorizon * 0.30, vec3(0.018, 0.026, 0.058), uAtmo.y);
    vec3 cloudLit = mix(uSkyHorizon * 1.24 + uSunCol * (0.55 + 1.35 * pow(mu, 3.5)), vec3(0.075, 0.105, 0.18), uAtmo.y);
    vec3 cCol = mix(cloudDark, cloudLit, sat(selfLit * 0.78 + 0.22 * pow(mu, 2.0))) + uSunCol * silverRim * 0.42 * (1.0 - uAtmo.y * 0.85);
    col = mix(col, cCol, cov);

    // Night stars peeking through clouds
    if (uAtmo.y > 0.35) {
      vec3 cell = floor(rd * 380.0);
      float st = hash21(cell.xz + cell.y * 19.3);
      float star = step(0.9968, st) * smoothstep(0.08, 0.35, rd.y) * (1.0 - cov) * smoothstep(0.35, 0.9, uAtmo.y);
      col += vec3(0.75, 0.86, 1.1) * star * 1.4;
    }
  }

  // Crisp sun / moon disk
  float mu = max(dot(rd, uSunDir), 0.0);
  if (uAtmo.y < 0.6) {
    col += uSunCol * 14.0 * smoothstep(0.99972, 0.99992, mu) * (1.0 - uAtmo.y);
  } else {
    col += vec3(1.8, 2.0, 2.5) * smoothstep(0.99978, 0.99993, mu) * uAtmo.y;
  }

  o = vec4(col, 1.0);
}
`;

// ======================== PACIFIC OCEAN ========================
export const OCEAN_VS = HEAD + `
layout(location=0) in vec2 aPos;
uniform mat4 uViewProj;
uniform vec3 uCam;
out vec3 vWorld;
void main(){
  vec3 wp = vec3(uCam.x + aPos.x * 36000.0, 0.0, uCam.z + aPos.y * 36000.0);
  vWorld = wp;
  gl_Position = uViewProj * vec4(wp, 1.0);
}
`;

export const OCEAN_FS = HEAD + COMMON_GLSL + `
in vec3 vWorld;
out vec4 o;
void main(){
  vec3 toF = vWorld - uCam;
  float dist = length(toF);
  vec3 rd = toF / max(dist, 0.001);
  float t = uAtmo.w;
  vec2 p = vWorld.xz * 0.0045;
  float w1 = vnoise(p * 3.1 + vec2(t * 0.14, -t * 0.09));
  float w2 = vnoise(p * 9.7 - vec2(t * 0.22, t * 0.16));
  float w3 = vnoise(p * 29.0 + vec2(t * 0.45, -t * 0.31));
  vec2 g = vec2((w1 - 0.5) * 0.35 + (w2 - 0.5) * 0.22 + (w3 - 0.5) * 0.12,
                (w2 - 0.5) * 0.32 - (w1 - 0.5) * 0.20 + (w3 - 0.5) * 0.12);
  g *= 1.0 - smoothstep(1500.0, 22000.0, dist) * 0.55;
  vec3 N = normalize(vec3(g.x * 0.35, 1.0, g.y * 0.35));
  vec3 R = reflect(rd, N);
  R.y = abs(R.y);
  float f = 1.0 - sat(dot(N, -rd));
  float F = 0.04 + 0.72 * f * f * f * f * f;
  vec3 deep = mix(vec3(0.015, 0.085, 0.135), vec3(0.004, 0.012, 0.028), uAtmo.y);
  vec3 skyR = skyColor(R);
  vec3 col = mix(deep, skyR, F);

  // Sparkling Pacific sunrise / moonlight glitter track
  float sunSpec = pow(max(dot(R, uSunDir), 0.0), 160.0);
  float sunStreak = pow(max(dot(normalize(R.xz + 1e-5), normalize(uSunDir.xz + 1e-5)), 0.0), 64.0);
  col += uSunCol * (sunSpec * 5.2 + sunStreak * (0.28 + 1.1 * w3) * F) * (1.0 - uAtmo.y * 0.75);

  col = applyHaze(col, rd, dist, 0.0);
  o = vec4(col, 1.0);
}
`;

// ======================== TAIWAN TERRAIN (BUMP-MAPPED SHALE SLOPES + FOREST FLOOR + LANYANG PLAIN) ========================
export const TERRAIN_VS = HEAD + `
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNrm;
uniform mat4 uViewProj;
out vec3 vWorld;
out vec3 vNrm;
void main(){
  vWorld = aPos;
  vNrm = aNrm;
  gl_Position = uViewProj * vec4(aPos, 1.0);
}
`;

export const TERRAIN_FS = HEAD + COMMON_GLSL + `
uniform sampler2D uLandTex;
uniform vec4 uLandBounds; // x0, z0, invW, invH
uniform float uHasLandTex;
uniform float uIsWide;
uniform float uLandMode;  // 0 = RGB PHOTO2 + A biome (0/85/170/255), 1 = 4-channel RGBA masks (R=agri, G=urban, B=water, A=forest)
in vec3 vWorld;
in vec3 vNrm;
out vec4 o;
void main(){
  vec3 toF = vWorld - uCam;
  float dist = length(toF);
  vec3 rd = toF / max(dist, 0.001);
  vec3 N = normalize(vNrm);
  float h = vWorld.y;
  float slope = 1.0 - sat(N.y);

  // Procedural multi-scale terrain detail + analytic bump normal (destroys flat plastic polygon ground!)
  float nBig = fbm(vWorld.xz * 0.0028);
  float nMed = fbm(vWorld.xz * 0.022);
  float nFine = vnoise(vWorld.xz * 0.24);
  float nearFade = 1.0 - smoothstep(45.0, 260.0, dist);
  if (nearFade > 0.02) {
    float bx = vnoise((vWorld.xz + vec2(0.35, 0.0)) * 0.36) - vnoise((vWorld.xz - vec2(0.35, 0.0)) * 0.36);
    float bz = vnoise((vWorld.xz + vec2(0.0, 0.35)) * 0.36) - vnoise((vWorld.xz - vec2(0.0, 0.35)) * 0.36);
    float strataB = cos(h * 1.15 + nMed * 5.0) * smoothstep(0.20, 0.55, slope) * 0.28;
    N = normalize(N + vec3(bx * 0.42, strataB, bz * 0.42) * nearFade);
  }

  // Natural desaturated Taiwan subtropical forest floor (deep humus, mossy earth, dark undergrowth — ZERO neon green!)
  vec3 darkFloor = mix(vec3(0.036, 0.056, 0.028), vec3(0.068, 0.072, 0.044), nMed);
  vec3 lushCanopy = mix(vec3(0.038, 0.078, 0.032), vec3(0.072, 0.112, 0.046), nBig);
  vec3 veg = mix(lushCanopy, darkFloor, nearFade * 0.72);
  veg *= 0.76 + 0.42 * nFine;

  // Exposed fractured Taiwan shale / weathered sandstone cut-slopes + mossy cracks
  float strata = 0.5 + 0.5 * sin(h * 1.15 + nMed * 5.0);
  float crack = smoothstep(0.35, 0.65, vnoise(vec2(vWorld.x * 0.18 + vWorld.z * 0.18, h * 0.55)));
  vec3 rock = mix(vec3(0.11, 0.105, 0.098), vec3(0.20, 0.175, 0.145), strata) * (0.72 + 0.42 * nFine);
  rock = mix(rock, vec3(0.055, 0.082, 0.038), (1.0 - crack) * 0.45);
  vec3 albedo = mix(veg, rock, smoothstep(0.20, 0.48, slope));

  // Shared Lanyang Plain checkerboard paddy / street-grid helpers
  vec2 gridUV = vWorld.xz * 0.0042;
  vec2 cell = floor(gridUV);
  vec2 fuv = fract(gridUV);
  float cid = hash21(cell);
  float cid2 = hash21(cell * 1.73 + vec2(4.1, 2.7));
  float isRoadGrid = step(0.92, max(fuv.x, fuv.y));
  vec3 paddyGreen = mix(vec3(0.062, 0.128, 0.048), vec3(0.135, 0.175, 0.072), cid);
  vec3 paddyTilled = mix(vec3(0.095, 0.105, 0.065), vec3(0.145, 0.140, 0.088), cid2);
  vec3 paddyCol = mix(paddyGreen, paddyTilled, smoothstep(0.62, 0.85, cid2) * 0.65);
  paddyCol = mix(paddyCol, vec3(0.095, 0.100, 0.098), isRoadGrid * 0.42) * (0.86 + 0.26 * nFine);
  float townCluster = smoothstep(0.45, 0.75, fbm(vWorld.xz * 0.00045 + vec2(3.1, 1.7)));
  vec3 townCol = mix(vec3(0.165, 0.162, 0.158), vec3(0.245, 0.225, 0.205), hash21(cell * 1.7));

  // ===== TAIWAN NLSC OFFICIAL LAND-USE (LUIMAP01/04/05) + ORTHOPHOTO (PHOTO2) FUSION =====
  float nlscWater = 0.0;
  float nlscVillage = 0.0;
  float nlscAgri = 0.0;
  float inLandTex = 0.0;
  float flatPlain = (1.0 - smoothstep(32.0, 60.0, h)) * (1.0 - smoothstep(0.06, 0.15, slope));

  if (uHasLandTex > 0.5) {
    vec2 luv = (vWorld.xz - uLandBounds.xy) * uLandBounds.zw;
    if (luv.x > 0.002 && luv.x < 0.998 && luv.y > 0.002 && luv.y < 0.998) {
      inLandTex = 1.0;
      vec4 nlsc = texture(uLandTex, luv);

      if (uLandMode > 0.5) {
        // --- 4-CHANNEL RGBA MASK FORMAT (R=LUIMAP01 agri/tea, G=LUIMAP05 urban, B=LUIMAP04 water, A=PHOTO2 forest) ---
        float agriM = nlsc.r;
        float urbanM = nlsc.g;
        float waterM = nlsc.b;
        float forestM = nlsc.a;
        nlscAgri = agriM;

        // A channel: modulate authentic deep subtropical Taiwan forest density & tonal variation
        if (forestM > 0.02) {
          vec3 deepFor = mix(vec3(0.026, 0.058, 0.024), vec3(0.058, 0.098, 0.040), nBig);
          vec3 lightFor = mix(vec3(0.056, 0.096, 0.042), vec3(0.094, 0.126, 0.058), nMed);
          vec3 forCol = mix(lightFor, deepFor, smoothstep(0.15, 0.88, forestM)) * (0.80 + 0.34 * nFine);
          float nonCliff = 1.0 - smoothstep(0.28, 0.56, slope);
          albedo = mix(albedo, forCol, smoothstep(0.02, 0.25, forestM) * nonCliff * 0.72);
        }

        // R channel (LUIMAP01): Lanyang Plain checkerboard paddy/farmland patches on flat plains, Pinglin tea terraces on slopes
        if (agriM > 0.02) {
          float rows = 0.5 + 0.5 * sin(h * 2.4 + nBig * 9.5 + vWorld.x * 0.065);
          vec3 teaCol = mix(vec3(0.048, 0.120, 0.034), vec3(0.118, 0.212, 0.052), rows) * (0.84 + 0.30 * nFine);
          vec3 agriCol = mix(teaCol, paddyCol, flatPlain);
          albedo = mix(albedo, agriCol, sat(agriM * 1.15) * 0.90);
        }

        // G channel (LUIMAP05): Daytime concrete/roof cluster tone + Nighttime sparkling city lights
        nlscVillage = urbanM;
        if (urbanM > 0.02) {
          vec2 uBlock = floor(vWorld.xz * 0.016);
          float uh = hash21(uBlock);
          vec3 roofTint = mix(vec3(0.16, 0.16, 0.165), vec3(0.24, 0.21, 0.19), uh);
          if (uh > 0.82) roofTint = mix(roofTint, vec3(0.12, 0.21, 0.17), 0.5);
          else if (uh < 0.16) roofTint = mix(roofTint, vec3(0.23, 0.15, 0.13), 0.45);
          vec2 sGrid = fract(vWorld.xz * 0.0065);
          float street = step(0.89, max(sGrid.x, sGrid.y));
          vec3 urbCol = mix(roofTint, vec3(0.10, 0.105, 0.115), street * 0.55) * (0.84 + 0.28 * nFine);
          albedo = mix(albedo, urbCol, sat(urbanM * 1.15) * 0.86);
        }

        // B channel (LUIMAP04): Shimmering emerald-blue water + gentle coastal/riverbank sand & pebble trim
        float bankTrim = smoothstep(0.04, 0.30, waterM) * (1.0 - smoothstep(0.30, 0.65, waterM));
        float coastTrim = (1.0 - smoothstep(0.4, 5.2, h)) * (1.0 - smoothstep(0.24, 0.52, slope)) * (1.0 - urbanM * 0.7);
        float pebbleM = sat(max(bankTrim * 0.78, coastTrim * 0.68));
        if (pebbleM > 0.02) {
          vec3 pebbleCol = mix(vec3(0.22, 0.20, 0.165), vec3(0.14, 0.145, 0.135), nMed) * (0.82 + 0.32 * nFine);
          albedo = mix(albedo, pebbleCol, pebbleM * 0.78);
        }
        nlscWater = smoothstep(0.24, 0.62, waterM);
        if (nlscWater > 0.02) {
          float rip1 = sin(vWorld.x * 0.18 + uAtmo.w * 1.5) * cos(vWorld.z * 0.18 - uAtmo.w * 1.2);
          float rip2 = vnoise(vWorld.xz * 0.045 + vec2(uAtmo.w * 0.18, -uAtmo.w * 0.12)) * 2.0 - 1.0;
          float rip = rip1 * 0.55 + rip2 * 0.45;
          vec3 waterCol = mix(vec3(0.018, 0.095, 0.122), vec3(0.052, 0.185, 0.178), 0.5 + 0.5 * rip);
          albedo = mix(albedo, waterCol, nlscWater * 0.94);
          N = normalize(mix(N, normalize(vec3(rip * 0.055, 1.0, -rip * 0.055)), nlscWater));
        }
      } else {
        // --- NLSC PHOTO2 RGB + BIOME A FORMAT (0=forest, 85=LUIMAP01 agri/tea, 170=LUIMAP04 water, 255=LUIMAP05 urban) ---
        float bio = nlsc.a;
        vec3 photoLin = pow(max(nlsc.rgb, vec3(0.02)), vec3(1.65)) * 0.72;
        albedo = mix(albedo, photoLin * (0.78 + 0.38 * nFine), mix(0.36, 0.46, uIsWide));

        // 1類農業 (LUIMAP01): Flat-plain Lanyang checkerboard paddies OR Pinglin terraced Baozhong tea plantations!
        float isTea = smoothstep(0.18, 0.28, bio) * (1.0 - smoothstep(0.42, 0.54, bio));
        nlscAgri = isTea;
        if (isTea > 0.02) {
          float rows = 0.5 + 0.5 * sin(h * 2.5 + nBig * 10.0 + vWorld.x * 0.08);
          vec3 teaCol = mix(vec3(0.052, 0.125, 0.036), vec3(0.118, 0.215, 0.055), rows);
          teaCol = mix(teaCol, photoLin * 1.15, 0.28) * (0.84 + 0.30 * nFine);
          vec3 localAgri = mix(teaCol, mix(paddyCol, photoLin * 1.1, 0.26), flatPlain);
          albedo = mix(albedo, localAgri, isTea * 0.88);
        }

        // 4類水利 (LUIMAP04): Beishi Creek / Feitsui Reservoir / coastal shimmering emerald-blue water + pebble/sand trim
        float localBank = smoothstep(0.46, 0.56, bio) * (1.0 - smoothstep(0.62, 0.72, bio));
        float coastTrim = (1.0 - smoothstep(0.4, 5.2, h)) * (1.0 - smoothstep(0.24, 0.52, slope)) * (1.0 - smoothstep(0.82, 0.92, bio));
        float pebbleM = sat(max(localBank * 0.65, coastTrim * 0.68));
        if (pebbleM > 0.02) {
          vec3 pebbleCol = mix(vec3(0.21, 0.19, 0.16), vec3(0.14, 0.14, 0.135), nMed) * (0.84 + 0.28 * nFine);
          albedo = mix(albedo, pebbleCol, pebbleM * 0.72);
        }
        nlscWater = smoothstep(0.54, 0.64, bio) * (1.0 - smoothstep(0.76, 0.86, bio));
        if (nlscWater > 0.02) {
          float rip1 = sin(vWorld.x * mix(0.28, 0.18, uIsWide) + uAtmo.w * 1.6) * cos(vWorld.z * mix(0.28, 0.18, uIsWide) - uAtmo.w * 1.3);
          float rip2 = vnoise(vWorld.xz * 0.045 + vec2(uAtmo.w * 0.18, -uAtmo.w * 0.12)) * 2.0 - 1.0;
          float rip = mix(rip1, rip1 * 0.55 + rip2 * 0.45, uIsWide);
          vec3 riverCol = mix(vec3(0.022, 0.105, 0.122), vec3(0.056, 0.190, 0.182), 0.5 + 0.5 * rip);
          albedo = mix(albedo, riverCol, nlscWater * 0.93);
          N = normalize(mix(N, normalize(vec3(rip * 0.06, 1.0, -rip * 0.06)), nlscWater));
        }

        // 5類建築 (LUIMAP05): Pinglin old street / Toucheng / Jiaoxi & mountain villages
        nlscVillage = smoothstep(0.86, 0.95, bio);
        if (nlscVillage > 0.02) {
          vec2 uBlock = floor(vWorld.xz * 0.016);
          float uh = hash21(uBlock);
          vec3 roofTint = mix(vec3(0.16, 0.155, 0.15), vec3(0.23, 0.21, 0.19), uh);
          vec2 sGrid = fract(vWorld.xz * 0.0065);
          float street = step(0.89, max(sGrid.x, sGrid.y)) * uIsWide;
          vec3 vilCol = mix(mix(roofTint, vec3(0.10, 0.105, 0.115), street * 0.50), photoLin * 1.1, 0.52) * (0.85 + 0.28 * nFine);
          albedo = mix(albedo, vilCol, nlscVillage * 0.84);
        }
      }
    }
  }

  // Procedural Lanyang Plain fallback (only when NLSC land texture is absent or outside bounds)
  float isGuishan = smoothstep(13500.0, 15500.0, vWorld.x);
  float isPlain = (1.0 - inLandTex) * (1.0 - smoothstep(14.0, 42.0, h)) * (1.0 - smoothstep(0.04, 0.14, slope)) * (1.0 - isGuishan);
  vec3 plainAlbedo = mix(paddyCol, townCol, townCluster * 0.72);
  plainAlbedo = mix(plainAlbedo, vec3(0.12, 0.12, 0.13), isRoadGrid * 0.55);
  albedo = mix(albedo, plainAlbedo, isPlain);

  // Coastal sand / rocky shoreline right near sea level (fallback when outside land texture)
  float shore = (1.0 - inLandTex) * (1.0 - smoothstep(0.5, 5.5, h)) * (1.0 - isPlain * 0.6);
  albedo = mix(albedo, vec3(0.24, 0.21, 0.17), shore * 0.7);

  // Lighting + Real-time Shadow Map + Forest Canopy Ground Shadows (eliminates bright floating trunks!)
  float ndl = max(dot(N, uSunDir), 0.0);
  float realSh = sampleSunShadow(vWorld, N);
  vec2 tShUV = vWorld.xz - uSunDir.xz / max(0.32, uSunDir.y) * 5.0;
  float openArea = sat(isPlain + nlscWater + nlscAgri * flatPlain * 0.7 + nlscVillage * 0.7);
  float forestShade = (1.0 - openArea) * smoothstep(0.22, 0.72, fbm(tShUV * 0.045)) * (0.45 + 0.55 * smoothstep(0.25, 0.75, fbm(tShUV * 0.28)));
  float sunVis = realSh * mix(1.0, 1.0 - forestShade * 0.74, (1.0 - uAtmo.y) * nearFade);
  // Subtle damp under-canopy ambient darkening near tree roots
  float floorAO = mix(1.0, 0.62 + 0.38 * nFine, nearFade * (1.0 - openArea));

  vec3 amb = mix(vec3(0.09, 0.10, 0.10), uSkyZenith * 0.42 + uSkyHorizon * 0.26, N.y * 0.5 + 0.5);
  amb *= mix(1.0, 0.24, uAtmo.y) * floorAO;
  vec3 col = albedo * (amb + uSunCol * ndl * sunVis * mix(1.02, 0.14, uAtmo.y));

  // Beishi Creek / Feitsui Reservoir / Coastal water Fresnel sky reflection & sun sparkle
  if (nlscWater > 0.04) {
    vec3 Rw = reflect(rd, N);
    Rw.y = abs(Rw.y);
    vec3 H = normalize(uSunDir - rd);
    float spec = pow(max(dot(N, H), 0.0), 56.0) * (1.0 - uAtmo.y * 0.78);
    float fres = 0.06 + 0.72 * pow(1.0 - sat(dot(N, -rd)), 4.0);
    vec3 skyRefl = skyColor(Rw);
    col = mix(col, skyRefl, fres * nlscWater * 0.68) + uSunCol * spec * 1.05 * nlscWater;
  }

  // NLSC LUIMAP05 Urban & Village Nighttime City Lights (蘭陽平原 / 頭城 / 礁溪 / 坪林萬家燈火!)
  if (uAtmo.y > 0.10 && (nlscVillage > 0.05 || (uIsWide > 0.5 && nlscAgri > 0.12 && flatPlain > 0.35))) {
    float nightV = smoothstep(0.10, 0.68, uAtmo.y);
    if (nlscVillage > 0.05) {
      vec2 luv1 = vWorld.xz * 0.022;
      vec2 lc1 = floor(luv1);
      float lh1 = hash21(lc1);
      float dot1 = smoothstep(0.32, 0.04, length(fract(luv1) - 0.5));
      float lit1 = step(0.56 - 0.40 * nlscVillage, lh1) * dot1;

      vec2 luv2 = vWorld.xz * 0.048 + vec2(17.3, 9.1);
      vec2 lc2 = floor(luv2);
      float lh2 = hash21(lc2);
      float dot2 = smoothstep(0.30, 0.05, length(fract(luv2) - 0.5));
      float lit2 = step(0.68 - 0.32 * nlscVillage, lh2) * dot2;

      vec3 lamp1 = mix(vec3(1.50, 0.76, 0.22), vec3(1.15, 1.28, 1.55), step(0.72, hash21(lc1 + 9.2)));
      vec3 lamp2 = mix(vec3(1.40, 0.92, 0.42), vec3(1.25, 1.32, 1.45), step(0.62, hash21(lc2 + 3.7)));
      vec2 stGrid = fract(vWorld.xz * 0.0065);
      float roadGlow = step(0.89, max(stGrid.x, stGrid.y)) * (0.35 + 0.65 * vnoise(vWorld.xz * 0.003));
      float wideBoost = mix(1.15, 1.65, uIsWide);
      col += (lamp1 * lit1 * 2.1 + lamp2 * lit2 * 1.25 + vec3(1.20, 0.60, 0.18) * roadGlow * 0.80) * nightV * nlscVillage * wideBoost;
    }
    if (uIsWide > 0.5 && nlscAgri > 0.12 && flatPlain > 0.35) {
      vec2 ruv = vWorld.xz * 0.012;
      vec2 rc = floor(ruv);
      float rdot = smoothstep(0.24, 0.04, length(fract(ruv) - 0.5)) * step(0.84, hash21(rc));
      float arterial = isRoadGrid * smoothstep(0.45, 0.80, vnoise(vWorld.xz * 0.0018));
      col += (vec3(1.35, 0.80, 0.28) * rdot * 1.1 + vec3(1.10, 0.56, 0.18) * arterial * 0.50) * nightV * nlscAgri * flatPlain;
    }
  }

  // Fallback LANYANG MILLION-DOLLAR NIGHT VIEW (when wideLandTex is absent)
  if (uAtmo.y > 0.12 && isPlain > 0.15) {
    float nightVis = smoothstep(0.12, 0.75, uAtmo.y) * isPlain;
    vec2 luv = vWorld.xz * 0.016;
    vec2 lc = floor(luv);
    vec2 lf = fract(luv) - 0.5;
    float lh = hash21(lc);
    float dotL = smoothstep(0.28, 0.04, length(lf));
    float density = smoothstep(0.25, 0.78, townCluster);
    float lit = step(0.52 - 0.34 * density, lh) * dotL;
    vec3 lampCol = mix(vec3(1.4, 0.72, 0.22), vec3(1.1, 1.25, 1.5), step(0.76, hash21(lc + 9.2)));
    float highwayGlow = isRoadGrid * (0.35 + 0.65 * density) * smoothstep(0.3, 0.7, vnoise(vWorld.xz * 0.002));
    col += (lampCol * lit * 2.2 + vec3(1.1, 0.55, 0.16) * highwayGlow * 0.85) * nightVis;
  }

  // Headlight bounce on nearby mountain cut-slopes!
  col += albedo * carHeadlights(vWorld, N) * 1.1;

  col = applyHaze(col, rd, dist, h);
  o = vec4(col, 1.0);
}
`;

// ======================== TAIWAN BEIYI HIGHWAY ASPHALT + MARKINGS + RETAINING WALLS ========================
export const ROAD_VS = HEAD + `
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNrm;
layout(location=2) in vec4 aUv; // x: lateral d (m), y: longitudinal s (m), z: curvature, w: surfaceType (0=asphalt, 1=curb/gutter, 2=retaining wall, 3=guardrail)
uniform mat4 uViewProj;
out vec3 vWorld;
out vec3 vNrm;
out vec4 vUv;
void main(){
  vWorld = aPos;
  vNrm = aNrm;
  vUv = aUv;
  gl_Position = uViewProj * vec4(aPos, 1.0);
}
`;

export const ROAD_FS = HEAD + COMMON_GLSL + `
in vec3 vWorld;
in vec3 vNrm;
in vec4 vUv;
out vec4 o;
void main(){
  vec3 toF = vWorld - uCam;
  float dist = length(toF);
  vec3 rd = toF / max(dist, 0.001);
  vec3 N = normalize(vNrm);
  float d = vUv.x;
  float s = vUv.y;
  float curv = abs(vUv.z);
  float stype = vUv.w;

  vec3 albedo = vec3(0.08);
  float rough = 0.72;
  float specK = 0.05;
  vec3 emissive = vec3(0.0);

  if (stype < 0.5) {
    // --- Taiwan mountain asphalt ---
    float g1 = vnoise(vec2(d * 5.2, s * 1.8));
    float g2 = vnoise(vec2(d * 24.0, s * 14.0));
    float patchN = smoothstep(0.62, 0.74, fbm(vec2(d * 0.22, s * 0.055)));
    // Dual lane tire-wear polish tracks (centers at d = -2.0m and +2.0m)
    float trackL = exp(-pow((abs(d + 2.0) - 0.78) * 2.4, 2.0));
    float trackR = exp(-pow((abs(d - 2.0) - 0.78) * 2.4, 2.0));
    float wear = sat(trackL + trackR);

    albedo = vec3(0.056, 0.059, 0.064) * (0.82 + 0.34 * g2) * (0.88 + 0.18 * g1);
    albedo = mix(albedo, vec3(0.038, 0.041, 0.046), patchN * 0.48);
    albedo *= 1.0 - wear * 0.16;
    // Roadside rainwater gutter grime & leaf-litter contact darkening along both edges!
    float edgeGrime = smoothstep(3.45, 4.35, abs(d)) * (0.55 + 0.45 * g1);
    albedo = mix(albedo, vec3(0.034, 0.036, 0.032), edgeGrime * 0.58);
    rough = mix(0.76, 0.46, wear);
    // Asphalt aggregate pebble micro-bump normal so highlights sparkle realistically!
    if (dist < 75.0) {
      float bf = (1.0 - dist / 75.0) * (1.0 - uAtmo.z * 0.65);
      float bx = vnoise(vec2((d + 0.06) * 18.0, s * 11.0)) - vnoise(vec2((d - 0.06) * 18.0, s * 11.0));
      float bz = vnoise(vec2(d * 18.0, (s + 0.06) * 11.0)) - vnoise(vec2(d * 18.0, (s - 0.06) * 11.0));
      N = normalize(N + vec3(bx, 0.0, bz) * 0.18 * bf);
    }

    // Wet puddles & damp sheen (stronger in mist & night modes!)
    float puddle = smoothstep(0.46, 0.68, fbm(vec2(d * 0.32, s * 0.08))) * uAtmo.z;
    rough = mix(rough, 0.10, puddle);
    albedo *= 1.0 - puddle * 0.42;
    specK = mix(0.05, 0.44, puddle);

    // Authentic Taiwan Beiyi Highway Road Markings (matched 1:1 against real footage!)
    float px = max(0.015, dist * 0.0022);
    float curvSigned = vUv.z;
    // 1) Vivid warm amber double solid yellow centerline (雙黃線)
    float isDoubleYellow = smoothstep(0.0025, 0.007, curv);
    float yLeft  = 1.0 - smoothstep(0.058 - px, 0.058 + px, abs(d + 0.115));
    float yRight = 1.0 - smoothstep(0.058 - px, 0.058 + px, abs(d - 0.115));
    float yDash  = (1.0 - smoothstep(0.065 - px, 0.065 + px, abs(d))) * step(0.45, fract(s * 0.10));
    float yellowMask = mix(yDash, sat(yLeft + yRight), max(isDoubleYellow, 0.90));
    // 2) Road edge line at ±3.95m: RED no-parking line near Shipei County Line (s < 720m), clean SOLID WHITE on Nine Bends!
    float edgeLine = 1.0 - smoothstep(0.075 - px, 0.075 + px, abs(abs(d) - 3.95));
    float isShipeiRed = 1.0 - smoothstep(690.0, 740.0, s);
    // 3) Iconic Nine Bends Hairpin Inner White Diagonal Hatching (髮夾彎內側白色槽化線!)
    float innerSide = d * sign(curvSigned); // positive on inside of curve
    float inHatchZone = smoothstep(2.95, 3.05, innerSide) * (1.0 - smoothstep(4.45, 4.55, innerSide)) * smoothstep(0.015, 0.022, curv);
    float hatchBorder = (1.0 - smoothstep(0.06 - px, 0.06 + px, abs(innerSide - 2.98))) * smoothstep(0.015, 0.022, curv);
    float hatchDiag = step(0.54, fract((s * 0.62 - innerSide * 0.45)));
    float hairpinHatch = sat(inHatchZone * hatchDiag + hatchBorder) * 0.92;
    // 4) Crisp 14cm white slowdown strip groups before tight bends
    float groupCycle = fract(s / 36.0) * 36.0;
    float inGroup = step(groupCycle, 5.5);
    float thinBar = 1.0 - smoothstep(0.06 - px, 0.08 + px, abs(fract(s * 1.1) - 0.5) * 0.9);
    float inLane = step(0.35, abs(d)) * step(abs(d), 2.85);
    float rumble = inGroup * thinBar * inLane * smoothstep(0.017, 0.025, curv) * 0.62;
    // Subtle dark tar crack repair lines (北宜柏油補縫)
    float tarCrack = (1.0 - smoothstep(0.0, 0.035, abs(fbm(vec2(d * 0.7, s * 0.15)) - 0.52))) * 0.34;
    albedo *= 1.0 - tarCrack;

    float paintWear = 0.78 + 0.22 * g1;
    albedo = mix(albedo, vec3(0.86, 0.58, 0.04) * paintWear, yellowMask * 0.94);
    vec3 edgeCol = mix(vec3(0.80, 0.80, 0.78), vec3(0.68, 0.14, 0.12), isShipeiRed);
    albedo = mix(albedo, edgeCol * paintWear, edgeLine * 0.90);
    albedo = mix(albedo, vec3(0.80, 0.80, 0.78) * paintWear, sat(hairpinHatch + rumble) * 0.88);
    // Paired yellow reflective cat's-eye road studs (雙排反光貓眼) on double-yellow lines every 10m
    float studPair = (1.0 - smoothstep(0.045, 0.095, abs(abs(d) - 0.115))) * (1.0 - smoothstep(0.08, 0.16, abs(fract(s / 10.0) - 0.5) * 10.0));
    emissive += vec3(1.8, 1.15, 0.15) * studPair * (0.28 + 1.4 * uCarLights.x);
  } else if (stype < 1.5) {
    // --- Authentic Beiyi Concrete Drainage Gutter & Low Curb (風化水泥水溝緣石 + 潮濕接觸暗帶 + 排水格柵) ---
    vec3 concrete = vec3(0.18, 0.18, 0.175) * (0.78 + 0.32 * vnoise(vec2(d * 8.0, s * 2.2)));
    float mossEdge = smoothstep(0.45, 0.78, fbm(vec2(s * 0.25, d * 2.5))) * 0.48;
    concrete = mix(concrete, vec3(0.075, 0.10, 0.055), mossEdge);
    // Dark damp gutter contact seam right along curb base
    float gutterSeam = 1.0 - smoothstep(0.0, 0.45, abs(abs(d) - 4.42));
    concrete *= 1.0 - gutterSeam * 0.38;
    float grate = step(4.62, abs(d)) * step(abs(d), 4.82) * step(0.86, fract(s * 0.25));
    albedo = mix(concrete, vec3(0.04, 0.04, 0.05), grate * 0.85);
    rough = 0.90;
  } else if (stype < 2.5) {
    // --- Authentic Taiwan Shotcrete Grid Retaining Wall (格框擋土牆 + 排水孔 + 水痕青苔) ---
    float wNoise = fbm(vec2(s * 0.18, vWorld.y * 0.42));
    vec2 cell = fract(vec2(s * 0.35, vWorld.y * 0.55));
    float frameX = 1.0 - smoothstep(0.0, 0.11, min(cell.x, 1.0 - cell.x));
    float frameY = 1.0 - smoothstep(0.0, 0.13, min(cell.y, 1.0 - cell.y));
    float gridBeam = max(frameX, frameY);
    float weepHole = 1.0 - smoothstep(0.04, 0.085, length(cell - vec2(0.5, 0.25)));
    float waterStreak = smoothstep(0.38, 0.56, vnoise(vec2(s * 1.4, vWorld.y * 0.12))) * 0.42;
    float moss = smoothstep(0.42, 0.70, wNoise);
    vec3 shotcrete = mix(vec3(0.15, 0.15, 0.14), vec3(0.22, 0.21, 0.19), gridBeam);
    shotcrete = mix(shotcrete, vec3(0.06, 0.095, 0.045), moss * 0.78);
    shotcrete *= (1.0 - waterStreak) * (1.0 - weepHole * 0.82);
    albedo = shotcrete;
    rough = 0.95;
  } else if (stype < 3.5) {
    // --- Galvanized Steel W-Beam Guardrail (山谷側鍍鋅鋼板護欄 + 輕微風化) ---
    float rib = 0.5 + 0.5 * sin((vWorld.y) * 28.0);
    float grime = fbm(vec2(s * 0.4, vWorld.y * 2.0));
    albedo = vec3(0.44, 0.46, 0.48) * (0.80 + 0.18 * rib) * (0.85 + 0.22 * grime);
    rough = 0.36;
    specK = 0.48;
    float ref = 1.0 - smoothstep(0.07, 0.16, abs(fract(s * 0.125) - 0.5) * 8.0);
    vec3 refCol = vec3(2.2, 0.95, 0.10);
    emissive += refCol * ref * (0.22 + 1.6 * uCarLights.x);
  } else {
    // --- Mountain-Side Weathered Concrete Toe-Wall (北宜風化深灰水泥矮牆 + 雨水黑漬 + 青苔與排水孔) ---
    float n1 = fbm(vec2(s * 0.26, vWorld.y * 0.65));
    float n2 = vnoise(vec2(s * 2.1, vWorld.y * 3.0));
    float drip = smoothstep(0.42, 0.64, vnoise(vec2(s * 1.9, vWorld.y * 0.15))) * 0.40;
    float weep = 1.0 - smoothstep(0.05, 0.11, length(vec2(fract(s * 0.33) - 0.5, fract(vWorld.y * 0.9) - 0.35)));
    vec3 toeWall = vec3(0.16, 0.158, 0.148) * (0.72 + 0.36 * n1) * (0.86 + 0.22 * n2);
    // Damp moss & Taiwan earth staining + dark rain-drip streaks (eliminates pale plastic curb look!)
    float ochre = smoothstep(0.48, 0.80, n1) * 0.42;
    toeWall = mix(toeWall, vec3(0.22, 0.15, 0.08), ochre);
    toeWall = mix(toeWall, vec3(0.055, 0.085, 0.042), smoothstep(0.46, 0.80, fbm(vec2(s * 0.42, vWorld.y))) * 0.58);
    toeWall *= (1.0 - drip) * (1.0 - weep * 0.78);
    albedo = toeWall;
    rough = 0.96;
  }

  // Lighting + Specular Reflections + Real-time Shadow Map
  float ndl = max(dot(N, uSunDir), 0.0);
  vec3 amb = mix(vec3(0.11, 0.115, 0.125), uSkyZenith * 0.44 + uSkyHorizon * 0.28, N.y * 0.5 + 0.5);
  amb *= mix(1.0, 0.24, uAtmo.y);

  // Per-vehicle dynamic ambient occlusion footprint (slim on motorcycles, full 8m on heavy trucks!)
  vec3 relCar = vWorld - uCarPos;
  float carFwdD = dot(relCar, uCarFwd);
  float carSideD = dot(relCar, uCarRight);
  float aoW = max(0.24, uCarSize.x * 0.82);
  float aoL = max(0.65, uCarSize.y * 0.84);
  float underCar = 1.0 - smoothstep(0.0, max(0.32, aoW * 0.78), max(abs(carFwdD) - aoL, abs(carSideD) - aoW));
  underCar *= 1.0 - smoothstep(0.0, 1.6, abs(relCar.y));
  float carShadow = 1.0 - underCar * 0.76;

  // Real-time PCF directional sun shadow + dappled forest canopy shadow projected onto Beiyi asphalt & walls!
  float realSh = sampleSunShadow(vWorld, N);
  vec2 shUV = vWorld.xz - uSunDir.xz / max(0.32, uSunDir.y) * 6.5;
  float canopyMacro = smoothstep(0.28, 0.70, fbm(shUV * 0.034));
  float canopyLeaves = smoothstep(0.26, 0.74, fbm(shUV * 0.28 + vec2(1.7, 3.1)));
  float edgeShade = mix(0.48, 1.0, smoothstep(0.5, 4.0, abs(d)));
  float sunVis = realSh * mix(1.0, 1.0 - canopyMacro * canopyLeaves * edgeShade * 0.74, 1.0 - uAtmo.y);

  vec3 col = albedo * (amb + uSunCol * ndl * sunVis * mix(1.04, 0.16, uAtmo.y)) * carShadow;

  // Specular from sun + sky Fresnel on asphalt/guardrail
  vec3 V = -rd;
  vec3 H = normalize(uSunDir + V);
  float specPow = mix(96.0, 14.0, rough);
  float spec = pow(max(dot(N, H), 0.0), specPow) * specK * sunVis * (1.0 - uAtmo.y * 0.65);
  vec3 R = reflect(rd, N);
  float fres = pow(1.0 - sat(dot(N, V)), 4.0);
  col += uSunCol * spec + skyColor(R) * fres * specK * 0.82 * carShadow;

  // Car headlights & brake lights on asphalt/guardrails
  vec3 hl = carHeadlights(vWorld, N);
  col += (albedo * 1.35 + vec3(specK * 0.9)) * hl;

  // Warm sodium streetlights spaced every 48m along mountain bends (in dusk/night/mist)
  float lampPhase = abs(fract(s / 48.0) - 0.5) * 48.0;
  float lampFactor = exp(-lampPhase * lampPhase * 0.008) * (0.12 + 0.95 * uAtmo.y);
  col += (albedo * 0.95 + vec3(specK * 0.65)) * vec3(1.15, 0.62, 0.22) * lampFactor * 0.95;

  col += emissive;
  col = applyHaze(col, rd, dist, vWorld.y);
  o = vec4(col, 1.0);
}
`;

// ======================== INSTANCED TAIWAN PROPS & SIGNS ========================
export const PROP_VS = HEAD + `
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNrm;
layout(location=2) in vec4 aCol;     // rgb + emissive flag
layout(location=3) in vec4 iPosYaw;  // xyz world pos, w = yaw
layout(location=4) in vec4 iScaleCol;// xyz scale, w = tint variation
uniform mat4 uViewProj;
out vec3 vWorld;
out vec3 vNrm;
out vec4 vCol;
void main(){
  float c = cos(iPosYaw.w), s = sin(iPosYaw.w);
  vec3 p = aPos * iScaleCol.xyz;
  vec3 rp = vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c);
  vec3 rn = normalize(vec3(aNrm.x * c + aNrm.z * s, aNrm.y, -aNrm.x * s + aNrm.z * c));
  vWorld = iPosYaw.xyz + rp;
  vNrm = rn;
  vCol = vec4(aCol.rgb * (0.84 + 0.26 * iScaleCol.w), aCol.a);
  gl_Position = uViewProj * vec4(vWorld, 1.0);
}
`;

export const PROP_FS = HEAD + COMMON_GLSL + `
in vec3 vWorld;
in vec3 vNrm;
in vec4 vCol;
out vec4 o;
void main(){
  vec3 toF = vWorld - uCam;
  float dist = length(toF);
  vec3 rd = toF / max(dist, 0.001);
  vec3 N = normalize(vNrm);
  if (dot(N, rd) > 0.0) N = -N;
  float ndl = max(dot(N, uSunDir), 0.0);
  float sh = sampleSunShadow(vWorld, N);
  // Subtle micro-weathering grain so concrete poles, buildings & gantries never look flat CG!
  float weather = 0.88 + 0.20 * vnoise(vWorld.xz * 2.2 + vWorld.y * 1.8);
  vec3 baseCol = vCol.rgb * (vCol.a > 0.2 ? 1.0 : weather);
  vec3 amb = mix(vec3(0.10, 0.11, 0.11), uSkyZenith * 0.42 + uSkyHorizon * 0.28, N.y * 0.5 + 0.5);
  amb *= mix(1.0, 0.24, uAtmo.y);
  vec3 col = baseCol * (amb + uSunCol * ndl * sh * mix(1.0, 0.14, uAtmo.y));
  col += baseCol * carHeadlights(vWorld, N) * 1.4;
  // Emissive lamps / reflective chevron arrows (a > 0.5 = lamp glow, a > 0.2 = reflective sign)
  if (vCol.a > 0.7) {
    col += vCol.rgb * (0.8 + 4.5 * uAtmo.y);
  } else if (vCol.a > 0.25) {
    col += vCol.rgb * (0.18 + 1.35 * uCarLights.x * exp(-dist * 0.015));
  }
  col = applyHaze(col, rd, dist, vWorld.y);
  o = vec4(col, 1.0);
}
`;

// ======================== ALPHA-CUTOUT BOTANICAL FOLIAGE SHADER (自然低飽和台灣山林 + 臘質天光反光 + SSS透光 + 微風搖曳) ========================
export const LEAF_VS = HEAD + `
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNrm;       // spherical bent smooth normal (eliminates card seams!)
layout(location=2) in vec4 aUvAo;      // xy: atlas UV, z: interior AO (0.28..1.0), w: wind weight (0=bark, >0=leaves)
layout(location=3) in vec4 iPosYaw;    // xyz world pos, w = yaw
layout(location=4) in vec4 iScaleTint; // xyz scale, w = botanical tint variation (0..1)
uniform mat4 uViewProj;
uniform vec4 uAtmo; // w = tSec
out vec3 vWorld;
out vec3 vNrm;
out vec2 vUv;
out float vAo;
out float vTint;
out float vIsBark;
out float vLocalY;
void main(){
  float c = cos(iPosYaw.w), s = sin(iPosYaw.w);
  vec3 p = aPos * iScaleTint.xyz;
  vec3 rp = vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c);
  vec3 wp = iPosYaw.xyz + rp;
  // Organic multi-frequency wind sway on leaf clusters & fern fronds (trunks stay firmly rooted!)
  float wind = aUvAo.w;
  if (wind > 0.005) {
    float t = uAtmo.w;
    float gust = sin(t * 1.55 + wp.x * 0.09 + wp.z * 0.07) * 0.14;
    float flutter = sin(t * 3.9 + wp.y * 1.6 + wp.x * 0.5) * 0.045;
    wp.x += (gust + flutter) * wind;
    wp.z += (gust * 0.7 - flutter * 0.8) * wind;
    wp.y += sin(t * 2.6 + wp.x * 0.3) * 0.03 * wind;
  }
  vec3 rn = normalize(vec3(aNrm.x * c + aNrm.z * s, aNrm.y, -aNrm.x * s + aNrm.z * c));
  vWorld = wp;
  vNrm = rn;
  vUv = aUvAo.xy;
  vAo = aUvAo.z;
  vTint = iScaleTint.w;
  vIsBark = step(wind, 0.005);
  vLocalY = p.y;
  gl_Position = uViewProj * vec4(wp, 1.0);
}
`;

export const LEAF_FS = HEAD + COMMON_GLSL + `
uniform sampler2D uLeafTex;
in vec3 vWorld;
in vec3 vNrm;
in vec2 vUv;
in float vAo;
in float vTint;
in float vIsBark;
in float vLocalY;
out vec4 o;
void main(){
  vec4 tex = texture(uLeafTex, vUv);
  // Crisp alpha cutout for ragged leaf silhouettes & sky-peeking canopy gaps!
  if (tex.a < 0.42) discard;

  vec3 toF = vWorld - uCam;
  float dist = length(toF);
  vec3 rd = toF / max(dist, 0.001);
  vec3 N = normalize(vNrm);

  // Convert Canvas 2D sRGB foliage atlas to Linear space & apply realistic desaturated Taiwan mountain forest palette!
  vec3 albedo = pow(max(tex.rgb, vec3(0.001)), vec3(2.2));
  if (vIsBark < 0.5) {
    // Authentic deep Taiwan camphor/acacia olive-emerald (eliminates neon video-game green!)
    float lum = dot(albedo, vec3(0.299, 0.587, 0.114));
    albedo = mix(vec3(lum), albedo, 0.74);
    vec3 deepForest = vec3(0.54, 0.66, 0.52);
    vec3 oliveSun   = vec3(0.84, 0.78, 0.48);
    albedo *= mix(deepForest, oliveSun, vTint);
  } else {
    // Dark mossy bark with strong root-base ground contact darkening!
    float rootAO = smoothstep(0.0, 1.8, vLocalY);
    albedo *= (0.58 + 0.34 * vTint) * (0.45 + 0.55 * rootAO);
  }

  // World-space canopy shadow variation so adjacent trees have natural light & dark depth pockets!
  float pocket = 0.62 + 0.38 * smoothstep(0.25, 0.78, fbm(vWorld.xz * 0.025));
  float wrapNdl = sat((dot(N, uSunDir) + 0.28) / 1.28) * pocket;
  vec3 skyAmb = mix(vec3(0.035, 0.055, 0.048), uSkyZenith * 0.34 + uSkyHorizon * 0.20, N.y * 0.5 + 0.5);
  skyAmb *= mix(1.0, 0.20, uAtmo.y);

  // Deep interior & lower-canopy AO (rich dark forest heart -> sunlit outer crown tips)
  float ao = mix(0.18, 1.0, vAo);
  vec3 col = albedo * (skyAmb * (0.44 + 0.56 * ao) + uSunCol * wrapNdl * ao * mix(0.88, 0.14, uAtmo.y));

  // Subtle waxy subtropical leaf sky-sheen + restrained backlit SSS translucency!
  if (vIsBark < 0.5) {
    vec3 V = -rd;
    float leafFres = pow(1.0 - sat(dot(N, V)), 4.0) * ao * sat(N.y * 0.5 + 0.5);
    col += (uSkyZenith * 0.5 + uSkyHorizon * 0.5) * leafFres * 0.14 * (1.0 - uAtmo.y * 0.7);
    float backLit = pow(sat(dot(rd, uSunDir)), 3.4);
    vec3 sss = albedo * vec3(0.82, 1.05, 0.26) * uSunCol * (0.04 + 0.52 * backLit) * ao * (1.0 - uAtmo.y * 0.85);
    col += sss;
  }

  // Headlight illumination on nearby roadside foliage & tree trunks at night/mist
  col += albedo * carHeadlights(vWorld, N) * 1.15;

  col = applyHaze(col, rd, dist, vWorld.y);
  o = vec4(col, 1.0);
}
`;

// ======================== JDM SPORTS CAR PBR CLEARCOAT SHADER ========================
export const CAR_VS = HEAD + `
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNrm;
layout(location=2) in vec2 aMatAo; // x: matID, y: baked AO
uniform mat4 uViewProj;
uniform vec3 uPos;
uniform mat3 uRot;
uniform vec4 uWheelPiv; // xyz hub offset, w=1 if wheel
uniform vec2 uWheelSpin;// x: spin, y: steer
out vec3 vWorld;
out vec3 vNrm;
out vec3 vLocal;
out vec2 vMatAo;
void main(){
  vec3 p = aPos;
  vec3 n = aNrm;
  if (uWheelPiv.w > 0.5) {
    float cs = cos(uWheelSpin.x), ss = sin(uWheelSpin.x);
    p.yz = vec2(p.y * cs - p.z * ss, p.y * ss + p.z * cs);
    n.yz = vec2(n.y * cs - n.z * ss, n.y * ss + n.z * cs);
    float ct = cos(uWheelSpin.y), st = sin(uWheelSpin.y);
    p.xz = vec2(p.x * ct + p.z * st, -p.x * st + p.z * ct);
    n.xz = vec2(n.x * ct + n.z * st, -n.x * st + n.z * ct);
    p += uWheelPiv.xyz;
  }
  vLocal = p;
  vWorld = uPos + uRot * p;
  vNrm = normalize(uRot * n);
  vMatAo = aMatAo;
  gl_Position = uViewProj * vec4(vWorld, 1.0);
}
`;

export const CAR_FS = HEAD + COMMON_GLSL + `
in vec3 vWorld;
in vec3 vNrm;
in vec3 vLocal;
in vec2 vMatAo;
uniform vec3 uPaint;
uniform vec3 uPaintAccent;
out vec4 o;

// Material IDs:
// 0: metallic clearcoat body paint
// 1: carbon / matte black trim (splitter, diffuser, wing uprights, vents)
// 2: tinted glass (windshield & side windows)
// 3: rubber tire
// 4: bronze JDM forged alloy rim (TE37 style)
// 5: headlights (HID cool white)
// 6: taillights / brake lights (glowing crimson LEDs)
// 7: JDM yellow fog lights
// 8: titanium exhaust / chrome
// 9: brake rotor (glows red-orange under hard downhill braking!)
void main(){
  vec3 toF = vWorld - uCam;
  float dist = length(toF);
  vec3 V = -toF / max(dist, 0.001);
  vec3 N = normalize(vNrm);
  vec3 R = reflect(-V, N);
  float m = floor(vMatAo.x + 0.5);
  float ao = vMatAo.y;
  float ndl = max(dot(N, uSunDir), 0.0);
  float ndv = sat(dot(N, V));
  float fres = 0.04 + 0.96 * pow(1.0 - ndv, 4.5);

  // Environment reflection (rich sky + mountain horizon + road bounce)
  vec3 env = R.y > -0.02
    ? skyColor(normalize(vec3(R.x, max(R.y, 0.01), R.z)))
    : mix(vec3(0.06, 0.07, 0.08), uSkyHorizon * 0.45, smoothstep(-0.35, 0.0, R.y));
  // Subtle night streetlight streak rolling across hood & roof!
  if (uAtmo.y > 0.2) {
    float streak = pow(max(0.0, sin(vWorld.z * 0.14 + vWorld.x * 0.14)), 14.0);
    env += vec3(1.1, 0.58, 0.18) * streak * uAtmo.y * 0.9;
  }

  vec3 H = normalize(uSunDir + V);
  vec3 amb = mix(vec3(0.14, 0.14, 0.16), uSkyZenith * 0.55 + uSkyHorizon * 0.35, N.y * 0.5 + 0.5) * mix(1.0, 0.32, uAtmo.y);
  // Real-time PCF directional shadow + dappled mountain canopy shadow rolling across the car's clearcoat roof & hood!
  vec2 cShUV = vWorld.xz - uSunDir.xz / max(0.32, uSunDir.y) * 6.5;
  float realCarSh = sampleSunShadow(vWorld, N);
  float carSunVis = realCarSh * mix(1.0, 1.0 - smoothstep(0.30, 0.72, fbm(cShUV * 0.032)) * smoothstep(0.28, 0.76, fbm(cShUV * 0.28 + vec2(1.7, 3.1))) * 0.65, 1.0 - uAtmo.y);
  vec3 col = vec3(0.0);

  if (m < 0.5) {
    // Clearcoat metallic JDM paint (optional two-tone Panda stripe on lower body if accent differs)
    vec3 base = uPaint;
    if (vLocal.y < 0.42 && length(uPaintAccent - uPaint) > 0.05) {
      base = uPaintAccent;
    }
    float metallic = 0.55;
    float specMain = pow(max(dot(N, H), 0.0), 48.0) * 0.9 * carSunVis;
    float specClear = pow(max(dot(N, H), 0.0), 220.0) * 2.4 * carSunVis;
    vec3 diff = base * (amb + uSunCol * ndl * carSunVis * mix(1.05, 0.22, uAtmo.y));
    col = diff * (1.0 - metallic * 0.35) * ao + (base * 0.45 + vec3(0.55)) * env * (0.22 + 0.78 * fres) * ao
        + uSunCol * (specMain * base + specClear) * mix(1.0, 0.25, uAtmo.y);
  } else if (m < 1.5) {
    // Carbon fiber / matte aero trim
    float weave = 0.92 + 0.08 * sin(vLocal.x * 180.0) * sin(vLocal.z * 180.0);
    vec3 base = vec3(0.032, 0.034, 0.038) * weave;
    float spec = pow(max(dot(N, H), 0.0), 32.0) * 0.35;
    col = base * (amb + uSunCol * ndl * carSunVis) * ao + env * fres * 0.28 + uSunCol * spec;
  } else if (m < 2.5) {
    // Dark tinted cockpit glass
    vec3 base = vec3(0.015, 0.022, 0.030);
    float spec = pow(max(dot(N, H), 0.0), 260.0) * 2.8 * carSunVis;
    col = base * amb + env * (0.35 + 0.65 * fres) * 1.15 + uSunCol * spec * mix(1.0, 0.3, uAtmo.y);
  } else if (m < 3.5) {
    // Semi-slick touge tires
    vec3 base = vec3(0.028, 0.028, 0.030);
    col = base * (amb + uSunCol * ndl * 0.7 * carSunVis) * ao + env * fres * 0.06;
  } else if (m < 4.5) {
    // Bronze JDM forged alloy wheels (TE37 look!)
    vec3 base = vec3(0.38, 0.27, 0.14);
    float spec = pow(max(dot(N, H), 0.0), 64.0) * 1.4 * carSunVis;
    col = base * (amb + uSunCol * ndl * carSunVis) * ao + env * base * (0.45 + 0.55 * fres) + uSunCol * spec;
  } else if (m < 5.5) {
    // HID headlights
    col = vec3(0.85, 0.90, 0.96) * (0.6 + 6.5 * uCarLights.x);
  } else if (m < 6.5) {
    // Iconic glowing crimson JDM taillights & brake flare
    float glow = 1.2 + 5.8 * uCarLights.y + 1.8 * uCarLights.x;
    col = vec3(1.15, 0.06, 0.03) * glow;
  } else if (m < 7.5) {
    // JDM yellow fog lights
    col = vec3(1.1, 0.75, 0.08) * (0.5 + 4.5 * uCarLights.x);
  } else if (m < 8.5) {
    // Burnt titanium dual exhaust tips + backfire glow!
    vec3 base = vec3(0.55, 0.58, 0.68);
    col = base * (amb + env * 0.8) + vec3(3.5, 1.2, 0.25) * uCarLights.w;
  } else {
    // Brake rotor (glows cherry red under heavy braking!)
    col = vec3(0.32, 0.33, 0.35) * (amb + env * 0.5) + vec3(2.8, 0.45, 0.05) * uCarLights.y * sat(uCarLights.z / 30.0);
  }

  col = applyHaze(col, -V, dist, vWorld.y);
  o = vec4(col, 1.0);
}
`;

// ======================== COMPACT DEPTH-ONLY SHADOW CASTERS ========================
export const SHADOW_STATIC_VS = HEAD + `
layout(location=0) in vec3 aPos;
uniform mat4 uLightVP;
void main(){ gl_Position = uLightVP * vec4(aPos, 1.0); }
`;

export const SHADOW_INST_VS = HEAD + `
layout(location=0) in vec3 aPos;
layout(location=3) in vec4 iPosYaw;
layout(location=4) in vec4 iScaleCol;
uniform mat4 uLightVP;
void main(){
  float c = cos(iPosYaw.w), s = sin(iPosYaw.w);
  vec3 p = aPos * iScaleCol.xyz;
  vec3 wp = iPosYaw.xyz + vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c);
  gl_Position = uLightVP * vec4(wp, 1.0);
}
`;

export const SHADOW_CAR_VS = HEAD + `
layout(location=0) in vec3 aPos;
uniform mat4 uLightVP;
uniform vec3 uPos;
uniform mat3 uRot;
uniform vec4 uWheelPiv;
void main(){
  vec3 p = uWheelPiv.w > 0.5 ? aPos + uWheelPiv.xyz : aPos;
  gl_Position = uLightVP * vec4(uPos + uRot * p, 1.0);
}
`;

export const SHADOW_FS = HEAD + `
void main(){}
`;

// ======================== TIRE SMOKE & SPARKS PARTICLES ========================
export const FX_VS = HEAD + `
layout(location=0) in vec4 aPosSize; // xyz, size
layout(location=1) in vec4 aColAlpha;// rgb, alpha
uniform mat4 uViewProj;
uniform vec3 uCamR;
uniform vec3 uCamU;
out vec2 vUv;
out vec4 vCol;
void main(){
  vec2 corner = vec2(gl_VertexID == 0 || gl_VertexID == 2 ? -1.0 : 1.0, gl_VertexID < 2 ? -1.0 : 1.0);
  vec3 wp = aPosSize.xyz + (uCamR * corner.x + uCamU * corner.y) * aPosSize.w;
  vUv = corner;
  vCol = aColAlpha;
  gl_Position = uViewProj * vec4(wp, 1.0);
}
`;

export const FX_FS = HEAD + `
in vec2 vUv;
in vec4 vCol;
out vec4 o;
void main(){
  float r2 = dot(vUv, vUv);
  if (r2 > 1.0) discard;
  float a = (1.0 - r2) * (1.0 - r2) * vCol.a;
  o = vec4(vCol.rgb * a, a);
}
`;

// ======================== HDR POST-PROCESSING (LOW-SUN OPTICS: BLOOM + SUN VEIL + ANAMORPHIC STREAK + ACES + FILM GRAIN) ========================
export const FS_VS = HEAD + `
out vec2 vUv;
void main(){
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`;

export const BLOOM_DOWN_FS = HEAD + `
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uTexel;
uniform float uFirst;
out vec4 o;
void main(){
  vec3 a = texture(uTex, vUv + uTexel * vec2(-1.0, -1.0)).rgb;
  vec3 b = texture(uTex, vUv + uTexel * vec2( 1.0, -1.0)).rgb;
  vec3 c = texture(uTex, vUv + uTexel * vec2(-1.0,  1.0)).rgb;
  vec3 d = texture(uTex, vUv + uTexel * vec2( 1.0,  1.0)).rgb;
  vec3 s;
  if (uFirst > 0.5) {
    // Karis-weighted average prevents bright specular fireflies
    float wa = 1.0 / (1.0 + max(a.r, max(a.g, a.b)));
    float wb = 1.0 / (1.0 + max(b.r, max(b.g, b.b)));
    float wc = 1.0 / (1.0 + max(c.r, max(c.g, c.b)));
    float wd = 1.0 / (1.0 + max(d.r, max(d.g, d.b)));
    s = (a * wa + b * wb + c * wc + d * wd) / (wa + wb + wc + wd);
    float l = max(s.r, max(s.g, s.b));
    s *= smoothstep(1.05, 3.2, l);
  } else {
    s = (a + b + c + d) * 0.25;
  }
  o = vec4(min(s, vec3(24.0)), 1.0);
}
`;

export const POST_FS = HEAD + `
in vec2 vUv;
uniform sampler2D uScene;
uniform sampler2D uBloom1;
uniform sampler2D uBloom2;
uniform float uExposure;
uniform float uBloomK;
uniform float uSpeedBlur;
uniform vec3 uGrade;      // x: saturation, y: contrast, z: warmShift
uniform vec4 uSunScreen;  // xy: screen UV of sun, z: facing (0..1), w: veil intensity
uniform vec3 uSunVeilCol; // sun veil / streak tint
uniform float uTime;
out vec4 o;

vec3 aces(vec3 x){
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

void main(){
  vec2 uv = vUv;
  vec3 col = texture(uScene, uv).rgb;

  // Radial touge speed blur near screen edges at high speed
  if (uSpeedBlur > 0.002) {
    vec2 dir = uv - vec2(0.5, 0.52);
    float edge = smoothstep(0.18, 0.72, length(dir));
    vec2 stepUV = dir * uSpeedBlur * edge;
    vec3 acc = col;
    for (int i = 1; i <= 3; i++) {
      acc += texture(uScene, uv - stepUV * (float(i) * 0.32)).rgb;
    }
    col = acc * 0.25;
  }

  // Multi-scale Bloom + subtle film halation + Low-Sun style horizontal anamorphic lens streak!
  vec3 b1 = texture(uBloom1, uv).rgb;
  vec3 b2 = texture(uBloom2, uv).rgb;
  vec3 blm = b1 * 0.65 + b2 * 0.85;
  vec3 streak = (
    texture(uBloom2, uv + vec2(-0.045, 0.0)).rgb * 0.18 +
    texture(uBloom2, uv + vec2(-0.022, 0.0)).rgb * 0.32 +
    texture(uBloom2, uv + vec2( 0.022, 0.0)).rgb * 0.32 +
    texture(uBloom2, uv + vec2( 0.045, 0.0)).rgb * 0.18
  );
  col += blm * uBloomK;
  col += blm * vec3(1.0, 0.28, 0.12) * uBloomK * 0.22;
  col += min(streak, vec3(3.5)) * uSunVeilCol * uBloomK * 0.16;

  // Low-Sun Atmospheric Sun Veil (soft wide optical lens glare when facing the sun!)
  if (uSunScreen.z > 0.01 && uSunScreen.w > 0.001) {
    vec2 sd = (uv - uSunScreen.xy) * vec2(1.0, 0.75);
    float d2 = dot(sd, sd);
    float veilWide = exp(-d2 * 2.2) * 0.065 + exp(-d2 * 14.0) * 0.14;
    col += uSunVeilCol * veilWide * uSunScreen.z * uSunScreen.w;
  }

  // Exposure + White Balance + ACES Filmic Tone Mapping
  col *= uExposure;
  col *= vec3(1.0 + uGrade.z * 0.10, 1.0, 1.0 - uGrade.z * 0.12);
  col = aces(col);
  col = pow(col, vec3(1.0 / 2.2));

  // Saturation + Film S-curve + Lifted cinematic blacks + Vignette + Subtle 35mm Film Grain
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(lum), col, uGrade.x);
  col = mix(col, col * col * (3.0 - 2.0 * col), uGrade.y);
  col = col * 0.985 + vec3(0.012, 0.013, 0.016);
  vec2 vig = (uv - 0.5) * vec2(1.4, 1.0);
  col *= 1.0 - 0.20 * smoothstep(0.28, 1.15, dot(vig, vig));
  // Ultra-fine film grain breaks up smooth 8-bit sky/haze banding like camera footage!
  float grain = fract(sin(dot(uv * vec2(913.7, 731.3) + fract(uTime * 17.3), vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
  col += grain * 0.014;

  o = vec4(col, 1.0);
}
`;

// ======================== TAIWAN HIGHWAY SIGNBOARD ATLAS (RETRO-REFLECTIVE WARNING & DISTANCE SIGNS) ========================
export const SIGN_VS = HEAD + `
layout(location=0) in vec3 aPos;
layout(location=1) in vec2 aUv;
layout(location=2) in vec4 aInstPosYaw; // xyz = world pos at sign base, w = yaw (front normal = sin(yaw), 0, cos(yaw))
layout(location=3) in vec4 aInstMeta;   // xy = width/height (m), zw = tileCol, tileRow (in 8x8 atlas)
uniform mat4 uViewProj;
out vec3 vWorld;
out vec3 vNrm;
out vec2 vUv;
void main(){
  float c = cos(aInstPosYaw.w), s = sin(aInstPosYaw.w);
  vec3 lp = vec3(aPos.x * aInstMeta.x, aPos.y * aInstMeta.y, aPos.z);
  vec3 wp = aInstPosYaw.xyz + vec3(lp.x * c + lp.z * s, lp.y, -lp.x * s + lp.z * c);
  vWorld = wp;
  vNrm = normalize(vec3(s, 0.0, c));
  vUv = (mix(vec2(0.006), vec2(0.994), aUv) + aInstMeta.zw) * vec2(0.125, 0.125);
  gl_Position = uViewProj * vec4(wp, 1.0);
}
`;

export const DECAL_VS = HEAD + `
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNrm;
layout(location=2) in vec2 aUv;
uniform mat4 uViewProj;
out vec3 vWorld;
out vec3 vNrm;
out vec2 vUv;
void main(){
  vWorld = aPos;
  vNrm = aNrm;
  vUv = aUv;
  gl_Position = uViewProj * vec4(aPos, 1.0);
}
`;

export const SIGN_FS = HEAD + COMMON_GLSL + `
uniform sampler2D uSignTex;
in vec3 vWorld;
in vec3 vNrm;
in vec2 vUv;
out vec4 o;
void main(){
  vec4 tex = texture(uSignTex, vUv);
  if (tex.a < 0.28) discard;
  vec3 toF = vWorld - uCam;
  float dist = length(toF);
  vec3 rd = toF / max(dist, 0.001);
  vec3 N = gl_FrontFacing ? normalize(vNrm) : -normalize(vNrm);
  // Real brushed-aluminum back plate when viewed from behind!
  vec3 baseCol = gl_FrontFacing ? pow(max(tex.rgb, vec3(0.01)), vec3(1.85)) : vec3(0.24, 0.26, 0.28);
  float ndl = max(dot(N, uSunDir), 0.0);
  vec3 amb = mix(vec3(0.28, 0.30, 0.32), uSkyHorizon * 0.55 + uSkyZenith * 0.35, 0.5) * mix(1.0, 0.34, uAtmo.y);
  // Retro-reflective 3M highway sheeting: glows crisply at night without HDR-blooming sign text into white!
  vec3 hlRaw = carHeadlights(vWorld, N) * (gl_FrontFacing ? 0.90 : 0.22);
  vec3 hl = hlRaw / (vec3(1.0) + hlRaw * 1.10);
  vec3 lightSum = min(amb + uSunCol * ndl * mix(0.86, 0.16, uAtmo.y) + hl, vec3(1.12));
  vec3 col = baseCol * lightSum;
  // Crisp daytime legibility boost on front face (stays legible even in sunrise backlight)
  if (gl_FrontFacing) col += baseCol * mix(0.14, 0.05, uAtmo.y);
  col = applyHaze(col, rd, dist, vWorld.y);
  o = vec4(col, 1.0);
}
`;

export const DECAL_FS = HEAD + COMMON_GLSL + `
uniform sampler2D uSignTex;
in vec3 vWorld;
in vec3 vNrm;
in vec2 vUv;
out vec4 o;
void main(){
  vec4 tex = texture(uSignTex, vUv);
  if (tex.a < 0.25) discard;
  vec3 toF = vWorld - uCam;
  float dist = length(toF);
  vec3 rd = toF / max(dist, 0.001);
  vec3 N = normalize(vNrm);
  // Subtle weathered asphalt aggregate grain through thermoplastic white/yellow road paint
  float wear = 0.84 + 0.16 * vnoise(vWorld.xz * 7.5);
  vec3 baseCol = pow(max(tex.rgb, vec3(0.02)), vec3(1.75)) * wear;
  float ndl = max(dot(N, uSunDir), 0.0);
  float sh = sampleSunShadow(vWorld, N);
  vec3 amb = mix(vec3(0.28, 0.30, 0.33), uSkyHorizon * 0.52 + uSkyZenith * 0.36, 0.6) * mix(1.0, 0.26, uAtmo.y);
  vec3 hlRaw = carHeadlights(vWorld, N) * 1.15;
  vec3 hl = hlRaw / (vec3(1.0) + hlRaw * 0.95);
  vec3 lightSum = min(amb + uSunCol * ndl * sh * mix(0.90, 0.18, uAtmo.y) + hl, vec3(1.18));
  vec3 col = baseCol * lightSum + baseCol * mix(0.10, 0.03, uAtmo.y);
  col = applyHaze(col, rd, dist, vWorld.y);
  o = vec4(col, 1.0);
}
`;

// ======================== TRUE 3D FIRST-PERSON COCKPIT SHADER (GR86-GRADE PBR LIGHTING + LIVE CLUSTER + LIVE MIRROR) ========================
export const COCKPIT_VS = HEAD + `
layout(location=0) in vec3 aPos;  // cockpit local meters: +X right, +Y up, +Z forward (toward windshield!)
layout(location=1) in vec3 aNrm;
layout(location=2) in vec4 aCol;  // rgb = base albedo, a = baked cabin ambient occlusion (0.15..1.0)
layout(location=3) in vec4 aMeta; // xy = UV (for cluster/mirror), z = matId (0=leather,1=alcantara/glove,2=metal,3=glass/screen,4=bodyPaint,5=cluster,6=mirror), w = glow
uniform mat4 uViewProj;
uniform vec3 uCamPos;   // eye world pos
uniform vec3 uFwd;      // cabin forward basis (world)
uniform vec3 uRight;    // cabin right basis (world)
uniform vec3 uUp;       // cabin up basis (world)
uniform vec3 uPivot;    // local pivot for rotating wheel / moving shifter
uniform vec3 uOffset;   // local translation offset (e.g. shift throw / cabin G-force bob / seat position)
uniform vec4 uRot;      // x: roll around Z (steering wheel!), y: pitch around X, z: yaw around Y, w: unused
uniform float uMirrorX; // +1.0 = LHD (左駕), -1.0 = RHD (右駕)
out vec3 vWorld;
out vec3 vLocal;
out vec3 vNrm;
out vec4 vCol;
out vec4 vMeta;

vec3 rotLocal(vec3 p, vec3 r) {
  // Steering roll around Z, then pitch around X, then yaw around Y
  float cz = cos(r.x), sz = sin(r.x);
  p = vec3(p.x * cz - p.y * sz, p.x * sz + p.y * cz, p.z);
  float cx = cos(r.y), sx = sin(r.y);
  p = vec3(p.x, p.y * cx - p.z * sx, p.y * sx + p.z * cx);
  float cy = cos(r.z), sy = sin(r.z);
  p = vec3(p.x * cy + p.z * sy, p.y, -p.x * sy + p.z * cy);
  return p;
}

void main(){
  vec3 lp = rotLocal(aPos - uPivot, uRot.xyz) + uPivot;
  vec3 ln = normalize(rotLocal(aNrm, uRot.xyz));
  lp.x *= uMirrorX;
  ln.x *= uMirrorX;
  lp += uOffset;
  vec3 wp = uCamPos + uRight * lp.x + uUp * lp.y + uFwd * lp.z;
  vec3 wn = normalize(uRight * ln.x + uUp * ln.y + uFwd * ln.z);
  vWorld = wp;
  vLocal = lp;
  vNrm = wn;
  vCol = aCol;
  vMeta = aMeta;
  gl_Position = uViewProj * vec4(wp, 1.0);
}
`;

export const COCKPIT_FS = HEAD + COMMON_GLSL + `
uniform sampler2D uClusterTex;
uniform sampler2D uMirrorTex;
uniform vec3 uPaintMain;
uniform vec3 uFwd;
uniform vec3 uRight;
uniform vec3 uUp;
uniform float uCabinOpen; // 0 = enclosed car/truck cabin (roof shadow), 1 = open motorcycle/scooter
uniform float uMirrorX;   // +1.0 = LHD, -1.0 = RHD
uniform vec4 uMirAdj;     // xy = physical Left mirror (pan, tilt), zw = physical Right mirror (pan, tilt)
in vec3 vWorld;
in vec3 vLocal;
in vec3 vNrm;
in vec4 vCol;
in vec4 vMeta;
out vec4 o;

void main(){
  vec3 V = normalize(uCam - vWorld);
  vec3 N = normalize(vNrm);
  float matId = vMeta.z;
  float ao = vCol.a;

  // 1) Live Digital Instrument Cluster (always upright left-to-right in both LHD & RHD!)
  if (matId > 4.5 && matId < 5.5) {
    vec2 cuv = (uMirrorX < 0.0) ? vec2(1.0 - vMeta.x, vMeta.y) : vMeta.xy;
    vec4 ct = texture(uClusterTex, cuv);
    vec3 screenCol = pow(max(ct.rgb, vec3(0.005)), vec3(1.65)) * mix(1.35, 1.05, uAtmo.y);
    float fres = pow(1.0 - max(dot(N, V), 0.0), 4.0);
    screenCol += (uSkyHorizon * 0.14 + vec3(0.04)) * fres * (1.0 - uAtmo.y * 0.7);
    o = vec4(screenCol, 1.0);
    return;
  }

  // 2) Live Rearview & Adjustable Left/Right Side Mirror Glass (6=center, 7=driver-side, 8=passenger-side)
  if (matId > 5.5) {
    float mx = (uMirrorX < 0.0) ? vMeta.x : (1.0 - vMeta.x);
    vec2 muv = vec2(mx, 1.0 - vMeta.y);
    bool isPhysLeft  = (uMirrorX > 0.0) ? (matId > 6.5 && matId < 7.5) : (matId > 7.5);
    bool isPhysRight = (uMirrorX > 0.0) ? (matId > 7.5) : (matId > 6.5 && matId < 7.5);
    if (isPhysLeft)  muv += vec2(-uMirAdj.x * 0.015, uMirAdj.y * 0.014);
    if (isPhysRight) muv += vec2(-uMirAdj.z * 0.015, uMirAdj.w * 0.014);
    vec3 mt = texture(uMirrorTex, clamp(muv, vec2(0.01), vec2(0.99))).rgb;
    float edge = smoothstep(0.0, 0.07, vMeta.x) * smoothstep(1.0, 0.93, vMeta.x) *
                 smoothstep(0.0, 0.10, vMeta.y) * smoothstep(1.0, 0.90, vMeta.y);
    vec3 col = mt * vec3(0.92, 0.96, 1.0) * (0.72 + 0.28 * edge);
    o = vec4(col, 1.0);
    return;
  }

  // Procedural fine automotive leather / soft-touch plastic micro-grain normal!
  if (matId < 1.5) {
    float g1 = vnoise(vLocal.xz * 155.0 + vLocal.y * 95.0);
    float g2 = vnoise(vLocal.xy * 155.0 - vLocal.z * 95.0);
    float grainAmt = matId < 0.5 ? 0.075 : 0.045;
    N = normalize(N + (uRight * (g1 - 0.5) + uUp * (g2 - 0.5)) * grainAmt);
  }

  vec3 baseCol = (matId > 3.5 && matId < 4.5) ? uPaintMain : vCol.rgb;
  // Subtle leather grain tonal variation so dark dash surfaces look tactile, never flat grey
  if (matId < 0.5) {
    float gr = vnoise(vLocal.xz * 120.0 + vLocal.y * 80.0);
    baseCol *= (0.90 + 0.20 * gr);
  }

  // Material roughness & specular response
  float rough = 0.78;
  float metallic = 0.0;
  float specScale = 0.35;
  if (matId > 0.5 && matId < 1.5) { rough = 0.86; specScale = 0.20; }       // Alcantara & racing glove fabric
  else if (matId > 1.5 && matId < 2.5) { rough = 0.26; metallic = 0.82; specScale = 1.15; } // Satin silver / chrome trim
  else if (matId > 2.5 && matId < 3.5) { rough = 0.14; specScale = 1.25; }  // Infotainment glass / piano black bezel
  else if (matId > 3.5 && matId < 4.5) { rough = 0.16; metallic = 0.35; specScale = 1.30; } // Exterior hood & side-mirror paint!

  // Dynamic Windshield & Side-Window Sunlight Sweep!
  // Project world sun direction into cabin-local coordinates so sunlight genuinely sweeps across the dashboard on corners!
  vec3 sunLoc = vec3(dot(uSunDir, uRight), dot(uSunDir, uUp), dot(uSunDir, uFwd));
  float sunThroughGlass = 1.0;
  if (uCabinOpen < 0.5) {
    // Upper dashboard & hood receive direct sunlight through windshield (+Z) and side windows (±X);
    // deep footwell & lower console stay in rich cabin shadow just like real GR86 POV!
    float windWin = smoothstep(-0.32, 0.08, vLocal.y + max(0.0, vLocal.z - 0.35) * 0.42);
    float sideBeam = smoothstep(-0.38, 0.15, vLocal.y + vLocal.x * sign(sunLoc.x + 0.001) * 0.55);
    float frontSun = smoothstep(-0.25, 0.35, sunLoc.z);
    float sideSun  = smoothstep(0.15, 0.75, abs(sunLoc.x));
    // Crisp diagonal sun patch sweeping across dashboard top & passenger trim!
    float dashSun = max(windWin * (0.45 + 0.55 * frontSun), sideBeam * sideSun * 0.92);
    // Hood & side mirror outside windshield get full sun
    float outsideMask = smoothstep(0.76, 0.92, vLocal.z) + smoothstep(0.95, 1.12, abs(vLocal.x));
    sunThroughGlass = clamp(max(dashSun, outsideMask), 0.10, 1.0);
  }

  float ndl = max(dot(N, uSunDir), 0.0);
  float ndv = max(dot(N, V), 0.001);
  vec3 H = normalize(uSunDir + V);
  float ndh = max(dot(N, H), 0.0);
  float specPow = mix(110.0, 10.0, rough * rough);
  float spec = pow(ndh, specPow) * specScale * (0.18 + 0.82 * (1.0 - rough));
  float fres = pow(1.0 - ndv, 4.0);

  // Sky-dome bounce lighting entering through windshield & side glass
  float skyExpose = mix(0.28 + 0.72 * smoothstep(-0.35, 0.15, vLocal.y), 1.0, uCabinOpen);
  vec3 ambSky = mix(vec3(0.08, 0.09, 0.11), uSkyHorizon * 0.55 + uSkyZenith * 0.38, N.y * 0.5 + 0.5);
  vec3 amb = ambSky * skyExpose * ao * mix(0.95, 0.24, uAtmo.y);

  // Subtle warm gauge/infotainment cabin bounce light at night!
  vec3 dashNightGlow = vec3(0.06, 0.10, 0.16) * smoothstep(0.9, 0.15, length(vLocal - vec3(0.16, -0.10, 0.55))) * uAtmo.y;

  vec3 diffCol = baseCol * (1.0 - metallic * 0.75);
  vec3 specCol = mix(vec3(1.0), baseCol * 1.4 + 0.2, metallic);
  vec3 sunLit = uSunCol * ndl * sunThroughGlass * mix(0.95, 0.14, uAtmo.y);

  // Glossy screen / paint sky reflection
  vec3 envRefl = mix(uSkyHorizon * 0.45, uSkyZenith * 0.65, clamp(reflect(-V, N).y * 0.6 + 0.4, 0.0, 1.0));
  envRefl *= mix(1.0, 0.22, uAtmo.y) * (1.0 - rough) * (0.20 + 0.80 * fres) * sunThroughGlass;

  vec3 col = diffCol * (amb + sunLit + dashNightGlow)
           + specCol * (uSunCol * spec * sunThroughGlass * mix(1.0, 0.18, uAtmo.y) + envRefl * (0.35 + 0.65 * metallic));

  // Emissive accents (climate control LED rings, push-start button glow, infotainment subtle backlight!)
  if (vMeta.w > 0.01) {
    col += baseCol * vMeta.w * mix(0.55, 1.45, uAtmo.y);
  }
  o = vec4(col, 1.0);
}
`;


