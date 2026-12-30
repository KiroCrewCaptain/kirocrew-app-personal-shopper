"""The shop desk: the app's own chat with the advisor, opened and driven from here.

The page shows this chat with Kiro Crew's ``ChatEmbed`` and sends through
``POST /chat/send`` (the embed's ``onSend``), so every message reaches the chat
through this module and nowhere else. Three routes:

  POST /chat/open   -> open (or bring back) the desk chat; answers its key
  POST /chat/send   -> the person's message, with their saved notes added
  GET  /chat/picks  -> the ``personal-shopper`` blocks in the advisor's replies

The no-purchase rule on this path is a capability fact, as for the advisor's own
chat: the desk only ever runs ``personal-shopper-advisor`` (web_search and
web_fetch, nothing else; ``tests/test_no_purchase_capability.py``). The agent is
stamped when the chat is created, and checked again before every send: the desk
chat is listed in Sessions, where its agent can be switched, and a send to a
chat on any other agent is refused rather than carried there. A host whose
``chat_slots.open`` cannot stamp an agent (below App Kit level 24) gets no desk
at all: a slot opened without one would run the owner's default agent.

Every message the person writes carries the saved notes as they are now (or a
short section saying none go along), so a ``/clear``, a left-out preference or
a deleted one takes effect on the next message. The notes are bounded
(``shopper_context.MAX_CONTEXT_CHARS``). A command (a message starting with
``/``) is sent alone: notes after it would become its arguments.

Nothing here is stored. The picks are read from the chat's own transcript on
each request and returned; only the person's Save on the page writes them, to
``POST /history``.

Nothing here imports ``kiro_crew``: the seam is read off the context.
"""

from __future__ import annotations

import asyncio
import inspect
import logging
import re
from typing import Any

from aiohttp import web

from . import shopper_context as sc

logger = logging.getLogger(__name__)

#: The desk chat. A fixed key: the person has one shop desk.
DESK_KEY = "personal-shopper-desk"
#: The only agent the desk runs (``agents/advisor.json``).
ADVISOR_AGENT = "personal-shopper-advisor"
#: The chat's title in the sidebar, set only while it has none.
DESK_TITLE = "Personal Shopper"
#: The longest message the person may send. The embed expands a long paste
#: into the message, so this is well above one typed line.
MAX_MESSAGE = 20_000
#: The most preferences the person may leave out of one message.
MAX_LEAVE_OUT = 200
#: Rows read back for picks, newest first.
PICK_ROWS = 200
#: A ``sendId`` the gateway accepts; any other is dropped, never rewritten.
_SEND_ID = re.compile(r"[A-Za-z0-9_-]{1,128}")

#: The section sent when nothing saved goes along (nothing saved, or all left out).
NO_NOTES = "\n".join(
    [
        sc.START_MARKER,
        "Nothing from the app goes with this message: nothing is saved there, or I left "
        "it out this time. Do not use saved notes from my earlier messages.",
        sc.END_MARKER,
    ]
)
#: ``@name`` and ``$name`` at the start of a word: in a typed message the chat
#: reads them as a prompt or a skill. A saved note is data, so its words never do.
_INVOKE = re.compile(r"(?<!\S)([@$])(?=[A-Za-z_])")
_INERT = {"@": "\uff20", "$": "\uff04"}


class DeskUnavailable(Exception):
    """This Kiro Crew cannot give the app a desk chat; ``code`` says why."""

    def __init__(self, code: str, detail: str) -> None:
        super().__init__(detail)
        self.code = code


def _error(status: int, code: str, error: str) -> web.Response:
    return web.json_response({"code": code, "error": error}, status=status)


def _takes_agent(open_fn: Any) -> bool:
    """Whether ``open`` accepts ``agent``; an unreadable signature counts as no."""
    try:
        return "agent" in inspect.signature(open_fn).parameters
    except (TypeError, ValueError):
        return False


def _slots(ctx: Any) -> Any:
    slots = getattr(ctx, "chat_slots", None)
    if slots is None:
        raise DeskUnavailable("no_chat_slots", "this Kiro Crew gives the app no chat slots")
    return slots


def _check_agent(slot: Any) -> None:
    agent = getattr(slot, "agent", None)
    if agent != ADVISOR_AGENT:
        # Fail closed: a chat whose agent cannot be read, or was switched, is not
        # the advisor, and the advisor is the only agent the desk may talk to.
        raise DeskUnavailable("desk_agent_changed", f"the desk chat runs {agent!r}")


