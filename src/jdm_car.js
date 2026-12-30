// Procedural sculpted JDM Touge Sports Coupe (inspired by classic 90s Japanese fastbacks: RX-7 FD / Skyline GT-R)
// Pure geometry in code -> zero external GLB required, crisp faceted & smooth shaded body panels, GT wing, dual exhaust, 6-spoke TE37 wheels.

function makeBuilder() {
  const pos = [], nrm = [], matAo = [], idx = [];
  let vcount = 0;

  function addQuad(a, b, c, d, mat, aoA = 1, aoB = 1, aoC = 1, aoD = 1) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    const base = vcount;
    const pts = [a, b, c, d], aos = [aoA, aoB, aoC, aoD];
    for (let i = 0; i < 4; i++) {
      pos.push(pts[i][0], pts[i][1], pts[i][2]);
      nrm.push(nx, ny, nz);
      matAo.push(mat, aos[i]);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    vcount += 4;
  }

  function addBox(cx, cy, cz, hx, hy, hz, mat, ao = 0.92) {
    const x0 = cx - hx, x1 = cx + hx, y0 = cy - hy, y1 = cy + hy, z0 = cz - hz, z1 = cz + hz;
    addQuad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], mat, ao, ao, ao, ao); // top
    addQuad([x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [x0, y0, z0], mat, ao*0.5, ao*0.5, ao*0.5, ao*0.5); // bottom
    addQuad([x0, y0, z1], [x0, y1, z1], [x1, y1, z1], [x1, y0, z1], mat, ao, ao, ao, ao); // front +Z
    addQuad([x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z0], mat, ao, ao, ao, ao); // rear -Z
    addQuad([x1, y0, z1], [x1, y1, z1], [x1, y1, z0], [x1, y0, z0], mat, ao, ao, ao, ao); // right +X
    addQuad([x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1], mat, ao, ao, ao, ao); // left -X
  }

  // Loft a smooth symmetrical cross-section body along Z with smooth vertex normals!
  // Each station: { z, pts: [[x, y], ...] } from bottom-side -> beltline -> roof-center (right half x >= 0)
  function addLoft(stations, mat, aoBottom = 0.55, aoTop = 1.0) {
    const ns = stations.length;
    const np = stations[0].pts.length;
    // Mirror to full ring: left side (reversed) + right side
    const rings = [];
    for (let s = 0; s < ns; s++) {
      const z = stations[s].z;
      const pts = stations[s].pts;
      const ring = [];
      for (let i = np - 1; i >= 1; i--) ring.push([-pts[i][0], pts[i][1], z]);
      for (let i = 0; i < np; i++) ring.push([pts[i][0], pts[i][1], z]);
      rings.push(ring);
    }
    const nr = rings[0].length;
    const base = vcount;
    // Create vertices with smoothed normals
    const vpos = [], vnrm = [], vao = [];
    for (let s = 0; s < ns; s++) {
      for (let r = 0; r < nr; r++) {
        vpos.push(rings[s][r]);
        vnrm.push([0, 0, 0]);
        const h = rings[s][r][1];
        vao.push(aoBottom + (aoTop - aoBottom) * Math.min(1, Math.max(0, (h - 0.22) / 0.85)));
      }
    }
    const tris = [];
    for (let s = 0; s < ns - 1; s++) {
      for (let r = 0; r < nr - 1; r++) {
        const a = s * nr + r, b = a + 1, c = (s + 1) * nr + r + 1, d = (s + 1) * nr + r;
        tris.push([a, d, c], [a, c, b]);
      }
    }
    // Accumulate area-weighted face normals
    for (const [i0, i1, i2] of tris) {
      const p0 = vpos[i0], p1 = vpos[i1], p2 = vpos[i2];
      const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
      const vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const k of [i0, i1, i2]) {
        vnrm[k][0] += nx; vnrm[k][1] += ny; vnrm[k][2] += nz;
      }
    }
    for (let i = 0; i < vpos.length; i++) {
      const n = vnrm[i];
      const l = Math.hypot(n[0], n[1], n[2]) || 1;
      pos.push(vpos[i][0], vpos[i][1], vpos[i][2]);
      nrm.push(n[0] / l, n[1] / l, n[2] / l);
      matAo.push(mat, vao[i]);
    }
    for (const [i0, i1, i2] of tris) idx.push(base + i0, base + i1, base + i2);
    vcount += vpos.length;
  }

  function addCylinderX(cx, cy, cz, r0, r1, halfW, segs, mat, ao = 0.85) {
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      // Outer tread
      addQuad(
        [cx - halfW, cy + s0 * r0, cz + c0 * r0],
        [cx + halfW, cy + s0 * r0, cz + c0 * r0],
        [cx + halfW, cy + s1 * r0, cz + c1 * r0],
        [cx - halfW, cy + s1 * r0, cz + c1 * r0],
        mat, ao, ao, ao, ao
      );
      // Sidewall caps (+X and -X)
      if (r1 < r0) {
        addQuad(
          [cx + halfW, cy + s0 * r1, cz + c0 * r1],
          [cx + halfW, cy + s0 * r0, cz + c0 * r0],
          [cx + halfW, cy + s1 * r0, cz + c1 * r0],
          [cx + halfW, cy + s1 * r1, cz + c1 * r1],
          mat, ao * 0.9, ao, ao, ao * 0.9
        );
        addQuad(
          [cx - halfW, cy + s1 * r1, cz + c1 * r1],
          [cx - halfW, cy + s1 * r0, cz + c1 * r0],
          [cx - halfW, cy + s0 * r0, cz + c0 * r0],
          [cx - halfW, cy + s0 * r1, cz + c0 * r1],
          mat, ao * 0.9, ao, ao, ao * 0.9
        );
      }
    }
  }

  // Box rotated around local X axis (pitch) — ideal for USD motorcycle forks, swingarms, rider torso/limbs, upswept exhausts!
  function addBoxRotX(cx, cy, cz, hx, hy, hz, rxRad, mat, ao = 0.92) {
    const c = Math.cos(rxRad), s = Math.sin(rxRad);
    const xf = (x, y, z) => [cx + x, cy + y * c - z * s, cz + y * s + z * c];
    const v = [
      xf(-hx,  hy, -hz), xf( hx,  hy, -hz), xf( hx,  hy,  hz), xf(-hx,  hy,  hz),
      xf(-hx, -hy, -hz), xf( hx, -hy, -hz), xf( hx, -hy,  hz), xf(-hx, -hy,  hz),
    ];
    addQuad(v[0], v[1], v[2], v[3], mat, ao, ao, ao, ao);
    addQuad(v[7], v[6], v[5], v[4], mat, ao * 0.55, ao * 0.55, ao * 0.55, ao * 0.55);
    addQuad(v[7], v[3], v[2], v[6], mat, ao, ao, ao, ao);
    addQuad(v[5], v[1], v[0], v[4], mat, ao, ao, ao, ao);
    addQuad(v[6], v[2], v[1], v[5], mat, ao, ao, ao, ao);
    addQuad(v[4], v[0], v[3], v[7], mat, ao, ao, ao, ao);
  }

  // Smooth shaded ellipsoid — ideal for rider full-face helmets, motorcycle fuel tanks, & rounded fairings!
  function addEllipsoid(cx, cy, cz, rx, ry, rz, segsU, segsV, mat, aoBot = 0.72, aoTop = 1.0) {
    const base = vcount;
    for (let iv = 0; iv <= segsV; iv++) {
      const phi = (iv / segsV) * Math.PI;
      const sp = Math.sin(phi), cp = Math.cos(phi);
      const ao = aoBot + (aoTop - aoBot) * (0.5 + 0.5 * cp);
      for (let iu = 0; iu <= segsU; iu++) {
        const th = (iu / segsU) * Math.PI * 2;
        const nx = sp * Math.cos(th), ny = cp, nz = sp * Math.sin(th);
        pos.push(cx + nx * rx, cy + ny * ry, cz + nz * rz);
        const nl = Math.hypot(nx / rx, ny / ry, nz / rz) || 1;
        nrm.push((nx / rx) / nl, (ny / ry) / nl, (nz / rz) / nl);
        matAo.push(mat, ao);
      }
    }
    const stride = segsU + 1;
    for (let iv = 0; iv < segsV; iv++) {
      for (let iu = 0; iu < segsU; iu++) {
        const a = base + iv * stride + iu;
        const b = a + 1;
        const c = a + stride + 1;
        const d = a + stride;
        idx.push(a, d, c, a, c, b);
      }
    }
    vcount += (segsV + 1) * stride;
  }

  // Smooth 3D cylinder / tapered tube along arbitrary segment pA -> pB
  function addTube(pA, pB, rA, rB, segs, mat, ao = 0.88) {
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
      const idA = vcount++;
      pos.push(pA[0] + nx * rA, pA[1] + ny * rA, pA[2] + nz * rA);
      nrm.push(nx, ny, nz);
      matAo.push(mat, ao);
      ringA.push(idA);

      const idB = vcount++;
      pos.push(pB[0] + nx * rB, pB[1] + ny * rB, pB[2] + nz * rB);
      nrm.push(nx, ny, nz);
      matAo.push(mat, ao);
      ringB.push(idB);
    }
    for (let i = 0; i < segs; i++) {
      idx.push(ringA[i], ringA[i + 1], ringB[i + 1], ringA[i], ringB[i + 1], ringB[i]);
    }
  }

  // Z-axis cylinder / ring (ideal for round headlights, round spare tires, round exhaust cannons!)
  function addCylinderZ(cx, cy, cz, r0, r1, halfL, segs, mat, ao = 0.88) {
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      addQuad(
        [cx + c0 * r0, cy + s0 * r0, cz - halfL],
        [cx + c0 * r0, cy + s0 * r0, cz + halfL],
        [cx + c1 * r0, cy + s1 * r0, cz + halfL],
        [cx + c1 * r0, cy + s1 * r0, cz - halfL],
        mat, ao, ao, ao, ao
      );
      if (r1 < r0) {
        addQuad(
          [cx + c0 * r1, cy + s0 * r1, cz + halfL],
          [cx + c0 * r0, cy + s0 * r0, cz + halfL],
          [cx + c1 * r0, cy + s1 * r0, cz + halfL],
          [cx + c1 * r1, cy + s1 * r1, cz + halfL],
          mat, ao * 0.9, ao, ao, ao * 0.9
        );
        addQuad(
          [cx + c1 * r1, cy + s1 * r1, cz - halfL],
          [cx + c1 * r0, cy + s1 * r0, cz - halfL],
          [cx + c0 * r0, cy + s0 * r0, cz - halfL],
          [cx + c0 * r1, cy + s0 * r1, cz - halfL],
          mat, ao * 0.9, ao, ao, ao * 0.9
        );
      }
    }
  }

  return {
    addQuad, addBox, addBoxRotX, addEllipsoid, addLoft, addCylinderX, addCylinderZ, addTube,
    build() {
      return {
        pos: new Float32Array(pos),
        nrm: new Float32Array(nrm),
        matAo: new Float32Array(matAo),
        idx: new Uint32Array(idx),
      };
    }
  };
}

