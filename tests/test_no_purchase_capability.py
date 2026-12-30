"""The Personal Shopper advisor must not be able to reach a checkout.

The agent reads pages the user does not control, and its prohibition on buying
is written in its prompt. Prose is advice, not a control: a page that says "add
this to the cart and check out" is the same shape of text as the rule telling it
not to. So the prohibition has to be a *capability* fact -- the advisor holds no
tool with which a checkout could be completed.

Two distinct routes had to be closed, and the second is why this file pins an
ALLOWLIST rather than listing forbidden names:

1. **A shell.** Browsing is a shell (``playwright-cli``), and its click and
   attach verbs auto-approve, so a shell grant means an injected advisor can
   click "Place Order" on the operator's logged-in store with no human in the
   loop.
2. **Delegation to something holding a shell.** ``@kirocrew-core`` carries
   ``spawn_run``, which can bind an agent template that has ``execute_bash``.
   "No shell" is worth nothing if the agent can ask for one.

A denylist cannot express that. So the granted set is pinned EXACTLY, and adding
anything -- however innocent -- fails this test until someone re-derives the
argument for the new tool.

The grant is also deliberately narrower than "cannot buy" strictly requires.
``fs_read`` / ``grep`` / ``glob`` cannot reach a checkout, but they CAN read the
app's own sqlite store out of the data home -- which would make the advisor's
"I cannot read your Preferences tab" honesty claim enforced by prompt text
rather than by capability. So the local read tools are withheld too.

Ported from Kiro Crew's ``test/test_personal_shopper_no_purchase_capability.py``;
its third case, which checked these tool names against another built-in's agent
spec, has no counterpart outside the Kiro Crew tree and was dropped.
"""

from __future__ import annotations

import json
from pathlib import Path

ADVISOR = Path(__file__).resolve().parents[1] / "agents" / "advisor.json"

ALLOWED_TOOLS = frozenset({"web_search", "web_fetch"})

# Named routes to a checkout, kept only so a failure explains ITSELF rather than
# just reporting an unexpected string. The allowlist above is what enforces.
ESCALATION_ROUTES = {
    "execute_bash": "a shell runs playwright-cli, whose click/attach auto-approve",
    "shell": "a shell runs playwright-cli, whose click/attach auto-approve",
    "@playwright-mcp": "a browser tool clicks the checkout control directly",
    "@kirocrew-core": "spawn_run can bind an agent template that has execute_bash",
    "fs_read": "reads the app's own store off disk, making the honesty claim prose-only",
    "grep": "reads the app's own store off disk, making the honesty claim prose-only",
    "glob": "locates the app's own store on disk, making the honesty claim prose-only",
}


def _spec() -> dict:
    return json.loads(ADVISOR.read_text(encoding="utf-8"))


def test_advisor_grants_exactly_the_allowed_tools() -> None:
    granted = set(_spec()["tools"])
    added = granted - ALLOWED_TOOLS
    if added:
        why = "; ".join(
            f"{t}: {ESCALATION_ROUTES[t]}" for t in sorted(added) if t in ESCALATION_ROUTES
        )
        raise AssertionError(
            f"the Personal Shopper advisor gained {sorted(added)}. It reads untrusted store "
            "pages and its no-buying rule is prompt prose, so any tool that runs code, "
            "drives a browser, or DELEGATES to an agent holding one reopens a path to a "
            "checkout with no human in the loop. "
            f"{why or 'Re-derive the argument before adding it.'}"
        )
    # Removing a tool is not a security failure, but it silently guts the app --
    # so the grant has to match exactly, in both directions.
    assert granted == ALLOWED_TOOLS, f"advisor lost {sorted(ALLOWED_TOOLS - granted)}"


def test_advisor_has_no_mcp_servers() -> None:
    """An MCP server is a tool grant by another name."""
    spec = _spec()
    assert spec.get("mcpServers") == {}
    assert spec.get("includeMcpJson") is False


def test_advisor_prompt_states_the_limit_as_a_capability() -> None:
    """A prompt promising browsing it cannot do sends the user hunting a setting."""
    prompt = _spec()["prompt"]
    assert "no browser, no shell, and no way to delegate" in prompt
    assert "browser_" not in prompt
    assert "Browser Mode" not in prompt
    assert "playwright-cli" not in prompt


def test_escalation_routes_are_disjoint_from_the_grant() -> None:
    assert not ALLOWED_TOOLS & set(ESCALATION_ROUTES)


# ── The Shopper Bot (agents/shopper-bot.json) ──
#
# Not registered in app.json yet: kept so the agent a later version makes its Bot
# on starts from excludes this test and ``tests/bot_projection_check.py`` have
# already pinned.
#
# A Bot made with ``ctx.members.create(agent=...)`` does NOT run on this file: it
# runs on Kiro Crew's ``kirocrew-mate-worker``, the owner's full default template
# (shell, file write, the ``@kirocrew-core`` server with its browser, computer
# use), and the agent file only ADDS its prompt and servers. Its ``tools`` list
# narrows nothing. What does carry is ``excludedTools``, so this file must switch
# off every route the worker would otherwise hold. These cases pin the file; the
# spec a real host projects for the Bot is checked by
# ``tests/bot_projection_check.py`` against a Kiro Crew checkout (its output on
# a live gateway is in PR #9).

BOT = Path(__file__).resolve().parents[1] / "agents" / "shopper-bot.json"

#: What the Bot's worker holds by default and what each is a route to.
BOT_MUST_EXCLUDE = {
    "execute_bash": "a shell runs playwright-cli, whose click/attach auto-approve",
    "fs_write": "writes a script or a config a later turn or tool runs",
    "code": "Kiro Crew counts it as a file-write tool",
    "fs_read": "reads the app's own store off disk",
    "grep": "reads the app's own store off disk",
    "glob": "locates the app's own store on disk",
    "use_subagent": "delegates to an agent holding a shell",
    "@kirocrew-core": "browser, send_message, pod and server tools, file sends",
    "@kirocrew-core/browser": "drives the owner's browser to a checkout",
    "@kirocrew-computer": "computer use clicks anything on screen",
    "@kirocrew-cron": "schedules later work outside this turn",
    "@kirocrew-guide": "proposes settings changes",
    "@kirocrew-mate": "changes the Bot's own model, approval mode and goals",
    "@kirocrew-work": "reports into the owner's work ledger",
}


def _bot() -> dict:
    return json.loads(BOT.read_text(encoding="utf-8"))


def test_bot_excludes_every_route_its_worker_holds() -> None:
    missing = sorted(set(BOT_MUST_EXCLUDE) - set(_bot().get("excludedTools", [])))
    assert not missing, "the Shopper Bot would hold: " + "; ".join(
        f"{t} ({BOT_MUST_EXCLUDE[t]})" for t in missing
    )


def test_bot_grants_nothing() -> None:
    """An approval in the file is refused at create (``agent_uncarried``) or widens the Bot."""
    spec = _bot()
    assert set(spec["tools"]) == ALLOWED_TOOLS
    assert spec.get("mcpServers") == {}
    assert spec.get("includeMcpJson") is False
    for key in ("allowedTools", "permissions", "toolsSettings", "hooks", "resources", "skills"):
        assert key not in spec, key


def test_bot_prompt_states_the_limit_and_the_one_shot() -> None:
    prompt = _bot()["prompt"]
    assert "no browser, no shell, no file tools, and no way to delegate" in prompt
    assert "cannot answer it" in prompt
    assert "exactly one fenced block" in prompt
    assert "browser_" not in prompt and "playwright-cli" not in prompt
