import { SERVICE_TIER_CONFIG } from '../sim/catalog';
import type { ServiceTier } from '../types/game';

interface OpsManualModalProps {
  onClose: () => void;
}

const TIERS: ServiceTier[] = ['full-service', 'low-cost', 'extra-low-cost'];

export function OpsManualModal({ onClose }: OpsManualModalProps) {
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
            <div className="start-header-kicker">SOUTHERN CROSS AIRWAYS · FIELD REFERENCE</div>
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
              passengers automatically (with a modest connection penalty).
            </p>
          </section>

          <section className="manual-section">
            <h3>2. Overcrowding Rings &amp; Gate Slots</h3>
            <p>
              Unserved passengers build a circular backlog ring around active airports (teal →{' '}
              <strong style={{ color: 'var(--amber)' }}>amber</strong> →{' '}
              <strong style={{ color: 'var(--crimson)' }}>pulsing crimson</strong>). Each daily
              round-trip also consumes 1 gate slot at both endpoints. Overflow triggers delay fines
              and drags down reputation.
            </p>
            <p className="manual-tip">
              <strong>Relief levers:</strong> Add aircraft frequency, upgauge to larger seats per
              slot, buy <strong>+2 Gate Slots</strong>, or establish a <strong>Secondary Hub</strong>.
            </p>
          </section>

          <section className="manual-section">
            <h3>3. Route Service Tiers</h3>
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
            <h3>4. Regional Hazards &amp; AOG Maintenance</h3>
            <ul className="manual-list">
              <li>
                <strong>BITRE Trunk Risk:</strong> Dense corridors (SYD–MEL, BNE–SYD, CBR–SYD) carry
                higher baseline cancellation &amp; curfew knock-on pressure (~3.9–4.6%), amplified by
                tight Low-Cost / ULCC turnarounds.
              </li>
              <li>
                <strong>BNE / OOL / CNS:</strong> Summer thunderstorms, ramp flooding &amp; lightning strikes.
              </li>
              <li>
                <strong>AKL:</strong> Winter morning radiation fog (May–Aug).
              </li>
              <li>
                <strong>WLG / ZQN:</strong> Cook Strait wind shear &amp; alpine low cloud causing costly
                diversions to alternate airports.
              </li>
              <li>
                <strong>AOG Grounding:</strong> Lightning strikes or technical snags ground the specific
                aircraft for <strong>24–72h</strong> (1–3 days). Swap in a spare plane to keep the route flying.
              </li>
              <li>
                <strong>Controllable vs. Weather:</strong> Skimping on controllable mechanical or
                schedule delays risks Australian Consumer Law (ACL) penalties and sharp reputation drops.
              </li>
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