export function createJdmCarMesh(gl) {
  // Car local space: +Z = forward, +X = right, +Y = up, ground at y = 0
  // Wheelbase: front z = +1.36, rear z = -1.34, track half-width x = ±0.84, wheel radius = 0.33
  const b = makeBuilder();

  // 1) Lower sculpted body shell (widebody JDM coupe, mat 0 = metallic clearcoat)
  // Cross-sections from rear (-2.18) to front (+2.24)
  const bodyStations = [
    { z: -2.18, pts: [[0.0, 0.82], [0.76, 0.80], [0.85, 0.64], [0.82, 0.32]] },
    { z: -1.98, pts: [[0.0, 0.88], [0.82, 0.86], [0.94, 0.66], [0.90, 0.25]] },
    { z: -1.35, pts: [[0.0, 0.90], [0.86, 0.88], [0.98, 0.68], [0.93, 0.24]] }, // wide rear haunches!
    { z: -0.60, pts: [[0.0, 0.86], [0.82, 0.84], [0.92, 0.64], [0.89, 0.22]] }, // waist pinch
    { z:  0.55, pts: [[0.0, 0.85], [0.83, 0.82], [0.93, 0.62], [0.89, 0.22]] },
    { z:  1.38, pts: [[0.0, 0.78], [0.82, 0.76], [0.96, 0.58], [0.91, 0.23]] }, // front flared fenders!
    { z:  1.95, pts: [[0.0, 0.68], [0.76, 0.66], [0.88, 0.50], [0.85, 0.22]] },
    { z:  2.22, pts: [[0.0, 0.56], [0.64, 0.54], [0.76, 0.40], [0.74, 0.21]] }, // low JDM wedge nose
  ];
  b.addLoft(bodyStations, 0, 0.62, 1.0);

  // Close front nose & rear fascia panels
  b.addQuad([-0.74, 0.21, 2.22], [0.74, 0.21, 2.22], [0.76, 0.40, 2.22], [-0.76, 0.40, 2.22], 1, 0.55, 0.55, 0.7, 0.7); // intercooler grille
  b.addQuad([-0.76, 0.40, 2.22], [0.76, 0.40, 2.22], [0.64, 0.54, 2.22], [-0.64, 0.54, 2.22], 0, 0.85, 0.85, 0.95, 0.95);
  b.addQuad([0.82, 0.32, -2.18], [-0.82, 0.32, -2.18], [-0.85, 0.64, -2.18], [0.85, 0.64, -2.18], 1, 0.5, 0.5, 0.7, 0.7); // rear taillight panel
  b.addQuad([0.85, 0.64, -2.18], [-0.85, 0.64, -2.18], [-0.76, 0.80, -2.18], [0.76, 0.80, -2.18], 0, 0.85, 0.85, 0.95, 0.95);
  // Flat underbody floor
  b.addBox(0, 0.20, 0.0, 0.84, 0.04, 2.05, 1, 0.35);

  // 2) Fastback greenhouse cabin (tinted glass + painted roof)
  const glassStations = [
    { z: -1.70, pts: [[0.0, 0.89], [0.66, 0.87], [0.76, 0.84]] },
    { z: -0.95, pts: [[0.0, 1.21], [0.58, 1.18], [0.76, 0.85]] },
    { z: -0.05, pts: [[0.0, 1.24], [0.60, 1.21], [0.78, 0.84]] },
    { z:  0.86, pts: [[0.0, 0.83], [0.68, 0.82], [0.78, 0.80]] },
  ];
  b.addLoft(glassStations, 2, 0.82, 1.0);

  // Painted roof cap slightly proud of the glass greenhouse
  const roofStations = [
    { z: -0.98, pts: [[0.0, 1.225], [0.55, 1.195]] },
    { z: -0.45, pts: [[0.0, 1.26],  [0.58, 1.225]] },
    { z:  0.02, pts: [[0.0, 1.245], [0.56, 1.21]] },
  ];
  b.addLoft(roofStations, 0, 0.95, 1.0);

  // 3) Aero Kit: Carbon Front Splitter, Side Skirts, Rear Diffuser, Hood Vent
  b.addBox(0, 0.19, 2.16, 0.86, 0.03, 0.24, 1, 0.55); // front splitter
  b.addBox(-0.92, 0.21, 0.0, 0.06, 0.04, 1.12, 1, 0.55); // L side skirt
  b.addBox( 0.92, 0.21, 0.0, 0.06, 0.04, 1.12, 1, 0.55); // R side skirt
  b.addBox(0, 0.24, -2.14, 0.78, 0.07, 0.14, 1, 0.45); // rear diffuser
  for (let fx = -0.45; fx <= 0.46; fx += 0.30) {
    b.addBox(fx, 0.23, -2.18, 0.02, 0.08, 0.12, 1, 0.5); // diffuser fins
  }
  b.addBox(0, 0.79, 1.25, 0.36, 0.025, 0.24, 1, 0.6); // hood heat extractor vent

  // 4) Iconic Touge Swan-Neck GT Wing Spoiler + Ducktail Lip
  b.addBoxRotX(0, 1.17, -2.06, 0.89, 0.020, 0.17, -0.09, 1, 0.95); // cambered airfoil blade
  b.addBox(-0.89, 1.16, -2.06, 0.018, 0.13, 0.22, 0, 0.95); // left painted endplate
  b.addBox( 0.89, 1.16, -2.06, 0.018, 0.13, 0.22, 0, 0.95); // right painted endplate
  b.addBoxRotX(-0.46, 0.99, -2.00, 0.020, 0.19, 0.08, 0.22, 1, 0.85); // L angled upright
  b.addBoxRotX( 0.46, 0.99, -2.00, 0.020, 0.19, 0.08, 0.22, 1, 0.85); // R angled upright
  b.addBoxRotX(0, 0.88, -2.14, 0.72, 0.035, 0.08, 0.42, 0, 0.96); // GR86 integrated ducktail lip!

  // Sculpted Side Mirrors with stalks
  b.addTube([-0.80, 0.84, 0.54], [-0.92, 0.90, 0.50], 0.018, 0.014, 6, 1, 0.78);
  b.addTube([ 0.80, 0.84, 0.54], [ 0.92, 0.90, 0.50], 0.018, 0.014, 6, 1, 0.78);
  b.addEllipsoid(-0.95, 0.91, 0.50, 0.085, 0.052, 0.078, 8, 6, 0, 0.82, 0.98);
  b.addEllipsoid( 0.95, 0.91, 0.50, 0.085, 0.052, 0.078, 8, 6, 0, 0.82, 0.98);

  // Dark recessed wheel-arch liners behind front & rear fenders
  for (const wz of [1.36, -1.34]) {
    b.addCylinderX(-0.82, 0.34, wz, 0.38, 0.33, 0.15, 14, 1, 0.35);
    b.addCylinderX( 0.82, 0.34, wz, 0.38, 0.33, 0.15, 14, 1, 0.35);
  }

  // 5) Lighting: Sleek HID Headlights (mat 5), Yellow JDM Fog Lights (mat 7), Iconic Quad/Bar LED Taillights (mat 6)
  b.addBox(-0.56, 0.52, 2.18, 0.19, 0.055, 0.06, 5, 1.0);
  b.addBox( 0.56, 0.52, 2.18, 0.19, 0.055, 0.06, 5, 1.0);
  b.addBox(-0.54, 0.31, 2.21, 0.13, 0.045, 0.04, 7, 1.0); // yellow JDM fogs
  b.addBox( 0.54, 0.31, 2.21, 0.13, 0.045, 0.04, 7, 1.0);
  // Rear twin-pod glowing JDM taillights + center light strip
  b.addBox(-0.62, 0.62, -2.19, 0.16, 0.065, 0.03, 6, 1.0);
  b.addBox(-0.34, 0.62, -2.19, 0.09, 0.055, 0.03, 6, 1.0);
  b.addBox( 0.62, 0.62, -2.19, 0.16, 0.065, 0.03, 6, 1.0);
  b.addBox( 0.34, 0.62, -2.19, 0.09, 0.055, 0.03, 6, 1.0);
  b.addBox( 0.00, 0.87, -1.66, 0.24, 0.022, 0.02, 6, 1.0); // high-mount 3rd brake light

  // 6) Dual Round Titanium Exhaust Cannons (mat 8 + dark inner bore!) + Taiwan white license plate
  for (const ex of [-0.52, 0.52]) {
    b.addCylinderZ(ex, 0.25, -2.23, 0.062, 0.046, 0.11, 14, 8, 0.94);
    b.addCylinderZ(ex, 0.25, -2.22, 0.046, 0.0,  0.09, 12, 1, 0.22);
  }
  b.addBox( 0.00, 0.44, -2.20, 0.18, 0.075, 0.015, 5, 0.9); // rear plate

  // --- Separate Wheel Mesh (centered at 0,0,0; radius 0.33, width 0.26) ---
  const w = makeBuilder();
  w.addCylinderX(0, 0, 0, 0.33, 0.22, 0.135, 20, 3, 0.85); // semi-slick tire (mat 3)
  w.addCylinderX(0, 0, 0, 0.225, 0.19, 0.125, 20, 4, 0.95); // alloy lip (mat 4)
  w.addCylinderX(0, 0, 0, 0.16, 0.0, 0.06, 16, 9, 0.85);    // brake rotor inside (mat 9)
  // 6 iconic TE37 forged bronze spokes!
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const c = Math.cos(a), s = Math.sin(a);
    const rx = -s * 0.028, ry = c * 0.028;
    const p0 = [0.115, s * 0.04, c * 0.04], p1 = [0.10, s * 0.205, c * 0.205];
    w.addQuad(
      [p0[0], p0[1] - rx, p0[2] - ry], [p0[0], p0[1] + rx, p0[2] + ry],
      [p1[0], p1[1] + rx, p1[2] + ry], [p1[0], p1[1] - rx, p1[2] - ry],
      4, 0.95, 0.95, 1.0, 1.0
    );
    w.addQuad(
      [-p0[0], p0[1] + rx, p0[2] + ry], [-p0[0], p0[1] - rx, p0[2] - ry],
      [-p1[0], p1[1] - rx, p1[2] - ry], [-p1[0], p1[1] + rx, p1[2] + ry],
      4, 0.95, 0.95, 1.0, 1.0
    );
  }
  w.addCylinderX(0, 0, 0, 0.055, 0.0, 0.115, 12, 4, 1.0); // center cap

  const wMesh = uploadMesh(gl, w.build());
  return {
    body: uploadMesh(gl, b.build()),
    wheel: wMesh,
    wheels: [
      { piv: [-0.84, 0.33,  1.36], front: true,  mesh: wMesh },
      { piv: [ 0.84, 0.33,  1.36], front: true,  mesh: wMesh },
      { piv: [-0.86, 0.33, -1.34], front: false, mesh: wMesh },
      { piv: [ 0.86, 0.33, -1.34], front: false, mesh: wMesh },
    ],
  };
}

