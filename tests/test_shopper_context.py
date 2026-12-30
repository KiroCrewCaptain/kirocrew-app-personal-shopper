"""The backend's copy of the page's two text rules gives the page's output.

``tests/fixtures/shopper-parity.json`` holds each case with what the TypeScript
copy returned (``ui/tests/shopperParity.test.ts`` checks that side). A rule edited
in one copy only fails here or there.
"""

from __future__ import annotations

import json
import time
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


class TestReviewCases(unittest.TestCase):
    """Cases from the review of #9 at 5d3aa6b."""

    def test_a_309_digit_price_is_no_price_in_a_history_line(self) -> None:
        row = {"problem": "p", "products": [{"name": "n", "price": 10**309}]}
        got = format_advisor_message("", [], 0, False, [], [row])
        self.assertIn("- p -> n\n", got)

    def test_a_long_space_run_is_trimmed_at_once(self) -> None:
        start = time.perf_counter()
        self.assertEqual(
            parse_pick_blocks("{" + " " * 49_990 + "x"), {"ok": False, "error": "no_block"}
        )
        # The backtracking pattern this replaced took seconds here.
        self.assertLess(time.perf_counter() - start, 0.5)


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
            "https://[::1]:8443/x",
            "https://a|b.com/",
            "https://bücher.example/",
        ):
            with self.subTest(url=url):
                self.assertIsNone(_safe_url(url))


if __name__ == "__main__":
    unittest.main()
