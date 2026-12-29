#!/usr/bin/env python3
"""
Process real OpenStreetMap (台9線北宜公路 石牌縣界→九彎十八拐→頭城)
and free AWS Terrarium DEM elevation tiles into compact 1:1 WebGL2 game data.
"""
import json, math, os, struct, zlib, base64

DATA_DIR = '/home/antigravity/beiyi-touge/data'
OUT_JS = '/home/antigravity/beiyi-touge/src/beiyi_data.js'

# Local metric origin at Shipei County Line (石牌縣界公園 / 金面大觀)
LAT0 = 24.8650
LON0 = 121.7756
METERS_PER_LAT = 110766.0
METERS_PER_LON = 111320.0 * math.cos(math.radians(LAT0))  # ~101007 m/deg

def latlon_to_xz(lat, lon):
    # Right-handed WebGL: +X = East, +Y = Up, +Z = South (-Z = North)
    x = (lon - LON0) * METERS_PER_LON
    z = -(lat - LAT0) * METERS_PER_LAT
    return x, z

def xz_to_latlon(x, z):
    lon = LON0 + x / METERS_PER_LON
    lat = LAT0 - z / METERS_PER_LAT
    return lat, lon

# --- Pure-Python PNG Decoder for RGB 8-bit Terrarium tiles ---
def decode_png_rgb(path):
    with open(path, 'rb') as f:
        raw = f.read()
    assert raw[:8] == b'\x89PNG\r\n\x1a\n', f'Bad PNG: {path}'
    pos = 8
    idat = bytearray()
    w = h = bit_depth = color_type = 0
    while pos < len(raw):
        length = struct.unpack('>I', raw[pos:pos+4])[0]
        ctype = raw[pos+4:pos+8]
        chunk = raw[pos+8:pos+8+length]
        pos += 12 + length
        if ctype == b'IHDR':
            w, h, bit_depth, color_type = struct.unpack('>IIBB', chunk[:10])
        elif ctype == b'IDAT':
            idat.extend(chunk)
        elif ctype == b'IEND':
            break
    assert bit_depth == 8 and color_type in (2, 6), f'Unsupported PNG {bit_depth}/{color_type}'
    bpp = 3 if color_type == 2 else 4
    stride = w * bpp
    decomp = zlib.decompress(bytes(idat))
    out = bytearray(h * stride)

    def paeth(a, b, c):
        p = a + b - c
        pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
        if pa <= pb and pa <= pc: return a
        if pb <= pc: return b
        return c

    src = 0
    for y in range(h):
        ftype = decomp[src]; src += 1
        row_off = y * stride
        prev_off = (y - 1) * stride
        for i in range(stride):
            v = decomp[src]; src += 1
            a = out[row_off + i - bpp] if i >= bpp else 0
            b = out[prev_off + i] if y > 0 else 0
            c = out[prev_off + i - bpp] if (y > 0 and i >= bpp) else 0
            if ftype == 0: out[row_off + i] = v
            elif ftype == 1: out[row_off + i] = (v + a) & 0xFF
            elif ftype == 2: out[row_off + i] = (v + b) & 0xFF
            elif ftype == 3: out[row_off + i] = (v + ((a + b) >> 1)) & 0xFF
            elif ftype == 4: out[row_off + i] = (v + paeth(a, b, c)) & 0xFF
    return w, h, bpp, out

class TerrariumDEM:
    def __init__(self, folder, z):
        self.z = z
        self.tiles = {}
        for fn in os.listdir(folder):
            if fn.endswith('.png'):
                tx, ty = map(int, fn[:-4].split('_'))
                self.tiles[(tx, ty)] = decode_png_rgb(os.path.join(folder, fn))

    def sample(self, lat, lon):
        n = 2 ** self.z
        fx = (lon + 180.0) / 360.0 * n
        lat_r = math.radians(lat)
        fy = (1.0 - math.asinh(math.tan(lat_r)) / math.pi) / 2.0 * n
        tx, ty = int(math.floor(fx)), int(math.floor(fy))
        tile = self.tiles.get((tx, ty))
        if not tile:
            return None
        w, h, bpp, buf = tile
        px = (fx - tx) * w - 0.5
        py = (fy - ty) * h - 0.5
        x0 = max(0, min(w - 1, int(math.floor(px))))
        y0 = max(0, min(h - 1, int(math.floor(py))))
        x1 = min(w - 1, x0 + 1)
        y1 = min(h - 1, y0 + 1)
        wx = max(0.0, min(1.0, px - x0))
        wy = max(0.0, min(1.0, py - y0))

        def elev(ix, iy):
            idx = (iy * w + ix) * bpp
            return (buf[idx] * 256.0 + buf[idx+1] + buf[idx+2] / 256.0) - 32768.0

        e00 = elev(x0, y0)
        e10 = elev(x1, y0)
        e01 = elev(x0, y1)
        e11 = elev(x1, y1)
        return (e00 * (1 - wx) + e10 * wx) * (1 - wy) + (e01 * (1 - wx) + e11 * wx) * wy

