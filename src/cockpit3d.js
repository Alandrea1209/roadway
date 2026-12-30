// True 3D First-Person WebGL 2 Cockpit Geometry & Live Digital Cluster Renderer
// Inspired directly by real Toyota GR86 helmet-cam POV:
// - Sculpted 3D A-pillars, matte leather multi-tier dash, satin silver trim, round turbine vents,
//   8-inch glossy infotainment screen, 3 rotary LED climate dials, red push-start, painted hood lip,
//   hanging live rearview mirror + right exterior mirror, 3D torus wheel + racing gloves + animated 6MT shifter!
// - Full custom 3D cockpits for all 7 vehicles: JDM Coupe, 4x4 SUV, Taiwan Blue Truck, Dump/Cargo Trucks,
//   Superbike (clip-ons + gold Ohlins fork caps + TFT + twin mirrors), and 150 Scooter!

function makeCockpitBuilder() {
  const verts = []; // 14 floats per vert: pos(3), nrm(3), col+ao(4), uv+mat+glow(4)
  const idx = [];

  const pushVert = (px, py, pz, nx, ny, nz, r, g, b, ao, u, v, mat, glow) => {
    const id = verts.length / 14;
    verts.push(px, py, pz, nx, ny, nz, r, g, b, ao, u, v, mat, glow);
    return id;
  };

  const quad = (p0, p1, p2, p3, r, g, b, ao = 0.85, mat = 0, glow = 0, uv = null) => {
    const ax = p1[0] - p0[0], ay = p1[1] - p0[1], az = p1[2] - p0[2];
    const bx = p2[0] - p0[0], by = p2[1] - p0[1], bz = p2[2] - p0[2];
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    const u0 = uv ? uv[0] : 0, v0 = uv ? uv[1] : 0;
    const u1 = uv ? uv[2] : 1, v1 = uv ? uv[3] : 0;
    const u2 = uv ? uv[4] : 1, v2 = uv ? uv[5] : 1;
    const u3 = uv ? uv[6] : 0, v3 = uv ? uv[7] : 1;
    const i0 = pushVert(p0[0], p0[1], p0[2], nx, ny, nz, r, g, b, ao, u0, v0, mat, glow);
    const i1 = pushVert(p1[0], p1[1], p1[2], nx, ny, nz, r, g, b, ao, u1, v1, mat, glow);
    const i2 = pushVert(p2[0], p2[1], p2[2], nx, ny, nz, r, g, b, ao, u2, v2, mat, glow);
    const i3 = pushVert(p3[0], p3[1], p3[2], nx, ny, nz, r, g, b, ao, u3, v3, mat, glow);
    idx.push(i0, i1, i2, i0, i2, i3);
  };

  // Oriented 3D box (rx, ry, rz Euler angles in radians)
  const box = (cx, cy, cz, sx, sy, sz, r, g, b, ao = 0.85, mat = 0, glow = 0, rx = 0, ry = 0, rz = 0) => {
    const rot = (x, y, z) => {
      if (rz) { const c = Math.cos(rz), s = Math.sin(rz); const nx = x * c - y * s; y = x * s + y * c; x = nx; }
      if (rx) { const c = Math.cos(rx), s = Math.sin(rx); const ny = y * c - z * s; z = y * s + z * c; y = ny; }
      if (ry) { const c = Math.cos(ry), s = Math.sin(ry); const nx = x * c + z * s; z = -x * s + z * c; x = nx; }
      return [cx + x, cy + y, cz + z];
    };
    const faces = [
      [[-sx, -sy,  sz], [ sx, -sy,  sz], [ sx,  sy,  sz], [-sx,  sy,  sz]], // +Z
      [[ sx, -sy, -sz], [-sx, -sy, -sz], [-sx,  sy, -sz], [ sx,  sy, -sz]], // -Z (facing driver!)
      [[ sx, -sy,  sz], [ sx, -sy, -sz], [ sx,  sy, -sz], [ sx,  sy,  sz]], // +X
      [[-sx, -sy, -sz], [-sx, -sy,  sz], [-sx,  sy,  sz], [-sx,  sy, -sz]], // -X
      [[-sx,  sy,  sz], [ sx,  sy,  sz], [ sx,  sy, -sz], [-sx,  sy, -sz]], // +Y (top)
      [[-sx, -sy, -sz], [ sx, -sy, -sz], [ sx, -sy,  sz], [-sx, -sy,  sz]], // -Y (bottom)
    ];
    for (const f of faces) {
      quad(rot(...f[0]), rot(...f[1]), rot(...f[2]), rot(...f[3]), r, g, b, ao, mat, glow);
    }
  };

  // Smooth 3D cylinder / tapered tube along arbitrary segment pA -> pB
  const tube = (pA, pB, rA, rB, segs, r, g, b, ao = 0.85, mat = 0, glow = 0, capA = true, capB = true) => {
    const dx = pB[0] - pA[0], dy = pB[1] - pA[1], dz = pB[2] - pA[2];
    const len = Math.hypot(dx, dy, dz) || 1;
    const ax = dx / len, ay = dy / len, az = dz / len;
    // Build orthonormal basis (u, v) perpendicular to axis a
    let ux = 0, uy = 1, uz = 0;
    if (Math.abs(ay) > 0.9) { ux = 1; uy = 0; uz = 0; }
    let vx = ay * uz - az * uy, vy = az * ux - ax * uz, vz = ax * uy - ay * ux;
    const vl = Math.hypot(vx, vy, vz) || 1;
    vx /= vl; vy /= vl; vz /= vl;
    ux = vy * az - vz * ay; uy = vz * ax - vx * az; uz = vx * ay - vy * ax;

    const ringA = [], ringB = [];
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      const nx = ux * ca + vx * sa, ny = uy * ca + vy * sa, nz = uz * ca + vz * sa;
      ringA.push(pushVert(pA[0] + nx * rA, pA[1] + ny * rA, pA[2] + nz * rA, nx, ny, nz, r, g, b, ao, 0, 0, mat, glow));
      ringB.push(pushVert(pB[0] + nx * rB, pB[1] + ny * rB, pB[2] + nz * rB, nx, ny, nz, r, g, b, ao, 0, 0, mat, glow));
    }
    for (let i = 0; i < segs; i++) {
      idx.push(ringA[i], ringA[i + 1], ringB[i + 1], ringA[i], ringB[i + 1], ringB[i]);
    }
    if (capA && rA > 0.002) {
      const cA = pushVert(pA[0], pA[1], pA[2], -ax, -ay, -az, r, g, b, ao, 0, 0, mat, glow);
      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
        const p0x = pA[0] + (ux * Math.cos(a0) + vx * Math.sin(a0)) * rA;
        const p0y = pA[1] + (uy * Math.cos(a0) + vy * Math.sin(a0)) * rA;
        const p0z = pA[2] + (uz * Math.cos(a0) + vz * Math.sin(a0)) * rA;
        const p1x = pA[0] + (ux * Math.cos(a1) + vx * Math.sin(a1)) * rA;
        const p1y = pA[1] + (uy * Math.cos(a1) + vy * Math.sin(a1)) * rA;
        const p1z = pA[2] + (uz * Math.cos(a1) + vz * Math.sin(a1)) * rA;
        const v0 = pushVert(p0x, p0y, p0z, -ax, -ay, -az, r, g, b, ao, 0, 0, mat, glow);
        const v1 = pushVert(p1x, p1y, p1z, -ax, -ay, -az, r, g, b, ao, 0, 0, mat, glow);
        idx.push(cA, v1, v0);
      }
    }
    if (capB && rB > 0.002) {
      const cB = pushVert(pB[0], pB[1], pB[2], ax, ay, az, r, g, b, ao, 0, 0, mat, glow);
      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * Math.PI * 2, a1 = ((i + 1) / segs) * Math.PI * 2;
        const p0x = pB[0] + (ux * Math.cos(a0) + vx * Math.sin(a0)) * rB;
        const p0y = pB[1] + (uy * Math.cos(a0) + vy * Math.sin(a0)) * rB;
        const p0z = pB[2] + (uz * Math.cos(a0) + vz * Math.sin(a0)) * rB;
        const p1x = pB[0] + (ux * Math.cos(a1) + vx * Math.sin(a1)) * rB;
        const p1y = pB[1] + (uy * Math.cos(a1) + vy * Math.sin(a1)) * rB;
        const p1z = pB[2] + (uz * Math.cos(a1) + vz * Math.sin(a1)) * rB;
        const v0 = pushVert(p0x, p0y, p0z, ax, ay, az, r, g, b, ao, 0, 0, mat, glow);
        const v1 = pushVert(p1x, p1y, p1z, ax, ay, az, r, g, b, ao, 0, 0, mat, glow);
        idx.push(cB, v0, v1);
      }
    }
  };

  // Smooth 3D Torus ring in XY plane centered at (cx, cy, cz), with optional top-center racing stripe!
  const torusZ = (cx, cy, cz, R, tubeR, segU, segV, r, g, b, ao = 0.88, mat = 1, stripeCol = null) => {
    const grid = [];
    for (let i = 0; i <= segU; i++) {
      const u = (i / segU) * Math.PI * 2;
      const cu = Math.cos(u), su = Math.sin(u);
      // Top-center 12-o'clock stripe around u ≈ PI/2
      const isTopStripe = stripeCol && Math.abs(u - Math.PI * 0.5) < 0.14;
      const cr = isTopStripe ? stripeCol[0] : r;
      const cg = isTopStripe ? stripeCol[1] : g;
      const cb = isTopStripe ? stripeCol[2] : b;
      // Subtle 10-and-2 ergonomic thumb bolsters
      const bolster = (Math.abs(u - 0.55) < 0.22 || Math.abs(u - (Math.PI - 0.55)) < 0.22) ? 1.15 : 1.0;
      const row = [];
      for (let j = 0; j <= segV; j++) {
        const v = (j / segV) * Math.PI * 2;
        const cv = Math.cos(v), sv = Math.sin(v);
        const rad = R + tubeR * bolster * cv;
        const px = cx + rad * cu;
        const py = cy + rad * su;
        const pz = cz + tubeR * bolster * sv;
        const nx = cu * cv, ny = su * cv, nz = sv;
        const vAo = ao * (0.72 + 0.28 * Math.max(0, -nz * 0.6 + ny * 0.5 + 0.4));
        row.push(pushVert(px, py, pz, nx, ny, nz, cr, cg, cb, vAo, 0, 0, mat, 0));
      }
      grid.push(row);
    }
    for (let i = 0; i < segU; i++) {
      for (let j = 0; j < segV; j++) {
        const a = grid[i][j], b0 = grid[i + 1][j], c0 = grid[i + 1][j + 1], d0 = grid[i][j + 1];
        idx.push(a, b0, c0, a, c0, d0);
      }
    }
  };

  // Sculpted 3D Alpinestars-style Racing Glove + Forearm gripping a target point
  const addGlove = (gx, gy, gz, armEnd, sideSign, style = 'race') => {
    const isRace = style === 'race';
    const isWork = style === 'work';
    const glv = isRace ? [0.80, 0.83, 0.88] : (isWork ? [0.22, 0.24, 0.28] : [0.16, 0.17, 0.20]);
    const trim = isRace ? [0.06, 0.22, 0.58] : [0.10, 0.11, 0.13];
    const cuff = isRace ? [0.08, 0.10, 0.14] : [0.12, 0.13, 0.16];
    const skin = [0.64, 0.45, 0.34];

    // Forearm (coming from lower driver edge up to wrist)
    const wrist = [
      gx + (armEnd[0] - gx) * 0.24,
      gy + (armEnd[1] - gy) * 0.24,
      gz + (armEnd[2] - gz) * 0.24,
    ];
    tube(armEnd, wrist, 0.044, 0.036, 10, skin[0], skin[1], skin[2], 0.82, 1, 0, false, true);
    // Racing glove cuff with blue/black panel accent
    const palm = [gx, gy, gz];
    tube(wrist, palm, 0.041, 0.038, 10, cuff[0], cuff[1], cuff[2], 0.86, 1, 0, true, true);
    tube(
      [wrist[0] * 0.55 + palm[0] * 0.45, wrist[1] * 0.55 + palm[1] * 0.45, wrist[2] * 0.55 + palm[2] * 0.45],
      [palm[0], palm[1] + 0.008, palm[2] + 0.005],
      0.039, 0.036, 10, glv[0], glv[1], glv[2], 0.92, 1, 0
    );
    // Knuckle accent stripe
    box(gx - sideSign * 0.005, gy + 0.022, gz - 0.012, 0.030, 0.012, 0.014, trim[0], trim[1], trim[2], 0.9, 1, 0);
    // 4 curved gripped fingers wrapping around the rim/knob
    for (let f = 0; f < 4; f++) {
      const fy = gy + 0.026 - f * 0.017;
      const fx = gx - sideSign * 0.012;
      tube(
        [fx, fy, gz - 0.018],
        [fx + sideSign * 0.026, fy + 0.004, gz + 0.014],
        0.011, 0.0095, 7, glv[0], glv[1], glv[2], 0.90, 1, 0
      );
      tube(
        [fx + sideSign * 0.026, fy + 0.004, gz + 0.014],
        [fx + sideSign * 0.004, fy - 0.002, gz + 0.026],
        0.0095, 0.008, 7, trim[0], trim[1], trim[2], 0.78, 1, 0
      );
    }
    // Articulated thumb resting on top-inner spoke
    tube(
      [gx + sideSign * 0.012, gy + 0.016, gz - 0.015],
      [gx + sideSign * 0.036, gy + 0.038, gz - 0.004],
      0.013, 0.010, 7, glv[0], glv[1], glv[2], 0.94, 1, 0
    );
  };

  // Textured front-facing screen / mirror panel (normal points toward -Z driver!)
  const screenQuad = (cx, cy, cz, w, h, matId, tiltX = 0, yawY = 0, uvRect = null) => {
    const hw = w * 0.5, hh = h * 0.5;
    const xf = (x, y) => {
      let z = 0;
      if (tiltX) { const c = Math.cos(tiltX), s = Math.sin(tiltX); const ny = y * c - z * s; z = y * s + z * c; y = ny; }
      if (yawY)  { const c = Math.cos(yawY), s = Math.sin(yawY); const nx = x * c + z * s; z = -x * s + z * c; x = nx; }
      return [cx + x, cy + y, cz + z];
    };
    const u0 = uvRect ? uvRect[0] : 0;
    const u1 = uvRect ? uvRect[1] : 1;
    const v0 = uvRect ? uvRect[2] : 0;
    const v1 = uvRect ? uvRect[3] : 1;
    // Facing -Z (driver): p0=(-hw,-hh), p1=(-hw,+hh), p2=(+hw,+hh), p3=(+hw,-hh)
    quad(
      xf(-hw, -hh), xf(-hw,  hh), xf( hw,  hh), xf( hw, -hh),
      1, 1, 1, 1.0, matId, 0,
      [u0, v1,  u0, v0,  u1, v0,  u1, v1]
    );
  };

  const upload = (gl) => {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
    const stride = 14 * 4;
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, stride, 24);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, stride, 40);
    const ebo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ebo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(idx), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, vbo, ebo, count: idx.length };
  };

  return { quad, box, tube, torusZ, addGlove, screenQuad, upload };
}

