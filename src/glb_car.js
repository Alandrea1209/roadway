// Zero-Dependency WebGL 2 glTF 2.0 Binary (.glb) Hero Vehicle Loader
// Architecture inspired by Low Sun (lovisdotio/low-sun) carmesh.js, tailored for
// Nissan GT-R R35 NISMO with rigged wheels, stationary Brembo brakes,
// rotatable steering wheel, alpha-blended glass, and unified 1st-person interior!

const MAT_LIST = [
  'paint',          // 0: dual-lobe clearcoat metallic body paint
  'carbon',         // 1: carbon fiber / satin black aero trim
  'glass',          // 2: tinted automotive glass (alpha-blended exterior, hidden windshield in 1st-person)
  'tire',           // 3: semi-slick rubber tire
  'rim',            // 4: NISMO forged dark gunmetal RAYS alloy rim
  'headlight',      // 5: HID / LED headlights & white DRLs
  'taillight',      // 6: iconic quad round R35 afterburner LED taillight rings
  'amber',          // 7: amber signals / fogs
  'chrome',         // 8: mirror chrome / burnt titanium quad exhausts
  'rotor',          // 9: cross-drilled Brembo brake rotor
  'nismo_red',      // 10: NISMO crimson Alcantara / red aero pinstripes / seat bolsters
  'interior_dark',  // 11: dark charcoal Alcantara / leather cabin interior
  'piano_black',    // 12: gloss piano-black console / mirror housing
  'caliper_gold',   // 13: Brembo metallic copper-gold brake calipers
  'plate',          // 14: non-emissive anodized aluminum license plate
  'taillight_lens', // 15: deep glossy ruby-red polycarbonate taillight outer housing
];

const NCOMP = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const COMP_ARR = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array, 5121: Uint8Array, 5122: Int16Array, 5120: Int8Array };
const COMP_READ = { 5126: 'getFloat32', 5125: 'getUint32', 5123: 'getUint16', 5121: 'getUint8', 5122: 'getInt16', 5120: 'getInt8' };
const COMP_NORM = { 5123: 1 / 65535, 5121: 1 / 255, 5122: 1 / 32767, 5120: 1 / 127 };

function parseGlb(buf) {
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x46546c67) throw new Error('Invalid GLB header');
  const jsonLen = dv.getUint32(12, true);
  const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, jsonLen)));
  const bin0 = 20 + jsonLen + 8;

  const readAcc = (idx) => {
    const a = json.accessors[idx];
    const bv = json.bufferViews[a.bufferView];
    const nc = NCOMP[a.type];
    const T = COMP_ARR[a.componentType];
    const bpe = T.BYTES_PER_ELEMENT;
    const stride = bv.byteStride || bpe * nc;
    const off = bin0 + (bv.byteOffset || 0) + (a.byteOffset || 0);
    if (!a.normalized && stride === bpe * nc && off % bpe === 0) {
      return { data: new T(buf, off, a.count * nc), nc, count: a.count };
    }
    const out = new Float32Array(a.count * nc);
    const fn = COMP_READ[a.componentType];
    const norm = a.normalized ? (COMP_NORM[a.componentType] || 1) : 1;
    for (let k = 0; k < a.count; k++) {
      const base = off + k * stride;
      for (let c = 0; c < nc; c++) {
        out[k * nc + c] = dv[fn](base + c * bpe, true) * norm;
      }
    }
    return { data: out, nc, count: a.count };
  };

  const nodes = [];
  for (const n of (json.nodes || [])) {
    if (n.mesh === undefined) continue;
    const mesh = json.meshes[n.mesh];
    const prims = [];
    for (const pr of mesh.primitives) {
      if (pr.mode !== undefined && pr.mode !== 4) continue;
      const pos = readAcc(pr.attributes.POSITION);
      const nrm = pr.attributes.NORMAL !== undefined ? readAcc(pr.attributes.NORMAL) : null;
      const col = pr.attributes.COLOR_0 !== undefined ? readAcc(pr.attributes.COLOR_0) : null;
      const idx = pr.indices !== undefined ? readAcc(pr.indices).data : Uint32Array.from({ length: pos.count }, (_, k) => k);
      const matName = pr.material !== undefined ? (json.materials[pr.material].name || 'carbon') : 'carbon';
      const matId = Math.max(0, MAT_LIST.indexOf(matName.replace(/\.\d+$/, '')));
      prims.push({ pos, nrm, col, idx, matId, matName });
    }
    nodes.push({
      name: n.name || '',
      translation: n.translation || [0, 0, 0],
      prims,
    });
  }
  return nodes;
}

