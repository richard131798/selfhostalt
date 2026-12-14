# SelfHostAlt Chrome / Edge Extension (MV3)

Automatically highlights self-hosted, open-source alternatives with Docker Compose guides whenever you visit any of **94 commercial SaaS websites** (DocuSign, Notion, Jira, Sentry, Buffer, LaunchDarkly, 1Password, Miro, Eventbrite, and more).

## Privacy-First Design
- **Minimal Permissions**: Uses only `tabs` to read the active tab hostname locally. Zero `<all_urls>` host permissions, zero content scripts injected into web pages, zero remote tracking or analytics.
- **100% Offline Matching**: All 93 SaaS catalogs are bundled directly inside `catalog.js`.

## Test Locally in Chrome / Edge / Brave
1. Open `chrome://extensions`
2. Enable **Developer mode** (top right)
3. Click **Load unpacked** and select this `extension/` folder
4. Visit `https://docusign.com` or `https://notion.so` — an emerald badge appears with the exact count of open-source alternatives.

## Chrome Web Store / Edge Add-ons Upload
Run `node scripts/build-extension.mjs` to regenerate the catalog and package `dist-extension/selfhostalt-chrome-extension-v1.0.0.zip`.
