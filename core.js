/* Shared URL validation and transcript readers, independent of the page lifecycle. */
(() => {
  function videoId(value) {
    try {
      const url = new URL(value);
      if (url.protocol !== "https:" || url.hostname !== "www.youtube.com") return null;
      const id = url.pathname === "/watch" ? url.searchParams.get("v") : url.pathname.match(/^\/shorts\/([^/]+)\/?$/)?.[1];
      return id && /^[\w-]{11}$/.test(id) ? id : null;
    } catch {
      return null;
    }
  }

  function canonicalUrl(id) {
    if (!/^[\w-]{11}$/.test(id)) throw new Error("Некорректная ссылка на видео.");
    return `https://www.youtube.com/watch?v=${id}`;
  }

  function cobaltUrl(id) {
    return `https://cobalt.meowing.de/#${encodeURIComponent(canonicalUrl(id))}`;
  }

  // One line per segment: "1:23 text". The timestamp is taken by pattern because
  // the new markup may nest a screen-reader label ("1 minute, 23 seconds") inside it.
  function readSegments(root) {
    return Array.from(root.querySelectorAll("ytd-transcript-segment-renderer, transcript-segment-view-model"))
      .map((row) => {
        const text = row.querySelector(".segment-text, .ytwTranscriptSegmentViewModelText, span[role='text']")?.textContent.replace(/\s+/g, " ").trim();
        if (!text) return "";
        const time = row.querySelector(".segment-timestamp, .ytwTranscriptSegmentViewModelTimestamp")?.textContent.match(/\d+(?::\d{2}){1,2}/)?.[0];
        return time ? `${time} ${text}` : text;
      })
      .filter(Boolean);
  }

  globalThis.YouTubeTools = { videoId, canonicalUrl, cobaltUrl, readSegments };
})();
