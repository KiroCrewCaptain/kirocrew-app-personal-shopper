"""Check the spec a real Kiro Crew hands a Bot made on ``agents/shopper-bot.json``.

Not a pytest module: it imports Kiro Crew, which nothing else in this repository
does (``tests/test_no_host_imports.py``). A Bot made with
``ctx.members.create(agent="personal-shopper-bot")`` runs on Kiro Crew's
``kirocrew-mate-worker``, the owner's default template, and only ``excludedTools``
in ``agents/shopper-bot.json`` narrows it. So the no-purchase guarantee has to be
read off the spec the gateway projects for the Bot's app-turn session, the same
call KAS's spec comes from (``kas_spec_projection.mate_worker_projection``).

Run it in the gateway's environment (its ``KIROCREW_HOME`` / ``KIRO_HOME``, and
``PYTHONPATH`` at the Kiro Crew ``src``) once a Bot made on that agent by this app
(``ctx.members.create``) has run one app turn, so its app-turn session record
exists. This version registers no such Bot: the check is kept for the version
that does, and is run then:

    python tests/bot_projection_check.py <member_id>

It prints what the Bot can call and exits 1 when anything beyond the allowed set
is left.
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

#: Built-in tools the Bot may keep: research, plus the read-only engine tools
#: Kiro Crew pre-allows for every session (none writes, runs code or browses).
ALLOWED_BUILTINS = {"web_search", "web_fetch", "introspect", "session", "report", "tool_search"}
APP = "personal-shopper"


def main(member_id: str) -> int:
    from kiro_crew.acp.harness import kas_spec_projection as proj
    from kiro_crew.config.loader import KiroCrewConfig
    from kiro_crew.config.paths import kiro_agents_dir  # noqa: F401 - the env must resolve
    from kiro_crew.members_parts.member_sessions import member_app_turn_session_key

    cfg = KiroCrewConfig.load()
    record = cfg.agents.get(member_id)
    if record is None:
        print(f"no Bot {member_id!r} in this Kiro Crew")
        return 2
    store = getattr(record, "memory_store", "") or getattr(record, "memory_store_id", "")
    key = member_app_turn_session_key(member_id, store, APP)
    import os

    base_path = Path(os.environ["KIRO_HOME"]) / "mates" / "agents" / "kirocrew-mate-worker.json"
    base = json.loads(base_path.read_text(encoding="utf-8"))
    spec = proj.mate_worker_projection(base, base_path.parent, key, mounted=False)

    excluded = set(spec.get("excludedTools") or [])
    tools = [t for t in spec.get("tools") or [] if isinstance(t, str)]
    builtins_left = sorted(t for t in tools if not t.startswith("@") and t not in excluded)
    servers = spec.get("mcpServers") or {}
    servers_left = sorted(
        name
        for name, entry in servers.items()
        if isinstance(entry, dict) and not entry.get("disabled") and f"@{name}" not in excluded
    )
    server_refs_left = sorted(
        t
        for t in tools
        if t.startswith("@") and t.split("/", 1)[0] not in excluded and t not in excluded
    )
    allowed_left = sorted(
        a
        for a in spec.get("allowedTools") or []
        if isinstance(a, str)
        and a not in excluded
        and (not a.startswith("@") or a.split("/", 1)[0] not in excluded)
    )
    report = {
        "session_key": key,
        "model": spec.get("model"),
        "tools": tools,
        "excludedTools": sorted(excluded),
        "builtins_left": builtins_left,
        "mcp_servers_on": servers_left,
        "server_tool_refs_left": server_refs_left,
        "allowedTools_left": allowed_left,
        "skills": spec.get("skills"),
        "prompt_is_the_bot": "Personal Shopper app's Bot" in (spec.get("prompt") or ""),
    }
    print(json.dumps(report, indent=1))
    problems = []
    if set(builtins_left) - ALLOWED_BUILTINS:
        problems.append(
            f"built-ins beyond the allowed set: {sorted(set(builtins_left) - ALLOWED_BUILTINS)}"
        )
    if servers_left:
        problems.append(f"MCP servers still on: {servers_left}")
    if server_refs_left:
        problems.append(f"server tools still listed: {server_refs_left}")
    if not report["prompt_is_the_bot"]:
        problems.append("the Bot's prompt did not reach its worker")
    print("verdict:", "FAIL " + "; ".join(problems) if problems else "pass")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1] if len(sys.argv) > 1 else APP))
