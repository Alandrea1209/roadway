#!/usr/bin/env python3
"""Bundle the modular pure WebGL2 Beiyi Highway prototype into a single zero-dependency standalone HTML file."""
import os, re

ROOT = '/home/antigravity/beiyi-touge'
OUT = os.path.join(ROOT, 'dist', 'beiyi_touge_standalone.html')
os.makedirs(os.path.dirname(OUT), exist_ok=True)

ORDER = [
    'src/beiyi_data.js',
    'src/pinglin_data.js',
    'src/corridor_meta.js',
    'src/glx.js',
    'src/shaders.js',
    'src/jdm_car.js',
    'src/glb_car.js',
    'src/road_world.js',
    'src/physics.js',
    'src/audio.js',
    'src/cockpits.js',
    'src/cockpit3d.js',
    'src/main.js',
]

def strip_module_syntax(src):
    # Remove relative import statements (single or multi-line)
    src = re.sub(r'^\s*import\s+[\s\S]*?from\s+[\'"]\.\/[^\'"]+[\'"];?\s*$', '', src, flags=re.MULTILINE)
    # Remove leading `export ` keywords
    src = re.sub(r'^export\s+(?=(const|let|var|function|class)\b)', '', src, flags=re.MULTILINE)
    return src

chunks = []
for rel in ORDER:
    with open(os.path.join(ROOT, rel), 'r', encoding='utf-8') as f:
        chunks.append(f'// === {rel} ===\n' + strip_module_syntax(f.read()))
chunks.append('\nwindow.__BEIYI_STANDALONE__ = true;\nbootBeiyiGame();\n')

bundle_js = '\n'.join(chunks)

with open(os.path.join(ROOT, 'index.html'), 'r', encoding='utf-8') as f:
    html = f.read()

script_tag = f'<script type="module">\n{bundle_js}\n</script>'
html_out = re.sub(r'<script type="module">[\s\S]*?</script>', lambda _: script_tag, html)

with open(OUT, 'w', encoding='utf-8') as f:
    f.write(html_out)

print(f'Bundled standalone HTML: {OUT} ({os.path.getsize(OUT)/1024:.1f} KB)')
