"""Lee y escribe data/, la fuente de verdad del catálogo. Una carta por línea, para que el diff muestre solo lo que cambió."""
import json
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"
LISTS = ("races", "rarities", "types")


def dumps_rows(rows):
    """Mismo formato que escribe el gestor (web/cartas-datos.js de myl-coleccion)."""
    return "[\n" + ",\n".join(json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in rows) + "\n]\n"


def to_cards(compact):
    """Catálogo compacto → {producto: [carta]}, con nombres en lugar de ids de raza, rareza y tipo."""
    saga_of = {i: saga for saga, ids in compact["sagas"].items() for i in ids}
    lists = {key: {int(i): name for i, name in compact[key].items()} for key in LISTS}
    out = {}
    for row in compact["printings"]:
        pid, product, number, name, rarity, race, type_, cost, damage, ability, flavour = row[:11]
        card = {
            "id": pid, "number": number, "name": name,
            "type": lists["types"].get(type_), "race": lists["races"].get(race), "rarity": lists["rarities"].get(rarity),
            "saga": saga_of.get(pid), "cost": cost, "damage": damage, "ability": ability, "flavour": flavour,
            "total": compact["totals"].get(str(pid)),
            "image": row[11] if len(row) > 11 else None, "key": row[12] if len(row) > 12 else None,
        }
        out.setdefault(product, []).append({k: v for k, v in card.items() if v is not None})
    return out


def to_products(compact):
    return [
        {k: v for k, v in {"id": i, "title": title, "block": block, "total": total}.items() if v is not None}
        for i, title, _, total, block in compact["editions"]
    ]


def read():
    products = json.loads((DATA / "productos.json").read_text("utf-8"))
    lists = json.loads((DATA / "listas.json").read_text("utf-8"))
    cards = {int(f.stem): json.loads(f.read_text("utf-8")) for f in (DATA / "cartas").glob("*.json")}
    return products, lists, cards


def write(products, lists, cards):
    (DATA / "cartas").mkdir(parents=True, exist_ok=True)
    (DATA / "productos.json").write_text(dumps_rows(products), "utf-8")
    (DATA / "listas.json").write_text(json.dumps(lists, ensure_ascii=False, indent=2) + "\n", "utf-8")
    for product, rows in cards.items():
        (DATA / "cartas" / f"{product}.json").write_text(dumps_rows(rows), "utf-8")
