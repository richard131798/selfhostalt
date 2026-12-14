#!/usr/bin/env python3
"""Parse awesome-selfhosted/README.md into structured JSON with 100+ commercial SaaS alternatives."""
import json
import os
import re
from collections import defaultdict

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC_MD = os.environ.get("AWESOME_SELFHOSTED_MD", os.path.join(BASE_DIR, "..", "..", "awesome-selfhosted", "README.md"))
OUT_DIR = os.path.join(BASE_DIR, "src", "data")
os.makedirs(OUT_DIR, exist_ok=True)


def slugify(text: str) -> str:
    s = text.lower().strip()
    s = re.sub(r"[^a-z0-9]+", "-", s)
    return s.strip("-") or "item"


# 100 high-CPC commercial SaaS benchmarks (name, est team monthly USD, pitch, matching app/category hints)
SAAS_CATALOG = [
    ("Google Analytics", 0, "Privacy-first, cookie-free web analytics you own 100% — no GDPR banners, no sampling.", ["umami", "plausible", "matomo", "goatcounter", "rybbit", "swetrix", "hitkeep", "offen", "liwan"], ["analytics"]),
    ("Notion", 120, "Own your company wiki, docs, and knowledge base on your own server with zero per-seat fees.", ["appflowy", "affine", "outline", "bookstack", "trilium", "siyuan", "docmost", "wiki.js", "silverbullet"], ["wikis", "note-taking"]),
    ("Slack", 150, "Unlimited message history, channels, and team chat without paying $8.75/user/month.", ["mattermost", "rocketchat", "zulip", "element", "matrix", "revolt", "nextcloud talk"], ["custom-communication"]),
    ("Zapier", 199, "Run unlimited workflow automations with zero per-task overage charges.", ["activepieces", "automatisch", "huginn", "kestra", "n8n", "windmill", "flowctl"], ["automation"]),
    ("Dropbox", 180, "Private cloud file sync and sharing on cheap object storage or your own VPS.", ["nextcloud", "owncloud", "seafile", "syncthing", "filebrowser", "opencloud"], ["file-transfer-synchronization"]),
    ("Google Drive", 144, "Full file sync, collaborative office editing, and zero third-party scanning.", ["nextcloud", "owncloud", "seafile", "opencloud", "cryptpad"], ["file-transfer-synchronization", "office-suites"]),
    ("Jira", 160, "Fast, clean issue tracking and sprint management without enterprise bloat.", ["plane", "taiga", "openproject", "redmine", "vikunja", "focalboard", "planka", "leantime"], ["task-management"]),
    ("Trello", 100, "Self-hosted Kanban boards for unlimited team members and private projects.", ["planka", "wekan", "vikunja", "kanboard", "focalboard", "plane", "nullboard"], ["task-management"]),
    ("Airtable", 240, "Turn Postgres/MySQL into a collaborative spreadsheet database with no row limits.", ["nocodb", "baserow", "teable", "grist", "directus"], ["database-management", "software-development-low-code"]),
    ("Mailchimp", 150, "Send newsletters and drip campaigns via AWS SES/SMTP at 1/10th the cost.", ["listmonk", "mautic", "keila", "postal", "dittofeed", "billionmail"], ["mailing-lists-and-newsletters"]),
    ("Calendly", 120, "White-label booking and scheduling pages with full calendar sync.", ["cal.com", "rallly", "easy!appointments", "calendso", "alf.io"], ["booking-and-scheduling"]),
    ("Salesforce", 500, "Own your customer pipeline and CRM data without $150/seat lock-in.", ["twenty", "espocrm", "suitecrm", "odoo", "erpnext", "monica", "krayin"], ["customer-relationship-management-crm"]),
    ("HubSpot", 450, "Self-hosted CRM and marketing automation without contact-tier pricing traps.", ["twenty", "espocrm", "suitecrm", "mautic", "dittofeed"], ["customer-relationship-management-crm"]),
    ("Zendesk", 350, "Omnichannel helpdesk and live chat with full ownership of customer conversations.", ["chatwoot", "zammad", "freescout", "osticket", "uvdesk", "helpdesk"], ["ticketing"]),
    ("Intercom", 399, "Live chat, shared inbox, and AI support without per-seat + per-resolution billing.", ["chatwoot", "papercups", "chaskiq", "zammad"], ["ticketing"]),
    ("Buffer", 99, "Schedule and cross-post social media content across platforms with zero channel limits.", ["postiz", "mixpost", "socioboard"], ["analytics"]),
    ("Hootsuite", 249, "Social media publishing and analytics you host yourself for a fraction of the cost.", ["postiz", "mixpost", "socioboard"], ["analytics"]),
    ("Mixpanel", 280, "Product analytics, funnels, and session replay with full data residency.", ["posthog", "aptabase", "countly", "swetrix", "umami"], ["analytics"]),
    ("Amplitude", 300, "Self-hosted event analytics and user behavior tracking without event-volume tax.", ["posthog", "countly", "aptabase", "matomo"], ["analytics"]),
    ("Datadog", 500, "Infrastructure metrics, logs, and APM monitoring without surprise host bills.", ["grafana", "prometheus", "signoz", "netdata", "beszel", "zabbix", "uptime kuma"], ["monitoring"]),
    ("1Password", 96, "Zero-knowledge password vault for teams and families hosted on your own hardware.", ["vaultwarden", "bitwarden", "passbolt", "keepass", "padloc"], ["password-managers"]),
    ("LastPass", 72, "Audited open-source password manager with full control over encrypted vaults.", ["vaultwarden", "bitwarden", "passbolt", "keepass"], ["password-managers"]),
    ("Zoom", 160, "End-to-end encrypted video meetings right in the browser with no 40-minute limits.", ["jitsi", "bigbluebutton", "mirotalk", "livekit", "galene"], ["video-conferencing"]),
    ("GitHub", 120, "Self-hosted Git repositories, CI/CD pipelines, and issue tracking behind your firewall.", ["gitea", "forgejo", "gitlab", "onedev", "gogs"], ["project-management"]),
    ("Heroku", 250, "Git-push PaaS deployment on any $5/mo VPS with automatic SSL and Docker support.", ["coolify", "dokku", "caprover", "dokploy", "piku"], ["paas"]),
    ("Vercel", 200, "Deploy Next.js, Astro, and Docker apps on your own server with zero bandwidth overages.", ["coolify", "dokploy", "dokku", "caprover"], ["paas"]),
    ("Netlify", 150, "Self-hosted static and full-stack web deployments with instant git previews.", ["coolify", "dokploy", "dokku", "caprover"], ["paas"]),
    ("Typeform", 99, "Beautiful conversational forms and surveys with unlimited responses.", ["formbricks", "heyform", "ohmyform", "limesurvey", "opnform", "yakforms"], ["polls-and-events"]),
    ("Google Forms", 60, "Privacy-friendly self-hosted forms, surveys, and quizzes with full data export.", ["formbricks", "heyform", "limesurvey", "opnform", "yakforms"], ["polls-and-events"]),
    ("Shopify", 299, "Zero transaction fees and full checkout customization on your own storefront.", ["medusa", "saleor", "prestashop", "bagisto", "vendure", "woocommerce", "opencart"], ["e-commerce"]),
    ("Google Photos", 120, "AI-powered face/object search and mobile photo backup on your own drive.", ["immich", "photoprism", "ente", "lychee", "piwigo", "librephotos"], ["photo-and-video-galleries"]),
    ("Spotify", 132, "Stream your personal lossless music library anywhere with zero subscription fees.", ["navidrome", "jellyfin", "funkwhale", "ampache", "koel", "subsonic", "gonic"], ["audio-streaming"]),
    ("Netflix", 180, "Organize and stream your personal media library across every TV and phone.", ["jellyfin", "kodi", "stremio", "dim"], ["video-streaming", "multimedia-streaming"]),
    ("Pocket", 60, "Save articles, bookmarks, and full-page snapshots permanently without link rot.", ["wallabag", "hoarder", "karakeep", "linkwarden", "readeck", "linkding"], ["bookmarks-and-link-sharing"]),
    ("Evernote", 130, "Markdown notes, web clipping, and end-to-end sync across desktop and mobile.", ["joplin", "trilium", "siyuan", "memos", "standard notes", "notesnook"], ["note-taking"]),
    ("DocuSign", 240, "Legally binding PDF e-signatures hosted privately with zero per-envelope fees.", ["docuseal", "documenso", "opensign"], ["document-management"]),
    ("Figma", 180, "Open-standards SVG/CSS design and prototyping for product teams.", ["penpot"], ["collaborative", "office-suites"]),
    ("Bitly", 120, "Branded short links and click analytics on your own custom domain.", ["shlink", "yourls", "kutt", "dub", "polr", "sink"], ["url-shorteners"]),
    ("Sentry", 180, "Real-time application error tracking and performance monitoring.", ["glitchtip", "sentry", "bugsink", "signoz"], ["monitoring"]),
    ("Auth0", 300, "SSO, OAuth2, OIDC, and user authentication without per-MAU pricing spikes.", ["authentik", "keycloak", "authelia", "zitadel", "pocket id", "logto"], ["federated-identity"]),
    ("Okta", 400, "Enterprise identity provider and single sign-on under your own control.", ["authentik", "keycloak", "authelia", "zitadel", "kanidm"], ["federated-identity"]),
    ("QuickBooks", 180, "Self-hosted double-entry accounting, invoicing, and expense tracking.", ["akaunting", "invoice ninja", "firefly iii", "actual", "bigcapital", "crater"], ["money-budgeting-and-management"]),
    ("FreshBooks", 150, "Client invoicing, time tracking, and payment links with zero monthly SaaS tax.", ["invoice ninja", "akaunting", "crater", "kimai", "solidtime"], ["money-budgeting-and-management", "time-tracking"]),
    ("ChatGPT", 240, "Private AI chat interfaces connected to local Ollama models or BYOK APIs.", ["open webui", "librechat", "lobechat", "anythingllm", "jan", "ollama"], ["generative-artificial-intelligence"]),
    ("Confluence", 160, "Structured team wikis and technical documentation hosted on your own VPS.", ["bookstack", "outline", "wiki.js", "docmost", "xwiki", "mediawiki"], ["wikis"]),
    ("Linear", 160, "Fast keyboard-first issue tracking and product roadmaps you self-host.", ["plane", "vikunja", "gitea", "forgejo", "huly"], ["task-management"]),
    ("Asana", 220, "Project timelines, task assignments, and team collaboration without per-seat bills.", ["openproject", "plane", "taiga", "leantime", "vikunja", "planka"], ["task-management"]),
    ("Monday.com", 240, "Work OS boards, CRM tables, and project views hosted privately.", ["plane", "openproject", "nocodb", "baserow", "taiga"], ["task-management"]),
    ("ClickUp", 190, "All-in-one docs, tasks, and sprints running on your own infrastructure.", ["plane", "affine", "appflowy", "openproject", "vikunja"], ["task-management"]),
    ("Basecamp", 299, "Calm project management, message boards, and file sharing for flat VPS cost.", ["openproject", "leantime", "nextcloud", "taiga"], ["task-management"]),
    ("Substack", 120, "Publish paid newsletters and blogs with zero 10% platform revenue cut.", ["ghost", "listmonk", "writefreely", "keila"], ["blogging-platforms", "mailing-lists-and-newsletters"]),
    ("Medium", 60, "Own your publication, custom domain, and subscriber list permanently.", ["ghost", "writefreely", "plume", "wordpress", "hugo"], ["blogging-platforms"]),
    ("WordPress.com", 150, "Self-hosted CMS and publishing engines with full theme and plugin freedom.", ["ghost", "strapi", "directus", "payload", "grav", "wagtail"], ["content-management-systems"]),
    ("Contentful", 300, "Headless CMS with REST & GraphQL APIs hosted on your own Postgres database.", ["strapi", "directus", "payload", "cockpit", "pocketbase"], ["content-management-systems"]),
    ("Sanity", 250, "Structured content studio and headless API without API request overages.", ["directus", "strapi", "payload", "pocketbase"], ["content-management-systems"]),
    ("Firebase", 200, "Realtime database, auth, storage, and edge functions you self-host cleanly.", ["supabase", "appwrite", "pocketbase", "nhost", "directus"], ["software-development-low-code", "database-management"]),
    ("Retool", 350, "Build internal admin panels and SQL dashboards on your own servers.", ["appsmith", "tooljet", "budibase", "windmill", "lowcoder", "noco"], ["software-development-low-code"]),
    ("Tableau", 420, "Self-hosted BI dashboards, SQL queries, and visual charts for teams.", ["metabase", "superset", "redash", "lightdash", "grafana", "shaper"], ["analytics"]),
    ("Power BI", 300, "Open-source business intelligence and interactive SQL reporting.", ["metabase", "superset", "redash", "shaper", "lightdash"], ["analytics"]),
    ("Looker", 500, "Modern BI exploration and embedded dashboards without enterprise contracts.", ["metabase", "superset", "lightdash", "redash"], ["analytics"]),
    ("PagerDuty", 250, "Uptime checks, incident alerts, and on-call notifications on your own VPS.", ["uptime kuma", "healthchecks", "gatus", "statping", "cabot", "keep"], ["monitoring"]),
    ("Statuspage", 120, "Public status pages and incident updates hosted on your custom domain.", ["uptime kuma", "cachet", "gatus", "cstate", "vigil"], ["monitoring"]),
    ("Pingdom", 120, "Website uptime monitoring and latency alerts from your own servers.", ["uptime kuma", "gatus", "healthchecks", "checkmate"], ["monitoring"]),
    ("LaunchDarkly", 300, "Feature flags, gradual rollouts, and A/B experiments without per-seat pricing.", ["unleash", "flagsmith", "flipt", "posthog", "growthbook"], ["feature-toggle"]),
    ("Postman", 180, "Open-source API client, testing, and documentation you can self-host.", ["hoppscotch", "bruno", "yaak", "insomnia"], ["api-management"]),
    ("WeTransfer", 120, "Drag-and-drop encrypted file sharing with custom expiry and zero size caps.", ["pairdrop", "pingvin share", "send", "projectsend", "gokapi", "chibisafe"], ["single-click"]),
    ("Pastebin", 50, "Zero-knowledge encrypted code and text snippets hosted privately.", ["privatebin", "microbin", "wastebin", "hastebin", "opaste"], ["pastebins"]),
    ("Feedly", 96, "Fast, ad-free RSS and Atom feed aggregator under your full control.", ["miniflux", "freshrss", "tiny tiny rss", "commafeed", "yarr"], ["feed-readers"]),
    ("Goodreads", 50, "Track your reading list, books, and reviews privately without Amazon tracking.", ["bookwyrm", "hardcover", "calibre-web", "audiobookshelf", "kavita"], ["e-books", "reading"]),
    ("Audible", 150, "Self-hosted audiobook and podcast server with native mobile apps.", ["audiobookshelf", "booksonic", "kavita", "komga"], ["e-books", "audio-streaming"]),
    ("Mint / YNAB", 110, "Envelope budgeting, bank tracking, and net worth reports you own 100%.", ["actual", "firefly iii", "maybe", "sure", "ghostfolio"], ["money-budgeting-and-management"]),
    ("Splitwise", 60, "Split group expenses and trip bills with friends with zero daily limits.", ["spliit", "cospend", "ihateMoney", "firefly"], ["money-budgeting-and-management"]),
    ("Todoist", 72, "Tasks, recurring reminders, and personal productivity synced privately.", ["vikunja", "super productivity", "tasks", "donetick", "planka"], ["task-management"]),
    ("Toggl", 120, "Time tracking, billable hours, and client timesheets hosted on your VPS.", ["kimai", "solidtime", "traggo", "wakapi", "activitywatch"], ["time-tracking"]),
    ("Clockify", 100, "Open-source team time tracker with invoicing and project reports.", ["kimai", "solidtime", "traggo", "wakapi"], ["time-tracking"]),
    ("Linktree", 96, "Fast bio-link landing pages on your own domain with full branding.", ["littlelink", "linkstack", "lynx", "shlink"], ["bookmarks-and-link-sharing", "url-shorteners"]),
    ("Disqus", 120, "Lightweight, privacy-respecting blog comments with zero ad trackers.", ["remark42", "isso", "commento", "cusdis", "artalk", "giscus"], ["communication-social"]),
    ("Discord", 120, "Self-hosted voice, video, and community chat servers you fully control.", ["revolt", "element", "matrix", "mumble", "rocketchat", "zulip"], ["custom-communication"]),
    ("Reddit / Circle", 199, "Run your own community forum, Q&A, and member discussions.", ["discourse", "flarum", "lemmy", "nodebb", "forem", "misago"], ["social-networks-and-forums"]),
    ("Twitter / X", 100, "Federated microblogging and social timelines owned by your community.", ["mastodon", "pleroma", "misskey", "akkoma", "gotosocial"], ["social-networks-and-forums"]),
    ("YouTube", 150, "Self-hosted video publishing and federated streaming without algorithm lock-in.", ["peertube", "mediacms", "owncast", "invidious"], ["video-streaming"]),
    ("Twitch", 150, "Live video streaming with built-in chat hosted on your own VPS.", ["owncast", "peertube", "restreamer", "ganymede"], ["video-streaming"]),
    ("Imgur", 60, "Private image hosting, screenshot sharing, and galleries on your domain.", ["zipline", "chevereto", "immich", "lychee", "chibisafe"], ["photo-and-video-galleries"]),
    ("Wayback Machine", 100, "Archive webpages, PDFs, and media locally before links disappear.", ["archivebox", "wayback", "wallabag", "readeck", "linkwarden"], ["archiving"]),
    ("SendGrid", 150, "Self-hosted transactional SMTP mail delivery and bounce tracking.", ["postal", "mailcow", "stalwart", "mailu", "maddy"], ["mail-transfer-agents", "email-complete"]),
    ("Google Workspace Mail", 144, "Complete self-hosted email server, webmail, calendar, and contacts.", ["mailcow", "mailu", "stalwart", "roundcube", "snappymail", "sogo"], ["email-complete", "webmail"]),
    ("Doodle", 84, "Poll groups for meeting dates and event availability without tracking.", ["rallly", "framadate", "crab fit", "cal.com"], ["polls-and-events", "booking-and-scheduling"]),
    ("Miro", 160, "Infinite collaborative whiteboards and architecture diagrams self-hosted.", ["excalidraw", "tldraw", "drawnix", "penpot", "affine"], ["office-suites", "note-taking"]),
    ("Overleaf", 180, "Collaborative LaTeX editor and PDF compiler hosted for research teams.", ["overleaf", "sharelatex", "cocalc"], ["document-management", "office-suites"]),
    ("Paperless / DocuWare", 200, "OCR scan, tag, and full-text search every receipt and PDF document.", ["paperless-ngx", "papermerge", "mayan", "teedy"], ["document-management"]),
    ("Plex", 120, "100% free open-source media server with hardware transcoding and no Plex Pass.", ["jellyfin", "kodi", "navidrome", "audiobookshelf"], ["multimedia-streaming"]),
    ("Sonos / Roon", 150, "High-resolution multi-room music server running on lightweight Linux hardware.", ["navidrome", "lms", "mpd", "mopidy", "ampache"], ["audio-streaming"]),
    ("Strava", 80, "Private GPS workout tracking, cycling/running maps, and fitness stats.", ["wger", "endurain", "fittrackee", "dawarich", "owntracks"], ["health-and-fitness"]),
    ("Google Maps Timeline", 50, "Private location history, GPX maps, and travel stats stored locally.", ["dawarich", "owntracks", "traccar", "uMap"], ["maps-and-global"]),
    ("HomeKit / SmartThings", 100, "Local-first smart home automation with zero cloud dependency.", ["home assistant", "openhab", "domoticz", "node-red"], ["internet-of-things"]),
    ("Ring / Nest Cam", 180, "Local NVR security camera recording with AI person/car detection.", ["frigate", "zoneminder", "shinobi", "motioneye", "viseron"], ["video-surveillance"]),
    ("Tailscale / Hamachi", 120, "Self-hosted WireGuard mesh VPN and private overlay networking.", ["headscale", "netbird", "wg-easy", "firezone", "nebula"], ["vpn", "proxy"]),
    ("Cloudflare Tunnel / ngrok", 120, "Expose local services securely to the internet via your own VPS.", ["pangolin", "frp", "rathole", "bore", "chisel"], ["proxy", "network-utilities"]),
    ("Kajabi / Teachable", 299, "Host online courses, quizzes, and student cohorts with zero platform fees.", ["moodle", "canvas", "chamilo", "ilias", "open edx"], ["learning-and-courses"]),
    ("Eventbrite", 180, "Sell event tickets and manage check-ins on your own domain with zero ticket fees.", ["pretix", "hi.events", "alf.io", "mobilizon", "indico"], ["conference-management", "polls-and-events"]),
]