// ===== BUILD ENCLOSED CAR / SUV / TRUCK 3D CABIN (GR86 HELMET-CAM POV!) =====
function buildCarCabin3D(gl, id) {
  const isJdm   = id === 'jdm';
  const isSuv   = id === 'suv';
  const isBlue  = id === 'truck';
  const isHeavy = id === 'dump' || id === 'bigtruck';

  const dashCol   = isJdm ? [0.11, 0.115, 0.128] : (isSuv ? [0.145, 0.135, 0.122] : (isBlue ? [0.12, 0.145, 0.185] : [0.115, 0.125, 0.14]));
  const lowerCol  = [0.055, 0.06, 0.07];
  const trimCol   = isJdm ? [0.72, 0.75, 0.80] : (isSuv ? [0.60, 0.48, 0.32] : [0.48, 0.52, 0.58]);
  const accentCol = isJdm ? [0.94, 0.14, 0.12] : (isSuv ? [0.95, 0.60, 0.10] : [0.16, 0.64, 0.96]);

  const wheelX = -0.22;
  const wheelY = isHeavy ? -0.190 : -0.180;
  const wheelZ = 0.45;
  const wheelR = isHeavy ? 0.168 : (isBlue ? 0.155 : 0.144);
  const dY     = isHeavy ? -0.185 : -0.175;

  // --- PART 1: STATIC 3D CABIN SHELL ---
  const cab = makeCockpitBuilder();

  // 1) Painted Exterior Hood Lip visible right above windshield cowl (lowered cleanly so downhill road surface is visible!)
  if (isJdm || isSuv) {
    const hoodY = isSuv ? -0.078 : -0.092;
    cab.box(0.10, hoodY, 1.24, 0.72, 0.018, 0.32, 1, 1, 1, 0.98, 4, 0, 0.045, 0, 0);
    // Subtle sculpted fender-arch creases along left & right hood edges
    cab.box(-0.34, hoodY + 0.012, 1.22, 0.14, 0.011, 0.28, 1, 1, 1, 0.96, 4, 0, 0.045, 0, -0.08);
    cab.box( 0.56, hoodY + 0.012, 1.22, 0.14, 0.011, 0.28, 1, 1, 1, 0.96, 4, 0, 0.045, 0,  0.08);
  }

  // 2) Dark Roof Headliner + Swept Left & Right A-Pillars framing the panoramic mountain windshield
  const roofY = isHeavy ? 0.40 : 0.36;
  const pillTopX_L = -0.49, pillTopX_R = 0.64;
  const pillBotX_L = -0.66, pillBotX_R = 0.80;
  cab.box(0.08, roofY + 0.052, 0.30, 0.88, 0.048, 0.34, 0.055, 0.06, 0.07, 0.44, 1, 0);
  const pilCol = isBlue ? [0.10, 0.28, 0.62] : [0.085, 0.09, 0.10];
  cab.tube([pillBotX_L, -0.16, 0.78], [pillTopX_L, roofY, 0.42], 0.038, 0.034, 8, pilCol[0], pilCol[1], pilCol[2], 0.65, isBlue ? 4 : 0);
  cab.tube([pillBotX_R, -0.16, 0.84], [pillTopX_R, roofY, 0.46], 0.040, 0.035, 8, pilCol[0], pilCol[1], pilCol[2], 0.68, isBlue ? 4 : 0);
  // Side door upper sills + lower door cards (completely enclose left & right cabin edges!)
  cab.box(pillBotX_L - 0.06, -0.21, 0.46, 0.07, 0.055, 0.38, 0.075, 0.08, 0.09, 0.55, 0, 0, 0, 0, 0.14);
  cab.box(pillBotX_R + 0.04, -0.21, 0.52, 0.07, 0.055, 0.38, 0.075, 0.08, 0.09, 0.55, 0, 0, 0, 0, -0.14);
  cab.box(pillBotX_L - 0.08, -0.39, 0.42, 0.07, 0.18, 0.42, 0.045, 0.05, 0.058, 0.36, 0, 0);
  cab.box(pillBotX_R + 0.06, -0.39, 0.48, 0.07, 0.18, 0.42, 0.045, 0.05, 0.058, 0.36, 0, 0);

  // 3) Hanging Center Rearview Mirror (cleanly positioned in upper-center windshield gap, center rear UV slice!)
  const mirX = -0.02, mirY = roofY - 0.078, mirZ = 0.54;
  cab.tube([mirX, roofY + 0.02, mirZ + 0.02], [mirX, mirY + 0.018, mirZ + 0.02], 0.010, 0.009, 6, 0.065, 0.07, 0.08, 0.5, 0);
  cab.box(mirX, mirY, mirZ + 0.014, 0.105, 0.032, 0.011, 0.045, 0.05, 0.06, 0.65, 0, 0);
  cab.screenQuad(mirX, mirY, mirZ, 0.194, 0.054, 6, 0.03, -0.04, [0.22, 0.78, 0.04, 0.96]);

  // 4) BOTH Left & Right Exterior Side Mirrors cleanly OUTSIDE A-pillars (0% A-pillar occlusion, 100% visible!)
  // Left mirror at x/z=-1.12 (outside left A-pillar -0.89); Right mirror at x/z=+1.19 (outside right A-pillar +1.01)
  const sideMirrors = [
    { side: -1, baseX: pillBotX_L, mx: -0.76, my: isHeavy ? 0.02 : -0.030, mz: 0.68, yaw:  0.26, uv: [0.01, 0.46, 0.08, 0.96] },
    { side:  1, baseX: pillBotX_R, mx:  0.88, my: isHeavy ? 0.02 : -0.030, mz: 0.73, yaw: -0.26, uv: [0.54, 0.99, 0.08, 0.96] },
  ];
  for (const sm of sideMirrors) {
    if (isHeavy) {
      // Tall West-Coast chrome twin-bracket truck mirrors on BOTH left & right sides
      cab.tube([sm.baseX, sm.my + 0.105, sm.mz + 0.03], [sm.mx, sm.my + 0.105, sm.mz + 0.015], 0.008, 0.008, 6, 0.42, 0.46, 0.52, 0.88, 2);
      cab.tube([sm.baseX, sm.my - 0.105, sm.mz + 0.03], [sm.mx, sm.my - 0.105, sm.mz + 0.015], 0.008, 0.008, 6, 0.42, 0.46, 0.52, 0.88, 2);
      cab.box(sm.mx, sm.my, sm.mz + 0.014, 0.056, 0.122, 0.015, 0.06, 0.065, 0.075, 0.78, 0, 0, 0, sm.yaw, 0);
      cab.screenQuad(sm.mx - sm.side * 0.005, sm.my, sm.mz - 0.005, 0.098, 0.218, 6, 0.0, sm.yaw, sm.uv);
    } else {
      // Aerodynamic door stalk + body-colored mirror housing + matte black bezel + LIVE side mirror glass!
      cab.tube([sm.baseX - sm.side * 0.02, sm.my - 0.095, sm.mz - 0.01], [sm.mx - sm.side * 0.02, sm.my - 0.030, sm.mz + 0.005], 0.015, 0.011, 7, 0.07, 0.075, 0.085, 0.74, 0);
      cab.box(sm.mx, sm.my, sm.mz + 0.022, 0.084, 0.052, 0.020, 1, 1, 1, 0.96, 4, 0, 0, sm.yaw, 0);
      cab.box(sm.mx - sm.side * 0.003, sm.my, sm.mz + 0.004, 0.079, 0.048, 0.007, 0.055, 0.06, 0.07, 0.75, 0, 0, 0, sm.yaw, 0);
      cab.screenQuad(sm.mx - sm.side * 0.006, sm.my, sm.mz - 0.005, 0.144, 0.084, 6, 0.0, sm.yaw, sm.uv);
    }
  }

  // 5) Full Enclosed Dark Firewall & Footwell Bulkhead (ZERO road/asphalt ever peeks through floor!)
  cab.box(0.10, -0.42, 0.73, 0.98, 0.24, 0.06, 0.032, 0.035, 0.042, 0.24, 0, 0);
  cab.box(0.10, -0.50, 0.42, 0.98, 0.05, 0.36, 0.028, 0.030, 0.036, 0.20, 0, 0);

  // 6) Multi-Tier Sculpted Matte Soft-Touch Dashboard (lowered for wide windshield + clear hood view!)
  // Upper sloped cowl deck sweeping forward to windshield glass base
  cab.box(0.12, dY + 0.026, 0.84, 0.88, 0.020, 0.14, dashCol[0] * 1.06, dashCol[1] * 1.06, dashCol[2] * 1.06, 0.94, 0, 0, -0.09, 0, 0);
  // Passenger-side sculpted upper tier & mid face (leaves driver binnacle & center stack completely unobstructed!)
  cab.box(0.49, dY - 0.032, 0.72, 0.36, 0.050, 0.075, dashCol[0], dashCol[1], dashCol[2], 0.86, 0, 0);
  // Lower dashboard knee bolster tucked behind center stack & below steering column (never blocks infotainment/climate dials!)
  cab.box(0.12, dY - 0.145, 0.73, 0.88, 0.052, 0.075, lowerCol[0], lowerCol[1], lowerCol[2], 0.58, 0, 0, 0.06, 0, 0);
  // GR86 Iconic Satin-Silver Horizontal Dash Trim Bar!
  cab.box(0.48, dY - 0.018, 0.635, 0.25, 0.006, 0.010, trimCol[0], trimCol[1], trimCol[2], 0.96, 2, 0);
  if (isSuv) {
    cab.tube([0.36, dY - 0.038, 0.60], [0.62, dY - 0.038, 0.60], 0.013, 0.013, 8, trimCol[0], trimCol[1], trimCol[2], 0.92, 2);
  }

  // 7) Deep Recessed Instrument Binnacle Hood + 100% UNOBSTRUCTED LIVE TFT DIGITAL CLUSTER (mat = 5)!
  cab.box(wheelX, dY + 0.118, 0.680, 0.154, 0.014, 0.082, dashCol[0] * 1.08, dashCol[1] * 1.08, dashCol[2] * 1.08, 0.94, 0, 0, -0.05, 0, 0);
  cab.box(wheelX - 0.150, dY + 0.064, 0.680, 0.015, 0.060, 0.078, dashCol[0] * 0.82, dashCol[1] * 0.82, dashCol[2] * 0.82, 0.68, 0, 0, 0, 0, -0.15);
  cab.box(wheelX + 0.150, dY + 0.064, 0.680, 0.015, 0.060, 0.078, dashCol[0] * 0.82, dashCol[1] * 0.82, dashCol[2] * 0.82, 0.68, 0, 0, 0, 0,  0.15);
  // Dark recessed backing behind cluster at z = 0.720
  cab.box(wheelX, dY + 0.064, 0.720, 0.142, 0.058, 0.010, 0.015, 0.018, 0.025, 0.35, 0, 0);
  // LIVE TFT DIGITAL CLUSTER SCREEN at z = 0.665 (entire RPM bar, yellow gear & speed shine cleanly through wheel!)
  cab.screenQuad(wheelX, dY + 0.068, 0.665, 0.248, 0.104, 5, -0.06, 0.0);

  // 8) Iconic Left & Right Round Turbine Air Vents with Satin Metallic Bezel Rings
  for (const vx of [0.64, -0.56]) {
    cab.torusZ(vx, dY - 0.015, 0.638, 0.042, 0.0075, 16, 8, trimCol[0], trimCol[1], trimCol[2], 0.94, 2);
    cab.tube([vx, dY - 0.015, 0.642], [vx, dY - 0.015, 0.692], 0.036, 0.032, 12, 0.025, 0.03, 0.035, 0.35, 0);
    for (let s = -1; s <= 1; s++) {
      cab.box(vx, dY - 0.015 + s * 0.013, 0.642, 0.030, 0.0028, 0.006, 0.16, 0.17, 0.19, 0.7, 2, 0);
    }
  }

  // 9) Center Stack (Twin Horizontal A/C Vents + 8-Inch Glossy Infotainment Screen + Red Push-Start + 3 Glowing Climate Dials!)
  const cx = 0.135;
  // Solid sculpted center console tower backing behind vents, screen & dials
  cab.box(cx, dY - 0.060, 0.662, 0.162, 0.105, 0.035, dashCol[0] * 0.85, dashCol[1] * 0.85, dashCol[2] * 0.85, 0.72, 0, 0);
  // Twin horizontal A/C vents + glowing red hazard triangle switch
  cab.box(cx, dY + 0.024, 0.625, 0.155, 0.019, 0.014, 0.04, 0.045, 0.055, 0.58, 0, 0);
  cab.box(cx - 0.072, dY + 0.024, 0.614, 0.056, 0.0035, 0.005, 0.20, 0.21, 0.23, 0.78, 2, 0);
  cab.box(cx + 0.072, dY + 0.024, 0.614, 0.056, 0.0035, 0.005, 0.20, 0.21, 0.23, 0.78, 2, 0);
  cab.box(cx, dY + 0.024, 0.612, 0.013, 0.010, 0.005, 0.92, 0.12, 0.10, 0.95, 0, 0.60);

  // 8-Inch Center Infotainment Bezel + Glossy Screen + UI Accent Bars + Metallic Volume/Tune Knobs
  cab.box(cx, dY - 0.040, 0.622, 0.142, 0.044, 0.014, 0.065, 0.07, 0.082, 0.78, 0, 0);
  cab.box(cx, dY - 0.040, 0.610, 0.104, 0.036, 0.005, 0.08, 0.16, 0.26, 0.95, 3, 0.24);
  // Subtle glowing infotainment map/status accent bars on screen
  cab.box(cx - 0.054, dY - 0.030, 0.606, 0.034, 0.014, 0.002, 0.18, 0.72, 0.98, 1.0, 0, 0.55);
  cab.box(cx + 0.024, dY - 0.030, 0.606, 0.040, 0.014, 0.002, 0.16, 0.76, 0.52, 1.0, 0, 0.45);
  cab.box(cx, dY - 0.056, 0.606, 0.088, 0.005, 0.002, 0.90, 0.92, 0.96, 0.92, 0, 0.35);
  cab.torusZ(cx - 0.122, dY - 0.024, 0.608, 0.0085, 0.0028, 10, 6, trimCol[0], trimCol[1], trimCol[2], 0.92, 2);
  cab.torusZ(cx + 0.122, dY - 0.024, 0.608, 0.0085, 0.0028, 10, 6, trimCol[0], trimCol[1], trimCol[2], 0.92, 2);

  // Red Engine Start/Stop Push Button + 3 Circular Climate Dials with Glowing LED Rings (100% visible above shifter!)
  const dialY = dY - 0.106;
  cab.torusZ(cx - 0.145, dialY, 0.605, 0.015, 0.0035, 14, 6, trimCol[0], trimCol[1], trimCol[2], 0.94, 2);
  cab.tube([cx - 0.145, dialY, 0.603], [cx - 0.145, dialY, 0.614], 0.012, 0.012, 12, accentCol[0], accentCol[1], accentCol[2], 0.96, 0, 0.72);
  for (let d = -1; d <= 1; d++) {
    const dx = cx + d * 0.062;
    cab.torusZ(dx, dialY, 0.605, 0.019, 0.0044, 14, 6, trimCol[0], trimCol[1], trimCol[2], 0.92, 2);
    cab.tube([dx, dialY, 0.602], [dx, dialY, 0.618], 0.016, 0.017, 12, 0.045, 0.05, 0.058, 0.62, 0);
    cab.torusZ(dx, dialY, 0.601, 0.011, 0.0024, 12, 5, accentCol[0], accentCol[1], accentCol[2], 1.0, 0, 0.92);
  }

  // 10) Solid Center Console Tunnel + Metallic Shift Surround + Slim Steering Column Shroud + Seated Thighs
  cab.box(cx - 0.02, -0.40, 0.50, 0.148, 0.105, 0.30, 0.055, 0.06, 0.07, 0.40, 0, 0);
  cab.box(cx - 0.02, -0.295, 0.46, 0.095, 0.010, 0.14, 0.14, 0.15, 0.17, 0.65, 2, 0);
  cab.tube([wheelX, wheelY - 0.032, 0.67], [wheelX, wheelY - 0.012, wheelZ + 0.042], 0.036, 0.032, 12, 0.055, 0.06, 0.07, 0.52, 0);
  cab.tube([wheelX - 0.10, -0.46, 0.16], [wheelX - 0.09, -0.36, 0.46], 0.072, 0.062, 10, 0.075, 0.08, 0.095, 0.40, 1);
  cab.tube([wheelX + 0.09, -0.46, 0.16], [wheelX + 0.08, -0.36, 0.46], 0.072, 0.062, 10, 0.075, 0.08, 0.095, 0.40, 1);

  // --- PART 2: ROTATING 3D STEERING WHEEL + LEFT RACING GLOVE ---
  const wh = makeCockpitBuilder();
  const stripe = isJdm ? [0.96, 0.78, 0.06] : (isSuv ? [0.92, 0.38, 0.08] : null);
  wh.torusZ(wheelX, wheelY, wheelZ, wheelR, 0.0185, 32, 10, 0.085, 0.09, 0.102, 0.90, 1, stripe);
  // 3 Sculpted Spokes (Left, Right, Bottom) with brushed satin-silver inlays!
  wh.box(wheelX - wheelR * 0.48, wheelY - 0.008, wheelZ + 0.006, wheelR * 0.45, 0.017, 0.012, 0.115, 0.12, 0.135, 0.85, 0);
  wh.box(wheelX + wheelR * 0.48, wheelY - 0.008, wheelZ + 0.006, wheelR * 0.45, 0.017, 0.012, 0.115, 0.12, 0.135, 0.85, 0);
  wh.box(wheelX, wheelY - wheelR * 0.50, wheelZ + 0.006, 0.022, wheelR * 0.44, 0.012, 0.115, 0.12, 0.135, 0.82, 0);
  wh.box(wheelX - wheelR * 0.48, wheelY - 0.014, wheelZ - 0.005, wheelR * 0.35, 0.006, 0.004, trimCol[0], trimCol[1], trimCol[2], 0.95, 2);
  wh.box(wheelX + wheelR * 0.48, wheelY - 0.014, wheelZ - 0.005, wheelR * 0.35, 0.006, 0.004, trimCol[0], trimCol[1], trimCol[2], 0.95, 2);
  wh.box(wheelX, wheelY - wheelR * 0.62, wheelZ - 0.005, 0.014, 0.026, 0.004, trimCol[0], trimCol[1], trimCol[2], 0.95, 2);
  // Central Airbag Horn Pad + Chrome Emblem Ring (compact so upper gauge opening stays wide!)
  wh.tube([wheelX, wheelY - 0.004, wheelZ - 0.016], [wheelX, wheelY - 0.004, wheelZ + 0.020], 0.048, 0.055, 18, 0.075, 0.08, 0.09, 0.88, 0);
  wh.torusZ(wheelX, wheelY - 0.004, wheelZ - 0.017, 0.019, 0.0034, 16, 6, 0.84, 0.87, 0.92, 1.0, 2);
  wh.box(wheelX, wheelY - 0.004, wheelZ - 0.017, 0.014, 0.0035, 0.003, 0.84, 0.87, 0.92, 1.0, 2);
  if (isJdm) {
    wh.box(wheelX, wheelY - wheelR + 0.011, wheelZ - 0.016, 0.013, 0.006, 0.004, 0.94, 0.14, 0.12, 0.95, 0, 0.28);
  }
  const gloveStyle = isJdm ? 'race' : (isBlue || isHeavy ? 'work' : 'dark');
  wh.addGlove(
    wheelX - wheelR + 0.005, wheelY + 0.012, wheelZ - 0.008,
    [wheelX - wheelR - 0.16, wheelY - 0.26, wheelZ - 0.22],
    1, gloveStyle
  );

  // --- PART 3: ANIMATED 6MT SHIFTER + RIGHT GLOVED HAND ---
  const sh = makeCockpitBuilder();
  const shX = cx - 0.025, shY = -0.245, shZ = 0.44;
  sh.tube([shX, -0.315, shZ], [shX, shY - 0.020, shZ], 0.040, 0.013, 12, 0.055, 0.06, 0.07, 0.55, 1);
  sh.tube([shX, shY - 0.024, shZ], [shX, shY, shZ], 0.007, 0.007, 8, trimCol[0], trimCol[1], trimCol[2], 0.9, 2);
  sh.tube([shX, shY - 0.004, shZ], [shX, shY + 0.032, shZ], 0.020, 0.022, 14, 0.085, 0.09, 0.105, 0.92, 0);
  sh.torusZ(shX, shY + 0.028, shZ, 0.012, 0.0028, 12, 5, accentCol[0], accentCol[1], accentCol[2], 0.95, 2);
  sh.addGlove(
    shX + 0.014, shY + 0.014, shZ - 0.014,
    [shX + 0.14, shY - 0.24, shZ - 0.24],
    -1, gloveStyle
  );

  return {
    isMoto: false,
    cabin: cab.upload(gl),
    wheel: wh.upload(gl),
    shifter: sh.upload(gl),
    wheelPivot: [wheelX, wheelY, wheelZ],
    shifterPivot: [shX, -0.30, shZ],
  };
}

