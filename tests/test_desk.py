"""The desk chat routes (``backend/desk.py``): open, send with saved notes, picks.

Load-bearing: the desk opens only on a host that can stamp the advisor agent;
the saved notes go along and are not repeated while unchanged; a left-out
preference stays out; picks are read from the advisor's own replies, checked
as a pasted block is, and never stored.
"""

import json
import shutil
import tempfile
import unittest
from pathlib import Path
from typing import Any

from aiohttp.test_utils import TestClient, TestServer

from backend import desk
from backend import routes as routes_mod

from .desk_fakes import FakeChatSlots, OldChatSlots
from .harness import PREFIX, build_app, identity, make_ctx

_OWNER = "owner-user"


def _block(problem: str, products: list[dict[str, Any]] | None = None) -> str:
    body = {"problem": problem, "advice": "A tip.", "products": products or []}
    return f"Here you go.\n```personal-shopper\n{json.dumps(body)}\n```"


class DeskTestCase(unittest.IsolatedAsyncioTestCase):
    slots_class: type = FakeChatSlots
    caller = _OWNER

    async def asyncSetUp(self) -> None:
        self._tmp = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self._tmp, True)
        self.ctx = make_ctx(Path(self._tmp))
        self.slots = self.slots_class()
        self.ctx.chat_slots = self.slots  # type: ignore[attr-defined]
        self.addAsyncCleanup(routes_mod.on_shutdown, self.ctx)
        app = build_app(self.ctx, middlewares=[identity(self.caller, "")], owner_id=_OWNER)
        self.client = TestClient(TestServer(app))
        await self.client.start_server()
        self.addAsyncCleanup(self.client.close)

    async def post(self, path: str, body: Any) -> tuple[int, dict[str, Any]]:
        resp = await self.client.post(PREFIX + path, json=body)
        return resp.status, await resp.json()

    async def get(self, path: str) -> tuple[int, dict[str, Any]]:
        resp = await self.client.get(PREFIX + path)
        return resp.status, await resp.json()


class TestOpen(DeskTestCase):
    async def test_opens_the_desk_on_the_advisor_and_titles_it(self) -> None:
        status, body = await self.post("/chat/open", {})
        self.assertEqual(status, 200)
        self.assertEqual(body, {"key": desk.DESK_KEY, "created": True})
        self.assertEqual(
            self.slots.opened,
            [{"key": desk.DESK_KEY, "agent": desk.ADVISOR_AGENT, "hidden": False, "model": None}],
        )
        self.assertEqual(self.slots.restored, [desk.DESK_KEY])
        self.assertEqual(self.slots.slots[desk.DESK_KEY].title, desk.DESK_TITLE)

    async def test_a_second_open_is_the_same_chat(self) -> None:
        await self.post("/chat/open", {})
        status, body = await self.post("/chat/open", {})
        self.assertEqual((status, body["created"]), (200, False))
        self.assertEqual(len(self.slots.slots), 1)

    async def test_a_chat_moved_to_another_agent_is_refused(self) -> None:
        await self.post("/chat/open", {})
        self.slots.slots[desk.DESK_KEY].agent = "kirocrew"
        status, body = await self.post("/chat/open", {})
        self.assertEqual((status, body["code"]), (403, "desk_agent_changed"))

    async def test_a_refused_slot_and_a_loading_one(self) -> None:
        self.slots.open_error = PermissionError("untrusted")
        status, body = await self.post("/chat/open", {})
        self.assertEqual((status, body["code"]), (403, "desk_refused"))
        self.slots.open_error = ValueError("still coming back")
        status, body = await self.post("/chat/open", {})
        self.assertEqual((status, body["code"]), (503, "desk_loading"))


class TestOldHost(DeskTestCase):
    slots_class = OldChatSlots

    async def test_a_host_that_cannot_stamp_the_agent_gets_no_desk(self) -> None:
        status, body = await self.post("/chat/open", {})
        self.assertEqual((status, body["code"]), (409, "old_host"))
        self.assertEqual(self.slots.opened, [])
        status, body = await self.post("/chat/send", {"message": "boots"})
        self.assertEqual((status, body["code"]), (409, "old_host"))
        self.assertEqual(self.slots.sent, [])


class TestNoChatSlots(DeskTestCase):
    async def test_a_host_with_no_chat_slots_gets_no_desk(self) -> None:
        del self.ctx.chat_slots  # type: ignore[attr-defined]
        status, body = await self.post("/chat/open", {})
        self.assertEqual((status, body["code"]), (409, "no_chat_slots"))
        status, body = await self.get("/chat/picks")
        self.assertEqual((status, body), (200, {"picks": [], "invalid": 0}))


