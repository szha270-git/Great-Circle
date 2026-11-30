import { useState } from 'react';
import {
  AIRCRAFT_BY_CODE,
  AIRCRAFT_CATALOG,
  AIRPORTS_BY_CODE,
  CODESHARE_PARTNERS,
  MAINTENANCE_POLICY_CONFIG,
  formatMoneyCompact,
  getAircraftBellyCargoTonnes,
  getAircraftDailyHoursLimit,
} from '../sim/catalog';
import { BLUEPRINTS_BY_ID } from '../sim/logbook';
import type { LogbookState } from '../sim/logbook';
import {
  checkAircraftRouteCompatibility,
  checkAircraftRouteConnectivity,
  getAircraftRouteFrequency,
  getAircraftUtilisation,
  getMaxAdditionalRoundTrips,
} from '../sim/simulation';
import type { GameState, MaintenancePolicy } from '../types/game';
import { BlueprintSvg } from './CollectibleArtwork';

export type FleetDrawerTab = 'fleet' | 'market' | 'partners';

interface FleetDrawerProps {
  state: GameState;
  logbook: LogbookState;
  focusedAircraftId: string | null;
  initialTab?: FleetDrawerTab;
  onClose: () => void;
  onFocusAircraft: (aircraftId: string | null) => void;
  onSelectRoute: (routeId: string) => void;
  onAssignAircraft: (aircraftId: string, routeId: string) => void;
  onUnassignAircraft: (aircraftId: string, routeId?: string) => void;
  onAcquireAircraft: (specCode: string, mode: 'buy' | 'lease') => void;
  onBuyUsedAircraft: (listingId: string) => void;
  onSetMaintenancePolicy: (policy: MaintenancePolicy) => void;
  onDisposeAircraft: (aircraftId: string) => void;
  onSignCodeshare: (partnerId: string) => void;
  onCancelCodeshare: (partnerId: string) => void;
  onOpenLogbookCollection: () => void;
}

const POLICIES: MaintenancePolicy[] = ['lean', 'standard', 'rigorous'];

