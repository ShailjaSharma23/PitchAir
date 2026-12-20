import React, { useEffect, useMemo, useState, useCallback } from 'react';
import {
  Wind,
  AlertTriangle,
  ShieldCheck,
  Clock,
  MapPin,
  RefreshCw,
  Scale,
  Plus,
  Layers,
  Sparkles,
  CheckCircle2,
  Info,
  Zap,
  Sun,
} from 'lucide-react';
import {
  compareGrounds,
  buildHourlyCurve,
  formatHourLabel,
  formatRelativeAge,
  formatClockFromIso,
} from './lib/scoring.js';
import {
  buildLocalBundles,
  buildDiurnalForecast,
  enrichWithOpenMeteo,
} from './lib/demoData.js';
import {
  isAwsApiConfigured,
  fetchAwsComparison,
  triggerAwsRefresh,
  createAwsGround,
} from './lib/api.js';
import RangeComparisonChart from './components/RangeComparisonChart.jsx';
import HourlyWindowChart from './components/HourlyWindowChart.jsx';
import StationProximityMap from './components/StationProximityMap.jsx';
import HeadToHeadModal from './components/HeadToHeadModal.jsx';
import AddGroundModal from './components/AddGroundModal.jsx';
import ArchitectureDrawer from './components/ArchitectureDrawer.jsx';

function verdictBadgeClasses(code) {
  switch (code) {
    case 'PLAYABLE':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case 'CAUTION':
      return 'bg-amber-50 text-amber-800 border-amber-200';
    case 'HIGH_RISK':
      return 'bg-rose-50 text-rose-800 border-rose-200';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200';
  }
}

function freshnessBadgeClasses(tier) {
  switch (tier) {
    case 'live':
      return 'bg-emerald-100 text-emerald-800';
    case 'recent':
      return 'bg-teal-100 text-teal-800';
    case 'aging':
      return 'bg-amber-100 text-amber-800';
    default:
      return 'bg-slate-200 text-slate-700';
  }
}

// Fixed anchor hour (9:30 AM winter morning) makes the naive-vs-smart demo immediately clear
const DEMO_ANCHOR_HOUR = 9.5;

