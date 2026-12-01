/* Only the YouTube content script can open Cobalt or ask for a transcript, and only for the video its tab shows. */

// YouTube's Android app client: its caption links work without the attestation the web player needs.
// When YouTube stops accepting this version, take the current one from yt-dlp's _base.py ("android").
const ANDROID_CLIENT = {
  clientName: "ANDROID",
  clientVersion: "21.26.364",
  androidSdkVersion: 30,
  osName: "Android",
  osVersion: "11"
};
const ANDROID_USER_AGENT = `com.google.android.youtube/${ANDROID_CLIENT.clientVersion} (Linux; U; Android 11) gzip`;

async function fetchJson(url, init) {
  const response = await fetch(url, { ...init, credentials: "omit", signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`YouTube ответил ошибкой ${response.status}.`);
  return response.json();
}

// The original-language track: a manual one in the language of the auto-generated track, else the auto-generated.
function pickTrack(tracks) {
  const auto = tracks.find((track) => track.kind === "asr");
  return tracks.find((track) => track.kind !== "asr" && auto && track.languageCode === auto.languageCode) || auto || tracks[0];
}

async function transcript(id) {
  const player = await fetchJson("https://www.youtube.com/youtubei/v1/player?prettyPrint=false", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "User-Agent": ANDROID_USER_AGENT,
      "X-YouTube-Client-Name": "3",
      "X-YouTube-Client-Version": ANDROID_CLIENT.clientVersion
    },
    body: JSON.stringify({ context: { client: { ...ANDROID_CLIENT, hl: "en" } }, videoId: id })
  });
  const status = player.playabilityStatus;
  if (status?.status !== "OK") throw new Error(`YouTube не отдал субтитры: ${status?.reason || status?.status || "неизвестная причина"}.`);
  const tracks = player.captions?.playerCaptionsTracklistRenderer?.captionTracks || [];
  if (!tracks.length) throw new Error("У этого видео нет субтитров.");
  const url = new URL(pickTrack(tracks).baseUrl);
  url.searchParams.set("fmt", "json3");
  const lines = YouTubeTools.json3Lines(await fetchJson(url));
  if (!lines.length) throw new Error("YouTube вернул пустые субтитры.");
  return { title: player.videoDetails?.title || "YouTube transcript", text: lines.join("\n") };
}

browser.runtime.onMessage.addListener((message, sender) => {
  if (sender.id !== browser.runtime.id || !sender.tab) return undefined;
  const id = YouTubeTools.videoId(sender.url || "");
  if (!id) return undefined;

  if (message.type === "open-cobalt") {
    return browser.tabs.create({ url: YouTubeTools.cobaltUrl(id) }).then(() => ({ ok: true }));
  }
  if (message.type === "transcript") return transcript(id);
  return undefined;
});