// ===== BUILD SLEEK AERODYNAMIC 3D SUPERBIKE & SCOOTER COCKPITS =====
function buildMotoCabin3D(gl, id) {
  const isScoot = id === 'scooter';
  const cab = makeCockpitBuilder();
  const bar = makeCockpitBuilder();

  if (!isScoot) {
    // --- SUPERBIKE: Matte Carbon Inner Cowl + Swept Painted Aero Fairing Lips + Smooth Curved Windscreen + Live TFT + Gold Ohlins ---
    // Low sleek matte-carbon inner fairing deck (never bulky!)
    cab.box(0.0, -0.225, 0.67, 0.22, 0.016, 0.11, 0.06, 0.065, 0.075, 0.78, 0, 0, -0.24, 0, 0);
    // Thin swept body-colored aero fairing side lips framing left & right
    cab.box(-0.24, -0.175, 0.64, 0.022, 0.062, 0.15, 1, 1, 1, 0.94, 4, 0, -0.20,  0.32, -0.52);
    cab.box( 0.24, -0.175, 0.64, 0.022, 0.062, 0.15, 1, 1, 1, 0.94, 4, 0, -0.20, -0.32,  0.52);
    cab.box( 0.0,  -0.195, 0.75, 0.21,  0.014, 0.055, 1, 1, 1, 0.96, 4, 0, -0.35, 0, 0);

    // Smooth 10-segment curved aerodynamic bubble windscreen arch rim!
    const archPts = [];
    for (let i = 0; i <= 10; i++) {
      const t = (i / 10) * Math.PI; // 0 = right base, PI/2 = top center, PI = left base
      const ax = Math.cos(t) * 0.255;
      const ay = -0.11 + Math.sin(t) * 0.195;
      const az = 0.62 + Math.sin(t) * 0.065;
      archPts.push([ax, ay, az]);
    }
    for (let i = 0; i < 10; i++) {
      cab.tube(archPts[i], archPts[i + 1], 0.0085, 0.0085, 7, 0.05, 0.055, 0.065, 0.85, 3);
    }

    // Sculpted Painted Fuel Tank + Aluminum Racing Gas Cap at lower foreground
    cab.box(0.0, -0.36, 0.32, 0.16, 0.055, 0.18, 1, 1, 1, 0.86, 4, 0, 0.18, 0, 0);
    cab.torusZ(0.0, -0.295, 0.33, 0.032, 0.0045, 16, 6, 0.76, 0.79, 0.84, 0.96, 2);

    // UNOBSTRUCTED Angled LIVE Racing TFT Dash (screen at z = 0.618 strictly IN FRONT of matte housing at z = 0.638!)
    cab.box(0.0, -0.132, 0.638, 0.115, 0.054, 0.011, 0.055, 0.06, 0.07, 0.82, 0, 0, -0.24, 0, 0);
    cab.screenQuad(0.0, -0.128, 0.616, 0.208, 0.092, 5, -0.24, 0.0);

    // Twin Stalked Superbike Side Mirrors (LIVE Mirror Texture mat = 6, distinct L/R rear slices!)
    for (const s of [-1, 1]) {
      cab.tube([s * 0.225, -0.075, 0.64], [s * 0.355, 0.025, 0.60], 0.0085, 0.007, 7, 0.065, 0.07, 0.08, 0.82, 0);
      cab.box(s * 0.415, 0.042, 0.605, 0.074, 0.032, 0.012, 0.055, 0.06, 0.07, 0.86, 0, 0, 0, -s * 0.18, 0);
      cab.screenQuad(s * 0.415, 0.042, 0.590, 0.132, 0.054, 6, 0, -s * 0.18, s < 0 ? [0.01, 0.48, 0.08, 0.96] : [0.52, 0.99, 0.08, 0.96]);
    }

    // --- STEERING BAR + CNC BILLET TRIPLE CLAMP + GOLD OHLINS FORKS + BLUE PRELOAD CAPS + BOTH GLOVES ---
    bar.box(0.0, -0.225, 0.48, 0.138, 0.012, 0.036, 0.72, 0.76, 0.80, 0.94, 2);
    // Steering stem nut in center
    bar.tube([0.0, -0.225, 0.48], [0.0, -0.206, 0.48], 0.018, 0.016, 6, 0.20, 0.22, 0.25, 0.9, 2);
    // Brake fluid reservoir cup on right clip-on!
    bar.tube([0.165, -0.205, 0.51], [0.165, -0.172, 0.51], 0.016, 0.016, 10, 0.85, 0.82, 0.66, 0.92, 3);
    bar.tube([0.165, -0.172, 0.51], [0.165, -0.165, 0.51], 0.017, 0.017, 10, 0.07, 0.075, 0.085, 0.85, 0);

    for (const s of [-1, 1]) {
      // Gold anodized inverted Ohlins fork tops + blue anodized preload adjuster caps!
      bar.tube([s * 0.112, -0.255, 0.48], [s * 0.112, -0.198, 0.48], 0.024, 0.024, 14, 0.94, 0.72, 0.14, 0.98, 2);
      bar.tube([s * 0.112, -0.198, 0.48], [s * 0.112, -0.188, 0.48], 0.011, 0.011, 10, 0.12, 0.46, 0.95, 0.98, 2);
      // Clip-on handlebar + textured grip + aluminum brake/clutch lever + racing glove
      bar.tube([s * 0.118, -0.215, 0.48], [s * 0.34, -0.238, 0.42], 0.014, 0.015, 10, 0.08, 0.085, 0.095, 0.88, 1);
      bar.tube([s * 0.20, -0.215, 0.51], [s * 0.335, -0.228, 0.465], 0.0055, 0.0045, 6, 0.76, 0.80, 0.84, 0.94, 2);
      bar.addGlove(
        s * 0.27, -0.220, 0.435,
        [s * 0.44, -0.45, 0.14],
        -s, 'race'
      );
    }
  } else {
    // --- 150 SCOOTER: Compact Front Handlebar Cowl + Dual Chrome Round Live Mirrors + Unobstructed Speedo + Both Hands ---
    cab.box(0.0, -0.35, 0.58, 0.21, 0.095, 0.075, 1, 1, 1, 0.88, 4, 0, -0.15, 0, 0);
    bar.box(0.0, -0.188, 0.555, 0.195, 0.052, 0.065, 1, 1, 1, 0.92, 4, 0, -0.16, 0, 0);
    bar.box(0.0, -0.162, 0.538, 0.128, 0.046, 0.011, 0.065, 0.07, 0.08, 0.82, 0, 0, -0.26, 0, 0);
    bar.screenQuad(0.0, -0.158, 0.516, 0.220, 0.086, 5, -0.26, 0.0);
    for (const s of [-1, 1]) {
      bar.tube([s * 0.165, -0.14, 0.54], [s * 0.295, 0.035, 0.54], 0.0055, 0.0055, 6, 0.78, 0.82, 0.86, 0.95, 2);
      bar.tube([s * 0.305, 0.055, 0.552], [s * 0.305, 0.055, 0.538], 0.050, 0.052, 14, 0.075, 0.08, 0.09, 0.88, 0);
      bar.screenQuad(s * 0.305, 0.055, 0.534, 0.084, 0.084, 6, 0, -s * 0.14, s < 0 ? [0.01, 0.48, 0.08, 0.96] : [0.52, 0.99, 0.08, 0.96]);
      bar.tube([s * 0.175, -0.195, 0.52], [s * 0.355, -0.205, 0.46], 0.015, 0.015, 10, 0.08, 0.085, 0.095, 0.88, 1);
      bar.tube([s * 0.215, -0.195, 0.55], [s * 0.355, -0.202, 0.50], 0.0055, 0.0045, 6, 0.74, 0.78, 0.82, 0.94, 2);
      bar.addGlove(
        s * 0.285, -0.190, 0.475,
        [s * 0.44, -0.43, 0.18],
        -s, 'dark'
      );
    }
  }

  return {
    isMoto: true,
    cabin: cab.upload(gl),
    wheel: bar.upload(gl),
    shifter: null,
    wheelPivot: [0.0, -0.215, 0.48],
    shifterPivot: [0, 0, 0],
  };
}