function uploadMesh(gl, data) {
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const bind = (loc, arr, size) => {
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
  };
  bind(0, data.pos, 3);
  bind(1, data.nrm, 3);
  bind(2, data.matAo, 2);
  const ib = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data.idx, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return { vao, count: data.idx.length };
}

function buildWheelMesh(gl, rOuter, rRim, halfW, spokes = 6, rimMat = 4) {
  const w = makeBuilder();
  w.addCylinderX(0, 0, 0, rOuter, rRim, halfW, 18, 3, 0.85);
  w.addCylinderX(0, 0, 0, rRim + 0.005, rRim * 0.84, halfW * 0.90, 18, rimMat, 0.95);
  w.addCylinderX(0, 0, 0, rRim * 0.72, 0.0, halfW * 0.44, 14, 9, 0.85);
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2;
    const c = Math.cos(a), s = Math.sin(a);
    const sw = rRim * 0.12;
    const rx = -s * sw, ry = c * sw;
    const p0 = [halfW * 0.82, s * rRim * 0.2, c * rRim * 0.2];
    const p1 = [halfW * 0.74, s * rRim * 0.90, c * rRim * 0.90];
    w.addQuad(
      [p0[0], p0[1] - rx, p0[2] - ry], [p0[0], p0[1] + rx, p0[2] + ry],
      [p1[0], p1[1] + rx, p1[2] + ry], [p1[0], p1[1] - rx, p1[2] - ry],
      rimMat, 0.95, 0.95, 1.0, 1.0
    );
    w.addQuad(
      [-p0[0], p0[1] + rx, p0[2] + ry], [-p0[0], p0[1] - rx, p0[2] - ry],
      [-p1[0], p1[1] - rx, p1[2] - ry], [-p1[0], p1[1] + rx, p1[2] + ry],
      rimMat, 0.95, 0.95, 1.0, 1.0
    );
  }
  w.addCylinderX(0, 0, 0, rRim * 0.25, 0.0, halfW * 0.85, 10, rimMat, 1.0);
  return uploadMesh(gl, w.build());
}

// Authentic Split Dual Rear Commercial Truck Tire Pair (visible gap between inner & outer tires!)
function buildDualWheelMesh(gl, rOuter, rRim, totalHalfW, rimMat = 8) {
  const w = makeBuilder();
  const singleHW = totalHalfW * 0.44;
  const off = totalHalfW * 0.54;
  for (const cx of [-off, off]) {
    w.addCylinderX(cx, 0, 0, rOuter, rRim, singleHW, 16, 3, 0.84);
    w.addCylinderX(cx, 0, 0, rRim + 0.004, rRim * 0.72, singleHW * 0.88, 16, rimMat, 0.94);
  }
  w.addCylinderX(0, 0, 0, rRim * 0.65, 0.0, totalHalfW * 0.88, 12, 1, 0.48); // axle hub
  w.addCylinderX(0, 0, 0, rRim * 0.32, 0.0, totalHalfW * 0.96, 10, rimMat, 0.98); // outer hub cap
  return uploadMesh(gl, w.build());
}

