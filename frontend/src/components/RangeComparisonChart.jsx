import React from 'react';
import { formatRelativeAge } from '../lib/scoring.js';

function toneForVerdict(code) {
  switch (code) {
    case 'PLAYABLE':
      return { bar: '#0f766e', fill: 'rgba(15, 118, 110, 0.18)', dot: '#0d9488' };
    case 'CAUTION':
      return { bar: '#b45309', fill: 'rgba(180, 83, 9, 0.16)', dot: '#d97706' };
    case 'HIGH_RISK':
      return { bar: '#be123c', fill: 'rgba(190, 18, 60, 0.16)', dot: '#e11d48' };
    default:
      return { bar: '#475569', fill: 'rgba(71, 85, 105, 0.16)', dot: '#475569' };
  }
}

export default function RangeComparisonChart({
  ranked = [],
  riskMode = 'balanced',
  selectedGroundId,
  onSelectGround,
}) {
  const maxVal = Math.max(
    260,
    ...ranked.map((r) => Math.max(r.metrics.highPm25, r.metrics.naiveRawPm25) + 22)
  );
  const scaleMax = Math.ceil(maxVal / 20) * 20;

  const pct = (v) => `${Math.max(0, Math.min(100, (v / scaleMax) * 100))}%`;
  const ticks = [0, 60, 90, 120, 150, 200, 250, 300].filter((t) => t <= scaleMax);

  return (
    <div className="rounded-2xl border border-[#dfe5df] bg-white p-5 shadow-card">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-base font-bold tracking-tight text-ink">
            Uncertainty Range Comparison
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Wide bars mean distant or stale stations. Ranking uses the{' '}
            <span className="font-semibold text-ink">
              {riskMode === 'naive'
                ? 'raw nearest reading only (naive)'
                : riskMode === 'cautious'
                  ? 'worst-plausible upper bound (cautious)'
                  : 'confidence-adjusted score (balanced)'}
            </span>
            .
          </p>
        </div>

        {/* Inline Legend */}
        <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rotate-45 border-[1.75px] border-slate-700 bg-white" />
            Raw nearest
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-full bg-pitch-800" />
            Drift-adjusted est.
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-5 rounded-full bg-slate-300/70" />
            90% plausible band
          </span>
          {riskMode !== 'naive' && (
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-3 w-0.5 bg-ink" />
              Rank mark
            </span>
          )}
        </div>
      </div>

      {/* Threshold header bar */}
      <div className="mt-5 grid grid-cols-[170px_1fr_72px] items-end gap-3 sm:grid-cols-[220px_1fr_84px]">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          Ground · Freshness
        </div>
        <div className="relative h-5">
          {ticks.map((t) => (
            <span
              key={t}
              className="absolute bottom-0 -translate-x-1/2 font-mono text-[10px] text-slate-400 tabular-nums"
              style={{ left: pct(t) }}
            >
              {t}
            </span>
          ))}
        </div>
        <div className="text-right text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          Trust
        </div>
      </div>

      {/* Chart Rows */}
      <div className="mt-1 space-y-2">
        {ranked.map((item, idx) => {
          const isSelected = item.ground.id === selectedGroundId;
          const colors = toneForVerdict(item.verdict.code);
          const {
            lowPm25,
            highPm25,
            estimatedPm25,
            naiveRawPm25,
            riskAdjustedScore,
            confidence,
          } = item.metrics;

          const nearest = item.nearestStation;

          return (
            <button
              key={item.ground.id}
              type="button"
              onClick={() => onSelectGround?.(item.ground.id)}
              className={`group grid w-full grid-cols-[170px_1fr_72px] items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition sm:grid-cols-[220px_1fr_84px] ${
                isSelected
                  ? 'border-pitch-700/40 bg-pitch-50/60 ring-1 ring-pitch-700/15'
                  : 'border-transparent hover:border-[#dfe5df] hover:bg-slate-50/70'
              }`}
            >
              {/* Ground Label */}
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md font-mono text-[11px] font-bold ${
                      idx === 0
                        ? 'bg-pitch-900 text-white'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {idx + 1}
                  </span>
                  <span className="truncate text-[13px] font-semibold text-ink">
                    {item.ground.name}
                  </span>
                </div>
                <div className="mt-0.5 truncate pl-7 font-mono text-[10.5px] text-slate-500 tabular-nums">
                  {nearest
                    ? `${nearest.distanceKm} km · ${formatRelativeAge(nearest.ageMinutes)}`
                    : 'No nearby station'}
                </div>
              </div>

              {/* Whisker Track */}
              <div className="relative h-9">
                {/* Semantic vertical bands */}
                <div
                  className="pointer-events-none absolute inset-y-0 left-0 rounded-l bg-emerald-500/[0.045]"
                  style={{ width: pct(90) }}
                />
                <div
                  className="pointer-events-none absolute inset-y-0 bg-amber-500/[0.045]"
                  style={{
                    left: pct(90),
                    width: pct(Math.min(150, scaleMax) - 90),
                  }}
                />
                {/* Threshold lines */}
                <div
                  className="pointer-events-none absolute inset-y-0 border-l border-dashed border-emerald-700/25"
                  style={{ left: pct(90) }}
                />
                <div
                  className="pointer-events-none absolute inset-y-0 border-l border-dashed border-amber-700/25"
                  style={{ left: pct(150) }}
                />

                {/* Plausible 90% Range Bar */}
                <div
                  className="absolute top-1/2 h-4 -translate-y-1/2 rounded-full border transition-all duration-300"
                  style={{
                    left: pct(lowPm25),
                    width: `calc(${pct(highPm25)} - ${pct(lowPm25)})`,
                    minWidth: '10px',
                    backgroundColor: colors.fill,
                    borderColor: `${colors.bar}55`,
                  }}
                  title={`Plausible 90% range: ${lowPm25}–${highPm25} µg/m³`}
                />

                {/* Range endpoint labels on hover or selection */}
                <span
                  className={`pointer-events-none absolute -top-0.5 -translate-x-1/2 font-mono text-[9.5px] font-medium text-slate-500 tabular-nums transition-opacity ${
                    isSelected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                  }`}
                  style={{ left: pct(lowPm25) }}
                >
                  {lowPm25}
                </span>
                <span
                  className={`pointer-events-none absolute -top-0.5 -translate-x-1/2 font-mono text-[9.5px] font-semibold text-slate-600 tabular-nums transition-opacity ${
                    isSelected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                  }`}
                  style={{ left: pct(highPm25) }}
                >
                  {highPm25}
                </span>

                {/* Naive raw nearest reading diamond */}
                <div
                  className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rotate-45 border-[2px] border-slate-800 bg-white shadow-sm transition-all duration-300"
                  style={{ left: pct(naiveRawPm25) }}
                  title={`Raw nearest station reading: ${naiveRawPm25} µg/m³`}
                />

                {/* Drift-adjusted estimate dot */}
                <div
                  className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow transition-all duration-300"
                  style={{
                    left: pct(estimatedPm25),
                    backgroundColor: colors.dot,
                  }}
                  title={`Drift-adjusted estimate: ${estimatedPm25} µg/m³`}
                />

                {/* Risk-adjusted score tick */}
                {riskMode !== 'naive' && (
                  <div
                    className="absolute top-1/2 h-6 w-[2.5px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink transition-all duration-300"
                    style={{ left: pct(riskAdjustedScore) }}
                    title={`Risk-adjusted rank score: ${riskAdjustedScore}`}
                  />
                )}
              </div>

              {/* Confidence + Span */}
              <div className="text-right">
                <div className="font-mono text-xs font-bold text-ink tabular-nums">
                  {confidence}%
                </div>
                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${confidence}%`,
                      backgroundColor:
                        confidence >= 70
                          ? '#0f766e'
                          : confidence >= 45
                            ? '#d97706'
                            : '#64748b',
                    }}
                  />
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Bottom Threshold Caption */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-[11px] text-slate-500">
        <span>
          PM2.5 µg/m³ · Green zone ≤ 90 (Clear), Amber 90–150 (Caution), above 150 (High Risk)
        </span>
        <span className="font-medium text-slate-600">
          Click any ground to inspect station weights
        </span>
      </div>
    </div>
  );
}
