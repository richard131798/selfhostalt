#!/usr/bin/env python3
"""
Fetch real official docker-compose.yml / compose.yml files from GitHub for the
Top 120 Docker-ready apps by stars. Saves to src/data/docker_compose.json.
"""
import concurrent.futures
import json
import re
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
APPS_PATH = ROOT / "src/data/apps.json"
OUT_PATH = ROOT / "src/data/docker_compose.json"

GH_RE = re.compile(r"https?://(?:www\.)?github\.com/([A-Za-z0-9_.-]+)/([A-Za-z0-9_.-]+?)(?:\.git)?(?:/|$|\?|#)")
CANDIDATE_FILES = [
    "docker-compose.yml",
    "compose.yml",
    "docker-compose.yaml",
    "compose.yaml",
    "docker/docker-compose.yml",
    "deploy/docker-compose.yml",
]


def extract_owner_repo(app: dict):
    for field in ("sourceUrl", "homepage"):
        val = (app.get(field) or "").strip()
        m = GH_RE.match(val)
        if m:
            return m.group(1), m.group(2)
    return None


def fetch_compose(app: dict):
    pair = extract_owner_repo(app)
    if not pair:
        return None
    owner, repo = pair
    for fname in CANDIDATE_FILES:
        url = f"https://raw.githubusercontent.com/{owner}/{repo}/HEAD/{fname}"
        req = urllib.request.Request(url, headers={"User-Agent": "SelfHostAlt/1.0"})
        try:
            with urllib.request.urlopen(req, timeout=8) as resp:
                if resp.status != 200:
                    continue
                raw = resp.read().decode("utf-8", errors="ignore").strip()
                if len(raw) < 40 or ("services:" not in raw and "image:" not in raw):
                    continue
                lines = raw.splitlines()
                truncated = False
                if len(lines) > 85:
                    lines = lines[:85]
                    truncated = True
                content = "\n".join(lines)
                if truncated:
                    content += "\n# ... (see full file in official GitHub repository)"
                return app["slug"], {
                    "file": fname,
                    "content": content,
                    "sourceUrl": f"https://github.com/{owner}/{repo}/blob/HEAD/{fname}",
                }
        except Exception:
            continue
    return None


def main():
    apps = json.loads(APPS_PATH.read_text(encoding="utf-8"))
    docker_apps = [a for a in apps if a.get("hasDocker") and extract_owner_repo(a)][:150]
    print(f"Checking official docker-compose files for top {len(docker_apps)} Docker-ready repos...")

    results = {}
    with concurrent.futures.ThreadPoolExecutor(max_workers=12) as ex:
        futs = [ex.submit(fetch_compose, a) for a in docker_apps]
        for f in concurrent.futures.as_completed(futs):
            res = f.result()
            if res:
                slug, item = res
                results[slug] = item

    OUT_PATH.write_text(json.dumps(results, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Found {len(results)} real official docker-compose files! Saved to {OUT_PATH}")


if __name__ == "__main__":
    main()