export function createCockpitFleet3D(gl) {
  const ids = ['jdm', 'superbike', 'scooter', 'suv', 'truck', 'dump', 'bigtruck'];
  const map = {};
  for (const id of ids) {
    map[id] = (id === 'superbike' || id === 'scooter')
      ? buildMotoCabin3D(gl, id)
      : buildCarCabin3D(gl, id);
  }

  // Live 256x128 Canvas2D TFT Digital Instrument Cluster Texture!
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 128;
  const ctx = cv.getContext('2d');
  const clusterTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, clusterTex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 128, 0, gl.RGBA, gl.UNSIGNED_BYTE, cv);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  let lastUpdateMs = 0;
  function updateCluster(phys, nowMs) {
    if (nowMs - lastUpdateMs < 40) return; // crisp 25 Hz TFT refresh
    lastUpdateMs = nowMs;
    const sp = phys.spec;
    const kmh = Math.round(Math.abs(phys.v) * 3.6);
    const gear = phys.v < -0.5 ? 'R' : (sp.isCvt ? 'D' : String(phys.gear));
    const redline = sp.redline || 8400;
    const rpmFrac = Math.max(0, Math.min(1, phys.rpm / redline));
    const isRed = rpmFrac > 0.86;

    // Deep motorsport OLED cluster background (GR86 Track Mode style!)
    ctx.fillStyle = '#050810';
    ctx.fillRect(0, 0, 256, 128);

    // Sweeping segmented RPM bar across top (just like GR86 Track Mode!)
    const segs = 22;
    const litSegs = Math.round(rpmFrac * segs);
    for (let i = 0; i < segs; i++) {
      const x = 14 + i * 10.5;
      const h = 14 + Math.min(14, i * 0.8);
      const y = 34 - h;
      if (i < litSegs) {
        ctx.fillStyle = i >= 18 ? '#ef4444' : (i >= 14 ? '#facc15' : '#38bdf8');
      } else {
        ctx.fillStyle = '#162032';
      }
      ctx.fillRect(x, y, 8, h);
    }

    // Center-Left Giant Glowing Gear Indicator (matching GR86's bright gear "2" visible through the wheel!)
    ctx.fillStyle = isRed ? '#ef4444' : '#facc15';
    ctx.font = '900 56px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(gear, 64, 80);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 11px system-ui, sans-serif';
    ctx.fillText('GEAR', 64, 114);

    // Center-Right Digital Speedometer
    ctx.fillStyle = '#f8fafc';
    ctx.font = '900 46px monospace';
    ctx.textAlign = 'right';
    ctx.fillText(String(kmh), 238, 76);
    ctx.fillStyle = '#38bdf8';
    ctx.font = '800 13px monospace';
    ctx.fillText('KM/H', 238, 104);

    // Bottom Boost / Lean / RPM Telemetry Line
    ctx.textAlign = 'left';
    ctx.fillStyle = sp.isMoto ? '#fb923c' : '#34d399';
    ctx.font = '800 12px monospace';
    const sub = sp.isMoto
      ? `LEAN ${phys.leanDeg}°  ${Math.round(phys.rpm)} RPM`
      : (sp.hasTurbo ? `BOOST ${phys.boost >= 0 ? '+' : ''}${phys.boost.toFixed(1)} BAR` : `${Math.round(phys.rpm)} RPM`);
    ctx.fillText(sub, 106, 115);

    gl.bindTexture(gl.TEXTURE_2D, clusterTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, cv);
  }

  return { map, clusterTex, updateCluster };
}
