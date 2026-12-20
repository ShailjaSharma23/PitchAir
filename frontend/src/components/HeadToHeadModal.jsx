import React from 'react';
import { X, ArrowRight, ShieldCheck, AlertTriangle, Scale } from 'lucide-react';
import { formatRelativeAge, formatClockFromIso } from '../lib/scoring.js';

function GroundColumn({ data, isWinner, sideLabel }) {
  const m = data.metrics;
  const n = data.nearestStation;

  return (
    <div
      className={`rounded-2xl border p-4 ${
        isWinner
          ? 'border-pitch-700/40 bg-pitch-50/45'
          : 'border-slate-200 bg-slate-50/60'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <span className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
            {sideLabel}
          </span>
          <h4 className="mt-0.5 text-base font-bold text-ink">{data.ground.name}</h4>
          <p className="text-xs text-slate-500">{data.ground.area}</p>
        </div>
        {isWinner && (
          <span className="inline-flex items-center gap-1 rounded-full bg-pitch-900 px-2.5 py-1 text-[10.5px] font-semibold text-white">
            <ShieldCheck className="h-3.5 w-3.5" />
            Safer Choice
          </span>
        )}
      </div>

      {/* Key Metrics Grid */}
      <div className="mt-4 grid grid-cols-2 gap-2.5">
        <div className="rounded-xl border border-slate-200/70 bg-white p-2.5">
          <div className="text-[10.5px] font-medium text-slate-500">Raw Nearest PM2.5</div>
          <div className="mt-0.5 font-mono text-lg font-bold text-ink tabular-nums">
            {m.naiveRawPm25}
            <span className="ml-1 text-[10px] font-normal text-slate-400">µg/m³</span>
          </div>
        </div>
        <div className="rounded-xl border border-slate-200/70 bg-white p-2.5">
          <div className="text-[10.5px] font-medium text-slate-500">Drift-Adjusted Est.</div>
          <div className="mt-0.5 font-mono text-lg font-bold text-pitch-900 tabular-nums">
            {m.estimatedPm25}
            <span className="ml-1 text-[10px] font-normal text-slate-400">µg/m³</span>
          </div>
        </div>
        <div className="rounded-xl border border-slate-200/70 bg-white p-2.5">
          <div className="text-[10.5px] font-medium text-slate-500">90% Plausible Range</div>
          <div className="mt-0.5 font-mono text-sm font-bold text-ink tabular-nums">
            {m.lowPm25}–{m.highPm25}
            <span className="ml-1 text-[10px] font-medium text-slate-400">
              (±{Math.round(m.uncertaintySpan / 2)})
            </span>
          </div>
        </div>
        <div className="rounded-xl border border-slate-200/70 bg-white p-2.5">
          <div className="text-[10.5px] font-medium text-slate-500">Station Trust</div>
          <div className="mt-0.5 font-mono text-sm font-bold text-ink tabular-nums">
            {m.confidence}%
            <span className="ml-1 text-[10px] font-normal text-slate-400">conf.</span>
          </div>
        </div>
      </div>

      {/* Nearest Station Snapshot */}
      <div className="mt-3 rounded-xl border border-slate-200/70 bg-white p-3 text-xs">
        <div className="font-semibold text-slate-700">Nearest Station</div>
        {n ? (
          <div className="mt-1 space-y-1 text-slate-600">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate font-medium text-ink">{n.name}</span>
              <span className="shrink-0 font-mono text-[11px] font-semibold tabular-nums">
                {n.distanceKm} km
              </span>
            </div>
            <div className="flex items-center justify-between gap-2 font-mono text-[11px] text-slate-500">
              <span>Last reported {formatRelativeAge(n.ageMinutes)}</span>
              <span>{formatClockFromIso(n.reportedAt)}</span>
            </div>
            <div className="flex items-center justify-between gap-2 pt-1 text-[11px]">
              <span>Distance weight: <strong className="font-mono">{n.wDist}</strong></span>
              <span>Freshness weight: <strong className="font-mono">{n.wTime}</strong></span>
            </div>
          </div>
        ) : (
          <div className="mt-1 text-slate-500">No monitoring stations found within 25 km.</div>
        )}
      </div>

      {/* Uncertainty Sources */}
      <div className="mt-3 space-y-1.5 text-[11px] text-slate-600">
        <div className="font-semibold text-slate-700">Uncertainty Breakdown (σ = {m.sigmaPm25} µg/m³)</div>
        <div className="flex justify-between font-mono">
          <span>Distance error (spatial)</span>
          <span>±{m.uncertaintyBreakdown.spatial}</span>
        </div>
        <div className="flex justify-between font-mono">
          <span>Staleness error (temporal)</span>
          <span>±{m.uncertaintyBreakdown.temporal}</span>
        </div>
        <div className="flex justify-between font-mono">
          <span>Forecast lead drift</span>
          <span>±{m.uncertaintyBreakdown.forecastLead}</span>
        </div>
        <div className="flex justify-between font-mono">
          <span>Sensor disagreement</span>
          <span>±{m.uncertaintyBreakdown.disagreement}</span>
        </div>
        <div className="flex justify-between border-t border-slate-200 pt-1.5 font-mono font-bold text-ink">
          <span>Risk-Adjusted Rank Score</span>
          <span>{m.riskAdjustedScore}</span>
        </div>
      </div>
    </div>
  );
}

export default function HeadToHeadModal({
  open,
  onClose,
  ranked = [],
  leftId,
  rightId,
  onChangeLeft,
  onChangeRight,
}) {
  if (!open || ranked.length < 2) return null;

  const left = ranked.find((r) => r.ground.id === leftId) || ranked[0];
  const right =
    ranked.find((r) => r.ground.id === rightId && r.ground.id !== left.ground.id) ||
    ranked.find((r) => r.ground.id !== left.ground.id) ||
    ranked[1];

  const winner =
    left.metrics.riskAdjustedScore <= right.metrics.riskAdjustedScore ? left : right;
  const loser = winner.ground.id === left.ground.id ? right : left;
  const rawFlip = loser.metrics.naiveRawPm25 < winner.metrics.naiveRawPm25;

  const maxBar = Math.max(220, left.metrics.highPm25, right.metrics.highPm25) + 20;
  const toPct = (v) => `${Math.max(0, Math.min(100, (v / maxBar) * 100))}%`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/45 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-3xl border border-[#dfe5df] bg-white p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-pitch-100 text-pitch-900">
              <Scale className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-extrabold tracking-tight text-ink">
                Head-to-Head Comparison
              </h2>
              <p className="text-xs text-slate-500">
                Why a higher raw reading next door can beat a lower stale reading miles away.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-slate-500 transition hover:bg-slate-100 hover:text-ink"
            aria-label="Close comparison"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Selectors */}
        <div className="mt-5 grid grid-cols-1 items-center gap-3 sm:grid-cols-[1fr_auto_1fr]">
          <select
            value={left.ground.id}
            onChange={(e) => onChangeLeft(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-ink outline-none focus:border-pitch-700"
          >
            {ranked.map((r) => (
              <option key={r.ground.id} value={r.ground.id}>
                {r.ground.name}
              </option>
            ))}
          </select>
          <span className="hidden font-mono text-xs font-bold text-slate-400 sm:inline">VS</span>
          <select
            value={right.ground.id}
            onChange={(e) => onChangeRight(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-semibold text-ink outline-none focus:border-pitch-700"
          >
            {ranked.map((r) => (
              <option key={r.ground.id} value={r.ground.id}>
                {r.ground.name}
              </option>
            ))}
          </select>
        </div>

        {/* Visual Overlap Band */}
        <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Plausible PM2.5 Range Overlap
          </div>
          <div className="mt-3 space-y-3">
            {[left, right].map((item) => (
              <div key={item.ground.id} className="grid grid-cols-[140px_1fr] items-center gap-3">
                <div className="truncate text-xs font-semibold text-ink">
                  {item.ground.name}
                </div>
                <div className="relative h-6 rounded-full bg-white ring-1 ring-slate-200/80">
                  <div
                    className="absolute inset-y-1 rounded-full"
                    style={{
                      left: toPct(item.metrics.lowPm25),
                      width: `calc(${toPct(item.metrics.highPm25)} - ${toPct(item.metrics.lowPm25)})`,
                      backgroundColor:
                        item.ground.id === winner.ground.id
                          ? 'rgba(15, 118, 110, 0.30)'
                          : 'rgba(100, 116, 139, 0.25)',
                    }}
                  />
                  <div
                    className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rotate-45 border-2 border-slate-800 bg-white"
                    style={{ left: toPct(item.metrics.naiveRawPm25) }}
                    title={`Raw: ${item.metrics.naiveRawPm25}`}
                  />
                  <div
                    className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-pitch-900"
                    style={{ left: toPct(item.metrics.estimatedPm25) }}
                    title={`Adjusted: ${item.metrics.estimatedPm25}`}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Verdict Banner */}
        <div
          className={`mt-4 flex items-start gap-3 rounded-2xl border p-4 text-sm ${
            rawFlip
              ? 'border-amber-200 bg-amber-50/75 text-amber-950'
              : 'border-emerald-200 bg-emerald-50/75 text-emerald-950'
          }`}
        >
          {rawFlip ? (
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
          ) : (
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
          )}
          <div>
            <div className="font-bold">
              {rawFlip
                ? `Naive trap caught: ${loser.ground.name} looks cleaner raw (${loser.metrics.naiveRawPm25} vs ${winner.metrics.naiveRawPm25}), but ${winner.ground.name} is the safer call.`
                : `${winner.ground.name} leads both on raw estimate and reliability-adjusted score.`}
            </div>
            <p className="mt-1 text-xs leading-relaxed opacity-90">
              {loser.ground.name} carries a{' '}
              <strong>{loser.metrics.uncertaintySpan} µg/m³</strong> uncertainty band (confidence{' '}
              <strong>{loser.metrics.confidence}%</strong>) versus{' '}
              <strong>{winner.metrics.uncertaintySpan} µg/m³</strong> (confidence{' '}
              <strong>{winner.metrics.confidence}%</strong>) at {winner.ground.name}.
              <ArrowRight className="mx-1 inline h-3 w-3" />
              Switch to {loser.ground.name} only after a fresher nearby station report narrows its upper bound below{' '}
              <strong>{winner.metrics.riskAdjustedScore} µg/m³</strong>.
            </p>
          </div>
        </div>

        {/* Columns */}
        <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
          <GroundColumn
            data={left}
            isWinner={left.ground.id === winner.ground.id}
            sideLabel="Ground A"
          />
          <GroundColumn
            data={right}
            isWinner={right.ground.id === winner.ground.id}
            sideLabel="Ground B"
          />
        </div>
      </div>
    </div>
  );
}
