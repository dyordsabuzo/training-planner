import { useState } from "react";
import { createPortal } from "react-dom";
import { faArrowDown, faArrowUp, faUpRightFromSquare, faXmark } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { VideoEmbed } from "../../common/videoEmbed";

type Props = {
  title: string;
  link: string;
  embed: VideoEmbed;
  onClose: () => void;
};

const ICON_BUTTON = `min-h-9 min-w-9 flex items-center justify-center rounded-full text-white/80
  hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white`;

// Floating mini-player docked in a corner so the exercise's targets and Done
// stay usable while it plays. It can move between bottom and top so it never
// covers what's needed. Doesn't loop.
export const VideoPanel = ({ title, link, embed, onClose }: Props) => {
  const [dock, setDock] = useState<"bottom" | "top">("bottom");

  return createPortal(
    <div
      role="region"
      aria-label={`${title} video`}
      className={`fixed z-40 right-3 w-[min(62vw,20rem)] lg:w-96 overflow-hidden rounded-2xl bg-gray-900 shadow-2xl
        ring-1 ring-black/20 ${
          dock === "bottom" ? "bottom-[max(5.5rem,calc(env(safe-area-inset-bottom)+5.5rem))]" : "top-20"
        }`}
    >
      <div className="flex items-center gap-1 pl-3 pr-1 py-0.5">
        <span className="grow min-w-0 truncate text-xs font-bold uppercase tracking-wide text-white">{title}</span>
        <button
          type="button"
          aria-label={dock === "bottom" ? "Move video to top" : "Move video to bottom"}
          title={dock === "bottom" ? "Move to top" : "Move to bottom"}
          className={ICON_BUTTON}
          onClick={() => setDock(dock === "bottom" ? "top" : "bottom")}
        >
          <FontAwesomeIcon icon={dock === "bottom" ? faArrowUp : faArrowDown} />
        </button>
        <a
          href={link}
          target="_blank"
          rel="noreferrer"
          aria-label="Open video in a new tab"
          title="Open in a new tab"
          className={ICON_BUTTON}
        >
          <FontAwesomeIcon icon={faUpRightFromSquare} />
        </a>
        <button type="button" aria-label="Close video" title="Close" className={ICON_BUTTON} onClick={onClose}>
          <FontAwesomeIcon icon={faXmark} />
        </button>
      </div>
      <div className="aspect-video bg-black">
        {embed.kind === "iframe" ? (
          <iframe
            title={`${title} video`}
            src={embed.src}
            className="w-full h-full"
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
          />
        ) : (
          <video
            src={embed.src}
            className="w-full h-full"
            controls
            autoPlay
            muted
            playsInline
            aria-label={`${title} video`}
          />
        )}
      </div>
    </div>,
    document.body
  );
};
