import { faUpRightFromSquare } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";

type Props = {
  // "superset" or "exercise", for the accessible name.
  kind: string;
  name: string;
  onOpen: (name: string) => void;
};

// A list row's label as a pill that opens the item in its own modal on top
// of the current form.
export const OpenItemPill = ({ kind, name, onOpen }: Props) => (
  <button
    type="button"
    aria-label={`Open ${kind} ${name}`}
    title={`Open ${name}`}
    onClick={() => onOpen(name)}
    className="inline-flex max-w-full items-center gap-1.5 min-h-9 rounded-full border border-gray-300 dark:border-gray-600
      px-3 text-left text-sm font-medium text-text-light dark:text-text-dark hover:bg-gray-100 dark:hover:bg-gray-700
      focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
  >
    <span className="min-w-0 break-words">{name}</span>
    <FontAwesomeIcon icon={faUpRightFromSquare} className="shrink-0 text-[0.65rem] text-primary dark:text-primary-300" />
  </button>
);
