import csv
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
from build_gift_pairs import build_pairs, expanded_copies, gift_rows


class GiftPairingTests(unittest.TestCase):
    def test_current_pairs_have_no_warnings_or_avoidable_conflicts(self):
        rows = gift_rows(ROOT / 'data/gifts.csv')
        by_name = {row['name']: row for row in rows}
        pairs, warnings = build_pairs(expanded_copies(rows))
        self.assertEqual(warnings, [])
        for pair in pairs:
            if pair['back-kind'] != 'gift':
                continue
            front, back = by_name[pair['front-name']], by_name[pair['back-name']]
            with self.subTest(front=front['name'], back=back['name']):
                self.assertFalse(front['Gift/Commod'] == back['Gift/Commod'] == 'C')
                if front['alliance categ'] and back['alliance categ']:
                    self.assertNotEqual(front['alliance categ'], back['alliance categ'])
        self.assertTrue(any(pair['front-name'] == 'CAT' and pair['back-kind'] == 'art' and pair['back-name'] == 'BABOON' for pair in pairs))


if __name__ == '__main__':
    unittest.main()
