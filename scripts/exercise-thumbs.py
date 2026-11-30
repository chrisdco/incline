"""Build static exercise thumbnails (first GIF frame -> 128 px WebP).

List rows used to load the full animated GIF (~280 KB) for a 44 dp thumb, and
the image disk cache kept every one. These stills are ~3-5 KB and are served
from this repo via jsDelivr (see src/lib/exercise-thumbs.ts).

Run: python -I scripts/exercise-thumbs.py   (needs Pillow; idempotent)
Then commit cdn/exercise-thumbs and bump THUMBS_REF to that commit.
"""
import io, json, os, subprocess, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
from PIL import Image, ImageOps

SRC = 'https://cdn.jsdelivr.net/gh/JahelCuadrado/ExerciseGymGifsDB@v1.1.0/'
OUT = os.path.join(os.path.dirname(__file__), '..', 'cdn', 'exercise-thumbs')
SIZE = 128

def gif_paths():
    raw = subprocess.check_output(['gh', 'api', 'repos/JahelCuadrado/ExerciseGymGifsDB/git/trees/v1.1.0?recursive=1'])
    return [t['path'] for t in json.loads(raw)['tree'] if t['path'].endswith('.gif')]

def build(path):
    dest = os.path.join(OUT, path[:-4] + '.webp')
    if os.path.exists(dest):
        return 'skip'
    with urllib.request.urlopen(SRC + path, timeout=60) as r:
        im = Image.open(io.BytesIO(r.read()))
        im.seek(0)
        frame = ImageOps.fit(im.convert('RGB'), (SIZE, SIZE), Image.LANCZOS)
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    frame.save(dest, 'WEBP', quality=60, method=6)
    return 'ok'

def main():
    paths = gif_paths()
    fails = []
    def run(p):
        try:
            return build(p)
        except Exception as e:  # report, keep going
            fails.append((p, str(e)))
            return 'fail'
    with ThreadPoolExecutor(16) as pool:
        results = list(pool.map(run, paths))
    print({k: results.count(k) for k in set(results)}, 'of', len(paths))
    for p, e in fails[:10]:
        print('FAIL', p, e)
    sys.exit(1 if fails else 0)

if __name__ == '__main__':
    main()
