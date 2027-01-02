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
uniform highp samplerCube uEnv;
uniform float uEnvOn;

float sat(float x){ return clamp(x, 0.0, 1.0); }
float hash21(vec2 p){
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec3 hash32(vec2 p){
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yxz + 33.33);
  return fract((p3.xxy + p3.yzz) * p3.zyx);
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

// Low-Sun style soft highlight rolloff & live mipmapped environment cubemap sampler
vec3 doux(vec3 e, float k){ return e / (1.0 + k * max(e.r, max(e.g, e.b))); }
vec3 envSample(vec3 R, float lod){
  if (uEnvOn > 0.5) {
    return textureLod(uEnv, R, lod).rgb;
  }
  vec3 ground = mix(vec3(0.045, 0.048, 0.052), uSkyHorizon * 0.42, smoothstep(-0.30, 0.02, R.y));
  return R.y > -0.01 ? skyColor(normalize(vec3(R.x, max(R.y, 0.005), R.z))) : ground;
}

// Low-Sun style refractive rainwater beads on car paint & glass in wet weather (anti-aliased for clean silhouette!)
vec3 waterBeads(vec3 col, vec3 p, vec3 n, vec3 sky, vec3 light, float finish, float gPx){
  float wet = smoothstep(0.12, 0.45, uAtmo.z);
  if (wet < 0.02 || gPx > 0.010 || finish < 0.04) return col;
  vec2 uv = abs(n.x) > 0.56 ? p.zy : (abs(n.y) > 0.68 ? p.xz : p.xy);
  vec2 cell = uv * 34.0;
  vec3 h = hash32(floor(cell));
  vec2 q = (fract(cell) - 0.5) - 0.48 * (h.xy - 0.5);
  q.y *= 0.84 + 0.16 * abs(n.y);
  float radius = (0.075 + 0.095 * h.z) * (0.75 + 0.30 * wet);
  float aa = max(0.026, gPx * 24.0);
  float dist = length(q);
  float mask = (1.0 - smoothstep(radius - aa, radius + aa, dist)) * smoothstep(0.36 - 0.10 * wet, 0.68, h.z);
  mask *= finish * wet * (1.0 - smoothstep(0.0025, 0.010, gPx));
  float edge = smoothstep(0.45 * radius, radius + aa, dist);
  float spot = 1.0 - smoothstep(0.024, 0.068 + aa, length(q + radius * vec2(0.30, 0.48)));
  vec3 glint = min(sky, vec3(0.55)) * 0.28 + light * 0.22 + vec3(0.03, 0.04, 0.05);
  return col * (1.0 - mask * (0.08 + 0.26 * edge)) + glint * mask * (spot * 0.72 + 0.20 * edge);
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

  // Phase 1 (1:1 Corridor Cut-Slope): Triplanar Fractured Taiwan Slate/Sandstone Rock Cliff + Damp Moss Ledges!
  // Eliminates smooth plastic-grey steep slopes with crisp horizontal/tilted strata, dark crevices & faceted rock normals!
  if (slope > 0.16 && dist < 480.0) {
    float cliffMask = smoothstep(0.16, 0.42, slope) * (1.0 - smoothstep(320.0, 480.0, dist)) * (1.0 - nlscWater);
    float sCoord = vWorld.x * 0.707 + vWorld.z * 0.707;
    float strataWarp = fbm(vec2(sCoord * 0.09, vWorld.y * 0.14)) * 2.8;
    float strata = fbm(vec2(sCoord * 0.16, (vWorld.y + strataWarp) * 0.85));
    float crag = fbm(vec2(sCoord * 0.52, vWorld.y * 0.78));
    float grit = vnoise(vec2(sCoord * 2.4, vWorld.y * 3.1));
    // Vertical fracture seams & dark rock crevices
    float crackH = 1.0 - smoothstep(0.0, 0.11, abs(fract((vWorld.y + strataWarp * 0.45) * 0.55) - 0.5));
    float crackV = 1.0 - smoothstep(0.0, 0.09, abs(fbm(vec2(sCoord * 0.38, vWorld.y * 0.22)) - 0.5));
    float crevice = sat(crackH * 0.75 + crackV * 0.85);
    // Authentic Taiwan Beiyi dark grey-slate + warm iron-ochre sandstone + wet rain-drip streaks
    vec3 slateCol = mix(vec3(0.095, 0.102, 0.105), vec3(0.185, 0.175, 0.155), strata);
    slateCol = mix(slateCol, vec3(0.24, 0.17, 0.10), smoothstep(0.54, 0.82, crag) * 0.52);
    slateCol *= (0.72 + 0.44 * grit) * (1.0 - crevice * 0.58);
    // Damp seepage vertical streaks + lush emerald moss/fern ledges clinging to upper rock shelves
    float dripStreak = smoothstep(0.46, 0.72, vnoise(vec2(sCoord * 0.75, vWorld.y * 0.06))) * (0.28 + uAtmo.z * 0.28);
    slateCol *= (1.0 - dripStreak);
    float mossPatch = smoothstep(0.44, 0.76, fbm(vec2(sCoord * 0.24 + 5.1, vWorld.y * 0.32)))
                    * smoothstep(0.22, 0.72, N.y + 0.25 * crag);
    vec3 mossCol = mix(vec3(0.032, 0.072, 0.024), vec3(0.068, 0.118, 0.038), grit);
    vec3 cliffCol = mix(slateCol, mossCol, mossPatch * 0.74);
    albedo = mix(albedo, cliffCol, cliffMask * 0.92);
    // Faceted rock normal perturbation so sunlight catches crags & ledges cleanly!
    vec3 rockBump = vec3((crag - 0.5) * 0.55 + (grit - 0.5) * 0.22, (strata - 0.5) * 0.42 - crevice * 0.35, (grit - 0.5) * 0.45);
    N = normalize(mix(N, normalize(N + rockBump), cliffMask * 0.72));
  }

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
uniform sampler2D uRoadMirror;
uniform mat4 uRoadMirVP;
uniform float uHasRoadMir;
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
  float roadPuddle = 0.0;
  vec3 emissive = vec3(0.0);

  if (stype < 0.5) {
    // --- Taiwan mountain asphalt (Strada surface.js multi-scale aggregate, wheel-track polish & sandy shoulder!) ---
    float g1 = vnoise(vec2(d * 5.2, s * 1.8));
    float g2 = vnoise(vec2(d * 24.0, s * 14.0));
    float g3 = vnoise(vec2(d * 68.0, s * 42.0));
    float patchN = smoothstep(0.62, 0.74, fbm(vec2(d * 0.22, s * 0.055)));
    // Dual lane tire-wear polish tracks (centers at d = -2.0m and +2.0m)
    float trackL = exp(-pow((abs(d + 2.0) - 0.78) * 2.4, 2.0));
    float trackR = exp(-pow((abs(d - 2.0) - 0.78) * 2.4, 2.0));
    float wear = sat(trackL + trackR);

    albedo = vec3(0.056, 0.059, 0.064) * (0.80 + 0.30 * g2 + 0.12 * g3) * (0.88 + 0.18 * g1);
    albedo = mix(albedo, vec3(0.038, 0.041, 0.046), patchN * 0.48);
    albedo *= 1.0 - wear * 0.16;
    // Roadside sandy gutter grit & leaf-litter contact darkening along both shoulders!
    float shoulderSand = smoothstep(3.55, 4.35, abs(d) + (g1 - 0.5) * 0.28);
    albedo = mix(albedo, vec3(0.072, 0.066, 0.054), shoulderSand * 0.38);
    float edgeGrime = smoothstep(3.45, 4.35, abs(d)) * (0.55 + 0.45 * g1);
    albedo = mix(albedo, vec3(0.034, 0.036, 0.032), edgeGrime * 0.52);
    rough = mix(0.76, 0.44, wear);
    // Asphalt aggregate pebble micro-bump normal so highlights sparkle realistically!
    float wet = uAtmo.z;
    // Standing puddles pool naturally inside wheel ruts & roadside gutters ONLY on genuinely wet/rainy roads (wet > 0.48)!
    float rutPool = sat(wear * 0.40 + smoothstep(3.15, 4.15, abs(d)) * 0.34);
    float puddleNoise = fbm(vec2(d * 0.36, s * 0.085)) * 0.72 + vnoise(vec2(d * 0.9, s * 0.22)) * 0.28 + rutPool * 0.22;
    float puddle = smoothstep(0.66 - wet * 0.14, 0.80 - wet * 0.10, puddleNoise) * smoothstep(0.48, 0.88, wet);
    roadPuddle = puddle;
    float dampRing = smoothstep(0.50 - wet * 0.12, 0.66 - wet * 0.12, puddleNoise) * (1.0 - puddle) * smoothstep(0.35, 0.80, wet);

    if (dist < 75.0) {
      float bf = (1.0 - dist / 75.0) * (1.0 - puddle * 0.90) * (1.0 - wet * 0.35);
      float bx = vnoise(vec2((d + 0.06) * 18.0, s * 11.0)) - vnoise(vec2((d - 0.06) * 18.0, s * 11.0));
      float bz = vnoise(vec2(d * 18.0, (s + 0.06) * 11.0)) - vnoise(vec2(d * 18.0, (s - 0.06) * 11.0));
      N = normalize(N + vec3(bx, 0.0, bz) * 0.18 * bf);
    }

    // Animated raindrop impact ripples expanding across standing puddles during rain!
    if (puddle > 0.04 && wet > 0.94 && dist < 48.0) {
      float ripFade = (1.0 - smoothstep(18.0, 48.0, dist)) * puddle;
      vec2 ripG = vec2(0.0);
      for (int k = 0; k < 2; k++) {
        float sc = k == 0 ? 1.65 : 2.90;
        vec2 rp = vec2(d, s) * sc + vec2(float(k) * 7.3, float(k) * 11.1);
        vec2 cell = floor(rp);
        vec3 h = hash32(cell + float(k) * 19.0);
        float cyc = fract(uAtmo.w * (1.45 + h.z * 0.9) + h.x * 6.28);
        vec2 q = fract(rp) - 0.5 - (h.xy - 0.5) * 0.48;
        float r = length(q);
        float ring = sin((r - cyc * 0.44) * 38.0) * exp(-abs(r - cyc * 0.44) * 16.0) * (1.0 - cyc) * step(0.32, h.z);
        ripG += (q / max(r, 0.015)) * ring;
      }
      N = normalize(N + vec3(ripG.x, 0.0, ripG.y) * 0.095 * ripFade);
    }

    // Physically darkened wet asphalt + calm mirror-like puddles
    rough = mix(rough, 0.28, wet * 0.65);
    rough = mix(rough, 0.055, puddle);
    albedo *= (1.0 - wet * 0.30) * (1.0 - dampRing * 0.22) * (1.0 - puddle * 0.36);
    specK = mix(0.04 + wet * 0.16, 0.62, puddle);

    // Authentic Taiwan Beiyi Highway Road Markings (Strada fwidth anti-aliased chipped thermoplastic paint!)
    float px = max(0.008, max(fwidth(d) * 0.65, dist * 0.0018));
    float curvSigned = vUv.z;
    float chipGrain = (g2 - 0.5) * 0.014;
    // 1) Vivid warm amber double solid yellow centerline (雙黃線)
    float isDoubleYellow = smoothstep(0.0025, 0.007, curv);
    float yLeft  = 1.0 - smoothstep(0.058 - px, 0.058 + px, abs(d + 0.115 + chipGrain));
    float yRight = 1.0 - smoothstep(0.058 - px, 0.058 + px, abs(d - 0.115 + chipGrain));
    float yDash  = (1.0 - smoothstep(0.065 - px, 0.065 + px, abs(d + chipGrain))) * step(0.45, fract(s * 0.10));
    float yellowMask = mix(yDash, sat(yLeft + yRight), max(isDoubleYellow, 0.90));
    // 2) Road edge line at ±3.95m: RED no-parking line near Shipei County Line (s < 720m), clean SOLID WHITE on Nine Bends!
    float edgeLine = 1.0 - smoothstep(0.075 - px, 0.075 + px, abs(abs(d) - 3.95 + chipGrain));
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

    // Micro-chipped thermoplastic paint wear (aggregate peeks slightly through paint!)
    float paintScrub = smoothstep(0.14, 0.34, g2 * 0.65 + g1 * 0.35);
    float paintWear = (0.74 + 0.26 * g1) * (1.0 - puddle * 0.25) * (0.85 + 0.15 * paintScrub);
    // Widened OSM pullout / viewpoint / parking apron paving (abs(d) > 4.45m) with crisp parking bay lines!
    if (abs(d) > 4.45) {
      float apronMix = smoothstep(4.45, 4.95, abs(d));
      albedo = mix(albedo, vec3(0.088, 0.090, 0.092) * (0.84 + 0.24 * g2), apronMix * 0.68);
      float bayBar = (1.0 - smoothstep(0.04, 0.09, abs(fract(s / 5.2) - 0.5) * 5.2))
                   * smoothstep(4.85, 5.15, abs(d)) * (1.0 - smoothstep(7.4, 7.9, abs(d)));
      albedo = mix(albedo, vec3(0.78, 0.78, 0.76) * paintWear, bayBar * 0.72 * paintScrub);
    }
    albedo = mix(albedo, vec3(0.86, 0.58, 0.04) * paintWear, yellowMask * 0.94 * paintScrub);
    vec3 edgeCol = mix(vec3(0.80, 0.80, 0.78), vec3(0.68, 0.14, 0.12), isShipeiRed);
    albedo = mix(albedo, edgeCol * paintWear, edgeLine * 0.90 * paintScrub);
    albedo = mix(albedo, vec3(0.80, 0.80, 0.78) * paintWear, sat(hairpinHatch + rumble) * 0.88 * paintScrub);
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
    concrete *= (1.0 - gutterSeam * 0.38) * (1.0 - uAtmo.z * 0.30);
    float grate = step(4.62, abs(d)) * step(abs(d), 4.82) * step(0.86, fract(s * 0.25));
    albedo = mix(concrete, vec3(0.04, 0.04, 0.05), grate * 0.85);
    rough = mix(0.90, 0.38, uAtmo.z);
    specK = mix(0.05, 0.24, uAtmo.z);
  } else if (stype < 2.5) {
    // --- Authentic Taiwan Shotcrete Grid Retaining Wall (格框擋土牆 + 排水孔 + 水痕青苔) ---
    float wNoise = fbm(vec2(s * 0.18, vWorld.y * 0.42));
    vec2 cell = fract(vec2(s * 0.35, vWorld.y * 0.55));
    float frameX = 1.0 - smoothstep(0.0, 0.11, min(cell.x, 1.0 - cell.x));
    float frameY = 1.0 - smoothstep(0.0, 0.13, min(cell.y, 1.0 - cell.y));
    float gridBeam = max(frameX, frameY);
    float weepHole = 1.0 - smoothstep(0.04, 0.085, length(cell - vec2(0.5, 0.25)));
    float waterStreak = smoothstep(0.38, 0.56, vnoise(vec2(s * 1.4, vWorld.y * 0.12))) * (0.42 + uAtmo.z * 0.25);
    float moss = smoothstep(0.42, 0.70, wNoise);
    vec3 shotcrete = mix(vec3(0.15, 0.15, 0.14), vec3(0.22, 0.21, 0.19), gridBeam);
    shotcrete = mix(shotcrete, vec3(0.06, 0.095, 0.045), moss * 0.78);
    shotcrete *= (1.0 - waterStreak) * (1.0 - weepHole * 0.82) * (1.0 - uAtmo.z * 0.24);
    albedo = shotcrete;
    rough = mix(0.95, 0.52, uAtmo.z);
  } else if (stype < 3.5) {
    // --- Galvanized Steel W-Beam Guardrail (山谷側鍍鋅鋼板護欄 + 紅白反光導標!) ---
    float rib = 0.5 + 0.5 * sin((vWorld.y) * 28.0);
    float grime = fbm(vec2(s * 0.4, vWorld.y * 2.0));
    albedo = vec3(0.38, 0.40, 0.42) * (0.80 + 0.18 * rib) * (0.85 + 0.22 * grime);
    rough = mix(0.42, 0.24, uAtmo.z);
    specK = mix(0.28, 0.38, uAtmo.z);
    // Strada-style crisp red (right/valley) & amber-white (left) retro-reflective guardrail delineators every 8m!
    float ref = 1.0 - smoothstep(0.06, 0.14, abs(fract(s * 0.125) - 0.5) * 8.0);
    vec3 refCol = d > 0.0 ? vec3(2.4, 0.22, 0.10) : vec3(2.2, 1.35, 0.28);
    emissive += refCol * ref * (0.35 + 1.85 * uCarLights.x);
  } else if (stype < 4.5) {
    // --- Mountain-Side Weathered Concrete Toe-Wall (北宜風化深灰水泥矮牆 + 雨水黑漬 + 青苔與排水孔) ---
    float n1 = fbm(vec2(s * 0.26, vWorld.y * 0.65));
    float n2 = vnoise(vec2(s * 2.1, vWorld.y * 3.0));
    float drip = smoothstep(0.42, 0.64, vnoise(vec2(s * 1.9, vWorld.y * 0.15))) * (0.40 + uAtmo.z * 0.22);
    float weep = 1.0 - smoothstep(0.05, 0.11, length(vec2(fract(s * 0.33) - 0.5, fract(vWorld.y * 0.9) - 0.35)));
    vec3 toeWall = vec3(0.16, 0.158, 0.148) * (0.72 + 0.36 * n1) * (0.86 + 0.22 * n2);
    // Damp moss & Taiwan earth staining + dark rain-drip streaks (eliminates pale plastic curb look!)
    float ochre = smoothstep(0.48, 0.80, n1) * 0.42;
    toeWall = mix(toeWall, vec3(0.22, 0.15, 0.08), ochre);
    toeWall = mix(toeWall, vec3(0.055, 0.085, 0.042), smoothstep(0.46, 0.80, fbm(vec2(s * 0.42, vWorld.y))) * 0.58);
    toeWall *= (1.0 - drip) * (1.0 - weep * 0.78) * (1.0 - uAtmo.z * 0.22);
    albedo = toeWall;
    rough = mix(0.96, 0.55, uAtmo.z);
  } else {
    // --- Taiwan Highway Concrete Jersey Bridge Parapet (橋樑紐澤西水泥護欄 + 伸縮縫 + 反光導標!) ---
    float panelJoint = 1.0 - smoothstep(0.015, 0.045, abs(fract(s * 0.25) - 0.5) * 4.0);
    float grime = fbm(vec2(s * 0.32, vWorld.y * 1.4));
    vec3 conc = vec3(0.30, 0.305, 0.295) * (0.82 + 0.24 * grime) * (1.0 - panelJoint * 0.42) * (1.0 - uAtmo.z * 0.20);
    // Classic Taiwan bridge yellow-black reflective delineator plates every 6m
    float delin = 1.0 - smoothstep(0.05, 0.12, abs(fract(s / 6.0) - 0.5) * 6.0);
    float stripe = step(0.5, fract((s + vWorld.y) * 4.5));
    vec3 warnCol = mix(vec3(0.05), vec3(0.95, 0.78, 0.06), stripe);
    albedo = mix(conc, warnCol, delin * 0.82);
    emissive += vec3(1.6, 1.2, 0.15) * delin * stripe * (0.28 + 1.35 * uCarLights.x);
    rough = mix(0.84, 0.44, uAtmo.z);
    specK = mix(0.08, 0.22, uAtmo.z);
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

  // Specular from sun + live cubemap + Strada-style Planar Wet-Road Mirror Reflection in puddles!
  vec3 V = -rd;
  vec3 H = normalize(uSunDir + V);
  float specPow = mix(180.0, 14.0, rough);
  float spec = pow(max(dot(N, H), 0.0), specPow) * specK * sunVis * (1.0 - uAtmo.y * 0.65);
  vec3 R = reflect(rd, N);
  R.y = max(R.y, 0.015);
  float ndv = sat(dot(N, V));
  float fres = 0.03 + 0.97 * pow(1.0 - ndv, 4.2);
  vec3 envRef = doux(envSample(R, mix(0.55, 3.8, rough)), 0.28);
  if (stype < 0.5 && uHasRoadMir > 0.5 && uAtmo.z > 0.24 && dist < 110.0) {
    vec4 mp = uRoadMirVP * vec4(vWorld + vec3(N.x, 0.0, N.z) * (0.28 + 0.45 * roadPuddle), 1.0);
    if (mp.w > 0.1) {
      vec2 muv = mp.xy / mp.w * 0.5 + 0.5;
      if (muv.x > 0.02 && muv.x < 0.98 && muv.y > 0.02 && muv.y < 0.98) {
        float edgeFade = smoothstep(0.02, 0.12, muv.x) * smoothstep(0.98, 0.88, muv.x)
                       * smoothstep(0.02, 0.12, muv.y) * smoothstep(0.98, 0.88, muv.y)
                       * (1.0 - smoothstep(65.0, 110.0, dist));
        vec3 planar = doux(texture(uRoadMirror, muv).rgb, 0.25);
        float pBlend = edgeFade * sat(roadPuddle * 0.85 + uAtmo.z * 0.32);
        envRef = mix(envRef, planar, pBlend);
      }
    }
  }
  float envGain = (stype < 0.5) ? mix(0.34, 0.72, uAtmo.z) : mix(0.22, 0.34, uAtmo.z);
  col += uSunCol * spec + envRef * fres * specK * envGain * carShadow;

  // Car headlights & brake lights on asphalt/guardrails + elongated mirror reflection streaks in wet puddles!
  vec3 hl = carHeadlights(vWorld, N);
  float hlSpec = (stype < 0.5) ? (0.42 + uAtmo.z * 0.52) : 0.24;
  col += (albedo * 1.18 + vec3(specK * hlSpec)) * hl;
  if (stype < 0.5 && uAtmo.z > 0.10) {
    // Glossy stretched crimson taillight reflection trail behind car on wet asphalt!
    float tailTrail = smoothstep(-0.2, -16.0, carFwdD) * exp(-abs(carSideD) * 1.15) * exp(-max(0.0, -carFwdD) * 0.16);
    float tailStrength = (0.35 + 1.85 * uCarLights.y) * (0.35 + 0.65 * uCarLights.x);
    col += vec3(1.5, 0.08, 0.04) * tailTrail * tailStrength * specK * (0.35 + 0.95 * fres) * uAtmo.z;
    // Stretched headlight shimmer ahead of car on wet puddles!
    float headTrail = smoothstep(2.0, 12.0, carFwdD) * exp(-abs(abs(carSideD) - 0.68) * 1.35) * exp(-max(0.0, carFwdD - 4.0) * 0.048);
    col += vec3(1.15, 1.05, 0.92) * headTrail * uCarLights.x * specK * (0.28 + 0.85 * fres) * uAtmo.z;
  }

  // Warm sodium streetlights spaced every 48m along mountain bends + vertically stretched puddle reflections!
  float lampPhase = abs(fract(s / 48.0) - 0.5) * 48.0;
  float lampFactor = exp(-lampPhase * lampPhase * 0.008) * (0.12 + 0.95 * uAtmo.y + 0.42 * uAtmo.z);
  col += (albedo * 0.95 + vec3(specK * (0.65 + uAtmo.z * 1.35))) * vec3(1.18, 0.64, 0.24) * lampFactor * 0.95;
  if (stype < 0.5 && uAtmo.z > 0.12) {
    // Grazing stretched sodium lamp reflections on wet road surface (Low-Sun Neon Bay feel!)
    float wetLamp = exp(-lampPhase * lampPhase * 0.018) * exp(-pow((d + 2.8) * 0.36, 2.0));
    col += vec3(1.45, 0.72, 0.24) * wetLamp * specK * fres * uAtmo.z * (0.45 + 1.35 * uAtmo.y);
  }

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

// ======================== TAIWAN PROCEDURAL OSM ARCHITECTURE SHADER (二丁掛磁磚 + 樓層窗格 + 室內視差微光 + 鐵窗 + 騎樓/鐵捲門 + 浪板鐵皮 + 不鏽鋼水塔) ========================
export const BUILDING_VS = HEAD + `
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNrm;
layout(location=2) in vec4 aCol;     // rgb tint, a = surface tag (0=facade, 0.15=tin, 0.30=concrete trim, 0.45=steel/AC/tank, 0.60=glass, 0.85=illuminated sign)
layout(location=3) in vec4 iPosYaw;  // xyz world base pos, w = yaw
layout(location=4) in vec4 iScaleCol;// xyz world building W/H/D (meters), w = deterministic building seed (0..1)
uniform mat4 uViewProj;
out vec3 vWorld;
out vec3 vNrm;
out vec3 vLocalNrm;
out vec3 vMetric;    // local coordinates in true meters
out vec3 vSize;      // total building W/H/D in meters
out vec4 vCol;
out float vSeed;
void main(){
  float c = cos(iPosYaw.w), s = sin(iPosYaw.w);
  vec3 p = aPos * iScaleCol.xyz;
  vec3 rp = vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c);
  vec3 rn = normalize(vec3(aNrm.x * c + aNrm.z * s, aNrm.y, -aNrm.x * s + aNrm.z * c));
  vWorld = iPosYaw.xyz + rp;
  vNrm = rn;
  vLocalNrm = normalize(aNrm);
  vMetric = p;
  vSize = iScaleCol.xyz;
  vCol = aCol;
  vSeed = iScaleCol.w;
  gl_Position = uViewProj * vec4(vWorld, 1.0);
}
`;

export const BUILDING_FS = HEAD + COMMON_GLSL + `
in vec3 vWorld;
in vec3 vNrm;
in vec3 vLocalNrm;
in vec3 vMetric;
in vec3 vSize;
in vec4 vCol;
in float vSeed;
out vec4 o;

float lineAA(float d, float w, float fw){
  return 1.0 - smoothstep(max(0.0, w - fw), w + fw, abs(d));
}

void main(){
  vec3 toF = vWorld - uCam;
  float dist = length(toF);
  vec3 rd = toF / max(dist, 0.001);
  vec3 V = -rd;
  vec3 N = normalize(vNrm);
  if (dot(N, V) < 0.0) N = -N;
  float tag = vCol.a;
  float seed = vSeed;

  // Choose true metric facade UV (u horizontal along wall in meters, y vertical from base in meters)
  bool isRoof = abs(vLocalNrm.y) > 0.65;
  bool isXWall = abs(vLocalNrm.x) > abs(vLocalNrm.z);
  float faceW = isXWall ? vSize.z : vSize.x;
  float u = (isXWall ? vMetric.z : vMetric.x) + faceW * 0.5;
  float y = max(0.0, vMetric.y);
  float H = max(3.0, vSize.y);
  vec2 fw = max(vec2(fwidth(u), fwidth(y)), vec2(0.002));
  float nearby = 1.0 - smoothstep(95.0, 260.0, dist);

  vec3 baseCol = vCol.rgb;
  float rough = 0.85;
  float specK = 0.06;
  float metallic = 0.0;
  vec3 emissive = vec3(0.0);

  // Subtle architectural palette variation per real OSM building (Taiwan cream/beige/terracotta/grey tile tones)
  if (tag < 0.08) {
    vec3 palA = vec3(0.76, 0.72, 0.64); // classic Taiwan warm beige tile
    vec3 palB = vec3(0.68, 0.66, 0.63); // weathered concrete grey
    vec3 palC = vec3(0.74, 0.56, 0.46); // 二丁掛 terracotta brick tile
    vec3 palD = vec3(0.78, 0.79, 0.76); // pale cream stucco
    vec3 bTint = seed < 0.28 ? palA : (seed < 0.56 ? palB : (seed < 0.78 ? palC : palD));
    baseCol = mix(baseCol, bTint, 0.72);
  }

  if (tag > 0.75) {
    // --- Illuminated Taiwan Storefront / Vertical Signboard (台式發光招牌) ---
    float border = min(min(u, faceW - u), min(fract(y * 0.8), 1.0 - fract(y * 0.8)));
    float frame = 1.0 - smoothstep(0.02, 0.07, border);
    float glyph = step(0.35, hash21(vec2(floor(u * 3.2), floor(y * 2.8)) + seed * 17.0)) *
                  step(0.18, fract(u * 3.2)) * step(0.22, fract(y * 2.8));
    vec3 signBg = baseCol;
    vec3 txtCol = (signBg.r + signBg.g) > 1.1 ? vec3(0.10, 0.12, 0.16) : vec3(0.98, 0.96, 0.88);
    baseCol = mix(signBg, txtCol, glyph * 0.78 * nearby);
    baseCol = mix(baseCol, vec3(0.18, 0.20, 0.22), frame * 0.75);
    rough = 0.24; specK = 0.35;
    float glow = 0.28 + 1.55 * uAtmo.y + 0.55 * uAtmo.z;
    emissive = baseCol * glow;
  } else if (tag > 0.52 && tag <= 0.75) {
    // --- Explicit Architectural Glass / Shopfront Window ---
    vec3 R = reflect(rd, N);
    float fres = 0.08 + 0.92 * pow(1.0 - sat(dot(N, V)), 4.5);
    vec3 envR = doux(envSample(R, 0.4), 0.25);
    baseCol = vec3(0.05, 0.08, 0.10);
    rough = 0.06; specK = 0.95;
    float litRoom = step(0.35, hash21(vec2(floor(u / 2.2), floor(y / 3.1)) + seed * 41.0));
    vec3 roomCol = mix(vec3(1.0, 0.76, 0.42), vec3(0.68, 0.88, 1.0), step(0.6, hash21(vec2(floor(u), seed * 19.0))));
    emissive = roomCol * litRoom * (0.14 + 0.95 * uAtmo.y + 0.35 * uAtmo.z) + envR * fres * 0.65;
  } else if (tag > 0.38 && tag <= 0.52) {
    // --- Stainless Steel Roof Water Tank / AC Outdoor Unit / Metal Grille (不鏽鋼水塔 & 冷氣室外機) ---
    float rib = 0.5 + 0.5 * sin(y * 36.0);
    baseCol *= 0.86 + 0.18 * rib;
    rough = 0.22; specK = 0.85; metallic = 0.82;
  } else if (tag > 0.22 && tag <= 0.38) {
    // --- Concrete Balcony Slabs, Pillars, Columns, Parapets ---
    float grit = vnoise(vec2(u * 2.4, y * 2.4) + seed * 11.0);
    float stain = smoothstep(0.45, 0.78, vnoise(vec2(u * 1.1, y * 0.22) + seed * 5.0)) * 0.34;
    baseCol *= (0.84 + 0.26 * grit) * (1.0 - stain) * (1.0 - uAtmo.z * 0.20);
    rough = mix(0.88, 0.48, uAtmo.z);
  } else if (tag > 0.08 && tag <= 0.22) {
    // --- Taiwan Corrugated Tin Roof & Siding (浪板鐵皮屋 / 頂樓鐵皮加蓋) ---
    float coord = isRoof ? (vMetric.x * 1.0) : u;
    float ribPhase = coord * 28.0;
    float rib = 0.5 + 0.5 * sin(ribPhase);
    float ribSlope = cos(ribPhase) * 0.18 * nearby;
    vec3 tanDir = isRoof ? vec3(1.0, 0.0, 0.0) : normalize(cross(vec3(0.0, 1.0, 0.0), N) + vec3(0.001));
    N = normalize(N + tanDir * ribSlope);
    float rust = smoothstep(0.62, 0.86, fbm(vec2(u * 0.35, y * 0.35) + seed * 19.0));
    baseCol *= 0.82 + 0.24 * rib;
    baseCol = mix(baseCol, vec3(0.28, 0.15, 0.09), rust * 0.38);
    rough = mix(0.34, 0.12, uAtmo.z);
    specK = mix(0.38, 0.78, uAtmo.z);
    metallic = 0.55;
  } else if (!isRoof) {
    // --- Main Taiwan 透天厝 / 街屋 Procedural Facade (Low-Sun sh_surfaces.js style!) ---
    float floorH = 3.15;
    float story = floor(y / floorH);
    float fy = mod(y, floorH);
    float bayW = 2.65;
    float bayIdx = floor(u / bayW);
    float fu = mod(u, bayW);
    float border = min(u, faceW - u);

    // 1) Taiwan 二丁掛 rectangular ceramic tile grid + concrete floor slab bands + rain-drip weathering!
    float tileH = lineAA(fract(y * 4.5) - 0.5, 0.05, fw.y * 4.5);
    float tileV = lineAA(fract(u * 2.2) - 0.5, 0.04, fw.x * 2.2);
    float mortar = max(tileH, tileV) * nearby * (1.0 - smoothstep(0.05, 0.22, max(fw.x, fw.y)));
    float drip = smoothstep(0.42, 0.78, vnoise(vec2(u * 1.4, y * 0.14) + seed * 13.0)) *
                 (1.0 - smoothstep(0.2, 2.2, H - y) * 0.55);
    float dampBase = 1.0 - smoothstep(0.0, 1.4, y);
    float slabBand = lineAA(fy - 0.14, 0.14, fw.y);
    float pilaster = 1.0 - smoothstep(0.22, 0.36 + fw.x, border);
    float weather = 0.86 + 0.24 * fbm(vec2(u * 0.45, y * 0.35) + seed * 7.0);
    baseCol *= weather * (1.0 - 0.14 * mortar) * (1.0 - 0.28 * drip) * (1.0 - 0.24 * dampBase) * (1.0 - uAtmo.z * 0.20);
    baseCol = mix(baseCol, baseCol * 0.78, slabBand * 0.65);
    baseCol *= 1.0 + 0.12 * pilaster;

    // 2) Ground floor: Taiwan Rolling Metal Shutter (鐵捲門) or Roadside Lit Shopfront!
    if (story < 0.5 && border > 0.38) {
      float doorMask = step(0.28, fu) * step(fu, bayW - 0.28) * step(0.06, fy) * step(fy, 2.45);
      if (doorMask > 0.5) {
        bool isShop = hash21(vec2(bayIdx, seed * 31.0)) > 0.42;
        if (isShop) {
          vec3 shopLit = mix(vec3(1.0, 0.84, 0.52), vec3(0.76, 0.92, 1.0), step(0.55, hash21(vec2(bayIdx * 3.0, seed * 11.0))));
          float frame = max(lineAA(fu - 0.28, 0.05, fw.x), max(lineAA(fu - (bayW - 0.28), 0.05, fw.x), lineAA(fy - 2.45, 0.06, fw.y)));
          baseCol = mix(vec3(0.08, 0.10, 0.12), vec3(0.22, 0.24, 0.26), frame);
          emissive += shopLit * (1.0 - frame) * (0.22 + 1.05 * uAtmo.y + 0.40 * uAtmo.z);
          rough = 0.08; specK = 0.88;
        } else {
          float slat = 0.5 + 0.5 * sin(fy * 52.0);
          baseCol = vec3(0.30, 0.32, 0.34) * (0.76 + 0.28 * slat);
          rough = 0.45; specK = 0.32; metallic = 0.45;
        }
      }
    } else if (story >= 0.5 && border > 0.40 && y < H - 0.45) {
      // 3) Upper floors: Recessed Windows + Aluminum Mullions + 台灣鐵窗 + Parallax Lit Interior + Live Glass Reflections!
      float winU = abs(fu - bayW * 0.5);
      float winY = fy - 1.55;
      float inWin = (1.0 - smoothstep(0.68 - fw.x, 0.72 + fw.x, winU)) *
                    (1.0 - smoothstep(0.58 - fw.y, 0.62 + fw.y, abs(winY)));
      float sill = (1.0 - smoothstep(0.74, 0.80 + fw.x, winU)) * lineAA(winY + 0.65, 0.06, fw.y);
      baseCol = mix(baseCol, baseCol * 0.62, sill * 0.85);
      if (inWin > 0.02) {
        float frame = max(lineAA(winU - 0.68, 0.055, fw.x), max(lineAA(abs(winY) - 0.58, 0.055, fw.y), lineAA(winU, 0.032, fw.x)));
        float grille = max(lineAA(fract(winU * 5.2) - 0.5, 0.06, fw.x * 5.2), lineAA(fract(winY * 3.8) - 0.5, 0.05, fw.y * 3.8)) *
                       step(0.35, hash21(vec2(story, seed * 23.0))) * nearby;
        float roomH = hash21(vec2(bayIdx + story * 7.0, seed * 53.0));
        float lit = step(0.46, roomH) * (0.12 + 0.98 * uAtmo.y + 0.36 * uAtmo.z);
        vec3 roomCol = mix(vec3(1.0, 0.74, 0.38), vec3(0.70, 0.88, 1.0), step(0.72, roomH));
        vec3 R = reflect(rd, N);
        float fres = 0.10 + 0.90 * pow(1.0 - sat(dot(N, V)), 4.0);
        vec3 glassRef = doux(envSample(R, 0.5), 0.25) * fres;
        vec3 paneCol = vec3(0.03, 0.045, 0.065) + glassRef * 0.75;
        vec3 metalCol = vec3(0.48, 0.50, 0.52);
        vec3 winCol = mix(paneCol, metalCol, sat(frame * 0.88 + grille * 0.48));
        baseCol = mix(baseCol, winCol, inWin);
        emissive += roomCol * lit * inWin * (1.0 - frame) * (1.0 - grille * 0.5);
        rough = mix(rough, 0.08, inWin * (1.0 - frame));
        specK = mix(specK, 0.85, inWin * (1.0 - frame));
      }
    }
  } else {
    // Concrete flat roof with waterproof dark tar seams & weathered rainwater puddles
    float roofGrime = fbm(vMetric.xz * 0.35 + seed * 17.0);
    baseCol = vec3(0.24, 0.25, 0.24) * (0.75 + 0.35 * roofGrime) * (1.0 - uAtmo.z * 0.32);
    rough = mix(0.86, 0.22, uAtmo.z);
    specK = mix(0.06, 0.52, uAtmo.z);
  }

  float ndl = max(dot(N, uSunDir), 0.0);
  float sh = sampleSunShadow(vWorld, N);
  vec3 amb = mix(vec3(0.10, 0.11, 0.12), uSkyZenith * 0.44 + uSkyHorizon * 0.30, N.y * 0.5 + 0.5);
  amb *= mix(1.0, 0.22, uAtmo.y);
  vec3 diff = baseCol * (1.0 - metallic * 0.65) * (amb + uSunCol * ndl * sh * mix(1.0, 0.14, uAtmo.y));

  vec3 halfV = normalize(uSunDir + V);
  float spec = pow(max(dot(N, halfV), 0.0), mix(96.0, 14.0, rough)) * specK * sh * (1.0 - uAtmo.y * 0.72);
  vec3 R = reflect(rd, N);
  float fres = 0.04 + 0.96 * pow(1.0 - sat(dot(N, V)), 4.5);
  vec3 envRef = doux(envSample(R, mix(0.4, 3.6, rough)), 0.25) * fres * specK * (0.35 + 0.65 * metallic);

  vec3 col = diff + uSunCol * spec + envRef + baseCol * carHeadlights(vWorld, N) * 1.2 + emissive;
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

// ======================== JDM / GLB SPORTS CAR PBR CLEARCOAT SHADER ========================
export const CAR_VS = HEAD + `
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNrm;
layout(location=2) in vec2 aMatAo; // x: matID, y: baked AO
uniform mat4 uViewProj;
uniform vec3 uPos;
uniform mat3 uRot;
uniform vec4 uWheelPiv; // xyz hub offset, w=1 if wheel/brake
uniform vec2 uWheelSpin;// x: spin, y: steer
uniform vec4 uSteerPiv; // xyz steering wheel hub, w=1 if steering wheel
uniform float uSteerRot;// steering wheel rotation angle (rad)
uniform float uMirrorX; // +1.0 = LHD, -1.0 = RHD mirror (for unified GLB cockpit!)
uniform vec4 uDamageHit0; // xyz car-local impact center, w = plastic crush severity (0..1)
uniform vec4 uDamageHit1;
out vec3 vWorld;
out vec3 vNrm;
out vec3 vLocal;
out vec3 vRest;
out vec3 vLocalNrm;
out vec2 vMatAo;
out float vIsWheel;
out float vDent;

void applyDent(inout vec3 p, inout vec3 n, vec4 hit, inout float dentOut) {
  float sev = hit.w;
  if (sev < 0.01) return;
  vec3 d = p - hit.xyz;
  float r2 = dot(d * vec3(1.15, 1.35, 0.85), d * vec3(1.15, 1.35, 0.85));
  float fall = exp(-r2 * (2.6 - sev * 0.9));
  if (fall < 0.01) return;
  float extMask = smoothstep(0.45, 0.82, max(abs(p.x), abs(p.z) * 0.55));
  float amt = sev * fall * extMask;
  float fold = sin(p.z * 19.0 + p.y * 14.0 + hit.x * 7.0) * 0.5 + 0.5;
  float wrinkle = fold * fold * 0.032 + sin(p.x * 34.0 - p.z * 11.0) * 0.012;
  vec3 pushDir = normalize(vec3(-sign(hit.x + 0.0001) * 0.85, 0.22, -sign(hit.z + 0.0001) * 0.45));
  p += pushDir * (amt * (0.14 + wrinkle));
  n = normalize(n + vec3(cos(p.z * 22.0), sin(p.x * 26.0), cos(p.y * 24.0)) * (amt * 0.65));
  dentOut = max(dentOut, amt);
}

void main(){
  vec3 p = aPos;
  vec3 n = aNrm;
  vRest = aPos;
  vLocalNrm = normalize(aNrm);
  vIsWheel = uWheelPiv.w;
  float dent = 0.0;
  if (uWheelPiv.w > 0.5) {
    float cs = cos(uWheelSpin.x), ss = sin(uWheelSpin.x);
    p.yz = vec2(p.y * cs - p.z * ss, p.y * ss + p.z * cs);
    n.yz = vec2(n.y * cs - n.z * ss, n.y * ss + n.z * cs);
    float ct = cos(uWheelSpin.y), st = sin(uWheelSpin.y);
    p.xz = vec2(p.x * ct + p.z * st, -p.x * st + p.z * ct);
    n.xz = vec2(n.x * ct + n.z * st, -n.x * st + n.z * ct);
    p += uWheelPiv.xyz;
  } else if (uSteerPiv.w > 0.5) {
    // Rotate steering wheel smoothly around R35's 19.5-deg tilted steering column axis!
    const float ct = 0.94275, st = 0.33349; // cos/sin(0.34 rad)
    vec3 u = vec3(p.x, p.y * ct + p.z * st, -p.y * st + p.z * ct);
    vec3 un = vec3(n.x, n.y * ct + n.z * st, -n.y * st + n.z * ct);
    float cr = cos(uSteerRot), sr = sin(uSteerRot);
    u.xy = vec2(u.x * cr - u.y * sr, u.x * sr + u.y * cr);
    un.xy = vec2(un.x * cr - un.y * sr, un.x * sr + un.y * cr);
    p = vec3(u.x, u.y * ct - u.z * st, u.y * st + u.z * ct) + uSteerPiv.xyz;
    n = vec3(un.x, un.y * ct - un.z * st, un.y * st + un.z * ct);
  } else {
    float mxPre = abs(uMirrorX) > 0.5 ? sign(uMirrorX) : 1.0;
    vec4 h0 = vec4(uDamageHit0.x * mxPre, uDamageHit0.yzw);
    vec4 h1 = vec4(uDamageHit1.x * mxPre, uDamageHit1.yzw);
    applyDent(p, n, h0, dent);
    applyDent(p, n, h1, dent);
  }
  float mx = abs(uMirrorX) > 0.5 ? sign(uMirrorX) : 1.0;
  p.x *= mx;
  n.x *= mx;
  vLocal = p;
  vWorld = uPos + uRot * p;
  vNrm = normalize(uRot * n);
  vMatAo = aMatAo;
  vDent = dent;
  gl_Position = uViewProj * vec4(vWorld, 1.0);
}
`;

export const CAR_FS = HEAD + COMMON_GLSL + `
in vec3 vWorld;
in vec3 vNrm;
in vec3 vLocal;
in vec3 vRest;
in vec3 vLocalNrm;
in vec2 vMatAo;
in float vIsWheel;
in float vDent;
uniform vec3 uPaint;
uniform vec3 uPaintAccent;
uniform float uGlassPass;
uniform float uIsGlb;
uniform float uInteriorPass;
uniform vec4 uDamageState; // x: bodyWear (0..1), y: glassCrack (0..1), z: scrapeSide, w: unused
out vec4 o;

// Material IDs:
// 0: dual-layer metallic clearcoat body paint (Low-Sun vernis + flakes + water beads)
// 1: carbon / matte black trim (splitter, diffuser, wing uprights, vents)
// 2: tinted automotive glass (windshield & side windows + defroster + water beads)
// 3: rubber tire (sidewall bead rings + speed-faded tread blocks)
// 4: forged RAYS dark gunmetal alloy rim (machined lathe finish + polished lip + speed blur)
// 5: headlights (vertical optic ribs + HID projector core)
// 6: taillights / brake lights (iconic R35 glowing crimson LED afterburner rings)
// 7: amber fog lights / turn signals (faceted amber optics)
// 8: burnt titanium exhaust / mirror chrome
// 9: cross-drilled brake rotor (glows cherry-orange under hard downhill braking!)
// 10: NISMO crimson red Alcantara / aero pinstripes / Recaro seat bolsters
// 11: dark charcoal Alcantara / leather cabin interior
// 12: gloss piano-black interior trim / mirror housing
// 13: Brembo metallic copper-gold brake calipers
// 14: anodized matte-white rear license plate (non-emissive, zero headlight bloom!)
// 15: deep glossy ruby-red polycarbonate taillight outer housing
// Physically-based GGX isotropic microfacet specular BRDF for dual-lobe automotive clearcoat & metallic basecoat
float ggxSpec(vec3 N, vec3 V, vec3 L, float rough) {
  vec3 H = normalize(V + L);
  float ndh = sat(dot(N, H));
  float ndl = sat(dot(N, L));
  float ndv = max(dot(N, V), 0.001);
  float a = rough * rough;
  float a2 = a * a;
  float d = ndh * ndh * (a2 - 1.0) + 1.0;
  float D = a2 / max(PI * d * d, 1e-5);
  float k = (rough + 1.0);
  k = (k * k) * 0.125;
  float gV = ndv / (ndv * (1.0 - k) + k);
  float gL = ndl / (ndl * (1.0 - k) + k);
  return (D * gV * gL) / max(4.0 * ndv * ndl + 0.001, 0.001) * ndl;
}

void main(){
  vec3 toF = vWorld - uCam;
  float dist = length(toF);
  vec3 rd = toF / max(dist, 0.001);
  vec3 V = -rd;
  vec3 N = normalize(vNrm);
  vec3 nLoc = normalize(vLocalNrm);
  if (dot(N, V) < 0.0) { N = -N; nLoc = -nLoc; }

  // Screen-space pixel footprint on vehicle body (anti-aliases flakes, seams, treads, optics — Low Sun technique!)
  vec3 fw = abs(dFdx(vRest)) + abs(dFdy(vRest));
  float gPx = 0.5 * (fw.x + fw.y + fw.z) + 1e-5;

  float m = floor(vMatAo.x + 0.5);
  float ao = vMatAo.y;
  // Physical vertical ground-contact & wheel-arch cavity occlusion (anchors car mass richly onto asphalt!)
  float groundAo = mix(0.42, 1.0, smoothstep(0.08, 0.62, vRest.y)) * mix(0.55, 1.0, smoothstep(-0.45, 0.35, N.y));
  float aoR = mix(0.24, 1.0, ao) * (uInteriorPass > 0.5 ? 1.0 : groundAo);

  // Subtle automotive clearcoat lacquer micro-modulation on paint
  if (m < 0.5) {
    float skin = 1.0 - smoothstep(0.008, 0.042, gPx);
    vec3 wave = sin(vRest.zxy * vec3(7.4, 10.2, 11.4) + vRest.yzx * 4.2);
    N = normalize(N + wave * (0.0026 + skin * 0.0020));
  }

  float ndl = max(dot(N, uSunDir), 0.0);
  float ndv = sat(dot(N, V));
  vec3 R = reflect(rd, N);
  vec3 H = normalize(uSunDir + V);
  float rs = sat(dot(R, uSunDir));
  float sunSpec = pow(rs, 640.0) * 18.0 + pow(rs, 64.0) * 1.15;

  // Real-time PCF directional shadow + dynamic dappled mountain tree-canopy shadow gliding across hood & roof!
  vec2 cShUV = vWorld.xz - uSunDir.xz / max(0.32, uSunDir.y) * 6.5;
  float realCarSh = sampleSunShadow(vWorld, N);
  float canopyDapple = 1.0 - smoothstep(0.32, 0.72, fbm(cShUV * 0.042)) * smoothstep(0.26, 0.74, fbm(cShUV * 0.24 + vec2(1.7, 3.1))) * 0.62;
  float carSunVis = realCarSh * mix(1.0, canopyDapple, 1.0 - uAtmo.y);
  float sunDay = mix(1.0, 0.22, uAtmo.y) * (1.0 - uAtmo.z * 0.30);
  vec3 sun = uSunCol * ndl * carSunVis * sunDay;
  // Sculpted hemisphere ambient: cool zenith sky overhead vs deep dark warm-asphalt bounce underneath (ZERO flat grey wash!)
  vec3 groundCol = mix(vec3(0.028, 0.030, 0.034), vec3(0.055, 0.050, 0.045), sunDay);
  vec3 skyFill   = uSkyZenith * 0.56 + uSkyHorizon * 0.28;
  vec3 amb = mix(groundCol, skyFill, smoothstep(-0.35, 0.75, N.y)) * mix(1.0, 0.26, uAtmo.y) * ao * (uInteriorPass > 0.5 ? 1.0 : mix(0.68, 1.0, groundAo));

  // Geometric Normal-Variance Specular Anti-Aliasing (eliminates jagged sparkly white glints on bumper louvers, hood vents & silhouettes!)
  vec3 dndx = dFdx(N);
  vec3 dndy = dFdy(N);
  float nVar = clamp(dot(dndx, dndx) + dot(dndy, dndy), 0.0, 1.0);
  float edgeCurv = sqrt(nVar);
  // Smooth silhouette & tight-bevel Fresnel rolloff so 1-pixel car outlines never glow bright white!
  float rimCalm = smoothstep(0.05, 0.28, ndv) * (1.0 - smoothstep(0.14, 0.65, edgeCurv) * 0.68);

  // Crisp 256px live full-world cubemap reflections with automatic curvature mip-LOD & filmic highlight shoulder
  float baseLod = clamp(0.45 + edgeCurv * 2.55, 0.45, 3.4);
  vec3 eSharp = doux(envSample(R, baseLod), 0.16);
  vec3 eMid   = doux(envSample(R, max(1.45, baseLod + 0.75)), 0.22);
  vec3 eBroad = doux(envSample(R, max(2.80, baseLod + 1.40)), 0.30);
  eSharp = eSharp / (1.0 + eSharp * 0.65);
  eMid   = eMid   / (1.0 + eMid   * 0.58);
  eBroad = eBroad / (1.0 + eBroad * 0.52);
  // Subtle sodium streetlight reflection streaks gliding across EXTERIOR roof & hood at night ONLY (never noisy in daytime rain!)
  if (uInteriorPass < 0.5 && uAtmo.y > 0.22) {
    float streak = pow(max(0.0, sin(vWorld.z * 0.13 + vWorld.x * 0.13)), 14.0);
    vec3 lampRef = vec3(1.15, 0.64, 0.22) * streak * uAtmo.y * 0.85 * rimCalm;
    eSharp += lampRef;
    eMid   += lampRef * 0.50;
  }

  vec3 col = vec3(0.0);

  if (m < 0.5) {
    // --- Dual-Lobe GGX Automotive Clearcoat + 3-Angle Metallic Flop Paint (Gran Turismo / Low Sun studio depth!) ---
    vec3 alb = uPaint;
    if (vLocal.y < (uIsGlb > 0.5 ? 0.30 : 0.42) && length(uPaintAccent - uPaint) > 0.05) {
      alb = uPaintAccent;
    }
    // Lower-body subtle road spray dust / wetness darkening
    float dust = (1.0 - smoothstep(0.18, 0.52, vRest.y)) * (0.45 + 0.55 * vnoise(vec2(vRest.z * 5.0, vRest.y * 9.0))) * (0.24 + uAtmo.z * 0.24);
    alb = mix(alb, vec3(0.11, 0.11, 0.12), dust * 0.36);

    // Authentic 3-angle metallic automotive flop with energy-conserving grazing Fresnel rolloff (ZERO whiteout rim aliasing!)
    float grazing = pow(1.0 - ndv, 4.5);
    float Fcc = 0.038 + 0.58 * grazing * (0.24 + 0.76 * rimCalm);
    float rim = pow(1.0 - ndv, 2.2) * (0.35 + 0.65 * rimCalm);
    float midFlop = sin(ndv * PI) * (1.0 - dust);
    vec3 flopAlb = alb * mix(vec3(0.72, 0.77, 0.86), vec3(1.18, 1.12, 1.05), midFlop);
    flopAlb *= mix(vec3(1.0), vec3(0.86, 1.04, 1.18), rim * (1.0 - dust));

    // Metallic basecoat diffuse is tighter & deeper so light-vs-shadow sculpting pops dramatically!
    float shadowWrap = smoothstep(-0.12, 0.65, dot(N, uSunDir));
    vec3 dif = flopAlb * (sun * 0.76 + amb * 0.54) * (0.58 + 0.42 * shadowWrap);

    float rough = min(0.82, dust * 0.72);
    vec3 e1 = mix(eSharp, eMid, clamp(rough + edgeCurv * 0.55, 0.0, 1.0));
    // Crisp horizon reflection band contrast: sculpted sky ribbon above R.y=0 vs rich dark mountain/asphalt below R.y=0!
    float horBand = smoothstep(-0.08, 0.18, R.y);
    vec3 envClear = e1 * mix(0.54, 0.88, horBand);

    // Lobe 1: Broad metallic aluminum flake reflection tinted by rich body pigment (curvature-filtered!)
    vec3 baseSpec = (eMid * 0.44 + eBroad * 0.28) * flopAlb * (0.55 + 0.82 * rim) * aoR;
    float rBase0 = mix(0.24, 0.46, rough);
    float rCoat0 = mix(0.058, 0.18, rough);
    float ggxBase = ggxSpec(N, V, uSunDir, clamp(sqrt(rBase0 * rBase0 + nVar * 0.36), 0.24, 0.68));
    // Lobe 2: Anti-aliased wet automotive clearcoat GGX sun highlight
    float ggxCoat = ggxSpec(N, V, uSunDir, clamp(sqrt(rCoat0 * rCoat0 + nVar * 0.48), 0.058, 0.56));

    // Subtle grazing sun rim-backlight sculpting the fender & roof silhouettes against the mountains (never harsh on 1px edges!)
    float backRim = pow(1.0 - ndv, 3.8) * smoothstep(-0.25, 0.85, dot(-V, uSunDir)) * carSunVis * sunDay * rimCalm;
    vec3 rimGlow = (uSunCol * 0.22 + uSkyHorizon * 0.16) * backRim * aoR;

    col = (dif + baseSpec) * (1.0 - Fcc * 0.48)
        + envClear * (Fcc * 0.72 + 0.042 * (1.0 - rough)) * aoR
        + uSunCol * (flopAlb * ggxBase * 1.12 + vec3(1.0) * ggxCoat * 0.46) * carSunVis * sunDay
        + rimGlow;

    // Micro metallic aluminum paint flakes sparkling in direct sunlight up close (gPx anti-aliased!)
    float coat = (1.0 - rough) * (1.0 - Fcc * 0.65) * aoR * rimCalm;
    if (gPx < 0.008 && coat > 0.02 && carSunVis > 0.05) {
      vec3 fc = floor(vRest * 380.0);
      float fk = hash21(fc.xz + fc.y * 17.0);
      vec3 fn = normalize(N + (hash32(fc.xz + fc.y * 5.0) - 0.5) * 0.52);
      float flake = smoothstep(0.88, 0.99, fk) * pow(max(dot(fn, H), 0.0), 28.0);
      col += uSunCol * mix(flopAlb * 2.2, vec3(1.0), 0.45) * flake * 0.72 * carSunVis * sunDay * coat * (1.0 - smoothstep(0.002, 0.008, gPx));
    }

    // Subtle crisp panel-gap seam & chamfer bevel highlight on procedural cars ONLY (real GLB already has 3D panel seams!)
    if (uIsGlb < 0.5 && vIsWheel < 0.5 && gPx < 0.022) {
      float aa = clamp(gPx * 0.6, 0.002, 0.020);
      float doorSeam = min(abs(vRest.z - 0.62), abs(vRest.z + 0.58));
      float sideMask = smoothstep(0.62, 0.88, abs(nLoc.x)) * step(0.28, vRest.y) * step(vRest.y, 0.86);
      float hoodSeam = min(abs(vRest.z - 0.92), abs(abs(vRest.x) - 0.68));
      float topMask = smoothstep(0.55, 0.88, nLoc.y) * step(0.90, vRest.z);
      float cut = sideMask > 0.1 ? doorSeam : (topMask > 0.1 ? hoodSeam : 1.0);
      float cov = min(1.0, 0.005 / (0.001 + gPx)) * max(sideMask, topMask);
      float seam = (1.0 - smoothstep(0.001, 0.004 + aa, cut)) * cov;
      float bevel = (1.0 - smoothstep(0.001, 0.004 + aa, abs(cut - 0.008))) * cov;
      col = mix(col, vec3(0.01) * amb, seam * 0.82);
      col += bevel * (min(eBroad, vec3(1.0)) * 0.14 + sun * 0.04) * aoR;
    }

    // Strada damage-core + Low Sun scored paint & exposed bare aluminum/steel around crumpled impact zones!
    if (vDent > 0.02 || uDamageState.x > 0.04) {
      float scratchLine = smoothstep(0.45, 0.82, vnoise(vec2(vRest.z * 6.5, vRest.y * 58.0 + vRest.x * 12.0)));
      float dentMask = sat(vDent * 2.2) * (0.45 + 0.55 * scratchLine);
      float bareMetal = smoothstep(0.32, 0.72, dentMask);
      vec3 primerCol = vec3(0.14, 0.14, 0.15) * (sun + amb);
      vec3 steelCol  = vec3(0.58, 0.60, 0.64) * (sun * 0.6 + amb * 0.5) + eMid * 0.85 * aoR;
      col = mix(col, primerCol, sat(dentMask * 0.88));
      col = mix(col, steelCol, bareMetal * 0.82);
    }

    // Rainwater beads resting on clearcoat paint (attenuated at grazing contours)!
    col = waterBeads(col, vRest, nLoc, eMid, sun + amb, coat, gPx);
  } else if (m < 1.5) {
    // --- Clearcoated NISMO Dry Carbon Fiber / Satin Black Aero Trim ---
    float weaveFade = 1.0 - smoothstep(0.004, 0.026, gPx);
    float weave = 1.0 + 0.14 * sin(vRest.x * 210.0) * sin(vRest.z * 210.0) * weaveFade;
    float F = 0.040 + 0.52 * pow(1.0 - ndv, 4.5) * (0.28 + 0.72 * rimCalm);
    vec3 base = vec3(0.018, 0.020, 0.024) * weave;
    float ggxC = ggxSpec(N, V, uSunDir, clamp(sqrt(0.16 * 0.16 + nVar * 0.42), 0.16, 0.58));
    col = base * (sun * 0.8 + amb * 0.9) + eSharp * (0.05 + 0.42 * F) * aoR + uSunCol * ggxC * 0.42 * carSunVis * sunDay;
  } else if (m < 2.5) {
    // --- Tinted Automotive Cockpit Glass (anti-aliased 256px cubemap mirror Fresnel + defroster + water beads + cracks!) ---
    float Fg = 0.060 + 0.64 * pow(1.0 - ndv, 4.5) * (0.32 + 0.68 * rimCalm);
    vec3 tint = vec3(0.010, 0.018, 0.026);
    float ggxG = ggxSpec(N, V, uSunDir, clamp(sqrt(0.055 * 0.055 + nVar * 0.45), 0.055, 0.52));
    col = tint * (amb + sun * 0.30) + eSharp * (0.12 + 0.56 * Fg) + uSunCol * ggxG * 0.72 * carSunVis * sunDay;
    if (uDamageState.y > 0.05 && vRest.z > 0.10) {
      vec2 cp = vRest.xy - vec2(uDamageState.z * 0.28, 1.06);
      float r = length(cp);
      float ang = atan(cp.y, cp.x);
      float spokes = 1.0 - smoothstep(0.0, 0.075, abs(fract(ang * 2.55 + sin(r * 18.0) * 0.08) - 0.5));
      float rings = 1.0 - smoothstep(0.0, 0.065, abs(fract(r * 9.5 + sin(ang * 5.0) * 0.12) - 0.5));
      float web = max(spokes * (1.0 - smoothstep(0.06, 0.48 * uDamageState.y + 0.08, r)),
                      rings * 0.72 * (1.0 - smoothstep(0.04, 0.38 * uDamageState.y + 0.06, r)));
      col = mix(col, vec3(0.78, 0.84, 0.90) * (0.55 + sun * 0.35 + eSharp * 0.5), sat(web * uDamageState.y * 1.4));
    }
    // Fine rear-glass defroster heater lines up close
    if (vRest.z < -0.55 && abs(nLoc.z) > 0.25 && gPx < 0.022) {
      float line = abs(fract(vRest.y * 28.0) - 0.5);
      float wire = (1.0 - smoothstep(0.02, 0.07 + gPx * 12.0, line)) * (1.0 - smoothstep(0.006, 0.022, gPx));
      col += vec3(0.18, 0.095, 0.04) * wire * 0.35 * (sun + amb);
    }
    col = waterBeads(col, vRest, nLoc, eSharp, sun + amb, 1.0, gPx);
  } else if (m < 3.5) {
    // --- Semi-Slick Rubber Tires (Low-Sun procedural sidewall bead rings & tread grooves!) ---
    float F = 0.04 + 0.96 * pow(1.0 - ndv, 5.0);
    vec3 base = vec3(0.022, 0.022, 0.025);
    col = base * (sun + amb) + eBroad * 0.06 * F * aoR;
    if (vIsWheel > 0.5) {
      float rr = length(vRest.yz);
      float fall = 1.0 - smoothstep(0.012, 0.042, gPx);
      float bead = (1.0 - smoothstep(0.001, 0.005 + gPx, abs(rr - 0.25))) * 0.48
                 + (1.0 - smoothstep(0.001, 0.005 + gPx, abs(rr - 0.305))) * 0.58;
      float belt = abs(vRest.x);
      float grooves = 1.0 - smoothstep(0.003, 0.008 + gPx, abs(fract(belt * 22.0) - 0.5) * 0.045);
      float spdFade = 1.0 - smoothstep(2.0, 12.0, uCarLights.z);
      float ang = atan(vRest.y, vRest.z + 1e-5);
      float vBlock = 1.0 - smoothstep(0.004, 0.012 + gPx, abs(fract(ang * 6.5 + belt * 9.0) - 0.5) * 0.05);
      col *= 1.0 + bead * 0.45 * fall;
      if (abs(nLoc.x) < 0.55) {
        col *= 1.0 - (0.55 * grooves + 0.35 * vBlock * spdFade) * fall;
      }
      // Wet tire sheen in rain!
      col += eMid * F * uAtmo.z * 0.28 * aoR;
    }
  } else if (m < 4.5) {
    // --- RAYS Forged Satin Dark Titanium-Gunmetal Alloy Rims & Brushed Interior Trim ---
    vec3 base = uIsGlb > 0.5 ? vec3(0.14, 0.15, 0.17) : vec3(0.32, 0.30, 0.26);
    float F = 0.09 + 0.91 * pow(1.0 - ndv, 4.0);
    if (uInteriorPass > 0.5) {
      // Cool satin brushed magnesium/titanium inside cockpit (neutral cabin bounce, never orange-tinted!)
      vec3 cabRimAmb = amb * 1.15 + vec3(0.08, 0.09, 0.11) * (0.65 + 0.35 * ao);
      col = base * (sun * 0.65 + cabRimAmb) * 1.35 + vec3(0.18, 0.20, 0.24) * F * 0.45 * aoR
          + uSunCol * pow(max(dot(N, H), 0.0), 64.0) * 0.45 * carSunVis * sunDay;
    } else {
      col = base * (sun + amb) * 0.68 + eMid * mix(base * 1.4, vec3(0.62, 0.66, 0.72), F) * 0.64 * aoR
          + uSunCol * pow(max(dot(N, H), 0.0), 86.0) * 1.35 * carSunVis * sunDay;
      if (vIsWheel > 0.5) {
        float rr = length(vRest.yz);
        float lathe = cos(rr * 880.0) * (1.0 - smoothstep(0.002, 0.009, gPx));
        col *= 0.95 + 0.10 * lathe;
        vec3 blurred = base * 0.58 * (sun + amb) + eBroad * 0.28 * aoR;
        col = mix(col, blurred, sat((uCarLights.z - 8.0) / 26.0) * 0.45);
      }
    }
  } else if (m < 5.5) {
    // --- HID Projector Headlights (vertical glass lens ribs + bright projector core!) ---
    float ribs = 0.5 + 0.5 * cos(vRest.x * 360.0);
    float relief = (ribs - 0.45) * (1.0 - smoothstep(0.004, 0.018, gPx));
    float Fg = 0.10 + 0.90 * pow(1.0 - ndv, 4.5);
    vec3 core = vec3(0.88, 0.93, 1.00) * (0.72 + 6.8 * uCarLights.x) * (0.85 + 0.30 * relief);
    col = core + eSharp * Fg * 0.45;
  } else if (m < 6.5) {
    // --- Iconic R35 Glowing Deep Crimson LED Afterburner Rings (rich saturated red, zero pink washout!) ---
    float detail = 1.0 - smoothstep(0.004, 0.022, gPx);
    float optic = 0.80 + 0.20 * cos(vRest.x * 260.0) * cos(vRest.y * 260.0) * detail;
    float Fg = 0.05 + 0.95 * pow(1.0 - ndv, 5.0);
    float glow = (1.35 + 6.4 * uCarLights.y + 2.2 * uCarLights.x) * optic;
    col = vec3(1.55, 0.010, 0.006) * glow + eSharp * Fg * 0.10 + uSunCol * pow(rs, 240.0) * 0.55 * carSunVis * sunDay;
  } else if (m < 7.5) {
    // --- Faceted JDM Yellow Fog Lights & Amber Indicators ---
    float optic = 0.78 + 0.22 * cos(vRest.x * 240.0) * (1.0 - smoothstep(0.004, 0.020, gPx));
    float Fg = 0.08 + 0.92 * pow(1.0 - ndv, 4.0);
    col = vec3(1.12, 0.74, 0.07) * (0.55 + 4.8 * uCarLights.x) * optic + eMid * Fg * 0.32;
  } else if (m < 8.5) {
    // --- Mirror Chrome & Heat-Anodized Burnt Titanium Exhaust Tips! ---
    float F = 0.55 + 0.45 * pow(1.0 - ndv, 4.0);
    vec3 metalTint = vec3(0.76, 0.79, 0.84);
    float tipZone = smoothstep(-2.12, -2.26, vRest.z) * step(vRest.y, 0.36);
    metalTint = mix(metalTint, vec3(0.50, 0.62, 0.98), tipZone * 0.65);
    col = eSharp * metalTint * (0.72 + 0.42 * F) * aoR + metalTint * (sun + amb) * 0.28
        + uSunCol * sunSpec * 0.28 * carSunVis * sunDay
        + vec3(3.8, 1.25, 0.25) * uCarLights.w * tipZone;
  } else if (m < 9.5) {
    // --- Cross-Drilled Brake Rotor (brushed radial grain + glowing cherry-red downhill heat!) ---
    float rr = length(vRest.yz);
    float brushed = 0.86 + 0.14 * cos(rr * 640.0) * (1.0 - smoothstep(0.003, 0.014, gPx));
    col = vec3(0.32, 0.33, 0.36) * brushed * (sun + amb + eBroad * 0.6)
        + vec3(3.1, 0.48, 0.05) * uCarLights.y * sat(uCarLights.z / 28.0);
  } else if (m < 10.5) {
    // --- NISMO Crimson Red Alcantara / Recaro Seat Bolsters / Aero Red Pinstripe ---
    float F = 0.04 + 0.96 * pow(1.0 - ndv, 4.2);
    float grain = 0.92 + 0.08 * vnoise(vRest.xz * 240.0 + vRest.y * 190.0);
    vec3 redAlb = vec3(0.68, 0.025, 0.030) * grain;
    col = redAlb * (sun + amb * 1.15) * (0.78 + 0.22 * ndv)
        + eBroad * mix(redAlb, vec3(0.85, 0.18, 0.18), F) * 0.24 * aoR
        + uSunCol * pow(max(dot(N, H), 0.0), 48.0) * 0.30 * carSunVis * sunDay;
  } else if (m < 11.5) {
    // --- Dark Charcoal Alcantara / Stitched Leather Cabin Interior ---
    float F = 0.04 + 0.96 * pow(1.0 - ndv, 3.8);
    float grain = 0.90 + 0.10 * vnoise(vRest.xz * 210.0 + vRest.y * 210.0);
    vec3 cabAlb = vec3(0.045, 0.048, 0.054) * grain;
    vec3 cabAmb = amb * 1.35 + vec3(0.020, 0.023, 0.030) * (0.6 + 0.4 * ao);
    col = cabAlb * (sun * 0.85 + cabAmb) + eBroad * 0.15 * F * aoR
        + uSunCol * pow(max(dot(N, H), 0.0), 26.0) * 0.15 * carSunVis * sunDay;
  } else if (m < 12.5) {
    // --- Gloss Piano-Black Console / Mirror Housing / Window Pillars ---
    float F = 0.05 + 0.95 * pow(1.0 - ndv, 4.8);
    col = vec3(0.016, 0.018, 0.022) * (sun + amb) + eSharp * (0.24 + 0.82 * F) * aoR
        + uSunCol * pow(rs, 220.0) * 1.4 * carSunVis * sunDay;
  } else if (m < 13.5) {
    // --- Brembo Metallic Copper-Gold Racing Brake Caliper ---
    float F = 0.12 + 0.88 * pow(1.0 - ndv, 4.0);
    vec3 gold = vec3(0.76, 0.42, 0.06);
    col = gold * (sun + amb) * 0.72 + eMid * mix(gold, vec3(1.0, 0.84, 0.48), F) * 0.62 * aoR
        + uSunCol * pow(max(dot(N, H), 0.0), 96.0) * 1.1 * carSunVis * sunDay;
  } else if (m < 14.5) {
    // --- Non-Emissive Brushed Anodized Show-Plate (sleek carbon frame + satin silver plate + subtle NISMO crimson stripe, ZERO bloom!) ---
    float px = clamp((vRest.x + 0.185) / 0.37, 0.0, 1.0);
    float py = clamp((vRest.y - 0.818) / 0.068, 0.0, 1.0);
    float border = step(0.025, px) * step(px, 0.975) * step(0.06, py) * step(py, 0.94);
    float redStripe = border * step(0.10, py) * step(py, 0.22) * step(0.06, px) * step(px, 0.94);
    float boltL = 1.0 - smoothstep(0.016, 0.024, length(vec2((px - 0.14) * 3.0, py - 0.82)));
    float boltR = 1.0 - smoothstep(0.016, 0.024, length(vec2((px - 0.86) * 3.0, py - 0.82)));
    vec3 plateFace = mix(vec3(0.74, 0.76, 0.79), vec3(0.62, 0.03, 0.04), redStripe);
    plateFace = mix(plateFace, vec3(0.14, 0.15, 0.17), max(boltL, boltR) * 0.75);
    vec3 plateAlb = mix(vec3(0.05, 0.055, 0.065), plateFace, border);
    float F = 0.04 + 0.96 * pow(1.0 - ndv, 4.5);
    col = plateAlb * (sun * 0.55 + amb * 0.78 + vec3(0.06) * uCarLights.x) + eMid * F * 0.14 * aoR;
  } else {
    // --- Deep Glossy Ruby-Red Polycarbonate Taillight Outer Housing (rich dark ruby, vivid brake glow!) ---
    float Fg = 0.06 + 0.94 * pow(1.0 - ndv, 5.0);
    vec3 ruby = vec3(0.26, 0.004, 0.006);
    float brakeSpill = (0.18 + 1.15 * uCarLights.y + 0.35 * uCarLights.x);
    col = ruby * (sun * 0.72 + amb * 0.80) + vec3(0.75, 0.010, 0.006) * brakeSpill
        + eSharp * (0.05 + 0.36 * Fg) + uSunCol * pow(rs, 280.0) * 1.4 * carSunVis * sunDay;
  }

  col = applyHaze(col, rd, dist, vWorld.y);
  float alpha = 1.0;
  if (uGlassPass > 0.5 && m > 1.5 && m < 2.5) {
    // Physical tinted glass transparency: clearly reveals the 1:1 R35 interior through the windows!
    float Fg = 0.08 + 0.92 * pow(1.0 - ndv, 4.5);
    alpha = clamp(0.26 + 0.62 * Fg, 0.26, 0.88);
  }
  o = vec4(col, alpha);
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
uniform sampler2D uDepthTex;
uniform vec2 uTexel;
uniform float uExposure;
uniform float uBloomK;
uniform float uSpeedBlur;
uniform vec3 uGrade;      // x: saturation, y: contrast, z: warmShift
uniform vec4 uSunScreen;  // xy: screen UV of sun, z: facing (0..1), w: veil intensity
uniform vec3 uSunVeilCol; // sun veil / streak tint
uniform float uTime;
uniform vec4 uRainCfg;    // x: rainLevel (0..1), y: aspect, z: windSlant, w: speedKmh/100
uniform vec4 uPhotoDof;   // x: bokehStrength (0=off, 0..1), y: focusDist (m), z: near (0.28), w: far (36000)
out vec4 o;

vec3 aces(vec3 x){
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}
float phash(vec2 p){
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float linDepth(float z, float nearP, float farP){
  float ndc = z * 2.0 - 1.0;
  return (2.0 * nearP * farP) / max(0.0001, (farP + nearP - ndc * (farP - nearP)));
}
// Perceptual HDR-safe luma (Reinhard-compressed so bright headlights/sky don't skew FXAA edge weights!)
float fxLuma(vec3 c){
  vec3 t = c / (vec3(1.0) + max(c, vec3(0.0)));
  return dot(sqrt(max(t, vec3(0.0))), vec3(0.299, 0.587, 0.114));
}
vec3 sampleFxaa(vec2 uv, vec3 rgbM){
  vec2 px = uTexel;
  if (px.x <= 0.0) return rgbM;
  vec3 rgbNW = texture(uScene, uv + vec2(-px.x, -px.y)).rgb;
  vec3 rgbNE = texture(uScene, uv + vec2( px.x, -px.y)).rgb;
  vec3 rgbSW = texture(uScene, uv + vec2(-px.x,  px.y)).rgb;
  vec3 rgbSE = texture(uScene, uv + vec2( px.x,  px.y)).rgb;

  float lumaM  = fxLuma(rgbM);
  float lumaNW = fxLuma(rgbNW);
  float lumaNE = fxLuma(rgbNE);
  float lumaSW = fxLuma(rgbSW);
  float lumaSE = fxLuma(rgbSE);

  float lumaMin = min(lumaM, min(min(lumaNW, lumaNE), min(lumaSW, lumaSE)));
  float lumaMax = max(lumaM, max(max(lumaNW, lumaNE), max(lumaSW, lumaSE)));
  if (lumaMax - lumaMin < max(0.035, lumaMax * 0.10)) return rgbM;

  vec2 dir;
  dir.x = -((lumaNW + lumaNE) - (lumaSW + lumaSE));
  dir.y =  ((lumaNW + lumaSW) - (lumaNE + lumaSE));
  float dirReduce = max((lumaNW + lumaNE + lumaSW + lumaSE) * 0.03125, 0.0078125);
  float rcpDirMin = 1.0 / (min(abs(dir.x), abs(dir.y)) + dirReduce);
  dir = clamp(dir * rcpDirMin, vec2(-6.0), vec2(6.0)) * px;

  vec3 rgbA = 0.5 * (
    texture(uScene, uv + dir * (1.0 / 3.0 - 0.5)).rgb +
    texture(uScene, uv + dir * (2.0 / 3.0 - 0.5)).rgb
  );
  vec3 rgbB = rgbA * 0.5 + 0.25 * (
    texture(uScene, uv + dir * -0.5).rgb +
    texture(uScene, uv + dir *  0.5).rgb
  );
  float lumaB = fxLuma(rgbB);
  return (lumaB < lumaMin || lumaB > lumaMax) ? rgbA : rgbB;
}

void main(){
  vec2 uv = vUv;
  vec3 col = texture(uScene, uv).rgb;
  float rainLv = uRainCfg.x;

  // Strada Photo Mode: 16-tap golden-angle Bokeh Depth-of-Field (with FXAA on crisp in-focus car silhouettes!)
  if (uPhotoDof.x > 0.001) {
    float nearP = max(0.05, uPhotoDof.z);
    float farP  = max(100.0, uPhotoDof.w);
    float z0 = texture(uDepthTex, uv).r;
    float d0 = linDepth(z0, nearP, farP);
    float fDist = max(1.2, uPhotoDof.y);
    float coc = clamp(abs(d0 - fDist) / max(fDist * 0.85, d0 * 0.55 + 1.8), 0.0, 1.0) * uPhotoDof.x;
    if (coc > 0.015) {
      float asp = max(0.5, uRainCfg.y);
      vec2 rad = vec2(coc * 0.016 / asp, coc * 0.016);
      vec2 dir = vec2(1.0, 0.0);
      vec3 acc = col * col;
      float wSum = 1.0;
      for (int i = 1; i <= 16; i++) {
        float rf = sqrt(float(i) / 16.0);
        vec2 suv = clamp(uv + dir * rad * rf, vec2(0.002), vec2(0.998));
        float ds = linDepth(texture(uDepthTex, suv).r, nearP, farP);
        float sCoc = clamp(abs(ds - fDist) / max(fDist * 0.85, ds * 0.55 + 1.8), 0.0, 1.0) * uPhotoDof.x;
        // Prevent crisp foreground car from bleeding into background blur
        float w = (ds >= d0 - 0.35 ? 1.0 : smoothstep(0.0, coc, sCoc)) * (1.0 - 0.35 * rf);
        vec3 sc = texture(uScene, suv).rgb;
        acc += sc * sc * w;
        wSum += w;
        dir = mat2(-0.737369, 0.67549, -0.67549, -0.737369) * dir;
      }
      col = sqrt(max(acc / max(wSum, 0.001), vec3(0.0)));
    } else {
      col = sampleFxaa(uv, col);
    }
  } else {
    col = sampleFxaa(uv, col);
    if (uSpeedBlur > 0.002) {
      // Radial touge speed blur near screen edges at high speed
      vec2 dir = uv - vec2(0.5, 0.52);
      float edge = smoothstep(0.18, 0.72, length(dir));
      vec2 stepUV = dir * uSpeedBlur * edge;
      vec3 acc = col;
      for (int i = 1; i <= 3; i++) {
        acc += texture(uScene, uv - stepUV * (float(i) * 0.32)).rgb;
      }
      col = acc * 0.25;
    }
  }

  // Multi-scale Bloom + subtle film halation + Low-Sun style horizontal anamorphic lens streak!
  // Stronger glossy wet bloom on wet asphalt reflections & taillights in rain!
  vec3 b1 = texture(uBloom1, uv).rgb;
  vec3 b2 = texture(uBloom2, uv).rgb;
  vec3 blm = b1 * 0.65 + b2 * 0.85;
  vec3 streak = (
    texture(uBloom2, uv + vec2(-0.045, 0.0)).rgb * 0.18 +
    texture(uBloom2, uv + vec2(-0.022, 0.0)).rgb * 0.32 +
    texture(uBloom2, uv + vec2( 0.022, 0.0)).rgb * 0.32 +
    texture(uBloom2, uv + vec2( 0.045, 0.0)).rgb * 0.18
  );
  float bloomBoost = uBloomK * (1.0 + rainLv * 0.38);
  col += blm * bloomBoost;
  col += blm * vec3(1.0, 0.28, 0.12) * bloomBoost * 0.22;
  col += min(streak, vec3(3.5)) * mix(uSunVeilCol, vec3(0.68, 0.82, 1.0), rainLv * 0.65) * bloomBoost * (0.16 + rainLv * 0.10);

  // Low-Sun Atmospheric Sun Veil (faded cleanly during rain clouds!)
  if (uSunScreen.z > 0.01 && uSunScreen.w > 0.001 && rainLv < 0.75) {
    vec2 sd = (uv - uSunScreen.xy) * vec2(1.0, 0.75);
    float d2 = dot(sd, sd);
    float veilWide = exp(-d2 * 2.2) * 0.065 + exp(-d2 * 14.0) * 0.14;
    col += uSunVeilCol * veilWide * uSunScreen.z * uSunScreen.w * (1.0 - rainLv * 0.9);
  }

  // Exposure + Rain Overcast Mood Grading + White Balance + ACES Filmic Tone Mapping
  float rainExp = mix(1.0, 0.84, rainLv);
  col *= uExposure * rainExp;
  vec3 wb = vec3(1.0 + uGrade.z * 0.10, 1.0, 1.0 - uGrade.z * 0.12);
  wb = mix(wb, vec3(0.92, 0.98, 1.08), rainLv * 0.65); // moody overcast cool wet cast
  col *= wb;
  col = aces(col);
  col = pow(col, vec3(1.0 / 2.2));

  // Saturation + Film S-curve + Lifted cinematic blacks + Rain Shadow Contrast + Vignette
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(lum), col, uGrade.x * mix(1.0, 0.88, rainLv));
  col = mix(col, col * col * (3.0 - 2.0 * col), uGrade.y + rainLv * 0.08);
  col *= mix(vec3(1.0), vec3(0.92, 0.97, 1.06), rainLv * (1.0 - smoothstep(0.0, 0.55, lum)) * 0.55);
  col = col * 0.985 + vec3(0.012, 0.013, 0.016);

  // Subtle multi-layer distant atmospheric rain curtains (irregular wind-blown sheets, Low-Sun adaptePost style!)
  if (rainLv > 0.04) {
    float asp = max(0.5, uRainCfg.y);
    float gust = uRainCfg.z + 0.045 * sin(uTime * 0.9 + uv.x * 3.1) + 0.025 * cos(uTime * 1.7 + uv.y * 2.4);
    float spdBoost = 1.0 + uRainCfg.w * 0.65;
    float rainMask = 0.0;
    // Far misty rain sheet (soft fine streaks)
    vec2 q1 = vec2((uv.x + uv.y * gust) * asp * 165.0, uv.y * 4.2 + uTime * (6.8 * spdBoost));
    vec2 id1 = floor(q1), f1 = fract(q1);
    float h1 = phash(id1 + vec2(floor(uTime * 0.35) * 13.7, 3.1));
    float l1 = step(0.945 - rainLv * 0.055, h1) * smoothstep(0.0, 0.38, f1.y) * (1.0 - smoothstep(0.45, 1.0, f1.y))
             * (1.0 - smoothstep(0.0, 0.16, abs(f1.x - (0.35 + 0.3 * fract(h1 * 17.3)))));
    // Mid-field varied rain streaks (staggered random lengths & brightness)
    vec2 q2 = vec2((uv.x + uv.y * (gust * 1.18)) * asp * 82.0, uv.y * 2.3 + uTime * (5.2 * spdBoost));
    vec2 id2 = floor(q2), f2 = fract(q2);
    float h2 = phash(id2 + vec2(floor(uTime * 0.5) * 7.3, 9.7));
    float len2 = 0.35 + 0.55 * fract(h2 * 31.1);
    float l2 = step(0.962 - rainLv * 0.048, h2) * smoothstep(0.0, 0.25, f2.y) * (1.0 - smoothstep(len2, min(1.0, len2 + 0.25), f2.y))
             * (1.0 - smoothstep(0.0, 0.11, abs(f2.x - (0.28 + 0.44 * fract(h2 * 11.7)))));
    // Subtle drifting rain-mist veil across lower horizon
    float mist = (0.5 + 0.5 * sin(uv.x * 5.2 + uTime * 0.55) * cos(uv.y * 3.8 - uTime * 0.25)) * smoothstep(0.15, 0.85, 1.0 - uv.y);
    rainMask = (l1 * 0.12 + l2 * 0.18) * (0.45 + 0.65 * rainLv);
    col = mix(col, vec3(0.76, 0.83, 0.90), rainMask);
    col = mix(col, vec3(0.42, 0.48, 0.55), mist * rainLv * 0.075);
  }

  vec2 vig = (uv - 0.5) * vec2(1.4, 1.0);
  col *= 1.0 - (0.20 + rainLv * 0.07) * smoothstep(0.28, 1.15, dot(vig, vig));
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

  // 1) Live Digital Instrument Cluster & R35 Polyphony Digital MFD (always upright left-to-right in both LHD & RHD!)
  if ((matId > 4.5 && matId < 5.5) || matId > 8.5) {
    float cx = vMeta.x;
    if (uMirrorX < 0.0) {
      if (matId < 5.5)      cx = 1.0 - cx; // full-width [0..1] cluster
      else if (matId < 9.5) cx = 0.5 - cx; // R35 NISMO cluster [0..0.5]
      else                  cx = 1.5 - cx; // R35 Polyphony MFD [0.5..1.0]
    }
    vec4 ct = texture(uClusterTex, vec2(clamp(cx, 0.001, 0.999), vMeta.y));
    vec3 screenCol = pow(max(ct.rgb, vec3(0.005)), vec3(1.65)) * mix(1.35, 1.05, uAtmo.y);
    float fres = pow(1.0 - max(dot(N, V), 0.0), 4.0);
    screenCol += (uSkyHorizon * 0.14 + vec3(0.04)) * fres * (1.0 - uAtmo.y * 0.7);
    o = vec4(screenCol, 1.0);
    return;
  }

  // 2) Live Rearview & Adjustable Left/Right Side Mirror Glass (6=center, 7=driver-side, 8=passenger-side)
  if (matId > 5.5 && matId < 8.5) {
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

  // Live cubemap reflections on hood clearcoat, side mirror housings, infotainment screen & chrome trim!
  vec3 Rck = reflect(-V, N);
  vec3 envRefl = doux(envSample(Rck, mix(0.25, 3.8, rough)), 0.22);
  envRefl *= mix(1.0, 0.35, uAtmo.y) * (1.0 - rough) * (0.22 + 0.85 * fres) * sunThroughGlass;

  vec3 col = diffCol * (amb + sunLit + dashNightGlow)
           + specCol * (uSunCol * spec * sunThroughGlass * mix(1.0, 0.18, uAtmo.y) + envRefl * (0.42 + 0.65 * metallic));

  // Emissive accents (climate control LED rings, push-start button glow, infotainment subtle backlight!)
  if (vMeta.w > 0.01) {
    col += baseCol * vMeta.w * mix(0.55, 1.45, uAtmo.y);
  }
  o = vec4(col, 1.0);
}
`;

// ======================== STRADA-INSPIRED 3D CURVED LAMINATED WINDSHIELD GLAZING + 3D GPU WIPERS + FISSURES ========================
export const WINDSHIELD_VS = HEAD + `
layout(location=0) in vec3 aPos; // cockpit eye-relative curved windshield meters
layout(location=1) in vec3 aNrm;
layout(location=2) in vec2 aUv;  // u: 0..1 left-to-right, v: 0..1 bottom-to-top
uniform mat4 uViewProj;
uniform vec3 uCamPos;
uniform vec3 uFwd;
uniform vec3 uRight;
uniform vec3 uUp;
uniform vec3 uOffset;
uniform float uMirrorX;
out vec3 vWorld;
out vec3 vLocal;
out vec3 vNrm;
out vec2 vUv;
void main(){
  vec3 lp = aPos;
  vec3 ln = aNrm;
  lp.x *= uMirrorX;
  ln.x *= uMirrorX;
  lp += uOffset;
  vec3 wp = uCamPos + uRight * lp.x + uUp * lp.y + uFwd * lp.z;
  vec3 wn = normalize(uRight * ln.x + uUp * ln.y + uFwd * ln.z);
  vWorld = wp;
  vLocal = lp;
  vNrm = wn;
  vUv = vec2(uMirrorX < 0.0 ? (1.0 - aUv.x) : aUv.x, aUv.y);
  gl_Position = uViewProj * vec4(wp, 1.0);
}
`;

export const WINDSHIELD_FS = HEAD + COMMON_GLSL + `
uniform vec4 uWiperState; // x: sweep01 (0=rest, 1=full arc), y: cyclePhase (0..1), z: rainRate (0..1), w: wetClock (sec)
uniform vec4 uGlassMeta;  // x: speedNorm (0..1), y: glassCrack (0..1), z: wiperActive (0/1), w: aspect (glass W/H ~2.2)
in vec3 vWorld;
in vec3 vLocal;
in vec3 vNrm;
in vec2 vUv;
out vec4 o;

// Exact Strada cockpit-weather.js wiper sweep & time-since-wipe clear trail math!
float wipeArc(vec2 p, vec2 piv, float aLo, float aSpan, float rIn, float rOut, float phase, float isAct, out float bladeMask) {
  vec2 d = p - piv;
  float r = length(d);
  float ang = atan(d.y, d.x);
  // Current physical wiper blade angle (0 = parked right-low, 1 = full counter-clockwise arc)
  float curA = aLo + uWiperState.x * aSpan;
  vec2 dirB = vec2(cos(curA), sin(curA));
  vec2 nrmB = vec2(-dirB.y, dirB.x);
  float along = dot(d, dirB);
  float perp = abs(dot(d, nrmB));
  // Tapered wiper rubber blade + slender wiper arm silhouette
  float onBlade = smoothstep(rIn, rIn + 0.02, along) * (1.0 - smoothstep(rOut - 0.01, rOut + 0.01, along))
                * (1.0 - smoothstep(0.0085, 0.0145, perp));
  float onArm   = smoothstep(0.0, 0.02, along) * (1.0 - smoothstep(rIn + 0.03, rIn + 0.05, along))
                * (1.0 - smoothstep(0.0055, 0.010, perp));
  bladeMask = max(onBlade, onArm);

  if (isAct < 0.5) return 0.0;
  float h = (ang - aLo) / max(0.01, aSpan);
  float inFan = smoothstep(rIn - 0.012, rIn + 0.012, r) * (1.0 - smoothstep(rOut - 0.015, rOut + 0.015, r))
              * smoothstep(-0.015, 0.015, h) * (1.0 - smoothstep(0.99, 1.02, h));
  float crossing = acos(clamp(1.0 - 2.0 * clamp(h, 0.0, 1.0), -1.0, 1.0)) / 6.2831853;
  float dtPass = min(fract(phase - crossing), fract(phase + crossing));
  float microStreak = 0.91 + 0.09 * sin(r * 420.0 + sin(r * 110.0));
  return inFan * microStreak * (0.98 - 0.58 * smoothstep(0.015, 0.82, dtPass));
}

// Multi-layer optical raindrops with airflow speed-drift & downward/upward trails!
vec4 glassDrops(vec2 p, float clk, float spd, vec2 grid) {
  vec2 f = p * grid;
  vec2 cell = floor(f);
  vec2 q = fract(f) - 0.5;
  float h1 = hash21(cell);
  float h2 = hash21(cell + vec2(17.3, 31.7));
  float t = fract(clk * (0.36 + h1 * 0.42) + h2);
  float life = smoothstep(0.0, 0.05, t) * (1.0 - smoothstep(0.78, 1.0, t));
  // Gravity pulls drops down at low speed; aerodynamic slipstream pushes drops UP glass above ~65 km/h!
  float drift = t * t * (0.34 - spd * 0.68);
  vec2 ctr = vec2((h1 - 0.5) * 0.54 + 0.025 * sin(clk * 9.0 + h1 * 19.0), (h2 - 0.5) * 0.34 - drift);
  vec2 dp = q - ctr;
  dp.y *= mix(1.12, 0.55, t);
  float sz = 0.055 + 0.095 * h2;
  vec2 d = dp / max(0.02, sz);
  float bead = (1.0 - smoothstep(0.55, 1.0, dot(d, d))) * life * step(0.24, h1);
  float trail = (1.0 - smoothstep(0.10, 0.34, abs(d.x))) * smoothstep(0.35, 1.35, d.y * sign(drift + 0.0001)) * life * 0.42;
  return vec4(d.xy, bead, trail);
}

void main(){
  vec3 V = normalize(uCam - vWorld);
  vec3 N = normalize(vNrm);
  if (dot(N, V) < 0.0) N = -N;
  float ndv = sat(dot(N, V));
  float rain = uWiperState.z;
  float clk  = uWiperState.w;
  float spd  = uGlassMeta.x;
  float crack = uGlassMeta.y;
  float asp  = max(1.4, uGlassMeta.w);

  // Metric-proportioned windshield plane coordinates (x in -asp/2..+asp/2, y in 0..1)
  vec2 p = vec2((vUv.x - 0.5) * asp, vUv.y);
  float edge = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));

  // 1) Ceramic black frit border & top green-grey sunshade tint strip (Strada cockpit-weather.js!)
  float frit = (1.0 - smoothstep(0.006, 0.022, edge)) * 0.68;
  float topShade = smoothstep(0.84, 0.99, vUv.y) * 0.24;

  // 2) Subtle sunlit dashboard-top internal reflection across lower curved glass!
  float sunVis = mix(1.0, 0.12, uAtmo.y) * (1.0 - rain * 0.65);
  float dashBand = (1.0 - smoothstep(0.04, 0.34, vUv.y)) * (1.0 - smoothstep(0.36, 0.52, abs(vUv.x - 0.5)));
  float vents = 0.5 + 0.5 * sin(vUv.x * 95.0) * smoothstep(0.05, 0.12, vUv.y) * (1.0 - smoothstep(0.14, 0.22, vUv.y));
  float dashAlpha = dashBand * (0.045 + 0.022 * vents) * sunVis;
  vec3 dashCol = (uSkyHorizon * 0.45 + uSunCol * 0.28) * (0.65 + 0.35 * vents);

  // 3) Dual 3D GPU Wiper Blades + Synchronized Clean-Sweep Mask!
  float b1 = 0.0, b2 = 0.0;
  float c1 = wipeArc(p, vec2(-0.42, -0.05), 0.10, 1.48, 0.16, 1.04, uWiperState.y, uGlassMeta.z, b1);
  float c2 = wipeArc(p, vec2( 0.24, -0.05), 0.08, 1.38, 0.14, 0.96, uWiperState.y, uGlassMeta.z, b2);
  float blade = max(b1, b2);
  float wiped = max(c1, c2);

  // Base clear automotive glass tint + faint Fresnel sky glint
  float fres = pow(1.0 - ndv, 4.0);
  vec3 glassRgb = mix(vec3(0.06, 0.10, 0.13), vec3(0.02, 0.07, 0.09), topShade)
                + (uSkyHorizon * 0.35 + uSunCol * pow(max(dot(reflect(-V, N), uSunDir), 0.0), 32.0) * 0.30) * fres * (1.0 - uAtmo.y * 0.65);
  float alpha = 0.015 + topShade + frit + dashAlpha;
  glassRgb = mix(glassRgb, dashCol, sat(dashAlpha * 5.0));

  // 4) Raindrops & water film strictly synchronized with wiper clean-sweep!
  if (rain > 0.02) {
    float wetFilm = rain * (1.0 - wiped * 0.88);
    vec4 d1 = glassDrops(p, clk, spd, vec2(11.0, 9.5));
    vec4 d2 = glassDrops(p + vec2(0.37, 0.21), clk * 1.32, spd * 1.15, vec2(21.0, 18.0));
    float bead = sat(d1.b * 0.95 + d2.b * 0.72) * wetFilm;
    float trail = sat(d1.a * 0.75 + d2.a * 0.45) * wetFilm;
    vec2 refr = (d1.xy * d1.b + d2.xy * d2.b * 0.6);
    float specDrop = smoothstep(-0.3, 0.85, dot(normalize(vec3(refr, 0.65)), normalize(vec3(0.25, 0.75, 0.6))));
    vec3 dropLit = mix(vec3(0.06, 0.09, 0.13), (uSkyHorizon * 1.15 + uSunCol * 0.45 + vec3(0.25)) * mix(1.0, 0.45, uAtmo.y), specDrop);
    // Subtle dark refractive lower rim + bright upper caustic glint per droplet!
    float dAlpha = bead * 0.56 + trail * 0.18 + wetFilm * 0.045;
    glassRgb = mix(glassRgb, dropLit, sat(bead * 1.35 + trail * 0.5));
    alpha += dAlpha;
  }

  // 5) Spiderweb Laminated Glass Impact Fissures (when damaged by hard collision!)
  if (crack > 0.05) {
    vec2 cp = p - vec2(0.22, 0.34);
    float r = length(cp);
    float ang = atan(cp.y, cp.x);
    float jitterA = sin(r * 24.0 + ang * 3.0) * 0.07;
    float spokes = 1.0 - smoothstep(0.0, 0.055, abs(fract(ang * 2.85 + jitterA) - 0.5));
    float rings  = 1.0 - smoothstep(0.0, 0.050, abs(fract(r * 11.5 + sin(ang * 6.0) * 0.10) - 0.5));
    float reach  = 0.14 + 0.58 * crack;
    float web = max(spokes * (1.0 - smoothstep(0.04, reach, r)),
                    rings * 0.78 * (1.0 - smoothstep(0.02, reach * 0.82, r)));
    float core = 1.0 - smoothstep(0.0, 0.045 * crack + 0.015, r);
    float fMask = sat((web + core * 0.85) * crack * 1.35);
    vec3 crackCol = mix(vec3(0.18, 0.22, 0.26), vec3(0.85, 0.92, 0.98) * mix(1.1, 0.45, uAtmo.y), 0.55 + 0.45 * sin(ang * 9.0));
    glassRgb = mix(glassRgb, crackCol, fMask);
    alpha = max(alpha, fMask * 0.78);
  }

  // 6) Composite Crisp Solid 3D Wiper Blades & Arms on top of glass!
  if (blade > 0.05 && (uGlassMeta.z > 0.5 || uWiperState.x > 0.02)) {
    vec3 bladeCol = vec3(0.032, 0.034, 0.038) * (0.65 + 0.55 * mix(1.0, 0.35, uAtmo.y)) + uSkyHorizon * 0.06;
    glassRgb = mix(glassRgb, bladeCol, blade);
    alpha = max(alpha, blade * 0.96);
  }

  // Crisp ceramic frit edge darkening
  if (frit > 0.02) {
    glassRgb = mix(glassRgb, vec3(0.015, 0.017, 0.020), frit);
  }

  o = vec4(glassRgb, sat(alpha));
}
`;



