// How an exercise video link can be played inside the app: an embeddable
// player (YouTube, Vimeo), a direct video file, or null for anything else
// (opened in a new tab instead).
export type VideoEmbed = { kind: "iframe" | "video"; src: string };

const YOUTUBE_ID = /^[\w-]{11}$/;

const youtubeId = (url: URL) => {
  const host = url.hostname.replace(/^(www|m)\./, "");
  if (host === "youtu.be") return url.pathname.split("/")[1];
  if (host !== "youtube.com" && host !== "youtube-nocookie.com") return null;
  if (url.pathname === "/watch") return url.searchParams.get("v");
  const [, kind, id] = url.pathname.split("/");
  return ["shorts", "embed", "live"].includes(kind) ? id : null;
};

// `autoplay` (no user tap) starts muted, which browsers require to allow it.
export const videoEmbed = (link: string | undefined, autoplay = false): VideoEmbed | null => {
  let url: URL;
  try {
    url = new URL((link ?? "").trim());
  } catch {
    return null;
  }

  const yt = youtubeId(url);
  if (yt && YOUTUBE_ID.test(yt)) {
    const params = new URLSearchParams({ autoplay: "1", playsinline: "1", rel: "0", ...(autoplay && { mute: "1" }) });
    return { kind: "iframe", src: `https://www.youtube-nocookie.com/embed/${yt}?${params}` };
  }

  const host = url.hostname.replace(/^www\./, "");
  const vimeo = host === "vimeo.com" ? url.pathname.match(/^\/(\d+)/)?.[1] : null;
  if (vimeo) {
    const params = new URLSearchParams({ autoplay: "1", playsinline: "1", ...(autoplay && { muted: "1" }) });
    return { kind: "iframe", src: `https://player.vimeo.com/video/${vimeo}?${params}` };
  }

  if (/\.(mp4|webm|mov|m4v)$/i.test(url.pathname)) return { kind: "video", src: url.href };
  return null;
};
