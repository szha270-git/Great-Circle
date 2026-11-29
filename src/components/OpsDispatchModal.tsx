import { useState } from 'react';
import {
  AIRPORTS_BY_CODE,
  SERVICE_TIER_CONFIG,
  formatMoneyCompact,
} from '../sim/catalog';
import { previewOpsResolution } from '../sim/simulation';
import type { ActiveOpsEvent, OpsResolutionChoice } from '../types/game';

interface OpsDispatchModalProps {
  event: ActiveOpsEvent;
  onResolve: (choice: OpsResolutionChoice) => void;
}

const TYPE_BADGE: Record<ActiveOpsEvent['type'], string> = {
  weather: 'WEATHER',
  diversion: 'DIVERSION',
  knockon: 'KNOCK-ON DELAY',
  lightning: 'LIGHTNING AOG',
  mechanical: 'TECHNICAL AOG',
};

export function OpsDispatchModal({ event, onResolve }: OpsDispatchModalProps) {
  const [showCustom, setShowCustom] = useState(false);
  const [customPerPax, setCustomPerPax] = useState(95);

  const airportSpec = AIRPORTS_BY_CODE[event.airportCode];
  const tierCfg = SERVICE_TIER_CONFIG[event.serviceTier];

  const minPreview = previewOpsResolution(event, { kind: 'minimum' });
  const voucherPreview = previewOpsResolution(event, { kind: 'vouchers' });
  const fullPreview = previewOpsResolution(event, { kind: 'full-care' });
  const sparePreview = event.spareAircraftId
    ? previewOpsResolution(event, { kind: 'dispatch-spare' })
    : null;
  const customPreview = previewOpsResolution(event, {
    kind: 'custom',
    perPaxAmount: customPerPax,
  });

  const formatRep = (d: number) => (d > 0 ? `+${d}%` : `${d}%`);

  return (
    <div
      className="modal-backdrop dispatch-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ops-dispatch-title"
    >
      <div id="ops-dispatch-modal" className="dispatch-card">
        {/* Vintage Split-Flap Alert Header */}
        <div className="dispatch-header">
          <div className="dispatch-kicker-row">
            <span className="dispatch-kicker">
              OPS DISPATCH · {TYPE_BADGE[event.type]}
            </span>
            <span
              className={`dispatch-pill ${
                event.controllable ? 'controllable' : 'weather'
              }`}
            >
              {event.controllable ? 'CONTROLLABLE' : 'UNCONTROLLABLE · WEATHER'}
            </span>
          </div>

          <h2 id="ops-dispatch-title" className="dispatch-title">
            {event.title}
          </h2>
          <p className="dispatch-summary">{event.summary}</p>

          <div className="dispatch-telemetry">
            <div className="dispatch-chip">
              <span>SECTOR</span>
              <strong>{event.routeLabel}</strong>
            </div>
            <div className="dispatch-chip">
              <span>AIRCRAFT</span>
              <strong>
                {event.aircraftCode} · {event.aircraftReg}
              </strong>
            </div>
            <div className="dispatch-chip">
              <span>MODEL</span>
              <strong>{tierCfg.short}</strong>
            </div>
            <div className="dispatch-chip">
              <span>AFFECTED</span>
              <strong>{event.affectedPassengers} PAX</strong>
            </div>
          </div>

          <div className="dispatch-facts">
            <span>
              Location: <strong>{airportSpec?.name ?? event.airportCode} ({event.airportCode})</strong>
            </span>
            {event.alternateAirportCode ? (
              <span>
                Diverted to: <strong className="mono">{event.alternateAirportCode}</strong>
              </span>
            ) : null}
            {event.aogDays > 0 ? (
              <span className="dispatch-aog-flag">
                AOG Maintenance: {event.aogDays * 24}h · Repair{' '}
                {formatMoneyCompact(event.operationalCost)}
              </span>
            ) : (
              <span>
                Ops / Repositioning Cost:{' '}
                <strong className="mono">{formatMoneyCompact(event.operationalCost)}</strong>
              </span>
            )}
          </div>
        </div>

        {/* Decision Choices */}
        <div className="dispatch-body">
          <div className="section-label">Select Passenger Care &amp; Recovery Action</div>

          <div className="dispatch-options">
            <button
              id="ops-choice-minimum"
              type="button"
              className="dispatch-option"
              onClick={() => onResolve({ kind: 'minimum' })}
            >
              <div className="dispatch-option-top">
                <span className="dispatch-option-title">
                  Statutory / Bare Minimum
                  {event.controllable ? (
                    <span className="badge crimson" style={{ marginLeft: 6 }}>
                      ACL FINE RISK
                    </span>
                  ) : null}
                </span>
                <div className="dispatch-deltas mono">
                  <span className="neg">{formatMoneyCompact(minPreview.cashDelta, true)}</span>
                  <span className="neg">Rep {formatRep(minPreview.repDelta)}</span>
                </div>
              </div>
              <div className="dispatch-option-note">{minPreview.note}</div>
            </button>

            <button
              id="ops-choice-vouchers"
              type="button"
              className="dispatch-option"
              onClick={() => onResolve({ kind: 'vouchers' })}
            >
              <div className="dispatch-option-top">
                <span className="dispatch-option-title">Meal &amp; Rebooking Vouchers</span>
                <div className="dispatch-deltas mono">
                  <span className="neg">{formatMoneyCompact(voucherPreview.cashDelta, true)}</span>
                  <span className="warn">Rep {formatRep(voucherPreview.repDelta)}</span>
                </div>
              </div>
              <div className="dispatch-option-note">{voucherPreview.note}</div>
            </button>

            <button
              id="ops-choice-full-care"
              type="button"
              className="dispatch-option recommended"
              onClick={() => onResolve({ kind: 'full-care' })}
            >
              <div className="dispatch-option-top">
                <span className="dispatch-option-title">
                  Full Care Package (Hotels + Travel Credit)
                </span>
                <div className="dispatch-deltas mono">
                  <span className="neg">{formatMoneyCompact(fullPreview.cashDelta, true)}</span>
                  <span className="pos">Rep {formatRep(fullPreview.repDelta)}</span>
                </div>
              </div>
              <div className="dispatch-option-note">{fullPreview.note}</div>
            </button>

            {sparePreview && event.spareAircraftLabel ? (
              <button
                id="ops-choice-spare"
                type="button"
                className="dispatch-option spare"
                onClick={() => onResolve({ kind: 'dispatch-spare' })}
              >
                <div className="dispatch-option-top">
                  <span className="dispatch-option-title">
                    Dispatch Idle Spare:&nbsp;<span className="mono">{event.spareAircraftLabel}</span>
                  </span>
                  <div className="dispatch-deltas mono">
                    <span className="neg">{formatMoneyCompact(sparePreview.cashDelta, true)}</span>
                    <span className={sparePreview.repDelta >= 0 ? 'pos' : 'warn'}>
                      Rep {formatRep(sparePreview.repDelta)}
                    </span>
                  </div>
                </div>
                <div className="dispatch-option-note">{sparePreview.note}</div>
              </button>
            ) : null}
          </div>

          {/* Custom Per-Passenger Compensation Toggle */}
          <div className="custom-comp-box">
            <button
              id="toggle-custom-comp"
              type="button"
              className="custom-comp-toggle"
              onClick={() => setShowCustom((v) => !v)}
            >
              <span>Custom Compensation ($/pax)</span>
              <span className="mono">{showCustom ? '−' : '+'}</span>
            </button>

            {showCustom ? (
              <div className="custom-comp-panel">
                <div className="custom-comp-row">
                  <label htmlFor="custom-comp-slider" className="mono">
                    ${customPerPax} / pax
                  </label>
                  <div className="dispatch-deltas mono">
                    <span className="neg">
                      {formatMoneyCompact(customPreview.cashDelta, true)}
                    </span>
                    <span
                      className={
                        customPreview.repDelta > 0
                          ? 'pos'
                          : customPreview.repDelta >= -3
                          ? 'warn'
                          : 'neg'
                      }
                    >
                      Rep {formatRep(customPreview.repDelta)}
                    </span>
                  </div>
                </div>
                <input
                  id="custom-comp-slider"
                  type="range"
                  min={0}
                  max={300}
                  step={5}
                  value={customPerPax}
                  onChange={(e) => setCustomPerPax(Number(e.target.value))}
                  className="comp-slider"
                />
                <div className="dispatch-option-note" style={{ marginBottom: 8 }}>
                  {customPreview.note}
                </div>
                <button
                  id="ops-choice-custom-confirm"
                  type="button"
                  className="btn-primary"
                  onClick={() =>
                    onResolve({ kind: 'custom', perPaxAmount: customPerPax })
                  }
                >
                  <span>Approve Custom Care (${customPerPax}/pax)</span>
                  <span className="mono">
                    {formatMoneyCompact(customPreview.cashDelta, true)}
                  </span>
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
