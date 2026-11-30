import { formatMoneyCompact } from '../sim/catalog';
import type { ActiveGlobalEvent } from '../types/game';

interface EventModalProps {
  event: ActiveGlobalEvent;
  onResolve: (choiceId: string) => void;
}

export function EventModal({ event, onResolve }: EventModalProps) {
  const formatRep = (d: number) => (d > 0 ? `+${d}%` : `${d}%`);

  return (
    <div
      className="modal-backdrop dispatch-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="global-event-title"
    >
      <div
        id="global-event-modal"
        data-testid="global-event-modal"
        className="dispatch-card notam-card"
      >
        {/* Archival NOTAM Bulletin Header */}
        <div className="dispatch-header">
          <div className="dispatch-kicker-row">
            <span className="dispatch-kicker mono">{event.notamCode}</span>
            <span className="dispatch-pill notam">{event.regionLabel}</span>
          </div>

          <h2 id="global-event-title" className="dispatch-title">
            {event.title}
          </h2>
          <p className="dispatch-summary">{event.summary}</p>

          <div className="dispatch-telemetry notam-telemetry">
            <div className="dispatch-chip">
              <span>DURATION</span>
              <strong>{event.durationDays} DAYS</strong>
            </div>
            <div className="dispatch-chip">
              <span>IMPACT SCOPE</span>
              <strong>{event.affectedLabel}</strong>
            </div>
          </div>
        </div>

        {/* Strategic Response Options */}
        <div className="dispatch-body">
          <div className="section-label">Select Network Dispatch Response</div>

          <div className="dispatch-options">
            {event.choices.map((choice) => (
              <button
                key={choice.id}
                id={`global-event-choice-${choice.id}`}
                type="button"
                className={`dispatch-option ${choice.recommended ? 'recommended' : ''}`}
                onClick={() => onResolve(choice.id)}
              >
                <div className="dispatch-option-top">
                  <span className="dispatch-option-title">
                    {choice.label}
                    <span
                      className="badge neutral mono"
                      style={{ marginLeft: 6, fontSize: 9.5 }}
                    >
                      {choice.tag}
                    </span>
                  </span>
                  <div className="dispatch-deltas mono">
                    {choice.cashDelta !== 0 ? (
                      <span className={choice.cashDelta < 0 ? 'neg' : 'pos'}>
                        {formatMoneyCompact(choice.cashDelta, true)}
                      </span>
                    ) : null}
                    {choice.repDelta !== 0 ? (
                      <span className={choice.repDelta > 0 ? 'pos' : 'neg'}>
                        Rep {formatRep(choice.repDelta)}
                      </span>
                    ) : null}
                  </div>
                </div>
                <div className="dispatch-option-note">{choice.effectSummary}</div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
