import React from 'react';
import {
  X,
  Clock,
  Cpu,
  Database,
  Globe,
  RefreshCw,
  ArrowRight,
  Sigma,
} from 'lucide-react';
import { formatClockFromIso } from '../lib/scoring.js';

export default function ArchitectureDrawer({
  open,
  onClose,
  isLiveAws,
  apiMeta,
  forecastSource,
  onRefresh,
  refreshing,
}) {
  if (!open) return null;

  const nodes = [
    {
      icon: Clock,
      name: 'Amazon EventBridge',
      role: 'rate(15 minutes)',
      desc: 'Wakes the ingest Lambda every 15 minutes during winter smog spells to audit station staleness.',
      badge: 'Scheduler',
    },
    {
      icon: Cpu,
      name: 'AWS Lambda (Ingest)',
      role: 'Node.js 20 · arm64',
      desc: 'Polls keyless Open-Meteo CAMS hourly curves + optional OpenAQ v3 physical ground monitors.',
      badge: 'Compute',
    },
    {
      icon: Database,
      name: 'Amazon DynamoDB',
      role: '3 Pay-Per-Request Tables',
      desc: 'Stores grounds, station observation history (7-day TTL), and latest ingest audit snapshots.',
      badge: 'Storage',
    },
    {
      icon: Cpu,
      name: 'AWS Lambda (API)',
      role: 'HTTP API Gateway',
      desc: 'Runs the spatio-temporal Bayesian scoring engine & serves confidence-adjusted rankings.',
      badge: 'API',
    },
    {
      icon: Globe,
      name: 'AWS Amplify Hosting',
      role: 'amplify.yml CI/CD',
      desc: 'Builds and serves this React + Vite dashboard globally with zero-config HTTPS.',
      badge: 'Frontend',
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-ink/40 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-md flex-col overflow-y-auto bg-white p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wider text-amber-800">
              AWS WinterHacks
            </span>
            <h2 className="mt-1.5 text-lg font-extrabold tracking-tight text-ink">
              Architecture &amp; Model
            </h2>
            <p className="text-xs text-slate-500">
              Serverless pipeline powering Clear Air Window
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Live Sync Status */}
        <div className="mt-5 rounded-2xl border border-slate-200 bg-slate-50 p-4">
          <div className="flex items-center justify-between">
            <div className="text-xs font-bold text-ink">
              {isLiveAws ? 'Connected to AWS Backend' : 'Local Interactive Preview'}
            </div>
            <span
              className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                isLiveAws
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-slate-200 text-slate-700'
              }`}
            >
              {isLiveAws ? 'LIVE' : 'DEMO MODE'}
            </span>
          </div>
          <div className="mt-2 space-y-1 text-xs text-slate-600">
            <div>
              Forecast feed:{' '}
              <span className="font-mono font-semibold text-ink">
                {forecastSource || 'winter-smog-diurnal-model'}
              </span>
            </div>
            <div>
              Last sync:{' '}
              <span className="font-mono font-semibold text-ink">
                {apiMeta?.lastIngestAt
                  ? formatClockFromIso(apiMeta.lastIngestAt)
                  : 'Local snapshot'}
              </span>
            </div>
            {!isLiveAws && (
              <p className="pt-1 text-[11px] leading-relaxed text-slate-500">
                Deploy <code className="rounded bg-slate-200/70 px-1">infra/template.yaml</code> with AWS SAM and set{' '}
                <code className="rounded bg-slate-200/70 px-1">VITE_API_URL</code> in Amplify to switch this UI to live DynamoDB data.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-pitch-900 px-3 py-2 text-xs font-semibold text-white transition hover:bg-pitch-800 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            {refreshing
              ? 'Syncing...'
              : isLiveAws
                ? 'Trigger Lambda Ingest Now'
                : 'Fetch Live Open-Meteo Forecast'}
          </button>
        </div>

        {/* Service Pipeline */}
        <div className="mt-5 space-y-2.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            AWS Serverless Flow
          </div>
          {nodes.map((node, i) => {
            const Icon = node.icon;
            return (
              <div key={node.name}>
                <div className="rounded-2xl border border-slate-200/90 bg-white p-3.5">
                  <div className="flex items-start gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-pitch-50 text-pitch-900">
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-ink">{node.name}</span>
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-slate-600">
                          {node.badge}
                        </span>
                      </div>
                      <div className="font-mono text-[10.5px] text-pitch-800">
                        {node.role}
                      </div>
                      <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                        {node.desc}
                      </p>
                    </div>
                  </div>
                </div>
                {i < nodes.length - 1 && (
                  <div className="flex justify-center py-0.5 text-slate-300">
                    <ArrowRight className="h-3.5 w-3.5 rotate-90" />
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Scoring Math Summary */}
        <div className="mt-5 rounded-2xl border border-pitch-700/20 bg-pitch-50/50 p-4">
          <div className="flex items-center gap-2 text-xs font-bold text-pitch-950">
            <Sigma className="h-4 w-4" />
            Core Scoring Formula
          </div>
          <div className="mt-2 space-y-1.5 font-mono text-[10.5px] leading-relaxed text-pitch-900">
            <div>w_dist = 1 / (1 + (d / 4.5 km)^1.5)</div>
            <div>w_time = exp(−ln(2) · age / 90 min)</div>
            <div>x_adj  = x_obs + α · (f(t) − f(t_obs))</div>
            <div>score  = μ_posterior + λ · R_90%</div>
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-slate-600">
            Stale morning readings are shifted along the winter diurnal curve (not copied blindly), shrunk toward the regional prior, and penalized by spatial + temporal uncertainty before ranking grounds.
          </p>
        </div>
      </div>
    </div>
  );
}