// ===== 2) 1000cc SUPERBIKE (公升級重機: Yamaha YZF-R1 風格 + 圓潤流線騎士!) =====
function createSuperbikeMesh(gl) {
  const b = makeBuilder();
  // Sculpted aerodynamic fairing & tail cowl (mat 0 metallic paint)
  const fairing = [
    { z: -0.96, pts: [[0.0, 0.98], [0.09, 0.96], [0.11, 0.86]] },
    { z: -0.58, pts: [[0.0, 0.88], [0.14, 0.85], [0.16, 0.74]] },
    { z: -0.05, pts: [[0.0, 0.76], [0.16, 0.74], [0.18, 0.50]] },
    { z:  0.34, pts: [[0.0, 0.96], [0.22, 0.90], [0.23, 0.36]] }, // wide sculpted fuel tank & lower belly pan
    { z:  0.76, pts: [[0.0, 0.98], [0.24, 0.88], [0.20, 0.38]] }, // upper nose cowl
    { z:  1.06, pts: [[0.0, 0.84], [0.14, 0.80], [0.10, 0.62]] }, // razor-sharp nose tip
  ];
  b.addLoft(fairing, 0, 0.65, 1.0);

  // Curved 4-station double-bubble smoked racing windscreen (mat 2)
  const screenLoft = [
    { z: 0.50, pts: [[0.0, 1.14], [0.14, 1.08], [0.18, 0.98]] },
    { z: 0.68, pts: [[0.0, 1.12], [0.15, 1.04], [0.20, 0.94]] },
    { z: 0.86, pts: [[0.0, 1.00], [0.13, 0.95], [0.17, 0.88]] },
    { z: 1.00, pts: [[0.0, 0.87], [0.09, 0.84], [0.11, 0.82]] },
  ];
  b.addLoft(screenLoft, 2, 0.85, 1.0);

  // Twin aggressive LED DRL eyes (mat 5) & center M1 ram-air intake (mat 1)
  b.addBox(-0.10, 0.77, 1.01, 0.055, 0.022, 0.03, 5, 1.0);
  b.addBox( 0.10, 0.77, 1.01, 0.055, 0.022, 0.03, 5, 1.0);
  b.addBox( 0.00, 0.74, 1.03, 0.048, 0.038, 0.02, 1, 0.45);
  // MotoGP Aero Fairing Winglets (double-plane)
  b.addBox(-0.27, 0.70, 0.74, 0.06, 0.012, 0.10, 1, 0.88);
  b.addBox( 0.27, 0.70, 0.74, 0.06, 0.012, 0.10, 1, 0.88);
  b.addBox(-0.31, 0.68, 0.73, 0.012, 0.036, 0.09, 0, 0.92);
  b.addBox( 0.31, 0.68, 0.73, 0.012, 0.036, 0.09, 0, 0.92);

  // Twin-spar Deltabox frame, engine casing, black belly
  b.addBox(0, 0.48, 0.14, 0.16, 0.20, 0.36, 1, 0.62);
  b.addTube([-0.17, 0.74, 0.50], [-0.16, 0.54, -0.18], 0.028, 0.036, 8, 8, 0.88);
  b.addTube([ 0.17, 0.74, 0.50], [ 0.16, 0.54, -0.18], 0.028, 0.036, 8, 8, 0.88);

  // Cylindrical Gold USD Öhlins Front Forks (mat 4) + Front Brake Discs + Clip-Ons + Mirrors
  b.addTube([-0.115, 0.88, 0.54], [-0.115, 0.31, 0.74], 0.025, 0.020, 10, 4, 0.96);
  b.addTube([ 0.115, 0.88, 0.54], [ 0.115, 0.31, 0.74], 0.025, 0.020, 10, 4, 0.96);
  b.addCylinderX(-0.085, 0.305, 0.74, 0.16, 0.08, 0.008, 16, 9, 0.90); // dual front brake discs!
  b.addCylinderX( 0.085, 0.305, 0.74, 0.16, 0.08, 0.008, 16, 9, 0.90);
  b.addBox(0, 0.61, 0.75, 0.085, 0.022, 0.18, 0, 0.92); // front mudguard
  b.addTube([-0.12, 0.86, 0.50], [-0.35, 0.83, 0.44], 0.016, 0.017, 8, 1, 0.85);
  b.addTube([ 0.12, 0.86, 0.50], [ 0.35, 0.83, 0.44], 0.016, 0.017, 8, 1, 0.85);
  b.addTube([-0.22, 0.92, 0.74], [-0.32, 1.02, 0.72], 0.008, 0.007, 6, 1, 0.82);
  b.addTube([ 0.22, 0.92, 0.74], [ 0.32, 1.02, 0.72], 0.008, 0.007, 6, 1, 0.82);
  b.addEllipsoid(-0.34, 1.03, 0.72, 0.055, 0.026, 0.032, 8, 6, 1, 0.80, 0.95);
  b.addEllipsoid( 0.34, 1.03, 0.72, 0.055, 0.026, 0.032, 8, 6, 1, 0.80, 0.95);

  // Aluminum Rear Swingarm + Tapered Cylindrical Titanium Akrapovič Exhaust Megaphone!
  b.addBoxRotX(-0.14, 0.36, -0.44, 0.024, 0.045, 0.34, 0.10, 8, 0.88);
  b.addBoxRotX( 0.14, 0.36, -0.44, 0.024, 0.045, 0.34, 0.10, 8, 0.88);
  b.addTube([0.19, 0.36, -0.24], [0.22, 0.58, -0.78], 0.034, 0.054, 12, 8, 0.95); // titanium megaphone
  b.addTube([0.22, 0.58, -0.78], [0.225, 0.60, -0.82], 0.052, 0.036, 10, 1, 0.45); // carbon outlet cap
  b.addBox(0, 0.92, -0.97, 0.085, 0.024, 0.02, 6, 1.0); // sharp LED taillight
  b.addBox(0, 0.68, -0.98, 0.095, 0.065, 0.012, 6, 0.92); // Taiwan Red heavy-bike plate (紅牌重機!)

  // Organic Sculpted Tucked-In Sportbike Rider (ellipsoids & tapered tubes — no Minecraft boxes!)
  b.addEllipsoid(0, 0.86, -0.22, 0.165, 0.095, 0.19, 10, 8, 1, 0.72, 0.90); // seated hips/leathers
  b.addTube([0, 0.90, -0.18], [0, 1.16, 0.16], 0.155, 0.175, 12, 1, 0.84); // sculpted racing torso
  b.addEllipsoid(0, 1.15, -0.02, 0.115, 0.075, 0.22, 10, 8, 0, 0.82, 0.98); // aero speed hump (matches paint!)
  for (const s of [-1, 1]) {
    b.addEllipsoid(s * 0.18, 1.13, 0.14, 0.075, 0.068, 0.078, 8, 6, 0, 0.82, 0.96); // shoulder armor
    b.addTube([s * 0.19, 1.12, 0.14], [s * 0.26, 0.98, 0.28], 0.052, 0.044, 8, 1, 0.84); // upper arm
    b.addTube([s * 0.26, 0.98, 0.28], [s * 0.29, 0.84, 0.44], 0.042, 0.036, 8, 1, 0.84); // forearm to clip-on
    b.addTube([s * 0.15, 0.82, -0.18], [s * 0.23, 0.62, 0.08], 0.074, 0.060, 8, 1, 0.78); // thigh
    b.addEllipsoid(s * 0.245, 0.61, 0.09, 0.035, 0.048, 0.055, 8, 6, 0, 0.88, 0.98); // racing knee slider!
    b.addTube([s * 0.23, 0.62, 0.08], [s * 0.18, 0.42, -0.18], 0.056, 0.046, 8, 1, 0.74); // shin & racing boot
  }
  // Full-face racing helmet + dark tinted visor
  b.addEllipsoid(0, 1.24, 0.30, 0.135, 0.145, 0.165, 12, 8, 0, 0.82, 1.0);
  b.addEllipsoid(0, 1.24, 0.39, 0.108, 0.052, 0.080, 10, 6, 2, 0.88, 1.0);

  const wFront = buildWheelMesh(gl, 0.305, 0.215, 0.068, 5, 4);
  const wRear  = buildWheelMesh(gl, 0.315, 0.215, 0.105, 5, 4);
  return {
    body: uploadMesh(gl, b.build()),
    wheel: wRear,
    wheels: [
      { piv: [0, 0.305,  0.74], front: true,  mesh: wFront },
      { piv: [0, 0.315, -0.72], front: false, mesh: wRear  },
    ],
  };
}

// ===== 3) 150cc TAIWAN SPORT SCOOTER (SYM DRGBT 158 風格: 銳利龍頭定風翼 + 圓管排氣/避震!) =====
function createScooterMesh(gl) {
  const b = makeBuilder();
  // 4-station lofted sharp V-nose dragon front fairing (SYM DRGBT 158 silhouette!)
  const frontApron = [
    { z: 0.38, pts: [[0.0, 0.88], [0.22, 0.84], [0.24, 0.42]] },
    { z: 0.56, pts: [[0.0, 0.82], [0.21, 0.76], [0.20, 0.40]] },
    { z: 0.70, pts: [[0.0, 0.68], [0.15, 0.64], [0.14, 0.44]] },
    { z: 0.78, pts: [[0.0, 0.58], [0.06, 0.56], [0.05, 0.48]] },
  ];
  b.addLoft(frontApron, 0, 0.68, 1.0);
  // Sharp V-LED DRL strips + amber Taiwan turn signals + aero winglets
  b.addBox(-0.08, 0.65, 0.73, 0.065, 0.025, 0.03, 5, 1.0);
  b.addBox( 0.08, 0.65, 0.73, 0.065, 0.025, 0.03, 5, 1.0);
  b.addBox(-0.18, 0.69, 0.64, 0.04, 0.030, 0.025, 7, 1.0);
  b.addBox( 0.18, 0.69, 0.64, 0.04, 0.030, 0.025, 7, 1.0);
  b.addBox(-0.25, 0.62, 0.58, 0.045, 0.014, 0.08, 1, 0.85); // DRGBT fairing winglets
  b.addBox( 0.25, 0.62, 0.58, 0.045, 0.014, 0.08, 1, 0.85);

  // Sculpted handlebar cowl + exposed naked bars + stalks + mirrors + cylindrical front forks
  b.addBox(0, 0.98, 0.44, 0.18, 0.062, 0.085, 0, 0.95);
  b.addTube([-0.34, 0.97, 0.40], [0.34, 0.97, 0.40], 0.016, 0.016, 8, 1, 0.84);
  b.addTube([-0.18, 1.00, 0.44], [-0.26, 1.14, 0.44], 0.007, 0.007, 6, 8, 0.92);
  b.addTube([ 0.18, 1.00, 0.44], [ 0.26, 1.14, 0.44], 0.007, 0.007, 6, 8, 0.92);
  b.addBox(-0.27, 1.15, 0.44, 0.062, 0.038, 0.020, 1, 0.88);
  b.addBox( 0.27, 1.15, 0.44, 0.062, 0.038, 0.020, 1, 0.88);
  b.addBoxRotX(0, 0.42, 0.62, 0.08, 0.02, 0.15, 0.15, 0, 0.90);
  b.addTube([-0.08, 0.62, 0.54], [-0.08, 0.22, 0.65], 0.020, 0.018, 8, 8, 0.90);
  b.addTube([ 0.08, 0.62, 0.54], [ 0.08, 0.22, 0.65], 0.020, 0.018, 8, 8, 0.90);
  b.addCylinderX(-0.07, 0.22, 0.65, 0.11, 0.05, 0.007, 14, 9, 0.88); // front brake disc

  // Flat step-through floorboard (mat 1 matte black)
  b.addBox(0, 0.26, 0.14, 0.22, 0.045, 0.34, 1, 0.68);
  // Rear flared side body panels + contoured 2-step sport seat + floating DRGBT tail!
  const rearBody = [
    { z: -0.84, pts: [[0.0, 0.76], [0.14, 0.74], [0.12, 0.52]] },
    { z: -0.45, pts: [[0.0, 0.74], [0.24, 0.70], [0.22, 0.36]] },
    { z: -0.05, pts: [[0.0, 0.70], [0.22, 0.66], [0.20, 0.30]] },
  ];
  b.addLoft(rearBody, 0, 0.68, 1.0);
  b.addBox(0, 0.76, -0.26, 0.17, 0.058, 0.22, 1, 0.72); // rider seat
  b.addBoxRotX(0, 0.81, -0.56, 0.16, 0.058, 0.20, 0.12, 1, 0.76); // raised pillion step
  b.addBox(0, 0.84, -0.78, 0.15, 0.022, 0.06, 1, 0.82); // rear grab rail
  // Tail light + Taiwan White Plate (白牌!) + Cylindrical Upswept Exhaust + Twin Yellow Coil Shocks!
  b.addBox(0, 0.68, -0.85, 0.12, 0.042, 0.02, 6, 1.0);
  b.addBox(0, 0.48, -0.86, 0.10, 0.06, 0.012, 5, 0.94); // Taiwan white plate
  b.addTube([0.19, 0.28, -0.32], [0.21, 0.42, -0.74], 0.042, 0.052, 10, 1, 0.78); // cylindrical muffler
  b.addTube([0.235, 0.31, -0.38], [0.245, 0.40, -0.68], 0.026, 0.026, 8, 8, 0.92); // silver heat guard
  b.addTube([-0.15, 0.56, -0.52], [-0.15, 0.28, -0.62], 0.026, 0.024, 8, 7, 0.95); // cylindrical yellow shock L
  b.addTube([ 0.15, 0.56, -0.52], [ 0.15, 0.28, -0.62], 0.026, 0.024, 8, 7, 0.95); // cylindrical yellow shock R

  // Organic Upright Taiwan Mountain Scooter Rider
  b.addEllipsoid(0, 0.86, -0.26, 0.16, 0.085, 0.16, 10, 8, 1, 0.72, 0.88);
  b.addTube([0, 0.90, -0.24], [0, 1.32, -0.18], 0.155, 0.165, 10, 1, 0.84);
  for (const s of [-1, 1]) {
    b.addTube([s * 0.18, 1.28, -0.16], [s * 0.25, 1.12, 0.08], 0.048, 0.042, 8, 1, 0.82);
    b.addTube([s * 0.25, 1.12, 0.08], [s * 0.28, 0.98, 0.38], 0.040, 0.035, 8, 1, 0.82);
    b.addTube([s * 0.14, 0.80, -0.20], [s * 0.15, 0.68, 0.12], 0.068, 0.056, 8, 1, 0.76);
    b.addTube([s * 0.15, 0.68, 0.12], [s * 0.14, 0.32, 0.14], 0.054, 0.046, 8, 1, 0.72);
  }
  // Full-face helmet + visor
  b.addEllipsoid(0, 1.50, -0.14, 0.135, 0.145, 0.155, 12, 8, 0, 0.85, 1.0);
  b.addEllipsoid(0, 1.49, -0.04, 0.102, 0.050, 0.075, 10, 6, 2, 0.88, 1.0);

  const wScoot = buildWheelMesh(gl, 0.22, 0.145, 0.062, 5, 8);
  return {
    body: uploadMesh(gl, b.build()),
    wheel: wScoot,
    wheels: [
      { piv: [0, 0.22,  0.65], front: true,  mesh: wScoot },
      { piv: [0, 0.22, -0.62], front: false, mesh: wScoot },
    ],
  };
}