print('Loading DEM tiles...')
dem13 = TerrariumDEM(os.path.join(DATA_DIR, 'dem_z13'), 13)
dem11 = TerrariumDEM(os.path.join(DATA_DIR, 'dem_z11'), 11)

def get_elev(lat, lon):
    e = dem13.sample(lat, lon)
    if e is None:
        e = dem11.sample(lat, lon)
    return 0.0 if e is None else e

# Verify Guishan Island peak!
print(f'Sample elevations: Shipei={get_elev(24.8650, 121.7756):.1f}m, '
      f'Toucheng={get_elev(24.8411, 121.7901):.1f}m, '
      f'Guishan Island={get_elev(24.8425, 121.9515):.1f}m')

# --- Assemble real OSM road chain: Shipei County Line -> Nine Bends -> Ercheng ---
osm = json.load(open(os.path.join(DATA_DIR, 'osm_raw.json')))
nodes = {e['id']: (e['lat'], e['lon']) for e in osm['elements'] if e['type'] == 'node'}
ways = {e['id']: e['nodes'] for e in osm['elements'] if e['type'] == 'way'}

# Chain the downhill route from Shipei County Line Park (way 761237765 last ~25 nodes)
# -> way 1172874149 (upper/mid Nine Bends, 392 nodes)
# -> way 254109695 (lower Nine Bends, 164 nodes)
# -> way 254110632 (downhill lane to Ercheng, 31 nodes)
chain_ids = [761237765, 1172874149, 254109695, 254110632]
raw_node_ids = []
for idx, wid in enumerate(chain_ids):
    nlist = list(ways[wid])
    if idx == 0:
        # Take final ~15 nodes approaching Shipei County Line overlook so we start right at Shipei Park!
        nlist = nlist[-15:]
    if raw_node_ids:
        # Ensure continuity
        last = raw_node_ids[-1]
        if nlist[0] == last:
            nlist = nlist[1:]
        elif nlist[-1] == last:
            nlist = list(reversed(nlist))[1:]
    raw_node_ids.extend(nlist)

pts_raw = []
for nid in raw_node_ids:
    lat, lon = nodes[nid]
    x, z = latlon_to_xz(lat, lon)
    y = get_elev(lat, lon)
    pts_raw.append((x, y, z, lat, lon))

# Compute cumulative arc length
cum = [0.0]
for i in range(1, len(pts_raw)):
    dx = pts_raw[i][0] - pts_raw[i-1][0]
    dz = pts_raw[i][2] - pts_raw[i-1][2]
    cum.append(cum[-1] + math.hypot(dx, dz))

total_len = cum[-1]
print(f'Raw OSM chain: {len(pts_raw)} nodes, total 2D length = {total_len:.1f} m')

