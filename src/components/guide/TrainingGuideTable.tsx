import { ReactNode } from "react";
import { goalValues, TrainingGoal } from "../../common/trainingGoals";

// Read-only goal matrix: one card per goal with Reps, Sets, Load and Rest.
export const TrainingGuideTable = ({
  goals,
  actions,
}: {
  goals: TrainingGoal[];
  actions?: (goal: TrainingGoal) => ReactNode;
}) => (
  <ul className="flex flex-col gap-2" aria-label="Training goals">
    {goals.map((goal) => (
      <li
        key={goal.id}
        className="flex flex-col gap-2 rounded-2xl border border-gray-200 dark:border-gray-700 p-3"
      >
        <div className="flex items-start justify-between gap-2">
          <span className="font-bold text-text-light dark:text-text-dark">{goal.name}</span>
          {actions?.(goal)}
        </div>
        <dl className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {goalValues(goal).map(({ key, label, value }) => (
            <div key={key} className="flex flex-col rounded-xl bg-gray-50 dark:bg-gray-800/60 px-2.5 py-1.5">
              <dt className="text-[11px] font-semibold uppercase tracking-wide text-text-muted-light dark:text-text-muted-dark">
                {label}
              </dt>
              <dd className="text-sm font-semibold text-text-light dark:text-text-dark whitespace-pre-line break-words">{value || "—"}</dd>
            </div>
          ))}
        </dl>
        {goal.notes && <p className="text-sm text-text-muted-light dark:text-text-muted-dark whitespace-pre-line break-words">{goal.notes}</p>}
      </li>
    ))}
  </ul>
);