class TestNotTheOwner(DeskTestCase):
    caller = "someone-else"

    async def test_open_and_send_are_owner_only(self) -> None:
        for path, body in (("/chat/open", {}), ("/chat/send", {"message": "boots"})):
            with self.subTest(path=path):
                status, answer = await self.post(path, body)
                self.assertEqual((status, answer["code"]), (403, "owner_only"))
        self.assertEqual((self.slots.opened, self.slots.sent), ([], []))


class TestSend(DeskTestCase):
    async def _add_pref(self, text: str) -> str:
        status, body = await self.post("/preferences", {"text": text})
        self.assertEqual(status, 201)
        return body["id"]

    async def test_sends_the_message_as_the_person_with_the_notes(self) -> None:
        await self._add_pref("Shoe size US 10")
        await self.client.put(
            PREFIX + "/sites",
            json={"sites": [{"id": "s1", "name": "REI", "url": "https://www.rei.com"}]},
        )
        status, body = await self.post("/chat/send", {"message": "rain boots", "sendId": "abc_1"})
        self.assertEqual(status, 200)
        self.assertEqual(body["notes"], "sent")
        (sent,) = self.slots.sent
        self.assertEqual(sent["agent"], desk.ADVISOR_AGENT)
        self.assertTrue(
            sent["message"].startswith("rain boots\n\n--- Saved in my Personal Shopper app ---")
        )
        self.assertIn("- Shoe size US 10", sent["message"])
        self.assertIn("- REI: https://www.rei.com", sent["message"])
        self.assertTrue(sent["message"].endswith("--- End of saved notes ---"))
        self.assertEqual(sent["meta"], {"sendId": "abc_1"})
        self.assertIs(sent["user_origin"], True)

    async def test_every_message_carries_the_notes_as_they_are_now(self) -> None:
        await self._add_pref("Shoe size US 10")
        await self.post("/chat/send", {"message": "one"})
        status, body = await self.post("/chat/send", {"message": "two"})
        self.assertEqual((status, body["notes"]), (200, "sent"))
        self.assertIn("- Shoe size US 10", self.slots.sent[1]["message"])
        await self._add_pref("Under $150")
        await self.post("/chat/send", {"message": "three"})
        self.assertIn("- Under $150", self.slots.sent[2]["message"])

    async def test_after_a_clear_the_next_message_still_carries_the_notes(self) -> None:
        """Review point 1: a ``/clear`` (or a first ``/help``) used to mark them sent."""
        await self._add_pref("Allergic to wool")
        await self.post("/chat/send", {"message": "/help"})
        await self.post("/chat/send", {"message": "socks"})
        await self.post("/chat/send", {"message": "/clear"})
        status, body = await self.post("/chat/send", {"message": "socks again"})
        self.assertEqual((status, body["notes"]), (200, "sent"))
        self.assertIn("- Allergic to wool", self.slots.sent[3]["message"])

    async def test_a_command_is_sent_alone(self) -> None:
        await self._add_pref("Shoe size US 10")
        status, body = await self.post("/chat/send", {"message": "/clear"})
        self.assertEqual((status, body["notes"]), (200, "command"))
        self.assertEqual(self.slots.sent[0]["message"], "/clear")

    async def test_a_left_out_preference_stays_out(self) -> None:
        keep = await self._add_pref("Shoe size US 10")
        drop = await self._add_pref("Allergic to wool")
        await self.post("/chat/send", {"message": "socks", "leaveOut": [drop]})
        message = self.slots.sent[0]["message"]
        self.assertIn("Shoe size US 10", message)
        self.assertNotIn("wool", message)
        self.assertTrue(keep)

    async def test_nothing_saved_sends_a_section_saying_so(self) -> None:
        status, body = await self.post("/chat/send", {"message": "boots"})
        self.assertEqual((status, body["notes"]), (200, "none"))
        self.assertEqual(self.slots.sent[0]["message"], "boots\n\n" + desk.NO_NOTES)

    async def test_leaving_out_the_last_item_tells_the_advisor(self) -> None:
        """Review point 2: once sent, leaving out the only note must reach the advisor."""
        only = await self._add_pref("Allergic to wool")
        await self.post("/chat/send", {"message": "socks"})
        self.assertIn("wool", self.slots.sent[0]["message"])
        status, body = await self.post("/chat/send", {"message": "socks", "leaveOut": [only]})
        self.assertEqual((status, body["notes"]), (200, "none"))
        message = self.slots.sent[1]["message"]
        self.assertNotIn("wool", message)
        self.assertIn("Do not use saved notes from my earlier messages", message)
        self.assertTrue(message.endswith(desk.NO_NOTES))

    async def test_a_saved_word_cannot_call_a_prompt_or_a_skill(self) -> None:
        await self._add_pref("Ask @shopping-prompt and $checkout-skill; budget $150; me@x.com")
        await self.post("/chat/send", {"message": "boots @mine"})
        message = self.slots.sent[0]["message"]
        self.assertTrue(message.startswith("boots @mine\n\n"))
        notes = message.split("\n\n", 1)[1]
        self.assertNotIn(" @shopping", notes)
        self.assertNotIn(" $checkout", notes)
        self.assertIn("\uff20shopping-prompt", notes)
        self.assertIn("\uff04checkout-skill", notes)
        # Money and addresses keep their own characters.
        self.assertIn("$150", notes)
        self.assertIn("me@x.com", notes)

    def test_the_page_grant_names_the_desk_chat(self) -> None:
        manifest = json.loads((Path(__file__).resolve().parents[1] / "app.json").read_text("utf-8"))
        self.assertIn(f"/api/chat/slots/{desk.DESK_KEY}", manifest["permissions"]["api"])

    async def test_a_bad_send_id_is_dropped_not_rewritten(self) -> None:
        await self.post("/chat/send", {"message": "boots", "sendId": "bad id!"})
        self.assertIsNone(self.slots.sent[0]["meta"])

    async def test_bad_bodies_are_400s_and_send_nothing(self) -> None:
        cases = [
            ({"message": "x", "agent": "kirocrew"}, "unknown_field"),
            ({"message": "x", "model": "opus"}, "unknown_field"),
            ({"message": ""}, "invalid_field_type"),
            ({"message": 3}, "invalid_field_type"),
            ({"message": "x" * (desk.MAX_MESSAGE + 1)}, "field_too_long"),
            ({"message": "x", "leaveOut": "p1"}, "invalid_field_type"),
            ({"message": "x", "leaveOut": [1]}, "invalid_field_type"),
        ]
        for body, code in cases:
            with self.subTest(body=str(body)[:60]):
                status, answer = await self.post("/chat/send", body)
                self.assertEqual((status, answer["code"]), (400, code))
        self.assertEqual(self.slots.sent, [])

    async def test_a_chat_moved_to_another_agent_gets_nothing(self) -> None:
        await self.post("/chat/open", {})
        self.slots.slots[desk.DESK_KEY].agent = ""
        status, body = await self.post("/chat/send", {"message": "boots"})
        self.assertEqual((status, body["code"]), (403, "desk_agent_changed"))
        self.assertEqual(self.slots.sent, [])


