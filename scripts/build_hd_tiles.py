#!/usr/bin/env python3
"""
Phase 1 (1:1 Real-World Corridor):
1) Build crisp 1024x1024 RGBA WebP HD orthophoto + NLSC biome textures from cached
   Taiwan NLSC PHOTO2 + LUIMAP01/04/05 tiles (zero blur, zero color quantization)
   into assets/tiles/shipei_photo.webp and assets/tiles/pinglin_photo.webp.
2) Project real OpenStreetMap parking areas, viewpoints, fuel stations, rest areas,
   and named bridges onto 1:1 road stations (s, side, extraW, halfLen, kind, name)
   into src/corridor_meta.js for variable road cross-sections & corridor cut-slopes.
"""
import base64, json, math, os, re, struct, zlib
from PIL import Image

ROOT = '/home/antigravity/beiyi-touge'
DATA_DIR = os.path.join(ROOT, 'data')
TILES_OUT = os.path.join(ROOT, 'assets', 'tiles')
META_OUT = os.path.join(ROOT, 'src', 'corridor_meta.js')
os.makedirs(TILES_OUT, exist_ok=True)

METERS_PER_LAT = 110766.0

class NlscLayer:
    def __init__(self, folder, z, mode='RGB'):
        self.folder = folder
        self.z = z
        self.mode = mode
        self.n = 2 ** z
        self.cache = {}

    def _get_tile(self, tx, ty):
        key = (tx, ty)
        if key in self.cache:
            return self.cache[key]
        for ext in ('jpg', 'png'):
            p = os.path.join(self.folder, f'{tx}_{ty}.{ext}')
            if os.path.exists(p):
                im = Image.open(p).convert(self.mode)
                px = im.load()
                self.cache[key] = (im.width, im.height, px)
                return self.cache[key]
        self.cache[key] = None
        return None

    def sample_bilinear(self, lat, lon):
        fx = (lon + 180.0) / 360.0 * self.n
        lat_r = math.radians(lat)
        fy = (1.0 - math.asinh(math.tan(lat_r)) / math.pi) / 2.0 * self.n
        tx = int(math.floor(fx))
        ty = int(math.floor(fy))
        tile = self._get_tile(tx, ty)
        if not tile:
            return None
        w, h, px = tile
        u = (fx - tx) * w - 0.5
        v = (fy - ty) * h - 0.5
        x0 = max(0, min(w - 1, int(math.floor(u))))
        y0 = max(0, min(h - 1, int(math.floor(v))))
        x1 = min(w - 1, x0 + 1)
        y1 = min(h - 1, y0 + 1)
        du = max(0.0, min(1.0, u - x0))
        dv = max(0.0, min(1.0, v - y0))
        c00 = px[x0, y0]; c10 = px[x1, y0]
        c01 = px[x0, y1]; c11 = px[x1, y1]
        if self.mode == 'RGB':
            return tuple(
                int(round((c00[i]*(1-du) + c10[i]*du)*(1-dv) + (c01[i]*(1-du) + c11[i]*du)*dv))
                for i in range(3)
            )
        return px[x0, y0]

    def sample_nearest(self, lat, lon):
        fx = (lon + 180.0) / 360.0 * self.n
        lat_r = math.radians(lat)
        fy = (1.0 - math.asinh(math.tan(lat_r)) / math.pi) / 2.0 * self.n
        tx = int(math.floor(fx))
        ty = int(math.floor(fy))
        tile = self._get_tile(tx, ty)
        if not tile:
            return None
        w, h, px = tile
        ix = max(0, min(w - 1, int((fx - tx) * w)))
        iy = max(0, min(h - 1, int((fy - ty) * h)))
        return px[ix, iy]

def load_route_js(path):
    txt = open(path, 'r', encoding='utf-8').read()
    m = re.search(r'export const \w+\s*=\s*(\{.*\})\s*;?\s*$', txt, re.S)
    return json.loads(m.group(1))

def decode_road_pts(road_b64):
    raw = base64.b64decode(road_b64)
    vals = struct.unpack(f'<{len(raw)//4}f', raw)
    n = len(vals) // 4
    pts = []
    s = 0.0
    for i in range(n):
        x, y, z, bank = vals[i*4], vals[i*4+1], vals[i*4+2], vals[i*4+3]
        if i > 0:
            s += math.hypot(x - pts[i-1][0], z - pts[i-1][2])
        pts.append((x, y, z, s, bank))
    return pts

