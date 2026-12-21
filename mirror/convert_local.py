#!/usr/bin/env python3
"""Convierte PNGs locales de cards/<carpeta>/ a webp/<edición>/<número>.webp.

Usa los números de catalog.json para mapear cada archivo local (incluyendo ceros
a la izquierda como 000.png -> 0.webp o prefijos como rac-003.png -> 003.webp)
con los mismos parámetros que mirror/mirror.py (360 px, WebP q75).
"""
import json
import re
import urllib.request
from pathlib import Path

from PIL import Image, UnidentifiedImageError

CATALOG = 'https://lucasp90.github.io/myl-coleccion/catalog.json'
CARDS_DIR = Path('cards')
OUT = Path('webp')
WIDTH = 360
UA = 'myl-coleccion-mirror (+https://github.com/lucasp90/mitos-y-leyendas-cards)'

LOCAL_FOLDERS = {
    '35_aniversario_ra': 3264,
    '18_coleccion-racial-2023': 2706,
    '17_relatos-espada-sagrada': 1002,
}


def load_catalog_numbers():
    req = urllib.request.Request(CATALOG, headers={'User-Agent': UA})
    with urllib.request.urlopen(req, timeout=30) as r:
        cat = json.loads(r.read())
    nums_by_ed = {}
    for p in cat['printings']:
        ed = p[1]
        num = str(p[12] if len(p) > 12 else p[2])
        nums_by_ed.setdefault(ed, set()).add(num)
    return nums_by_ed


def match_number(stem, valid_nums):
    if stem in valid_nums:
        return stem
    if stem.isdigit():
        stripped = stem.lstrip('0') or '0'
        if stripped in valid_nums:
            return stripped
        padded = stem.zfill(3)
        if padded in valid_nums:
            return padded
    m = re.match(r'^[a-zA-Z]+-(\d+)$', stem)
    if m:
        digits = m.group(1)
        for cand in (digits, digits.zfill(3), digits.lstrip('0') or '0'):
            if cand in valid_nums:
                return cand
    return None


def main():
    nums_by_ed = load_catalog_numbers()
    converted = 0
    for folder, ed_id in LOCAL_FOLDERS.items():
        src_dir = CARDS_DIR / folder
        if not src_dir.is_dir():
            continue
        valid_nums = nums_by_ed.get(ed_id, set())
        ed_converted = 0
        for src in sorted(src_dir.iterdir()):
            if src.suffix.lower() not in ('.png', '.jpg', '.jpeg', '.webp'):
                continue
            num = match_number(src.stem, valid_nums)
            if not num:
                continue
            dest = OUT / str(ed_id) / f'{num}.webp'
            if dest.exists():
                continue
            try:
                image = Image.open(src).convert('RGBA')
            except (UnidentifiedImageError, OSError) as exc:
                print(f'  omitida {src}: {exc}')
                continue
            image.thumbnail((WIDTH, WIDTH * 2), Image.LANCZOS)
            dest.parent.mkdir(parents=True, exist_ok=True)
            image.save(dest, 'WEBP', quality=75)
            ed_converted += 1
            converted += 1
        print(f'{folder} -> webp/{ed_id}/: {ed_converted} nuevas')
    print(f'Total convertidas: {converted}')


if __name__ == '__main__':
    main()