async def open_desk(ctx: Any, state: Any) -> tuple[Any, bool]:
    """The desk slot, brought back or created, on the advisor: ``(slot, created)``."""
    slots = _slots(ctx)
    open_fn = getattr(slots, "open", None)
    if not callable(open_fn) or not _takes_agent(open_fn):
        raise DeskUnavailable("old_host", "this Kiro Crew cannot open an app chat on an agent")
    if slots.get(state, DESK_KEY) is None:
        restore = getattr(slots, "restore", None)
        if callable(restore):
            # The desk's lifecycle is the app's: bring back a chat idle cleanup closed.
            await restore(state, DESK_KEY, adopt_closed=True)
    slot, created = await open_fn(state, DESK_KEY, agent=ADVISOR_AGENT)
    _check_agent(slot)
    if created:
        set_title = getattr(slots, "set_title", None)
        if callable(set_title):
            set_title(state, slot, DESK_TITLE, only_untitled=True)
    return slot, created


def _refusal(exc: Exception) -> web.Response:
    if isinstance(exc, DeskUnavailable):
        status = 403 if exc.code == "desk_agent_changed" else 409
        return _error(status, exc.code, str(exc))
    if isinstance(exc, PermissionError):
        # ChatSlotRefused: the app is off or untrusted, or the key is someone else's.
        logger.warning("personal-shopper: desk chat refused: %s", exc)
        return _error(403, "desk_refused", "Kiro Crew refused to open the desk chat")
    # ValueError: a saved chat still coming back after a restart.
    return _error(503, "desk_loading", "the desk chat is still loading; try again")


async def handle_open(request: web.Request, ctx: Any) -> web.Response:
    """POST /chat/open: open the desk and answer its key."""
    try:
        slot, created = await open_desk(ctx, request.app["state"])
    except (DeskUnavailable, PermissionError, ValueError) as exc:
        return _refusal(exc)
    return web.json_response({"key": str(getattr(slot, "key", DESK_KEY)), "created": created})


# ── The saved notes that go with a message ──


async def _saved_notes(ctx: Any, ask: str, leave_out: set[str]) -> str | None:
    """The saved-notes section for *ask* (``shopper_context``), or ``None`` when empty.

    ``@`` and ``$`` that start a word are swapped for their full-width forms, so a
    saved line cannot call a prompt or a skill in the typed message it rides in.

    The same reads and ranking the page's ``loadAdvisorContext`` makes, minus the
    preferences the person left out. A read that fails leaves its section out.
    """
    from . import routes  # noqa: PLC0415 - routes imports this module

    store = await routes._get_store(ctx)
    try:
        everything = await asyncio.to_thread(store.list_all)
    except Exception:  # noqa: BLE001 - a failed read leaves the section out
        logger.warning("personal-shopper: preferences unreadable for the desk", exc_info=True)
        everything = []
    every = [p for p in everything if p.get("id") not in leave_out]
    preferences = every[: sc.MAX_PREFERENCES]
    ranked = False
    query = sc._u16_cut(sc.well_formed(sc._trim(ask)), sc.MAX_ASK)
    if len(every) > sc.MAX_PREFERENCES and query:
        try:
            from . import _host  # noqa: PLC0415

            hits = await _host.run_embed(
                ctx, store.search, query, top_k=sc.MAX_PREFERENCES + len(leave_out)
            )
            found = [
                {"id": h.id, "text": h.text, "tags": h.tags} for h in hits if h.id not in leave_out
            ]
            if found:
                seen = {p["id"] for p in found}
                preferences = (found + [p for p in every if p["id"] not in seen])[
                    : sc.MAX_PREFERENCES
                ]
                ranked = True
        except Exception:  # noqa: BLE001 - search unavailable: keep the newest
            logger.debug("personal-shopper: preference search failed", exc_info=True)
    sites = await asyncio.to_thread(routes._read_sites, ctx)
    try:
        history = await asyncio.to_thread(store.list_history, limit=sc.MAX_HISTORY)
    except Exception:  # noqa: BLE001
        logger.warning("personal-shopper: history unreadable for the desk", exc_info=True)
        history = []
    notes = sc.format_advisor_message(
        "",
        preferences,
        len(every),
        ranked,
        [
            s
            for s in sites
            if isinstance(s, dict) and sc._is_str(s.get("name")) and sc._is_str(s.get("url"))
        ],
        [h for h in history if isinstance(h, dict) and sc._is_str(h.get("problem"))],
    )
    return None if notes is None else _INVOKE.sub(lambda m: _INERT[m.group(1)], notes)