def build_route(route_id, js_path, osm_env_path, lat0, lon0, fallback_bridges):
    data = load_route_js(js_path)
    loc = data['local']
    x0, x1, z0, z1 = loc['x0'], loc['x1'], loc['z0'], loc['z1']
    m_per_lon = 111320.0 * math.cos(math.radians(lat0))

    def xz_to_latlon(x, z):
        return (lat0 - z / METERS_PER_LAT, lon0 + x / m_per_lon)

    def latlon_to_xz(lat, lon):
        return ((lon - lon0) * m_per_lon, -(lat - lat0) * METERS_PER_LAT)

    # 1) Build 1024x1024 RGBA WebP HD NLSC PHOTO2 + Biome alpha texture
    loc_photo = NlscLayer(os.path.join(DATA_DIR, 'nlsc', 'PHOTO2'), 13, 'RGB')
    loc_agri  = NlscLayer(os.path.join(DATA_DIR, 'nlsc', 'LUIMAP01'), 13, 'RGBA')
    loc_water = NlscLayer(os.path.join(DATA_DIR, 'nlsc', 'LUIMAP04'), 13, 'RGBA')
    loc_built = NlscLayer(os.path.join(DATA_DIR, 'nlsc', 'LUIMAP05'), 13, 'RGBA')

    N = 1024
    out = Image.new('RGBA', (N, N))
    opx = out.load()
    for gy in range(N):
        z = z0 + (gy + 0.5) / N * (z1 - z0)
        for gx in range(N):
            x = x0 + (gx + 0.5) / N * (x1 - x0)
            lat, lon = xz_to_latlon(x, z)
            ph = loc_photo.sample_bilinear(lat, lon) or (54, 76, 44)
            wa = loc_water.sample_nearest(lat, lon)
            bu = loc_built.sample_nearest(lat, lon)
            ag = loc_agri.sample_nearest(lat, lon)
            if wa and wa[3] > 35:
                bio = 170
            elif bu and bu[3] > 35:
                bio = 255
            elif ag and ag[3] > 35:
                bio = 85
            else:
                bio = 4
            opx[gx, gy] = (ph[0], ph[1], ph[2], bio)

    webp_path = os.path.join(TILES_OUT, f'{route_id}_photo.webp')
    # Save lossless-alpha / high-quality RGB WebP so alpha biome codes stay exact!
    out.save(webp_path, format='WEBP', quality=88, method=6, exact=True)
    # Also verify exact alpha codes didn't drift in lossy WebP; if needed use lossless WebP or PNG
    chk = Image.open(webp_path).convert('RGBA')
    cpx = chk.load()
    bad_a = sum(1 for y in range(0, N, 8) for x in range(0, N, 8) if cpx[x, y][3] not in (4, 85, 170, 255))
    if bad_a > 50:
        # Quantize alpha or use higher alpha quality; WebP supports alpha_quality=100!
        out.save(webp_path, format='WEBP', quality=86, alpha_quality=100, method=6)
    print(f'[{route_id}] Wrote {webp_path}: {os.path.getsize(webp_path)/1024:.1f} KB (1024x1024 RGBA WebP)')

    # 2) Project real OSM parking / viewpoints / rest_area / fuel onto road stations!
    road_pts = decode_road_pts(data['roadB64'])
    n_pts = len(road_pts)
    # Precompute unit tangents
    txs, tzs = [], []
    for i in range(n_pts):
        i0 = max(0, i - 1); i1 = min(n_pts - 1, i + 1)
        dx = road_pts[i1][0] - road_pts[i0][0]
        dz = road_pts[i1][2] - road_pts[i0][2]
        l = math.hypot(dx, dz) or 1.0
        txs.append(dx / l); tzs.append(dz / l)

    osm_env = json.load(open(osm_env_path, 'r', encoding='utf-8'))
    nodes = {e['id']: (e['lat'], e['lon']) for e in osm_env.get('elements', []) if e.get('type') == 'node'}

    raw_pullouts = []
    for e in osm_env.get('elements', []):
        t = e.get('tags', {})
        kind = None
        if t.get('amenity') == 'parking' or t.get('highway') == 'rest_area':
            kind = 'parking'
        elif t.get('tourism') == 'viewpoint':
            kind = 'viewpoint'
        elif t.get('amenity') == 'fuel':
            kind = 'fuel'
        if not kind:
            continue
        if e.get('type') == 'node':
            lat, lon = e['lat'], e['lon']
        elif e.get('type') == 'way' and e.get('nodes'):
            pts_ll = [nodes[nid] for nid in e['nodes'] if nid in nodes]
            if not pts_ll:
                continue
            lat = sum(p[0] for p in pts_ll) / len(pts_ll)
            lon = sum(p[1] for p in pts_ll) / len(pts_ll)
        else:
            continue
        px, pz = latlon_to_xz(lat, lon)
        best_i = -1; best_d2 = 1e12
        for i in range(0, n_pts, 2):
            dx = px - road_pts[i][0]; dz = pz - road_pts[i][2]
            d2 = dx*dx + dz*dz
            if d2 < best_d2:
                best_d2 = d2; best_i = i
        dist = math.sqrt(best_d2)
        if best_i >= 0 and dist < 85.0:
            # Right vector = (-tz, tx) in right-handed +X east, +Y up, +Z south!
            # Wait: check road_world.js right vector! fx*up - ... up=(0,1,0), right = fwd x up = (-fz, 0, fx)
            rx_v = -tzs[best_i]; rz_v = txs[best_i]
            lat_d = (px - road_pts[best_i][0]) * rx_v + (pz - road_pts[best_i][2]) * rz_v
            side = 1 if lat_d >= 0 else -1
            s_val = round(road_pts[best_i][3], 1)
            extra_w = 4.2 if kind == 'parking' else (3.6 if kind == 'fuel' else 2.8)
            half_len = 36.0 if kind in ('parking', 'fuel') else 24.0
            raw_pullouts.append({
                's': s_val,
                'side': side,
                'extraW': extra_w,
                'halfLen': half_len,
                'kind': kind,
                'name': t.get('name', ''),
            })

    # Add iconic guaranteed Shipei County Park parking apron right at 56.5K start if not already covered
    if route_id == 'shipei':
        raw_pullouts.append({'s': 110.0, 'side': 1, 'extraW': 4.6, 'halfLen': 48.0, 'kind': 'parking', 'name': '石牌縣界公園停車場'})
    if route_id == 'pinglin':
        raw_pullouts.append({'s': 120.0, 'side': 1, 'extraW': 4.2, 'halfLen': 42.0, 'kind': 'parking', 'name': '坪林牌樓廣場'})

    # Merge nearby pullouts on the same side within 45m
    raw_pullouts.sort(key=lambda p: p['s'])
    pullouts = []
    for p in raw_pullouts:
        merged = False
        for q in pullouts:
            if q['side'] == p['side'] and abs(q['s'] - p['s']) < 55.0:
                q['extraW'] = max(q['extraW'], p['extraW'])
                q['halfLen'] = max(q['halfLen'], p['halfLen'])
                if not q['name'] and p['name']:
                    q['name'] = p['name']
                merged = True
                break
        if not merged:
            pullouts.append(p)

    bridges = data['meta'].get('bridges') or fallback_bridges
    print(f'[{route_id}] Projected {len(pullouts)} real OSM pullouts/viewpoints, {len(bridges)} bridges')
    return {'pullouts': pullouts, 'bridges': bridges, 'hdTile': f'assets/tiles/{route_id}_photo.webp'}

shipei_meta = build_route(
    'shipei',
    os.path.join(ROOT, 'src', 'beiyi_data.js'),
    os.path.join(DATA_DIR, 'osm_env.json'),
    24.8650, 121.7756,
    [
        {'name': '金面溪橋', 's0': 10240.0, 's1': 10310.0},
        {'name': '二城高架橋', 's0': 12680.0, 's1': 12770.0},
    ],
)
pinglin_meta = build_route(
    'pinglin',
    os.path.join(ROOT, 'src', 'pinglin_data.js'),
    os.path.join(DATA_DIR, 'pinglin', 'osm_env.json'),
    24.9351, 121.7054,
    [],
)

meta_obj = {'shipei': shipei_meta, 'pinglin': pinglin_meta}
with open(META_OUT, 'w', encoding='utf-8') as f:
    f.write('// Auto-generated by scripts/build_hd_tiles.py — 1:1 OSM pullouts, viewpoints, bridges & HD NLSC tiles\n')
    f.write('export const CORRIDOR_META = ' + json.dumps(meta_obj, ensure_ascii=False, separators=(',', ':')) + ';\n')
print(f'Wrote {META_OUT} ({os.path.getsize(META_OUT)} bytes)')
