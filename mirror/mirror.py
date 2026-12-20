#!/usr/bin/env python3
"""Copia de a poco las imágenes del catálogo de myl-coleccion a webp/<edición>/<número>.webp.

Cada corrida baja hasta LIMIT imágenes, una cada DELAY segundos, para no cargar myl.cl. Una edición
cuyas primeras PROBE imágenes no existen (las 9 más viejas en api.myl.cl) se saltea en esa corrida.
"""
import io
import json
import os
import subprocess
import time
import urllib.error
import urllib.request
from pathlib import Path

from PIL import Image

CATALOG = 'https://lucasp90.github.io/myl-coleccion/catalog.json'
OUT = Path('webp')
FAILED = Path('mirror/failed.txt')
LIMIT = int(os.environ.get('LIMIT', 400))
DELAY = float(os.environ.get('DELAY', 1.5))
PROBE = 5
WIDTH = 360
UA = 'myl-coleccion-mirror (+https://github.com/lucasp90/mitos-y-leyendas-cards)'


def get(url):
    req = urllib.request.Request(url, headers={'User-Agent': UA})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read()


def main():
    catalog = json.loads(get(CATALOG))
    # El workflow hace checkout sin webp/ (crece mucho): lo que ya está se lee del índice de git.
    existing = set(subprocess.run(['git', 'ls-tree', '-r', '--name-only', 'HEAD', '--', str(OUT)],
                                  capture_output=True, text=True, check=True).stdout.split())
    failed = set(FAILED.read_text().split()) if FAILED.exists() else set()
    todo = {}
    for p in catalog['printings']:
        # p[11] == '': carta sin imagen usable; p[12]: número de api.myl.cl cuando difiere del impreso.
        if len(p) > 11 and p[11] == '':
            continue
        edition, number = p[1], p[12] if len(p) > 12 else p[2]
        key = f'{edition}/{number}'
        path = OUT / f'{key}.webp'
        if key in failed or str(path) in existing or path.exists():
            continue
        todo.setdefault(key, p[11] if len(p) > 11 and p[11] else f'https://api.myl.cl/static/cards/{edition}/{number}.png')

    print(f'Faltan {len(todo)} imágenes; esta corrida baja hasta {LIMIT}.')
    saved = tried = 0
    misses = {}  # 404 seguidos por edición: tras PROBE, el resto de la edición se saltea en esta corrida
    for key, url in todo.items():
        edition = key.split('/')[0]
        if tried >= LIMIT:
            break
        if misses.get(edition, 0) >= PROBE:
            continue
        tried += 1
        try:
            image = Image.open(io.BytesIO(get(url))).convert('RGBA')
        except urllib.error.HTTPError as e:
            # Las que no existen no se reintentan; los errores temporales sí, en la próxima corrida.
            if e.code in (403, 404, 410):
                failed.add(key)
                misses[edition] = misses.get(edition, 0) + 1
            print(f'{key}: HTTP {e.code} {url}')
            continue
        except Exception as e:  # noqa: BLE001
            print(f'{key}: {e} {url}')
            continue
        finally:
            time.sleep(DELAY)
        misses[edition] = -LIMIT
        image.thumbnail((WIDTH, WIDTH * 2), Image.LANCZOS)
        dest = OUT / f'{key}.webp'
        dest.parent.mkdir(parents=True, exist_ok=True)
        image.save(dest, 'WEBP', quality=75)
        saved += 1

    FAILED.write_text(''.join(f'{k}\n' for k in sorted(failed)))
    print(f'Guardadas {saved}; {len(failed)} no existen en el origen.')


if __name__ == '__main__':
    main()
