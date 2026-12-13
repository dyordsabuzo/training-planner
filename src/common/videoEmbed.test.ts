import { describe, expect, it } from "vitest";
import { videoEmbed } from "./videoEmbed";

describe("videoEmbed", () => {
  it("embeds YouTube links in any common form", () => {
    ["https://www.youtube.com/watch?v=dQw4w9WgXcQ", "https://youtu.be/dQw4w9WgXcQ", "https://m.youtube.com/shorts/dQw4w9WgXcQ"].forEach(
      (link) => expect(videoEmbed(link)?.src).toMatch(/^https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ\?/)
    );
  });

  it("mutes only when auto-playing", () => {
    expect(videoEmbed("https://youtu.be/dQw4w9WgXcQ")?.src).not.toContain("mute=1");
    expect(videoEmbed("https://youtu.be/dQw4w9WgXcQ", true)?.src).toContain("mute=1");
    expect(videoEmbed("https://vimeo.com/123456", true)?.src).toBe(
      "https://player.vimeo.com/video/123456?autoplay=1&playsinline=1&muted=1"
    );
  });

  it("plays video files directly", () => {
    expect(videoEmbed("https://cdn.example.com/squat.mp4")).toEqual({ kind: "video", src: "https://cdn.example.com/squat.mp4" });
  });

  it("can't embed other links", () => {
    expect(videoEmbed("https://www.instagram.com/p/abc/")).toBeNull();
    expect(videoEmbed("not a link")).toBeNull();
    expect(videoEmbed(undefined)).toBeNull();
  });
});
