import React from 'react';
import { formatRelativeAge } from '../lib/scoring.js';

function stationColor(tier) {
  switch (tier) {
    case 'live':
      return '#0f766e';
    case 'recent':
      return '#0d9488';
    case 'aging':
      return '#d97706';
    default:
      return '#64748b';
  }
}

export default function StationProximityMap({ evaluation }) {
  if (!evaluation) return null;

  const { ground, stations = [] } = evaluation;
  const size = 260;
  const cx = size / 2;
  const cy = size / 2;
  const maxRadiusPx = 104;
  const maxDistKm = Math.max(14, ...stations.map((s) => s.distanceKm + 1.5));

  const ringsKm = [2, 5, 10, 15].filter((r) => r <= maxDistKm + 1);

  const projectStation = (st, idx) => {
    const dLat = (st.lat ?? ground.lat) - ground.lat;
    const dLng = ((st.lng ?? ground.lng) - ground.lng) * Math.cos((ground.lat * Math.PI) / 180);
    let angle = Math.atan2(-dLat, dLng);
    if (!Number.isFinite(angle) || (Math.abs(dLat) < 0.0001 && Math.abs(dLng) < 0.0001)) {
      angle = (idx * 2.1) - 0.6;
    }
    const rPx = Math.max(18, Math.min(maxRadiusPx, (st.distanceKm / maxDistKm) * maxRadiusPx));
    return {
      x: cx + Math.cos(angle) * rPx,
      y: cy + Math.sin(angle) * rPx,
    };
  };

  return (
    <div className="rounded-2xl border border-[#dfe5df] bg-white p-5 shadow-card">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-base font-bold tracking-tight text-ink">
            Sensor Radar
          </h3>
          <p className="text-xs text-slate-500">
            Distance &amp; freshness decay around {ground.name}
          </p>
        </div>
        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-slate-600 tabular-nums">
          {stations.length} {stations.length === 1 ? 'station' : 'stations'}
        </span>
      </div>

      <div className="mt-2 flex justify-center">
        <svg viewBox={`0 0 ${size} ${size}`} className="h-[230px] w-[230px]">
          <defs>
            <radialGradient id="radarWash" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#166534" stopOpacity="0.08" />
              <stop offset="100%" stopColor="#166534" stopOpacity="0.01" />
            </radialGradient>
          </defs>

          <circle cx={cx} cy={cy} r={maxRadiusPx + 8} fill="url(#radarWash)" />

          {/* Crosshairs */}
          <line x1={cx} y1={cy - maxRadiusPx - 6} x2={cx} y2={cy + maxRadiusPx + 6} stroke="#e2e8f0" strokeWidth="1" />
          <line x1={cx - maxRadiusPx - 6} y1={cy} x2={cx + maxRadiusPx + 6} y2={cy} stroke="#e2e8f0" strokeWidth="1" />

          {/* Distance Rings */}
          {ringsKm.map((rKm) => {
            const rPx = (rKm / maxDistKm) * maxRadiusPx;
            return (
              <g key={rKm}>
                <circle
                  cx={cx}
                  cy={cy}
                  r={rPx}
                  fill="none"
                  stroke="#cbd5e1"
                  strokeDasharray={rKm >= 10 ? '3 4' : undefined}
                  strokeWidth="1"
                />
                <text
                  x={cx + 4}
                  y={cy - rPx + 10}
                  className="fill-slate-400 font-mono text-[9px]"
                >
                  {rKm}km
                </text>
              </g>
            );
          })}

          {/* Station Link Vectors */}
          {stations.map((st, idx) => {
            const pos = projectStation(st, idx);
            const col = stationColor(st.freshness.id);
            const opacity = Math.max(0.22, Math.min(0.95, st.weight * 1.15));
            return (
              <line
                key={`line-${st.id}`}
                x1={cx}
                y1={cy}
                x2={pos.x}
                y2={pos.y}
                stroke={col}
                strokeWidth={Math.max(1.2, st.weight * 3)}
                strokeDasharray={st.freshness.id === 'stale' ? '4 4' : undefined}
                opacity={opacity}
              />
            );
          })}

          {/* Center Pitch Ground Marker */}
          <circle cx={cx} cy={cy} r="7" fill="#14532d" stroke="#ffffff" strokeWidth="2.5" />
          <text
            x={cx}
            y={cy + 20}
            textAnchor="middle"
            className="fill-pitch-900 text-[9.5px] font-bold"
          >
            Pitch
          </text>

          {/* Station Pins */}
          {stations.map((st, idx) => {
            const pos = projectStation(st, idx);
            const col = stationColor(st.freshness.id);
            const isLive = st.freshness.id === 'live';
            const rPin = Math.max(5.5, 4.5 + st.weight * 4.5);
            return (
              <g key={st.id}>
                {isLive && (
                  <circle
                    cx={pos.x}
                    cy={pos.y}
                    r={rPin + 3}
                    fill="none"
                    stroke={col}
                    strokeWidth="1.5"
                    className="pulse-ring"
                  />
                )}
                <circle
                  cx={pos.x}
                  cy={pos.y}
                  r={rPin}
                  fill={st.freshness.id === 'stale' ? '#ffffff' : col}
                  stroke={col}
                  strokeWidth="2.2"
                  strokeDasharray={st.freshness.id === 'stale' ? '2.5 2' : undefined}
                >
                  <title>{`${st.name}: ${st.rawPm25} µg/m³ · ${st.distanceKm} km · ${formatRelativeAge(st.ageMinutes)}`}</title>
                </circle>
                <text
                  x={pos.x}
                  y={pos.y - rPin - 5}
                  textAnchor="middle"
                  className="fill-slate-700 font-mono text-[9px] font-semibold"
                >
                  {st.rawPm25}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Compact Freshness Key */}
      <div className="mt-1 flex items-center justify-center gap-3 text-[10.5px] text-slate-500">
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-teal-700" />
          Live ≤25m
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full bg-amber-600" />
          Aging
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2 w-2 rounded-full border border-dashed border-slate-500 bg-white" />
          Stale &gt;3h
        </span>
      </div>
    </div>
  );
}
