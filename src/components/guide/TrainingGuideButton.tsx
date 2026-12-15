import { useCallback, useEffect, useState } from "react";
import { Modal } from "@dyordsabuzo/ui-components";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { faBookOpen } from "@fortawesome/free-solid-svg-icons";
import { useTrainingGoals } from "../../common/trainingGoals";
import { TrainingGuideTable } from "./TrainingGuideTable";

// "Training guide" link that opens the org's goal matrix for reference while
// setting reps, sets and rest. Hidden when the org hasn't defined any goals.
export const TrainingGuideButton = () => {
  const [open, setOpen] = useState(false);
  const { goals } = useTrainingGoals();
  const close = useCallback(() => setOpen(false), []);

  // Opened over a form modal: Escape closes only the guide. Caught on window
  // in the capture phase, before the modals' document listeners see it.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      setOpen(false);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open]);

  if (!goals.length) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="self-start flex items-center gap-1.5 min-h-11 px-1 text-sm font-semibold text-primary hover:underline
          focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded"
      >
        <FontAwesomeIcon icon={faBookOpen} />
        Training guide
      </button>
      {open && (
        <Modal title="Training guide" isOpen onClose={close} size="lg">
          <TrainingGuideTable goals={goals} />
        </Modal>
      )}
    </>
  );
};
