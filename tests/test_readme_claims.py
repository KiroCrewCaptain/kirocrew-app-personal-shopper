"""What the README tells a reader about where their saved data goes.

The page stages saved preferences, stores and History into a chat message, so
the README must not say the advisor cannot see them, must say that the text
leaves only on send, and must say that once sent Kiro Crew memory may keep it
(deleting it in the app does not remove that copy). Pictures captured before
this change still show the old notes, so the README must say they are older.
"""

from __future__ import annotations

import re
import unittest
from pathlib import Path

README = (Path(__file__).resolve().parents[1] / "README.md").read_text(encoding="utf-8")
PROSE = " ".join(README.split())
IMAGE = re.compile(r"!\[([^\]]*)\]\(([^)]+)\)")


class TestReadmeClaims(unittest.TestCase):
    def test_it_says_sent_text_can_stay_in_memory(self) -> None:
        self.assertIn("Kiro Crew's memory may keep facts from that message", PROSE)
        self.assertIn("does not remove what memory kept", PROSE)

    def test_it_says_nothing_leaves_before_send(self) -> None:
        self.assertIn("it leaves only when you press send", PROSE)

    def test_no_paste_instruction_is_left(self) -> None:
        self.assertNotRegex(PROSE.lower(), r"paste (the|what) .{0,40}into the chat")

    def test_an_image_showing_the_old_note_is_marked_as_older(self) -> None:
        stale = [alt for alt, _src in IMAGE.findall(README) if "cannot read this list" in alt]
        for alt in stale:
            with self.subTest(alt=alt[:60]):
                self.assertIn("0.1.3", alt)
        self.assertIn("captured from version 0.1.3", PROSE)


if __name__ == "__main__":
    unittest.main()