with open(SRC_MD, encoding="utf-8") as f:
    lines = f.readlines()

current_cat = None
current_cat_desc = ""
apps = []
cat_counts = defaultdict(int)
cat_descs = {}
seen_slugs = set()

entry_re = re.compile(r"^- \[([^\]]+)\]\((https?://[^)]+)\)\s*(?:`⚠`\s*)?-\s*(.+)$")

for line in lines:
    line = line.rstrip("\n")
    if line.startswith("### "):
        cat_name = line[4:].strip()
        if cat_name.lower() in ("list of licenses", "external links", "contributing"):
            current_cat = None
            continue
        current_cat = cat_name
        current_cat_desc = ""
        continue
    if not current_cat:
        continue
    if line.startswith("## "):
        current_cat = None
        continue
    if not current_cat_desc and line and not line.startswith(("-", "*", "_", "**[")):
        clean_d = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", line).strip()
        if len(clean_d) > 15:
            current_cat_desc = clean_d
            cat_descs[current_cat] = clean_d
        continue

    m = entry_re.match(line)
    if not m:
        continue

    name, homepage, rest = m.group(1).strip(), m.group(2).strip(), m.group(3).strip()
    non_free_deps = "`⚠`" in line

    backticks = re.findall(r"`([^`]+)`", rest)
    license_name = backticks[-2] if len(backticks) >= 2 else (backticks[-1] if backticks else "Open Source")
    stack = backticks[-1] if len(backticks) >= 2 else "Self-Hosted"
    if license_name == "⚠":
        license_name = "Open Source"

    demo_m = re.search(r"\[Demo\]\((https?://[^)]+)\)", rest)
    src_m = re.search(r"\[Source Code\]\((https?://[^)]+)\)", rest)
    demo_url = demo_m.group(1) if demo_m else ""
    source_url = src_m.group(1) if src_m else (homepage if "github.com" in homepage or "gitlab.com" in homepage else "")

    desc = re.sub(r"\(\[(?:Demo|Source Code|Clients)\].*?\)", "", rest)
    desc = re.sub(r"`[^`]+`", "", desc)
    desc = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", desc)
    desc = re.sub(r"\s+", " ", desc).strip().rstrip(".") + "."

    base_slug = slugify(name)
    slug = base_slug
    idx = 2
    while slug in seen_slugs:
        slug = f"{base_slug}-{idx}"
        idx += 1
    seen_slugs.add(slug)

    has_docker = "docker" in stack.lower() or "k8s" in stack.lower()
    cat_slug = slugify(current_cat)
    cat_counts[current_cat] += 1

    apps.append({
        "name": name,
        "slug": slug,
        "homepage": homepage,
        "sourceUrl": source_url,
        "demoUrl": demo_url,
        "description": desc,
        "category": current_cat,
        "categorySlug": cat_slug,
        "license": license_name,
        "stack": stack,
        "hasDocker": has_docker,
        "nonFreeDeps": non_free_deps,
        "replaces": [],
    })

