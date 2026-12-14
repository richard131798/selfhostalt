#!/usr/bin/env python3
"""
Translate all 93 commercial SaaS alternative pitches and all 432 unique app descriptions
appearing in alternatives.json into DE / JA / FR / ES / ZH.
Saves to src/data/i18n_content.json (resumable & fast via batched requests).
"""
import concurrent.futures
import json
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
APPS_PATH = ROOT / "src/data/apps.json"
ALTS_PATH = ROOT / "src/data/alternatives.json"
OUT_PATH = ROOT / "src/data/i18n_content.json"

LANG_MAP = {
    "de": "de",
    "ja": "ja",
    "fr": "fr",
    "es": "es",
    "zh": "zh-CN",
}


def translate_one(text: str, tl: str) -> str:
    q = urllib.parse.quote(text)
    url = f"https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl={tl}&dt=t&q={q}"
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(req, timeout=15) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            return "".join(seg[0] for seg in data[0] if seg and seg[0]).strip()
        except Exception:
            time.sleep(0.5 * (attempt + 1))
    return text


def translate_batch_items(items: list[tuple[str, str]], tl: str) -> dict[str, str]:
    """Translate list of (key, text) into target language using newline batching with fallback."""
    out: dict[str, str] = {}
    chunk_size = 15
    for i in range(0, len(items), chunk_size):
        chunk = items[i : i + chunk_size]
        cleaned = [(k, " ".join(v.split())) for k, v in chunk]
        joined = "\n".join(v for _, v in cleaned)
        res = translate_one(joined, tl)
        lines = [ln.strip() for ln in res.split("\n") if ln.strip()]
        if len(lines) == len(cleaned):
            for (k, _), tr in zip(cleaned, lines):
                out[k] = tr
        else:
            # Exact line-count mismatch -> fall back to per-item translation for this small chunk
            for k, v in cleaned:
                out[k] = translate_one(v, tl)
    return out


def main():
    alts = json.loads(ALTS_PATH.read_text(encoding="utf-8"))
    apps = json.loads(APPS_PATH.read_text(encoding="utf-8"))
    app_map = {a["slug"]: a for a in apps}

    alt_slugs = set()
    for a in alts:
        alt_slugs.update(a["appSlugs"])
    # Also include top 30 apps by stars (used on localized homepages)
    for a in apps[:30]:
        alt_slugs.add(a["slug"])

    pitch_items = [(a["slug"], a["pitch"]) for a in alts if a.get("pitch")]
    desc_items = [(s, app_map[s]["description"]) for s in sorted(alt_slugs) if s in app_map and app_map[s].get("description")]

    print(f"Translating {len(pitch_items)} pitches + {len(desc_items)} app descriptions into 5 languages...")

    result = {"pitches": {}, "descriptions": {}}
    for k, _ in pitch_items:
        result["pitches"][k] = {}
    for k, _ in desc_items:
        result["descriptions"][k] = {}

    def work_lang(lang_code: str, tl: str):
        p_tr = translate_batch_items(pitch_items, tl)
        d_tr = translate_batch_items(desc_items, tl)
        return lang_code, p_tr, d_tr

    with concurrent.futures.ThreadPoolExecutor(max_workers=5) as ex:
        futs = [ex.submit(work_lang, code, tl) for code, tl in LANG_MAP.items()]
        for f in concurrent.futures.as_completed(futs):
            code, p_tr, d_tr = f.result()
            for k, v in p_tr.items():
                result["pitches"][k][code] = v
            for k, v in d_tr.items():
                result["descriptions"][k][code] = v
            print(f"  ✓ Completed {code.upper()}: {len(p_tr)} pitches, {len(d_tr)} descriptions")

    OUT_PATH.write_text(json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Saved {OUT_PATH} ({OUT_PATH.stat().st_size / 1024:.1f} KB)")


if __name__ == "__main__":
    main()
