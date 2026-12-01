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

  // "1:23" or "1:02:03", the same as the transcript panel shows.
  function formatTime(ms) {
    const total = Math.floor(ms / 1000);
    const [h, m, s] = [Math.floor(total / 3600), Math.floor(total / 60) % 60, total % 60];
    const pad = (n) => String(n).padStart(2, "0");
    return h ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
  }

  // Captions in YouTube's json3 format, one line per cue in the panel's "1:23 text" form.
  function json3Lines(data) {
    return (data.events || [])
      .map((event) => {
        const text = (event.segs || []).map((seg) => seg.utf8 || "").join("").replace(/\s+/g, " ").trim();
        return text ? `${formatTime(event.tStartMs || 0)} ${text}` : "";
      })
      .filter(Boolean);
  }

  globalThis.YouTubeTools = { videoId, canonicalUrl, cobaltUrl, readSegments, json3Lines };
})();
