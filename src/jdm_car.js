// High-Precision Sculpted 7-Vehicle Taiwan Fleet (Catmull-Rom subdivided smooth bodywork, zero z-fighting,
// carved wheel-arch wells, smooth radial-normal wheels/lamps/exhausts, bevelled aero/trim — pure WebGL2 code!)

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
    addQuad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], mat, ao, ao, ao, ao);
    addQuad([x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [x0, y0, z0], mat, ao * 0.5, ao * 0.5, ao * 0.5, ao * 0.5);
    addQuad([x0, y0, z1], [x0, y1, z1], [x1, y1, z1], [x1, y0, z1], mat, ao, ao, ao, ao);
    addQuad([x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z0], mat, ao, ao, ao, ao);
    addQuad([x1, y0, z1], [x1, y1, z1], [x1, y1, z0], [x1, y0, z0], mat, ao, ao, ao, ao);
    addQuad([x0, y0, z0], [x0, y1, z0], [x0, y1, z1], [x0, y0, z1], mat, ao, ao, ao, ao);
  }

  // Smooth chamfered bevel box (watertight solid with smooth chamfered side edges + crisp front/rear faces!)
  function addBevelBox(cx, cy, cz, hx, hy, hz, bv, mat, ao = 0.92) {
    const b = Math.min(bv, hx * 0.36, hy * 0.36, hz * 0.36);
    if (b < 0.002) { addBox(cx, cy, cz, hx, hy, hz, mat, ao); return; }
    const ring = (rx, ry, inset) => {
      const ix = Math.max(0.001, rx - inset), iy = Math.max(0.001, ry - inset);
      return [
        [0, cy + ry], [ix, cy + ry], [rx, cy + iy],
        [rx, cy - iy], [ix, cy - ry], [0, cy - ry],
      ];
    };
    const stations = [
      { z: cz - hz,     pts: ring(hx - b, hy - b, b * 0.35) },
      { z: cz - hz + b, pts: ring(hx,     hy,     b) },
      { z: cz + hz - b, pts: ring(hx,     hy,     b) },
      { z: cz + hz,     pts: ring(hx - b, hy - b, b * 0.35) },
    ];
    addLoft(stations, mat, ao * 0.72, ao, { subZ: 1, subP: 1, cx });
    // Watertight front (+Z) and rear (-Z) end-cap faces
    const fx = hx - b, fy = hy - b;
    addQuad([cx - fx, cy - fy, cz + hz], [cx - fx, cy + fy, cz + hz], [cx + fx, cy + fy, cz + hz], [cx + fx, cy - fy, cz + hz], mat, ao, ao, ao, ao);
    addQuad([cx + fx, cy - fy, cz - hz], [cx + fx, cy + fy, cz - hz], [cx - fx, cy + fy, cz - hz], [cx - fx, cy - fy, cz - hz], mat, ao, ao, ao, ao);
  }

  // Catmull-Rom 1D spline helper
  function cr1(p0, p1, p2, p3, t) {
    const t2 = t * t, t3 = t2 * t;
    return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
  }

  // Smooth Catmull-Rom subdivided symmetrical body loft along Z with optional carved wheel-arch recesses!
  // opts: { subZ = 3, subP = 2, cx = 0, arches = [{ z, y, r, depth }] }
  function addLoft(stations, mat, aoBottom = 0.55, aoTop = 1.0, opts = {}) {
    const subZ = opts.subZ ?? 2;
    const subP = opts.subP ?? 2;
    const xOff = opts.cx || 0;
    const arches = opts.arches || null;

    // 1) Subdivide cross-section profile points smoothly (Chaikin corner rounding keeps silhouette exact & smooth!)
    const smoothProfile = (pts) => {
      let cur = pts;
      for (let it = 0; it < subP - 1; it++) {
        const next = [cur[0]];
        for (let i = 0; i < cur.length - 1; i++) {
          const a = cur[i], b = cur[i + 1];
          if (i > 0) next.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25]);
          if (i < cur.length - 2) next.push([a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
        }
        next.push(cur[cur.length - 1]);
        cur = next;
      }
      return cur;
    };
    const profStations = stations.map(s => ({ z: s.z, pts: smoothProfile(s.pts) }));

    // 2) Subdivide stations longitudinally via Catmull-Rom spline for silky curved automotive sheetmetal!
    const dense = [];
    const n0 = profStations.length;
    const np = profStations[0].pts.length;
    for (let s = 0; s < n0 - 1; s++) {
      const s0 = profStations[Math.max(0, s - 1)];
      const s1 = profStations[s];
      const s2 = profStations[s + 1];
      const s3 = profStations[Math.min(n0 - 1, s + 2)];
      const steps = s === n0 - 2 ? subZ : subZ;
      for (let k = 0; k < steps; k++) {
        const t = k / steps;
        const z = s1.z + (s2.z - s1.z) * t;
        const pts = [];
        for (let p = 0; p < np; p++) {
          const x = Math.max(0, cr1(s0.pts[p][0], s1.pts[p][0], s2.pts[p][0], s3.pts[p][0], t));
          const y = cr1(s0.pts[p][1], s1.pts[p][1], s2.pts[p][1], s3.pts[p][1], t);
          pts.push([x, y]);
        }
        dense.push({ z, pts });
      }
    }
    dense.push(profStations[n0 - 1]);

    // 3) Mirror to full symmetrical ring & carve smooth circular wheel-arch recesses (ZERO wheel clipping!)
    const rings = [];
    const ns = dense.length;
    for (let s = 0; s < ns; s++) {
      const z = dense[s].z;
      const pts = dense[s].pts;
      const applyArch = (x, y) => {
        if (!arches || Math.abs(x) < 0.35) return [x, y];
        let ax = Math.abs(x), ay = y;
        for (const ar of arches) {
          const dz = z - ar.z;
          const dy = ay - ar.y;
          const dist = Math.hypot(dz, dy);
          if (dist < ar.r * 1.15 && ay < ar.y + ar.r * 0.98) {
            const k = Math.max(0, 1 - dist / (ar.r * 1.12));
            const sK = k * k * (3 - 2 * k);
            ax = Math.max(0.25, ax - (ar.depth || 0.24) * sK);
          }
        }
        return [Math.sign(x) * ax, ay];
      };
      const ring = [];
      for (let i = np - 1; i >= 1; i--) {
        const [px, py] = applyArch(-pts[i][0], pts[i][1]);
        ring.push([px + xOff, py, z]);
      }
      for (let i = 0; i < np; i++) {
        const [px, py] = applyArch(pts[i][0], pts[i][1]);
        ring.push([px + xOff, py, z]);
      }
      rings.push(ring);
    }

    const nr = rings[0].length;
    const base = vcount;
    const vpos = [], vnrm = [], vao = [];
    for (let s = 0; s < ns; s++) {
      for (let r = 0; r < nr; r++) {
        const pt = rings[s][r];
        vpos.push(pt);
        vnrm.push([0, 0, 0]);
        let ao = aoBottom + (aoTop - aoBottom) * Math.min(1, Math.max(0, (pt[1] - 0.22) / 0.85));
        // Darken AO inside carved wheel-arch recesses for rich grounded depth!
        if (arches && Math.abs(pt[0] - xOff) > 0.35) {
          for (const ar of arches) {
            const dist = Math.hypot(pt[2] - ar.z, pt[1] - ar.y);
            if (dist < ar.r * 1.05) ao *= 0.42 + 0.58 * (dist / (ar.r * 1.05));
          }
        }
        vao.push(ao);
      }
    }
    const tris = [];
    for (let s = 0; s < ns - 1; s++) {
      for (let r = 0; r < nr - 1; r++) {
        const a = s * nr + r, b = a + 1, c = (s + 1) * nr + r + 1, d = (s + 1) * nr + r;
        tris.push([a, d, c], [a, c, b]);
      }
    }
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

  // Smooth radial-normal X-axis cylinder / tire / rim barrel (NO flat faceted polygon shading!)
  function addCylinderX(cx, cy, cz, r0, r1, halfW, segs, mat, ao = 0.85, roundShoulder = false) {
    // 1) Smooth radial barrel (optionally with rounded tire shoulder profile!)
    const ringProfile = roundShoulder
      ? [
          [-halfW, r0 * 0.94, -0.55, 0.83],
          [-halfW * 0.84, r0, -0.18, 0.98],
          [ 0, r0 * 1.012, 0.0, 1.0],
          [ halfW * 0.84, r0,  0.18, 0.98],
          [ halfW, r0 * 0.94,  0.55, 0.83],
        ]
      : [
          [-halfW, r0, 0, 1],
          [ halfW, r0, 0, 1],
        ];
    const nr = ringProfile.length;
    const base = vcount;
    for (let ri = 0; ri < nr; ri++) {
      const [ox, rad, nxP, nrP] = ringProfile[ri];
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const c = Math.cos(a), s = Math.sin(a);
        pos.push(cx + ox, cy + s * rad, cz + c * rad);
        nrm.push(nxP, s * nrP, c * nrP);
        matAo.push(mat, ao);
        vcount++;
      }
    }
    const stride = segs + 1;
    for (let ri = 0; ri < nr - 1; ri++) {
      for (let i = 0; i < segs; i++) {
        const a = base + ri * stride + i;
        const b = a + stride;
        const c = b + 1;
        const d = a + 1;
        idx.push(a, b, c, a, c, d);
      }
    }
    // 2) Sidewall caps (+X and -X)
    const rSide = roundShoulder ? r0 * 0.94 : r0;
    if (r1 < rSide) {
      for (const sgn of [1, -1]) {
        const xCap = cx + sgn * halfW;
        const capBase = vcount;
        for (let i = 0; i <= segs; i++) {
          const a = (i / segs) * Math.PI * 2;
          const c = Math.cos(a), s = Math.sin(a);
          pos.push(xCap, cy + s * r1, cz + c * r1);
          nrm.push(sgn, 0, 0);
          matAo.push(mat, ao * 0.86);
          vcount++;
          pos.push(xCap, cy + s * rSide, cz + c * rSide);
          nrm.push(sgn * 0.94, s * 0.34, c * 0.34);
          matAo.push(mat, ao);
          vcount++;
        }
        for (let i = 0; i < segs; i++) {
          const a0 = capBase + i * 2, b0 = a0 + 1, a1 = a0 + 2, b1 = a0 + 3;
          if (sgn > 0) idx.push(a0, b0, b1, a0, b1, a1);
          else         idx.push(a0, b1, b0, a0, a1, b1);
        }
      }
    }
  }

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

  // Smooth radial-normal Z-axis cylinder / ring (round headlights, spare tires, exhaust cannons, diesel tanks!)
  function addCylinderZ(cx, cy, cz, r0, r1, halfL, segs, mat, ao = 0.88) {
    const base = vcount;
    for (const oz of [-halfL, halfL]) {
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const c = Math.cos(a), s = Math.sin(a);
        pos.push(cx + c * r0, cy + s * r0, cz + oz);
        nrm.push(c, s, 0);
        matAo.push(mat, ao);
        vcount++;
      }
    }
    const stride = segs + 1;
    for (let i = 0; i < segs; i++) {
      const a = base + i, b = a + stride, c = b + 1, d = a + 1;
      idx.push(a, b, c, a, c, d);
    }
    if (r1 < r0) {
      for (const sgn of [1, -1]) {
        const zCap = cz + sgn * halfL;
        const capBase = vcount;
        for (let i = 0; i <= segs; i++) {
          const a = (i / segs) * Math.PI * 2;
          const c = Math.cos(a), s = Math.sin(a);
          pos.push(cx + c * r1, cy + s * r1, zCap);
          nrm.push(0, 0, sgn);
          matAo.push(mat, ao * 0.88);
          vcount++;
          pos.push(cx + c * r0, cy + s * r0, zCap);
          nrm.push(c * 0.25, s * 0.25, sgn * 0.96);
          matAo.push(mat, ao);
          vcount++;
        }
        for (let i = 0; i < segs; i++) {
          const a0 = capBase + i * 2, b0 = a0 + 1, a1 = a0 + 2, b1 = a0 + 3;
          if (sgn > 0) idx.push(a0, b0, b1, a0, b1, a1);
          else         idx.push(a0, b1, b0, a0, a1, b1);
        }
      }
    }
  }

  return {
    addQuad, addBox, addBevelBox, addBoxRotX, addEllipsoid, addLoft, addCylinderX, addCylinderZ, addTube,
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

// High-precision 32-segment rounded-shoulder wheel with 3D concave spokes, brake rotor, red/gold caliper & lug nuts!
function buildWheelMesh(gl, rOuter, rRim, halfW, spokes = 6, rimMat = 4, caliperMat = 6) {
  const w = makeBuilder();
  // Smooth rounded-shoulder tire profile (32 segments)
  w.addCylinderX(0, 0, 0, rOuter, rRim, halfW, 32, 3, 0.86, true);
  // Deep-dish stepped alloy barrel & outer lip
  w.addCylinderX(0, 0, 0, rRim + 0.004, rRim * 0.86, halfW * 0.92, 32, rimMat, 0.96);
  w.addCylinderX(0, 0, 0, rRim * 0.86, rRim * 0.78, halfW * 0.74, 28, rimMat, 0.82);
  // Cross-drilled brake rotor disc & caliper visible inside wheel spokes!
  w.addCylinderX(0, 0, 0, rRim * 0.74, rRim * 0.24, halfW * 0.36, 24, 9, 0.88);
  w.addBevelBox(0, rRim * 0.44, rRim * 0.44, halfW * 0.42, rRim * 0.22, rRim * 0.14, 0.015, caliperMat, 0.92);
  // Sculpted 3D concave spokes (true volumetric tubes instead of flat paper quads!)
  const spR = Math.max(0.012, rRim * 0.085);
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2;
    const c = Math.cos(a), s = Math.sin(a);
    const y0 = s * rRim * 0.20, z0 = c * rRim * 0.20;
    const y1 = s * rRim * 0.87, z1 = c * rRim * 0.87;
    w.addTube([ halfW * 0.62, y0, z0], [ halfW * 0.86, y1, z1], spR * 1.15, spR * 0.92, 6, rimMat, 0.98);
    w.addTube([-halfW * 0.62, y0, z0], [-halfW * 0.86, y1, z1], spR * 1.15, spR * 0.92, 6, rimMat, 0.98);
  }
  // Center hub & 5 chrome lug nuts
  w.addCylinderX(0, 0, 0, rRim * 0.26, 0.0, halfW * 0.68, 18, rimMat, 0.96);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    w.addCylinderX(0, Math.sin(a) * rRim * 0.16, Math.cos(a) * rRim * 0.16, rRim * 0.04, 0.0, halfW * 0.74, 8, 8, 0.98);
  }
  return uploadMesh(gl, w.build());
}

