"""The backend's copy of the page's two text rules gives the page's output.

``tests/fixtures/shopper-parity.json`` holds each case with what the TypeScript
copy returned (``ui/tests/shopperParity.test.ts`` checks that side). A rule edited
in one copy only fails here or there.
"""

from __future__ import annotations

import json
import unittest
from pathlib import Path

from backend.shopper_context import _safe_url, format_advisor_message, parse_pick_blocks

CASES = json.loads(
    (Path(__file__).resolve().parent / "fixtures" / "shopper-parity.json").read_text("utf-8")
)


class TestParityWithThePage(unittest.TestCase):
    def test_format_matches_advisor_context_ts(self) -> None:
        self.assertGreater(len(CASES["format"]), 5)
        for case in CASES["format"]:
            ctx = case["ctx"]
            with self.subTest(case=case["name"]):
                got = format_advisor_message(
                    case["ask"],
                    ctx["preferences"],
                    ctx["preferenceTotal"],
                    ctx["ranked"],
                    ctx["sites"],
                    ctx["history"],
                )
                self.assertEqual(got, case["expected"])
                if got is not None:
                    self.assertLessEqual(len(got.encode("utf-16-le")) // 2, 6000 + 500 + 2)

    def test_parse_matches_pick_block_ts(self) -> None:
        self.assertGreater(len(CASES["parse"]), 10)
        for case in CASES["parse"]:
            with self.subTest(case=case["name"]):
                self.assertEqual(parse_pick_blocks(case["text"]), case["expected"])


class TestLoneSurrogates(unittest.TestCase):
    """``wellFormed``'s rule. Not in the shared file: Vite's JSON import refuses a
    lone ``\\ud83d`` escape, so the page side is pinned by ``pickBlock.test.ts``."""

    def test_a_lone_half_becomes_the_replacement_character(self) -> None:
        self.assertEqual(
            format_advisor_message("socks \ud83d now", [], 0, False, [], []), "socks \ufffd now"
        )
        block = (
            '```personal-shopper\n{"problem": "half \\ud83d", '
            '"products": [{"name": "\\ude00x"}]}\n```'
        )
        self.assertEqual(
            parse_pick_blocks(block)["blocks"][0]["entry"],
            {"problem": "half \ufffd", "advice": "", "products": [{"name": "\ufffdx"}]},
        )


class TestTheStricterLink(unittest.TestCase):
    """Links the browser repairs are refused here; none is ever widened."""

    def test_refused(self) -> None:
        for url in (
            "https://a b.com/",
            "https:example.com",
            "https://user@evil.example/",
            "https:\\\\e.com",
            "ftp://e.com/",
            "https://",
            "https://e.com:99999/",
        ):
            with self.subTest(url=url):
                self.assertIsNone(_safe_url(url))


if __name__ == "__main__":
    unittest.main()
