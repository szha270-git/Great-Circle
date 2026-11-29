import { AIRPORTS_BY_CODE, STARTER_HUB_CODES, formatPopCompact } from '../sim/catalog';

interface HubSelectorModalProps {
  onSelectHub: (hubCode: string) => void;
  onHoverHub: (hubCode: string | null) => void;
}

const HUB_NOTES: Record<string, string> = {
  BNE: 'Fast-growing Sunbelt gateway (+2.1%/yr). Direct reach to Sydney, Melbourne, Cairns & the Tasman.',
  SYD: 'Australia’s premier business hub. Anchors the Golden Triangle and trans-Tasman flagship demand.',
  MEL: 'Surging southern metropolis (+1.9%/yr). Strong links to Sydney, Adelaide, Hobart & New Zealand.',
  AKL: 'New Zealand’s Pacific gateway. Command domestic NZ feeders plus high-yield Tasman trunk arcs.',
};

export function HubSelectorModal({
  onSelectHub,
  onHoverHub,
}: HubSelectorModalProps) {
  return (
    <div className="start-backdrop" role="dialog" aria-modal="true" aria-labelledby="hub-dialog-title">
      <div className="start-card">
        <div className="start-header">
          <div className="start-header-kicker">AUSTRALIA & NEW ZEALAND · JAN 2026</div>
          <h2 id="hub-dialog-title">Select Your Starting Hub</h2>
          <p>
            Build a resilient trans-Tasman network as real city populations compound each month.
            Balance frequency, aircraft range, runway limits, and gate slots before terminals overcrowd.
          </p>
        </div>

        <div className="start-body">
          <div className="hub-grid">
            {STARTER_HUB_CODES.map((code) => {
              const ap = AIRPORTS_BY_CODE[code];
              return (
                <button
                  key={code}
                  id={`choose-hub-${code}`}
                  type="button"
                  className="hub-option"
                  onClick={() => onSelectHub(code)}
                  onMouseEnter={() => onHoverHub(code)}
                  onMouseLeave={() => onHoverHub(null)}
                >
                  <div className="hub-option-head">
                    <span className="hub-option-city">{ap.name}</span>
                    <span className="iata-pill hub">{ap.code}</span>
                  </div>
                  <div className="hub-option-stats">
                    <span>Pop {formatPopCompact(ap.basePopulation)}</span>
                    <span>+{(ap.annualGrowthRate * 100).toFixed(1)}%/yr</span>
                    <span>{ap.initialGateSlots} slots</span>
                  </div>
                  <div className="hub-option-note">{HUB_NOTES[code]}</div>
                </button>
              );
            })}
          </div>

          <div className="start-footer">
            <span>
              <strong>Starting Allocation:</strong> $15.0M cash · 1× ATR-72 & 1× E190-E2
            </span>
            <span className="mono">DRAG BETWEEN CITIES TO OPEN ROUTES</span>
          </div>
        </div>
      </div>
    </div>
  );
}
