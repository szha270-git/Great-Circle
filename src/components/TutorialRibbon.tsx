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
    short: 'Service tier',
    prompt: 'Tap your route to set Full-Service, Low-Cost, or ULCC & check aircraft.',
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

  const completedCount = STEPS.filter((s) => progress[s.key]).length;
  const allDone = completedCount === STEPS.length;
  const currentStep = STEPS.find((s) => !progress[s.key]) ?? STEPS[STEPS.length - 1];

  return (
    <div className="tutorial-wrap" aria-live="polite">
      <div id="tutorial-ribbon" className={`tutorial-ribbon ${allDone ? 'complete' : ''}`}>
        <div className="tutorial-dots" aria-hidden="true">
          {STEPS.map((s) => {
            const done = progress[s.key];
            const active = !allDone && currentStep.num === s.num;
            return (
              <span
                key={s.num}
                className={`tut-dot ${done ? 'done' : active ? 'active' : ''}`}
                title={s.short}
              >
                {done ? '✓' : s.num}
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
              <span className="tutorial-step-tag">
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
