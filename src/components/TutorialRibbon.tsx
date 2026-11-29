import type { TutorialProgress } from '../types/game';

interface TutorialRibbonProps {
  progress: TutorialProgress;
  onDismiss: () => void;
}

const STEPS = [
  {
    key: 'step1OpenedRoute' as const,
    num: 1,
    short: 'Open route',
    prompt: 'Drag from your hub to another city to open your first route.',
  },
  {
    key: 'step2ConfiguredServiceAndPlane' as const,
    num: 2,
    short: 'Service & freq',
    prompt: 'Tap your route to set its service tier & adjust aircraft frequency.',
  },
  {
    key: 'step3CheckedBacklogOrSlots' as const,
    num: 3,
    short: 'Backlog & slots',
    prompt: 'Tap an active airport to watch its backlog ring & daily gate slots.',
  },
  {
    key: 'step4HandledEvent' as const,
    num: 4,
    short: 'Live ops event',
    prompt: 'Let time run (1×–4×) and resolve your first Operations Dispatch alert.',
  },
];

export function TutorialRibbon({ progress, onDismiss }: TutorialRibbonProps) {
  if (progress.dismissed) return null;

  const firstIncompleteIdx = STEPS.findIndex((s) => !progress[s.key]);
  const allDone = firstIncompleteIdx === -1;
  const currentStep = allDone ? STEPS[STEPS.length - 1] : STEPS[firstIncompleteIdx];

  return (
    <div className="tutorial-wrap" aria-live="polite">
      <div id="tutorial-ribbon" className={`tutorial-ribbon ${allDone ? 'complete' : ''}`}>
        <div className="tutorial-dots" role="list" aria-label="Onboarding checklist">
          {STEPS.map((s, idx) => {
            const isCompleted = progress[s.key] && (allDone || idx < firstIncompleteIdx);
            const isActive = !allDone && idx === firstIncompleteIdx;
            const status = isCompleted
              ? 'completed'
              : isActive
              ? 'active'
              : 'upcoming';

            return (
              <span
                key={s.num}
                role="listitem"
                data-step={s.num}
                data-status={status}
                className={`tut-dot ${status}`}
                title={`${s.num}. ${s.short} (${status})`}
                aria-label={`Step ${s.num}: ${s.short}, ${status}`}
              >
                {isCompleted ? '✓' : s.num}
              </span>
            );
          })}
        </div>

        <div className="tutorial-copy">
          {allDone ? (
            <>
              <span className="tutorial-step-tag done">CHECKRIDE COMPLETE</span>
              <span className="tutorial-text">
                You’re cleared for ANZ operations — open the <strong>?</strong> manual anytime.
              </span>
            </>
          ) : (
            <>
              <span className="tutorial-step-tag active">
                STEP {currentStep.num}/4 · {currentStep.short.toUpperCase()}
              </span>
              <span className="tutorial-text">{currentStep.prompt}</span>
            </>
          )}
        </div>

        <button
          id="dismiss-tutorial-btn"
          type="button"
          className="tutorial-close"
          onClick={onDismiss}
          aria-label="Dismiss tutorial"
          title="Dismiss guide"
        >
          ×
        </button>
      </div>
    </div>
  );
}
