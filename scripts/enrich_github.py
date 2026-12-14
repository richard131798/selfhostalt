#!/usr/bin/env python3
"""
Enrich src/data/apps.json with real GitHub Stars, Forks, Last Push Date, Archived status,
Primary Language, and Topics using GitHub GraphQL API (40 repos per request -> ~10s total).
Also sorts apps.json and alternatives.json appSlugs by stars descending.
"""
import json
import re
import subprocess
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
APPS_PATH = ROOT / "src/data/apps.json"
ALTS_PATH = ROOT / "src/data/alternatives.json"

GH_RE = re.compile(r"https?://(?:www\.)?github\.com/([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+?)(?:\.git)?(?:/|$|\?|#)")


def extract_owner_repo(app: dict):
    for field in ("sourceUrl", "homepage"):
        val = (app.get(field) or "").strip()
        m = GH_RE.match(val)
        if m:
            owner, repo = m.group(1), m.group(2)
            if owner.lower() in ("topics", "orgs", "sponsors", "marketplace", "features"):
                continue
            return owner, repo
    return None


def get_gh_token() -> str:
    tok = subprocess.check_output(["gh", "auth", "token"], text=True).strip()
    if not tok:
        raise RuntimeError("gh auth token returned empty string")
    return tok


def graphql_batch(token: str, batch: list[tuple[int, str, str]]) -> dict[int, dict]:
    lines = ["query {"]
    for idx, owner, repo in batch:
        safe_owner = owner.replace('"', "")
        safe_repo = repo.replace('"', "")
        lines.append(
            f'  r{idx}: repository(owner: "{safe_owner}", name: "{safe_repo}") {{ '
            "stargazerCount forkCount pushedAt isArchived "
            "primaryLanguage { name } "
            "repositoryTopics(first: 5) { nodes { topic { name } } } "
            "}"
        )
    lines.append("}")
    query = "\n".join(lines)

    req = urllib.request.Request(
        "https://api.github.com/graphql",
        data=json.dumps({"query": query}).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
            "User-Agent": "SelfHostAlt-Enricher/1.0",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        res = json.loads(resp.read().decode("utf-8"))

    data = res.get("data") or {}
    out: dict[int, dict] = {}
    for idx, _, _ in batch:
        node = data.get(f"r{idx}")
        if node:
            out[idx] = node
    return out


def main():
    token = get_gh_token()
    apps = json.loads(APPS_PATH.read_text(encoding="utf-8"))

    targets: list[tuple[int, str, str]] = []
    for idx, app in enumerate(apps):
        pair = extract_owner_repo(app)
        if pair:
            targets.append((idx, pair[0], pair[1]))

    print(f"Found {len(targets)} GitHub repos out of {len(apps)} apps. Fetching via GraphQL...")

    enriched = 0
    batch_size = 40
    for start in range(0, len(targets), batch_size):
        batch = targets[start : start + batch_size]
        try:
            results = graphql_batch(token, batch)
        except Exception as e:
            print(f"Batch {start} failed: {e}", file=sys.stderr)
            continue

        for idx, node in results.items():
            app = apps[idx]
            app["stars"] = int(node.get("stargazerCount") or 0)
            app["forks"] = int(node.get("forkCount") or 0)
            pushed = node.get("pushedAt") or ""
            app["lastPush"] = pushed[:10] if len(pushed) >= 10 else ""
            app["archived"] = bool(node.get("isArchived"))
            lang = (node.get("primaryLanguage") or {}).get("name") or ""
            if lang:
                app["language"] = lang
            topics = [
                n["topic"]["name"]
                for n in ((node.get("repositoryTopics") or {}).get("nodes") or [])
                if n and n.get("topic") and n["topic"].get("name")
            ]
            if topics:
                app["topics"] = topics
            enriched += 1

        if (start // batch_size) % 5 == 0 or start + batch_size >= len(targets):
            print(f"  Progress: {min(start + batch_size, len(targets))}/{len(targets)} (enriched: {enriched})")

    # Sort apps by stars descending (tie-break by name)
    apps.sort(key=lambda a: (-(a.get("stars") or 0), (a.get("name") or "").lower()))
    APPS_PATH.write_text(json.dumps(apps, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # Sort alternatives appSlugs by stars descending
    star_map = {a["slug"]: (a.get("stars") or 0) for a in apps}
    alts = json.loads(ALTS_PATH.read_text(encoding="utf-8"))
    for alt in alts:
        alt["appSlugs"] = sorted(alt.get("appSlugs", []), key=lambda s: -star_map.get(s, 0))
    ALTS_PATH.write_text(json.dumps(alts, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    top10 = [(a["name"], a.get("stars", 0), a.get("lastPush", "")) for a in apps[:10]]
    print(f"Done! Enriched {enriched}/{len(apps)} apps. Top 10 by stars:")
    for name, stars, push in top10:
        print(f"  ★ {stars:,}  {name}  (pushed {push})")


if __name__ == "__main__":
    main()