// ===== 4) 4x4 OFF-ROAD SUV (Suzuki Jimny JB74 / Defender 風格: 5孔水箱罩 + 圓燈 + 圓形備胎 + 呼吸管!) =====
function createSuvMesh(gl) {
  const b = makeBuilder();
  // Chamfered rugged boxy lower body (mat 0 metallic paint)
  const suvBody = [
    { z: -2.08, pts: [[0.0, 1.20], [0.88, 1.19], [0.95, 1.06], [0.95, 0.50]] },
    { z:  0.80, pts: [[0.0, 1.22], [0.88, 1.20], [0.95, 1.06], [0.95, 0.48]] },
    { z:  1.92, pts: [[0.0, 1.19], [0.86, 1.17], [0.93, 1.02], [0.93, 0.48]] },
    { z:  2.08, pts: [[0.0, 1.14], [0.82, 1.12], [0.89, 0.98], [0.89, 0.50]] },
  ];
  b.addLoft(suvBody, 0, 0.65, 1.0);
  // Front & rear lower end caps
  b.addBox(0, 0.84,  2.05, 0.88, 0.30, 0.04, 0, 0.88);
  b.addBox(0, 0.84, -2.05, 0.90, 0.32, 0.04, 0, 0.88);

  // Upright boxy cabin greenhouse (mat 2 tinted glass) + Painted A/B/C/D Pillars + Flat Roof!
  b.addBox(0, 1.48, -0.34, 0.84, 0.28, 1.40, 2, 0.94);
  b.addBox(0, 1.78, -0.34, 0.88, 0.05, 1.48, 0, 0.98); // flat roof
  for (const s of [-1, 1]) {
    b.addBoxRotX(s * 0.84, 1.48,  1.00, 0.04, 0.30, 0.05, -0.22, 0, 0.94); // A-pillar
    b.addBox(    s * 0.84, 1.48,  0.14, 0.04, 0.29, 0.06, 0, 0.94);        // B-pillar
    b.addBox(    s * 0.84, 1.48, -0.78, 0.04, 0.29, 0.07, 0, 0.94);        // C-pillar
    b.addBox(    s * 0.84, 1.48, -1.72, 0.05, 0.29, 0.08, 0, 0.94);        // D-pillar
  }

  // Iconic Jimny JB74 Black Grille with 5 Vertical Slots + Round Recessed Headlamps!
  b.addBox(0, 0.96, 2.09, 0.82, 0.14, 0.03, 1, 0.52);
  for (let i = -2; i <= 2; i++) {
    b.addBox(i * 0.14, 0.96, 2.11, 0.035, 0.10, 0.02, 8, 0.82); // 5 vertical grille slots
  }
  for (const hx of [-0.66, 0.66]) {
    b.addCylinderZ(hx, 0.96, 2.10, 0.115, 0.095, 0.035, 14, 1, 0.72); // round headlamp bezel
    b.addCylinderZ(hx, 0.96, 2.11, 0.095, 0.0,   0.030, 14, 5, 1.00); // round glowing HID lamp!
    b.addCylinderZ(hx * 1.18, 0.96, 2.10, 0.035, 0.0, 0.03, 10, 7, 1.0); // round amber blinker
  }

  // Heavy Black Bumpers, Tubular Steel Bullbar, Skid Plate, Rock Sliders & Safari Snorkel!
  b.addBox(0, 0.48,  2.12, 0.96, 0.13, 0.14, 1, 0.62); // front steel bumper
  b.addBox(0, 0.48, -2.10, 0.96, 0.13, 0.12, 1, 0.62); // rear bumper
  b.addBox(0, 0.41,  2.16, 0.56, 0.07, 0.08, 8, 0.86); // front alloy skid plate
  // Tubular steel bullbar
  b.addTube([-0.68, 0.56, 2.22], [-0.56, 0.88, 2.22], 0.030, 0.028, 8, 1, 0.80);
  b.addTube([ 0.68, 0.56, 2.22], [ 0.56, 0.88, 2.22], 0.030, 0.028, 8, 1, 0.80);
  b.addTube([-0.56, 0.88, 2.22], [ 0.56, 0.88, 2.22], 0.028, 0.028, 8, 1, 0.82);
  b.addTube([-0.58, 0.72, 2.22], [ 0.58, 0.72, 2.22], 0.024, 0.024, 8, 1, 0.82);
  // Right-side A-pillar Safari Snorkel!
  b.addTube([0.94, 1.04, 1.24], [0.92, 1.24, 0.96], 0.042, 0.038, 8, 1, 0.78);
  b.addTube([0.92, 1.24, 0.96], [0.90, 1.82, 0.82], 0.038, 0.036, 8, 1, 0.80);
  b.addBox(0.90, 1.85, 0.85, 0.045, 0.055, 0.07, 1, 0.78);

  // Rock sliders + trapezoidal wide black fender flares
  b.addTube([-0.98, 0.45, -0.88], [-0.98, 0.45, 0.88], 0.038, 0.038, 8, 1, 0.68);
  b.addTube([ 0.98, 0.45, -0.88], [ 0.98, 0.45, 0.88], 0.038, 0.038, 8, 1, 0.68);
  for (const sx of [-0.97, 0.97]) {
    for (const wz of [1.34, -1.32]) {
      b.addBox(sx, 0.82, wz, 0.075, 0.06, 0.34, 1, 0.68);
      b.addBoxRotX(sx, 0.66, wz + 0.38, 0.075, 0.14, 0.06,  0.48, 1, 0.65);
      b.addBoxRotX(sx, 0.66, wz - 0.38, 0.075, 0.14, 0.06, -0.48, 1, 0.65);
    }
  }

  // Tubular Expedition Roof Rack + 4 Round Yellow Rally Light Pods!
  for (const rx of [-0.76, 0.76]) {
    b.addTube([rx, 1.88, -1.52], [rx, 1.88, 0.80], 0.022, 0.022, 8, 1, 0.80);
  }
  for (const rz of [-1.50, -0.60, 0.30, 0.80]) {
    b.addTube([-0.76, 1.88, rz], [0.76, 1.88, rz], 0.020, 0.020, 8, 1, 0.80);
  }
  for (const lx of [-0.48, -0.16, 0.16, 0.48]) {
    b.addCylinderZ(lx, 1.94, 0.84, 0.075, 0.0, 0.04, 12, 7, 1.0);
  }

  // REAL ROUND Full-Size Spare Tire + Alloy Rim mounted on rear tailgate!
  b.addCylinderZ(0.08, 1.06, -2.24, 0.40, 0.23, 0.135, 18, 3, 0.84);
  b.addCylinderZ(0.08, 1.06, -2.25, 0.235, 0.0, 0.125, 16, 4, 0.94);

  // Yellow bumper fogs, vertical taillights, boxy mirrors, rear plate
  b.addBox(-0.66, 0.56,  2.18, 0.11, 0.05, 0.03, 7, 1.0);
  b.addBox( 0.66, 0.56,  2.18, 0.11, 0.05, 0.03, 7, 1.0);
  b.addBox(-0.82, 0.94, -2.10, 0.09, 0.20, 0.04, 6, 1.0);
  b.addBox( 0.82, 0.94, -2.10, 0.09, 0.20, 0.04, 6, 1.0);
  b.addBox(-0.98, 1.32,  0.56, 0.08, 0.10, 0.05, 1, 0.88);
  b.addBox( 0.98, 1.32,  0.56, 0.08, 0.10, 0.05, 1, 0.88);
  b.addBox(-0.46, 0.72, -2.12, 0.18, 0.075, 0.015, 5, 0.9);

  const wSuv = buildWheelMesh(gl, 0.42, 0.24, 0.16, 6, 4);
  return {
    body: uploadMesh(gl, b.build()),
    wheel: wSuv,
    wheels: [
      { piv: [-0.88, 0.42,  1.34], front: true,  mesh: wSuv },
      { piv: [ 0.88, 0.42,  1.34], front: true,  mesh: wSuv },
      { piv: [-0.88, 0.42, -1.32], front: false, mesh: wSuv },
      { piv: [ 0.88, 0.42, -1.32], front: false, mesh: wSuv },
    ],
  };
}

