"""The text the person and the advisor read names only parts the page has.

The page's parts are **Ask**, **Saved picks** (with **Add picks from a chat**)
and **About me**. The old page had a Preferences, Sites and History tab and a
"Start advisor conversation" button; an advisor told to send the person to
those would point at nothing. This scans every place that text lives: the
advisor's prompt, its skill, the app's listing, the page's English catalog and
the saved-notes headings the page stages into the chat (and their Python copy).
"""

from __future__ import annotations

import json
import re
import unittest
from pathlib import Path

APP_ROOT = Path(__file__).resolve().parent.parent

GONE = [
    r"Start advisor conversation",
    r"Save picks from a chat",
    r"History tab",
    r"History →",
    r"Preferences tab",
    r"Sites tab",
    r"Sites list",
    r"from my History",
    r"Preferences, Sites and History",
]


def _texts() -> dict[str, str]:
    advisor = json.loads((APP_ROOT / "agents" / "advisor.json").read_text(encoding="utf-8"))
    app = json.loads((APP_ROOT / "app.json").read_text(encoding="utf-8"))
    en = json.loads((APP_ROOT / "ui" / "i18n" / "en.json").read_text(encoding="utf-8"))
    return {
        "agents/advisor.json prompt": advisor["prompt"],
        "skills/personal-shopper/SKILL.md": (APP_ROOT / "skills" / "personal-shopper" / "SKILL.md").read_text(
            encoding="utf-8"
        ),
        "app.json": json.dumps(app, ensure_ascii=False),
        "ui/i18n/en.json": json.dumps(en, ensure_ascii=False),
        "ui/src/advisorContext.ts": (APP_ROOT / "ui" / "src" / "advisorContext.ts").read_text(encoding="utf-8"),
        "backend/shopper_context.py": (APP_ROOT / "backend" / "shopper_context.py").read_text(encoding="utf-8"),
    }


class TestPageNames(unittest.TestCase):
    def test_no_text_points_at_a_removed_tab_or_button(self) -> None:
        for where, text in _texts().items():
            for gone in GONE:
                with self.subTest(where=where, name=gone):
                    self.assertIsNone(re.search(re.escape(gone), text), f"{where} still says {gone!r}")

    def test_the_advisor_points_at_the_current_names(self) -> None:
        prompt = _texts()["agents/advisor.json prompt"]
        self.assertIn('Saved picks → "Add picks from a chat"', prompt)
        self.assertIn("About me", prompt)


if __name__ == "__main__":
    unittest.main()