export default function App() {
  const isLiveAws = isAwsApiConfigured();

  // Base reference timestamp (updated on refresh)
  const [referenceTimeMs, setReferenceTimeMs] = useState(() => Date.now());
  const [bundles, setBundles] = useState(() => buildLocalBundles(Date.now()));
  const [forecastSource, setForecastSource] = useState('winter-smog-diurnal-model');
  const [apiMeta, setApiMeta] = useState(null);
  const [awsSnapshot, setAwsSnapshot] = useState(null);
  const [awsError, setAwsError] = useState('');

  // Captain controls
  const [riskMode, setRiskMode] = useState('balanced'); // 'cautious' | 'balanced' | 'naive'
  const [targetHour, setTargetHour] = useState(DEMO_ANCHOR_HOUR);
  const [durationMinutes, setDurationMinutes] = useState(90);
  const [selectedGroundId, setSelectedGroundId] = useState('iit-delhi-oval');

  // Interactive "What-If" staleness simulator for live hackathon demos
  const [simScenario, setSimScenario] = useState('real'); // 'real' | 'iitd_stale' | 'noida_fresh'

  // Modals / Drawers
  const [h2hOpen, setH2hOpen] = useState(false);
  const [h2hLeft, setH2hLeft] = useState('iit-delhi-oval');
  const [h2hRight, setH2hRight] = useState('noida-sec62-nets');
  const [addOpen, setAddOpen] = useState(false);
  const [archOpen, setArchOpen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [toast, setToast] = useState('');

  const showToast = useCallback((msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3200);
  }, []);

  // Load from live AWS API if VITE_API_URL is set
  const loadAws = useCallback(async () => {
    if (!isLiveAws) return;
    try {
      setAwsError('');
      const data = await fetchAwsComparison({
        risk: riskMode,
        hour: targetHour,
        duration: durationMinutes,
      });
      setAwsSnapshot(data);
      setApiMeta(data.meta || null);
      if (data.sourceBundles?.[0]?.forecast) {
        setForecastSource(data.sourceBundles[0].forecast);
      }
    } catch (err) {
      setAwsError(err.message || 'AWS API unavailable — showing local preview.');
    }
  }, [isLiveAws, riskMode, targetHour, durationMinutes]);

  useEffect(() => {
    if (isLiveAws) {
      loadAws();
    }
  }, [isLiveAws, loadAws]);

  // Apply interactive What-If scenario to local bundles without mutating source state
  const activeBundles = useMemo(() => {
    if (simScenario === 'real') return bundles;
    return bundles.map((b) => {
      if (simScenario === 'iitd_stale' && b.ground.id === 'iit-delhi-oval') {
        return {
          ...b,
          stations: b.stations.map((s) => ({
            ...s,
            reportedAt: new Date(
              new Date(s.reportedAt).getTime() - 240 * 60000
            ).toISOString(),
          })),
        };
      }
      if (simScenario === 'noida_fresh' && b.ground.id === 'noida-sec62-nets') {
        return {
          ...b,
          stations: [
            ...b.stations.map((s) => ({
              ...s,
              pm25: 138,
              reportedAt: new Date(referenceTimeMs - 11 * 60000).toISOString(),
            })),
            {
              id: 'st-noida-sim-local',
              name: 'Sec-62 Sports Gate (Simulated)',
              provider: 'Portable Reference',
              grade: 'regulatory',
              lat: 28.6291,
              lng: 77.3632,
              distanceKm: 0.28,
              pm25: 109,
              pm10: 182,
              reportedAt: new Date(referenceTimeMs - 6 * 60000).toISOString(),
            },
          ],
        };
      }
      return b;
    });
  }, [bundles, simScenario, referenceTimeMs]);

  // Run scoring engine locally (or use AWS response when live & in 'real' scenario)
  const localComparison = useMemo(() => {
    return compareGrounds(activeBundles, {
      riskMode,
      durationMinutes,
      referenceTimeMs,
      currentHourFloat: DEMO_ANCHOR_HOUR,
      targetHourFloat: targetHour,
    });
  }, [activeBundles, riskMode, durationMinutes, referenceTimeMs, targetHour]);

  const useAwsData = isLiveAws && awsSnapshot && simScenario === 'real';
  const comparison = useAwsData ? awsSnapshot : localComparison;

  const selectedEval = useMemo(() => {
    return (
      comparison.ranked.find((r) => r.ground.id === selectedGroundId) ||
      comparison.ranked[0]
    );
  }, [comparison, selectedGroundId]);

  const selectedHourlyCurve = useMemo(() => {
    if (!selectedEval) return [];
    const matchingBundle = activeBundles.find(
      (b) => b.ground.id === selectedEval.ground.id
    );
    if (matchingBundle) {
      return buildHourlyCurve(matchingBundle.ground, matchingBundle.stations, {
        referenceTimeMs,
        currentHourFloat: DEMO_ANCHOR_HOUR,
        riskMode,
      });
    }
    return buildHourlyCurve(
      {
        ...selectedEval.ground,
        hourlyForecast:
          selectedEval.hourlyForecast ||
          buildDiurnalForecast(selectedEval.ground.baseMiddayPm25 ?? 125),
      },
      selectedEval.stations,
      {
        referenceTimeMs,
        currentHourFloat: DEMO_ANCHOR_HOUR,
        riskMode,
      }
    );
  }, [selectedEval, activeBundles, referenceTimeMs, riskMode]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      if (isLiveAws) {
        await triggerAwsRefresh();
        await loadAws();
        showToast('EventBridge/Lambda ingest triggered & synced from DynamoDB.');
      } else {
        const now = Date.now();
        const base = buildLocalBundles(now);
        const { bundles: liveBundles, enrichedCount } = await enrichWithOpenMeteo(base);
        setReferenceTimeMs(now);
        setBundles(liveBundles);
        if (enrichedCount > 0) {
          setForecastSource('open-meteo-cams-live');
          showToast(`Pulled live Open-Meteo PM2.5 forecasts for ${enrichedCount} grounds.`);
        } else {
          setForecastSource('winter-smog-diurnal-model');
          showToast('Offline preview refreshed with anchored winter-smog telemetry.');
        }
      }
    } catch (err) {
      showToast(err.message || 'Refresh failed — keeping current snapshot.');
    } finally {
      setRefreshing(false);
    }
  };

  const handleAddGround = async (payload) => {
    if (isLiveAws) {
      const res = await createAwsGround(payload);
      await loadAws();
      if (res.ground?.id) {
        setSelectedGroundId(res.ground.id);
      }
      showToast(`Added "${payload.name}" to DynamoDB.`);
      return;
    }

    const id = `${payload.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36).slice(-3)}`;
    const newBundle = {
      ground: {
        id,
        ...payload,
        netsCount: 3,
        baseMiddayPm25: 128,
        diurnalAmp: 0.94,
        windBase: 5.5,
        coverageNote: 'Custom ground added locally — sparse outer station assigned.',
        hourlyForecast: buildDiurnalForecast(128, 0.94, 5.5),
      },
      stations: [
        {
          id: `st-outer-${id}`,
          name: 'Nearest Outer Station',
          provider: 'CPCB / Regional',
          grade: 'regional',
          lat: payload.lat + 0.06,
          lng: payload.lng + 0.05,
          distanceKm: 8.4,
          pm25: 118,
          pm10: 204,
          reportedAt: new Date(referenceTimeMs - 165 * 60000).toISOString(),
        },
      ],
      sources: {
        forecast: forecastSource,
        stations: 'custom-sparse-profile',
        updatedAt: new Date(referenceTimeMs).toISOString(),
      },
    };
    setBundles((prev) => [...prev, newBundle]);
    setSelectedGroundId(id);
    showToast(`Added "${payload.name}" to your comparison.`);
  };

  const openTrapComparison = () => {
    if (comparison.trapSummary) {
      setH2hLeft(comparison.trapSummary.smartGroundId);
      setH2hRight(comparison.trapSummary.naiveGroundId);
    } else if (comparison.ranked.length >= 2) {
      setH2hLeft(comparison.ranked[0].ground.id);
      setH2hRight(comparison.ranked[1].ground.id);
    }
    setH2hOpen(true);
  };

  const smartPick = comparison.smartPick;
  const bestWin = comparison.bestWindow;

  return (
    <div className="min-h-screen bg-canvas text-ink">
      {/* Sticky Top Header */}
      <header className="sticky top-0 z-30 border-b border-[#dfe5df]/90 bg-canvas/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-pitch-900 text-white shadow-sm">
              <Wind className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-extrabold tracking-tight text-ink sm:text-lg">
                  PitchAir
                </h1>
                <span
                  className={`hidden items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] font-bold sm:inline-flex ${
                    useAwsData
                      ? 'bg-emerald-100 text-emerald-800'
                      : forecastSource.includes('open-meteo')
                        ? 'bg-teal-100 text-teal-800'
                        : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-current" />
                  {useAwsData
                    ? 'AWS LIVE'
                    : forecastSource.includes('open-meteo')
                      ? 'OPEN-METEO LIVE'
                      : 'DEMO TELEMETRY'}
                </span>
              </div>
              <p className="text-[11px] font-medium text-slate-500">
                Confidence-weighted winter smog planner for campus cricket
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={openTrapComparison}
              className="hidden items-center gap-1.5 rounded-xl border border-[#dfe5df] bg-white px-3 py-2 text-xs font-semibold text-ink shadow-sm transition hover:border-pitch-700/40 hover:bg-pitch-50 sm:inline-flex"
            >
              <Scale className="h-3.5 w-3.5 text-pitch-800" />
              Compare 2
            </button>
            <button
              type="button"
              onClick={() => setAddOpen(true)}
              className="hidden items-center gap-1.5 rounded-xl border border-[#dfe5df] bg-white px-3 py-2 text-xs font-semibold text-ink shadow-sm transition hover:border-pitch-700/40 hover:bg-pitch-50 md:inline-flex"
            >
              <Plus className="h-3.5 w-3.5 text-pitch-800" />
              Add Ground
            </button>
            <button
              type="button"
              onClick={() => setArchOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#dfe5df] bg-white px-3 py-2 text-xs font-semibold text-ink shadow-sm transition hover:border-pitch-700/40"
            >
              <Layers className="h-3.5 w-3.5 text-amber-700" />
              <span className="hidden sm:inline">AWS Stack</span>
            </button>
            <button
              type="button"
              onClick={handleRefresh}
              disabled={refreshing}
              title={isLiveAws ? 'Trigger Lambda ingest' : 'Fetch live Open-Meteo curve'}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-pitch-900 text-white shadow-sm transition hover:bg-pitch-800 disabled:opacity-60"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
      </header>

      {/* Subtle Toast */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2 rounded-2xl bg-pitch-950 px-4 py-2.5 text-xs font-semibold text-white shadow-xl">
          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
          {toast}
        </div>
      )}

      {/* Main Content */}
      <main className="mx-auto max-w-7xl space-y-5 px-4 py-5 sm:px-6">
        {awsError && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-900">
            {awsError}
          </div>
        )}

        {/* Hero Recommendation Banner */}
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-[1.45fr_1fr]">
          {/* Primary Pick Card */}
          {smartPick && (
            <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-pitch-950 via-pitch-900 to-[#1a5d3b] p-6 text-white shadow-card">
              <div className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full bg-emerald-400/10 blur-2xl" />
              <div className="relative flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[11px] font-semibold text-emerald-200 backdrop-blur-sm">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Recommended for {comparison.targetLabel} ({durationMinutes}m)
                  </div>
                  <h2 className="mt-3 text-2xl font-extrabold tracking-tight sm:text-3xl">
                    {smartPick.ground.name}
                  </h2>
                  <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-emerald-100/80">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5" />
                      {smartPick.ground.area}
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono">
                      <Clock className="h-3.5 w-3.5" />
                      Nearest: {smartPick.nearestStation?.distanceKm ?? '?'} km ·{' '}
                      {smartPick.nearestStation
                        ? formatRelativeAge(smartPick.nearestStation.ageMinutes)
                        : 'none'}
                    </span>
                  </p>
                  <p className="mt-3 max-w-lg text-xs leading-relaxed text-emerald-50/90">
                    {smartPick.verdict.advice}
                  </p>
                </div>

                <div className="flex shrink-0 items-end gap-4 sm:flex-col sm:items-end sm:gap-2">
                  <div className="text-left sm:text-right">
                    <div className="text-[10.5px] font-semibold uppercase tracking-wider text-emerald-200/80">
                      Est. PM2.5 (90% range)
                    </div>
                    <div className="font-mono text-4xl font-bold leading-none tabular-nums">
                      {smartPick.metrics.estimatedPm25}
                    </div>
                    <div className="mt-1 font-mono text-xs text-emerald-200 tabular-nums">
                      {smartPick.metrics.lowPm25}–{smartPick.metrics.highPm25} µg/m³ · AQI ~{smartPick.metrics.indiaAqi}
                    </div>
                  </div>
                  <div className="rounded-xl bg-white/15 px-3 py-1.5 text-center backdrop-blur-sm">
                    <div className="font-mono text-sm font-bold tabular-nums">
                      {smartPick.metrics.confidence}%
                    </div>
                    <div className="text-[9.5px] font-semibold uppercase tracking-wide text-emerald-100/80">
                      Trust
                    </div>
                  </div>
                </div>
              </div>

              {/* Best Day Window Hint */}
              {bestWin && (
                <div className="relative mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-white/15 pt-3.5 text-xs">
                  <div className="flex items-center gap-2 text-emerald-100">
                    <Sun className="h-4 w-4 text-amber-300" />
                    <span>
                      Cleanest slot today:{' '}
                      <strong className="text-white">{bestWin.groundName}</strong> ·{' '}
                      <strong className="font-mono text-white">
                        {bestWin.startLabel}–{bestWin.endLabel}
                      </strong>{' '}
                      (~{bestWin.estimatedPm25} µg/m³, {bestWin.confidence}% trust)
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedGroundId(bestWin.groundId);
                      setTargetHour(bestWin.startHour);
                    }}
                    className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-bold text-pitch-950 transition hover:bg-emerald-50"
                  >
                    Jump to Best Slot
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Naive App Trap Card */}
          <div
            className={`flex flex-col justify-between rounded-3xl border p-6 shadow-card ${
              comparison.naiveTrapActive
                ? 'border-amber-200 bg-gradient-to-br from-amber-50 to-orange-50/50'
                : 'border-[#dfe5df] bg-white'
            }`}
          >
            {comparison.naiveTrapActive && comparison.trapSummary ? (
              <>
                <div>
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-wider text-amber-900">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    Naive Leaderboard Trap Detected
                  </div>
                  <h3 className="mt-3 text-lg font-extrabold leading-snug text-amber-950">
                    Don&apos;t get fooled by {comparison.trapSummary.naiveGroundName}&apos;s{' '}
                    <span className="font-mono">
                      {comparison.trapSummary.naiveRawPm25}
                    </span>{' '}
                    µg/m³ reading
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-amber-900/90">
                    A basic AQI app would rank{' '}
                    <strong>{comparison.trapSummary.naiveGroundName}</strong> #1, but that station is{' '}
                    <strong className="font-mono">
                      {comparison.trapSummary.naiveDistanceKm} km
                    </strong>{' '}
                    away and last reported{' '}
                    <strong className="font-mono">
                      {comparison.trapSummary.naiveAgeLabel}
                    </strong>
                    . Its plausible smog level could actually reach{' '}
                    <strong className="font-mono">
                      {comparison.trapSummary.naiveHighPm25} µg/m³
                    </strong>{' '}
                    right now.
                  </p>
                </div>
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={openTrapComparison}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-amber-900 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-amber-800"
                  >
                    <Scale className="h-3.5 w-3.5" />
                    Compare Side-by-Side
                  </button>
                  <button
                    type="button"
                    onClick={() => setRiskMode(riskMode === 'naive' ? 'balanced' : 'naive')}
                    className="rounded-xl border border-amber-300 bg-white px-3 py-2 text-xs font-semibold text-amber-950 transition hover:bg-amber-50"
                  >
                    {riskMode === 'naive' ? 'Switch Back to Smart Rank' : 'Preview Naive Rank'}
                  </button>
                </div>
              </>
            ) : (
              <>
                <div>
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-wider text-emerald-900">
                    <Sparkles className="h-3.5 w-3.5" />
                    Fresh &amp; Consistent Readings
                  </div>
                  <h3 className="mt-3 text-lg font-extrabold text-ink">
                    No stale-sensor trap in this slot
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-slate-600">
                    At {comparison.targetLabel}, the cleanest raw reading and the reliability-adjusted recommendation agree. Try testing{' '}
                    <strong>&ldquo;Simulate IITD Sensor Stale&rdquo;</strong> below to see how the engine widens uncertainty bands when a monitor drops offline.
                  </p>
                </div>
                <div className="mt-4">
                  <button
                    type="button"
                    onClick={openTrapComparison}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#dfe5df] bg-slate-50 px-3.5 py-2 text-xs font-semibold text-ink transition hover:bg-slate-100"
                  >
                    <Scale className="h-3.5 w-3.5 text-pitch-800" />
                    Open Head-to-Head Math
                  </button>
                </div>
              </>
            )}
          </div>
        </section>

        {/* Interactive Controls Strip */}
        <section className="rounded-2xl border border-[#dfe5df] bg-white p-4 shadow-card">
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[auto_1fr_auto] lg:items-center">
            {/* Risk Mode */}
            <div>
              <div className="mb-1.5 text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                Ranking Strategy
              </div>
              <div className="inline-flex rounded-xl bg-slate-100 p-1">
                {[
                  { id: 'cautious', label: 'Cautious' },
                  { id: 'balanced', label: 'Balanced' },
                  { id: 'naive', label: 'Naive (Raw)' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setRiskMode(opt.id)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      riskMode === opt.id
                        ? opt.id === 'naive'
                          ? 'bg-amber-600 text-white shadow-sm'
                          : 'bg-white text-pitch-900 shadow-sm'
                        : 'text-slate-600 hover:text-ink'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Practice Time Slider */}
            <div className="lg:px-4">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                  Practice Start Time
                </span>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold text-pitch-900 tabular-nums">
                    {formatHourLabel(targetHour)} – {formatHourLabel(targetHour + durationMinutes / 60)}
                  </span>
                  <div className="hidden items-center gap-1 sm:flex">
                    {[
                      { h: 7, label: '7a' },
                      { h: 9.5, label: '9:30a' },
                      { h: 13.5, label: '1:30p' },
                      { h: 17.5, label: '5:30p' },
                    ].map((preset) => (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => setTargetHour(preset.h)}
                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold transition ${
                          Math.abs(targetHour - preset.h) < 0.1
                            ? 'bg-pitch-900 text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <input
                type="range"
                min="6"
                max="20"
                step="0.5"
                value={targetHour}
                onChange={(e) => setTargetHour(Number(e.target.value))}
                className="caw-slider w-full"
              />
            </div>

            {/* Duration + What-If Simulator */}
            <div className="flex flex-wrap items-end gap-3">
              <div>
                <div className="mb-1.5 text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                  Duration
                </div>
                <div className="inline-flex rounded-xl bg-slate-100 p-1">
                  {[60, 90, 120].map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setDurationMinutes(d)}
                      className={`rounded-lg px-2.5 py-1.5 font-mono text-xs font-semibold transition ${
                        durationMinutes === d
                          ? 'bg-white text-pitch-900 shadow-sm'
                          : 'text-slate-600 hover:text-ink'
                      }`}
                    >
                      {d}m
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center gap-1 text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
                  <Zap className="h-3 w-3 text-amber-600" />
                  What-If
                </div>
                <select
                  value={simScenario}
                  onChange={(e) => setSimScenario(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-ink outline-none focus:border-pitch-700"
                >
                  <option value="real">Live Asymmetric Feed</option>
                  <option value="iitd_stale">IITD Sensor Goes Stale (+4h)</option>
                  <option value="noida_fresh">Noida Gets Local Fresh Sensor</option>
                </select>
              </div>
            </div>
          </div>
        </section>

        {/* Main Analytical Grid */}
        <section className="grid grid-cols-1 gap-5 xl:grid-cols-[1.45fr_0.95fr]">
          {/* Left Column: Range Chart + 24h Curve */}
          <div className="space-y-5">
            <RangeComparisonChart
              ranked={comparison.ranked}
              riskMode={riskMode}
              selectedGroundId={selectedEval?.ground.id}
              onSelectGround={setSelectedGroundId}
            />

            <HourlyWindowChart
              curve={selectedHourlyCurve}
              groundName={selectedEval?.ground.name || ''}
              targetHourFloat={targetHour}
              durationMinutes={durationMinutes}
              bestWindow={
                bestWin && bestWin.groundId === selectedEval?.ground.id ? bestWin : null
              }
              onSelectHour={(h) => setTargetHour(h)}
            />
          </div>

          {/* Right Column: Sensor Radar + Selected Ground Breakdown */}
          <div className="space-y-5">
            <StationProximityMap evaluation={selectedEval} />

            {selectedEval && (
              <div className="rounded-2xl border border-[#dfe5df] bg-white p-5 shadow-card">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold tracking-tight text-ink">
                      {selectedEval.ground.name}
                    </h3>
                    <p className="text-xs text-slate-500">
                      {selectedEval.ground.area} · {selectedEval.ground.surface}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[10.5px] font-bold ${verdictBadgeClasses(
                      selectedEval.verdict.code
                    )}`}
                  >
                    {selectedEval.verdict.label}
                  </span>
                </div>

                {/* Flags */}
                {selectedEval.flags.length > 0 && (
                  <div className="mt-3 space-y-1.5">
                    {selectedEval.flags.map((flag, i) => (
                      <div
                        key={i}
                        className={`flex items-start gap-2 rounded-xl px-3 py-2 text-[11.5px] ${
                          flag.type === 'good'
                            ? 'bg-emerald-50 text-emerald-900'
                            : flag.type === 'warn'
                              ? 'bg-amber-50 text-amber-900'
                              : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {flag.type === 'good' ? (
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        ) : flag.type === 'warn' ? (
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        ) : (
                          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        )}
                        <span>{flag.text}</span>
                      </div>
                    ))}
                  </div>
                )}

                {/* Contributing Stations Roster */}
                <div className="mt-4">
                  <div className="mb-2 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    <span>Contributing Stations</span>
                    <span className="font-mono text-slate-500">
                      Model prior: {selectedEval.metrics.priorSharePct}%
                    </span>
                  </div>

                  <div className="space-y-2.5">
                    {selectedEval.stations.map((st) => (
                      <div
                        key={st.id}
                        className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="truncate text-xs font-bold text-ink">
                              {st.name}
                            </div>
                            <div className="mt-0.5 text-[10.5px] text-slate-500">
                              {st.provider} · {st.grade}
                            </div>
                          </div>
                          <span
                            className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${freshnessBadgeClasses(
                              st.freshness.id
                            )}`}
                          >
                            {st.relativeAge}
                          </span>
                        </div>

                        <div className="mt-2 grid grid-cols-3 gap-2 rounded-lg bg-white px-2.5 py-1.5 font-mono text-[11px] tabular-nums ring-1 ring-slate-200/60">
                          <div>
                            <div className="text-[9.5px] uppercase text-slate-400">Dist</div>
                            <div className="font-bold text-ink">{st.distanceKm} km</div>
                          </div>
                          <div>
                            <div className="text-[9.5px] uppercase text-slate-400">Raw → Adj</div>
                            <div className="font-bold text-ink">
                              {st.rawPm25} → {st.adjustedPm25}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="text-[9.5px] uppercase text-slate-400">Weight</div>
                            <div className="font-bold text-pitch-800">{st.contributionPct}%</div>
                          </div>
                        </div>

                        <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-500 font-mono">
                          <span>Reported {formatClockFromIso(st.reportedAt)}</span>
                          <span>
                            w_d {st.wDist} × w_t {st.wTime}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Bottom Ground Quick-Scan Cards */}
        <section>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500">
              All Campus Grounds at {comparison.targetLabel}
            </h2>
            <button
              type="button"
              onClick={() => setAddOpen(true)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-pitch-800 hover:underline"
            >
              <Plus className="h-3.5 w-3.5" />
              Add another ground
            </button>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            {comparison.ranked.map((item, idx) => {
              const active = item.ground.id === selectedEval?.ground.id;
              return (
                <button
                  key={item.ground.id}
                  type="button"
                  onClick={() => setSelectedGroundId(item.ground.id)}
                  className={`flex flex-col rounded-2xl border p-4 text-left transition shadow-card ${
                    active
                      ? 'border-pitch-700 bg-pitch-50/50 ring-1 ring-pitch-700/20'
                      : 'border-[#dfe5df] bg-white hover:border-pitch-700/35'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] font-bold text-slate-400">
                      #{idx + 1}
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[9.5px] font-bold ${verdictBadgeClasses(
                        item.verdict.code
                      )}`}
                    >
                      {item.metrics.confidence}% trust
                    </span>
                  </div>
                  <div className="mt-2 truncate text-sm font-bold text-ink">
                    {item.ground.name}
                  </div>
                  <div className="truncate text-[11px] text-slate-500">
                    {item.ground.area}
                  </div>
                  <div className="mt-3 flex items-baseline justify-between">
                    <span className="font-mono text-2xl font-extrabold text-ink tabular-nums">
                      {item.metrics.estimatedPm25}
                    </span>
                    <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                      {item.metrics.lowPm25}–{item.metrics.highPm25}
                    </span>
                  </div>
                  <div className="mt-2 border-t border-slate-100 pt-2 font-mono text-[10px] text-slate-500 tabular-nums">
                    {item.nearestStation
                      ? `${item.nearestStation.distanceKm} km · ${formatRelativeAge(
                          item.nearestStation.ageMinutes
                        )}`
                      : 'No station'}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        <footer className="border-t border-[#dfe5df] py-4 text-center text-[11px] text-slate-500">
          Built for <strong className="text-ink">AWS WinterHacks</strong> · EventBridge → Lambda → DynamoDB → Amplify ·
          PM2.5 ranges reflect spatial &amp; temporal sensor decay, not guaranteed clinical safety advice.
        </footer>
      </main>

      {/* Modals & Drawers */}
      <HeadToHeadModal
        open={h2hOpen}
        onClose={() => setH2hOpen(false)}
        ranked={comparison.ranked}
        leftId={h2hLeft}
        rightId={h2hRight}
        onChangeLeft={setH2hLeft}
        onChangeRight={setH2hRight}
      />

      <AddGroundModal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        onAdd={handleAddGround}
        isLiveAws={isLiveAws}
      />

      <ArchitectureDrawer
        open={archOpen}
        onClose={() => setArchOpen(false)}
        isLiveAws={isLiveAws}
        apiMeta={apiMeta}
        forecastSource={forecastSource}
        onRefresh={handleRefresh}
        refreshing={refreshing}
      />
    </div>
  );
}
