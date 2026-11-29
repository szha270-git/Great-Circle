import { useState } from 'react';
import {
  AIRCRAFT_BY_CODE,
  AIRCRAFT_CATALOG,
  AIRPORTS_BY_CODE,
  MAINTENANCE_POLICY_CONFIG,
  formatMoneyCompact,
} from '../sim/catalog';
import { checkAircraftRouteCompatibility } from '../sim/simulation';
import type { GameState, MaintenancePolicy } from '../types/game';

interface FleetDrawerProps {
  state: GameState;
  focusedAircraftId: string | null;
  onClose: () => void;
  onFocusAircraft: (aircraftId: string | null) => void;
  onSelectRoute: (routeId: string) => void;
  onAssignAircraft: (aircraftId: string, routeId: string) => void;
  onUnassignAircraft: (aircraftId: string) => void;
  onAcquireAircraft: (specCode: string, mode: 'buy' | 'lease') => void;
  onBuyUsedAircraft: (listingId: string) => void;
  onSetMaintenancePolicy: (policy: MaintenancePolicy) => void;
  onDisposeAircraft: (aircraftId: string) => void;
}

const POLICIES: MaintenancePolicy[] = ['lean', 'standard', 'rigorous'];

export function FleetDrawer({
  state,
  focusedAircraftId,
  onClose,
  onFocusAircraft,
  onSelectRoute,
  onAssignAircraft,
  onUnassignAircraft,
  onAcquireAircraft,
  onBuyUsedAircraft,
  onSetMaintenancePolicy,
  onDisposeAircraft,
}: FleetDrawerProps) {
  const [tab, setTab] = useState<'fleet' | 'market'>('fleet');

  const routeById = Object.fromEntries(state.routes.map((r) => [r.id, r]));
  const activePolicy = MAINTENANCE_POLICY_CONFIG[state.maintenancePolicy];
  const dailyMaintTotal = Math.round(
    state.fleet.length * activePolicy.dailyBasePerPlane * activePolicy.costMult
  );

  return (
    <aside className="fleet-drawer" aria-label="Fleet and aircraft acquisition">
      <div className="card-header">
        <div>
          <div className="card-kicker">OPERATIONS HANGAR</div>
          <div className="card-title-row">
            <h2 className="card-title">Fleet &amp; Acquisition</h2>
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

      <div className="drawer-tabs" role="tablist">
        <button
          id="tab-my-fleet"
          type="button"
          role="tab"
          aria-selected={tab === 'fleet'}
          className={`drawer-tab ${tab === 'fleet' ? 'active' : ''}`}
          onClick={() => setTab('fleet')}
        >
          Active Fleet ({state.fleet.length})
        </button>
        <button
          id="tab-acquire-aircraft"
          type="button"
          role="tab"
          aria-selected={tab === 'market'}
          className={`drawer-tab ${tab === 'market' ? 'active' : ''}`}
          onClick={() => setTab('market')}
        >
          New &amp; Used ({state.usedMarket.length} used)
        </button>
      </div>

      <div className="card-body">
        {tab === 'fleet' ? (
          <>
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
                const route = ac.assignedRouteId
                  ? routeById[ac.assignedRouteId]
                  : null;
                const isFocused = focusedAircraftId === ac.id;
                const isAog = ac.aogDaysRemaining > 0;

                return (
                  <div
                    key={ac.id}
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

                    {isAog ? (
                      <div className="callout-box crimson" style={{ padding: '6px 9px' }}>
                        <strong>AOG Maintenance ({ac.aogDaysRemaining * 24}h left):</strong>{' '}
                        {ac.aogReason ?? 'Unscheduled inspection'}.{' '}
                        {route ? `Halts ${route.from}⇄${route.to} unless swapped.` : 'Grounded at hangar.'}
                      </div>
                    ) : null}

                    {route ? (
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 6,
                          marginTop: 2,
                        }}
                      >
                        <button
                          type="button"
                          className="btn-outline"
                          onClick={() => onSelectRoute(route.id)}
                        >
                          {isAog ? 'Grounded on' : 'Flying'} {route.from} ⇄ {route.to}
                        </button>
                        <button
                          type="button"
                          className="btn-outline"
                          onClick={() => onUnassignAircraft(ac.id)}
                        >
                          Unassign
                        </button>
                      </div>
                    ) : (
                      <div
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 6,
                          marginTop: 2,
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 6,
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

                        {!isAog && state.routes.length > 0 ? (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                            {state.routes.map((r) => {
                              const compat = checkAircraftRouteCompatibility(
                                spec,
                                AIRPORTS_BY_CODE[r.from],
                                AIRPORTS_BY_CODE[r.to],
                                r.distanceKm
                              );
                              return (
                                <button
                                  key={r.id}
                                  type="button"
                                  className="btn-outline mono"
                                  disabled={!compat.compatible}
                                  title={
                                    compat.compatible
                                      ? `Assign to ${r.from} ⇄ ${r.to}`
                                      : compat.reason
                                  }
                                  onClick={() => onAssignAircraft(ac.id, r.id)}
                                  style={{ fontSize: 10.5, padding: '4px 7px' }}
                                >
                                  + {r.from}–{r.to}
                                </button>
                              );
                            })}
                          </div>
                        ) : null}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        ) : (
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
              const canLease = state.cash >= spec.monthlyLeaseCost;
              const canBuy = state.cash >= spec.purchaseCost;

              return (
                <div key={spec.code} className="catalog-card">
                  <div className="catalog-top">
                    <span className="catalog-code">{spec.code}</span>
                    <span className="row-sub">{spec.name}</span>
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
                      <span>Op/km</span>
                      <strong>${spec.operatingCostPerKm.toFixed(1)}</strong>
                    </div>
                  </div>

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
                </div>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
}