function uploadNodePart(gl, prims) {
  let totalV = 0, totalI = 0;
  for (const pr of prims) {
    totalV += pr.pos.count;
    totalI += pr.idx.length;
  }
  if (!totalV || !totalI) return null;

  const pos = new Float32Array(totalV * 3);
  const nrm = new Float32Array(totalV * 3);
  const matAo = new Float32Array(totalV * 2);
  const idx = new Uint32Array(totalI);

  let vCur = 0, iCur = 0;
  for (const pr of prims) {
    const P = pr.pos.data;
    const N = pr.nrm ? pr.nrm.data : null;
    const C = pr.col ? pr.col.data : null;
    const cnc = pr.col ? pr.col.nc : 4;
    const base = vCur;
    for (let k = 0; k < pr.pos.count; k++) {
      pos[vCur * 3]     = P[k * 3];
      pos[vCur * 3 + 1] = P[k * 3 + 1];
      pos[vCur * 3 + 2] = P[k * 3 + 2];
      if (N) {
        nrm[vCur * 3]     = N[k * 3];
        nrm[vCur * 3 + 1] = N[k * 3 + 1];
        nrm[vCur * 3 + 2] = N[k * 3 + 2];
      } else {
        nrm[vCur * 3 + 1] = 1;
      }
      matAo[vCur * 2]     = pr.matId;
      matAo[vCur * 2 + 1] = C ? C[k * cnc] : 0.88;
      vCur++;
    }
    for (let k = 0; k < pr.idx.length; k++) {
      idx[iCur++] = base + pr.idx[k];
    }
  }

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const bind = (loc, arr, size) => {
    const b = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
  };
  bind(0, pos, 3);
  bind(1, nrm, 3);
  bind(2, matAo, 2);
  const ib = gl.createBuffer();
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return { vao, count: totalI };
}

export class GlbCarModel {
  constructor(gl) {
    this.gl = gl;
    this.ready = false;
    this.isGlb = true;
    this.bodyOpaque = null;
    this.interiorOnly = null;
    this.wipersExt = null;
    this.glassWindshield = null;
    this.glassOther = null;
    this.steerWheel = null;
    this.steerPiv = [-0.352, 0.838, 0.392];
    this.wheels = [];
    this.brakes = [];
    this.tris = 0;
  }

