/* Only the YouTube content script can open Cobalt. */
browser.runtime.onMessage.addListener((message, sender) => {
  if (sender.id !== browser.runtime.id || !sender.tab || !YouTubeTools.videoId(sender.url || "")) return undefined;

  if (message.type === "open-cobalt") {
    const id = YouTubeTools.videoId(sender.url);
    return browser.tabs.create({ url: YouTubeTools.cobaltUrl(id) }).then(() => ({ ok: true }));
  }

  return undefined;
});
