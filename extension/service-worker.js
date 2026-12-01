// Right-click → save text, a link or a page into the board's "Saved" note.
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => chrome.contextMenus.create({
    id: 'bw-save', title: 'Add to Boardwise', contexts: ['selection', 'link', 'page'],
  }));
});
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== 'bw-save') return;
  const entry = info.selectionText
    ? { text: info.selectionText.slice(0, 2000), url: tab?.url, title: tab?.title }
    : { text: '', url: info.linkUrl || info.pageUrl, title: info.linkUrl || tab?.title };
  if (!/^https?:/i.test(entry.url || '')) delete entry.url;
  const { bwInbox = [] } = await chrome.storage.local.get('bwInbox');
  bwInbox.push(entry);
  await chrome.storage.local.set({ bwInbox: bwInbox.slice(-50) });
});
