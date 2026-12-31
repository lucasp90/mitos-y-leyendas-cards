import copy
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import datos
from importar import merge

LISTS = {"races": {"1": "Faraón"}, "rarities": {"4": "Real"}, "types": {"1": "Aliado"}, "sagas": ["Helénica"]}


def data(cards, products=({"id": 21, "title": "Dominios de Ra", "block": "PB"},), lists=LISTS):
    return [*products], copy.deepcopy(lists), copy.deepcopy(cards)


class MergeTest(unittest.TestCase):
    def test_no_pisa_lo_corregido_ni_lo_oculto(self):
        mine = {21: [{"id": 5, "number": "1", "name": "Ramses II"}, {"id": 6, "number": "2", "name": "Isis", "hidden": True}]}
        current = data(mine)
        added, _ = merge(current, data({21: [{"id": 5, "number": "1", "name": "Ramses ll"}, {"id": 6, "number": "2", "name": "Isis"}]}))
        self.assertEqual(added, [])
        self.assertEqual(current[2], mine)

    def test_suma_carta_producto_y_raza_nuevos(self):
        current = data({21: []})
        new = {"id": 7, "number": "1", "name": "Oni", "race": "Oni", "saga": "Halloween"}
        lists = {**LISTS, "races": {"1": "Oni"}}
        added, _ = merge(current, data({30: [new]}, [{"id": 30, "title": "Shogun", "block": "PB"}], lists))
        self.assertEqual(added, [(30, new)])
        self.assertEqual([p["id"] for p in current[0]], [21, 30])
        self.assertEqual(current[1]["races"], {"1": "Faraón", "2": "Oni"})
        self.assertIn("Halloween", current[1]["sagas"])

    def test_saltea_la_que_ya_se_cargo_a_mano(self):
        current = data({21: [{"id": 1799000000, "number": "9", "name": "Anubis"}]})
        added, skipped = merge(current, data({21: [{"id": 8, "number": "9", "name": "ANUBIS"}]}))
        self.assertEqual((added, len(skipped)), ([], 1))


class FormatTest(unittest.TestCase):
    def test_una_carta_por_linea_sin_escapar_tildes(self):
        self.assertEqual(datos.dumps_rows([{"id": 1, "name": "Faraón"}, {"id": 2}]), '[\n{"id":1,"name":"Faraón"},\n{"id":2}\n]\n')


if __name__ == "__main__":
    unittest.main()
