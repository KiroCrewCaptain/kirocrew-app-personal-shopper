"""A stand-in for the gateway's ``ctx.chat_slots`` (App Kit level 24+), for the desk tests.

Only the calls ``backend/desk.py`` makes, with the documented shapes: ``open``
takes ``agent`` and stamps it on a new slot only, ``send`` returns a task-like
object (``None`` would mean queued), ``transcript`` returns raw rows.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any


@dataclass
class FakeSlot:
    key: str
    agent: str = ""
    title: str = ""


@dataclass
class FakeChatSlots:
    slots: dict[str, FakeSlot] = field(default_factory=dict)
    opened: list[dict[str, Any]] = field(default_factory=list)
    restored: list[str] = field(default_factory=list)
    sent: list[dict[str, Any]] = field(default_factory=list)
    rows: list[Any] = field(default_factory=list)
    open_error: Exception | None = None
    send_error: Exception | None = None

    def get(self, state: Any, key: str) -> FakeSlot | None:
        return self.slots.get(key)

    async def restore(self, state: Any, key: str, *, adopt_closed: bool) -> FakeSlot | None:
        self.restored.append(key)
        return None

    async def open(
        self,
        state: Any,
        key: str,
        *,
        hidden: bool = False,
        project: str | None = None,
        model: str | None = None,
        agent: str | None = None,
        workspace: str | None = None,
        memory_mode: str | None = None,
    ) -> tuple[FakeSlot, bool]:
        self.opened.append({"key": key, "agent": agent, "hidden": hidden, "model": model})
        if self.open_error is not None:
            raise self.open_error
        slot = self.slots.get(key)
        if slot is not None:
            return slot, False
        slot = self.slots[key] = FakeSlot(key, agent or "")
        return slot, True

    def set_title(
        self, state: Any, slot: FakeSlot, title: str, *, only_untitled: bool = False
    ) -> bool:
        if not (only_untitled and slot.title):
            slot.title = title
        return True

    def send(self, state: Any, slot: FakeSlot, message: str, **kwargs: Any) -> object:
        if self.send_error is not None:
            raise self.send_error
        self.sent.append({"key": slot.key, "agent": slot.agent, "message": message, **kwargs})
        return object()

    async def transcript(self, state: Any, key: str) -> list[Any]:
        return list(self.rows)


class OldChatSlots(FakeChatSlots):
    """A host below level 24: ``open`` takes no ``agent``."""

    async def open(  # type: ignore[override]
        self, state: Any, key: str, *, hidden: bool = False
    ) -> tuple[FakeSlot, bool]:
        self.opened.append({"key": key, "agent": None, "hidden": hidden})
        slot = self.slots.setdefault(key, FakeSlot(key))
        return slot, True