# Map all 100 commercial SaaS products to matching apps
alternatives = []
for saas_name, monthly_usd, pitch, name_hints, cat_hints in SAAS_CATALOG:
    matched_slugs = []
    saas_low = saas_name.lower()
    saas_first = saas_low.split("/")[0].strip()

    # Pass 1: exact name hints or explicit description mention
    for app in apps:
        an = app["name"].lower()
        ad = app["description"].lower()
        if any(h == an or h in an for h in name_hints) or (len(saas_first) >= 4 and saas_first in ad):
            matched_slugs.append(app["slug"])

    # Pass 2: category fallback so every single one of the 100 pages has rich vetted apps (6-12)
    if len(matched_slugs) < 5:
        for app in apps:
            if app["slug"] in matched_slugs:
                continue
            if any(ch in app["categorySlug"] for ch in cat_hints):
                matched_slugs.append(app["slug"])
            if len(matched_slugs) >= 8:
                break

    # Deduplicate preserving priority order
    seen = set()
    unique_slugs = []
    for s in matched_slugs:
        if s not in seen:
            seen.add(s)
            unique_slugs.append(s)
    unique_slugs = unique_slugs[:12]

    if not unique_slugs:
        continue

    # Back-populate replaces[] on top matched apps
    for app in apps:
        if app["slug"] in unique_slugs[:6] and saas_name not in app["replaces"]:
            app["replaces"].append(saas_name)

    alternatives.append({
        "name": saas_name,
        "slug": slugify(saas_name),
        "count": len(unique_slugs),
        "appSlugs": unique_slugs,
        "estYearlySavingsUsd": monthly_usd * 12 if monthly_usd else 600,
        "pitch": pitch,
    })

categories = [
    {
        "name": cat_name,
        "slug": slugify(cat_name),
        "count": count,
        "description": cat_descs.get(cat_name, f"Self-hosted open-source {cat_name} software you can deploy on your own server."),
    }
    for cat_name, count in sorted(cat_counts.items(), key=lambda x: (-x[1], x[0]))
]

with open(os.path.join(OUT_DIR, "apps.json"), "w", encoding="utf-8") as f:
    json.dump(apps, f, ensure_ascii=False, indent=2)
with open(os.path.join(OUT_DIR, "categories.json"), "w", encoding="utf-8") as f:
    json.dump(categories, f, ensure_ascii=False, indent=2)
with open(os.path.join(OUT_DIR, "alternatives.json"), "w", encoding="utf-8") as f:
    json.dump(alternatives, f, ensure_ascii=False, indent=2)

print(f"Parsed {len(apps)} apps | {len(categories)} categories | {len(alternatives)} commercial SaaS alternative pages")
