import { matchHost } from './catalog.js';

function updateBadge(tabId, url) {
  const hit = matchHost(url);
  if (hit) {
    chrome.action.setBadgeText({ tabId, text: String(hit.count) });
    chrome.action.setBadgeBackgroundColor({ tabId, color: '#059669' });
    chrome.action.setTitle({
      tabId,
      title: `SelfHostAlt: ${hit.count} open-source alternatives to ${hit.name}`,
    });
  } else {
    chrome.action.setBadgeText({ tabId, text: '' });
    chrome.action.setTitle({ tabId, title: 'SelfHostAlt — Open-Source Alternatives' });
  }
}

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.url || changeInfo.status === 'complete') {
    updateBadge(tabId, changeInfo.url || tab.url || '');
  }
});

chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  try {
    const tab = await chrome.tabs.get(tabId);
    updateBadge(tabId, tab.url || '');
  } catch {}
});