def _with_notes(message: str, notes: str | None) -> tuple[str, str]:
    """The text to send and what went with it: ``"sent"``, ``"none"`` or ``"command"``."""
    if message.lstrip().startswith("/"):
        return message, "command"
    if notes is None:
        return f"{message}\n\n{NO_NOTES}", "none"
    return f"{message}\n\n{notes}", "sent"


async def handle_send(request: web.Request, ctx: Any) -> web.Response:
    """POST /chat/send ``{"message", "leaveOut"?, "sendId"?}``: one message to the desk."""
    from .routes import _json_object  # noqa: PLC0415

    body, err = await _json_object(request)
    if err is not None:
        return err
    assert body is not None
    if set(body) - {"message", "leaveOut", "sendId"}:
        return _error(400, "unknown_field", "send message, leaveOut and sendId only")
    message = body.get("message")
    if not isinstance(message, str) or not message.strip():
        return _error(400, "invalid_field_type", "message must be text")
    if len(message) > MAX_MESSAGE:
        return _error(400, "field_too_long", f"message is over {MAX_MESSAGE} characters")
    leave_out = body.get("leaveOut", [])
    if (
        not isinstance(leave_out, list)
        or len(leave_out) > MAX_LEAVE_OUT
        or not all(isinstance(i, str) for i in leave_out)
    ):
        return _error(400, "invalid_field_type", "leaveOut must be a list of preference ids")
    send_id = body.get("sendId")
    meta = {"sendId": send_id} if isinstance(send_id, str) and _SEND_ID.fullmatch(send_id) else None

    state = request.app["state"]
    try:
        slot, _created = await open_desk(ctx, state)
    except (DeskUnavailable, PermissionError, ValueError) as exc:
        return _refusal(exc)
    key = str(getattr(slot, "key", DESK_KEY))
    notes = await _saved_notes(ctx, message, set(leave_out))
    text, shared = _with_notes(sc.well_formed(message), notes)
    try:
        # Checked again right before the send: nothing awaits between here and it.
        _check_agent(slot)
        task = ctx.chat_slots.send(state, slot, text, meta=meta, user_origin=True, typed=True)
    except (DeskUnavailable, PermissionError) as exc:
        return _refusal(exc)
    except RuntimeError as exc:
        logger.warning("personal-shopper: desk send refused: %s", exc)
        return _error(409, "not_ready", "the desk chat is not ready; try again")
    return web.json_response({"ok": True, "key": key, "queued": task is None, "notes": shared})


# ── Picks in the advisor's replies ──


def _row_id(row: dict[str, Any], index: int) -> str:
    meta = row.get("meta") if isinstance(row.get("meta"), dict) else {}
    for value in (row.get("mid"), meta.get("mid")):
        if isinstance(value, str) and value:
            return value[:128]
    return f"row-{index}"


def _scrub(ctx: Any, text: str) -> str:
    """The text with credentials and exfiltration links masked (``ctx.scrub``).

    A masked link no longer parses as a product link, so its block is refused:
    the page never shows a link the gateway would hold back. A scrub that raises
    is not swallowed; the read fails instead.
    """
    scrub = getattr(getattr(ctx, "scrub", None), "outbound", None)
    return scrub(text).text if callable(scrub) else text


async def handle_picks(request: web.Request, ctx: Any) -> web.Response:
    """GET /chat/picks: the blocks in the advisor's replies, newest first, never stored."""
    slots = getattr(ctx, "chat_slots", None)
    transcript = getattr(slots, "transcript", None)
    if not callable(transcript):
        return web.json_response({"picks": [], "invalid": 0})
    try:
        rows = await transcript(request.app["state"], DESK_KEY)
    except (PermissionError, ValueError) as exc:
        logger.warning("personal-shopper: desk transcript refused: %s", exc)
        return web.json_response({"picks": [], "invalid": 0})
    picks: list[dict[str, Any]] = []
    invalid = 0
    recent = list(enumerate(rows or []))[-PICK_ROWS:]
    for index, row in reversed(recent):
        if len(picks) >= sc.MAX_BLOCKS:
            break
        if not isinstance(row, dict) or row.get("role") != "assistant":
            continue
        content = row.get("content")
        if not isinstance(content, str) or "```personal-shopper" not in content:
            continue
        parsed = sc.parse_pick_blocks(_scrub(ctx, content))
        if not parsed.get("ok"):
            invalid += 1
            continue
        row_id = _row_id(row, index)
        for number, block in reversed(list(enumerate(parsed["blocks"]))):
            if not block.get("ok"):
                invalid += 1
                continue
            if len(picks) < sc.MAX_BLOCKS:
                picks.append({"id": f"{row_id}:{number}", **block["entry"]})
    return web.json_response({"picks": picks, "invalid": invalid})