  async load(url, onProgress = null) {
    let lastErr = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const fetchUrl = attempt === 0 ? url : `${url}${url.includes('?') ? '&' : '?'}retry=${attempt}_${Date.now()}`;
        const res = await fetch(fetchUrl, { cache: attempt === 0 ? 'default' : 'no-store' });
        if (!res.ok) throw new Error(`GLB load failed (${res.status}): ${fetchUrl}`);
        let buf;
        const total = Number(res.headers.get('content-length') || 0);
        if (onProgress && total > 0 && res.body && res.body.getReader) {
          const reader = res.body.getReader();
          const chunks = [];
          let loaded = 0;
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (value) {
              chunks.push(value);
              loaded += value.byteLength;
              onProgress(Math.min(1, loaded / total));
            }
          }
          const out = new Uint8Array(loaded);
          let off = 0;
          for (const c of chunks) { out.set(c, off); off += c.byteLength; }
          buf = out.buffer;
        } else {
          buf = await res.arrayBuffer();
          if (onProgress) onProgress(1);
        }
        const nodes = parseGlb(buf);
        const gl = this.gl;
        this.bodyOpaque = null;
        this.interiorOnly = null;
        this.wipersExt = null;
        this.glassWindshield = null;
        this.glassOther = null;
        this.steerWheel = null;
        this.wheels = [];
        this.brakes = [];
        let totalI = 0;
        for (const nd of nodes) {
          const part = uploadNodePart(gl, nd.prims);
          if (!part) continue;
          totalI += part.count;
          if (nd.name === 'body_opaque') {
            this.bodyOpaque = part;
          } else if (nd.name === 'interior_only') {
            this.interiorOnly = part;
          } else if (nd.name === 'wipers_ext') {
            this.wipersExt = part;
          } else if (nd.name === 'glass_windshield') {
            this.glassWindshield = part;
          } else if (nd.name === 'glass_other') {
            this.glassOther = part;
          } else if (nd.name === 'steering_wheel') {
            this.steerWheel = part;
            this.steerPiv = nd.translation;
          } else if (nd.name.startsWith('wheel_')) {
            this.wheels.push({
              name: nd.name,
              piv: nd.translation,
              front: nd.name.includes('_F'),
              mesh: part,
            });
          } else if (nd.name.startsWith('brake_')) {
            this.brakes.push({
              name: nd.name,
              piv: nd.translation,
              front: nd.name.includes('_F'),
              mesh: part,
            });
          }
        }
        if (!this.bodyOpaque) throw new Error('GLB missing body_opaque mesh');
        this.tris = Math.round(totalI / 3);
        this.ready = true;
        return this;
      } catch (err) {
        lastErr = err;
        if (attempt < 2) await new Promise(r => setTimeout(r, 350 * (attempt + 1)));
      }
    }
    throw lastErr || new Error('GLB load failed');
  }

  // Render full vehicle (both exterior and unified 1st-person interior!)
  render(prog, opts) {
    if (!this.ready) return;
    const gl = this.gl;
    const {
      wheelSpin = 0,
      steer = 0,
      mirrorX = 1.0,
      skipWindshield = false,
      interiorOnly = false,
    } = opts || {};

    prog.set('uMirrorX', mirrorX);
    prog.set('uGlassPass', 0.0);
    prog.set('uIsGlb', 1.0);
    prog.set('uInteriorPass', interiorOnly ? 1.0 : 0.0);
    prog.set('uWheelPiv', 0, 0, 0, 0);
    prog.set('uWheelSpin', 0, 0);
    prog.set('uSteerPiv', 0, 0, 0, 0);
    prog.set('uSteerRot', 0);

    // 1) Opaque car body + complete 1:1 matching interior!
    gl.bindVertexArray(this.bodyOpaque.vao);
    gl.drawElements(gl.TRIANGLES, this.bodyOpaque.count, gl.UNSIGNED_INT, 0);

    // 1b) Interior-only headliner/trim/center-waterfall (NEVER protrudes on exterior camera!)
    if (interiorOnly && this.interiorOnly) {
      gl.bindVertexArray(this.interiorOnly.vao);
      gl.drawElements(gl.TRIANGLES, this.interiorOnly.count, gl.UNSIGNED_INT, 0);
    }

    // 1c) Exterior-only parked wipers & wing mirror glass (hidden in 1st-person so GPU wipers & live mirrors sit 100% flush!)
    if (!interiorOnly && this.wipersExt) {
      gl.bindVertexArray(this.wipersExt.vao);
      gl.drawElements(gl.TRIANGLES, this.wipersExt.count, gl.UNSIGNED_INT, 0);
    }

    // 2) Rotatable R35 NISMO Alcantara steering wheel (spins live around steering column!)
    if (this.steerWheel) {
      prog.set('uSteerPiv', this.steerPiv[0], this.steerPiv[1], this.steerPiv[2], 1.0);
      prog.set('uSteerRot', -steer * 3.1 * mirrorX);
      gl.bindVertexArray(this.steerWheel.vao);
      gl.drawElements(gl.TRIANGLES, this.steerWheel.count, gl.UNSIGNED_INT, 0);
      prog.set('uSteerPiv', 0, 0, 0, 0);
      prog.set('uSteerRot', 0);
    }

    // 3) Spinning & steering 4 wheels + stationary Brembo brakes (skip in close-range 1st-person interior pass)
    if (!interiorOnly) {
      for (const w of this.wheels) {
        prog.set('uWheelPiv', w.piv[0], w.piv[1], w.piv[2], 1.0);
        prog.set('uWheelSpin', wheelSpin, w.front ? steer * 0.85 * mirrorX : 0);
        gl.bindVertexArray(w.mesh.vao);
        gl.drawElements(gl.TRIANGLES, w.mesh.count, gl.UNSIGNED_INT, 0);
      }
      for (const br of this.brakes) {
        prog.set('uWheelPiv', br.piv[0], br.piv[1], br.piv[2], 1.0);
        prog.set('uWheelSpin', 0, br.front ? steer * 0.85 * mirrorX : 0);
        gl.bindVertexArray(br.mesh.vao);
        gl.drawElements(gl.TRIANGLES, br.mesh.count, gl.UNSIGNED_INT, 0);
      }
      prog.set('uWheelPiv', 0, 0, 0, 0);
      prog.set('uWheelSpin', 0, 0);
    }

    // 4) Alpha-blended tinted glass (shows real R35 interior through windshield/side glass from outside!)
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    prog.set('uGlassPass', 1.0);
    if (this.glassOther && !interiorOnly) {
      gl.bindVertexArray(this.glassOther.vao);
      gl.drawElements(gl.TRIANGLES, this.glassOther.count, gl.UNSIGNED_INT, 0);
    }
    if (this.glassWindshield && !skipWindshield && !interiorOnly) {
      gl.bindVertexArray(this.glassWindshield.vao);
      gl.drawElements(gl.TRIANGLES, this.glassWindshield.count, gl.UNSIGNED_INT, 0);
    }
    prog.set('uGlassPass', 0.0);
    prog.set('uIsGlb', 0.0);
    prog.set('uMirrorX', 1.0);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  // Cast crisp shadow map from opaque body + 4 wheels
  renderShadow(shProg) {
    if (!this.ready) return;
    const gl = this.gl;
    shProg.set('uWheelPiv', 0, 0, 0, 0);
    gl.bindVertexArray(this.bodyOpaque.vao);
    gl.drawElements(gl.TRIANGLES, this.bodyOpaque.count, gl.UNSIGNED_INT, 0);
    for (const w of this.wheels) {
      shProg.set('uWheelPiv', w.piv[0], w.piv[1], w.piv[2], 1.0);
      gl.bindVertexArray(w.mesh.vao);
      gl.drawElements(gl.TRIANGLES, w.mesh.count, gl.UNSIGNED_INT, 0);
    }
    shProg.set('uWheelPiv', 0, 0, 0, 0);
  }
}
