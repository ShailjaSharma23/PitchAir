import React from 'react';

export default function HourlyWindowChart({
  curve = [],
  groundName,
  targetHourFloat = 9.5,
  durationMinutes = 90,
  bestWindow,
  onSelectHour,
}) {
  if (!curve || curve.length === 0) return null;

  const width = 680;
  const height = 228;
  const pad = { top: 20, right: 16, bottom: 30, left: 42 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const maxPm = Math.max(
    240,
    ...curve.map((p) => Math.max(p.highPm25, p.forecastPm25) + 18)
  );
  const yMax = Math.ceil(maxPm / 40) * 40;

  const xOf = (hour) => pad.left + (Math.max(0, Math.min(23, hour)) / 23) * plotW;
  const yOf = (val) => pad.top + plotH - (Math.max(0, Math.min(yMax, val)) / yMax) * plotH;

  const linePath = curve
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xOf(p.hour).toFixed(1)} ${yOf(p.estimatedPm25).toFixed(1)}`)
    .join(' ');

  const priorPath = curve
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xOf(p.hour).toFixed(1)} ${yOf(p.forecastPm25).toFixed(1)}`)
    .join(' ');

  const upperBand = curve
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${xOf(p.hour).toFixed(1)} ${yOf(p.highPm25).toFixed(1)}`)
    .join(' ');
  const lowerBand = [...curve]
    .reverse()
    .map((p) => `L ${xOf(p.hour).toFixed(1)} ${yOf(p.lowPm25).toFixed(1)}`)
    .join(' ');
  const bandPath = `${upperBand} ${lowerBand} Z`;

  const yTicks = [0, 90, 150, 220, yMax].filter((v, i, arr) => v <= yMax && arr.indexOf(v) === i);

  const slotStart = Math.max(0, Math.min(23, targetHourFloat));
  const slotEnd = Math.min(23, slotStart + durationMinutes / 60);

  return (
    <div className="rounded-2xl border border-[#dfe5df] bg-white p-5 shadow-card">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-base font-bold tracking-tight text-ink">
            24-Hour Smog Window · {groundName}
          </h3>
          <p className="text-xs text-slate-500">
            Click any hour to test that slot. Shaded amber regions mark typical winter inversion spikes.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-4 bg-pitch-800" />
            Est. PM2.5
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-4 border-t border-dashed border-slate-500" />
            Regional prior
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-4 rounded bg-pitch-700/15" />
            Uncertainty band
          </span>
        </div>
      </div>

      <div className="mt-4 w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-auto w-full min-w-[480px] select-none"
          role="img"
          aria-label={`24-hour PM2.5 forecast and uncertainty ribbon for ${groundName}`}
        >
          {/* Winter inversion volatility zones (5:30-9:30 AM and 5-8:30 PM) */}
          <rect
            x={xOf(5.5)}
            y={pad.top}
            width={xOf(9.5) - xOf(5.5)}
            height={plotH}
            fill="rgba(217, 119, 6, 0.065)"
          />
          <rect
            x={xOf(17)}
            y={pad.top}
            width={xOf(20.5) - xOf(17)}
            height={plotH}
            fill="rgba(217, 119, 6, 0.065)"
          />
          <text
            x={(xOf(5.5) + xOf(9.5)) / 2}
            y={pad.top + 11}
            textAnchor="middle"
            className="fill-amber-700/70 text-[9px] font-semibold uppercase tracking-wide"
          >
            Morning Trap
          </text>
          <text
            x={(xOf(17) + xOf(20.5)) / 2}
            y={pad.top + 11}
            textAnchor="middle"
            className="fill-amber-700/70 text-[9px] font-semibold uppercase tracking-wide"
          >
            Dusk Rebound
          </text>

          {/* Best practice window marker if on this ground */}
          {bestWindow && (
            <rect
              x={xOf(Math.max(0, bestWindow.startHour))}
              y={pad.top}
              width={Math.max(
                8,
                xOf(Math.min(23, bestWindow.endHour)) - xOf(Math.max(0, bestWindow.startHour))
              )}
              height={plotH}
              fill="rgba(15, 118, 110, 0.11)"
              stroke="rgba(15, 118, 110, 0.35)"
              strokeDasharray="3 3"
              rx="4"
            />
          )}

          {/* Active selected practice window */}
          <rect
            x={xOf(slotStart)}
            y={pad.top}
            width={Math.max(6, xOf(slotEnd) - xOf(slotStart))}
            height={plotH}
            fill="rgba(20, 83, 45, 0.13)"
            stroke="#14532d"
            strokeWidth="1.25"
            rx="4"
          />

          {/* Horizontal Gridlines & Y Labels */}
          {yTicks.map((val) => (
            <g key={val}>
              <line
                x1={pad.left}
                x2={width - pad.right}
                y1={yOf(val)}
                y2={yOf(val)}
                stroke={val === 90 ? '#0f766e33' : val === 150 ? '#b4530933' : '#e2e8f0'}
                strokeDasharray={val === 90 || val === 150 ? '4 4' : undefined}
              />
              <text
                x={pad.left - 8}
                y={yOf(val) + 3.5}
                textAnchor="end"
                className="fill-slate-400 font-mono text-[10px]"
              >
                {val}
              </text>
            </g>
          ))}

          {/* Uncertainty ribbon */}
          <path d={bandPath} fill="rgba(22, 101, 52, 0.14)" />

          {/* Regional model prior line */}
          <path
            d={priorPath}
            fill="none"
            stroke="#64748b"
            strokeWidth="1.35"
            strokeDasharray="4 4"
          />

          {/* Estimated PM2.5 curve */}
          <path
            d={linePath}
            fill="none"
            stroke="#14532d"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Clickable Hour Nodes */}
          {curve.map((pt) => {
            const isActive = Math.abs(pt.hour - Math.round(targetHourFloat)) === 0;
            return (
              <g
                key={pt.hour}
                className="cursor-pointer"
                onClick={() => onSelectHour?.(pt.hour)}
              >
                <rect
                  x={xOf(pt.hour) - plotW / 46}
                  y={pad.top}
                  width={plotW / 23}
                  height={plotH + 22}
                  fill="transparent"
                />
                <circle
                  cx={xOf(pt.hour)}
                  cy={yOf(pt.estimatedPm25)}
                  r={isActive ? 5 : 2.5}
                  fill={isActive ? '#14532d' : '#ffffff'}
                  stroke="#14532d"
                  strokeWidth={isActive ? 2 : 1.4}
                />
                {pt.hour % 3 === 0 && (
                  <text
                    x={xOf(pt.hour)}
                    y={height - 10}
                    textAnchor="middle"
                    className={`font-mono text-[10px] ${
                      isActive ? 'fill-pitch-900 font-bold' : 'fill-slate-400'
                    }`}
                  >
                    {pt.shortLabel}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}