# Uniformly resample road at DS = 4.0 meters with Catmull-Rom smoothing on XZ
DS = 4.0
n_samples = int(total_len // DS) + 1

def interp_raw(s):
    # binary search
    lo, hi = 0, len(cum) - 1
    while lo < hi - 1:
        mid = (lo + hi) >> 1
        if cum[mid] <= s: lo = mid
        else: hi = mid
    seg = max(1e-6, cum[hi] - cum[lo])
    t = (s - cum[lo]) / seg
    p0 = pts_raw[max(0, lo - 1)]
    p1 = pts_raw[lo]
    p2 = pts_raw[hi]
    p3 = pts_raw[min(len(pts_raw) - 1, hi + 1)]
    # Centripetal-ish Catmull-Rom with gentle tension to preserve true hairpins without overshoot
    t2, t3 = t * t, t * t * t
    def cr(a, b, c, d):
        return 0.5 * ((2*b) + (-a + c)*t + (2*a - 5*b + 4*c - d)*t2 + (-a + 3*b - 3*c + d)*t3)
    x = cr(p0[0], p1[0], p2[0], p3[0])
    z = cr(p0[2], p1[2], p2[2], p3[2])
    lat, lon = xz_to_latlon(x, z)
    y = get_elev(lat, lon)
    return x, y, z

rx, ry, rz = [], [], []
for i in range(n_samples):
    x, y, z = interp_raw(min(i * DS, total_len))
    rx.append(x); ry.append(y); rz.append(z)

# Light horizontal smoothing (1 pass) to remove OSM vertex kinks while keeping exact hairpins
def smooth_arr(arr, radius, passes=1):
    a = list(arr)
    n = len(a)
    # Gaussian weights
    sigma = radius / 2.2
    w = [math.exp(-0.5 * (k / sigma) ** 2) for k in range(-radius, radius + 1)]
    for _ in range(passes):
        b = [0.0] * n
        for i in range(n):
            acc = ws = 0.0
            for k in range(-radius, radius + 1):
                j = max(0, min(n - 1, i + k))
                wk = w[k + radius]
                acc += a[j] * wk
                ws += wk
            b[i] = acc / ws
        a = b
    return a

rx = smooth_arr(rx, 2, passes=1)
rz = smooth_arr(rz, 2, passes=1)
# Re-sample DEM along smoothed XZ and smooth elevation strongly so grade is realistic highway asphalt
ry = [get_elev(*xz_to_latlon(rx[i], rz[i])) for i in range(n_samples)]
ry = smooth_arr(ry, 26, passes=4)

# Exact highway grade clamping (guaranteed <= 8.8% downhill, <= 4.0% uphill everywhere)
for _ in range(6):
    # Forward pass
    for i in range(1, n_samples):
        ds_h = max(0.5, math.hypot(rx[i] - rx[i-1], rz[i] - rz[i-1]))
        ry[i] = max(ry[i-1] - 0.088 * ds_h, min(ry[i-1] + 0.040 * ds_h, ry[i]))
    # Backward pass
    for i in range(n_samples - 2, -1, -1):
        ds_h = max(0.5, math.hypot(rx[i+1] - rx[i], rz[i+1] - rz[i]))
        ry[i] = min(ry[i+1] + 0.088 * ds_h, max(ry[i+1] - 0.040 * ds_h, ry[i]))
ry = smooth_arr(ry, 10, passes=2)

# Recompute exact arc length and compute curvature + banking
s_arr = [0.0]
for i in range(1, n_samples):
    s_arr.append(s_arr[-1] + math.hypot(rx[i]-rx[i-1], rz[i]-rz[i-1]))

# Compute heading, curvature, grade, and banking angle
curv = [0.0] * n_samples
grade = [0.0] * n_samples
bank = [0.0] * n_samples
hairpins = []

for i in range(n_samples):
    i0 = max(0, i - 1)
    i1 = min(n_samples - 1, i + 1)
    dx = rx[i1] - rx[i0]
    dy = ry[i1] - ry[i0]
    dz = rz[i1] - rz[i0]
    ds_h = max(1e-4, math.hypot(dx, dz))
    grade[i] = dy / ds_h

    ia = max(0, i - 3)
    ib = min(n_samples - 1, i + 3)
    ax, az = rx[i] - rx[ia], rz[i] - rz[ia]
    bx, bz = rx[ib] - rx[i], rz[ib] - rz[i]
    la, lb = math.hypot(ax, az), math.hypot(bx, bz)
    if la > 0.5 and lb > 0.5:
        cross = (ax * bz - az * bx) / (la * lb)
        dot = (ax * bx + az * bz) / (la * lb)
        ang = math.atan2(cross, dot)
        k = ang / (0.5 * (la + lb))
        curv[i] = max(-0.08, min(0.08, k))

curv = smooth_arr(curv, 4, passes=2)
# Subtle realistic mountain road superelevation (up to ~5.5 degrees into corners)
bank = [max(-0.095, min(0.095, -c * 1.9)) for c in curv]

# Identify major hairpins for signage (chevrons & convex mirrors!)
i = 15
while i < n_samples - 15:
    if abs(curv[i]) > 0.016:
        # find local peak
        best = i
        while i < n_samples - 15 and abs(curv[i]) > 0.012:
            if abs(curv[i]) > abs(curv[best]):
                best = i
            i += 1
        hairpins.append((best, s_arr[best], curv[best]))
    else:
        i += 1

print(f'Resampled 1:1 road: {n_samples} pts, exact length = {s_arr[-1]/1000:.2f} km')
print(f'Elevation: start(Shipei) = {ry[0]:.1f}m -> end(Toucheng) = {ry[-1]:.1f}m, max grade = {max(abs(g) for g in grade)*100:.1f}%')
print(f'Detected {len(hairpins)} major bends/hairpins!')
for idx, (pi, ps, pk) in enumerate(hairpins[:12]):
    print(f'  Bend #{idx+1:2d}: s={ps/1000:.2f}km (台9線 {56.5 + ps/1000:.1f}K), elev={ry[pi]:.0f}m, R={1/max(abs(pk),1e-4):.1f}m, dir={"R" if pk>0 else "L"}')

# --- Build Carved Local Mountain Heightmap (240x240) with ZERO Road Penetration Guarantee ---
min_x, max_x = min(rx) - 1800.0, max(rx) + 2600.0
min_z, max_z = min(rz) - 1600.0, max(rz) + 2200.0
LG = 240
dx_l = (max_x - min_x) / (LG - 1)
dz_l = (max_z - min_z) / (LG - 1)
print(f'Local terrain box: X=[{min_x:.0f}, {max_x:.0f}], Z=[{min_z:.0f}, {max_z:.0f}], cell={dx_l:.1f}m x {dz_l:.1f}m')

# Compute road right-vectors so we audit BOTH road edges (-5.5m, 0m, +5.5m)
r_side_x = [0.0] * n_samples
r_side_z = [0.0] * n_samples
for i in range(n_samples):
    i0 = max(0, i - 1); i1 = min(n_samples - 1, i + 1)
    fx = rx[i1] - rx[i0]; fz = rz[i1] - rz[i0]
    fl = math.hypot(fx, fz) or 1.0
    r_side_x[i] = -fz / fl
    r_side_z[i] =  fx / fl

# Pre-index road points into spatial grid for fast carving
CELL = 90.0
buckets = {}
for i in range(n_samples):
    bx = int(math.floor(rx[i] / CELL))
    bz = int(math.floor(rz[i] / CELL))
    buckets.setdefault((bx, bz), []).append(i)

local_h = []
for gz in range(LG):
    z = min_z + gz * dz_l
    bz0 = int(math.floor(z / CELL))
    for gx in range(LG):
        x = min_x + gx * dx_l
        h = get_elev(*xz_to_latlon(x, z))
        bx0 = int(math.floor(x / CELL))
        # Find minimum elevation of ALL nearby road points (critical for stacked Nine Bends hairpins!)
        best_d2 = 95.0 * 95.0
        min_ry = 1e9
        for dbx in (-1, 0, 1):
            for dbz in (-1, 0, 1):
                for ri in buckets.get((bx0 + dbx, bz0 + dbz), ()):
                    dx = x - rx[ri]
                    dz = z - rz[ri]
                    d2 = dx * dx + dz * dz
                    if d2 < 40.0 * 40.0:
                        if ry[ri] < min_ry:
                            min_ry = ry[ri]
                        if d2 < best_d2:
                            best_d2 = d2
                    elif d2 < best_d2:
                        best_d2 = d2
                        if min_ry > 1e8:
                            min_ry = ry[ri]
        if best_d2 < 95.0 * 95.0 and min_ry < 1e8:
            d = math.sqrt(best_d2)
            target = min(h, min_ry - 2.4)
            if d < 32.0:
                h = target
            else:
                t = (d - 32.0) / (95.0 - 32.0)
                t = t * t * (3.0 - 2.0 * t)
                h = target * (1.0 - t) + h * t
        local_h.append(h)

# Exact Triangle-vs-Road Penetration Audit & Elimination!
# Matches the exact triangulation in road_world.js: tri1=(a,d,c), tri2=(a,c,b)
# where a=(x,z), b=(x+1,z), c=(x+1,z+1), d=(x,z+1).
def enforce_zero_clipping(h_arr, N, x0, x1, z0, z1, clearance=1.25, label='local'):
    dx = (x1 - x0) / (N - 1)
    dz = (z1 - z0) / (N - 1)
    # Test left curb (-5.6m), center (0m), and right curb (+5.6m) at EVERY road point (9,903 points!)
    offsets = (-5.6, 0.0, 5.6)
    for it in range(10):
        violations = 0
        for i in range(n_samples):
            ry_lim = ry[i] - clearance
            for off in offsets:
                px = rx[i] + r_side_x[i] * off
                pz = rz[i] + r_side_z[i] * off
                fx = (px - x0) / dx
                fz = (pz - z0) / dz
                if fx < 0 or fx >= N - 1 or fz < 0 or fz >= N - 1:
                    continue
                gx = int(fx); gz = int(fz)
                u = fx - gx; v = fz - gz
                ia = gz * N + gx
                ib = ia + 1
                id_ = ia + N
                ic = id_ + 1
                # Evaluate EXACT rendered triangle plane height at (u, v)!
                if u <= v:
                    # tri (a, d, c): weights wa=1-v, wd=v-u, wc=u
                    tri_h = h_arr[ia] * (1.0 - v) + h_arr[id_] * (v - u) + h_arr[ic] * u
                    verts = (ia, id_, ic)
                else:
                    # tri (a, c, b): weights wa=1-u, wc=v, wb=u-v
                    tri_h = h_arr[ia] * (1.0 - u) + h_arr[ic] * v + h_arr[ib] * (u - v)
                    verts = (ia, ic, ib)
                if tri_h > ry_lim:
                    violations += 1
                    # Lower every vertex of this triangle that sits above ry_lim!
                    for vi in verts:
                        if h_arr[vi] > ry_lim:
                            h_arr[vi] = ry_lim
        if violations == 0:
            print(f'[{label}] Penetration audit PASSED on pass {it+1}: 0 / {n_samples*3} violations!')
            return
    print(f'[{label}] Remaining violations after 10 passes: {violations}')

enforce_zero_clipping(local_h, LG, min_x, max_x, min_z, max_z, clearance=1.35, label='local')

# --- Build Wide Regional Terrain Heightmap (160x160) covering Lanyang Plain + Pacific + Guishan Island ---
WX0, WX1 = -5000.0, 23000.0
WZ0, WZ1 = -6000.0, 22000.0
WG = 160
wide_h = []
guishan_max = 0.0
gx_step = (WX1 - WX0) / (WG - 1)
gz_step = (WZ1 - WZ0) / (WG - 1)
for gz in range(WG):
    z = WZ0 + gz * gz_step
    for gx in range(WG):
        x = WX0 + gx * gx_step
        h = get_elev(*xz_to_latlon(x, z))
        # Authentic Guishan Island (龜山島) broad turtle silhouette (avoid jagged single-cell spike)
        if x > 14000 and x < 21500 and z > -500 and z < 6500:
            # Blend DEM with smooth 3x3 neighborhood average & natural 360m turtle-shell dome
            h_avg = 0.0
            for ox in (-120.0, 0.0, 120.0):
                for oz in (-120.0, 0.0, 120.0):
                    h_avg += max(0.0, get_elev(*xz_to_latlon(x + ox, z + oz)))
            h = h_avg / 9.0
            if h > 15.0:
                h = min(h, 340.0)
            guishan_max = max(guishan_max, h)
        wide_h.append(h)

# Remove free-DEM SRTM/ASTER radar phase-unwrapping spikes/sinkholes (e.g. +863m/-178m glitch in flat Yilan Plain!)
# Uses outer-ring median (radius 3 cells ≈ 528m) so narrow 2-3 cell radar spikes in flat plains are cleanly eliminated
# while real mountains and Guishan Island (>2km wide) remain untouched.
def despike_wide_dem(h_arr, N):
    fixed = 0
    for _pass in range(3):
        updates = []
        for gz in range(3, N - 3):
            for gx in range(3, N - 3):
                idx = gz * N + gx
                h = h_arr[idx]
                ring = []
                for oz in range(-3, 4):
                    for ox in range(-3, 4):
                        if max(abs(ox), abs(oz)) == 3:
                            ring.append(h_arr[(gz + oz) * N + (gx + ox)])
                ring.sort()
                med = ring[len(ring) // 2]
                iqr = ring[int(len(ring) * 0.75)] - ring[int(len(ring) * 0.25)]
                # Flag impossible vertical spike/sinkhole over flat/gentle surroundings (or deep negative land hole)
                if (iqr < 25.0 and abs(h - med) > 45.0) or (iqr < 45.0 and abs(h - med) > 85.0) or (med >= 0.0 and h < -10.0):
                    updates.append((idx, med))
        if not updates:
            break
        for idx, med in updates:
            h_arr[idx] = med
        fixed += len(updates)
    print(f'[wide] DEM radar despike pass cleaned {fixed} anomalous cells.')

despike_wide_dem(wide_h, WG)

# Lower wide terrain inside the higher-resolution local terrain footprint to avoid Z-fighting
for gz in range(WG):
    z = WZ0 + gz * gz_step
    for gx in range(WG):
        x = WX0 + gx * gx_step
        if min_x - 250 < x < max_x + 250 and min_z - 250 < z < max_z + 250:
            wide_h[gz * WG + gx] -= 35.0

enforce_zero_clipping(wide_h, WG, WX0, WX1, WZ0, WZ1, clearance=12.0, label='wide')
print(f'Wide terrain ready ({WG}x{WG}), Guishan Island peak = {guishan_max:.1f}m')

# --- Extract Real OSM Buildings & Taipower High-Voltage Towers along Beiyi Nine Bends ---
osm_buildings = []
osm_towers = []
env_path = os.path.join(DATA_DIR, 'osm_env.json')
if os.path.exists(env_path):
    env = json.load(open(env_path))
    enodes = {e['id']: (e['lat'], e['lon']) for e in env['elements'] if e['type'] == 'node'}
    for e in env['elements']:
        t = e.get('tags', {})
        if e['type'] == 'node' and t.get('power') == 'tower':
            tx, tz = latlon_to_xz(e['lat'], e['lon'])
            ty = get_elev(e['lat'], e['lon'])
            if ty > 5:
                osm_towers.append([round(tx, 1), round(ty, 1), round(tz, 1)])
        elif e['type'] == 'way' and 'building' in t and len(e['nodes']) >= 3:
            pts = [latlon_to_xz(*enodes[nid]) for nid in e['nodes'] if nid in enodes]
            if len(pts) < 3:
                continue
            cx = sum(p[0] for p in pts) / len(pts)
            cz = sum(p[1] for p in pts) / len(pts)
            # Only keep buildings within 600m of road corridor & safely >= 9m off asphalt
            best_d2 = 600.0 * 600.0
            min_road_d2 = 1e9
            for ri in range(0, n_samples, 3):
                dd2 = (cx - rx[ri])**2 + (cz - rz[ri])**2
                if dd2 < min_road_d2: min_road_d2 = dd2
                if dd2 < best_d2: best_d2 = dd2
            if best_d2 >= 600.0 * 600.0 or min_road_d2 < 9.5 * 9.5:
                continue
            # Estimate footprint bounding width/depth & orientation from longest edge
            p0, p1 = pts[0], pts[1]
            yaw = math.atan2(p1[0] - p0[0], p1[1] - p0[1])
            ca, sa = math.cos(-yaw), math.sin(-yaw)
            lxs = [ (p[0]-cx)*ca + (p[1]-cz)*sa for p in pts ]
            lzs = [-(p[0]-cx)*sa + (p[1]-cz)*ca for p in pts ]
            bw = max(4.0, min(24.0, max(lxs) - min(lxs)))
            bd = max(4.0, min(24.0, max(lzs) - min(lzs)))
            levels = float(t.get('building:levels', 2)) if str(t.get('building:levels', '')).isdigit() else 2.0
            bh = max(4.0, min(14.0, levels * 3.4))
            cy = get_elev(*xz_to_latlon(cx, cz))
            style = 1 if t.get('building') in ('roof', 'shed', 'industrial', 'warehouse') else 0
            osm_buildings.append([round(cx,1), round(cy,1), round(cz,1), round(bw,1), round(bh,1), round(bd,1), round(yaw,3), style])

print(f'Extracted real OSM structures: {len(osm_buildings)} buildings, {len(osm_towers)} power towers')

# Quantize and base64-pack for tiny fast JS loading!
road_bin = bytearray()
for i in range(n_samples):
    road_bin.extend(struct.pack('<ffff', rx[i], ry[i], rz[i], bank[i]))

local_bin = struct.pack(f'<{len(local_h)}h', *[max(-32000, min(32000, int(round(v * 10.0)))) for v in local_h])
wide_bin = struct.pack(f'<{len(wide_h)}h', *[max(-32000, min(32000, int(round(v * 10.0)))) for v in wide_h])

def nearest_s(lat, lon):
    tx, tz = latlon_to_xz(lat, lon)
    best_i = min(range(n_samples), key=lambda i: (rx[i]-tx)**2 + (rz[i]-tz)**2)
    return round(s_arr[best_i], 1), round(rx[best_i], 1), round(ry[best_i], 1), round(rz[best_i], 1)

landmarks = [
    {'name': '石牌縣界公園 · 金面大觀', 'en': 'SHIPEI COUNTY LINE (56.5K)', 'km': 56.5, 'data': nearest_s(24.8650, 121.7756)},
    {'name': '九彎十八拐 · 上段觀景彎', 'en': 'UPPER NINE BENDS (59K)', 'km': 59.0, 'data': (2500.0, round(rx[625],1), round(ry[625],1), round(rz[625],1))},
    {'name': '跑馬古道北口 · 蘭陽全景', 'en': 'PAOMA TRAIL OVERLOOK (62K)', 'km': 62.0, 'data': nearest_s(24.8535, 121.7776)},
    {'name': '九彎十八拐 · 下段髮夾群', 'en': 'LOWER HAIRPINS (65K)', 'km': 65.0, 'data': (8500.0, round(rx[min(2125, n_samples-1)],1), round(ry[min(2125, n_samples-1)],1), round(rz[min(2125, n_samples-1)],1))},
    {'name': '頭城二城終點 · 蘭陽平原', 'en': 'TOUCHENG ERCHENG (68.5K)', 'km': round(56.5 + s_arr[-1]/1000, 1), 'data': (round(s_arr[-1],1), round(rx[-1],1), round(ry[-1],1), round(rz[-1],1))},
]

payload = {
    'meta': {
        'title': '台9線 北宜公路 · 石牌縣界 → 九彎十八拐 → 頭城',
        'startKm': 56.5,
        'lengthM': round(s_arr[-1], 1),
        'nPoints': n_samples,
        'ds': DS,
        'startElev': round(ry[0], 1),
        'endElev': round(ry[-1], 1),
        'guishanXZ': [round(v, 1) for v in latlon_to_xz(24.8425, 121.9515)],
    },
    'local': {'n': LG, 'x0': round(min_x, 1), 'x1': round(max_x, 1), 'z0': round(min_z, 1), 'z1': round(max_z, 1)},
    'wide': {'n': WG, 'x0': WX0, 'x1': WX1, 'z0': WZ0, 'z1': WZ1},
    'landmarks': landmarks,
    'hairpins': [[pi, round(ps, 1), round(pk, 5)] for pi, ps, pk in hairpins],
    'buildings': osm_buildings,
    'towers': osm_towers,
    'roadB64': base64.b64encode(road_bin).decode('ascii'),
    'localB64': base64.b64encode(local_bin).decode('ascii'),
    'wideB64': base64.b64encode(wide_bin).decode('ascii'),
}

with open(OUT_JS, 'w') as f:
    f.write('// Auto-generated 1:1 Beiyi Highway (Shipei -> Nine Bends -> Toucheng) from OSM + Open DEM\n')
    f.write('export const BEIYI_DATA = ' + json.dumps(payload, ensure_ascii=False, separators=(',', ':')) + ';\n')

print(f'Wrote {OUT_JS}: {os.path.getsize(OUT_JS)/1024:.1f} KB')
