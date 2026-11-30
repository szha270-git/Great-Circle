import { FUEL_PRICE_CONFIG, SERVICE_TIER_CONFIG } from '../sim/catalog';
import type { FuelPriceTier, ServiceTier } from '../types/game';

interface OpsManualModalProps {
  fuelPriceTier: FuelPriceTier;
  canReturnToMenu?: boolean;
  onReturnToMenu?: () => void;
  onClose: () => void;
}

const TIERS: ServiceTier[] = ['full-service', 'low-cost', 'extra-low-cost'];

export function OpsManualModal({
  fuelPriceTier,
  canReturnToMenu = false,
  onReturnToMenu,
  onClose,
}: OpsManualModalProps) {
  const fuelCfg = FUEL_PRICE_CONFIG[fuelPriceTier];

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ops-manual-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="manual-sheet">
        <div className="manual-header">
          <div>
            <div className="start-header-kicker">GREAT CIRCLE · FIELD REFERENCE</div>
            <h2 id="ops-manual-title">Operations Manual</h2>
          </div>
          <button
            id="close-manual-btn"
            type="button"
            className="manual-close-btn"
            onClick={onClose}
            aria-label="Close operations manual"
          >
            ×
          </button>
        </div>

        <div className="manual-body">
          {canReturnToMenu && onReturnToMenu ? (
            <div className="manual-menu-bar">
              <div>
                <div className="card-kicker" style={{ marginBottom: 1 }}>
                  AUTO-SAVE ACTIVE
                </div>
                <div className="row-sub">
                  Your current run is saved automatically — return to the menu without losing progress.
                </div>
              </div>
              <button
                id="return-to-menu-btn"
                type="button"
                className="btn-outline"
                onClick={onReturnToMenu}
              >
                New run / menu
              </button>
            </div>
          ) : null}

          <section className="manual-section">
            <h3>1. Demand, Growth &amp; 1-Stop Hubs</h3>
            <p>
              Every month starting Jan 2026, all 15 ANZ cities compound by real population growth
              trends (e.g. Perth +2.4%/yr, Brisbane +2.1%/yr, Queenstown +2.2%/yr). Demand combines
              city population, business/leisure indices, a <strong>short-haul driving penalty under 300 km</strong>,
              and seasonal surges (Jun–Aug Queenstown ski &amp; tropical dry season; Dec–Jan Tasman peak).
            </p>
            <p>
              Connecting two spoke cities through any <strong>Hub</strong> unlocks 1-stop connecting
              passengers automatically. Combined seasonal, hub-feed, and codeshare uplifts soft-cap at{' '}
              <strong>+45%</strong> per route.
            </p>
          </section>

          <section className="manual-section">
            <h3>2. Belly Cargo &amp; Fuel Price Cycles</h3>
            <p>
              <strong>Belly Cargo:</strong> Every active flight carries passive freight in the
              lower hold, scaling sharply on <code>A321XLR</code> and widebodies (<code>A330</code>,{' '}
              <code>B787-9</code>, <code>A350-900</code>, <code>A380-800</code>) to cushion cash
              flow during off-peak passenger months.
            </p>
            <p className="manual-tip">
              <strong>Current Jet Fuel Index:</strong>{' '}
              <span className="mono">
                {fuelCfg.label.toUpperCase()} ({Math.round(fuelCfg.mult * 100)}%)
              </span>
              . Fuel cycles across quarters (Low → Normal → Elevated → Spike), rewarding modern
              fuel-efficient frames and pressuring quadjet <code>A380-800</code> margins if load factor dips.
            </p>
          </section>

          <section className="manual-section">
            <h3>3. Overcrowding Rings, Gate Slots &amp; Rivals</h3>
            <p>
              Unserved passengers build a circular backlog ring around active airports (teal →{' '}
              <strong style={{ color: 'var(--amber)' }}>amber</strong> →{' '}
              <strong style={{ color: 'var(--crimson)' }}>pulsing crimson</strong>). Each daily
              round-trip consumes 1 gate slot at both endpoints.
            </p>
            <p>
              <strong>Rival Airlines:</strong> <em>Tasman Link</em> and <em>Apex Pacific</em>{' '}
              gradually expand onto lucrative trunk routes, competing for market share based on
              frequency, service tier, and reputation. Toggle rival arcs on/off from the map controls.
            </p>
          </section>

          <section className="manual-section">
            <h3>4. Route Service Tiers</h3>
            <div className="manual-tier-list">
              {TIERS.map((key) => {
                const cfg = SERVICE_TIER_CONFIG[key];
                return (
                  <div key={key} className="manual-tier-row">
                    <div className="manual-tier-head">
                      <strong>{cfg.label}</strong>
                      <span className="mono badge neutral">
                        {Math.round(cfg.baseFareMult * 100)}% fare · +${cfg.ancillaryPerPax} anc
                      </span>
                    </div>
                    <div className="row-sub">{cfg.tagline}</div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="manual-section">
            <h3>5. Maintenance Policy, Used Jets &amp; Hazards</h3>
            <ul className="manual-list">
              <li>
                <strong>Maintenance Policy:</strong> Choose <em>Lean</em> (-25% cost, +65% fault risk),{' '}
                <em>Standard</em>, or <em>Rigorous</em> (+30% cost, -55% fault risk &amp; faster AOG
                release) in Fleet &amp; Hangar.
              </li>
              <li>
                <strong>Used Market:</strong> Rotating pre-owned frames cost 32–45% less upfront
                but burn 12–18% more fuel and carry higher technical fault risk.
              </li>
              <li>
                <strong>Regional Hazards &amp; AOG:</strong> Summer storms/lightning (BNE/OOL/CNS),
                winter fog (AKL), wind-shear/alpine diversions (WLG/ZQN), and trunk curfew
                knock-ons (SYD/MEL). Lightning or technical faults ground the aircraft for 24–72h.
              </li>
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
