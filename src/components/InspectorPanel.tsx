import {
  AIRCRAFT_BY_CODE,
  AIRPORTS_BY_CODE,
  SERVICE_TIER_CONFIG,
  formatMoneyCompact,
  formatPopCompact,
} from '../sim/catalog';
import {
  GATE_SLOT_BUNDLE_SIZE,
  HUB_EXTRA_SLOTS,
  HUB_UPGRADE_COST,
  checkAircraftRouteCompatibility,
  getAircraftDailyRoundTrips,
  getGateSlotUpgradeCost,
} from '../sim/simulation';
import type { GameState, Selection, ServiceTier } from '../types/game';

interface InspectorPanelProps {
  state: GameState;
  selection: Selection;
  onClose: () => void;
  onSelectRoute: (routeId: string) => void;
  onSelectAirport: (code: string) => void;
  onSetServiceTier: (routeId: string, tier: ServiceTier) => void;
  onAssignAircraft: (aircraftId: string, routeId: string) => void;
  onUnassignAircraft: (aircraftId: string) => void;
  onCloseRoute: (routeId: string) => void;
  onBuyGateSlots: (airportCode: string) => void;
  onUpgradeHub: (airportCode: string) => void;
  onOpenMarket: () => void;
}

export function InspectorPanel({
  state,
  selection,
  onClose,
  onSelectRoute,
  onSelectAirport,
  onSetServiceTier,
  onAssignAircraft,
  onUnassignAircraft,
  onCloseRoute,
  onBuyGateSlots,
  onUpgradeHub,
  onOpenMarket,
}: InspectorPanelProps) {
  if (!selection) return null;

  if (selection.type === 'airport') {
    const spec = AIRPORTS_BY_CODE[selection.code];
    const ap = state.airports[selection.code];
    if (!spec || !ap) return null;

    const slotPct = Math.min(100, Math.round((ap.usedSlots / Math.max(1, ap.gateSlots)) * 100));
    const slotOverflow = ap.usedSlots > ap.gateSlots;
    const pressurePct = Math.min(100, Math.round(ap.pressure * 100));
    const pressureTone =
      ap.pressure >= 0.8 || slotOverflow
        ? 'crimson'
        : ap.pressure >= 0.48
        ? 'amber'
        : '';

    const slotCost = getGateSlotUpgradeCost(ap);
    const connectedRoutes = state.routes.filter(
      (r) => r.from === spec.code || r.to === spec.code
    );

    const runwaySummary =
      spec.runwayLengthM >= 2800
        ? 'All aircraft incl. B787-9'
        : spec.runwayLengthM >= 2250
        ? 'Up to A321XLR (No B787-9)'
        : spec.runwayLengthM >= 1850
        ? 'Up to A320N (Short field)'
        : 'Regional only (ATR-72 / E190-E2)';

    return (
      <aside className="inspector-card" aria-label={`Airport inspector for ${spec.name}`}>
        <div className="card-header">
          <div>
            <div className="card-kicker">
              {spec.country === 'AU' ? 'AUSTRALIA' : 'NEW ZEALAND'} · {spec.region}
            </div>
            <div className="card-title-row">
              <span className={`iata-pill ${ap.isHub ? 'hub' : ''}`}>{spec.code}</span>
              <h2 className="card-title">{spec.name}</h2>
            </div>
          </div>
          <button
            id="close-inspector"
            type="button"
            className="close-btn"
            onClick={onClose}
            aria-label="Close inspector"
          >
            ×
          </button>
        </div>

        <div className="card-body">
          <div className="stat-grid">
            <div className="stat-box">
              <div className="stat-label">Population</div>
              <div className="stat-value">{formatPopCompact(ap.population)}</div>
              <div className="stat-sub mono">
                +{(spec.annualGrowthRate * 100).toFixed(1)}%/yr compounding
              </div>
            </div>
            <div className="stat-box">
              <div className="stat-label">Runway</div>
              <div className="stat-value">{spec.runwayLengthM.toLocaleString()}m</div>
              <div className="stat-sub">{runwaySummary}</div>
            </div>
          </div>

          <div className="stat-grid">
            <div className="stat-box">
              <div className="stat-label">Business Index</div>
              <div className="stat-value">{spec.businessIndex} / 10</div>
            </div>
            <div className="stat-box">
              <div className="stat-label">Leisure Index</div>
              <div className="stat-value">{spec.leisureIndex} / 10</div>
            </div>
          </div>

          <div className="meter-block">
            <div className="meter-header">
              <span>Daily Gate Slots</span>
              <span className={`mono ${slotOverflow ? 'stat-value neg' : ''}`} style={{ fontSize: 12 }}>
                {ap.usedSlots} / {ap.gateSlots} used
              </span>
            </div>
            <div className="meter-track">
              <div
                className={`meter-fill ${slotOverflow ? 'crimson' : slotPct > 85 ? 'amber' : ''}`}
                style={{ width: `${slotPct}%` }}
              />
            </div>
          </div>

          {ap.isConnected ? (
            <div className="meter-block">
              <div className="meter-header">
                <span>Terminal Backlog</span>
                <span className="mono" style={{ fontSize: 12 }}>
                  {Math.round(ap.backlog)} / {Math.round(ap.backlogCapacity)} pax
                </span>
              </div>
              <div className="meter-track">
                <div
                  className={`meter-fill ${pressureTone}`}
                  style={{ width: `${pressurePct}%` }}
                />
              </div>
              {pressureTone === 'crimson' ? (
                <div className="callout-box crimson">
                  <strong>Overcrowded!</strong> Dragging down reputation and incurring{' '}
                  <span className="mono">{formatMoneyCompact(ap.dailyDelayPenalty)}/day</span>{' '}
                  delays. Add frequency, upgauge aircraft, buy gate slots, or open a secondary hub.
                </div>
              ) : pressureTone === 'amber' ? (
                <div className="callout-box warn">
                  Backlog rising — add seats or expand slots before queues turn critical.
                </div>
              ) : null}
            </div>
          ) : (
            <div className="callout-box info">
              Not yet served. Click and drag from a hub or connected city to{' '}
              <strong>{spec.code}</strong> on the map to launch flights.
            </div>
          )}

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <button
              id={`buy-slots-${spec.code}`}
              type="button"
              className="btn-primary"
              disabled={state.cash < slotCost}
              onClick={() => onBuyGateSlots(spec.code)}
            >
              <span>Buy +{GATE_SLOT_BUNDLE_SIZE} Gate Slots</span>
              <span className="mono">{formatMoneyCompact(slotCost)}</span>
            </button>

            {!ap.isHub ? (
              <button
                id={`upgrade-hub-${spec.code}`}
                type="button"
                className="btn-teal"
                disabled={state.cash < HUB_UPGRADE_COST}
                onClick={() => onUpgradeHub(spec.code)}
              >
                <span>Establish Hub (+{HUB_EXTRA_SLOTS} slots &amp; 1-stop)</span>
                <span className="mono">{formatMoneyCompact(HUB_UPGRADE_COST)}</span>
              </button>
            ) : (
              <div className="badge teal" style={{ alignSelf: 'flex-start' }}>
                {ap.isPrimaryHub ? 'Primary Hub · 1-Stop Connections Active' : 'Secondary Hub · 1-Stop Active'}
              </div>
            )}
          </div>

          <div>
            <div className="section-label">
              Routes Serving {spec.code} ({connectedRoutes.length})
            </div>
            {connectedRoutes.length === 0 ? (
              <div className="row-sub">No active routes yet. Drag from {spec.code} to any airport.</div>
            ) : (
              <div className="item-list">
                {connectedRoutes.map((r) => {
                  const other = r.from === spec.code ? r.to : r.from;
                  const otherSpec = AIRPORTS_BY_CODE[other];
                  return (
                    <div
                      key={r.id}
                      className="list-row clickable"
                      onClick={() => onSelectRoute(r.id)}
                    >
                      <div className="row-main">
                        <div className="row-title">
                          <span className="mono">
                            {spec.code} ⇄ {other}
                          </span>
                          <span className="row-sub">{otherSpec.name}</span>
                        </div>
                        <div className="row-sub mono">
                          {SERVICE_TIER_CONFIG[r.serviceTier].short} · {r.passengersCarried}/{r.totalDemand} pax
                        </div>
                      </div>
                      <span
                        className={`mono stat-value ${r.dailyProfit >= 0 ? 'pos' : 'neg'}`}
                        style={{ fontSize: 12 }}
                      >
                        {formatMoneyCompact(r.dailyProfit, true)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </aside>
    );
  }

  if (selection.type === 'route') {
    const route = state.routes.find((r) => r.id === selection.id);
    if (!route) return null;

    const fromSpec = AIRPORTS_BY_CODE[route.from];
    const toSpec = AIRPORTS_BY_CODE[route.to];
    const assignedFleet = state.fleet.filter((f) => f.assignedRouteId === route.id);
    const idleFleet = state.fleet.filter((f) => f.assignedRouteId === null);

    const tiers: ServiceTier[] = ['full-service', 'low-cost', 'extra-low-cost'];
    const activeTierCfg = SERVICE_TIER_CONFIG[route.serviceTier];

    const knockTone =
      route.knockOnRiskLevel === 'High'
        ? 'crimson'
        : route.knockOnRiskLevel === 'Moderate'
        ? 'amber'
        : 'sage';

    return (
      <aside className="inspector-card" aria-label={`Route inspector ${route.from} to ${route.to}`}>
        <div className="card-header">
          <div>
            <div className="card-kicker">
              GREAT-CIRCLE SECTOR · {route.distanceKm.toLocaleString()} KM
            </div>
            <div className="card-title-row">
              <button
                type="button"
                className="iata-pill"
                onClick={() => onSelectAirport(route.from)}
                title={`Inspect ${fromSpec.name}`}
              >
                {route.from}
              </button>
              <span className="mono" style={{ color: 'var(--ink-subtle)' }}>
                ⇄
              </span>
              <button
                type="button"
                className="iata-pill"
                onClick={() => onSelectAirport(route.to)}
                title={`Inspect ${toSpec.name}`}
              >
                {route.to}
              </button>
              <h2 className="card-title" style={{ fontSize: 15 }}>
                {fromSpec.name}–{toSpec.name}
              </h2>
            </div>
          </div>
          <button
            id="close-inspector"
            type="button"
            className="close-btn"
            onClick={onClose}
            aria-label="Close inspector"
          >
            ×
          </button>
        </div>

        <div className="card-body">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            <span className={`badge ${knockTone}`}>
              BITRE Cancel {route.cancelRiskPct}% · Knock-On {route.knockOnRiskLevel}
            </span>
            {route.seasonMultiplier > 1.05 ? (
              <span className="badge amber">
                Seasonal +{Math.round((route.seasonMultiplier - 1) * 100)}%
              </span>
            ) : null}
            {route.hasDrivingPenalty ? (
              <span className="badge neutral">&lt;300 km Drive Penalty</span>
            ) : null}
            {route.connectingDemand > 0 ? (
              <span className="badge teal">
                +{route.connectingDemand} 1-Stop Pax
              </span>
            ) : null}
            {route.throttleFactor < 0.99 ? (
              <span className="badge crimson">
                Gate-Throttled ({Math.round(route.throttleFactor * 100)}%)
              </span>
            ) : null}
          </div>

          {route.aogAircraftCount > 0 && route.activeAircraftCount === 0 ? (
            <div className="callout-box crimson">
              <strong>Route Halted (AOG Maintenance):</strong> Assigned aircraft is
              grounded. Swap in an idle plane below to resume flights.
            </div>
          ) : null}

          <div className="stat-grid three">
            <div className="stat-box">
              <div className="stat-label">Demand</div>
              <div className="stat-value">{route.totalDemand}</div>
              <div className="stat-sub mono">
                {route.directDemand} dir{route.connectingDemand > 0 ? `+${route.connectingDemand}` : ''}
              </div>
            </div>
            <div className="stat-box">
              <div className="stat-label">Seats / Load</div>
              <div className="stat-value">{route.dailySeats}</div>
              <div className="stat-sub mono">
                {Math.round(route.loadFactor * 100)}% LF
              </div>
            </div>
            <div className="stat-box">
              <div className="stat-label">Daily Net</div>
              <div
                className={`stat-value ${
                  route.dailyProfit > 0 ? 'pos' : route.dailyProfit < 0 ? 'neg' : ''
                }`}
              >
                {formatMoneyCompact(route.dailyProfit, true)}
              </div>
              <div className="stat-sub mono">
                Anc +{formatMoneyCompact(route.dailyAncillaryRevenue)} · Cargo +{formatMoneyCompact(route.dailyCargoRevenue)}
              </div>
            </div>
          </div>

          {route.rivalOverlap.length > 0 ? (
            <div className="rival-share-box">
              <div className="meter-header" style={{ marginBottom: 4 }}>
                <span>Sector Market Share</span>
                <span className="mono" style={{ fontSize: 11.5 }}>
                  You {route.playerSharePct}%
                </span>
              </div>
              <div className="share-bar-track">
                <div
                  className="share-bar-seg player"
                  style={{ width: `${route.playerSharePct}%` }}
                  title={`${state.airlineName}: ${route.playerSharePct}%`}
                />
                {route.rivalOverlap.map((rv) => (
                  <div
                    key={rv.rivalId}
                    className="share-bar-seg"
                    style={{
                      width: `${rv.sharePct}%`,
                      backgroundColor: rv.color,
                    }}
                    title={`${rv.name} (${rv.code}): ${rv.sharePct}%`}
                  />
                ))}
              </div>
              <div className="rival-share-legend">
                <span>
                  <i className="share-dot" style={{ background: 'var(--teal)' }} />
                  {state.airlineName} ({route.playerSharePct}%)
                </span>
                {route.rivalOverlap.map((rv) => (
                  <span key={rv.rivalId}>
                    <i className="share-dot" style={{ background: rv.color }} />
                    {rv.name} ({rv.sharePct}%)
                  </span>
                ))}
              </div>
            </div>
          ) : null}

          {route.unservedPassengers > 25 ? (
            <div className="callout-box warn">
              <strong>{route.unservedPassengers} unserved pax/day</strong> spilling into
              airport backlog. Assign another aircraft or upgauge seats.
            </div>
          ) : null}

          <div>
            <div className="section-label">Service Tier</div>
            <div className="segmented" role="group" aria-label="Route service tier">
              {tiers.map((tier) => {
                const cfg = SERVICE_TIER_CONFIG[tier];
                return (
                  <button
                    key={tier}
                    id={`service-${tier}`}
                    type="button"
                    className={`seg-btn ${route.serviceTier === tier ? 'active' : ''}`}
                    onClick={() => onSetServiceTier(route.id, tier)}
                  >
                    <span>{cfg.label}</span>
                    <small>
                      {Math.round(cfg.baseFareMult * 100)}% · +${cfg.ancillaryPerPax}
                    </small>
                  </button>
                );
              })}
            </div>
            <div className="row-sub" style={{ marginTop: 5 }}>
              {activeTierCfg.tagline}
            </div>
          </div>

          <div>
            <div className="section-label">
              Assigned Aircraft ({assignedFleet.length}) · {route.dailyRoundTrips} Daily Slots
            </div>
            {assignedFleet.length === 0 ? (
              <div className="callout-box info">
                No aircraft operating this sector yet. Assign a compatible plane below.
              </div>
            ) : (
              <div className="item-list">
                {assignedFleet.map((ac) => {
                  const spec = AIRCRAFT_BY_CODE[ac.specCode];
                  const isAog = ac.aogDaysRemaining > 0;
                  const rt = getAircraftDailyRoundTrips(
                    spec,
                    route.distanceKm,
                    route.serviceTier
                  );
                  return (
                    <div
                      key={ac.id}
                      className={`list-row ${isAog ? 'aog-row' : ''}`}
                    >
                      <div className="row-main">
                        <div className="row-title">
                          <span className="mono">{ac.specCode}</span>
                          <span className="badge neutral">{ac.registration}</span>
                          {isAog ? (
                            <span className="badge crimson">
                              AOG {ac.aogDaysRemaining * 24}h
                            </span>
                          ) : null}
                        </div>
                        <div className="row-sub mono">
                          {isAog
                            ? `${ac.aogReason ?? 'Maintenance'} · Halted`
                            : `${spec.seats} seats · ${rt * 2} flights/day (${(rt * 2 * spec.seats).toLocaleString()} seats/day)`}
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn-outline"
                        onClick={() => onUnassignAircraft(ac.id)}
                      >
                        Remove
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 6,
              }}
            >
              <span className="section-label" style={{ marginBottom: 0 }}>
                Idle Fleet ({idleFleet.length})
              </span>
              <button
                type="button"
                className="btn-outline"
                style={{ fontSize: 10.5, padding: '3px 8px' }}
                onClick={onOpenMarket}
              >
                + Buy / Lease
              </button>
            </div>

            {idleFleet.length === 0 ? (
              <div className="row-sub">
                All aircraft are deployed. Lease or purchase another plane to expand capacity.
              </div>
            ) : (
              <div className="item-list">
                {idleFleet.map((ac) => {
                  const spec = AIRCRAFT_BY_CODE[ac.specCode];
                  const isAog = ac.aogDaysRemaining > 0;
                  const compat = checkAircraftRouteCompatibility(
                    spec,
                    fromSpec,
                    toSpec,
                    route.distanceKm
                  );
                  const rt = getAircraftDailyRoundTrips(
                    spec,
                    route.distanceKm,
                    route.serviceTier
                  );
                  const canAssign = compat.compatible && !isAog;

                  return (
                    <div
                      key={ac.id}
                      className={`list-row ${canAssign ? '' : 'incompatible'}`}
                    >
                      <div className="row-main">
                        <div className="row-title">
                          <span className="mono">{ac.specCode}</span>
                          <span className="badge neutral">{ac.registration}</span>
                          {isAog ? (
                            <span className="badge crimson">
                              AOG {ac.aogDaysRemaining * 24}h
                            </span>
                          ) : null}
                        </div>
                        <div className="row-sub mono">
                          {spec.seats} seats · {rt * 2} flights/day ({(rt * 2 * spec.seats).toLocaleString()} seats/day)
                        </div>
                        {isAog ? (
                          <div className="row-reason">
                            In AOG Maintenance ({ac.aogDaysRemaining * 24}h remaining)
                          </div>
                        ) : !compat.compatible && compat.reason ? (
                          <div className="row-reason">{compat.reason}</div>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        className="btn-outline"
                        disabled={!canAssign}
                        onClick={() => onAssignAircraft(ac.id, route.id)}
                      >
                        Assign
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div style={{ marginTop: 'auto', paddingTop: 6 }}>
            <button
              id="close-route-btn"
              type="button"
              className="btn-danger-outline"
              onClick={() => onCloseRoute(route.id)}
            >
              Close Route ({route.from} ⇄ {route.to})
            </button>
          </div>
        </div>
      </aside>
    );
  }

  return null;
}
