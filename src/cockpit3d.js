// True 3D First-Person WebGL 2 Cockpit Geometry & Live Vehicle-Specific Cluster Renderer (v28.0)
// Dedicated, authentic Taiwan real-world 3D interiors for all 7 vehicle classes:
//   1. jdm       — Toyota GR86 Touge Sports Coupe (sculpted dash, drift handbrake, boost pod, race wheel)
//   2. suv       — Suzuki Jimny JB74 4x4 (upright boxy dash, bolted grab bar, twin square pods, inclinometer, 4WD lever)
//   3. truck     — CMC Veryca A190 Taiwan Blue Mini-Truck (cab-over steep glass, blue A-pillars, flat grey dash, 1-DIN, sliders, tall shifter)
//   4. dump      — Hino 700 6x4 Gravel Dump Truck (tall cab-over, overhead CB shelf, air-brake valves, rocker switches, PTO hoist lever, West-Coast mirrors)
//   5. bigtruck  — Fuso Super Great 6x4 Freight Truck (tall logistics cab, overhead cubbies, GPS/reefer dispatch tablet, 4-spoke wheel, dual-lens mirrors)
//   6. superbike — Yamaha YZF-R1 (sculpted tank, billet triple clamp, steering damper, Ohlins forks, switchgear, aero bubble screen)
//   7. scooter   — SYM DRGBT 158 (sharp winglet cowl, exposed billet riser, keyless knob, grocery hook, switchgear, brake reservoirs)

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

  // Smooth 3D Torus ring in XY plane centered at (cx, cy, cz), with optional top-center racing stripe
  const torusZ = (cx, cy, cz, R, tubeR, segU, segV, r, g, b, ao = 0.88, mat = 1, stripeCol = null, bolsters = true) => {
    const grid = [];
    for (let i = 0; i <= segU; i++) {
      const u = (i / segU) * Math.PI * 2;
      const cu = Math.cos(u), su = Math.sin(u);
      const isTopStripe = stripeCol && Math.abs(u - Math.PI * 0.5) < 0.14;
      const cr = isTopStripe ? stripeCol[0] : r;
      const cg = isTopStripe ? stripeCol[1] : g;
      const cb = isTopStripe ? stripeCol[2] : b;
      const bolster = bolsters && (Math.abs(u - 0.55) < 0.22 || Math.abs(u - (Math.PI - 0.55)) < 0.22) ? 1.15 : 1.0;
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

  // Sculpted 3D Glove + Forearm gripping a target point
  const addGlove = (gx, gy, gz, armEnd, sideSign, style = 'race') => {
    const isRace = style === 'race';
    const isWork = style === 'work';
    const glv = isRace ? [0.80, 0.83, 0.88] : (isWork ? [0.22, 0.24, 0.28] : [0.16, 0.17, 0.20]);
    const trim = isRace ? [0.06, 0.22, 0.58] : [0.10, 0.11, 0.13];
    const cuff = isRace ? [0.08, 0.10, 0.14] : [0.12, 0.13, 0.16];
    const skin = [0.64, 0.45, 0.34];

    const wrist = [
      gx + (armEnd[0] - gx) * 0.24,
      gy + (armEnd[1] - gy) * 0.24,
      gz + (armEnd[2] - gz) * 0.24,
    ];
    tube(armEnd, wrist, 0.044, 0.036, 10, skin[0], skin[1], skin[2], 0.82, 1, 0, false, true);
    const palm = [gx, gy, gz];
    tube(wrist, palm, 0.041, 0.038, 10, cuff[0], cuff[1], cuff[2], 0.86, 1, 0, true, true);
    tube(
      [wrist[0] * 0.55 + palm[0] * 0.45, wrist[1] * 0.55 + palm[1] * 0.45, wrist[2] * 0.55 + palm[2] * 0.45],
      [palm[0], palm[1] + 0.008, palm[2] + 0.005],
      0.039, 0.036, 10, glv[0], glv[1], glv[2], 0.92, 1, 0
    );
    box(gx - sideSign * 0.005, gy + 0.022, gz - 0.012, 0.030, 0.012, 0.014, trim[0], trim[1], trim[2], 0.9, 1, 0);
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

// Helper: common enclosed cabin firewall, floor & seated driver thighs
function addCabinFloorAndThighs(cab, wheelX) {
  cab.box(0.24, -0.44, 0.74, 1.08, 0.24, 0.06, 0.032, 0.035, 0.042, 0.24, 0, 0);
  cab.box(0.24, -0.52, 0.42, 1.08, 0.05, 0.38, 0.028, 0.030, 0.036, 0.20, 0, 0);
  cab.tube([wheelX - 0.10, -0.46, 0.16], [wheelX - 0.09, -0.36, 0.46], 0.072, 0.062, 10, 0.075, 0.08, 0.095, 0.40, 1);
  cab.tube([wheelX + 0.09, -0.46, 0.16], [wheelX + 0.08, -0.36, 0.46], 0.072, 0.062, 10, 0.075, 0.08, 0.095, 0.40, 1);
}

// Helper: standard car/SUV/mini-truck exterior wing mirrors (matId 7=L, 8=R)
function addWingMirrors(cab, pillBotX_L, pillBotX_R, style = 'sport') {
  const isBoxy = style === 'boxy' || style === 'util';
  const my = style === 'util' ? -0.01 : -0.030;
  const sideMirrors = [
    { side: -1, matId: 7, baseX: pillBotX_L, mx: -0.60, my, mz: 0.64, yaw:  0.28, uv: [0.04, 0.48, 0.12, 0.90] },
    { side:  1, matId: 8, baseX: pillBotX_R, mx:  0.97, my, mz: 0.80, yaw: -0.26, uv: [0.52, 0.96, 0.12, 0.90] },
  ];
  for (const sm of sideMirrors) {
    if (style === 'util') {
      // Utility curved steel mirror arm + tall black rectangular mirror housing (Veryca style)
      cab.tube([sm.baseX, sm.my - 0.085, sm.mz + 0.01], [sm.mx, sm.my - 0.075, sm.mz + 0.01], 0.008, 0.008, 6, 0.08, 0.085, 0.095, 0.72, 0);
      cab.tube([sm.mx, sm.my - 0.075, sm.mz + 0.01], [sm.mx, sm.my + 0.055, sm.mz + 0.01], 0.008, 0.008, 6, 0.08, 0.085, 0.095, 0.72, 0);
      cab.box(sm.mx, sm.my + 0.01, sm.mz + 0.014, 0.058, 0.082, 0.014, 0.07, 0.075, 0.085, 0.78, 0, 0, 0, sm.yaw, 0);
      cab.screenQuad(sm.mx - sm.side * 0.005, sm.my + 0.01, sm.mz - 0.004, 0.102, 0.146, sm.matId, 0.0, sm.yaw, sm.uv);
    } else if (isBoxy) {
      // Upright boxy Jimny/Defender black off-road mirrors
      cab.tube([sm.baseX - sm.side * 0.01, sm.my - 0.07, sm.mz], [sm.mx - sm.side * 0.01, sm.my - 0.02, sm.mz + 0.01], 0.014, 0.012, 7, 0.07, 0.075, 0.085, 0.74, 0);
      cab.box(sm.mx, sm.my + 0.01, sm.mz + 0.016, 0.072, 0.068, 0.018, 0.065, 0.07, 0.078, 0.80, 0, 0, 0, sm.yaw, 0);
      cab.screenQuad(sm.mx - sm.side * 0.006, sm.my + 0.01, sm.mz - 0.005, 0.126, 0.118, sm.matId, 0.0, sm.yaw, sm.uv);
    } else {
      // Aerodynamic body-painted sports coupe mirrors
      cab.tube([sm.baseX - sm.side * 0.02, sm.my - 0.095, sm.mz - 0.01], [sm.mx - sm.side * 0.02, sm.my - 0.030, sm.mz + 0.005], 0.015, 0.011, 7, 0.07, 0.075, 0.085, 0.74, 0);
      cab.box(sm.mx, sm.my, sm.mz + 0.022, 0.084, 0.052, 0.020, 1, 1, 1, 0.96, 4, 0, 0, sm.yaw, 0);
      cab.box(sm.mx - sm.side * 0.003, sm.my, sm.mz + 0.004, 0.079, 0.048, 0.007, 0.055, 0.06, 0.07, 0.75, 0, 0, 0, sm.yaw, 0);
      cab.screenQuad(sm.mx - sm.side * 0.006, sm.my, sm.mz - 0.005, 0.144, 0.084, sm.matId, 0.0, sm.yaw, sm.uv);
    }
  }
}

// =========================================================================================
// 1) JDM SPORTS COUPE — TOYOTA GR86 TOUGE COCKPIT
// =========================================================================================
function buildSportsCabin3D(gl) {
  const dashCol   = [0.11, 0.115, 0.128];
  const lowerCol  = [0.055, 0.06, 0.07];
  const trimCol   = [0.72, 0.75, 0.80];
  const accentCol = [0.94, 0.14, 0.12];

  const wheelX = 0.00, wheelY = -0.180, wheelZ = 0.44, wheelR = 0.144;
  const dY = -0.175, shiftX = 0.22;
  const roofY = 0.36;
  const pillTopX_L = -0.37, pillTopX_R = 0.72;
  const pillBotX_L = -0.49, pillBotX_R = 0.88;

  const cab = makeCockpitBuilder();

  // Sculpted painted GR86 hood + fender creases
  const hoodY = -0.092;
  cab.box(0.28, hoodY, 1.24, 0.72, 0.018, 0.32, 1, 1, 1, 0.98, 4, 0, 0.045, 0, 0);
  cab.box(-0.16, hoodY + 0.012, 1.22, 0.14, 0.011, 0.28, 1, 1, 1, 0.96, 4, 0, 0.045, 0, -0.08);
  cab.box( 0.74, hoodY + 0.012, 1.22, 0.14, 0.011, 0.28, 1, 1, 1, 0.96, 4, 0, 0.045, 0,  0.08);

  // Dark headliner, swept sports A-pillars, door cards
  cab.box(0.20, roofY + 0.052, 0.30, 0.96, 0.048, 0.34, 0.055, 0.06, 0.07, 0.44, 1, 0);
  cab.tube([pillBotX_L, -0.16, 0.74], [pillTopX_L, roofY, 0.40], 0.036, 0.032, 8, 0.085, 0.09, 0.10, 0.65, 0);
  cab.tube([pillBotX_R, -0.16, 0.84], [pillTopX_R, roofY, 0.46], 0.038, 0.034, 8, 0.085, 0.09, 0.10, 0.68, 0);
  cab.box(pillBotX_L - 0.06, -0.21, 0.44, 0.07, 0.055, 0.38, 0.075, 0.08, 0.09, 0.55, 0, 0, 0, 0, 0.14);
  cab.box(pillBotX_R + 0.04, -0.21, 0.52, 0.07, 0.055, 0.38, 0.075, 0.08, 0.09, 0.55, 0, 0, 0, 0, -0.14);
  cab.box(pillBotX_L - 0.08, -0.39, 0.40, 0.07, 0.18, 0.42, 0.045, 0.05, 0.058, 0.36, 0, 0);
  cab.box(pillBotX_R + 0.06, -0.39, 0.48, 0.07, 0.18, 0.42, 0.045, 0.05, 0.058, 0.36, 0, 0);

  // A-Pillar Defi-style Turbo Boost Gauge Pod on left A-pillar!
  cab.tube([pillBotX_L + 0.042, -0.05, 0.67], [pillBotX_L + 0.042, -0.05, 0.61], 0.030, 0.028, 12, 0.055, 0.06, 0.07, 0.78, 0);
  cab.torusZ(pillBotX_L + 0.042, -0.05, 0.608, 0.028, 0.004, 14, 6, trimCol[0], trimCol[1], trimCol[2], 0.96, 2, null, false);
  cab.torusZ(pillBotX_L + 0.042, -0.05, 0.606, 0.020, 0.0025, 14, 5, 0.96, 0.22, 0.14, 1.0, 0, 0.85, false);

  // Center Rearview Mirror (matId = 6) + Wing Mirrors (matId = 7, 8)
  const mirX = 0.19, mirY = roofY - 0.078, mirZ = 0.54;
  cab.tube([mirX, roofY + 0.02, mirZ + 0.02], [mirX, mirY + 0.018, mirZ + 0.02], 0.010, 0.009, 6, 0.065, 0.07, 0.08, 0.5, 0);
  cab.box(mirX, mirY, mirZ + 0.014, 0.105, 0.032, 0.011, 0.045, 0.05, 0.06, 0.65, 0, 0);
  cab.screenQuad(mirX, mirY, mirZ, 0.194, 0.054, 6, 0.03, -0.08, [0.24, 0.76, 0.08, 0.92]);
  addWingMirrors(cab, pillBotX_L, pillBotX_R, 'sport');
  addCabinFloorAndThighs(cab, wheelX);

  // Multi-Tier Soft-Touch Dashboard + Red Contrast Stitching Strip
  cab.box(0.24, dY + 0.026, 0.84, 0.95, 0.020, 0.14, dashCol[0] * 1.06, dashCol[1] * 1.06, dashCol[2] * 1.06, 0.94, 0, 0, -0.09, 0, 0);
  cab.box(0.68, dY - 0.032, 0.72, 0.34, 0.050, 0.075, dashCol[0], dashCol[1], dashCol[2], 0.86, 0, 0);
  cab.box(0.24, dY - 0.145, 0.73, 0.95, 0.052, 0.075, lowerCol[0], lowerCol[1], lowerCol[2], 0.58, 0, 0, 0.06, 0, 0);
  cab.box(0.66, dY - 0.018, 0.635, 0.24, 0.006, 0.010, trimCol[0], trimCol[1], trimCol[2], 0.96, 2, 0);
  cab.box(0.66, dY - 0.005, 0.635, 0.24, 0.0025, 0.004, accentCol[0], accentCol[1], accentCol[2], 0.92, 0, 0.25);

  // Recessed GR86 Track Mode TFT Binnacle
  cab.box(wheelX, dY + 0.118, 0.680, 0.154, 0.014, 0.082, dashCol[0] * 1.08, dashCol[1] * 1.08, dashCol[2] * 1.08, 0.94, 0, 0, -0.05, 0, 0);
  cab.box(wheelX - 0.150, dY + 0.064, 0.680, 0.015, 0.060, 0.078, dashCol[0] * 0.82, dashCol[1] * 0.82, dashCol[2] * 0.82, 0.68, 0, 0, 0, 0, -0.15);
  cab.box(wheelX + 0.150, dY + 0.064, 0.680, 0.015, 0.060, 0.078, dashCol[0] * 0.82, dashCol[1] * 0.82, dashCol[2] * 0.82, 0.68, 0, 0, 0, 0,  0.15);
  cab.box(wheelX, dY + 0.064, 0.720, 0.142, 0.058, 0.010, 0.015, 0.018, 0.025, 0.35, 0, 0);
  cab.screenQuad(wheelX, dY + 0.068, 0.665, 0.248, 0.104, 5, -0.06, 0.0);

  // Round Turbine Air Vents
  for (const vx of [0.80, -0.34]) {
    cab.torusZ(vx, dY - 0.015, 0.638, 0.042, 0.0075, 16, 8, trimCol[0], trimCol[1], trimCol[2], 0.94, 2, null, false);
    cab.tube([vx, dY - 0.015, 0.642], [vx, dY - 0.015, 0.692], 0.036, 0.032, 12, 0.025, 0.03, 0.035, 0.35, 0);
    for (let s = -1; s <= 1; s++) {
      cab.box(vx, dY - 0.015 + s * 0.013, 0.642, 0.030, 0.0028, 0.006, 0.16, 0.17, 0.19, 0.7, 2, 0);
    }
  }

  // Center Stack (8" Touchscreen + Red Push-Start + 3 Glowing Red Climate Dials)
  const cx = 0.135 + shiftX;
  cab.box(cx, dY - 0.060, 0.662, 0.162, 0.105, 0.035, dashCol[0] * 0.85, dashCol[1] * 0.85, dashCol[2] * 0.85, 0.72, 0, 0);
  cab.box(cx, dY + 0.024, 0.625, 0.155, 0.019, 0.014, 0.04, 0.045, 0.055, 0.58, 0, 0);
  cab.box(cx - 0.072, dY + 0.024, 0.614, 0.056, 0.0035, 0.005, 0.20, 0.21, 0.23, 0.78, 2, 0);
  cab.box(cx + 0.072, dY + 0.024, 0.614, 0.056, 0.0035, 0.005, 0.20, 0.21, 0.23, 0.78, 2, 0);
  cab.box(cx, dY + 0.024, 0.612, 0.013, 0.010, 0.005, 0.92, 0.12, 0.10, 0.95, 0, 0.60);

  cab.box(cx, dY - 0.040, 0.622, 0.142, 0.044, 0.014, 0.065, 0.07, 0.082, 0.78, 0, 0);
  cab.box(cx, dY - 0.040, 0.610, 0.104, 0.036, 0.005, 0.06, 0.12, 0.22, 0.95, 3, 0.24);
  cab.box(cx - 0.054, dY - 0.030, 0.606, 0.034, 0.014, 0.002, 0.18, 0.72, 0.98, 1.0, 0, 0.55);
  cab.box(cx + 0.024, dY - 0.030, 0.606, 0.040, 0.014, 0.002, 0.16, 0.76, 0.52, 1.0, 0, 0.45);
  cab.box(cx, dY - 0.056, 0.606, 0.088, 0.005, 0.002, 0.90, 0.92, 0.96, 0.92, 0, 0.35);

  const dialY = dY - 0.106;
  cab.torusZ(cx - 0.145, dialY, 0.605, 0.015, 0.0035, 14, 6, trimCol[0], trimCol[1], trimCol[2], 0.94, 2, null, false);
  cab.tube([cx - 0.145, dialY, 0.603], [cx - 0.145, dialY, 0.614], 0.012, 0.012, 12, accentCol[0], accentCol[1], accentCol[2], 0.96, 0, 0.72);
  for (let d = -1; d <= 1; d++) {
    const dx = cx + d * 0.062;
    cab.torusZ(dx, dialY, 0.605, 0.019, 0.0044, 14, 6, trimCol[0], trimCol[1], trimCol[2], 0.92, 2, null, false);
    cab.tube([dx, dialY, 0.602], [dx, dialY, 0.618], 0.016, 0.017, 12, 0.045, 0.05, 0.058, 0.62, 0);
    cab.torusZ(dx, dialY, 0.601, 0.011, 0.0024, 12, 5, accentCol[0], accentCol[1], accentCol[2], 1.0, 0, 0.92, false);
  }

  // Center Console Tunnel + Mechanical Drift Handbrake Lever!
  cab.box(cx - 0.02, -0.40, 0.50, 0.148, 0.105, 0.30, 0.055, 0.06, 0.07, 0.40, 0, 0);
  cab.box(cx - 0.02, -0.295, 0.46, 0.095, 0.010, 0.14, 0.14, 0.15, 0.17, 0.65, 2, 0);
  // Drift handbrake lever on driver side of console
  cab.tube([cx - 0.115, -0.305, 0.30], [cx - 0.115, -0.245, 0.41], 0.012, 0.014, 8, 0.09, 0.095, 0.105, 0.85, 1);
  cab.tube([cx - 0.115, -0.245, 0.41], [cx - 0.115, -0.236, 0.425], 0.009, 0.008, 8, accentCol[0], accentCol[1], accentCol[2], 0.96, 2);
  cab.tube([wheelX, wheelY - 0.032, 0.67], [wheelX, wheelY - 0.012, wheelZ + 0.042], 0.036, 0.032, 12, 0.055, 0.06, 0.07, 0.52, 0);

  // Rotating 3-Spoke Sports Steering Wheel + Shift Paddles + Race Glove
  const wh = makeCockpitBuilder();
  wh.torusZ(wheelX, wheelY, wheelZ, wheelR, 0.0185, 32, 10, 0.085, 0.09, 0.102, 0.90, 1, [0.96, 0.78, 0.06]);
  wh.box(wheelX - wheelR * 0.48, wheelY - 0.008, wheelZ + 0.006, wheelR * 0.45, 0.016, 0.011, 0.115, 0.12, 0.135, 0.85, 0);
  wh.box(wheelX + wheelR * 0.48, wheelY - 0.008, wheelZ + 0.006, wheelR * 0.45, 0.016, 0.011, 0.115, 0.12, 0.135, 0.85, 0);
  wh.box(wheelX, wheelY - wheelR * 0.50, wheelZ + 0.006, 0.020, wheelR * 0.44, 0.011, 0.115, 0.12, 0.135, 0.82, 0);
  wh.box(wheelX - wheelR * 0.48, wheelY - 0.014, wheelZ - 0.005, wheelR * 0.35, 0.006, 0.004, trimCol[0], trimCol[1], trimCol[2], 0.95, 2);
  wh.box(wheelX + wheelR * 0.48, wheelY - 0.014, wheelZ - 0.005, wheelR * 0.35, 0.006, 0.004, trimCol[0], trimCol[1], trimCol[2], 0.95, 2);
  // Metallic shift paddles behind 3-and-9 spokes
  wh.box(wheelX - 0.088, wheelY + 0.025, wheelZ + 0.032, 0.014, 0.034, 0.004, trimCol[0], trimCol[1], trimCol[2], 0.92, 2);
  wh.box(wheelX + 0.088, wheelY + 0.025, wheelZ + 0.032, 0.014, 0.034, 0.004, trimCol[0], trimCol[1], trimCol[2], 0.92, 2);
  wh.tube([wheelX, wheelY - 0.004, wheelZ - 0.016], [wheelX, wheelY - 0.004, wheelZ + 0.020], 0.048, 0.055, 18, 0.075, 0.08, 0.09, 0.88, 0);
  wh.torusZ(wheelX, wheelY - 0.004, wheelZ - 0.017, 0.019, 0.0034, 16, 6, 0.84, 0.87, 0.92, 1.0, 2, null, false);
  wh.box(wheelX, wheelY - wheelR + 0.011, wheelZ - 0.016, 0.013, 0.006, 0.004, 0.94, 0.14, 0.12, 0.95, 0, 0.28);
  wh.addGlove(wheelX - wheelR + 0.005, wheelY + 0.012, wheelZ - 0.008, [wheelX - wheelR - 0.16, wheelY - 0.26, wheelZ - 0.22], 1, 'race');

  // Animated 6MT Short-Throw Shifter
  const sh = makeCockpitBuilder();
  const shX = cx - 0.025, shY = -0.245, shZ = 0.44;
  sh.tube([shX, -0.315, shZ], [shX, shY - 0.020, shZ], 0.040, 0.013, 12, 0.055, 0.06, 0.07, 0.55, 1);
  sh.tube([shX, shY - 0.024, shZ], [shX, shY, shZ], 0.007, 0.007, 8, trimCol[0], trimCol[1], trimCol[2], 0.9, 2);
  sh.tube([shX, shY - 0.004, shZ], [shX, shY + 0.032, shZ], 0.020, 0.022, 14, 0.085, 0.09, 0.105, 0.92, 0);
  sh.torusZ(shX, shY + 0.028, shZ, 0.012, 0.0028, 12, 5, accentCol[0], accentCol[1], accentCol[2], 0.95, 2, null, false);
  sh.addGlove(shX + 0.014, shY + 0.014, shZ - 0.014, [shX + 0.14, shY - 0.24, shZ - 0.24], -1, 'race');

  return {
    isMoto: false,
    cabin: cab.upload(gl), wheel: wh.upload(gl), shifter: sh.upload(gl),
    wheelPivot: [wheelX, wheelY, wheelZ], shifterPivot: [shX, -0.30, shZ],
    windshield: {
      tl: [pillTopX_L + 0.02, roofY - 0.01, 0.42],
      tr: [pillTopX_R - 0.02, roofY - 0.01, 0.48],
      br: [pillBotX_R - 0.02, dY + 0.095, 0.84],
      bl: [pillBotX_L + 0.02, dY + 0.095, 0.76],
    },
  };
}

// =========================================================================================
// 2) 4x4 OFF-ROAD SUV — SUZUKI JIMNY JB74 / DEFENDER BOX-FRAME COCKPIT
// =========================================================================================
function buildSuvCabin3D(gl) {
  const dashCol   = [0.14, 0.138, 0.130]; // rugged textured dark polymer
  const trimCol   = [0.58, 0.50, 0.36];   // gunmetal/bronze bolts & trim
  const accentCol = [0.95, 0.58, 0.10];   // amber off-road indicators

  const wheelX = 0.00, wheelY = -0.175, wheelZ = 0.44, wheelR = 0.152;
  const dY = -0.168, shiftX = 0.22;
  const roofY = 0.39; // taller boxy greenhouse!
  const pillTopX_L = -0.43, pillTopX_R = 0.78;
  const pillBotX_L = -0.48, pillBotX_R = 0.86; // much more upright A-pillars!

  const cab = makeCockpitBuilder();

  // Iconic Flat Squared-Off Jimny/G-Class Hood with raised boxy fender edges!
  const hoodY = -0.072;
  cab.box(0.24, hoodY, 1.24, 0.74, 0.020, 0.34, 1, 1, 1, 0.98, 4, 0, 0.015, 0, 0);
  cab.box(-0.34, hoodY + 0.018, 1.24, 0.10, 0.016, 0.32, 1, 1, 1, 0.96, 4, 0);
  cab.box( 0.82, hoodY + 0.018, 1.24, 0.10, 0.016, 0.32, 1, 1, 1, 0.96, 4, 0);

  // Boxy Roof Headliner + Upright A-Pillars + Dual A-Pillar Off-Road Grab Handles!
  cab.box(0.20, roofY + 0.050, 0.34, 0.98, 0.048, 0.36, 0.10, 0.105, 0.11, 0.52, 1, 0);
  cab.tube([pillBotX_L, -0.15, 0.68], [pillTopX_L, roofY, 0.52], 0.038, 0.036, 8, 0.11, 0.115, 0.12, 0.68, 0);
  cab.tube([pillBotX_R, -0.15, 0.76], [pillTopX_R, roofY, 0.58], 0.040, 0.038, 8, 0.11, 0.115, 0.12, 0.70, 0);
  // A-pillar grab handles (left & right!)
  cab.tube([pillBotX_L + 0.045, 0.02, 0.60], [pillTopX_L + 0.045, 0.22, 0.54], 0.011, 0.011, 8, 0.16, 0.165, 0.17, 0.85, 1);
  cab.tube([pillBotX_R - 0.045, 0.02, 0.67], [pillTopX_R - 0.045, 0.22, 0.60], 0.011, 0.011, 8, 0.16, 0.165, 0.17, 0.85, 1);

  // Flat vertical door cards
  cab.box(pillBotX_L - 0.06, -0.20, 0.44, 0.065, 0.055, 0.38, 0.09, 0.095, 0.10, 0.58, 0, 0);
  cab.box(pillBotX_R + 0.04, -0.20, 0.52, 0.065, 0.055, 0.38, 0.09, 0.095, 0.10, 0.58, 0, 0);
  cab.box(pillBotX_L - 0.08, -0.39, 0.40, 0.07, 0.18, 0.42, 0.055, 0.058, 0.062, 0.38, 0, 0);
  cab.box(pillBotX_R + 0.06, -0.39, 0.48, 0.07, 0.18, 0.42, 0.055, 0.058, 0.062, 0.38, 0, 0);

  // Center mirror (matId = 6) + Boxy Off-Road Wing Mirrors (matId = 7, 8)
  const mirX = 0.19, mirY = roofY - 0.075, mirZ = 0.56;
  cab.tube([mirX, roofY + 0.02, mirZ + 0.02], [mirX, mirY + 0.018, mirZ + 0.02], 0.010, 0.009, 6, 0.07, 0.075, 0.08, 0.55, 0);
  cab.box(mirX, mirY, mirZ + 0.014, 0.108, 0.034, 0.012, 0.055, 0.06, 0.065, 0.70, 0, 0);
  cab.screenQuad(mirX, mirY, mirZ, 0.198, 0.058, 6, 0.03, -0.08, [0.24, 0.76, 0.08, 0.92]);
  addWingMirrors(cab, pillBotX_L, pillBotX_R, 'boxy');
  addCabinFloorAndThighs(cab, wheelX);

  // Upright Flat Boxy Jimny JB74 Dashboard!
  cab.box(0.24, dY + 0.032, 0.78, 0.96, 0.022, 0.14, dashCol[0] * 1.08, dashCol[1] * 1.08, dashCol[2] * 1.08, 0.92, 0, 0);
  cab.box(0.24, dY - 0.045, 0.69, 0.96, 0.068, 0.065, dashCol[0], dashCol[1], dashCol[2], 0.85, 0, 0);
  cab.box(0.24, dY - 0.150, 0.71, 0.96, 0.048, 0.065, 0.065, 0.065, 0.068, 0.58, 0, 0);

  // Iconic Heavy-Duty Bolted Passenger-Side Off-Road Grab Bar!
  cab.tube([0.56, dY - 0.032, 0.58], [0.82, dY - 0.032, 0.58], 0.015, 0.015, 10, 0.22, 0.23, 0.25, 0.92, 1);
  cab.tube([0.56, dY - 0.032, 0.58], [0.56, dY - 0.032, 0.64], 0.013, 0.016, 8, trimCol[0], trimCol[1], trimCol[2], 0.94, 2);
  cab.tube([0.82, dY - 0.032, 0.58], [0.82, dY - 0.032, 0.64], 0.013, 0.016, 8, trimCol[0], trimCol[1], trimCol[2], 0.94, 2);

  // Iconic Jimny JB74 Rectangular Box-Frame Gauge Pod with Exposed Corner Bolts!
  cab.box(wheelX, dY + 0.074, 0.668, 0.158, 0.064, 0.055, dashCol[0] * 0.92, dashCol[1] * 0.92, dashCol[2] * 0.92, 0.88, 0, 0);
  cab.box(wheelX, dY + 0.132, 0.655, 0.162, 0.012, 0.065, dashCol[0] * 1.10, dashCol[1] * 1.10, dashCol[2] * 1.10, 0.94, 0, 0);
  for (const bx of [-0.142, 0.142]) {
    for (const by of [dY + 0.025, dY + 0.118]) {
      cab.tube([wheelX + bx, by, 0.610], [wheelX + bx, by, 0.620], 0.006, 0.006, 6, trimCol[0], trimCol[1], trimCol[2], 0.96, 2);
    }
  }
  cab.screenQuad(wheelX, dY + 0.074, 0.612, 0.252, 0.104, 5, -0.02, 0.0);

  // Center-Top Off-Road Inclinometer / Compass Pod mounted on dash top!
  const cx = 0.14 + shiftX;
  cab.box(cx, dY + 0.088, 0.695, 0.095, 0.036, 0.048, 0.09, 0.095, 0.10, 0.86, 0, 0);
  cab.torusZ(cx - 0.042, dY + 0.088, 0.646, 0.022, 0.0035, 14, 6, trimCol[0], trimCol[1], trimCol[2], 0.94, 2, null, false);
  cab.torusZ(cx + 0.042, dY + 0.088, 0.646, 0.022, 0.0035, 14, 6, trimCol[0], trimCol[1], trimCol[2], 0.94, 2, null, false);
  cab.box(cx - 0.042, dY + 0.088, 0.645, 0.016, 0.0025, 0.002, accentCol[0], accentCol[1], accentCol[2], 1.0, 0, 0.85);
  cab.box(cx + 0.042, dY + 0.088, 0.645, 0.016, 0.0025, 0.002, 0.22, 0.85, 0.55, 1.0, 0, 0.85);

  // Square Rugged Slatted Air Vents (left, right, center)
  for (const vx of [-0.34, 0.78]) {
    cab.box(vx, dY - 0.015, 0.625, 0.046, 0.042, 0.012, 0.06, 0.065, 0.07, 0.75, 0, 0);
    for (let s = -1; s <= 1; s++) {
      cab.box(vx, dY - 0.015 + s * 0.014, 0.616, 0.036, 0.003, 0.005, 0.22, 0.23, 0.25, 0.82, 2, 0);
    }
  }

  // Center Stack: Rugged Square Infotainment + 3 Heavy Knurled Climate Knobs + Jimny Toggle Switch Bank!
  cab.box(cx, dY - 0.045, 0.628, 0.148, 0.095, 0.024, 0.075, 0.078, 0.084, 0.78, 0, 0);
  cab.box(cx, dY - 0.002, 0.606, 0.098, 0.034, 0.005, 0.07, 0.14, 0.16, 0.92, 3, 0.22);
  cab.box(cx, dY - 0.002, 0.602, 0.076, 0.006, 0.002, accentCol[0], accentCol[1], accentCol[2], 0.95, 0, 0.50);
  // 3 Rugged Off-Road Climate Knobs
  for (let d = -1; d <= 1; d++) {
    const dx = cx + d * 0.056;
    cab.tube([dx, dY - 0.068, 0.602], [dx, dY - 0.068, 0.618], 0.017, 0.018, 12, 0.08, 0.085, 0.09, 0.76, 0);
    cab.torusZ(dx, dY - 0.068, 0.601, 0.014, 0.003, 12, 5, accentCol[0], accentCol[1], accentCol[2], 0.96, 0, 0.75, false);
  }
  // Signature Jimny Toggle Switch Bank (Window / ESP / Hill Descent)
  for (let t = -2; t <= 2; t++) {
    const tx = cx + t * 0.026;
    cab.box(tx, dY - 0.114, 0.608, 0.008, 0.014, 0.010, 0.14, 0.15, 0.17, 0.85, 2, 0, 0.22, 0, 0);
  }

  // Center Console + Static 4WD Transfer-Case Lever (2H / 4H / 4L) right behind main shifter!
  cab.box(cx - 0.02, -0.40, 0.50, 0.152, 0.105, 0.30, 0.065, 0.068, 0.074, 0.45, 0, 0);
  cab.tube([cx + 0.055, -0.315, 0.36], [cx + 0.055, -0.245, 0.36], 0.028, 0.012, 10, 0.05, 0.055, 0.06, 0.60, 1);
  cab.tube([cx + 0.055, -0.245, 0.36], [cx + 0.055, -0.205, 0.36], 0.018, 0.020, 12, 0.10, 0.105, 0.11, 0.88, 0);
  cab.torusZ(cx + 0.055, -0.206, 0.36, 0.012, 0.0028, 10, 5, accentCol[0], accentCol[1], accentCol[2], 0.96, 0, 0.55, false);
  cab.tube([wheelX, wheelY - 0.032, 0.67], [wheelX, wheelY - 0.012, wheelZ + 0.042], 0.038, 0.034, 12, 0.06, 0.065, 0.07, 0.55, 0);

  // Rugged 4-Spoke Off-Road Steering Wheel with Orange 12-o'clock Marker
  const wh = makeCockpitBuilder();
  wh.torusZ(wheelX, wheelY, wheelZ, wheelR, 0.020, 32, 10, 0.095, 0.098, 0.105, 0.90, 1, [0.95, 0.45, 0.08]);
  wh.box(wheelX - wheelR * 0.48, wheelY + 0.004, wheelZ + 0.006, wheelR * 0.44, 0.018, 0.012, 0.12, 0.125, 0.132, 0.85, 0);
  wh.box(wheelX + wheelR * 0.48, wheelY + 0.004, wheelZ + 0.006, wheelR * 0.44, 0.018, 0.012, 0.12, 0.125, 0.132, 0.85, 0);
  wh.box(wheelX - wheelR * 0.34, wheelY - wheelR * 0.44, wheelZ + 0.006, 0.016, wheelR * 0.42, 0.012, 0.12, 0.125, 0.132, 0.82, 0, 0, 0, 0, -0.45);
  wh.box(wheelX + wheelR * 0.34, wheelY - wheelR * 0.44, wheelZ + 0.006, 0.016, wheelR * 0.42, 0.012, 0.12, 0.125, 0.132, 0.82, 0, 0, 0, 0,  0.45);
  wh.tube([wheelX, wheelY - 0.004, wheelZ - 0.016], [wheelX, wheelY - 0.004, wheelZ + 0.022], 0.052, 0.058, 16, 0.085, 0.088, 0.095, 0.88, 0);
  wh.box(wheelX, wheelY - 0.004, wheelZ - 0.017, 0.026, 0.010, 0.003, trimCol[0], trimCol[1], trimCol[2], 0.96, 2);
  wh.addGlove(wheelX - wheelR + 0.005, wheelY + 0.012, wheelZ - 0.008, [wheelX - wheelR - 0.16, wheelY - 0.26, wheelZ - 0.22], 1, 'dark');

  // Main Manual Shifter
  const sh = makeCockpitBuilder();
  const shX = cx - 0.035, shY = -0.235, shZ = 0.46;
  sh.tube([shX, -0.315, shZ], [shX, shY - 0.018, shZ], 0.038, 0.014, 12, 0.055, 0.06, 0.068, 0.58, 1);
  sh.tube([shX, shY - 0.020, shZ], [shX, shY + 0.004, shZ], 0.008, 0.008, 8, trimCol[0], trimCol[1], trimCol[2], 0.9, 2);
  sh.tube([shX, shY, shZ], [shX, shY + 0.038, shZ], 0.022, 0.023, 14, 0.09, 0.095, 0.105, 0.90, 0);
  sh.addGlove(shX + 0.014, shY + 0.016, shZ - 0.014, [shX + 0.14, shY - 0.24, shZ - 0.24], -1, 'dark');

  return {
    isMoto: false,
    cabin: cab.upload(gl), wheel: wh.upload(gl), shifter: sh.upload(gl),
    wheelPivot: [wheelX, wheelY, wheelZ], shifterPivot: [shX, -0.30, shZ],
    windshield: {
      tl: [pillTopX_L + 0.02, roofY - 0.01, 0.53],
      tr: [pillTopX_R - 0.02, roofY - 0.01, 0.59],
      br: [pillBotX_R - 0.02, dY + 0.095, 0.76],
      bl: [pillBotX_L + 0.02, dY + 0.095, 0.68],
    },
  };
}

// =========================================================================================
// 3) TAIWAN BLUE MINI-TRUCK — CMC VERYCA A190 (中華菱利發財車) CAB-OVER COCKPIT
// =========================================================================================
function buildMiniTruckCabin3D(gl) {
  const dashCol = [0.22, 0.235, 0.26]; // classic utilitarian hard light-grey commercial plastic!
  const lowerCol = [0.14, 0.15, 0.17];
  const blueMetal = [0.10, 0.30, 0.68]; // exposed painted Taiwan blue cab metal!

  const wheelX = 0.00, wheelY = -0.185, wheelZ = 0.43, wheelR = 0.158;
  const dY = -0.178, shiftX = 0.22;
  const roofY = 0.41; // tall airy cab-over windshield!
  const pillTopX_L = -0.44, pillTopX_R = 0.78;
  const pillBotX_L = -0.48, pillBotX_R = 0.86; // steep close cab-over windshield, ZERO hood!

  const cab = makeCockpitBuilder();

  // Light-grey vinyl roof headliner + Sun Visors + EXPOSED PAINTED BODY-COLOR A-PILLARS!
  cab.box(0.20, roofY + 0.052, 0.38, 0.98, 0.048, 0.36, 0.34, 0.35, 0.36, 0.62, 1, 0);
  // Clip-down sun visors (left & right)
  cab.box(-0.02, roofY - 0.015, 0.50, 0.18, 0.012, 0.06, 0.28, 0.29, 0.31, 0.68, 0, 0, 0.35, 0, 0);
  cab.box( 0.46, roofY - 0.015, 0.52, 0.18, 0.012, 0.06, 0.28, 0.29, 0.31, 0.68, 0, 0, 0.35, 0, 0);
  // Steep exposed body-colored (mat=4) metal A-pillars & upper door frames!
  cab.tube([pillBotX_L, -0.16, 0.66], [pillTopX_L, roofY, 0.54], 0.034, 0.032, 8, 1, 1, 1, 0.82, 4);
  cab.tube([pillBotX_R, -0.16, 0.72], [pillTopX_R, roofY, 0.58], 0.036, 0.034, 8, 1, 1, 1, 0.84, 4);
  cab.box(pillBotX_L - 0.06, -0.19, 0.44, 0.06, 0.045, 0.38, 1, 1, 1, 0.78, 4, 0);
  cab.box(pillBotX_R + 0.04, -0.19, 0.52, 0.06, 0.045, 0.38, 1, 1, 1, 0.78, 4, 0);
  cab.box(pillBotX_L - 0.08, -0.39, 0.40, 0.07, 0.18, 0.42, lowerCol[0], lowerCol[1], lowerCol[2], 0.44, 0, 0);
  cab.box(pillBotX_R + 0.06, -0.39, 0.48, 0.07, 0.18, 0.42, lowerCol[0], lowerCol[1], lowerCol[2], 0.44, 0, 0);

  // Center mirror (matId = 6) + Utility Black Mirrors (matId = 7, 8)
  const mirX = 0.19, mirY = roofY - 0.075, mirZ = 0.56;
  cab.tube([mirX, roofY + 0.02, mirZ + 0.02], [mirX, mirY + 0.018, mirZ + 0.02], 0.009, 0.008, 6, 0.08, 0.085, 0.09, 0.58, 0);
  cab.box(mirX, mirY, mirZ + 0.014, 0.100, 0.030, 0.010, 0.07, 0.075, 0.08, 0.70, 0, 0);
  cab.screenQuad(mirX, mirY, mirZ, 0.184, 0.052, 6, 0.03, -0.08, [0.24, 0.76, 0.08, 0.92]);
  addWingMirrors(cab, pillBotX_L, pillBotX_R, 'util');
  addCabinFloorAndThighs(cab, wheelX);

  // Shallow Flat Utilitarian Light-Grey Commercial Dash + Open Parcel Tray + Tissue Box!
  cab.box(0.22, dY + 0.022, 0.69, 0.95, 0.018, 0.11, dashCol[0] * 1.05, dashCol[1] * 1.05, dashCol[2] * 1.05, 0.90, 0, 0);
  cab.box(0.22, dY - 0.048, 0.64, 0.95, 0.062, 0.055, dashCol[0], dashCol[1], dashCol[2], 0.84, 0, 0);
  cab.box(0.22, dY - 0.148, 0.68, 0.95, 0.042, 0.055, lowerCol[0], lowerCol[1], lowerCol[2], 0.55, 0, 0);
  // Classic Taiwan blue-and-white tissue box sitting on passenger dash shelf!
  cab.box(0.62, dY + 0.062, 0.68, 0.092, 0.030, 0.048, 0.86, 0.88, 0.92, 0.92, 0, 0, 0, -0.14, 0);
  cab.box(0.62, dY + 0.082, 0.68, 0.086, 0.012, 0.044, blueMetal[0], blueMetal[1], blueMetal[2], 0.94, 0, 0, 0, -0.14, 0);
  cab.box(0.62, dY + 0.100, 0.68, 0.028, 0.016, 0.008, 0.96, 0.97, 0.98, 0.96, 0, 0, 0.18, -0.14, 0);

  // Simple Flat Commercial Instrument Cluster Hood (no sporty double-bubble)
  cab.box(wheelX, dY + 0.116, 0.645, 0.148, 0.012, 0.068, dashCol[0] * 1.06, dashCol[1] * 1.06, dashCol[2] * 1.06, 0.92, 0, 0);
  cab.box(wheelX - 0.144, dY + 0.064, 0.645, 0.012, 0.054, 0.064, dashCol[0] * 0.84, dashCol[1] * 0.84, dashCol[2] * 0.84, 0.72, 0, 0);
  cab.box(wheelX + 0.144, dY + 0.064, 0.645, 0.012, 0.054, 0.064, dashCol[0] * 0.84, dashCol[1] * 0.84, dashCol[2] * 0.84, 0.72, 0, 0);
  cab.screenQuad(wheelX, dY + 0.066, 0.622, 0.244, 0.098, 5, -0.04, 0.0);

  // Rectangular Slatted Grey Plastic Air Vents
  for (const vx of [-0.33, 0.75]) {
    cab.box(vx, dY - 0.018, 0.592, 0.044, 0.028, 0.010, 0.07, 0.075, 0.085, 0.74, 0, 0);
    for (let s = -1; s <= 1; s++) {
      cab.box(vx, dY - 0.018 + s * 0.009, 0.584, 0.036, 0.0025, 0.004, 0.20, 0.21, 0.23, 0.80, 0, 0);
    }
  }

  // Utilitarian Center Stack: 1-DIN AM/FM Radio + 3 Manual Horizontal HVAC Sliders (NO touchscreen!)
  const cx = 0.14 + shiftX;
  cab.box(cx, dY - 0.045, 0.598, 0.132, 0.078, 0.018, 0.095, 0.10, 0.11, 0.76, 0, 0);
  // 1-DIN Stereo faceplate + green LCD frequency readout
  cab.box(cx, dY + 0.002, 0.584, 0.108, 0.024, 0.008, 0.055, 0.06, 0.068, 0.82, 0, 0);
  cab.box(cx - 0.016, dY + 0.002, 0.578, 0.046, 0.011, 0.002, 0.20, 0.88, 0.42, 1.0, 0, 0.70);
  cab.tube([cx - 0.084, dY + 0.002, 0.576], [cx - 0.084, dY + 0.002, 0.584], 0.008, 0.008, 8, 0.18, 0.19, 0.21, 0.85, 0);
  // 3 Manual Horizontal HVAC Slider Tracks (Temp blue-to-red, Fan, Mode)
  for (let row = 0; row < 3; row++) {
    const sy = dY - 0.042 - row * 0.022;
    cab.box(cx, sy, 0.584, 0.085, 0.004, 0.004, 0.03, 0.035, 0.04, 0.65, 0, 0);
    if (row === 0) {
      cab.box(cx - 0.035, sy + 0.008, 0.583, 0.036, 0.003, 0.002, 0.18, 0.58, 0.96, 1.0, 0, 0.55);
      cab.box(cx + 0.035, sy + 0.008, 0.583, 0.036, 0.003, 0.002, 0.92, 0.22, 0.16, 1.0, 0, 0.55);
    }
    const knobX = cx + (row - 1) * 0.028;
    cab.box(knobX, sy, 0.578, 0.010, 0.008, 0.008, 0.18, 0.19, 0.21, 0.88, 0, 0);
  }

  // Flat Walk-Through Floor (no bulky sports tunnel — just low engine hump + steering column)
  cab.box(cx - 0.02, -0.45, 0.46, 0.11, 0.06, 0.26, 0.09, 0.095, 0.105, 0.45, 0, 0);
  cab.tube([wheelX, wheelY - 0.035, 0.64], [wheelX, wheelY - 0.012, wheelZ + 0.042], 0.034, 0.030, 12, 0.12, 0.125, 0.135, 0.58, 0);

  // Large Thin-Rim Commercial 2-Spoke Utility Steering Wheel (Veryca style!)
  const wh = makeCockpitBuilder();
  wh.torusZ(wheelX, wheelY, wheelZ, wheelR, 0.0155, 32, 10, 0.11, 0.115, 0.125, 0.88, 1, null, false);
  wh.box(wheelX - wheelR * 0.48, wheelY - 0.010, wheelZ + 0.006, wheelR * 0.46, 0.016, 0.011, 0.14, 0.145, 0.155, 0.84, 0);
  wh.box(wheelX + wheelR * 0.48, wheelY - 0.010, wheelZ + 0.006, wheelR * 0.46, 0.016, 0.011, 0.14, 0.145, 0.155, 0.84, 0);
  wh.box(wheelX, wheelY - 0.006, wheelZ - 0.008, 0.064, 0.034, 0.016, 0.12, 0.125, 0.135, 0.86, 0);
  wh.box(wheelX, wheelY - 0.006, wheelZ - 0.025, 0.024, 0.008, 0.003, 0.72, 0.75, 0.80, 0.94, 2);
  wh.addGlove(wheelX - wheelR + 0.005, wheelY + 0.012, wheelZ - 0.008, [wheelX - wheelR - 0.16, wheelY - 0.26, wheelZ - 0.22], 1, 'work');

  // Tall Skinny Dog-Leg Floor Shifter rising from black rubber accordion boot!
  const sh = makeCockpitBuilder();
  const shX = cx - 0.04, shY = -0.205, shZ = 0.45;
  sh.tube([shX, -0.39, shZ], [shX, -0.31, shZ], 0.046, 0.020, 12, 0.06, 0.065, 0.072, 0.60, 1);
  sh.tube([shX, -0.315, shZ], [shX, shY, shZ], 0.0065, 0.0065, 8, 0.14, 0.15, 0.16, 0.85, 2);
  sh.tube([shX, shY - 0.005, shZ], [shX, shY + 0.036, shZ], 0.019, 0.022, 12, 0.09, 0.095, 0.105, 0.88, 0);
  sh.addGlove(shX + 0.014, shY + 0.018, shZ - 0.014, [shX + 0.14, shY - 0.24, shZ - 0.24], -1, 'work');

  return {
    isMoto: false,
    cabin: cab.upload(gl), wheel: wh.upload(gl), shifter: sh.upload(gl),
    wheelPivot: [wheelX, wheelY, wheelZ], shifterPivot: [shX, -0.38, shZ],
    windshield: {
      tl: [pillTopX_L + 0.02, roofY - 0.01, 0.55],
      tr: [pillTopX_R - 0.02, roofY - 0.01, 0.59],
      br: [pillBotX_R - 0.02, dY + 0.095, 0.72],
      bl: [pillBotX_L + 0.02, dY + 0.095, 0.66],
    },
  };
}

// =========================================================================================
// 4 & 5) HEAVY 6x4 COMMERCIAL TRUCKS — HINO 700 DUMP TRUCK & FUSO SUPER GREAT FREIGHT
// =========================================================================================
function buildHeavyTruckCabin3D(gl, id) {
  const isDump = id === 'dump';
  const dashCol  = isDump ? [0.15, 0.138, 0.125] : [0.115, 0.128, 0.152]; // rugged work grey-brown vs highway slate-navy
  const trimCol  = isDump ? [0.48, 0.50, 0.54]   : [0.68, 0.72, 0.78];
  const lowerCol = [0.075, 0.08, 0.09];

  const wheelX = 0.00, wheelY = -0.192, wheelZ = 0.43, wheelR = 0.172; // large heavy truck steering wheel!
  const dY = -0.185, shiftX = 0.23;
  const roofY = 0.44; // tall panoramic heavy-truck cab!
  const pillTopX_L = -0.46, pillTopX_R = 0.82;
  const pillBotX_L = -0.50, pillBotX_R = 0.88;

  const cab = makeCockpitBuilder();

  // Overhead Commercial Storage Console Shelf + Dual Cubby Bays + CB Radio / Clearance Switches!
  cab.box(0.20, roofY + 0.055, 0.36, 1.02, 0.052, 0.36, 0.11, 0.115, 0.125, 0.55, 1, 0);
  cab.box(0.20, roofY - 0.018, 0.50, 0.72, 0.036, 0.09, dashCol[0] * 0.92, dashCol[1] * 0.92, dashCol[2] * 0.92, 0.72, 0, 0);
  // Left & Right overhead storage cubby doors
  cab.box(-0.10, roofY - 0.018, 0.412, 0.18, 0.026, 0.006, 0.08, 0.085, 0.095, 0.80, 0, 0);
  cab.box( 0.50, roofY - 0.018, 0.412, 0.18, 0.026, 0.006, 0.08, 0.085, 0.095, 0.80, 0, 0);
  // Center Overhead CB Radio / Digital Tachograph unit with glowing amber LCD!
  cab.box(0.20, roofY - 0.018, 0.412, 0.10, 0.026, 0.008, 0.045, 0.05, 0.058, 0.84, 0, 0);
  cab.box(0.20, roofY - 0.018, 0.405, 0.056, 0.012, 0.002, 0.98, 0.62, 0.12, 1.0, 0, 0.80);

  // Steep Heavy-Duty Cab-Over A-Pillars + Grab Handles + Door Cards
  cab.tube([pillBotX_L, -0.16, 0.68], [pillTopX_L, roofY, 0.54], 0.042, 0.038, 8, 0.11, 0.115, 0.125, 0.68, 0);
  cab.tube([pillBotX_R, -0.16, 0.74], [pillTopX_R, roofY, 0.58], 0.044, 0.040, 8, 0.11, 0.115, 0.125, 0.70, 0);
  cab.tube([pillBotX_L + 0.05, -0.02, 0.61], [pillTopX_L + 0.05, 0.24, 0.55], 0.012, 0.012, 8, 0.16, 0.165, 0.175, 0.85, 1);
  cab.tube([pillBotX_R - 0.05, -0.02, 0.67], [pillTopX_R - 0.05, 0.24, 0.59], 0.012, 0.012, 8, 0.16, 0.165, 0.175, 0.85, 1);
  cab.box(pillBotX_L - 0.06, -0.20, 0.44, 0.07, 0.055, 0.38, 0.09, 0.095, 0.10, 0.56, 0, 0);
  cab.box(pillBotX_R + 0.04, -0.20, 0.52, 0.07, 0.055, 0.38, 0.09, 0.095, 0.10, 0.56, 0, 0);
  cab.box(pillBotX_L - 0.08, -0.40, 0.40, 0.07, 0.18, 0.42, 0.055, 0.06, 0.065, 0.38, 0, 0);
  cab.box(pillBotX_R + 0.06, -0.40, 0.48, 0.07, 0.18, 0.42, 0.055, 0.06, 0.065, 0.38, 0, 0);

  // Center Cab Mirror (matId = 6) + Tall Chrome West-Coast Mirrors + Lower Spotter Mirrors (matId = 7, 8)!
  const mirX = 0.20, mirY = roofY - 0.082, mirZ = 0.54;
  cab.tube([mirX, roofY - 0.03, mirZ + 0.02], [mirX, mirY + 0.018, mirZ + 0.02], 0.010, 0.009, 6, 0.07, 0.075, 0.08, 0.55, 0);
  cab.box(mirX, mirY, mirZ + 0.014, 0.105, 0.032, 0.012, 0.055, 0.06, 0.065, 0.70, 0, 0);
  cab.screenQuad(mirX, mirY, mirZ, 0.194, 0.054, 6, 0.03, -0.08, [0.24, 0.76, 0.08, 0.92]);

  const heavyMirrors = [
    { side: -1, matId: 7, baseX: pillBotX_L, mx: -0.62, my: 0.04, mz: 0.64, yaw:  0.28, uv: [0.04, 0.48, 0.12, 0.90] },
    { side:  1, matId: 8, baseX: pillBotX_R, mx:  0.98, my: 0.04, mz: 0.78, yaw: -0.26, uv: [0.52, 0.96, 0.12, 0.90] },
  ];
  for (const sm of heavyMirrors) {
    // Chrome West-Coast upper & lower tubular C-brackets
    cab.tube([sm.baseX, sm.my + 0.13, sm.mz + 0.03], [sm.mx, sm.my + 0.13, sm.mz + 0.015], 0.009, 0.009, 6, 0.68, 0.72, 0.78, 0.92, 2);
    cab.tube([sm.baseX, sm.my - 0.13, sm.mz + 0.03], [sm.mx, sm.my - 0.13, sm.mz + 0.015], 0.009, 0.009, 6, 0.68, 0.72, 0.78, 0.92, 2);
    cab.tube([sm.mx, sm.my - 0.13, sm.mz + 0.015], [sm.mx, sm.my + 0.13, sm.mz + 0.015], 0.008, 0.008, 6, 0.68, 0.72, 0.78, 0.92, 2);
    // Main tall West-Coast mirror
    cab.box(sm.mx, sm.my + 0.02, sm.mz + 0.014, 0.060, 0.115, 0.015, 0.06, 0.065, 0.075, 0.80, 0, 0, 0, sm.yaw, 0);
    cab.screenQuad(sm.mx - sm.side * 0.005, sm.my + 0.02, sm.mz - 0.004, 0.104, 0.204, sm.matId, 0.0, sm.yaw, sm.uv);
    // Secondary lower wide-angle convex spotter mirror housing
    cab.box(sm.mx, sm.my - 0.125, sm.mz + 0.014, 0.056, 0.032, 0.014, 0.07, 0.075, 0.085, 0.82, 0, 0, 0.10, sm.yaw, 0);
    cab.screenQuad(sm.mx - sm.side * 0.005, sm.my - 0.125, sm.mz - 0.003, 0.096, 0.050, sm.matId, 0.10, sm.yaw, sm.uv);
  }
  addCabinFloorAndThighs(cab, wheelX);

  // Wrap-Around Commercial Truck Dashboard (angled toward driver!)
  cab.box(0.24, dY + 0.024, 0.72, 0.98, 0.020, 0.12, dashCol[0] * 1.06, dashCol[1] * 1.06, dashCol[2] * 1.06, 0.90, 0, 0);
  cab.box(0.24, dY - 0.052, 0.65, 0.98, 0.068, 0.065, dashCol[0], dashCol[1], dashCol[2], 0.84, 0, 0);
  cab.box(0.24, dY - 0.155, 0.69, 0.98, 0.048, 0.065, lowerCol[0], lowerCol[1], lowerCol[2], 0.56, 0, 0);

  // Heavy Commercial Diesel Instrument Cluster Binnacle
  cab.box(wheelX, dY + 0.118, 0.655, 0.162, 0.014, 0.074, dashCol[0] * 1.08, dashCol[1] * 1.08, dashCol[2] * 1.08, 0.92, 0, 0);
  cab.box(wheelX - 0.158, dY + 0.064, 0.655, 0.014, 0.058, 0.070, dashCol[0] * 0.84, dashCol[1] * 0.84, dashCol[2] * 0.84, 0.70, 0, 0);
  cab.box(wheelX + 0.158, dY + 0.064, 0.655, 0.014, 0.058, 0.070, dashCol[0] * 0.84, dashCol[1] * 0.84, dashCol[2] * 0.84, 0.70, 0, 0);
  cab.screenQuad(wheelX, dY + 0.066, 0.630, 0.264, 0.106, 5, -0.05, 0.0);

  // Angled Commercial Center Wing: Illuminated Rocker Switch Bank + Yellow/Red Air-Brake Valves!
  const cx = 0.16 + shiftX;
  cab.box(cx, dY - 0.036, 0.605, 0.178, 0.092, 0.022, 0.08, 0.085, 0.095, 0.78, 0, 0, 0, -0.14, 0);
  // Row of 6 commercial illuminated rocker switches (Beacons / PTO / Exhaust Brake / Diff Lock / Fog / Hazard)
  const swCols = [
    [0.98, 0.68, 0.10], [0.95, 0.22, 0.16], [0.20, 0.82, 0.45],
    [0.98, 0.68, 0.10], [0.22, 0.68, 0.98], [0.95, 0.22, 0.16],
  ];
  for (let i = 0; i < 6; i++) {
    const sx = cx - 0.115 + i * 0.044;
    cab.box(sx, dY + 0.016, 0.588, 0.013, 0.018, 0.008, 0.05, 0.055, 0.065, 0.82, 0, 0, 0, -0.14, 0);
    cab.box(sx, dY + 0.022, 0.580, 0.009, 0.005, 0.002, swCols[i][0], swCols[i][1], swCols[i][2], 1.0, 0, 0.85, 0, -0.14, 0);
  }
  // Iconic Yellow (Parking) & Red (Emergency/Trailer) Air-Brake Push-Pull Valves!
  cab.tube([cx - 0.095, dY - 0.042, 0.592], [cx - 0.095, dY - 0.042, 0.562], 0.008, 0.008, 8, 0.70, 0.74, 0.78, 0.90, 2);
  cab.tube([cx - 0.095, dY - 0.042, 0.564], [cx - 0.095, dY - 0.042, 0.550], 0.019, 0.018, 6, 0.96, 0.80, 0.10, 0.98, 0, 0.15);
  cab.tube([cx - 0.035, dY - 0.042, 0.598], [cx - 0.035, dY - 0.042, 0.568], 0.008, 0.008, 8, 0.70, 0.74, 0.78, 0.90, 2);
  cab.tube([cx - 0.035, dY - 0.042, 0.570], [cx - 0.035, dY - 0.042, 0.556], 0.019, 0.018, 8, 0.92, 0.16, 0.14, 0.98, 0, 0.15);

  if (isDump) {
    // DUMP TRUCK SPECIFIC: Rugged Heavy HVAC Dials + Hydraulic PTO Dump-Bed Hoist Lever!
    for (let d = 0; d < 2; d++) {
      const dx = cx + 0.055 + d * 0.055;
      cab.tube([dx, dY - 0.042, 0.585], [dx, dY - 0.042, 0.602], 0.016, 0.017, 10, 0.07, 0.075, 0.08, 0.76, 0);
      cab.torusZ(dx, dY - 0.042, 0.584, 0.011, 0.0025, 10, 5, 0.98, 0.64, 0.10, 0.95, 0, 0.65, false);
    }
    // Hydraulic PTO Bed-Lift Lever with yellow-black hazard handle beside shifter
    cab.tube([cx + 0.11, -0.35, 0.44], [cx + 0.11, -0.22, 0.46], 0.009, 0.009, 8, 0.55, 0.58, 0.62, 0.90, 2);
    cab.tube([cx + 0.11, -0.22, 0.46], [cx + 0.11, -0.175, 0.46], 0.018, 0.018, 10, 0.96, 0.74, 0.08, 0.96, 0);
    cab.box(cx + 0.11, -0.195, 0.46, 0.019, 0.006, 0.019, 0.06, 0.065, 0.07, 0.85, 0);
  } else {
    // FREIGHT / LOGISTICS TRUCK SPECIFIC: Mounted GPS Dispatch & Reefer-Temp Tablet on Dash Wing!
    cab.box(cx + 0.082, dY - 0.032, 0.584, 0.076, 0.052, 0.010, 0.045, 0.05, 0.058, 0.85, 0, 0, 0, -0.22, 0);
    cab.box(cx + 0.080, dY - 0.032, 0.576, 0.066, 0.042, 0.003, 0.06, 0.16, 0.28, 0.96, 3, 0.28, 0, -0.22, 0);
    cab.box(cx + 0.078, dY - 0.014, 0.572, 0.050, 0.010, 0.002, 0.22, 0.86, 0.98, 1.0, 0, 0.65, 0, -0.22, 0); // -18°C Reefer bar
    cab.box(cx + 0.078, dY - 0.042, 0.572, 0.054, 0.012, 0.002, 0.24, 0.84, 0.48, 1.0, 0, 0.55, 0, -0.22, 0); // Route GPS bar
  }

  // Heavy Rectangular Truck Vents
  for (const vx of [-0.36, 0.78]) {
    cab.box(vx, dY - 0.018, 0.605, 0.048, 0.034, 0.010, 0.06, 0.065, 0.075, 0.74, 0, 0);
    for (let s = -1; s <= 1; s++) {
      cab.box(vx, dY - 0.018 + s * 0.010, 0.597, 0.038, 0.003, 0.004, 0.22, 0.24, 0.26, 0.82, 2, 0);
    }
  }
  cab.tube([wheelX, wheelY - 0.036, 0.65], [wheelX, wheelY - 0.014, wheelZ + 0.044], 0.040, 0.036, 12, 0.07, 0.075, 0.085, 0.58, 0);

  // Large 4-Spoke Heavy Commercial Truck Steering Wheel!
  const wh = makeCockpitBuilder();
  wh.torusZ(wheelX, wheelY, wheelZ, wheelR, 0.019, 32, 10, 0.095, 0.10, 0.11, 0.90, 1, null, false);
  wh.box(wheelX - wheelR * 0.48, wheelY + 0.006, wheelZ + 0.006, wheelR * 0.46, 0.017, 0.012, 0.115, 0.12, 0.13, 0.85, 0);
  wh.box(wheelX + wheelR * 0.48, wheelY + 0.006, wheelZ + 0.006, wheelR * 0.46, 0.017, 0.012, 0.115, 0.12, 0.13, 0.85, 0);
  wh.box(wheelX - wheelR * 0.34, wheelY - wheelR * 0.45, wheelZ + 0.006, 0.016, wheelR * 0.42, 0.012, 0.115, 0.12, 0.13, 0.82, 0, 0, 0, 0, -0.44);
  wh.box(wheelX + wheelR * 0.34, wheelY - wheelR * 0.45, wheelZ + 0.006, 0.016, wheelR * 0.42, 0.012, 0.115, 0.12, 0.13, 0.82, 0, 0, 0, 0,  0.44);
  if (!isDump) {
    wh.box(wheelX - wheelR * 0.48, wheelY + 0.002, wheelZ - 0.005, wheelR * 0.32, 0.005, 0.004, trimCol[0], trimCol[1], trimCol[2], 0.95, 2);
    wh.box(wheelX + wheelR * 0.48, wheelY + 0.002, wheelZ - 0.005, wheelR * 0.32, 0.005, 0.004, trimCol[0], trimCol[1], trimCol[2], 0.95, 2);
  }
  wh.tube([wheelX, wheelY - 0.004, wheelZ - 0.016], [wheelX, wheelY - 0.004, wheelZ + 0.022], 0.056, 0.062, 18, 0.08, 0.085, 0.095, 0.88, 0);
  wh.torusZ(wheelX, wheelY - 0.004, wheelZ - 0.017, 0.024, 0.0036, 16, 6, trimCol[0], trimCol[1], trimCol[2], 0.98, 2, null, false);
  wh.addGlove(wheelX - wheelR + 0.005, wheelY + 0.012, wheelZ - 0.008, [wheelX - wheelR - 0.16, wheelY - 0.26, wheelZ - 0.22], 1, 'work');

  // Tall Heavy-Duty Range-Splitter Truck Shifter
  const sh = makeCockpitBuilder();
  const shX = cx - 0.04, shY = -0.195, shZ = 0.44;
  sh.tube([shX, -0.39, shZ], [shX, -0.30, shZ], 0.050, 0.022, 12, 0.055, 0.06, 0.068, 0.58, 1);
  sh.tube([shX, -0.305, shZ], [shX, shY, shZ], 0.0085, 0.0085, 8, 0.50, 0.54, 0.58, 0.88, 2);
  sh.tube([shX, shY - 0.006, shZ], [shX, shY + 0.044, shZ], 0.022, 0.025, 14, 0.085, 0.09, 0.10, 0.90, 0);
  // Range splitter toggle button on front of knob
  sh.box(shX, shY + 0.024, shZ + 0.024, 0.008, 0.010, 0.006, 0.92, 0.18, 0.14, 0.95, 0, 0.25);
  sh.addGlove(shX + 0.014, shY + 0.020, shZ - 0.014, [shX + 0.14, shY - 0.24, shZ - 0.24], -1, 'work');

  return {
    isMoto: false,
    cabin: cab.upload(gl), wheel: wh.upload(gl), shifter: sh.upload(gl),
    wheelPivot: [wheelX, wheelY, wheelZ], shifterPivot: [shX, -0.38, shZ],
    windshield: {
      tl: [pillTopX_L + 0.02, roofY - 0.055, 0.55],
      tr: [pillTopX_R - 0.02, roofY - 0.055, 0.59],
      br: [pillBotX_R - 0.02, dY + 0.095, 0.74],
      bl: [pillBotX_L + 0.02, dY + 0.095, 0.68],
    },
  };
}

// =========================================================================================
// 6 & 7) SUPERBIKE (YZF-R1) & 150cc SPORT SCOOTER (SYM DRGBT 158) COCKPITS
// =========================================================================================
function buildMotoCabin3D(gl, id) {
  const isScoot = id === 'scooter';
  const cab = makeCockpitBuilder();
  const bar = makeCockpitBuilder();

  if (!isScoot) {
    // --- SUPERBIKE (YZF-R1): Carbon Inner Cowl + Swept Aero Winglets + Curved Bubble Screen + Sculpted Tank + Steering Damper + Switchgear ---
    cab.box(0.0, -0.225, 0.67, 0.22, 0.016, 0.11, 0.06, 0.065, 0.075, 0.78, 0, 0, -0.24, 0, 0);
    cab.box(-0.24, -0.175, 0.64, 0.022, 0.062, 0.15, 1, 1, 1, 0.94, 4, 0, -0.20,  0.32, -0.52);
    cab.box( 0.24, -0.175, 0.64, 0.022, 0.062, 0.15, 1, 1, 1, 0.94, 4, 0, -0.20, -0.32,  0.52);
    cab.box( 0.0,  -0.195, 0.75, 0.21,  0.014, 0.055, 1, 1, 1, 0.96, 4, 0, -0.35, 0, 0);
    // Carbon inner fairing aero winglets
    cab.box(-0.29, -0.145, 0.68, 0.055, 0.008, 0.045, 0.07, 0.075, 0.085, 0.88, 0, 0, -0.12, 0.24, -0.18);
    cab.box( 0.29, -0.145, 0.68, 0.055, 0.008, 0.045, 0.07, 0.075, 0.085, 0.88, 0, 0, -0.12,-0.24,  0.18);

    // Smooth 10-segment curved aerodynamic bubble windscreen arch rim
    const archPts = [];
    for (let i = 0; i <= 10; i++) {
      const t = (i / 10) * Math.PI;
      archPts.push([Math.cos(t) * 0.255, -0.11 + Math.sin(t) * 0.195, 0.62 + Math.sin(t) * 0.065]);
    }
    for (let i = 0; i < 10; i++) {
      cab.tube(archPts[i], archPts[i + 1], 0.0085, 0.0085, 7, 0.05, 0.055, 0.065, 0.85, 3);
    }

    // Sculpted 3-tier Rounded Fuel Tank + CNC Aluminum Racing Gas Cap
    cab.box(0.0, -0.355, 0.32, 0.155, 0.048, 0.18, 1, 1, 1, 0.88, 4, 0, 0.16, 0, 0);
    cab.box(0.0, -0.315, 0.33, 0.118, 0.022, 0.14, 1, 1, 1, 0.94, 4, 0, 0.12, 0, 0);
    cab.box(0.0, -0.330, 0.44, 0.075, 0.014, 0.055, 0.06, 0.065, 0.075, 0.80, 0, 0, -0.25, 0, 0); // carbon tank pad
    cab.torusZ(0.0, -0.288, 0.33, 0.032, 0.0045, 16, 6, 0.76, 0.79, 0.84, 0.96, 2, null, false);

    // Live MotoGP TFT Dash
    cab.box(0.0, -0.132, 0.638, 0.115, 0.054, 0.011, 0.055, 0.06, 0.07, 0.82, 0, 0, -0.24, 0, 0);
    cab.screenQuad(0.0, -0.128, 0.616, 0.208, 0.092, 5, -0.24, 0.0);

    // Twin Stalked Superbike Side Mirrors (matId 7=L, 8=R)
    for (const s of [-1, 1]) {
      cab.tube([s * 0.225, -0.075, 0.64], [s * 0.355, 0.025, 0.60], 0.0085, 0.007, 7, 0.065, 0.07, 0.08, 0.82, 0);
      cab.box(s * 0.415, 0.042, 0.605, 0.074, 0.032, 0.012, 0.055, 0.06, 0.07, 0.86, 0, 0, 0, -s * 0.18, 0);
      cab.screenQuad(s * 0.415, 0.042, 0.590, 0.132, 0.054, s < 0 ? 7 : 8, 0, -s * 0.18, s < 0 ? [0.04, 0.48, 0.12, 0.90] : [0.52, 0.96, 0.12, 0.90]);
    }

    // CNC Billet Triple Clamp + Gold Ohlins Steering Damper + Forks + Switchgear + Brake Lever Guard!
    bar.box(0.0, -0.225, 0.48, 0.138, 0.012, 0.036, 0.72, 0.76, 0.80, 0.94, 2);
    bar.tube([0.0, -0.225, 0.48], [0.0, -0.206, 0.48], 0.018, 0.016, 6, 0.20, 0.22, 0.25, 0.9, 2);
    // Gold Ohlins rotary/linear steering damper across top of triple clamp
    bar.tube([-0.085, -0.208, 0.455], [0.085, -0.208, 0.455], 0.009, 0.009, 10, 0.94, 0.72, 0.14, 0.96, 2);
    // Translucent brake fluid reservoir cup on right clip-on
    bar.tube([0.165, -0.205, 0.51], [0.165, -0.172, 0.51], 0.016, 0.016, 10, 0.85, 0.82, 0.66, 0.92, 3);
    bar.tube([0.165, -0.172, 0.51], [0.165, -0.165, 0.51], 0.017, 0.017, 10, 0.07, 0.075, 0.085, 0.85, 0);
    // Switchgear pods (Right: red kill switch; Left: yellow pass/mode button)
    bar.box( 0.185, -0.218, 0.468, 0.022, 0.022, 0.020, 0.06, 0.065, 0.075, 0.85, 0);
    bar.box( 0.185, -0.206, 0.454, 0.009, 0.008, 0.006, 0.94, 0.14, 0.12, 0.96, 0, 0.35);
    bar.box(-0.185, -0.218, 0.468, 0.022, 0.022, 0.020, 0.06, 0.065, 0.075, 0.85, 0);
    bar.box(-0.185, -0.206, 0.454, 0.009, 0.008, 0.006, 0.96, 0.78, 0.10, 0.96, 0, 0.30);

    for (const s of [-1, 1]) {
      bar.tube([s * 0.112, -0.255, 0.48], [s * 0.112, -0.198, 0.48], 0.024, 0.024, 14, 0.94, 0.72, 0.14, 0.98, 2);
      bar.tube([s * 0.112, -0.198, 0.48], [s * 0.112, -0.188, 0.48], 0.011, 0.011, 10, 0.12, 0.46, 0.95, 0.98, 2);
      bar.tube([s * 0.118, -0.215, 0.48], [s * 0.34, -0.238, 0.42], 0.014, 0.015, 10, 0.08, 0.085, 0.095, 0.88, 1);
      bar.tube([s * 0.20, -0.215, 0.51], [s * 0.335, -0.228, 0.465], 0.0055, 0.0045, 6, 0.76, 0.80, 0.84, 0.94, 2);
      bar.addGlove(s * 0.27, -0.220, 0.435, [s * 0.44, -0.45, 0.14], -s, 'race');
    }
    // MotoGP right brake lever guard
    bar.tube([0.345, -0.238, 0.42], [0.355, -0.235, 0.49], 0.0055, 0.0045, 6, 0.10, 0.11, 0.13, 0.88, 2);
  } else {
    // --- 150cc SPORT SCOOTER (SYM DRGBT 158): Sharp Dragon-Winglet Cowl + Exposed Billet Riser + Keyless Knob + Grocery Hook + Switchgear ---
    // Inner leg-shield apron with open front cubby, glowing blue keyless ignition ring, and Taiwan grocery hook!
    cab.box(0.0, -0.35, 0.58, 0.22, 0.098, 0.075, 0.09, 0.095, 0.105, 0.84, 0, 0, -0.15, 0, 0);
    cab.box(0.0, -0.28, 0.62, 0.23, 0.032, 0.045, 1, 1, 1, 0.94, 4, 0, -0.18, 0, 0); // painted upper apron lip
    // Glowing cyan keyless ignition knob (right side of inner apron)
    cab.torusZ(0.115, -0.325, 0.502, 0.018, 0.0035, 14, 6, 0.18, 0.78, 0.98, 1.0, 0, 0.85, false);
    cab.tube([0.115, -0.325, 0.500], [0.115, -0.325, 0.514], 0.013, 0.013, 10, 0.08, 0.085, 0.095, 0.85, 0);
    // Center Taiwan folding grocery hook!
    cab.tube([0.0, -0.325, 0.505], [0.0, -0.355, 0.488], 0.006, 0.005, 6, 0.14, 0.15, 0.17, 0.86, 2);

    // Sculpted Angular DRGBT Handlebar Cowl + Exposed Billet Handlebar Clamp!
    bar.box(0.0, -0.188, 0.562, 0.165, 0.044, 0.056, 1, 1, 1, 0.94, 4, 0, -0.18, 0, 0);
    // Sharp swept dragon side winglets on handlebar cowl
    bar.box(-0.185, -0.180, 0.555, 0.048, 0.034, 0.048, 1, 1, 1, 0.92, 4, 0, -0.16,  0.28, -0.22);
    bar.box( 0.185, -0.180, 0.555, 0.048, 0.034, 0.048, 1, 1, 1, 0.92, 4, 0, -0.16, -0.28,  0.22);
    // Exposed naked billet handlebar riser clamp below dash
    bar.box(0.0, -0.218, 0.515, 0.048, 0.018, 0.022, 0.72, 0.76, 0.80, 0.94, 2);
    bar.tube([-0.17, -0.215, 0.515], [0.17, -0.215, 0.515], 0.012, 0.012, 10, 0.20, 0.22, 0.25, 0.90, 2);

    // High-Contrast Angular TFT Dash Housing + Screen (raised cleanly above cowl so speed/fuel/CVT are 100% visible!)
    bar.box(0.0, -0.132, 0.540, 0.132, 0.048, 0.012, 0.055, 0.06, 0.07, 0.85, 0, 0, -0.24, 0, 0);
    bar.screenQuad(0.0, -0.128, 0.518, 0.224, 0.088, 5, -0.24, 0.0);

    for (const s of [-1, 1]) {
      // Twin brake master-cylinder reservoirs on handlebar
      bar.box(s * 0.175, -0.180, 0.528, 0.022, 0.014, 0.016, 0.09, 0.095, 0.105, 0.86, 0);
      // Switchgear pods (L: yellow horn/pass, R: red starter/idle-stop)
      bar.box(s * 0.215, -0.198, 0.502, 0.020, 0.020, 0.018, 0.065, 0.07, 0.08, 0.86, 0);
      bar.box(s * 0.215, -0.188, 0.488, 0.008, 0.007, 0.005, s > 0 ? 0.94 : 0.96, s > 0 ? 0.16 : 0.78, 0.12, 0.96, 0, 0.30);
      // Angular sport scooter mirrors (matId 7=L, 8=R)
      bar.tube([s * 0.165, -0.145, 0.54], [s * 0.295, 0.032, 0.54], 0.006, 0.006, 6, 0.76, 0.80, 0.84, 0.94, 2);
      bar.box(s * 0.312, 0.052, 0.548, 0.062, 0.044, 0.012, 0.065, 0.07, 0.08, 0.88, 0, 0, 0, -s * 0.14, s * 0.08);
      bar.screenQuad(s * 0.312, 0.052, 0.533, 0.108, 0.076, s < 0 ? 7 : 8, 0, -s * 0.14, s < 0 ? [0.04, 0.48, 0.12, 0.90] : [0.52, 0.96, 0.12, 0.90]);
      // Grips, levers & gloves
      bar.tube([s * 0.175, -0.195, 0.52], [s * 0.355, -0.205, 0.46], 0.015, 0.015, 10, 0.08, 0.085, 0.095, 0.88, 1);
      bar.tube([s * 0.215, -0.195, 0.55], [s * 0.355, -0.202, 0.50], 0.0055, 0.0045, 6, 0.74, 0.78, 0.82, 0.94, 2);
      bar.addGlove(s * 0.285, -0.190, 0.475, [s * 0.44, -0.43, 0.18], -s, 'dark');
    }
  }

  return {
    isMoto: true,
    cabin: cab.upload(gl), wheel: bar.upload(gl), shifter: null,
    wheelPivot: [0.0, -0.215, 0.48], shifterPivot: [0, 0, 0],
  };
}

// =========================================================================================
// NISSAN GT-R R35 NISMO GLB UNIFIED COCKPIT OVERLAY (EXACT MATCH TO nissan_gtr_r35.glb!)
// Driver eye in R35 car coordinates: (-0.352, 1.130, -0.260) — LHD native; mirrored cleanly for RHD!
// Renders ONLY the live dynamic surfaces mounted flush onto the actual R35 GLB cabin:
//   1) R35 NISMO Red-Face Tachometer + 340 KM/H Speedo Cluster (UV x: 0.0..0.5)
//   2) Iconic Polyphony Digital GT-R Center MFD Telemetry Screen (UV x: 0.5..1.0)
//   3) Live Left / Right / Center Rear-View Mirror Glass aligned to R35 GLB mirror housings!
// =========================================================================================
function buildR35GlbOverlay(gl) {
  const cab = makeCockpitBuilder();
  // Authentic R35 NISMO driver eye position: unobstructed sightline over sculpted hood & through upper wheel arc to all 3 gauges!
  const eyeX = -0.352, eyeY = 1.118, eyeZ = -0.228;
  const rel = (x, y, z) => [x - eyeX, y - eyeY, z - eyeZ];

  // 1) R35 NISMO Instrument Cluster Screen (framed cleanly inside sculpted curved binnacle, 100% legible above wheel hub!)
  const cl = rel(-0.352, 0.971, 0.542);
  cab.screenQuad(cl[0], cl[1], cl[2], 0.288, 0.108, 9, -0.05, 0.0, [0.0, 0.5, 0.0, 1.0]);

  // 2) Authentic Polyphony Digital GT-R Center Multi-Function Display (recessed flush inside gloss-black MFD bezel!)
  const mfd = rel(0.000, 0.946, 0.522);
  cab.screenQuad(mfd[0], mfd[1], mfd[2], 0.220, 0.120, 10, -0.12, 0.0, [0.5, 1.0, 0.0, 1.0]);

  // 3) Slim Auto-Dimming Center Rear-View Mirror Glass (mounted higher near headliner -> wide open forward road view!)
  const cm = rel(0.000, 1.224, 0.225);
  cab.screenQuad(cm[0], cm[1], cm[2], 0.162, 0.038, 6, 0.0, 0.0, [0.24, 0.76, 0.10, 0.90]);

  // 4) Live Left & Right Side Mirror Glass (measured pixel-exact to R35 GLB exterior wing mirror shell aperture!)
  const lm = rel(-0.912, 1.002, 0.256);
  const rm = rel( 0.912, 1.002, 0.256);
  cab.screenQuad(lm[0], lm[1], lm[2], 0.130, 0.084, 7, 0.0,  0.18, [0.04, 0.48, 0.12, 0.90]);
  cab.screenQuad(rm[0], rm[1], rm[2], 0.130, 0.084, 8, 0.0, -0.18, [0.52, 0.96, 0.12, 0.90]);

  // Empty wheel mesh placeholder (actual R35 steering wheel is rendered & rotated directly by GlbCarModel!)
  const emptyW = makeCockpitBuilder();
  return {
    isMoto: false,
    isGlbOverlay: true,
    r35Eye: [eyeX, eyeY, eyeZ],
    cabin: cab.upload(gl),
    wheel: emptyW.upload(gl),
    shifter: null,
    wheelPivot: [0, 0, 0],
    shifterPivot: [0, 0, 0],
    // Exact R35 GLB windshield inner aperture matching contoured headliner (y=1.258 at z=0.21)
    windshield: {
      tl: rel(-0.65, 1.258, 0.21),
      tr: rel( 0.65, 1.258, 0.21),
      br: rel( 0.68, 0.942, 0.84),
      bl: rel(-0.68, 0.942, 0.84),
    },
  };
}

// Build a crowned 16x10 3D curved laminated windshield mesh from exact eye-relative corners (Strada glazing!)
function buildCurvedWindshieldMesh(gl, ws) {
  if (!ws) return null;
  const nu = 16, nv = 10;
  const nVerts = (nu + 1) * (nv + 1);
  const pos = new Float32Array(nVerts * 3);
  const nrm = new Float32Array(nVerts * 3);
  const uv  = new Float32Array(nVerts * 2);
  const idx = [];
  const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const crownAmt = 0.026; // subtle 2.6cm realistic automotive windshield curvature!

  // Compute average inward glass normal
  const e1 = [ws.tr[0] - ws.tl[0], ws.tr[1] - ws.tl[1], ws.tr[2] - ws.tl[2]];
  const e2 = [ws.bl[0] - ws.tl[0], ws.bl[1] - ws.tl[1], ws.bl[2] - ws.tl[2]];
  let nx = e1[1] * e2[2] - e1[2] * e2[1];
  let ny = e1[2] * e2[0] - e1[0] * e2[2];
  let nz = e1[0] * e2[1] - e1[1] * e2[0];
  const nl = Math.hypot(nx, ny, nz) || 1;
  nx /= nl; ny /= nl; nz /= nl;
  if (nz > 0) { nx = -nx; ny = -ny; nz = -nz; } // face toward driver (-Z)

  let vi = 0;
  for (let j = 0; j <= nv; j++) {
    const v = j / nv; // 0 = bottom (bl..br), 1 = top (tl..tr)
    const pL = lerp3(ws.bl, ws.tl, v);
    const pR = lerp3(ws.br, ws.tr, v);
    for (let i = 0; i <= nu; i++) {
      const u = i / nu;
      const p = lerp3(pL, pR, u);
      const bulge = Math.sin(u * Math.PI) * Math.sin(v * Math.PI) * crownAmt;
      // Push outward along +Z (away from driver) by bulge, and pull glass 6mm inward from outer frame
      pos[vi * 3]     = p[0];
      pos[vi * 3 + 1] = p[1];
      pos[vi * 3 + 2] = p[2] + bulge - 0.006;
      const dxC = Math.cos(u * Math.PI) * 0.14;
      const dyC = Math.cos(v * Math.PI) * 0.08;
      let gx = nx + dxC, gy = ny + dyC, gz = nz;
      const gl2 = Math.hypot(gx, gy, gz) || 1;
      nrm[vi * 3]     = gx / gl2;
      nrm[vi * 3 + 1] = gy / gl2;
      nrm[vi * 3 + 2] = gz / gl2;
      uv[vi * 2]      = u;
      uv[vi * 2 + 1]  = v;
      vi++;
    }
  }
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i;
      const b = a + 1;
      const c = a + (nu + 1);
      const d = c + 1;
      idx.push(a, b, d, a, d, c);
    }
  }

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const bind = (loc, arr, size) => {
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
  };
  bind(0, pos, 3);
  bind(1, nrm, 3);
  bind(2, uv, 2);
  const ib = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(idx), gl.STATIC_DRAW);
  gl.bindVertexArray(null);

  const wBot = Math.hypot(ws.br[0] - ws.bl[0], ws.br[1] - ws.bl[1], ws.br[2] - ws.bl[2]);
  const hSide = Math.hypot(ws.tl[0] - ws.bl[0], ws.tl[1] - ws.bl[1], ws.tl[2] - ws.bl[2]);
  return { vao, count: idx.length, aspect: Math.max(1.4, wBot / Math.max(0.25, hSide)) };
}