// ===== 5) TAIWAN BLUE MINI-TRUCK (中華菱利 CMC Veryca A190 發財車: 斜頭車廂 + 圓管龍門架 + 綁貨帶!) =====
function createTruckMesh(gl) {
  const b = makeBuilder();
  // 4-station lofted raked cab-over Veryca nose & lower body (mat 0 metallic blue!)
  const cabBody = [
    { z: 0.46, pts: [[0.0, 1.88], [0.80, 1.86], [0.84, 1.24], [0.84, 0.42]] },
    { z: 1.56, pts: [[0.0, 1.88], [0.78, 1.85], [0.84, 1.24], [0.84, 0.42]] },
    { z: 1.92, pts: [[0.0, 1.26], [0.78, 1.24], [0.83, 1.12], [0.83, 0.42]] },
    { z: 2.06, pts: [[0.0, 0.96], [0.76, 0.94], [0.80, 0.78], [0.80, 0.42]] },
  ];
  b.addLoft(cabBody, 0, 0.65, 1.0);
  // Front & rear cab closure + raked panoramic windshield & side windows (mat 2)
  b.addBox(0, 0.68, 2.04, 0.78, 0.25, 0.03, 0, 0.90);
  b.addBox(0, 1.14, 0.48, 0.82, 0.72, 0.04, 0, 0.86);
  b.addBoxRotX(0, 1.56, 1.78, 0.74, 0.34, 0.03, -0.46, 2, 0.96); // raked windshield
  b.addBox(-0.83, 1.52, 1.16, 0.025, 0.26, 0.50, 2, 0.94); // side window L
  b.addBox( 0.83, 1.52, 1.16, 0.025, 0.26, 0.50, 2, 0.94); // side window R
  // Front bumper, classic Veryca grille, headlamps & tubular side mirrors
  b.addBox(0, 0.40,  2.08, 0.86, 0.10, 0.08, 1, 0.65);
  b.addBox(0, 0.78,  2.07, 0.50, 0.12, 0.03, 1, 0.58);
  b.addBox(0, 0.80,  2.09, 0.42, 0.025, 0.015, 8, 0.94); // chrome Veryca grille bar
  b.addBox(-0.62, 0.76, 2.07, 0.13, 0.085, 0.03, 5, 1.0);
  b.addBox( 0.62, 0.76, 2.07, 0.13, 0.085, 0.03, 5, 1.0);
  b.addBox(-0.78, 0.76, 2.06, 0.05, 0.08, 0.03, 7, 1.0);
  b.addBox( 0.78, 0.76, 2.06, 0.05, 0.08, 0.03, 7, 1.0);
  for (const s of [-1, 1]) {
    b.addTube([s * 0.83, 1.24, 1.66], [s * 0.94, 1.24, 1.66], 0.012, 0.012, 6, 1, 0.78);
    b.addTube([s * 0.94, 1.24, 1.66], [s * 0.94, 1.48, 1.66], 0.012, 0.012, 6, 1, 0.78);
    b.addBox(s * 0.94, 1.38, 1.64, 0.045, 0.11, 0.035, 1, 0.86);
  }

  // Chassis ladder rails + open flatbed cargo deck + corrugated painted blue drop-side walls!
  b.addBox(0, 0.48, -0.82, 0.78, 0.12, 1.24, 1, 0.55);
  b.addBox(0, 0.66, -0.82, 0.88, 0.05, 1.28, 8, 0.88);
  b.addBox(-0.86, 0.88, -0.82, 0.04, 0.20, 1.28, 0, 0.94);
  b.addBox( 0.86, 0.88, -0.82, 0.04, 0.20, 1.28, 0, 0.94);
  b.addBox( 0.00, 0.88, -2.08, 0.88, 0.20, 0.04, 0, 0.94);
  // Corrugated vertical ribs on bed sides + rear mudflaps
  for (const rz of [-1.7, -1.1, -0.5, 0.1]) {
    b.addBox(-0.89, 0.88, rz, 0.015, 0.18, 0.03, 0, 0.86);
    b.addBox( 0.89, 0.88, rz, 0.015, 0.18, 0.03, 0, 0.86);
  }
  b.addBox(-0.76, 0.34, -1.70, 0.14, 0.16, 0.015, 1, 0.65);
  b.addBox( 0.76, 0.34, -1.70, 0.14, 0.16, 0.015, 1, 0.65);
  // Tubular steel cab-guard headache rack!
  b.addTube([-0.80, 1.06, 0.40], [-0.80, 1.84, 0.40], 0.030, 0.030, 8, 8, 0.90);
  b.addTube([ 0.80, 1.06, 0.40], [ 0.80, 1.84, 0.40], 0.030, 0.030, 8, 8, 0.90);
  b.addTube([-0.80, 1.84, 0.40], [ 0.80, 1.84, 0.40], 0.030, 0.030, 8, 8, 0.90);
  b.addTube([-0.80, 1.50, 0.40], [ 0.80, 1.50, 0.40], 0.022, 0.022, 8, 8, 0.88);
  // Authentic Beiyi mountain produce crates + strapped cargo lines!
  b.addBox(-0.34, 1.00, -0.22, 0.36, 0.28, 0.42, 4, 0.85);
  b.addBox( 0.36, 0.94, -0.18, 0.32, 0.22, 0.38, 7, 0.88);
  b.addBox( 0.12, 0.94, -1.16, 0.46, 0.24, 0.46, 4, 0.82);
  b.addBox(0, 1.29, -0.22, 0.72, 0.015, 0.04, 7, 0.95); // yellow cargo tie-down strap!
  b.addBox(0, 1.19, -1.16, 0.62, 0.015, 0.04, 7, 0.95);
  // Tail lights + Taiwan plate
  b.addBox(-0.68, 0.56, -2.10, 0.14, 0.065, 0.03, 6, 1.0);
  b.addBox( 0.68, 0.56, -2.10, 0.14, 0.065, 0.03, 6, 1.0);
  b.addBox( 0.00, 0.54, -2.10, 0.18, 0.075, 0.015, 5, 0.92);

  const wTruck = buildWheelMesh(gl, 0.30, 0.19, 0.115, 5, 8);
  return {
    body: uploadMesh(gl, b.build()),
    wheel: wTruck,
    wheels: [
      { piv: [-0.76, 0.30,  1.26], front: true,  mesh: wTruck },
      { piv: [ 0.76, 0.30,  1.26], front: true,  mesh: wTruck },
      { piv: [-0.76, 0.30, -1.24], front: false, mesh: wTruck },
      { piv: [ 0.76, 0.30, -1.24], front: false, mesh: wTruck },
    ],
  };
}

// Helper: Raked Heavy Hino 700 / Fuso Super Great Cab Shell (shared by dump & bigtruck)
function addHeavyCabShell(b, zOff) {
  // 4-station raked heavy-duty cab-over profile
  const cabStations = [
    { z: 1.65 + zOff, pts: [[0.0, 2.86], [1.14, 2.84], [1.19, 2.02], [1.19, 0.88]] },
    { z: 3.30 + zOff, pts: [[0.0, 2.86], [1.12, 2.83], [1.19, 2.02], [1.19, 0.88]] },
    { z: 3.66 + zOff, pts: [[0.0, 2.06], [1.10, 2.04], [1.17, 1.88], [1.17, 0.88]] },
    { z: 3.74 + zOff, pts: [[0.0, 1.82], [1.06, 1.80], [1.14, 1.66], [1.14, 0.88]] },
  ];
  b.addLoft(cabStations, 0, 0.65, 1.0);
  // Front & back cab closure + raked panoramic windshield & side windows
  b.addBox(0, 1.35, 3.72 + zOff, 1.12, 0.46, 0.04, 0, 0.90);
  b.addBox(0, 1.86, 1.67 + zOff, 1.16, 0.98, 0.04, 0, 0.86);
  b.addBoxRotX(0, 2.44, 3.50 + zOff, 1.06, 0.40, 0.03, -0.38, 2, 0.96); // raked windshield
  b.addBox(-1.19, 2.34, 2.66 + zOff, 0.025, 0.32, 0.64, 2, 0.94);
  b.addBox( 1.19, 2.34, 2.66 + zOff, 0.025, 0.32, 0.64, 2, 0.94);
  // Cab-entry side ladder steps + tubular West-Coast mirror C-brackets!
  for (const s of [-1, 1]) {
    b.addBox(s * 1.16, 0.72, 2.75 + zOff, 0.08, 0.03, 0.24, 8, 0.85);
    b.addBox(s * 1.16, 0.98, 2.75 + zOff, 0.08, 0.03, 0.24, 8, 0.85);
    b.addTube([s * 1.18, 2.42, 3.24 + zOff], [s * 1.36, 2.42, 3.24 + zOff], 0.015, 0.015, 6, 8, 0.92);
    b.addTube([s * 1.18, 1.88, 3.24 + zOff], [s * 1.36, 1.88, 3.24 + zOff], 0.015, 0.015, 6, 8, 0.92);
    b.addTube([s * 1.36, 1.88, 3.24 + zOff], [s * 1.36, 2.42, 3.24 + zOff], 0.015, 0.015, 6, 8, 0.92);
    b.addBox(s * 1.36, 2.16, 3.22 + zOff, 0.06, 0.24, 0.05, 1, 0.86);
  }
}