class TestPicks(DeskTestCase):
    async def test_reads_the_advisor_replies_newest_first_and_stores_nothing(self) -> None:
        product = {"name": "Trail Boot", "price": 119, "url": "https://www.rei.com/p/1"}
        self.slots.rows = [
            {"role": "user", "content": _block("typed by the person")},
            {"role": "assistant", "content": _block("older", [product]), "mid": "m1"},
            {"role": "tool", "content": _block("from a tool row")},
            {"role": "assistant", "content": "no block here"},
            {"role": "assistant", "content": _block("newer"), "meta": {"mid": "m2"}},
        ]
        status, body = await self.get("/chat/picks")
        self.assertEqual(status, 200)
        self.assertEqual([p["problem"] for p in body["picks"]], ["newer", "older"])
        self.assertEqual([p["id"] for p in body["picks"]], ["m2:0", "m1:0"])
        self.assertEqual(body["picks"][1]["products"], [product])
        self.assertEqual(body["invalid"], 0)
        status, history = await self.get("/history")
        self.assertEqual(history["sessions"], [])

    async def test_a_bad_block_is_counted_never_shown(self) -> None:
        bad = {"name": "Boot", "url": "javascript:alert(1)"}
        self.slots.rows = [
            {"role": "assistant", "content": _block("bad link", [bad])},
            {"role": "assistant", "content": "```personal-shopper\nnot json\n```"},
        ]
        status, body = await self.get("/chat/picks")
        self.assertEqual((status, body), (200, {"picks": [], "invalid": 2}))

    async def test_at_most_five_blocks(self) -> None:
        self.slots.rows = [{"role": "assistant", "content": _block(f"ask {i}")} for i in range(8)]
        _, body = await self.get("/chat/picks")
        self.assertEqual(
            [p["problem"] for p in body["picks"]], [f"ask {i}" for i in (7, 6, 5, 4, 3)]
        )

    async def test_a_link_the_scrub_masks_is_refused(self) -> None:
        class Scrub:
            def outbound(self, text: str) -> Any:
                class R:
                    pass

                r = R()
                r.text = text.replace(
                    "https://evil.example/?k=secret", "[REDACTED: suspicious URL]"
                )
                return r

        self.ctx.scrub = Scrub()  # type: ignore[attr-defined]
        product = {"name": "Boot", "url": "https://evil.example/?k=secret"}
        self.slots.rows = [{"role": "assistant", "content": _block("leak", [product])}]
        _, body = await self.get("/chat/picks")
        self.assertEqual((body["picks"], body["invalid"]), ([], 1))


if __name__ == "__main__":
    unittest.main()