// =========================================================================================
// FLEET FACTORY & VEHICLE-SPECIFIC LIVE INSTRUMENT CLUSTER + R35 MFD RENDERERS
// =========================================================================================
export function createCockpitFleet3D(gl) {
  const map = {
    jdm:       buildSportsCabin3D(gl),
    jdm_r35:   buildR35GlbOverlay(gl),
    superbike: buildMotoCabin3D(gl, 'superbike'),
    scooter:   buildMotoCabin3D(gl, 'scooter'),
    suv:       buildSuvCabin3D(gl),
    truck:     buildMiniTruckCabin3D(gl),
    dump:      buildHeavyTruckCabin3D(gl, 'dump'),
    bigtruck:  buildHeavyTruckCabin3D(gl, 'bigtruck'),
  };
  for (const ck of Object.values(map)) {
    if (!ck.isMoto && ck.windshield) {
      ck.glassMesh = buildCurvedWindshieldMesh(gl, ck.windshield);
    }
  }

  // Live 1024x256 HD Canvas2D Cluster + R35 Polyphony Digital MFD Telemetry Texture!
  const cv = document.createElement('canvas');
  cv.width = 1024; cv.height = 256;
  const ctx = cv.getContext('2d');
  const clusterTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, clusterTex);
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1024, 256, 0, gl.RGBA, gl.UNSIGNED_BYTE, cv);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  function drawAnalogDial(cx, cy, r, frac, label, valStr, accent, redStart = 0.82, faceBg = null, bezelCol = '#64748b') {
    if (faceBg) {
      ctx.fillStyle = faceBg;
      ctx.beginPath();
      ctx.arc(cx, cy, r + 2, 0, Math.PI * 2);
      ctx.fill();
      // Crisp brushed metallic outer gauge bezel ring
      ctx.strokeStyle = bezelCol;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(cx, cy, r + 2.5, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(cx, cy, r - 1, Math.PI * 0.75, Math.PI * 2.25);
    ctx.stroke();

    // Redline arc
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, r - 1, Math.PI * (0.75 + 1.5 * redStart), Math.PI * 2.25);
    ctx.stroke();

    // Tick marks
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1.4;
    for (let i = 0; i <= 8; i++) {
      const a = Math.PI * (0.75 + 1.5 * (i / 8));
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (r - 8), cy + Math.sin(a) * (r - 8));
      ctx.lineTo(cx + Math.cos(a) * (r - 2), cy + Math.sin(a) * (r - 2));
      ctx.stroke();
    }

    // Needle
    const na = Math.PI * (0.75 + 1.5 * Math.max(0, Math.min(1, frac)));
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(na) * (r - 9), cy + Math.sin(na) * (r - 9));
    ctx.stroke();
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.arc(cx, cy, 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#f8fafc';
    ctx.font = '800 14px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(valStr, cx, cy + r * 0.48);
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '700 8px sans-serif';
    ctx.fillText(label, cx, cy + r * 0.76);
  }

  let lastUpdateMs = 0;
  function updateCluster(phys, nowMs) {
    if (nowMs - lastUpdateMs < 40) return;
    lastUpdateMs = nowMs;
    const sp = phys.spec;
    const id = sp.id;
    const kmh = Math.round(Math.abs(phys.v) * 3.6);
    const gear = phys.v < -0.5 ? 'R' : (sp.isCvt ? 'D' : String(phys.gear));
    const redline = sp.redline || 7100;
    const rpmFrac = Math.max(0, Math.min(1, phys.rpm / redline));
    const isRed = rpmFrac > 0.86;

    ctx.save();
    ctx.scale(2, 2); // Render crisp 2x HD into 1024x256 texture using logical 512x128 coordinates!
    if (id !== 'jdm') {
      ctx.scale(2, 1);
    }

    if (id === 'superbike') {
      // --- MOTOGP RACING TFT (14.5k RPM Sweeping Bar + Shift LEDs + Lean Gauge) ---
      ctx.fillStyle = '#04060d';
      ctx.fillRect(0, 0, 256, 128);
      for (let i = 0; i < 10; i++) {
        const on = rpmFrac > 0.70 + i * 0.028;
        ctx.fillStyle = on ? (i >= 7 ? '#ef4444' : (i >= 4 ? '#facc15' : '#22c55e')) : '#1e293b';
        ctx.beginPath();
        ctx.arc(28 + i * 22, 11, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
      const segs = 24;
      const lit = Math.round(rpmFrac * segs);
      for (let i = 0; i < segs; i++) {
        const x = 10 + i * 9.8;
        const h = 10 + Math.min(18, i * 0.9);
        ctx.fillStyle = i < lit ? (i >= 20 ? '#ef4444' : (i >= 15 ? '#fb923c' : '#38bdf8')) : '#151e30';
        ctx.fillRect(x, 42 - h, 7.5, h);
      }
      ctx.strokeStyle = isRed ? '#ef4444' : '#facc15';
      ctx.lineWidth = 2;
      ctx.strokeRect(12, 48, 56, 68);
      ctx.fillStyle = isRed ? '#ef4444' : '#facc15';
      ctx.font = '900 50px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(gear, 40, 82);
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 46px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(String(kmh), 244, 74);
      ctx.fillStyle = '#38bdf8';
      ctx.font = '800 11px monospace';
      ctx.fillText('KM/H  TCS:2  PWR:1', 244, 102);
      const lean = phys.leanDeg || 0;
      ctx.fillStyle = '#fb923c';
      ctx.font = '800 12px monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`LEAN ${Math.abs(lean)}° ${lean < -2 ? '◀' : (lean > 2 ? '▶' : '●')}`, 80, 118);
    } else if (id === 'scooter') {
      // --- SYM DRGBT HIGH-CONTRAST SPORT LCD (Amber/Cyan Backlit Digital) ---
      ctx.fillStyle = '#071019';
      ctx.fillRect(0, 0, 256, 128);
      ctx.strokeStyle = '#0ea5e9';
      ctx.lineWidth = 2;
      ctx.strokeRect(4, 4, 248, 120);
      const segs = 18;
      const lit = Math.round(rpmFrac * segs);
      for (let i = 0; i < segs; i++) {
        ctx.fillStyle = i < lit ? (i >= 15 ? '#f97316' : '#22d3ee') : '#162838';
        ctx.fillRect(14 + i * 12.6, 14, 9.5, 16);
      }
      ctx.fillStyle = '#f8fafc';
      ctx.font = '900 58px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(kmh), 124, 70);
      ctx.fillStyle = '#38bdf8';
      ctx.font = '800 13px monospace';
      ctx.textAlign = 'left';
      ctx.fillText('KM/H', 194, 82);
      ctx.fillStyle = '#facc15';
      ctx.font = '800 12px monospace';
      ctx.fillText('FUEL ████', 14, 112);
      ctx.fillStyle = '#94a3b8';
      ctx.textAlign = 'right';
      ctx.fillText(`CVT ${Math.round(phys.rpm)} RPM`, 242, 112);
    } else if (id === 'suv') {
      // --- SUZUKI JIMNY JB74 TWIN SQUARE-POD OFF-ROAD DIALS + 4WD STATUS ---
      ctx.fillStyle = '#0c0d0f';
      ctx.fillRect(0, 0, 256, 128);
      ctx.strokeStyle = '#3f3f46';
      ctx.lineWidth = 2;
      ctx.strokeRect(6, 6, 108, 116);
      ctx.strokeRect(142, 6, 108, 116);
      drawAnalogDial(60, 62, 44, rpmFrac, 'RPM x1000', (phys.rpm / 1000).toFixed(1), '#f97316', 0.84);
      drawAnalogDial(196, 62, 44, Math.min(1, kmh / 180), 'KM/H', String(kmh), '#f97316', 0.90);
      ctx.fillStyle = '#451a03';
      ctx.fillRect(116, 26, 24, 76);
      ctx.fillStyle = '#fb923c';
      ctx.font = '900 18px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(gear, 128, 48);
      ctx.font = '800 10px monospace';
      ctx.fillText('4H', 128, 74);
      ctx.fillText('4WD', 128, 90);
    } else if (id === 'truck') {
      // --- CMC VERYCA RETRO COMMERCIAL ANALOG CLUSTER ---
      ctx.fillStyle = '#0b0e11';
      ctx.fillRect(0, 0, 256, 128);
      drawAnalogDial(78, 66, 48, Math.min(1, kmh / 140), 'KM/H', String(kmh), '#ef4444', 0.86);
      drawAnalogDial(186, 66, 42, rpmFrac, 'x1000', (phys.rpm / 1000).toFixed(1), '#facc15', 0.85);
      ctx.fillStyle = '#064e3b';
      ctx.fillRect(114, 96, 56, 20);
      ctx.fillStyle = '#6ee7b7';
      ctx.font = '700 10px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`G:${gear} 184K`, 142, 106);
    } else if (id === 'dump' || id === 'bigtruck') {
      // --- HINO 700 / FUSO SUPER GREAT HEAVY DIESEL CLUSTER (0-3000 RPM + AIR PSI!) ---
      ctx.fillStyle = '#090c12';
      ctx.fillRect(0, 0, 256, 128);
      drawAnalogDial(60, 64, 44, rpmFrac, 'DIESEL RPM', String(Math.round(phys.rpm)), '#f59e0b', 0.82);
      drawAnalogDial(196, 64, 44, Math.min(1, kmh / 120), 'KM/H', String(kmh), '#38bdf8', 0.85);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(108, 12, 40, 104);
      ctx.fillStyle = '#facc15';
      ctx.font = '900 28px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(gear, 128, 34);
      ctx.fillStyle = '#22c55e';
      ctx.font = '700 9px monospace';
      ctx.fillText(phys.gear >= 4 ? 'HI' : 'LO', 128, 56);
      ctx.fillStyle = '#94a3b8';
      ctx.fillText('AIR PSI', 128, 72);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(114, 80, 28, 8);
      ctx.fillStyle = '#22c55e';
      ctx.fillRect(114, 92, 26, 8);
      ctx.fillStyle = id === 'dump' ? '#fb923c' : '#38bdf8';
      ctx.fillText(id === 'dump' ? 'PTO' : '-18C', 128, 110);
    } else {
      // --- NISSAN GT-R R35 NISMO DUAL-SCREEN INSTRUMENT CLUSTER (LEFT 0..256) + POLYPHONY DIGITAL MFD (RIGHT 256..512)! ---
      // 1) Left half (0..256): R35 NISMO Authentic 3-Pod Instrument Cluster (Left 340 KM/H Speedo, Center Red Carbon Tach, Right Gear/Multi-Info)
      ctx.fillStyle = '#06070a';
      ctx.fillRect(0, 0, 256, 128);
      // Left 340 KM/H Speedometer with brushed aluminum ring
      drawAnalogDial(52, 66, 39, Math.min(1, kmh / 340), 'KM/H', String(kmh), '#f8fafc', 0.92, '#10131a', '#94a3b8');
      // Center Iconic NISMO Red Carbon Tachometer (0-8000 RPM) with bright satin silver ring
      drawAnalogDial(142, 64, 47, rpmFrac, 'NISMO x1000', (phys.rpm / 1000).toFixed(1), '#ffffff', 0.86, '#7f111c', '#cbd5e1');
      // Right Gear / R-Mode Multi-Info LCD (authentic R35 dark OLED look, subtle steel border!)
      ctx.fillStyle = '#0b0e14';
      ctx.fillRect(198, 18, 50, 92);
      ctx.strokeStyle = '#334155';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(198, 18, 50, 92);
      ctx.fillStyle = isRed ? '#ef4444' : '#f8fafc';
      ctx.font = '900 36px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(gear, 223, 50);
      ctx.fillStyle = '#ef4444';
      ctx.font = '800 9px sans-serif';
      ctx.fillText('R-MODE', 223, 82);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '700 8px monospace';
      ctx.fillText('6DCT', 223, 98);

      // 2) Right half (256..512): Authentic Polyphony Digital Nissan GT-R Multi-Function Display (dark OEM satin UI, NO harsh red outline!)
      ctx.fillStyle = '#080b12';
      ctx.fillRect(256, 0, 256, 128);
      ctx.strokeStyle = '#273244';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(257, 1, 254, 126);
      // MFD Header Bar (sleek brushed gunmetal gradient header)
      ctx.fillStyle = '#151a24';
      ctx.fillRect(258, 2, 252, 18);
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '800 9.5px monospace';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText('GT-R MFD  |  ATTESA E-TS', 266, 11);
      ctx.fillStyle = '#ef4444';
      ctx.textAlign = 'right';
      ctx.fillText('NISMO', 504, 11);

      // Boost Bar Gauge (Left MFD column)
      const boostN = Math.max(0, Math.min(1, (phys.boost + 0.5) / 2.2));
      drawAnalogDial(304, 70, 35, boostN, 'BOOST BAR', `${phys.boost >= 0 ? '+' : ''}${phys.boost.toFixed(1)}`, '#38bdf8', 0.80, '#0d1320', '#475569');
      // Throttle & Torque Split Bars (Center MFD column)
      const thrPct = Math.round((phys.throttle || 0) * 100);
      const awdFront = Math.min(50, Math.round(Math.abs(phys.slip || 0) * 120 + (phys.throttle || 0) * 18));
      ctx.textAlign = 'left';
      ctx.fillStyle = '#94a3b8';
      ctx.font = '700 8.5px monospace';
      ctx.fillText(`THROTTLE ${thrPct}%`, 352, 36);
      ctx.fillStyle = '#1a2232'; ctx.fillRect(352, 44, 82, 9);
      ctx.fillStyle = '#22c55e'; ctx.fillRect(352, 44, Math.round(82 * thrPct / 100), 9);

      ctx.fillStyle = '#94a3b8';
      ctx.fillText(`AWD F${awdFront} / R${100 - awdFront}`, 352, 68);
      ctx.fillStyle = '#1a2232'; ctx.fillRect(352, 76, 82, 9);
      ctx.fillStyle = '#f59e0b'; ctx.fillRect(352, 76, Math.round(82 * (100 - awdFront) / 100), 9);

      ctx.fillStyle = '#7dd3fc';
      ctx.fillText(`OIL 94°C  H2O 88°C`, 352, 106);

      // Live G-Force Circle (Right MFD column)
      const gcx = 472, gcy = 72, gr = 27;
      ctx.strokeStyle = '#334155'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.arc(gcx, gcy, gr, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.arc(gcx, gcy, gr * 0.5, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(gcx - gr, gcy); ctx.lineTo(gcx + gr, gcy); ctx.moveTo(gcx, gcy - gr); ctx.lineTo(gcx, gcy + gr); ctx.stroke();
      const gx = Math.max(-1, Math.min(1, -(phys.steer || 0) * Math.min(1, Math.abs(phys.v) / 22)));
      const gy = Math.max(-1, Math.min(1, -(phys.accelG || 0) * 0.9));
      ctx.fillStyle = '#ef4444';
      ctx.beginPath(); ctx.arc(gcx + gx * (gr - 4), gcy + gy * (gr - 4), 4.2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#cbd5e1'; ctx.textAlign = 'center'; ctx.font = '700 8px monospace';
      ctx.fillText('G-METER', gcx, 114);
    }
    ctx.restore();

    gl.bindTexture(gl.TEXTURE_2D, clusterTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, cv);
  }

  return { map, clusterTex, updateCluster };
}