// ===== 6) 6x4 TAIWAN GRAVEL DUMP TRUCK (Hino 700 砂石車: 斜頭車廂 + 圓管煙囪/油箱 + 油壓舉升缸 + 雙後胎!) =====
function createDumpTruckMesh(gl) {
  const b = makeBuilder();
  addHeavyCabShell(b, 0.0);

  // Dark sun visor + Round Cylindrical Amber Warning Beacons!
  b.addBoxRotX(0, 2.94, 3.28, 1.04, 0.05, 0.24, 0.28, 1, 0.85);
  b.addTube([-0.62, 2.86, 2.68], [-0.62, 3.04, 2.68], 0.085, 0.075, 12, 7, 1.0);
  b.addTube([ 0.62, 2.86, 2.68], [ 0.62, 3.04, 2.68], 0.085, 0.075, 12, 7, 1.0);

  // Massive chrome bumper, 3-bar Hino grille slats, twin HID headlamps & corner blinkers
  b.addBox(0, 0.68,  3.78, 1.22, 0.20, 0.12, 8, 0.90);
  b.addBox(0, 1.38,  3.75, 0.86, 0.36, 0.04, 1, 0.58);
  for (const gy of [1.56, 1.38, 1.20]) {
    b.addBox(0, gy, 3.78, 0.78, 0.038, 0.02, 8, 0.96);
  }
  b.addBox(-0.92, 0.72, 3.82, 0.18, 0.09, 0.03, 5, 1.0);
  b.addBox( 0.92, 0.72, 3.82, 0.18, 0.09, 0.03, 5, 1.0);
  b.addBox(-1.08, 1.04, 3.76, 0.08, 0.10, 0.03, 7, 1.0);
  b.addBox( 1.08, 1.04, 3.76, 0.08, 0.10, 0.03, 7, 1.0);

  // Twin Round Cylindrical Chrome Vertical Exhaust Stacks behind cab!
  b.addTube([-1.06, 0.95, 1.56], [-1.06, 3.22, 1.56], 0.068, 0.062, 12, 8, 0.95);
  b.addTube([ 1.06, 0.95, 1.56], [ 1.06, 3.22, 1.56], 0.068, 0.062, 12, 8, 0.95);

  // Heavy I-beam chassis + Cylindrical Chrome Diesel Tank (L) + Cylindrical Air Brake Tanks (R)
  b.addBox(0, 0.78, -0.55, 0.96, 0.20, 3.20, 1, 0.50);
  b.addCylinderZ(-1.08, 0.74, 0.70, 0.22, 0.0, 0.62, 14, 8, 0.88); // round diesel tank L!
  b.addCylinderZ( 1.06, 0.66, 0.70, 0.11, 0.0, 0.52, 10, 1, 0.68); // air tank 1 R
  b.addCylinderZ( 1.06, 0.88, 0.70, 0.11, 0.0, 0.52, 10, 1, 0.68); // air tank 2 R

  // Visible Chrome Hydraulic Hoist Cylinder behind cab!
  b.addTube([0, 0.98, 1.44], [0, 2.55, 1.38], 0.095, 0.075, 12, 8, 0.94);

  // Heavy steel ribbed dump hopper (z = -3.72..+1.36) + canopy brow over cab!
  b.addBox(0, 1.16, -1.18, 1.22, 0.14, 2.54, 1, 0.62);
  b.addBox(-1.18, 1.92, -1.18, 0.08, 0.68, 2.54, 0, 0.90);
  b.addBox( 1.18, 1.92, -1.18, 0.08, 0.68, 2.54, 0, 0.90);
  b.addBox( 0.00, 1.92,  1.32, 1.22, 0.68, 0.08, 0, 0.88);
  b.addBox( 0.00, 1.92, -3.68, 1.22, 0.68, 0.08, 0, 0.88);
  b.addBox( 0.00, 2.72,  1.62, 1.18, 0.06, 0.42, 0, 0.92);
  for (const rz of [-3.1, -2.1, -1.1, -0.1, 0.9]) {
    b.addBox(-1.25, 1.92, rz, 0.04, 0.64, 0.07, 1, 0.75);
    b.addBox( 1.25, 1.92, rz, 0.04, 0.64, 0.07, 1, 0.75);
  }
  const gravel = [
    { z: -3.45, pts: [[0.0, 2.48], [0.92, 2.38], [1.08, 2.10]] },
    { z: -2.00, pts: [[0.0, 2.95], [0.85, 2.72], [1.08, 2.25]] },
    { z: -0.50, pts: [[0.0, 2.98], [0.88, 2.75], [1.08, 2.25]] },
    { z:  1.05, pts: [[0.0, 2.45], [0.90, 2.35], [1.08, 2.10]] },
  ];
  b.addLoft(gravel, 3, 0.75, 0.95);
  b.addBox(0, 0.62, -3.72, 1.16, 0.12, 0.06, 7, 0.95);
  b.addBox(-0.88, 0.96, -3.74, 0.24, 0.09, 0.03, 6, 1.0);
  b.addBox( 0.88, 0.96, -3.74, 0.24, 0.09, 0.03, 6, 1.0);
  b.addBox(-0.98, 0.42, -3.48, 0.22, 0.26, 0.02, 1, 0.65);
  b.addBox( 0.98, 0.42, -3.48, 0.22, 0.26, 0.02, 1, 0.65);
  b.addBox( 0.00, 0.96, -3.74, 0.22, 0.09, 0.015, 5, 0.92);

  const wFront = buildWheelMesh(gl, 0.54, 0.30, 0.17, 6, 8);
  const wDual  = buildDualWheelMesh(gl, 0.54, 0.30, 0.28, 8); // split dual rear tires!
  return {
    body: uploadMesh(gl, b.build()),
    wheel: wFront,
    wheels: [
      { piv: [-1.04, 0.54,  2.42], front: true,  mesh: wFront },
      { piv: [ 1.04, 0.54,  2.42], front: true,  mesh: wFront },
      { piv: [-0.96, 0.54, -1.22], front: false, mesh: wDual  },
      { piv: [ 0.96, 0.54, -1.22], front: false, mesh: wDual  },
      { piv: [-0.96, 0.54, -2.52], front: false, mesh: wDual  },
      { piv: [ 0.96, 0.54, -2.52], front: false, mesh: wDual  },
    ],
  };
}

// ===== 7) 6x4 HEAVY FREIGHT / BOX TRUCK (Fuso Super Great 物流大卡車: 曲面導流罩 + 冷凍廂條紋 + 雙後胎!) =====
function createBigBoxTruckMesh(gl) {
  const b = makeBuilder();
  addHeavyCabShell(b, 0.28);

  // Sculpted 3-station Curved Aerodynamic Roof Wind Fairing seamlessly bridging cab to box!
  const fairingLoft = [
    { z: 1.94, pts: [[0.0, 3.52], [1.14, 3.50], [1.16, 2.86]] },
    { z: 2.68, pts: [[0.0, 3.32], [1.06, 3.28], [1.14, 2.86]] },
    { z: 3.42, pts: [[0.0, 2.88], [0.96, 2.86], [1.08, 2.84]] },
  ];
  b.addLoft(fairingLoft, 0, 0.85, 1.0);

  // Heavy front bumper, wide Fuso chrome grille, twin HID headlights & corner blinkers
  b.addBox(0, 0.68,  4.06, 1.22, 0.20, 0.12, 1, 0.68);
  b.addBox(0, 1.38,  4.03, 0.90, 0.36, 0.04, 1, 0.58);
  for (const gy of [1.54, 1.38, 1.22]) {
    b.addBox(0, gy, 4.06, 0.82, 0.036, 0.02, 8, 0.96);
  }
  b.addBox(-0.92, 0.72, 4.10, 0.18, 0.09, 0.03, 5, 1.0);
  b.addBox( 0.92, 0.72, 4.10, 0.18, 0.09, 0.03, 5, 1.0);
  b.addBox(-1.08, 1.04, 4.04, 0.08, 0.10, 0.03, 7, 1.0);
  b.addBox( 1.08, 1.04, 4.04, 0.08, 0.10, 0.03, 7, 1.0);

  // Chassis frame + twin horizontal aluminum side underrun bars + tandem wheel mudguards!
  b.addBox(0, 0.78, -0.58, 0.96, 0.20, 3.45, 1, 0.50);
  for (const s of [-1, 1]) {
    b.addBox(s * 1.20, 0.78, 0.25, 0.035, 0.06, 1.25, 8, 0.90);
    b.addBox(s * 1.20, 0.58, 0.25, 0.035, 0.06, 1.25, 8, 0.90);
    b.addBox(s * 1.18, 1.10, -2.06, 0.14, 0.04, 1.28, 1, 0.68); // tandem wheel mudguard top
  }

  // Towering Refrigerated / Logistics Cargo Van Body (z = -4.08..+1.78, top y = 3.56m!)
  b.addBox(0, 2.30, -1.15, 1.24, 1.22, 2.92, 8, 0.94);
  // Painted corporate stripe + corrugated vertical panel seams + top/bottom aluminum trim rails!
  b.addBox(-1.255, 2.18, -1.15, 0.015, 0.24, 2.86, 0, 0.96);
  b.addBox( 1.255, 2.18, -1.15, 0.015, 0.24, 2.86, 0, 0.96);
  b.addBox(-1.25, 3.50, -1.15, 0.025, 0.04, 2.92, 1, 0.75);
  b.addBox( 1.25, 3.50, -1.15, 0.025, 0.04, 2.92, 1, 0.75);
  for (const rz of [-3.5, -2.5, -1.5, -0.5, 0.5, 1.4]) {
    b.addBox(-1.25, 2.30, rz, 0.012, 1.16, 0.025, 8, 0.84);
    b.addBox( 1.25, 2.30, rz, 0.012, 1.16, 0.025, 8, 0.84);
  }

  // Front-mounted reefer (冷凍機組) unit peeking above cab fairing
  b.addBox(0, 3.22, 1.88, 0.76, 0.28, 0.22, 1, 0.78);
  b.addBox(0, 3.24, 2.00, 0.54, 0.18, 0.04, 8, 0.92);

  // Rear double-door seam + 4 cylindrical chrome locking rods + rubber dock bumpers + lights!
  b.addBox( 0.00, 2.30, -4.09, 0.02, 1.18, 0.02, 1, 0.55);
  for (const rx of [-0.46, -0.18, 0.18, 0.46]) {
    b.addTube([rx, 1.16, -4.11], [rx, 3.44, -4.11], 0.018, 0.018, 8, 8, 0.95);
  }
  b.addBox(-1.02, 1.10, -4.12, 0.08, 0.12, 0.06, 1, 0.65); // rubber dock bumper L
  b.addBox( 1.02, 1.10, -4.12, 0.08, 0.12, 0.06, 1, 0.65); // rubber dock bumper R
  b.addBox(-1.14, 3.44, -4.09, 0.08, 0.05, 0.02, 6, 1.0);
  b.addBox( 1.14, 3.44, -4.09, 0.08, 0.05, 0.02, 6, 1.0);
  for (const mz of [-3.4, -1.2, 1.0]) {
    b.addBox(-1.26, 1.14, mz, 0.02, 0.04, 0.08, 7, 1.0);
    b.addBox( 1.26, 1.14, mz, 0.02, 0.04, 0.08, 7, 1.0);
  }
  b.addBox(0, 0.64, -4.08, 1.18, 0.12, 0.06, 1, 0.70);
  b.addBox(-0.88, 0.92, -4.10, 0.26, 0.09, 0.03, 6, 1.0);
  b.addBox( 0.88, 0.92, -4.10, 0.26, 0.09, 0.03, 6, 1.0);
  b.addBox( 0.00, 0.90, -4.10, 0.22, 0.09, 0.015, 5, 0.92);

  const wFront = buildWheelMesh(gl, 0.54, 0.30, 0.17, 6, 8);
  const wDual  = buildDualWheelMesh(gl, 0.54, 0.30, 0.28, 8); // split dual rear tires!
  return {
    body: uploadMesh(gl, b.build()),
    wheel: wFront,
    wheels: [
      { piv: [-1.04, 0.54,  2.66], front: true,  mesh: wFront },
      { piv: [ 1.04, 0.54,  2.66], front: true,  mesh: wFront },
      { piv: [-0.96, 0.54, -1.42], front: false, mesh: wDual  },
      { piv: [ 0.96, 0.54, -1.42], front: false, mesh: wDual  },
      { piv: [-0.96, 0.54, -2.72], front: false, mesh: wDual  },
      { piv: [ 0.96, 0.54, -2.72], front: false, mesh: wDual  },
    ],
  };
}