// Smooth 28-segment Split Dual Rear Commercial Truck Tire Pair (visible gap between inner & outer tires!)
function buildDualWheelMesh(gl, rOuter, rRim, totalHalfW, rimMat = 8) {
  const w = makeBuilder();
  const singleHW = totalHalfW * 0.44;
  const off = totalHalfW * 0.54;
  for (const cx of [-off, off]) {
    w.addCylinderX(cx, 0, 0, rOuter, rRim, singleHW, 28, 3, 0.85, true);
    w.addCylinderX(cx, 0, 0, rRim + 0.004, rRim * 0.70, singleHW * 0.88, 24, rimMat, 0.94);
  }
  w.addCylinderX(0, 0, 0, rRim * 0.62, 0.0, totalHalfW * 0.88, 16, 1, 0.48);
  w.addCylinderX(0, 0, 0, rRim * 0.30, 0.0, totalHalfW * 0.96, 16, rimMat, 0.98);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    w.addCylinderX(0, Math.sin(a) * rRim * 0.46, Math.cos(a) * rRim * 0.46, rRim * 0.045, 0.0, totalHalfW * 0.94, 8, 8, 0.96);
  }
  return uploadMesh(gl, w.build());
}

// ===== 1) JDM SPORTS COUPE (Toyota GR86 / RX-7 Widebody: Catmull-Rom 曲面 + 實體輪拱凹槽 + 無破圖雙層座艙!) =====
export function createJdmCarMesh(gl) {
  const b = makeBuilder();
  const arches = [
    { z:  1.36, y: 0.33, r: 0.375, depth: 0.25 },
    { z: -1.34, y: 0.33, r: 0.385, depth: 0.27 },
  ];

  // 1) High-precision 11-station x 6-point sculpted widebody GR86 shell (subdivided via Catmull-Rom to 30+ smooth rings!)
  const bodyStations = [
    { z: -2.20, pts: [[0.0, 0.80], [0.58, 0.79], [0.76, 0.74], [0.83, 0.56], [0.80, 0.32], [0.68, 0.24]] },
    { z: -2.02, pts: [[0.0, 0.88], [0.66, 0.87], [0.84, 0.81], [0.92, 0.62], [0.88, 0.28], [0.76, 0.22]] },
    { z: -1.68, pts: [[0.0, 0.90], [0.70, 0.89], [0.88, 0.84], [0.97, 0.66], [0.93, 0.26], [0.82, 0.21]] },
    { z: -1.34, pts: [[0.0, 0.91], [0.72, 0.90], [0.90, 0.85], [0.99, 0.67], [0.94, 0.25], [0.83, 0.21]] }, // muscular rear haunches!
    { z: -0.78, pts: [[0.0, 0.87], [0.66, 0.86], [0.84, 0.82], [0.93, 0.62], [0.89, 0.23], [0.80, 0.20]] }, // pinched coke-bottle waist
    { z:  0.00, pts: [[0.0, 0.85], [0.66, 0.84], [0.83, 0.80], [0.92, 0.60], [0.88, 0.23], [0.80, 0.20]] },
    { z:  0.76, pts: [[0.0, 0.84], [0.66, 0.83], [0.85, 0.79], [0.94, 0.59], [0.90, 0.23], [0.81, 0.20]] },
    { z:  1.36, pts: [[0.0, 0.78], [0.64, 0.77], [0.86, 0.74], [0.97, 0.57], [0.92, 0.24], [0.82, 0.20]] }, // flared front fenders!
    { z:  1.84, pts: [[0.0, 0.70], [0.60, 0.69], [0.79, 0.65], [0.90, 0.49], [0.86, 0.23], [0.76, 0.20]] },
    { z:  2.14, pts: [[0.0, 0.60], [0.52, 0.59], [0.69, 0.54], [0.79, 0.41], [0.77, 0.23], [0.68, 0.20]] },
    { z:  2.26, pts: [[0.0, 0.52], [0.44, 0.51], [0.58, 0.46], [0.68, 0.36], [0.66, 0.24], [0.56, 0.21]] }, // sleek GR86 nose tip
  ];
  b.addLoft(bodyStations, 0, 0.62, 1.0, { subZ: 3, subP: 2, arches });

  // Watertight nose & tail body end-caps + cleanly recessed dark front intercooler mouth & rear tail fascia (zero z-fighting!)
  b.addQuad([-0.66, 0.24, 2.255], [0.66, 0.24, 2.255], [0.68, 0.36, 2.255], [-0.68, 0.36, 2.255], 1, 0.48, 0.48, 0.62, 0.62);
  b.addQuad([-0.68, 0.36, 2.255], [0.68, 0.36, 2.255], [0.58, 0.46, 2.255], [-0.58, 0.46, 2.255], 0, 0.85, 0.85, 0.94, 0.94);
  b.addQuad([-0.58, 0.46, 2.255], [0.58, 0.46, 2.255], [0.44, 0.51, 2.255], [-0.44, 0.51, 2.255], 0, 0.92, 0.92, 0.96, 0.96);
  b.addQuad([ 0.80, 0.32, -2.195], [-0.80, 0.32, -2.195], [-0.83, 0.56, -2.195], [ 0.83, 0.56, -2.195], 1, 0.50, 0.50, 0.68, 0.68);
  b.addQuad([ 0.83, 0.56, -2.195], [-0.83, 0.56, -2.195], [-0.76, 0.74, -2.195], [ 0.76, 0.74, -2.195], 0, 0.86, 0.86, 0.95, 0.95);
  b.addQuad([ 0.76, 0.74, -2.195], [-0.76, 0.74, -2.195], [-0.58, 0.79, -2.195], [ 0.58, 0.79, -2.195], 0, 0.92, 0.92, 0.96, 0.96);
  b.addBevelBox(0, 0.31,  2.265, 0.46, 0.085, 0.025, 0.010, 1, 0.45);
  b.addBevelBox(0, 0.31,  2.285, 0.38, 0.062, 0.012, 0.006, 8, 0.76); // visible aluminum intercooler core inside bumper!
  b.addBevelBox(0, 0.54, -2.212, 0.76, 0.14, 0.022, 0.010, 1, 0.52);  // rear dark tail fascia panel
  // Flat aerodynamic undertray & dark inner wheel wells (deep inside arch cutouts so zero clipping!)
  b.addBox(0, 0.19, 0.0, 0.76, 0.035, 2.02, 1, 0.32);
  for (const wz of [1.36, -1.34]) {
    b.addCylinderX(-0.68, 0.33, wz, 0.355, 0.0, 0.06, 20, 1, 0.25);
    b.addCylinderX( 0.68, 0.33, wz, 0.355, 0.0, 0.06, 20, 1, 0.25);
  }

  // 2) Fastback Tinted Glass Greenhouse (separated cleanly below painted roof cap — ZERO z-fighting!)
  const glassStations = [
    { z: -1.72, pts: [[0.0, 0.895], [0.52, 0.885], [0.68, 0.86], [0.76, 0.83]] },
    { z: -1.04, pts: [[0.0, 1.195], [0.46, 1.185], [0.60, 1.15], [0.76, 0.845]] },
    { z: -0.02, pts: [[0.0, 1.225], [0.48, 1.215], [0.62, 1.17], [0.78, 0.835]] },
    { z:  0.88, pts: [[0.0, 0.845], [0.54, 0.840], [0.69, 0.825], [0.78, 0.805]] },
  ];
  b.addLoft(glassStations, 2, 0.84, 1.0, { subZ: 3, subP: 2 });

  // Painted Double-Bubble Roof Cap cleanly raised +0.022m above glass (zero coplanar overlap!) + A/C Pillars!
  const roofStations = [
    { z: -1.06, pts: [[0.0, 1.220], [0.42, 1.212], [0.57, 1.180]] },
    { z: -0.50, pts: [[0.0, 1.258], [0.45, 1.252], [0.60, 1.215]] },
    { z:  0.02, pts: [[0.0, 1.248], [0.44, 1.240], [0.58, 1.202]] },
  ];
  b.addLoft(roofStations, 0, 0.94, 1.0, { subZ: 3, subP: 2 });
  for (const s of [-1, 1]) {
    b.addTube([s * 0.76, 0.82, 0.82],  [s * 0.58, 1.20,  0.00], 0.026, 0.024, 8, 0, 0.94); // sleek painted A-pillar
    b.addTube([s * 0.76, 0.85, -1.56], [s * 0.57, 1.18, -1.02], 0.036, 0.032, 8, 0, 0.94); // muscular fastback C-pillar
    b.addTube([s * 0.73, 0.84, -0.34], [s * 0.62, 1.19, -0.36], 0.020, 0.020, 6, 1, 0.75); // black B-pillar trim
  }

  // 3) Carbon Aero Kit: Bevelled Front Splitter, Side Skirts, Rear Diffuser & Louvered Hood Extractor
  b.addBevelBox(0, 0.185, 2.08, 0.76, 0.024, 0.20, 0.010, 1, 0.58);
  b.addBevelBox(-0.91, 0.205, 0.0, 0.055, 0.034, 1.02, 0.012, 1, 0.58);
  b.addBevelBox( 0.91, 0.205, 0.0, 0.055, 0.034, 1.02, 0.012, 1, 0.58);
  b.addBevelBox(0, 0.23, -2.14, 0.76, 0.068, 0.14, 0.015, 1, 0.48);
  for (let fx = -0.45; fx <= 0.46; fx += 0.225) {
    b.addBox(fx, 0.22, -2.19, 0.016, 0.075, 0.11, 1, 0.52);
  }
  // Louvered hood vent raised cleanly proud of sloped hood curve (zero z-fighting!)
  b.addBoxRotX(0, 0.805, 1.24, 0.34, 0.018, 0.22, 0.14, 1, 0.62);

  // 4) Iconic Swan-Neck GT Wing + Sculpted GR86 Ducktail Lip + Aerodynamic Mirrors
  b.addBoxRotX(0, 1.175, -2.06, 0.88, 0.018, 0.165, -0.09, 1, 0.95);
  b.addBevelBox(-0.885, 1.165, -2.06, 0.016, 0.125, 0.21, 0.006, 0, 0.96);
  b.addBevelBox( 0.885, 1.165, -2.06, 0.016, 0.125, 0.21, 0.006, 0, 0.96);
  b.addBoxRotX(-0.46, 0.99, -2.00, 0.018, 0.185, 0.075, 0.22, 1, 0.85);
  b.addBoxRotX( 0.46, 0.99, -2.00, 0.018, 0.185, 0.075, 0.22, 1, 0.85);
  b.addBoxRotX(0, 0.885, -2.14, 0.71, 0.032, 0.08, 0.42, 0, 0.97);
  for (const s of [-1, 1]) {
    b.addTube([s * 0.80, 0.84, 0.54], [s * 0.92, 0.90, 0.50], 0.018, 0.014, 8, 1, 0.78);
    b.addEllipsoid(s * 0.95, 0.91, 0.50, 0.088, 0.052, 0.082, 12, 8, 0, 0.82, 0.98);
  }

  // 5) Detailed Recessed Lighting: Projector HID Headlamps (mat 5), Yellow Fogs (mat 7), GR86 C-Bar LED Taillights (mat 6)
  for (const s of [-1, 1]) {
    b.addBevelBox(s * 0.50, 0.485, 2.11, 0.155, 0.038, 0.055, 0.010, 1, 0.45); // flush recessed dark headlamp bezel
    b.addBevelBox(s * 0.50, 0.488, 2.145, 0.140, 0.030, 0.032, 0.008, 5, 1.0); // HID lens + DRL bar
    b.addCylinderZ(s * 0.51, 0.488, 2.155, 0.028, 0.0, 0.012, 16, 5, 1.0); // projector optic core
    b.addBevelBox(s * 0.50, 0.30, 2.20, 0.110, 0.034, 0.028, 0.008, 7, 1.0); // JDM yellow fogs
    // GR86 C-shaped LED tail clusters cleanly proud of rear fascia
    b.addBevelBox(s * 0.62, 0.62, -2.225, 0.155, 0.060, 0.022, 0.008, 6, 1.0);
    b.addBevelBox(s * 0.34, 0.62, -2.225, 0.090, 0.048, 0.022, 0.008, 6, 1.0);
  }
  b.addBevelBox(0.00, 0.875, -1.66, 0.24, 0.020, 0.018, 0.005, 6, 1.0);

  // 6) Smooth 20-seg Dual Burnt-Titanium Exhaust Cannons + Taiwan License Plate
  for (const ex of [-0.52, 0.52]) {
    b.addCylinderZ(ex, 0.25, -2.24, 0.062, 0.048, 0.11, 20, 8, 0.96);
    b.addCylinderZ(ex, 0.25, -2.23, 0.048, 0.0,  0.09, 16, 1, 0.22);
  }
  b.addBevelBox(0.00, 0.44, -2.235, 0.18, 0.072, 0.014, 0.004, 5, 0.92);

  const wMesh = buildWheelMesh(gl, 0.33, 0.225, 0.135, 6, 4, 6);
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

// ===== 2) 1000cc SUPERBIKE (Yamaha YZF-R1: Catmull-Rom 流線整流罩 + 雙碟卡鉗 + 圓潤流線騎士!) =====
function createSuperbikeMesh(gl) {
  const b = makeBuilder();
  const fairing = [
    { z: -0.98, pts: [[0.0, 0.98], [0.06, 0.97], [0.10, 0.93], [0.09, 0.86]] },
    { z: -0.58, pts: [[0.0, 0.88], [0.10, 0.87], [0.15, 0.82], [0.14, 0.72]] },
    { z: -0.05, pts: [[0.0, 0.78], [0.12, 0.77], [0.17, 0.68], [0.16, 0.46]] },
    { z:  0.34, pts: [[0.0, 0.97], [0.16, 0.94], [0.23, 0.78], [0.21, 0.35]] },
    { z:  0.76, pts: [[0.0, 0.98], [0.17, 0.94], [0.24, 0.76], [0.18, 0.37]] },
    { z:  1.07, pts: [[0.0, 0.84], [0.10, 0.82], [0.14, 0.74], [0.09, 0.60]] },
  ];
  b.addLoft(fairing, 0, 0.66, 1.0, { subZ: 3, subP: 2 });

  const screenLoft = [
    { z: 0.49, pts: [[0.0, 1.155], [0.11, 1.12], [0.17, 1.00]] },
    { z: 0.68, pts: [[0.0, 1.135], [0.13, 1.07], [0.19, 0.95]] },
    { z: 0.86, pts: [[0.0, 1.015], [0.12, 0.96], [0.16, 0.89]] },
    { z: 1.01, pts: [[0.0, 0.880], [0.08, 0.85], [0.10, 0.83]] },
  ];
  b.addLoft(screenLoft, 2, 0.86, 1.0, { subZ: 3, subP: 2 });

  // Twin aggressive R1 LED DRL eyes + projector pods + M1 ram-air intake
  for (const s of [-1, 1]) {
    b.addBevelBox(s * 0.10, 0.775, 1.02, 0.056, 0.020, 0.028, 0.006, 5, 1.0);
    b.addCylinderZ(s * 0.085, 0.725, 1.02, 0.024, 0.0, 0.020, 12, 5, 1.0);
    // Double-plane MotoGP aero winglets
    b.addBevelBox(s * 0.27, 0.70, 0.74, 0.062, 0.012, 0.10, 0.005, 1, 0.88);
    b.addBevelBox(s * 0.315, 0.68, 0.73, 0.012, 0.036, 0.09, 0.004, 0, 0.92);
  }
  b.addBevelBox(0.00, 0.745, 1.04, 0.046, 0.034, 0.022, 0.008, 1, 0.42);

  // Twin-spar Deltabox frame, sculpted engine crankcase & clutch cover
  b.addBevelBox(0, 0.48, 0.14, 0.155, 0.195, 0.35, 0.035, 1, 0.62);
  b.addCylinderX(0, 0.43, 0.08, 0.10, 0.0, 0.185, 18, 8, 0.78);
  for (const s of [-1, 1]) {
    b.addTube([s * 0.17, 0.74, 0.50], [s * 0.16, 0.54, -0.18], 0.028, 0.036, 10, 8, 0.90);
    // Gold USD Öhlins front forks + dual front discs + radial Brembo calipers
    b.addTube([s * 0.115, 0.88, 0.54], [s * 0.115, 0.31, 0.74], 0.025, 0.020, 12, 4, 0.96);
    b.addCylinderX(s * 0.082, 0.305, 0.74, 0.165, 0.08, 0.008, 24, 9, 0.90);
    b.addBevelBox(s * 0.092, 0.28, 0.62, 0.025, 0.055, 0.040, 0.008, 4, 0.95); // gold Brembo caliper!
    b.addTube([s * 0.12, 0.86, 0.50], [s * 0.35, 0.83, 0.44], 0.016, 0.017, 10, 1, 0.85);
    b.addTube([s * 0.22, 0.92, 0.74], [s * 0.32, 1.02, 0.72], 0.008, 0.007, 8, 1, 0.82);
    b.addEllipsoid(s * 0.34, 1.03, 0.72, 0.056, 0.026, 0.034, 10, 8, 1, 0.80, 0.95);
  }
  b.addBevelBox(0, 0.61, 0.75, 0.084, 0.020, 0.18, 0.008, 0, 0.92);

  // Rear swingarm + tapered titanium Akrapovič megaphone + LED tail + Taiwan Red plate
  b.addBoxRotX(-0.14, 0.36, -0.44, 0.024, 0.045, 0.34, 0.10, 8, 0.88);
  b.addBoxRotX( 0.14, 0.36, -0.44, 0.024, 0.045, 0.34, 0.10, 8, 0.88);
  b.addTube([0.19, 0.36, -0.24], [0.22, 0.58, -0.78], 0.034, 0.054, 16, 8, 0.96);
  b.addTube([0.22, 0.58, -0.78], [0.225, 0.60, -0.82], 0.052, 0.036, 14, 1, 0.45);
  b.addBevelBox(0, 0.92, -0.98, 0.085, 0.024, 0.020, 0.006, 6, 1.0);
  b.addBevelBox(0, 0.68, -0.99, 0.095, 0.064, 0.012, 0.004, 6, 0.92);

  // Smooth high-segment tucked MotoGP rider
  b.addEllipsoid(0, 0.86, -0.22, 0.165, 0.095, 0.19, 14, 10, 1, 0.72, 0.90);
  b.addTube([0, 0.90, -0.18], [0, 1.16, 0.16], 0.155, 0.175, 14, 1, 0.84);
  b.addEllipsoid(0, 1.15, -0.02, 0.115, 0.075, 0.22, 12, 10, 0, 0.82, 0.98);
  for (const s of [-1, 1]) {
    b.addEllipsoid(s * 0.18, 1.13, 0.14, 0.076, 0.068, 0.078, 10, 8, 0, 0.82, 0.96);
    b.addTube([s * 0.19, 1.12, 0.14], [s * 0.26, 0.98, 0.28], 0.052, 0.044, 10, 1, 0.84);
    b.addTube([s * 0.26, 0.98, 0.28], [s * 0.29, 0.84, 0.44], 0.042, 0.036, 10, 1, 0.84);
    b.addTube([s * 0.15, 0.82, -0.18], [s * 0.23, 0.62, 0.08], 0.074, 0.060, 10, 1, 0.78);
    b.addEllipsoid(s * 0.245, 0.61, 0.09, 0.035, 0.048, 0.055, 10, 8, 0, 0.88, 0.98);
    b.addTube([s * 0.23, 0.62, 0.08], [s * 0.18, 0.42, -0.18], 0.056, 0.046, 10, 1, 0.74);
  }
  b.addEllipsoid(0, 1.24, 0.30, 0.135, 0.145, 0.165, 16, 12, 0, 0.82, 1.0);
  b.addEllipsoid(0, 1.24, 0.39, 0.108, 0.052, 0.080, 14, 8, 2, 0.88, 1.0);

  const wFront = buildWheelMesh(gl, 0.305, 0.215, 0.068, 5, 4, 4);
  const wRear  = buildWheelMesh(gl, 0.315, 0.215, 0.105, 5, 4, 4);
  return {
    body: uploadMesh(gl, b.build()),
    wheel: wRear,
    wheels: [
      { piv: [0, 0.305,  0.74], front: true,  mesh: wFront },
      { piv: [0, 0.315, -0.72], front: false, mesh: wRear  },
    ],
  };
}

// ===== 3) 150cc TAIWAN SPORT SCOOTER (SYM DRGBT 158: Catmull-Rom 龍頭整流罩 + 立體高低坐墊 + CVT 傳動蓋!) =====
function createScooterMesh(gl) {
  const b = makeBuilder();
  const frontApron = [
    { z: 0.38, pts: [[0.0, 0.88], [0.16, 0.86], [0.23, 0.78], [0.24, 0.42]] },
    { z: 0.56, pts: [[0.0, 0.82], [0.15, 0.79], [0.21, 0.70], [0.20, 0.40]] },
    { z: 0.70, pts: [[0.0, 0.68], [0.11, 0.66], [0.15, 0.58], [0.14, 0.44]] },
    { z: 0.79, pts: [[0.0, 0.58], [0.04, 0.57], [0.06, 0.53], [0.05, 0.48]] },
  ];
  b.addLoft(frontApron, 0, 0.68, 1.0, { subZ: 3, subP: 2 });

  for (const s of [-1, 1]) {
    b.addBevelBox(s * 0.08, 0.65, 0.745, 0.062, 0.022, 0.026, 0.006, 5, 1.0);
    b.addBevelBox(s * 0.18, 0.69, 0.655, 0.040, 0.028, 0.022, 0.006, 7, 1.0);
    b.addBevelBox(s * 0.25, 0.62, 0.58, 0.045, 0.014, 0.08, 0.005, 1, 0.85);
    b.addTube([s * 0.18, 1.00, 0.44], [s * 0.26, 1.14, 0.44], 0.007, 0.007, 8, 8, 0.92);
    b.addBevelBox(s * 0.27, 1.15, 0.44, 0.062, 0.036, 0.018, 0.008, 1, 0.88);
    b.addTube([s * 0.08, 0.62, 0.54], [s * 0.08, 0.22, 0.65], 0.020, 0.018, 10, 8, 0.90);
    b.addTube([s * 0.15, 0.56, -0.52], [s * 0.15, 0.28, -0.62], 0.026, 0.024, 10, 7, 0.95);
  }
  b.addBevelBox(0, 0.98, 0.44, 0.18, 0.058, 0.082, 0.020, 0, 0.95);
  b.addTube([-0.34, 0.97, 0.40], [0.34, 0.97, 0.40], 0.016, 0.016, 10, 1, 0.84);
  b.addBoxRotX(0, 0.42, 0.62, 0.08, 0.02, 0.15, 0.15, 0, 0.90);
  b.addCylinderX(-0.07, 0.22, 0.65, 0.11, 0.05, 0.007, 20, 9, 0.88);

  b.addBevelBox(0, 0.26, 0.14, 0.22, 0.044, 0.34, 0.016, 1, 0.68);
  const rearBody = [
    { z: -0.86, pts: [[0.0, 0.76], [0.10, 0.75], [0.14, 0.68], [0.11, 0.52]] },
    { z: -0.45, pts: [[0.0, 0.74], [0.17, 0.72], [0.24, 0.62], [0.21, 0.36]] },
    { z: -0.05, pts: [[0.0, 0.70], [0.16, 0.68], [0.22, 0.58], [0.19, 0.30]] },
  ];
  b.addLoft(rearBody, 0, 0.68, 1.0, { subZ: 3, subP: 2 });
  b.addBevelBox(0, 0.765, -0.26, 0.168, 0.056, 0.22, 0.022, 1, 0.72);
  b.addBevelBox(0, 0.815, -0.56, 0.158, 0.056, 0.20, 0.022, 1, 0.76);
  b.addTube([-0.15, 0.84, -0.78], [0.15, 0.84, -0.78], 0.016, 0.016, 8, 1, 0.84);
  // Left CVT transmission crankcase + right upswept cylindrical exhaust + silver heat guard
  b.addBevelBox(-0.16, 0.30, -0.46, 0.045, 0.085, 0.24, 0.022, 1, 0.68);
  b.addBevelBox(0, 0.68, -0.87, 0.12, 0.040, 0.020, 0.008, 6, 1.0);
  b.addBevelBox(0, 0.48, -0.88, 0.10, 0.060, 0.012, 0.004, 5, 0.94);
  b.addTube([0.19, 0.28, -0.32], [0.21, 0.42, -0.74], 0.042, 0.052, 14, 1, 0.78);
  b.addTube([0.235, 0.31, -0.38], [0.245, 0.40, -0.68], 0.026, 0.026, 10, 8, 0.92);

  // Smooth upright Taiwan scooter rider
  b.addEllipsoid(0, 0.86, -0.26, 0.16, 0.085, 0.16, 14, 10, 1, 0.72, 0.88);
  b.addTube([0, 0.90, -0.24], [0, 1.32, -0.18], 0.155, 0.165, 14, 1, 0.84);
  for (const s of [-1, 1]) {
    b.addTube([s * 0.18, 1.28, -0.16], [s * 0.25, 1.12, 0.08], 0.048, 0.042, 10, 1, 0.82);
    b.addTube([s * 0.25, 1.12, 0.08], [s * 0.28, 0.98, 0.38], 0.040, 0.035, 10, 1, 0.82);
    b.addTube([s * 0.14, 0.80, -0.20], [s * 0.15, 0.68, 0.12], 0.068, 0.056, 10, 1, 0.76);
    b.addTube([s * 0.15, 0.68, 0.12], [s * 0.14, 0.32, 0.14], 0.054, 0.046, 10, 1, 0.72);
  }
  b.addEllipsoid(0, 1.50, -0.14, 0.135, 0.145, 0.155, 16, 12, 0, 0.85, 1.0);
  b.addEllipsoid(0, 1.49, -0.04, 0.102, 0.050, 0.075, 12, 8, 2, 0.88, 1.0);

  const wScoot = buildWheelMesh(gl, 0.22, 0.145, 0.062, 5, 8, 6);
  return {
    body: uploadMesh(gl, b.build()),
    wheel: wScoot,
    wheels: [
      { piv: [0, 0.22,  0.65], front: true,  mesh: wScoot },
      { piv: [0, 0.22, -0.62], front: false, mesh: wScoot },
    ],
  };
}

// ===== 4) 4x4 OFF-ROAD SUV (Suzuki Jimny JB74: 實體輪拱凹槽 + 圓角車身 + 5孔水箱罩 + 平滑圓燈/備胎!) =====
function createSuvMesh(gl) {
  const b = makeBuilder();
  const arches = [
    { z:  1.34, y: 0.42, r: 0.48, depth: 0.24 },
    { z: -1.32, y: 0.42, r: 0.48, depth: 0.24 },
  ];
  const suvBody = [
    { z: -2.08, pts: [[0.0, 1.20], [0.85, 1.19], [0.94, 1.06], [0.94, 0.50]] },
    { z: -1.32, pts: [[0.0, 1.21], [0.86, 1.20], [0.95, 1.06], [0.95, 0.48]] },
    { z:  0.80, pts: [[0.0, 1.22], [0.86, 1.20], [0.95, 1.06], [0.95, 0.48]] },
    { z:  1.34, pts: [[0.0, 1.20], [0.85, 1.18], [0.94, 1.04], [0.94, 0.48]] },
    { z:  1.94, pts: [[0.0, 1.18], [0.84, 1.16], [0.92, 1.02], [0.92, 0.49]] },
    { z:  2.09, pts: [[0.0, 1.13], [0.80, 1.11], [0.88, 0.98], [0.88, 0.50]] },
  ];
  b.addLoft(suvBody, 0, 0.65, 1.0, { subZ: 2, subP: 2, arches });
  // Front & rear lower closures inset cleanly to avoid z-fighting
  b.addBevelBox(0, 0.84,  2.06, 0.86, 0.28, 0.035, 0.015, 0, 0.88);
  b.addBevelBox(0, 0.84, -2.06, 0.88, 0.30, 0.035, 0.015, 0, 0.88);
  b.addBox(0, 0.46, 0.0, 0.72, 0.05, 1.92, 1, 0.38);

  // Upright boxy cabin greenhouse (clearly separated below bevelled roof — zero z-fighting!)
  b.addBox(0, 1.48, -0.34, 0.82, 0.27, 1.38, 2, 0.94);
  b.addBevelBox(0, 1.795, -0.34, 0.88, 0.048, 1.48, 0.024, 0, 0.98);
  for (const s of [-1, 1]) {
    b.addBoxRotX(s * 0.84, 1.48,  1.00, 0.042, 0.30, 0.052, -0.22, 0, 0.94);
    b.addBox(    s * 0.84, 1.48,  0.14, 0.042, 0.29, 0.062, 0, 0.94);
    b.addBox(    s * 0.84, 1.48, -0.78, 0.042, 0.29, 0.072, 0, 0.94);
    b.addBox(    s * 0.84, 1.48, -1.71, 0.052, 0.29, 0.082, 0, 0.94);
  }

  // Iconic Jimny JB74 Black 5-Slot Grille + Smooth 24-seg Round Headlamps
  b.addBevelBox(0, 0.96, 2.10, 0.82, 0.14, 0.028, 0.010, 1, 0.52);
  for (let i = -2; i <= 2; i++) {
    b.addBevelBox(i * 0.14, 0.96, 2.125, 0.036, 0.098, 0.018, 0.006, 8, 0.84);
  }
  for (const hx of [-0.66, 0.66]) {
    b.addCylinderZ(hx, 0.96, 2.115, 0.118, 0.094, 0.030, 24, 1, 0.72);
    b.addCylinderZ(hx, 0.96, 2.128, 0.094, 0.0,   0.022, 24, 5, 1.00);
    b.addCylinderZ(hx * 1.18, 0.96, 2.118, 0.036, 0.0, 0.025, 16, 7, 1.0);
  }

  // Heavy Bumpers, Tubular Steel Bullbar, Skid Plate, Safari Snorkel & Fender Flares
  b.addBevelBox(0, 0.48,  2.13, 0.96, 0.13, 0.14, 0.030, 1, 0.62);
  b.addBevelBox(0, 0.48, -2.11, 0.96, 0.13, 0.12, 0.030, 1, 0.62);
  b.addBevelBox(0, 0.41,  2.17, 0.56, 0.068, 0.08, 0.018, 8, 0.86);
  b.addTube([-0.68, 0.56, 2.24], [-0.56, 0.88, 2.24], 0.030, 0.028, 10, 1, 0.80);
  b.addTube([ 0.68, 0.56, 2.24], [ 0.56, 0.88, 2.24], 0.030, 0.028, 10, 1, 0.80);
  b.addTube([-0.56, 0.88, 2.24], [ 0.56, 0.88, 2.24], 0.028, 0.028, 10, 1, 0.82);
  b.addTube([-0.58, 0.72, 2.24], [ 0.58, 0.72, 2.24], 0.024, 0.024, 10, 1, 0.82);
  b.addTube([0.94, 1.04, 1.24], [0.92, 1.24, 0.96], 0.042, 0.038, 10, 1, 0.78);
  b.addTube([0.92, 1.24, 0.96], [0.90, 1.82, 0.82], 0.038, 0.036, 10, 1, 0.80);
  b.addBevelBox(0.90, 1.85, 0.85, 0.045, 0.055, 0.07, 0.015, 1, 0.78);

  b.addTube([-0.98, 0.45, -0.88], [-0.98, 0.45, 0.88], 0.038, 0.038, 10, 1, 0.68);
  b.addTube([ 0.98, 0.45, -0.88], [ 0.98, 0.45, 0.88], 0.038, 0.038, 10, 1, 0.68);
  for (const sx of [-0.97, 0.97]) {
    for (const wz of [1.34, -1.32]) {
      b.addBevelBox(sx, 0.86, wz, 0.072, 0.055, 0.34, 0.018, 1, 0.68);
      b.addBoxRotX(sx, 0.69, wz + 0.39, 0.072, 0.14, 0.058,  0.48, 1, 0.65);
      b.addBoxRotX(sx, 0.69, wz - 0.39, 0.072, 0.14, 0.058, -0.48, 1, 0.65);
    }
  }

  for (const rx of [-0.76, 0.76]) {
    b.addTube([rx, 1.89, -1.52], [rx, 1.89, 0.80], 0.022, 0.022, 10, 1, 0.80);
  }
  for (const rz of [-1.50, -0.60, 0.30, 0.80]) {
    b.addTube([-0.76, 1.89, rz], [0.76, 1.89, rz], 0.020, 0.020, 10, 1, 0.80);
  }
  for (const lx of [-0.48, -0.16, 0.16, 0.48]) {
    b.addCylinderZ(lx, 1.95, 0.84, 0.076, 0.0, 0.038, 18, 7, 1.0);
  }

  // Smooth 28-seg Full-Size Tailgate Spare Tire + Alloy Rim
  b.addCylinderZ(0.08, 1.06, -2.25, 0.40, 0.23, 0.135, 28, 3, 0.84);
  b.addCylinderZ(0.08, 1.06, -2.27, 0.235, 0.0, 0.125, 24, 4, 0.94);

  b.addBevelBox(-0.66, 0.56,  2.21, 0.11, 0.05, 0.025, 0.008, 7, 1.0);
  b.addBevelBox( 0.66, 0.56,  2.21, 0.11, 0.05, 0.025, 0.008, 7, 1.0);
  b.addBevelBox(-0.82, 0.94, -2.12, 0.09, 0.20, 0.035, 0.010, 6, 1.0);
  b.addBevelBox( 0.82, 0.94, -2.12, 0.09, 0.20, 0.035, 0.010, 6, 1.0);
  b.addBevelBox(-0.98, 1.32,  0.56, 0.08, 0.10, 0.05, 0.018, 1, 0.88);
  b.addBevelBox( 0.98, 1.32,  0.56, 0.08, 0.10, 0.05, 0.018, 1, 0.88);
  b.addBevelBox(-0.46, 0.72, -2.13, 0.18, 0.075, 0.015, 0.004, 5, 0.92);

  const wSuv = buildWheelMesh(gl, 0.42, 0.24, 0.16, 6, 4, 6);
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

// ===== 5) TAIWAN BLUE MINI-TRUCK (中華菱利 CMC Veryca A190 發財車: Catmull-Rom 斜頭車廂 + 前輪拱 + 圓管龍門架!) =====
function createTruckMesh(gl) {
  const b = makeBuilder();
  const arches = [{ z: 1.26, y: 0.30, r: 0.35, depth: 0.22 }];
  const cabBody = [
    { z: 0.46, pts: [[0.0, 1.88], [0.76, 1.86], [0.84, 1.24], [0.84, 0.42]] },
    { z: 1.54, pts: [[0.0, 1.88], [0.75, 1.85], [0.84, 1.24], [0.84, 0.42]] },
    { z: 1.92, pts: [[0.0, 1.26], [0.76, 1.24], [0.83, 1.12], [0.83, 0.42]] },
    { z: 2.08, pts: [[0.0, 0.96], [0.74, 0.94], [0.80, 0.78], [0.80, 0.42]] },
  ];
  b.addLoft(cabBody, 0, 0.65, 1.0, { subZ: 2, subP: 2, arches });
  // Cleanly offset front/rear cab caps & flush windshield/side windows (ZERO z-fighting!)
  b.addBevelBox(0, 0.68, 2.06, 0.76, 0.24, 0.03, 0.014, 0, 0.90);
  b.addBevelBox(0, 1.14, 0.47, 0.81, 0.71, 0.035, 0.015, 0, 0.86);
  b.addBoxRotX(0, 1.57, 1.80, 0.73, 0.33, 0.025, -0.46, 2, 0.96);
  b.addBox(-0.852, 1.52, 1.14, 0.016, 0.25, 0.48, 2, 0.94);
  b.addBox( 0.852, 1.52, 1.14, 0.016, 0.25, 0.48, 2, 0.94);

  b.addBevelBox(0, 0.40,  2.10, 0.86, 0.10, 0.08, 0.024, 1, 0.65);
  b.addBevelBox(0, 0.78,  2.09, 0.50, 0.12, 0.026, 0.008, 1, 0.58);
  b.addBevelBox(0, 0.80,  2.115, 0.42, 0.024, 0.014, 0.005, 8, 0.94);
  b.addBevelBox(-0.62, 0.76, 2.095, 0.13, 0.082, 0.026, 0.008, 5, 1.0);
  b.addBevelBox( 0.62, 0.76, 2.095, 0.13, 0.082, 0.026, 0.008, 5, 1.0);
  b.addBevelBox(-0.78, 0.76, 2.085, 0.05, 0.078, 0.026, 0.008, 7, 1.0);
  b.addBevelBox( 0.78, 0.76, 2.085, 0.05, 0.078, 0.026, 0.008, 7, 1.0);
  for (const s of [-1, 1]) {
    b.addTube([s * 0.84, 1.24, 1.66], [s * 0.95, 1.24, 1.66], 0.012, 0.012, 8, 1, 0.78);
    b.addTube([s * 0.95, 1.24, 1.66], [s * 0.95, 1.48, 1.66], 0.012, 0.012, 8, 1, 0.78);
    b.addBevelBox(s * 0.95, 1.38, 1.64, 0.045, 0.11, 0.032, 0.010, 1, 0.86);
  }

  b.addBox(0, 0.48, -0.82, 0.76, 0.12, 1.24, 1, 0.55);
  b.addBevelBox(0, 0.66, -0.82, 0.88, 0.05, 1.28, 0.014, 8, 0.88);
  b.addBevelBox(-0.86, 0.88, -0.82, 0.04, 0.20, 1.28, 0.012, 0, 0.94);
  b.addBevelBox( 0.86, 0.88, -0.82, 0.04, 0.20, 1.28, 0.012, 0, 0.94);
  b.addBevelBox( 0.00, 0.88, -2.08, 0.88, 0.20, 0.04, 0.012, 0, 0.94);
  for (const rz of [-1.7, -1.1, -0.5, 0.1]) {
    b.addBox(-0.905, 0.88, rz, 0.014, 0.17, 0.028, 0, 0.86);
    b.addBox( 0.905, 0.88, rz, 0.014, 0.17, 0.028, 0, 0.86);
  }
  b.addBox(-0.76, 0.34, -1.70, 0.14, 0.16, 0.015, 1, 0.65);
  b.addBox( 0.76, 0.34, -1.70, 0.14, 0.16, 0.015, 1, 0.65);
  b.addTube([-0.80, 1.06, 0.40], [-0.80, 1.84, 0.40], 0.030, 0.030, 10, 8, 0.90);
  b.addTube([ 0.80, 1.06, 0.40], [ 0.80, 1.84, 0.40], 0.030, 0.030, 10, 8, 0.90);
  b.addTube([-0.80, 1.84, 0.40], [ 0.80, 1.84, 0.40], 0.030, 0.030, 10, 8, 0.90);
  b.addTube([-0.80, 1.50, 0.40], [ 0.80, 1.50, 0.40], 0.022, 0.022, 10, 8, 0.88);
  b.addBevelBox(-0.34, 1.00, -0.22, 0.36, 0.28, 0.42, 0.025, 4, 0.85);
  b.addBevelBox( 0.36, 0.94, -0.18, 0.32, 0.22, 0.38, 0.022, 7, 0.88);
  b.addBevelBox( 0.12, 0.94, -1.16, 0.46, 0.24, 0.46, 0.025, 4, 0.82);
  b.addBox(0, 1.295, -0.22, 0.72, 0.015, 0.04, 7, 0.95);
  b.addBox(0, 1.195, -1.16, 0.62, 0.015, 0.04, 7, 0.95);
  b.addBevelBox(-0.68, 0.56, -2.11, 0.14, 0.062, 0.026, 0.008, 6, 1.0);
  b.addBevelBox( 0.68, 0.56, -2.11, 0.14, 0.062, 0.026, 0.008, 6, 1.0);
  b.addBevelBox( 0.00, 0.54, -2.11, 0.18, 0.072, 0.014, 0.004, 5, 0.92);

  const wTruck = buildWheelMesh(gl, 0.30, 0.19, 0.115, 5, 8, 1);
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

// Helper: Smooth Catmull-Rom Heavy Hino 700 / Fuso Super Great Cab Shell with wheel arch recess & zero z-fighting
function addHeavyCabShell(b, zOff, frontAxleZ) {
  const arches = [{ z: frontAxleZ, y: 0.54, r: 0.62, depth: 0.28 }];
  const cabStations = [
    { z: 1.65 + zOff, pts: [[0.0, 2.86], [1.10, 2.84], [1.19, 2.02], [1.19, 0.88]] },
    { z: 3.28 + zOff, pts: [[0.0, 2.86], [1.08, 2.83], [1.19, 2.02], [1.19, 0.88]] },
    { z: 3.66 + zOff, pts: [[0.0, 2.06], [1.06, 2.04], [1.17, 1.88], [1.17, 0.88]] },
    { z: 3.76 + zOff, pts: [[0.0, 1.82], [1.02, 1.80], [1.14, 1.66], [1.14, 0.88]] },
  ];
  b.addLoft(cabStations, 0, 0.65, 1.0, { subZ: 2, subP: 2, arches });
  b.addBevelBox(0, 1.35, 3.74 + zOff, 1.10, 0.45, 0.04, 0.018, 0, 0.90);
  b.addBevelBox(0, 1.86, 1.66 + zOff, 1.15, 0.97, 0.04, 0.018, 0, 0.86);
  // Panoramic windshield & side windows offset cleanly proud (+0.022m — zero z-fighting!)
  b.addBoxRotX(0, 2.45, 3.53 + zOff, 1.05, 0.39, 0.026, -0.38, 2, 0.96);
  b.addBox(-1.208, 2.34, 2.66 + zOff, 0.018, 0.31, 0.62, 2, 0.94);
  b.addBox( 1.208, 2.34, 2.66 + zOff, 0.018, 0.31, 0.62, 2, 0.94);
  for (const s of [-1, 1]) {
    b.addBevelBox(s * 1.16, 0.72, 2.75 + zOff, 0.08, 0.028, 0.24, 0.008, 8, 0.85);
    b.addBevelBox(s * 1.16, 0.98, 2.75 + zOff, 0.08, 0.028, 0.24, 0.008, 8, 0.85);
    b.addTube([s * 1.19, 2.42, 3.24 + zOff], [s * 1.37, 2.42, 3.24 + zOff], 0.015, 0.015, 8, 8, 0.92);
    b.addTube([s * 1.19, 1.88, 3.24 + zOff], [s * 1.37, 1.88, 3.24 + zOff], 0.015, 0.015, 8, 8, 0.92);
    b.addTube([s * 1.37, 1.88, 3.24 + zOff], [s * 1.37, 2.42, 3.24 + zOff], 0.015, 0.015, 8, 8, 0.92);
    b.addBevelBox(s * 1.37, 2.16, 3.22 + zOff, 0.058, 0.24, 0.048, 0.014, 1, 0.86);
  }
}

// ===== 6) 6x4 TAIWAN GRAVEL DUMP TRUCK (Hino 700 砂石車) =====
function createDumpTruckMesh(gl) {
  const b = makeBuilder();
  addHeavyCabShell(b, 0.0, 2.42);

  b.addBoxRotX(0, 2.95, 3.28, 1.04, 0.048, 0.24, 0.28, 1, 0.85);
  b.addTube([-0.62, 2.86, 2.68], [-0.62, 3.05, 2.68], 0.085, 0.075, 16, 7, 1.0);
  b.addTube([ 0.62, 2.86, 2.68], [ 0.62, 3.05, 2.68], 0.085, 0.075, 16, 7, 1.0);

  b.addBevelBox(0, 0.68,  3.80, 1.22, 0.20, 0.12, 0.032, 8, 0.92);
  b.addBevelBox(0, 1.38,  3.77, 0.86, 0.35, 0.036, 0.012, 1, 0.58);
  for (const gy of [1.56, 1.38, 1.20]) {
    b.addBevelBox(0, gy, 3.805, 0.78, 0.036, 0.018, 0.006, 8, 0.96);
  }
  b.addBevelBox(-0.92, 0.72, 3.86, 0.18, 0.088, 0.026, 0.008, 5, 1.0);
  b.addBevelBox( 0.92, 0.72, 3.86, 0.18, 0.088, 0.026, 0.008, 5, 1.0);
  b.addBevelBox(-1.08, 1.04, 3.79, 0.08, 0.098, 0.026, 0.008, 7, 1.0);
  b.addBevelBox( 1.08, 1.04, 3.79, 0.08, 0.098, 0.026, 0.008, 7, 1.0);

  // Smooth 16-seg chrome exhaust stacks + 22-seg diesel tank + air tanks + hydraulic hoist
  b.addTube([-1.06, 0.95, 1.56], [-1.06, 3.22, 1.56], 0.068, 0.062, 16, 8, 0.96);
  b.addTube([ 1.06, 0.95, 1.56], [ 1.06, 3.22, 1.56], 0.068, 0.062, 16, 8, 0.96);
  b.addBox(0, 0.78, -0.55, 0.94, 0.20, 3.20, 1, 0.50);
  b.addCylinderZ(-1.08, 0.74, 0.70, 0.22, 0.0, 0.62, 22, 8, 0.90);
  b.addCylinderZ( 1.06, 0.66, 0.70, 0.11, 0.0, 0.52, 16, 1, 0.68);
  b.addCylinderZ( 1.06, 0.88, 0.70, 0.11, 0.0, 0.52, 16, 1, 0.68);
  b.addTube([0, 0.98, 1.44], [0, 2.55, 1.38], 0.095, 0.075, 16, 8, 0.95);

  b.addBevelBox(0, 1.16, -1.18, 1.22, 0.14, 2.54, 0.025, 1, 0.62);
  b.addBevelBox(-1.18, 1.92, -1.18, 0.08, 0.68, 2.54, 0.022, 0, 0.90);
  b.addBevelBox( 1.18, 1.92, -1.18, 0.08, 0.68, 2.54, 0.022, 0, 0.90);
  b.addBevelBox( 0.00, 1.92,  1.32, 1.22, 0.68, 0.08, 0.022, 0, 0.88);
  b.addBevelBox( 0.00, 1.92, -3.68, 1.22, 0.68, 0.08, 0.022, 0, 0.88);
  b.addBevelBox( 0.00, 2.72,  1.62, 1.18, 0.06, 0.42, 0.018, 0, 0.92);
  for (const rz of [-3.1, -2.1, -1.1, -0.1, 0.9]) {
    b.addBevelBox(-1.265, 1.92, rz, 0.036, 0.64, 0.065, 0.010, 1, 0.75);
    b.addBevelBox( 1.265, 1.92, rz, 0.036, 0.64, 0.065, 0.010, 1, 0.75);
  }
  const gravel = [
    { z: -3.45, pts: [[0.0, 2.48], [0.92, 2.38], [1.08, 2.10]] },
    { z: -2.00, pts: [[0.0, 2.95], [0.85, 2.72], [1.08, 2.25]] },
    { z: -0.50, pts: [[0.0, 2.98], [0.88, 2.75], [1.08, 2.25]] },
    { z:  1.05, pts: [[0.0, 2.45], [0.90, 2.35], [1.08, 2.10]] },
  ];
  b.addLoft(gravel, 3, 0.75, 0.95, { subZ: 2, subP: 2 });
  b.addBevelBox(0, 0.62, -3.74, 1.16, 0.12, 0.06, 0.015, 7, 0.95);
  b.addBevelBox(-0.88, 0.96, -3.76, 0.24, 0.088, 0.026, 0.008, 6, 1.0);
  b.addBevelBox( 0.88, 0.96, -3.76, 0.24, 0.088, 0.026, 0.008, 6, 1.0);
  b.addBox(-0.98, 0.42, -3.48, 0.22, 0.26, 0.02, 1, 0.65);
  b.addBox( 0.98, 0.42, -3.48, 0.22, 0.26, 0.02, 1, 0.65);
  b.addBevelBox( 0.00, 0.96, -3.76, 0.22, 0.088, 0.014, 0.004, 5, 0.92);

  const wFront = buildWheelMesh(gl, 0.54, 0.30, 0.17, 6, 8, 1);
  const wDual  = buildDualWheelMesh(gl, 0.54, 0.30, 0.28, 8);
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

// ===== 7) 6x4 HEAVY FREIGHT / BOX TRUCK (Fuso Super Great 物流大卡車) =====
function createBigBoxTruckMesh(gl) {
  const b = makeBuilder();
  addHeavyCabShell(b, 0.28, 2.66);

  // Smooth Catmull-Rom Curved Aerodynamic Roof Wind Fairing
  const fairingLoft = [
    { z: 1.94, pts: [[0.0, 3.52], [1.10, 3.50], [1.16, 2.86]] },
    { z: 2.68, pts: [[0.0, 3.32], [1.04, 3.28], [1.14, 2.86]] },
    { z: 3.42, pts: [[0.0, 2.88], [0.94, 2.86], [1.08, 2.84]] },
  ];
  b.addLoft(fairingLoft, 0, 0.85, 1.0, { subZ: 3, subP: 2 });

  b.addBevelBox(0, 0.68,  4.08, 1.22, 0.20, 0.12, 0.032, 1, 0.68);
  b.addBevelBox(0, 1.38,  4.05, 0.90, 0.35, 0.036, 0.012, 1, 0.58);
  for (const gy of [1.54, 1.38, 1.22]) {
    b.addBevelBox(0, gy, 4.085, 0.82, 0.034, 0.018, 0.006, 8, 0.96);
  }
  b.addBevelBox(-0.92, 0.72, 4.14, 0.18, 0.088, 0.026, 0.008, 5, 1.0);
  b.addBevelBox( 0.92, 0.72, 4.14, 0.18, 0.088, 0.026, 0.008, 5, 1.0);
  b.addBevelBox(-1.08, 1.04, 4.07, 0.08, 0.098, 0.026, 0.008, 7, 1.0);
  b.addBevelBox( 1.08, 1.04, 4.07, 0.08, 0.098, 0.026, 0.008, 7, 1.0);

  b.addBox(0, 0.78, -0.58, 0.94, 0.20, 3.45, 1, 0.50);
  for (const s of [-1, 1]) {
    b.addBevelBox(s * 1.20, 0.78, 0.25, 0.035, 0.058, 1.25, 0.012, 8, 0.90);
    b.addBevelBox(s * 1.20, 0.58, 0.25, 0.035, 0.058, 1.25, 0.012, 8, 0.90);
    b.addBevelBox(s * 1.18, 1.10, -2.06, 0.14, 0.04, 1.28, 0.012, 1, 0.68);
  }

  // Bevelled Refrigerated Logistics Cargo Van Body (cleanly spaced stripes & seams — zero z-fighting!)
  b.addBevelBox(0, 2.30, -1.15, 1.24, 1.22, 2.92, 0.045, 8, 0.94);
  b.addBox(-1.262, 2.18, -1.15, 0.012, 0.24, 2.82, 0, 0.96);
  b.addBox( 1.262, 2.18, -1.15, 0.012, 0.24, 2.82, 0, 0.96);
  b.addBox(-1.255, 3.50, -1.15, 0.020, 0.038, 2.88, 1, 0.75);
  b.addBox( 1.255, 3.50, -1.15, 0.020, 0.038, 2.88, 1, 0.75);
  for (const rz of [-3.5, -2.5, -1.5, -0.5, 0.5, 1.4]) {
    b.addBox(-1.252, 2.30, rz, 0.010, 1.14, 0.022, 8, 0.84);
    b.addBox( 1.252, 2.30, rz, 0.010, 1.14, 0.022, 8, 0.84);
  }

  b.addBevelBox(0, 3.22, 1.88, 0.76, 0.28, 0.22, 0.032, 1, 0.78);
  b.addBevelBox(0, 3.24, 2.02, 0.54, 0.18, 0.036, 0.012, 8, 0.92);

  b.addBox( 0.00, 2.30, -4.09, 0.02, 1.16, 0.018, 1, 0.55);
  for (const rx of [-0.46, -0.18, 0.18, 0.46]) {
    b.addTube([rx, 1.16, -4.12], [rx, 3.44, -4.12], 0.018, 0.018, 10, 8, 0.96);
  }
  b.addBevelBox(-1.02, 1.10, -4.13, 0.08, 0.12, 0.06, 0.016, 1, 0.65);
  b.addBevelBox( 1.02, 1.10, -4.13, 0.08, 0.12, 0.06, 0.016, 1, 0.65);
  b.addBevelBox(-1.14, 3.44, -4.10, 0.08, 0.048, 0.018, 0.006, 6, 1.0);
  b.addBevelBox( 1.14, 3.44, -4.10, 0.08, 0.048, 0.018, 0.006, 6, 1.0);
  for (const mz of [-3.4, -1.2, 1.0]) {
    b.addBevelBox(-1.268, 1.14, mz, 0.018, 0.038, 0.075, 0.006, 7, 1.0);
    b.addBevelBox( 1.268, 1.14, mz, 0.018, 0.038, 0.075, 0.006, 7, 1.0);
  }
  b.addBevelBox(0, 0.64, -4.10, 1.18, 0.12, 0.06, 0.016, 1, 0.70);
  b.addBevelBox(-0.88, 0.92, -4.12, 0.26, 0.088, 0.026, 0.008, 6, 1.0);
  b.addBevelBox( 0.88, 0.92, -4.12, 0.26, 0.088, 0.026, 0.008, 6, 1.0);
  b.addBevelBox( 0.00, 0.90, -4.12, 0.22, 0.088, 0.014, 0.004, 5, 0.92);

  const wFront = buildWheelMesh(gl, 0.54, 0.30, 0.17, 6, 8, 1);
  const wDual  = buildDualWheelMesh(gl, 0.54, 0.30, 0.28, 8);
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
    id: 'jdm', icon: '🏎', name: 'Nissan GT-R R35 NISMO', short: 'GT-R R35',
    isMoto: false, isCvt: false, hasTurbo: true, driftAllow: true, audioType: 'jdm',
    glbUrl: './assets/cars/nissan_gtr_r35.glb?v=20270102v33',
    halfW: 1.05, halfL: 2.39, wheelR: 0.36, wheelbase: 2.76,
    gearRatios: [3.20, 2.15, 1.52, 1.15, 0.91, 0.75],
    gearMaxV:   [14.5, 23.5, 33.0, 43.0, 52.0, 61.0],
    redline: 7100, idleRpm: 920, maxSpeed: 58.0, accelBase: 5.45, brakeDecel: 13.4,
    maxLatA: 10.6, driftLatA: 14.8, baseLock: 0.32,
    maxLean: 0, maxRoll: 0.068, rollGain: 0.038,
    camBack: 5.4, camBackPort: 6.9, camHigh: 1.92, camHighPort: 2.62, eyeY: 1.13,
    hoodZ: 0.94, hoodY: 1.12, hoodShowMesh: true,
  },
  {
    id: 'superbike', icon: '🏍', name: '公升級重機 1000cc', short: '公升重機',
    isMoto: true, isCvt: false, hasTurbo: false, driftAllow: false, audioType: 'superbike',
    halfW: 0.48, halfL: 1.12, wheelR: 0.31, wheelbase: 1.46,
    gearRatios: [2.85, 2.05, 1.56, 1.24, 1.02, 0.86],
    gearMaxV:   [22.0, 31.5, 41.0, 49.5, 56.5, 62.0],
    redline: 14500, idleRpm: 1400, maxSpeed: 59.5, accelBase: 6.85, brakeDecel: 13.6,
    maxLatA: 11.4, driftLatA: 12.8, baseLock: 0.25,
    maxLean: 0.76, maxRoll: 0, rollGain: 0,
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
    maxLean: 0.62, maxRoll: 0, rollGain: 0,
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
