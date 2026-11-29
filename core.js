/* Shared URL validation and transcript readers, independent of the page lifecycle. */
(() => {
  function videoId(value) {
    try {
      const url = new URL(value);
      if (url.protocol !== "https:" || url.hostname !== "www.youtube.com" || url.pathname !== "/watch") return null;
      const id = url.searchParams.get("v");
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

  function readSegments(root) {
    return Array.from(root.querySelectorAll("ytd-transcript-segment-renderer, transcript-segment-view-model"))
      .map((row) => {
        const text = row.querySelector(".segment-text, .ytwTranscriptSegmentViewModelText, span[role='text']");
        return text?.textContent.replace(/\s+/g, " ").trim() || "";
      })
      .filter(Boolean);
  }

  globalThis.YouTubeTools = { videoId, canonicalUrl, cobaltUrl, readSegments };
})();