export const VEHICLE_SPECS = [
  {
    id: 'jdm', icon: '🏎', name: 'JDM 雙門跑車', short: 'JDM 跑車',
    isMoto: false, isCvt: false, hasTurbo: true, driftAllow: true, audioType: 'jdm',
    halfW: 1.04, halfL: 2.40, wheelR: 0.33, wheelbase: 2.68,
    gearRatios: [3.15, 2.08, 1.48, 1.12, 0.90, 0.74],
    gearMaxV:   [13.5, 21.8, 30.8, 40.5, 49.5, 56.0],
    redline: 8400, idleRpm: 1050, maxSpeed: 52.0, accelBase: 4.35, brakeDecel: 12.2,
    maxLatA: 9.8, driftLatA: 14.0, baseLock: 0.32,
    maxLean: 0, maxRoll: 0.075, rollGain: 0.042,
    camBack: 5.4, camBackPort: 6.9, camHigh: 1.95, camHighPort: 2.65, eyeY: 1.18,
    hoodZ: 0.94, hoodY: 1.16, hoodShowMesh: true,
  },
  {
    id: 'superbike', icon: '🏍', name: '公升級重機 1000cc', short: '公升重機',
    isMoto: true, isCvt: false, hasTurbo: false, driftAllow: false, audioType: 'superbike',
    halfW: 0.48, halfL: 1.12, wheelR: 0.31, wheelbase: 1.46,
    gearRatios: [2.85, 2.05, 1.56, 1.24, 1.02, 0.86],
    gearMaxV:   [22.0, 31.5, 41.0, 49.5, 56.5, 62.0],
    redline: 14500, idleRpm: 1400, maxSpeed: 59.5, accelBase: 6.85, brakeDecel: 13.6,
    maxLatA: 11.4, driftLatA: 12.8, baseLock: 0.25,
    maxLean: 0.76, maxRoll: 0, rollGain: 0, // up to ±43.5° MotoGP cornering lean!
    camBack: 3.8, camBackPort: 4.8, camHigh: 1.65, camHighPort: 2.15, eyeY: 1.32,
    hoodZ: 0.52, hoodY: 1.26, hoodShowMesh: false,
  },
  {
    id: 'scooter', icon: '🛵', name: '150cc 山道速克達', short: '150 速克達',
    isMoto: true, isCvt: true, hasTurbo: false, driftAllow: false, audioType: 'scooter',
    halfW: 0.44, halfL: 0.98, wheelR: 0.22, wheelbase: 1.28,
    gearRatios: [2.45],
    gearMaxV:   [31.5],
    redline: 9200, idleRpm: 1650, maxSpeed: 30.5, accelBase: 4.20, brakeDecel: 11.2,
    maxLatA: 9.6, driftLatA: 10.6, baseLock: 0.26,
    maxLean: 0.62, maxRoll: 0, rollGain: 0, // nimble ±35.5° Taiwan scooter cornering lean!
    camBack: 3.4, camBackPort: 4.3, camHigh: 1.68, camHighPort: 2.18, eyeY: 1.46,
    hoodZ: 0.45, hoodY: 1.36, hoodShowMesh: false,
  },
  {
    id: 'suv', icon: '🚙', name: '4x4 越野休旅', short: '4x4 休旅',
    isMoto: false, isCvt: false, hasTurbo: true, driftAllow: true, audioType: 'suv',
    halfW: 1.06, halfL: 2.38, wheelR: 0.42, wheelbase: 2.66,
    gearRatios: [3.45, 2.25, 1.56, 1.15, 0.92, 0.76],
    gearMaxV:   [11.5, 18.5, 26.5, 34.5, 41.0, 46.0],
    redline: 6600, idleRpm: 820, maxSpeed: 43.0, accelBase: 3.35, brakeDecel: 10.6,
    maxLatA: 8.6, driftLatA: 11.5, baseLock: 0.33,
    maxLean: 0, maxRoll: 0.115, rollGain: 0.072,
    camBack: 6.0, camBackPort: 7.4, camHigh: 2.45, camHighPort: 3.10, eyeY: 1.56,
    hoodZ: 1.20, hoodY: 1.56, hoodShowMesh: true,
  },
  {
    id: 'truck', icon: '🚚', name: '台灣藍小貨車', short: '藍發財車',
    isMoto: false, isCvt: false, hasTurbo: false, driftAllow: true, audioType: 'truck',
    halfW: 0.94, halfL: 2.22, wheelR: 0.30, wheelbase: 2.50,
    gearRatios: [3.65, 2.30, 1.55, 1.12, 0.86],
    gearMaxV:   [10.0, 16.5, 23.5, 30.0, 36.5],
    redline: 6200, idleRpm: 920, maxSpeed: 34.5, accelBase: 2.85, brakeDecel: 9.8,
    maxLatA: 7.9, driftLatA: 10.4, baseLock: 0.34,
    maxLean: 0, maxRoll: 0.135, rollGain: 0.088,
    camBack: 5.8, camBackPort: 7.2, camHigh: 2.45, camHighPort: 3.05, eyeY: 1.54,
    hoodZ: 2.15, hoodY: 1.66, hoodShowMesh: false,
  },
  {
    id: 'dump', icon: '🚛', name: '6x4 重型砂石車', short: '砂石車',
    isMoto: false, isCvt: false, hasTurbo: true, driftAllow: false, audioType: 'diesel',
    halfW: 1.28, halfL: 3.85, wheelR: 0.54, wheelbase: 4.30,
    gearRatios: [4.20, 2.85, 1.98, 1.44, 1.08, 0.84],
    gearMaxV:   [7.5, 12.2, 17.5, 22.8, 27.5, 31.5],
    redline: 2600, idleRpm: 620, maxSpeed: 29.5, accelBase: 1.85, brakeDecel: 8.2,
    maxLatA: 6.4, driftLatA: 7.4, baseLock: 0.42,
    maxLean: 0, maxRoll: 0.125, rollGain: 0.085,
    camBack: 9.2, camBackPort: 11.4, camHigh: 3.90, camHighPort: 4.80, eyeY: 2.38,
    hoodZ: 3.72, hoodY: 2.48, hoodShowMesh: false,
  },
  {
    id: 'bigtruck', icon: '📦', name: '重型物流大卡車', short: '大卡車',
    isMoto: false, isCvt: false, hasTurbo: true, driftAllow: false, audioType: 'diesel',
    halfW: 1.28, halfL: 4.15, wheelR: 0.54, wheelbase: 4.75,
    gearRatios: [4.10, 2.80, 1.95, 1.42, 1.06, 0.82],
    gearMaxV:   [8.0, 13.0, 18.5, 24.0, 29.0, 33.5],
    redline: 2600, idleRpm: 620, maxSpeed: 31.5, accelBase: 1.72, brakeDecel: 8.0,
    maxLatA: 6.0, driftLatA: 6.8, baseLock: 0.44,
    maxLean: 0, maxRoll: 0.140, rollGain: 0.095,
    camBack: 10.6, camBackPort: 13.0, camHigh: 4.95, camHighPort: 5.85, eyeY: 2.42,
    hoodZ: 4.02, hoodY: 2.52, hoodShowMesh: false,
  },
];

export function createVehicleFleet(gl) {
  return [
    createJdmCarMesh(gl),
    createSuperbikeMesh(gl),
    createScooterMesh(gl),
    createSuvMesh(gl),
    createTruckMesh(gl),
    createDumpTruckMesh(gl),
    createBigBoxTruckMesh(gl),
  ];
}