export function FleetDrawer({
  state,
  logbook,
  focusedAircraftId,
  initialTab = 'fleet',
  onClose,
  onFocusAircraft,
  onSelectRoute,
  onAssignAircraft,
  onUnassignAircraft,
  onAcquireAircraft,
  onBuyUsedAircraft,
  onSetMaintenancePolicy,
  onDisposeAircraft,
  onSignCodeshare,
  onCancelCodeshare,
  onOpenLogbookCollection,
}: FleetDrawerProps) {
  const [tab, setTab] = useState<FleetDrawerTab>(initialTab);

  const routeById = Object.fromEntries(state.routes.map((r) => [r.id, r]));
  const tagByAircraftId = Object.fromEntries(
    state.tagServices.map((ts) => [ts.aircraftId, ts])
  );
  const activeCodeshareCount = state.codeshares.filter(
    (c) => c.status !== 'suspended'
  ).length;
  const activePolicy = MAINTENANCE_POLICY_CONFIG[state.maintenancePolicy];
  const dailyMaintTotal = Math.round(
    state.fleet.reduce((sum, ac) => {
      const mult = AIRCRAFT_BY_CODE[ac.specCode]?.dailyMaintMult ?? 1;
      return sum + activePolicy.dailyBasePerPlane * activePolicy.costMult * mult;
    }, 0)
  );
  const activeBlueprint = logbook.activeBlueprintId
    ? BLUEPRINTS_BY_ID[logbook.activeBlueprintId]
    : null;

  return (
    <aside className="fleet-drawer" aria-label="Fleet, acquisition, and codeshare partners">
      <div className="card-header">
        <div>
          <div className="card-kicker">OPERATIONS HANGAR</div>
          <div className="card-title-row">
            <h2 className="card-title">Fleet &amp; Alliances</h2>
          </div>
        </div>
        <button
          id="close-fleet-drawer"
          type="button"
          className="close-btn"
          onClick={onClose}
          aria-label="Close fleet drawer"
        >
          ×
        </button>
      </div>

      <div className="drawer-tabs three" role="tablist">
        <button
          id="tab-my-fleet"
          type="button"
          role="tab"
          aria-selected={tab === 'fleet'}
          className={`drawer-tab ${tab === 'fleet' ? 'active' : ''}`}
          onClick={() => setTab('fleet')}
        >
          Fleet ({state.fleet.length})
        </button>
        <button
          id="tab-acquire-aircraft"
          type="button"
          role="tab"
          aria-selected={tab === 'market'}
          className={`drawer-tab ${tab === 'market' ? 'active' : ''}`}
          onClick={() => setTab('market')}
        >
          Market ({state.usedMarket.length})
        </button>
        <button
          id="tab-partners"
          type="button"
          role="tab"
          aria-selected={tab === 'partners'}
          className={`drawer-tab ${tab === 'partners' ? 'active' : ''}`}
          onClick={() => setTab('partners')}
        >
          Partners ({activeCodeshareCount}/{CODESHARE_PARTNERS.length})
        </button>
      </div>

      <div className="card-body">
        {tab === 'fleet' ? (
          <>
            {activeBlueprint ? (
              <div className="fleet-livery-banner" data-testid="fleet-livery-banner">
                <BlueprintSvg blueprintId={activeBlueprint.id} compact />
                <div className="fleet-livery-copy">
                  <div className="card-kicker" style={{ marginBottom: 1 }}>
                    ACTIVE COLLECTOR LIVERY
                  </div>
                  <div className="row-title" style={{ fontSize: 12 }}>
                    {activeBlueprint.name}
                  </div>
                  <button
                    type="button"
                    className="btn-outline"
                    style={{ fontSize: 10, padding: '2px 7px', marginTop: 4 }}
                    onClick={onOpenLogbookCollection}
                  >
                    Change in Logbook
                  </button>
                </div>
              </div>
            ) : null}

            {/* 3-Tier Maintenance Policy Selector */}
            <div className="catalog-card" style={{ gap: 6 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <span className="section-label" style={{ marginBottom: 0 }}>
                  Maintenance Policy
                </span>
                <span className="mono row-sub">
                  {formatMoneyCompact(dailyMaintTotal)}/day
                </span>
              </div>
              <div className="segmented" role="group" aria-label="Fleet maintenance policy">
                {POLICIES.map((p) => {
                  const cfg = MAINTENANCE_POLICY_CONFIG[p];
                  return (
                    <button
                      key={p}
                      id={`maint-${p}`}
                      type="button"
                      className={`seg-btn ${state.maintenancePolicy === p ? 'active' : ''}`}
                      onClick={() => onSetMaintenancePolicy(p)}
                    >
                      <span>{cfg.label}</span>
                      <small>{Math.round(cfg.costMult * 100)}% cost</small>
                    </button>
                  );
                })}
              </div>
              <div className="row-sub">{activePolicy.summary}</div>
            </div>

            {state.monthlyLeaseTotal > 0 ? (
              <div className="callout-box info">
                Monthly lease commitment:{' '}
                <strong className="mono">
                  {formatMoneyCompact(state.monthlyLeaseTotal)}/mo
                </strong>{' '}
                (billed on day 1 of each month).
              </div>
            ) : null}

            <div className="item-list">
              {state.fleet.map((ac) => {
                const spec = AIRCRAFT_BY_CODE[ac.specCode];
                const isFocused = focusedAircraftId === ac.id;
                const isAog = ac.aogDaysRemaining > 0;
                const util = getAircraftUtilisation(ac, state.routes);
                const assignedEntries = ac.assignments
                  .map((a) => ({
                    assignment: a,
                    route: routeById[a.routeId],
                  }))
                  .filter(
                    (
                      item
                    ): item is {
                      assignment: (typeof ac.assignments)[number];
                      route: (typeof state.routes)[number];
                    } => Boolean(item.route)
                  );

                const routeSummaryText = assignedEntries
                  .map(
                    ({ route, assignment }) =>
                      `${route.from}–${route.to} (${assignment.dailyRoundTrips}×)`
                  )
                  .join(', ');

                const addableRoutes = !isAog
                  ? state.routes.filter((r) => {
                      if (getAircraftRouteFrequency(ac, r.id) > 0) return false;
                      const compat = checkAircraftRouteCompatibility(
                        spec,
                        AIRPORTS_BY_CODE[r.from],
                        AIRPORTS_BY_CODE[r.to],
                        r.distanceKm
                      );
                      if (!compat.compatible) return false;
                      if (
                        !checkAircraftRouteConnectivity(ac, r, state.routes)
                          .compatible
                      ) {
                        return false;
                      }
                      return getMaxAdditionalRoundTrips(ac, r, state.routes) >= 1;
                    })
                  : [];

                const utilTone = isAog
                  ? 'crimson'
                  : util.pct >= 90
                  ? 'amber'
                  : '';

                return (
                  <div
                    key={ac.id}
                    data-aircraft-id={ac.id}
                    className={`catalog-card ${isAog ? 'aog-card' : ''}`}
                    style={
                      isFocused && !isAog
                        ? { borderColor: 'var(--teal)', background: '#fff' }
                        : undefined
                    }
                    onMouseEnter={() => onFocusAircraft(ac.id)}
                    onMouseLeave={() =>
                      onFocusAircraft(isFocused ? ac.id : null)
                    }
                  >
                    <div className="catalog-top">
                      <div className="row-title">
                        <span className="mono">{ac.specCode}</span>
                        <span className="badge neutral">{ac.registration}</span>
                        {activeBlueprint ? (
                          <span
                            className="badge"
                            style={{
                              background: `${activeBlueprint.accentColor}1a`,
                              color: activeBlueprint.accentColor,
                            }}
                          >
                            {activeBlueprint.badgeShort}
                          </span>
                        ) : null}
                        {tagByAircraftId[ac.id] ? (
                          <span className="badge brass">
                            Tag {tagByAircraftId[ac.id].originCode}–
                            {tagByAircraftId[ac.id].stopoverCode}–
                            {tagByAircraftId[ac.id].gatewayCode}
                          </span>
                        ) : null}
                        {ac.isUsed ? (
                          <span className="badge amber">
                            {ac.ageYears}y · {ac.condition}%
                          </span>
                        ) : null}
                        {isAog ? (
                          <span className="badge crimson">
                            AOG · {ac.aogDaysRemaining * 24}h
                          </span>
                        ) : null}
                      </div>
                      <span
                        className={`badge ${
                          ac.ownership === 'owned' ? 'sage' : 'brass'
                        }`}
                      >
                        {ac.ownership === 'owned'
                          ? 'Owned'
                          : `Lease ${formatMoneyCompact(spec.monthlyLeaseCost)}/m`}
                      </span>
                    </div>

                    <div className="row-sub mono">
                      {spec.seats} seats · {spec.maxRangeKm.toLocaleString()} km ·
                      Min rwy {spec.minRunwayM.toLocaleString()}m
                      {ac.fuelBurnMult > 1.01
                        ? ` · +${Math.round((ac.fuelBurnMult - 1) * 100)}% fuel`
                        : ''}
                    </div>

                    {/* Daily Operating Hours Utilisation Bar */}
                    <div className="util-block">
                      <div className="util-header">
                        <span>Daily Utilisation</span>
                        <span className="mono util-readout" data-testid={`util-${ac.id}`}>
                          {util.usedHours.toFixed(1)}h / {util.maxHours.toFixed(1)}h · {util.pct}%
                        </span>
                      </div>
                      <div className="meter-track">
                        <div
                          className={`meter-fill ${utilTone}`}
                          style={{ width: `${util.pct}%` }}
                        />
                      </div>
                    </div>

                    {isAog ? (
                      <div className="callout-box crimson" style={{ padding: '6px 9px' }}>
                        <strong>AOG Maintenance ({ac.aogDaysRemaining * 24}h left):</strong>{' '}
                        {ac.aogReason ?? 'Unscheduled inspection'}.{' '}
                        {assignedEntries.length > 0
                          ? `Affects ${assignedEntries
                              .map(({ route }) => `${route.from}⇄${route.to}`)
                              .join(', ')} until repaired or covered.`
                          : 'Grounded at hangar.'}
                      </div>
                    ) : null}

                    {assignedEntries.length > 0 ? (
                      <div className="fleet-schedule-box">
                        <div className="fleet-schedule-summary mono" data-testid={`routes-${ac.id}`}>
                          {routeSummaryText}
                        </div>
                        <div className="fleet-route-chips">
                          {assignedEntries.map(({ route, assignment }) => (
                            <span key={route.id} className="fleet-route-chip">
                              <button
                                type="button"
                                className="fleet-route-chip-main mono"
                                onClick={() => onSelectRoute(route.id)}
                                title={`Inspect ${route.from} ⇄ ${route.to}`}
                              >
                                {route.from}–{route.to} ({assignment.dailyRoundTrips}×)
                              </button>
                              <button
                                type="button"
                                className="fleet-route-chip-rm"
                                onClick={() => onUnassignAircraft(ac.id, route.id)}
                                aria-label={`Remove ${ac.registration} from ${route.from}-${route.to}`}
                                title={`Unassign from ${route.from} ⇄ ${route.to}`}
                              >
                                ×
                              </button>
                            </span>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 6,
                          marginTop: 2,
                        }}
                      >
                        <span className={`badge ${isAog ? 'crimson' : 'amber'}`}>
                          {isAog
                            ? 'AOG — Grounded'
                            : 'Idle — Tap/hover for range ring'}
                        </span>
                        <button
                          type="button"
                          className="btn-outline"
                          onClick={() => onDisposeAircraft(ac.id)}
                        >
                          {ac.ownership === 'owned' ? 'Sell 72%' : 'Return'}
                        </button>
                      </div>
                    )}

                    {addableRoutes.length > 0 ? (
                      <div className="fleet-add-routes">
                        <span className="fleet-add-label">Add route ({util.remainingHours.toFixed(1)}h free):</span>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                          {addableRoutes.map((r) => (
                            <button
                              key={r.id}
                              type="button"
                              className="btn-outline mono"
                              title={`Schedule ${ac.registration} on ${r.from} ⇄ ${r.to} (1×/day)`}
                              onClick={() => onAssignAircraft(ac.id, r.id)}
                              style={{ fontSize: 10.5, padding: '3px 7px' }}
                            >
                              + {r.from}–{r.to}
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </>
        ) : tab === 'market' ? (
          <div className="item-list">
            {/* Rotating Used Aircraft Market */}
            {state.usedMarket.length > 0 ? (
              <div style={{ marginBottom: 6 }}>
                <div className="section-label">
                  Used Market (Rotates Every 60 Days)
                </div>
                <div className="item-list">
                  {state.usedMarket.map((listing) => {
                    const spec = AIRCRAFT_BY_CODE[listing.specCode];
                    const canBuy = state.cash >= listing.price;
                    return (
                      <div key={listing.id} className="catalog-card used-card">
                        <div className="catalog-top">
                          <div className="row-title">
                            <span className="catalog-code">{listing.specCode}</span>
                            <span className="badge amber">
                              -{listing.discountPct}% OFF
                            </span>
                          </div>
                          <span className="mono row-sub">
                            {listing.ageYears}y · Cond {listing.condition}%
                          </span>
                        </div>
                        <div className="row-sub">
                          {listing.note} · {spec.seats} seats ·{' '}
                          <span className="mono">
                            +{Math.round((listing.fuelBurnMult - 1) * 100)}% fuel
                          </span>
                        </div>
                        <button
                          id={`buy-used-${listing.specCode}`}
                          type="button"
                          className="btn-primary"
                          disabled={!canBuy}
                          onClick={() => onBuyUsedAircraft(listing.id)}
                        >
                          <span>Buy Used {listing.specCode}</span>
                          <span className="mono">
                            {formatMoneyCompact(listing.price)}
                          </span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}

            <div className="section-label" style={{ marginTop: 4 }}>
              Factory New &amp; Lease
            </div>
            {AIRCRAFT_CATALOG.map((spec) => {
              const isUsedOnlyLocked =
                Boolean(spec.usedMarketOnly) && state.gameMode !== 'sandbox';
              const canLease =
                !isUsedOnlyLocked && state.cash >= spec.monthlyLeaseCost;
              const canBuy = !isUsedOnlyLocked && state.cash >= spec.purchaseCost;
              const cargoTonnes = getAircraftBellyCargoTonnes(spec);

              return (
                <div key={spec.code} className="catalog-card">
                  <div className="catalog-top">
                    <div className="row-title">
                      <span className="catalog-code">{spec.code}</span>
                      {spec.usedMarketOnly ? (
                        <span className="badge amber">
                          {state.gameMode === 'sandbox'
                            ? 'Sandbox Unlocked'
                            : 'Used Market Only'}
                        </span>
                      ) : null}
                    </div>
                    <span className="row-sub">
                      {spec.name} ·{' '}
                      <span className="mono">
                        {getAircraftDailyHoursLimit(spec)}h/day
                      </span>
                    </span>
                  </div>
                  <div className="row-sub">{spec.description}</div>

                  <div className="catalog-specs">
                    <div className="spec-mini">
                      <span>Seats</span>
                      <strong>{spec.seats}</strong>
                    </div>
                    <div className="spec-mini">
                      <span>Range</span>
                      <strong>{spec.maxRangeKm.toLocaleString()}km</strong>
                    </div>
                    <div className="spec-mini">
                      <span>Runway</span>
                      <strong>{spec.minRunwayM.toLocaleString()}m</strong>
                    </div>
                    <div className="spec-mini">
                      <span>Cargo / Op</span>
                      <strong>
                        {cargoTonnes}t · ${spec.operatingCostPerKm.toFixed(1)}
                      </strong>
                    </div>
                  </div>

                  {isUsedOnlyLocked ? (
                    <div className="row-sub" style={{ color: 'var(--amber)' }}>
                      Watch the rotating Used Market above (or Sandbox mode) to acquire{' '}
                      {spec.code}.
                    </div>
                  ) : (
                    <div className="catalog-actions">
                      <button
                        id={`lease-${spec.code}`}
                        type="button"
                        className="buy-btn lease"
                        disabled={!canLease}
                        onClick={() => onAcquireAircraft(spec.code, 'lease')}
                      >
                        <span>Lease</span>
                        <small>{formatMoneyCompact(spec.monthlyLeaseCost)}/mo</small>
                      </button>
                      <button
                        id={`buy-${spec.code}`}
                        type="button"
                        className="buy-btn purchase"
                        disabled={!canBuy}
                        onClick={() => onAcquireAircraft(spec.code, 'buy')}
                      >
                        <span>Purchase</span>
                        <small>{formatMoneyCompact(spec.purchaseCost)}</small>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="item-list" data-testid="codeshare-partners-panel">
            <div className="callout-box info">
              <strong>APAC Codeshare Alliances:</strong> Sign agreements with regional
              flagship carriers once your reputation is <strong>≥70%</strong> and you
              operate an active route into their hub. Dropping below{' '}
              <strong>50% reputation</strong> triggers a partner warning and suspension.
            </div>

            {state.monthlyCodeshareTotal > 0 ? (
              <div className="callout-box info" style={{ marginTop: -2 }}>
                Monthly codeshare fees:{' '}
                <strong className="mono">
                  {formatMoneyCompact(state.monthlyCodeshareTotal)}/mo
                </strong>{' '}
                (billed on day 1).
              </div>
            ) : null}

            {CODESHARE_PARTNERS.map((partner) => {
              const hubSpec = AIRPORTS_BY_CODE[partner.hubCode];
              const agreement =
                state.codeshares.find((c) => c.partnerId === partner.id) ?? null;
              const isActive = agreement?.status === 'active';
              const isWarned = agreement?.status === 'warned';
              const isSuspended = agreement?.status === 'suspended';
              const hasActiveRoute = state.routes.some(
                (r) =>
                  r.activeAircraftCount > 0 &&
                  (r.from === partner.hubCode || r.to === partner.hubCode)
              );
              const repOk = state.reputation >= partner.minReputation;
              const cashOk =
                state.gameMode === 'sandbox' || state.cash >= partner.monthlyFee;
              const canSign =
                (!agreement || isSuspended) && hasActiveRoute && repOk && cashOk;

              return (
                <div
                  key={partner.id}
                  data-testid={`partner-card-${partner.id}`}
                  className={`catalog-card partner-card ${
                    isActive
                      ? 'active-partner'
                      : isWarned
                      ? 'warned-partner'
                      : isSuspended
                      ? 'suspended-partner'
                      : ''
                  }`}
                >
                  <div className="catalog-top">
                    <div className="row-title">
                      <span
                        className="partner-code-pill mono"
                        style={{ backgroundColor: partner.accentColor }}
                      >
                        {partner.code}
                      </span>
                      <span style={{ fontWeight: 700, fontSize: 13 }}>
                        {partner.name}
                      </span>
                      <span className="badge neutral mono">{partner.hubCode}</span>
                    </div>
                    {isActive ? (
                      <span className="badge sage">Active</span>
                    ) : isWarned ? (
                      <span className="badge amber">Warned</span>
                    ) : isSuspended ? (
                      <span className="badge crimson">Suspended</span>
                    ) : (
                      <span className="badge neutral">Available</span>
                    )}
                  </div>

                  <div className="row-sub">
                    {hubSpec?.name ?? partner.hubCode} Hub · {partner.tagline}
                  </div>

                  <div className="partner-metrics mono">
                    <span>+{partner.feedBonusPct}% pax &amp; cargo feed</span>
                    <span>{formatMoneyCompact(partner.monthlyFee)}/mo</span>
                  </div>

                  <div className="partner-reqs">
                    <span className={`badge ${repOk ? 'sage' : 'amber'}`}>
                      {repOk ? '✓' : '×'} Rep ≥{partner.minReputation}% (now{' '}
                      {Math.round(state.reputation)}%)
                    </span>
                    <span className={`badge ${hasActiveRoute ? 'sage' : 'neutral'}`}>
                      {hasActiveRoute ? '✓' : '×'} Active {partner.hubCode} route
                    </span>
                  </div>

                  {isWarned ? (
                    <div className="callout-box warn" style={{ padding: '6px 8px' }}>
                      Reputation fell below {partner.suspendReputation}% — recover
                      standing promptly or {partner.name} will suspend feed benefits.
                    </div>
                  ) : isSuspended ? (
                    <div className="callout-box crimson" style={{ padding: '6px 8px' }}>
                      Agreement suspended due to low reputation (&lt;
                      {partner.suspendReputation}%). Reach {partner.minReputation}% to
                      re-sign.
                    </div>
                  ) : null}

                  <div style={{ display: 'flex', gap: 6, marginTop: 2 }}>
                    {isActive || isWarned ? (
                      <button
                        id={`cancel-codeshare-${partner.id}`}
                        type="button"
                        className="btn-outline"
                        style={{ width: '100%', justifyContent: 'center' }}
                        onClick={() => onCancelCodeshare(partner.id)}
                      >
                        End Codeshare Partnership
                      </button>
                    ) : (
                      <button
                        id={`sign-codeshare-${partner.id}`}
                        type="button"
                        className="btn-primary"
                        style={{ width: '100%', justifyContent: 'center' }}
                        disabled={!canSign}
                        onClick={() => onSignCodeshare(partner.id)}
                      >
                        <span>
                          {isSuspended
                            ? `Re-sign ${partner.name}`
                            : `Sign Codeshare (${partner.code})`}
                        </span>
                        <span className="mono">
                          {formatMoneyCompact(partner.monthlyFee)}/mo
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
}
