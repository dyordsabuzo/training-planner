import React from "react";

import { ConfirmDeleteButton } from "./ConfirmDeleteButton";
import { Button } from "@dyordsabuzo/ui-components";

type Props = {
  onCancel?: () => void;
  onDelete?: () => void;
  // Autosaving forms: a single Done (changes are already saved) in place of
  // Save and Cancel, with `status` beside it.
  onDone?: () => void;
  status?: React.ReactNode;
};
export const FormButtons = ({ onCancel, onDelete, onDone, status }: Props) => {
  return (
    <div className={`flex justify-between gap-2 py-4`}>
      {onDone ? (
        <div className="flex items-center gap-3">
          <Button label={"Done"} type="button" decoration="save" onClick={onDone} />
          {status}
        </div>
      ) : (
        <div className={`flex gap-2`}>
          <Button label={"Save"} type="submit" decoration="save" />
          <Button label={"Cancel"} decoration="cancel" onClick={onCancel} />
        </div>
      )}
      {onDelete && <ConfirmDeleteButton onDelete={onDelete} />}
    </div>
  );
};
