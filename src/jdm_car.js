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

  return {
    addQuad, addBox, addBoxRotX, addEllipsoid, addLoft, addCylinderX,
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

  // 4) Iconic Touge GT Wing Spoiler (carbon blade + endplates + twin uprights)
  b.addBox(0, 1.16, -2.06, 0.88, 0.024, 0.18, 1, 0.95); // main wing blade
  b.addBox(-0.88, 1.16, -2.06, 0.018, 0.12, 0.22, 0, 0.95); // left painted endplate
  b.addBox( 0.88, 1.16, -2.06, 0.018, 0.12, 0.22, 0, 0.95); // right painted endplate
  b.addBox(-0.46, 0.98, -2.00, 0.022, 0.18, 0.10, 1, 0.85); // L upright
  b.addBox( 0.46, 0.98, -2.00, 0.022, 0.18, 0.10, 1, 0.85); // R upright

  // Side mirrors
  b.addBox(-0.92, 0.90, 0.52, 0.11, 0.06, 0.09, 0, 0.92);
  b.addBox( 0.92, 0.90, 0.52, 0.11, 0.06, 0.09, 0, 0.92);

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

  // 6) Dual Titanium Exhaust Tips (mat 8) + Taiwan white license plate
  b.addBox(-0.52, 0.25, -2.23, 0.065, 0.065, 0.12, 8, 0.9);
  b.addBox( 0.52, 0.25, -2.23, 0.065, 0.065, 0.12, 8, 0.9);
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

// ===== 2) 1000cc SUPERBIKE (公升級重機: R1 / ZX-10R / Panigale style + tucked-in rider!) =====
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

  // Smoked racing bubble windscreen (mat 2)
  b.addBoxRotX(0, 1.03, 0.72, 0.16, 0.025, 0.24, -0.62, 2, 0.95);
  // Twin aggressive LED headlights (mat 5) & center ram-air intake (mat 1)
  b.addBox(-0.10, 0.77, 1.01, 0.055, 0.026, 0.03, 5, 1.0);
  b.addBox( 0.10, 0.77, 1.01, 0.055, 0.026, 0.03, 5, 1.0);
  b.addBox( 0.00, 0.74, 1.03, 0.045, 0.035, 0.02, 1, 0.5);
  // Winglet aero fins on fairing sides
  b.addBox(-0.26, 0.68, 0.72, 0.05, 0.015, 0.10, 1, 0.85);
  b.addBox( 0.26, 0.68, 0.72, 0.05, 0.015, 0.10, 1, 0.85);

  // Twin-spar frame, engine casing, black belly & rear hugger
  b.addBox(0, 0.48, 0.14, 0.16, 0.20, 0.36, 1, 0.62);
  b.addBox(-0.18, 0.66, 0.18, 0.025, 0.05, 0.34, 8, 0.88);
  b.addBox( 0.18, 0.66, 0.18, 0.025, 0.05, 0.34, 8, 0.88);

  // Gold USD inverted front forks (mat 4) + front fender + clip-on handlebars + mirrors
  b.addBoxRotX(-0.12, 0.58, 0.66, 0.024, 0.33, 0.024, 0.38, 4, 0.95);
  b.addBoxRotX( 0.12, 0.58, 0.66, 0.024, 0.33, 0.024, 0.38, 4, 0.95);
  b.addBox(0, 0.61, 0.75, 0.085, 0.022, 0.18, 0, 0.92); // front mudguard
  b.addBox(-0.24, 0.86, 0.48, 0.14, 0.018, 0.022, 1, 0.85); // L clip-on
  b.addBox( 0.24, 0.86, 0.48, 0.14, 0.018, 0.022, 1, 0.85); // R clip-on
  b.addBox(-0.30, 1.00, 0.72, 0.075, 0.028, 0.03, 1, 0.85); // L mirror
  b.addBox( 0.30, 1.00, 0.72, 0.075, 0.028, 0.03, 1, 0.85); // R mirror

  // Aluminum rear swingarm + upswept MotoGP titanium exhaust on right side
  b.addBoxRotX(-0.14, 0.36, -0.44, 0.024, 0.045, 0.34, 0.10, 8, 0.88);
  b.addBoxRotX( 0.14, 0.36, -0.44, 0.024, 0.045, 0.34, 0.10, 8, 0.88);
  b.addBoxRotX( 0.21, 0.50, -0.54, 0.045, 0.055, 0.28, -0.42, 8, 0.95); // titanium canister
  b.addBox(0, 0.92, -0.97, 0.085, 0.024, 0.02, 6, 1.0); // sharp LED taillight
  b.addBox(0, 0.68, -0.98, 0.095, 0.065, 0.012, 6, 0.92); // Taiwan Red heavy-bike plate (紅牌重機!)

  // Tucked-in Sportbike Rider (leans dynamically up to 44° with bike!)
  b.addBox(0, 0.84, -0.22, 0.16, 0.08, 0.18, 1, 0.72); // seated hips/leathers
  b.addBoxRotX(0, 1.08, 0.04, 0.19, 0.11, 0.27, -0.78, 1, 0.82); // tucked racing torso
  b.addBoxRotX(0, 1.15, -0.02, 0.11, 0.05, 0.18, -0.78, 0, 0.95); // aerodynamic speed hump (matches paint!)
  // Arms reaching forward to clip-ons
  b.addBoxRotX(-0.22, 1.00, 0.30, 0.048, 0.048, 0.20, 0.55, 1, 0.85);
  b.addBoxRotX( 0.22, 1.00, 0.30, 0.048, 0.048, 0.20, 0.55, 1, 0.85);
  // Bent racing legs & knees gripping tank
  b.addBoxRotX(-0.20, 0.67, -0.04, 0.065, 0.065, 0.18, 0.58, 1, 0.78);
  b.addBoxRotX( 0.20, 0.67, -0.04, 0.065, 0.065, 0.18, 0.58, 1, 0.78);
  b.addBoxRotX(-0.21, 0.50, -0.14, 0.055, 0.14, 0.055, -0.45, 1, 0.72);
  b.addBoxRotX( 0.21, 0.50, -0.14, 0.055, 0.14, 0.055, -0.45, 1, 0.72);
  // Full-face racing helmet + dark tinted visor
  b.addEllipsoid(0, 1.24, 0.30, 0.135, 0.145, 0.165, 12, 8, 0, 0.82, 1.0);
  b.addBox(0, 1.24, 0.42, 0.105, 0.048, 0.055, 2, 1.0);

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

// ===== 3) 150cc TAIWAN MOUNTAIN SCOOTER (速克達白牌機車: 勁戰 / JET SL / DRG 風格 + 騎士!) =====
function createScooterMesh(gl) {
  const b = makeBuilder();
  // Front angled leg-shield apron (mat 0 metallic paint)
  b.addBoxRotX(0, 0.62, 0.56, 0.22, 0.30, 0.11, -0.24, 0, 0.92);
  // Sharp V-LED headlamp + amber Taiwan turn signals
  b.addBox(0, 0.66, 0.68, 0.13, 0.065, 0.03, 5, 1.0);
  b.addBox(-0.18, 0.68, 0.64, 0.04, 0.035, 0.025, 7, 1.0);
  b.addBox( 0.18, 0.68, 0.64, 0.04, 0.035, 0.025, 7, 1.0);
  // Handlebar cowl + twin mirrors + front forks & mudguard
  b.addBox(0, 0.98, 0.44, 0.21, 0.075, 0.095, 0, 0.95);
  b.addBox(-0.28, 0.98, 0.40, 0.09, 0.02, 0.02, 1, 0.82);
  b.addBox( 0.28, 0.98, 0.40, 0.09, 0.02, 0.02, 1, 0.82);
  b.addBox(-0.24, 1.13, 0.44, 0.065, 0.04, 0.022, 1, 0.88);
  b.addBox( 0.24, 1.13, 0.44, 0.065, 0.04, 0.022, 1, 0.88);
  b.addBoxRotX(0, 0.42, 0.62, 0.08, 0.02, 0.15, 0.15, 0, 0.90);
  b.addBoxRotX(-0.08, 0.40, 0.60, 0.02, 0.22, 0.02, 0.24, 8, 0.88);
  b.addBoxRotX( 0.08, 0.40, 0.60, 0.02, 0.22, 0.02, 0.24, 8, 0.88);

  // Flat step-through floorboard (mat 1 matte black)
  b.addBox(0, 0.26, 0.14, 0.22, 0.045, 0.34, 1, 0.68);
  // Rear flared side body panels + under-seat storage + long black scooter seat
  const rearBody = [
    { z: -0.84, pts: [[0.0, 0.72], [0.16, 0.70], [0.14, 0.46]] },
    { z: -0.45, pts: [[0.0, 0.74], [0.24, 0.70], [0.22, 0.36]] },
    { z: -0.05, pts: [[0.0, 0.70], [0.22, 0.66], [0.20, 0.30]] },
  ];
  b.addLoft(rearBody, 0, 0.68, 1.0);
  b.addBox(0, 0.77, -0.40, 0.18, 0.065, 0.38, 1, 0.72); // stepped black seat
  b.addBox(0, 0.82, -0.78, 0.15, 0.025, 0.07, 1, 0.82); // rear grab rail
  // Tail light + Taiwan White Plate (白牌!) + right exhaust + twin yellow shocks
  b.addBox(0, 0.66, -0.85, 0.12, 0.045, 0.02, 6, 1.0);
  b.addBox(0, 0.48, -0.86, 0.10, 0.06, 0.012, 5, 0.94); // Taiwan white plate
  b.addBoxRotX(0.20, 0.34, -0.54, 0.048, 0.055, 0.24, -0.18, 1, 0.78);
  b.addBoxRotX(0.23, 0.35, -0.54, 0.015, 0.04, 0.18, -0.18, 8, 0.92); // silver heat guard
  b.addBoxRotX(-0.15, 0.40, -0.58, 0.025, 0.14, 0.025, 0.22, 7, 0.95); // yellow shock L
  b.addBoxRotX( 0.15, 0.40, -0.58, 0.025, 0.14, 0.025, 0.22, 7, 0.95); // yellow shock R

  // Upright Taiwan Mountain Scooter Rider
  b.addBox(0, 0.86, -0.26, 0.16, 0.075, 0.16, 1, 0.72);
  b.addBoxRotX(0, 1.16, -0.20, 0.18, 0.23, 0.11, -0.16, 1, 0.84); // upright riding jacket
  // Arms holding handlebars
  b.addBoxRotX(-0.23, 1.12, 0.08, 0.045, 0.045, 0.24, 0.42, 1, 0.82);
  b.addBoxRotX( 0.23, 1.12, 0.08, 0.045, 0.045, 0.24, 0.42, 1, 0.82);
  // Legs resting comfortably on flat floorboard
  b.addBoxRotX(-0.14, 0.72, -0.02, 0.062, 0.062, 0.18, 0.15, 1, 0.76);
  b.addBoxRotX( 0.14, 0.72, -0.02, 0.062, 0.062, 0.18, 0.15, 1, 0.76);
  b.addBox(-0.14, 0.48, 0.14, 0.052, 0.19, 0.055, 1, 0.72);
  b.addBox( 0.14, 0.48, 0.14, 0.052, 0.19, 0.055, 1, 0.72);
  // Full-face helmet + visor
  b.addEllipsoid(0, 1.50, -0.14, 0.135, 0.145, 0.155, 12, 8, 0, 0.85, 1.0);
  b.addBox(0, 1.49, -0.01, 0.10, 0.048, 0.05, 2, 1.0);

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

// ===== 4) 4x4 OFF-ROAD SUV (山道越野吉普 / Jimny & Defender 風格) =====
function createSuvMesh(gl) {
  const b = makeBuilder();
  // Lifted rugged boxy lower body (mat 0 paint)
  b.addBox(0, 0.84, 0.00, 0.94, 0.36, 2.08, 0, 0.90);
  // Upright boxy cabin greenhouse (mat 2 tinted glass) + painted A/B/C pillars & flat roof
  b.addBox(0, 1.48, -0.34, 0.84, 0.28, 1.42, 2, 0.94);
  b.addBox(0, 1.77, -0.34, 0.87, 0.05, 1.48, 0, 0.98); // flat roof
  // Heavy black fender flares, bumpers & side steps (mat 1)
  b.addBox(0, 0.48,  2.10, 0.96, 0.14, 0.14, 1, 0.62); // front steel bumper
  b.addBox(0, 0.48, -2.10, 0.96, 0.13, 0.12, 1, 0.62); // rear bumper
  b.addBox(0, 0.42,  2.14, 0.56, 0.08, 0.08, 8, 0.85); // front alloy skid plate
  b.addBox(0, 0.72,  2.18, 0.68, 0.16, 0.04, 1, 0.75); // bullbar frame
  b.addBox(-0.98, 0.46,  0.00, 0.07, 0.045, 0.92, 1, 0.65); // rock sliders
  b.addBox( 0.98, 0.46,  0.00, 0.07, 0.045, 0.92, 1, 0.65);
  for (const sx of [-0.97, 0.97]) {
    b.addBox(sx, 0.66,  1.34, 0.07, 0.18, 0.48, 1, 0.65);
    b.addBox(sx, 0.66, -1.32, 0.07, 0.18, 0.48, 1, 0.65);
  }
  // Expedition roof rack + 4 yellow rally lightbar pods!
  b.addBox(0, 1.88, -0.38, 0.78, 0.045, 1.18, 1, 0.78);
  for (const lx of [-0.48, -0.16, 0.16, 0.48]) {
    b.addBox(lx, 1.92, 0.84, 0.09, 0.06, 0.05, 7, 1.0);
  }
  // Full-size spare tire mounted on rear tailgate!
  b.addBox(0.08, 1.06, -2.22, 0.38, 0.38, 0.13, 3, 0.82);
  b.addBox(0.08, 1.06, -2.28, 0.22, 0.22, 0.09, 4, 0.92);
  // Headlights, yellow fogs, vertical taillights, mirrors, rear plate
  b.addBox(-0.68, 0.96,  2.10, 0.15, 0.11, 0.04, 5, 1.0);
  b.addBox( 0.68, 0.96,  2.10, 0.15, 0.11, 0.04, 5, 1.0);
  b.addBox(-0.66, 0.56,  2.18, 0.11, 0.05, 0.03, 7, 1.0);
  b.addBox( 0.66, 0.56,  2.18, 0.11, 0.05, 0.03, 7, 1.0);
  b.addBox(-0.82, 0.94, -2.10, 0.09, 0.20, 0.04, 6, 1.0);
  b.addBox( 0.82, 0.94, -2.10, 0.09, 0.20, 0.04, 6, 1.0);
  b.addBox(-0.98, 1.32,  0.56, 0.09, 0.10, 0.06, 1, 0.88);
  b.addBox( 0.98, 1.32,  0.56, 0.09, 0.10, 0.06, 1, 0.88);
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

// ===== 5) TAIWAN BLUE MINI-TRUCK (台灣經典藍發財車 / 中華菱利 Veryca 山道傳說!) =====
function createTruckMesh(gl) {
  const b = makeBuilder();
  // Forward-control cab-over cabin (z = +0.46..+2.04)
  b.addBox(0, 0.82,  1.26, 0.84, 0.44, 0.78, 0, 0.92); // lower cab body (metallic paint!)
  b.addBox(0, 1.50,  1.18, 0.80, 0.28, 0.70, 2, 0.92); // tall panoramic windshield & side glass
  b.addBox(0, 1.84,  1.18, 0.83, 0.07, 0.74, 0, 0.98); // flat cab roof
  b.addBox(0, 0.40,  2.06, 0.86, 0.10, 0.08, 1, 0.65); // black front bumper
  b.addBox(0, 0.76,  2.05, 0.50, 0.12, 0.03, 1, 0.60); // front grille
  // Twin square headlights + amber corner blinkers + tall side mirrors
  b.addBox(-0.62, 0.76, 2.05, 0.13, 0.085, 0.03, 5, 1.0);
  b.addBox( 0.62, 0.76, 2.05, 0.13, 0.085, 0.03, 5, 1.0);
  b.addBox(-0.78, 0.76, 2.04, 0.05, 0.08, 0.03, 7, 1.0);
  b.addBox( 0.78, 0.76, 2.04, 0.05, 0.08, 0.03, 7, 1.0);
  b.addBox(-0.92, 1.38, 1.62, 0.06, 0.12, 0.05, 1, 0.85);
  b.addBox( 0.92, 1.38, 1.62, 0.06, 0.12, 0.05, 1, 0.85);

  // Chassis ladder rails + open flatbed cargo deck (z = -2.08..+0.42)
  b.addBox(0, 0.48, -0.82, 0.78, 0.12, 1.24, 1, 0.55); // under-bed chassis
  b.addBox(0, 0.66, -0.82, 0.88, 0.05, 1.28, 8, 0.88); // steel flatbed floor
  // Classic painted blue drop-side bed walls + rear rollbar headache rack!
  b.addBox(-0.86, 0.88, -0.82, 0.04, 0.20, 1.28, 0, 0.94); // left bed wall
  b.addBox( 0.86, 0.88, -0.82, 0.04, 0.20, 1.28, 0, 0.94); // right bed wall
  b.addBox( 0.00, 0.88, -2.08, 0.88, 0.20, 0.04, 0, 0.94); // tailgate
  b.addBox(-0.80, 1.42,  0.40, 0.04, 0.44, 0.04, 8, 0.90); // cab guard frame L
  b.addBox( 0.80, 1.42,  0.40, 0.04, 0.44, 0.04, 8, 0.90); // cab guard frame R
  b.addBox( 0.00, 1.82,  0.40, 0.82, 0.04, 0.04, 8, 0.90); // cab guard top bar
  // Authentic Beiyi mountain produce crates & strapped cargo in the bed!
  b.addBox(-0.34, 1.00, -0.22, 0.36, 0.28, 0.42, 4, 0.85); // wooden crate 1
  b.addBox( 0.36, 0.94, -0.18, 0.32, 0.22, 0.38, 7, 0.88); // yellow fruit basket
  b.addBox( 0.12, 0.94, -1.16, 0.46, 0.24, 0.46, 4, 0.82); // cardboard / timber box
  // Tail lights + rear bumper + Taiwan plate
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

// ===== 6) 6x4 TAIWAN GRAVEL DUMP TRUCK (重型砂石車: 3軸6輪 + 傾卸斗 + 碎石堆 + 警示燈!) =====
function createDumpTruckMesh(gl) {
  const b = makeBuilder();
  // Heavy forward-control truck cab (z = +1.65..+3.72, tall 2.95m!)
  b.addBox(0, 1.48,  2.72, 1.18, 0.62, 1.00, 0, 0.92); // lower cab body (metallic paint!)
  b.addBox(0, 2.34,  2.64, 1.13, 0.34, 0.92, 2, 0.94); // wide panoramic trucker windshield & side glass
  b.addBox(0, 2.76,  2.62, 1.16, 0.12, 0.96, 0, 0.98); // high cab roof
  b.addBox(0, 2.94,  3.15, 0.96, 0.08, 0.24, 1, 0.85); // dark sun visor over windshield
  // Roof amber warning beacons + cab top marker lights
  b.addBox(-0.62, 2.96, 2.68, 0.10, 0.09, 0.10, 7, 1.0);
  b.addBox( 0.62, 2.96, 2.68, 0.10, 0.09, 0.10, 7, 1.0);
  // Massive chrome bumper, grille slats, twin headlights & fogs, tall trucker mirrors
  b.addBox(0, 0.68,  3.76, 1.22, 0.20, 0.12, 8, 0.90); // heavy steel front bumper
  b.addBox(0, 1.38,  3.73, 0.82, 0.34, 0.04, 1, 0.62); // front intake grille
  b.addBox(0, 1.48,  3.76, 0.74, 0.04, 0.02, 8, 0.95); // chrome grille bar 1
  b.addBox(0, 1.28,  3.76, 0.74, 0.04, 0.02, 8, 0.95); // chrome grille bar 2
  b.addBox(-0.92, 0.72, 3.80, 0.18, 0.09, 0.03, 5, 1.0); // HID bumper headlamps
  b.addBox( 0.92, 0.72, 3.80, 0.18, 0.09, 0.03, 5, 1.0);
  b.addBox(-1.08, 1.02, 3.74, 0.08, 0.10, 0.03, 7, 1.0); // corner blinkers
  b.addBox( 1.08, 1.02, 3.74, 0.08, 0.10, 0.03, 7, 1.0);
  b.addBox(-1.32, 2.15, 3.12, 0.08, 0.24, 0.08, 1, 0.86); // huge trucker mirror L
  b.addBox( 1.32, 2.15, 3.12, 0.08, 0.24, 0.08, 1, 0.86); // huge trucker mirror R
  // Twin vertical chrome exhaust stacks behind cab!
  b.addBox(-1.04, 2.05, 1.56, 0.06, 1.10, 0.06, 8, 0.94);
  b.addBox( 1.04, 2.05, 1.56, 0.06, 1.10, 0.06, 8, 0.94);

  // Heavy I-beam chassis frame + fuel tanks + side safety rails
  b.addBox(0, 0.78, -0.55, 0.96, 0.20, 3.20, 1, 0.50);
  b.addBox(-1.08, 0.74, 0.70, 0.18, 0.22, 0.62, 8, 0.84); // diesel tank L
  b.addBox( 1.08, 0.74, 0.70, 0.18, 0.22, 0.62, 1, 0.65); // air tanks / battery box R

  // Heavy steel ribbed dump hopper (z = -3.72..+1.36) + canopy brow over cab!
  b.addBox(0, 1.16, -1.18, 1.22, 0.14, 2.54, 1, 0.62); // hopper floor
  b.addBox(-1.18, 1.92, -1.18, 0.08, 0.68, 2.54, 0, 0.90); // left dump wall
  b.addBox( 1.18, 1.92, -1.18, 0.08, 0.68, 2.54, 0, 0.90); // right dump wall
  b.addBox( 0.00, 1.92,  1.32, 1.22, 0.68, 0.08, 0, 0.88); // front bulkhead
  b.addBox( 0.00, 1.92, -3.68, 1.22, 0.68, 0.08, 0, 0.88); // rear tailgate
  b.addBox( 0.00, 2.72,  1.62, 1.18, 0.06, 0.42, 0, 0.92); // cab-protector brow
  // Vertical reinforcing ribs along dump walls (unmistakable gravel truck look!)
  for (const rz of [-3.1, -2.1, -1.1, -0.1, 0.9]) {
    b.addBox(-1.25, 1.92, rz, 0.04, 0.64, 0.07, 1, 0.75);
    b.addBox( 1.25, 1.92, rz, 0.04, 0.64, 0.07, 1, 0.75);
  }
  // Sculpted mound of dark mountain gravel inside the hopper!
  const gravel = [
    { z: -3.45, pts: [[0.0, 2.48], [0.92, 2.38], [1.08, 2.10]] },
    { z: -2.00, pts: [[0.0, 2.95], [0.85, 2.72], [1.08, 2.25]] },
    { z: -0.50, pts: [[0.0, 2.98], [0.88, 2.75], [1.08, 2.25]] },
    { z:  1.05, pts: [[0.0, 2.45], [0.90, 2.35], [1.08, 2.10]] },
  ];
  b.addLoft(gravel, 3, 0.75, 0.95);
  // Rear hazard bar, triple taillights, mudflaps & plate
  b.addBox(0, 0.62, -3.72, 1.16, 0.12, 0.06, 7, 0.95); // yellow rear underrun bar
  b.addBox(-0.88, 0.96, -3.74, 0.24, 0.09, 0.03, 6, 1.0);
  b.addBox( 0.88, 0.96, -3.74, 0.24, 0.09, 0.03, 6, 1.0);
  b.addBox(-0.98, 0.42, -3.48, 0.22, 0.26, 0.02, 1, 0.65); // mudflap L
  b.addBox( 0.98, 0.42, -3.48, 0.22, 0.26, 0.02, 1, 0.65); // mudflap R
  b.addBox( 0.00, 0.96, -3.74, 0.22, 0.09, 0.015, 5, 0.92);

  const wFront = buildWheelMesh(gl, 0.54, 0.30, 0.17, 6, 8);
  const wDual  = buildWheelMesh(gl, 0.54, 0.30, 0.27, 6, 8); // wide dual rear truck tires!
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

// ===== 7) 6x4 HEAVY FREIGHT / BOX TRUCK (重型物流大卡車: 高車廂 + 導流罩 + 3軸6輪!) =====
function createBigBoxTruckMesh(gl) {
  const b = makeBuilder();
  // Heavy cab-over front tractor cabin (z = +1.90..+4.02)
  b.addBox(0, 1.48,  2.98, 1.18, 0.62, 1.00, 0, 0.92);
  b.addBox(0, 2.34,  2.90, 1.13, 0.34, 0.92, 2, 0.94);
  b.addBox(0, 2.76,  2.88, 1.16, 0.12, 0.96, 0, 0.98);
  // Aerodynamic roof wind fairing sloping smoothly up to cargo box!
  b.addBoxRotX(0, 3.16, 2.55, 1.12, 0.10, 0.72, -0.52, 0, 0.96);
  // Heavy front bumper, grille, twin HID headlights, amber roof markers & mirrors
  b.addBox(0, 0.68,  4.04, 1.22, 0.20, 0.12, 1, 0.68);
  b.addBox(0, 1.38,  4.00, 0.86, 0.34, 0.04, 1, 0.60);
  b.addBox(0, 1.42,  4.03, 0.78, 0.04, 0.02, 8, 0.95);
  b.addBox(-0.92, 0.72, 4.08, 0.18, 0.09, 0.03, 5, 1.0);
  b.addBox( 0.92, 0.72, 4.08, 0.18, 0.09, 0.03, 5, 1.0);
  b.addBox(-1.08, 1.02, 4.02, 0.08, 0.10, 0.03, 7, 1.0);
  b.addBox( 1.08, 1.02, 4.02, 0.08, 0.10, 0.03, 7, 1.0);
  b.addBox(-1.32, 2.15, 3.38, 0.08, 0.24, 0.08, 1, 0.86);
  b.addBox( 1.32, 2.15, 3.38, 0.08, 0.24, 0.08, 1, 0.86);

  // Chassis frame + side underrun aluminum safety rails
  b.addBox(0, 0.78, -0.58, 0.96, 0.20, 3.45, 1, 0.50);
  b.addBox(-1.20, 0.68, 0.25, 0.04, 0.16, 1.25, 8, 0.88);
  b.addBox( 1.20, 0.68, 0.25, 0.04, 0.16, 1.25, 8, 0.88);

  // Towering Refrigerated / Logistics Cargo Van Body (z = -4.08..+1.78, top y = 3.56m!)
  b.addBox(0, 2.30, -1.15, 1.24, 1.22, 2.92, 8, 0.94); // crisp bright metallic/white alloy cargo box
  // Painted accent stripe running along both sides of the cargo box!
  b.addBox(-1.255, 2.18, -1.15, 0.015, 0.24, 2.86, 0, 0.96);
  b.addBox( 1.255, 2.18, -1.15, 0.015, 0.24, 2.86, 0, 0.96);
  // Front-mounted reefer (冷凍機組) unit peeking above cab fairing
  b.addBox(0, 3.22, 1.88, 0.76, 0.28, 0.22, 1, 0.78);
  b.addBox(0, 3.24, 2.00, 0.54, 0.18, 0.04, 8, 0.92);
  // Rear double-door seam + 4 chrome locking rods + upper red marker lamps + rear taillights!
  b.addBox( 0.00, 2.30, -4.09, 0.02, 1.18, 0.02, 1, 0.55);
  for (const rx of [-0.46, -0.18, 0.18, 0.46]) {
    b.addBox(rx, 2.30, -4.10, 0.02, 1.14, 0.02, 8, 0.95);
  }
  // Upper corner clearance lights (iconic at night on Beiyi!) + amber side markers
  b.addBox(-1.14, 3.44, -4.09, 0.08, 0.05, 0.02, 6, 1.0);
  b.addBox( 1.14, 3.44, -4.09, 0.08, 0.05, 0.02, 6, 1.0);
  for (const mz of [-3.4, -1.2, 1.0]) {
    b.addBox(-1.26, 1.14, mz, 0.02, 0.04, 0.08, 7, 1.0);
    b.addBox( 1.26, 1.14, mz, 0.02, 0.04, 0.08, 7, 1.0);
  }
  b.addBox(0, 0.64, -4.08, 1.18, 0.12, 0.06, 1, 0.70); // rear steel underrun bumper
  b.addBox(-0.88, 0.92, -4.10, 0.26, 0.09, 0.03, 6, 1.0);
  b.addBox( 0.88, 0.92, -4.10, 0.26, 0.09, 0.03, 6, 1.0);
  b.addBox( 0.00, 0.90, -4.10, 0.22, 0.09, 0.015, 5, 0.92);

  const wFront = buildWheelMesh(gl, 0.54, 0.30, 0.17, 6, 8);
  const wDual  = buildWheelMesh(gl, 0.54, 0.30, 0.27, 6, 8);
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
