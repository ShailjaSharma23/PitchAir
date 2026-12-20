/**
 * Clear Air Window — Spatio-Temporal Confidence-Weighted Scoring Engine
 *
 * Solves the core problem:
 * How do you fairly compare Cricket Ground A (monitoring station 0.4 km away,
 * reported 9 minutes ago) against Ground B (only a distant station 11.4 km away,
 * reported 4+ hours ago) during rapidly shifting winter smog?
 *
 * Pure ES module with zero external dependencies — runs identically inside
 * AWS Lambda (Node.js 20) and in the React browser UI for instant simulation.
 */

export const MODEL_PARAMS = {
  // Spatial decay: w_dist = 1 / (1 + (d / distanceScaleKm) ^ distancePower)
  distanceScaleKm: 4.5,
  distancePower: 1.5,

  // Temporal decay: exponential half-life in minutes during winter smog
  temporalHalfLifeMin: 90,

  // Bayesian shrinkage weight given to the regional forecast model prior
  priorWeight: 0.35,

  // Sensor reliability multipliers
  gradeWeights: {
    regulatory: 1.0,   // CPCB / CAAQMS / EPA reference-grade
    community: 0.78,   // Calibrated low-cost optical sensor (e.g. PurpleAir)
    regional: 0.45,    // Fallback grid / interpolated model
  },

  // Risk tolerance UCB multipliers applied to sigma (uncertainty radius)
  riskLambda: {
    cautious: 0.85,    // Protects squad against plausible worst-case smog spike
    balanced: 0.40,    // Fair tradeoff between raw air quality & sensor trust
    naive: 0.0,        // Ignores uncertainty completely (shows what naive apps do)
  },

  // Practice decision thresholds (PM2.5 µg/m³ — tailored for high-exertion outdoor cricket)
  thresholds: {
    playableMax: 90,
    cautionMax: 150,
    highRiskMax: 220,
    minVerifiedConfidence: 42,
  },
};

export function toRadians(deg) {
  return (deg * Math.PI) / 180;
}

/**
 * Great-circle Haversine distance in kilometers.
 */
export function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRadians(lat1)) *
      Math.cos(toRadians(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((R * c).toFixed(2));
}

/**
 * Spatial reliability weight in (0, 1].
 * Slow inverse-distance power decay keeps distant stations weakly informative
 * instead of collapsing abruptly to zero.
 */
export function distanceWeight(distanceKm) {
  const d = Math.max(0, Number(distanceKm) || 0);
  const { distanceScaleKm, distancePower } = MODEL_PARAMS;
  return 1 / (1 + Math.pow(d / distanceScaleKm, distancePower));
}

/**
 * Temporal freshness weight in (0, 1].
 * Half-life of 90 min reflects rapid winter boundary-layer transitions.
 */
export function freshnessWeight(ageMinutes) {
  const age = Math.max(0, Number(ageMinutes) || 0);
  return Math.exp((-Math.LN2 * age) / MODEL_PARAMS.temporalHalfLifeMin);
}

/**
 * Returns true if the target hour sits inside typical North-Indian winter
 * temperature-inversion volatility windows (early morning or dusk).
 */
export function isInversionVolatilityHour(hourOfDay) {
  const h = ((hourOfDay % 24) + 24) % 24;
  return (h >= 5.5 && h <= 9.5) || (h >= 17 && h <= 20.5);
}

/**
 * Linearly interpolate the regional hourly forecast PM2.5 at a given Date or hour float.
 */
export function getForecastAtHour(hourlyForecast, targetHourFloat) {
  if (!Array.isArray(hourlyForecast) || hourlyForecast.length === 0) {
    return 145;
  }
  const normalized = ((targetHourFloat % 24) + 24) % 24;
  const h0 = Math.floor(normalized);
  const h1 = (h0 + 1) % 24;
  const frac = normalized - h0;

  const p0 = hourlyForecast.find((p) => p.hour === h0) ?? hourlyForecast[0];
  const p1 = hourlyForecast.find((p) => p.hour === h1) ?? p0;

  return p0.pm25 + (p1.pm25 - p0.pm25) * frac;
}

/**
 * Convert PM2.5 (µg/m³) to approximate Indian CPCB / NAQI sub-index for display.
 * Breakpoints: 0-30 (0-50), 31-60 (51-100), 61-90 (101-200),
 * 91-120 (201-300), 121-250 (301-400), >250 (401-500).
 */
export function pm25ToIndiaAqi(pm25) {
  const c = Math.max(0, Number(pm25) || 0);
  if (c <= 30) return Math.round((c / 30) * 50);
  if (c <= 60) return Math.round(50 + ((c - 30) / 30) * 50);
  if (c <= 90) return Math.round(100 + ((c - 60) / 30) * 100);
  if (c <= 120) return Math.round(200 + ((c - 90) / 30) * 100);
  if (c <= 250) return Math.round(300 + ((c - 120) / 130) * 100);
  return Math.min(500, Math.round(400 + ((c - 250) / 130) * 100));
}

export function getFreshnessTier(ageMinutes) {
  if (ageMinutes <= 25) return { id: 'live', label: 'Live', color: 'emerald' };
  if (ageMinutes <= 75) return { id: 'recent', label: 'Recent', color: 'teal' };
  if (ageMinutes <= 180) return { id: 'aging', label: 'Aging', color: 'amber' };
  return { id: 'stale', label: 'Stale', color: 'slate' };
}

export function formatRelativeAge(ageMinutes) {
  const mins = Math.max(0, Math.round(ageMinutes));
  if (mins < 2) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  if (rem === 0) return `${hrs}h ago`;
  return `${hrs}h ${rem}m ago`;
}

export function formatHourLabel(hourFloat) {
  const hTotal = Math.round(hourFloat * 60);
  const h24 = ((Math.floor(hTotal / 60) % 24) + 24) % 24;
  const m = ((hTotal % 60) + 60) % 60;
  const period = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

export function formatClockFromIso(isoString, timeZone = 'Asia/Kolkata') {
  if (!isoString) return 'Unknown';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return 'Unknown';
  try {
    return new Intl.DateTimeFormat('en-IN', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
      timeZone,
    }).format(d);
  } catch {
    const h = d.getHours();
    const m = String(d.getMinutes()).padStart(2, '0');
    const period = h >= 12 ? 'PM' : 'AM';
    return `${h % 12 === 0 ? 12 : h % 12}:${m} ${period}`;
  }
}

function getDecisionVerdict(meanPm25, upperPm25, confidence) {
  const { playableMax, cautionMax, minVerifiedConfidence } = MODEL_PARAMS.thresholds;

  if (confidence < minVerifiedConfidence) {
    return {
      code: 'UNVERIFIED',
      label: 'Unverified — Check On-Site',
      advice:
        'Station coverage is too distant or stale to move the full squad blindly. Bring a handheld monitor or re-check before heading out.',
      tone: 'slate',
    };
  }

  if (upperPm25 <= playableMax + 15 && meanPm25 <= playableMax) {
    return {
      code: 'PLAYABLE',
      label: 'Clear Window',
      advice:
        'Full practice is safe for most players. Keep hydration high and run normal warm-up and bowling loads.',
      tone: 'emerald',
    };
  }

  if (meanPm25 <= cautionMax && upperPm25 <= cautionMax + 40) {
    return {
      code: 'CAUTION',
      label: 'Play with Caution',
      advice:
        'Moderate-to-poor winter haze. Shorten high-intensity sprint blocks and rotate bowlers; players with asthma should keep inhalers handy.',
      tone: 'amber',
    };
  }

  return {
    code: 'HIGH_RISK',
    label: 'High Smog Risk',
    advice:
      'Shift practice to a later afternoon window or switch to indoor nets / low-intensity tactical drills.',
    tone: 'rose',
  };
}

/**
 * Evaluate a single cricket ground at a specific reference evaluation time
 * and target practice hour.
 *
 * @param {object} ground - { id, name, area, lat, lng, hourlyForecast, ... }
 * @param {Array} stations - [{ id, name, lat, lng, pm25, pm10, reportedAt, reportedHour, grade, provider, distanceKm? }]
 * @param {object} options
 *   - referenceTimeMs: epoch ms representing "now"
 *   - targetHourFloat: target practice start hour (0..24), defaults to current hour
 *   - riskMode: 'cautious' | 'balanced' | 'naive'
 */
export function evaluateGround(ground, stations = [], options = {}) {
  const refMs = options.referenceTimeMs ?? Date.now();
  const refDate = new Date(refMs);
  const currentHourFloat =
    options.currentHourFloat ?? refDate.getHours() + refDate.getMinutes() / 60;
  const targetHourFloat = options.targetHourFloat ?? currentHourFloat;
  const riskMode = MODEL_PARAMS.riskLambda[options.riskMode] !== undefined
    ? options.riskMode
    : 'balanced';
  const riskLambda = MODEL_PARAMS.riskLambda[riskMode];

  const hourly = ground.hourlyForecast || [];
  const forecastNow = getForecastAtHour(hourly, currentHourFloat);
  const forecastAtTarget = getForecastAtHour(hourly, targetHourFloat);
  const targetForecastDelta = forecastAtTarget - forecastNow;

  // How far into the future (in minutes) the selected practice window is from "now"
  let leadMinutes = (targetHourFloat - currentHourFloat) * 60;
  if (leadMinutes < -30) {
    // Wrap to next day if user scrubs to an earlier morning hour
    leadMinutes += 24 * 60;
  }
  leadMinutes = Math.max(0, leadMinutes);

  const inversionPenalty = isInversionVolatilityHour(targetHourFloat) ? 1.18 : 1.0;

  // Score every contributing station with spatial + temporal + diurnal drift logic
  const evaluatedStations = stations
    .map((station) => {
      const distKm =
        typeof station.distanceKm === 'number'
          ? station.distanceKm
          : haversineKm(ground.lat, ground.lng, station.lat, station.lng);

      const reportedMs = station.reportedAt ? new Date(station.reportedAt).getTime() : refMs - 180 * 60000;
      const rawAgeMin = Math.max(0, (refMs - reportedMs) / 60000);
      // Total age projected to target practice window
      const projectedAgeMin = rawAgeMin + leadMinutes;

      const gradeKey = station.grade || 'regulatory';
      const qGrade = MODEL_PARAMS.gradeWeights[gradeKey] ?? 0.85;
      const wDist = distanceWeight(distKm);
      const wTime = freshnessWeight(rawAgeMin);
      const wTimeAtTarget = freshnessWeight(projectedAgeMin);
      const combinedWeight = wDist * wTime * qGrade;
      const targetCombinedWeight = wDist * wTimeAtTarget * qGrade;

      // Determine the regional forecast value when this station last reported
      const hoursBack = rawAgeMin / 60;
      const obsHourFloat = ((currentHourFloat - hoursBack) % 24 + 24) % 24;
      const forecastAtObs = getForecastAtHour(hourly, obsHourFloat);

      // Diurnal drift compensation:
      // Shifts the stale reading along the regional diurnal curve instead of
      // naively treating a 5 AM reading as valid at noon.
      // Damped by alpha so very distant stations don't over-amplify model error.
      const driftAlpha = Math.min(0.92, 0.35 + 0.57 * wDist);
      const driftShift = driftAlpha * (forecastAtTarget - forecastAtObs);
      const adjustedPm25 = Math.max(12, Math.round(station.pm25 + driftShift));

      return {
        ...station,
        distanceKm: Number(distKm.toFixed(2)),
        ageMinutes: Math.round(rawAgeMin),
        projectedAgeMinutes: Math.round(projectedAgeMin),
        relativeAge: formatRelativeAge(rawAgeMin),
        freshness: getFreshnessTier(rawAgeMin),
        gradeWeight: qGrade,
        wDist: Number(wDist.toFixed(3)),
        wTime: Number(wTime.toFixed(3)),
        wTimeAtTarget: Number(wTimeAtTarget.toFixed(3)),
        weight: Number(combinedWeight.toFixed(3)),
        targetWeight: Number(targetCombinedWeight.toFixed(3)),
        rawPm25: Math.round(station.pm25),
        driftShift: Math.round(driftShift),
        adjustedPm25,
        forecastAtObs: Math.round(forecastAtObs),
        obsHourFloat,
      };
    })
    .sort((a, b) => b.weight - a.weight);

  // Nearest physical station & freshest station (may differ!)
  const nearestStation =
    evaluatedStations.length > 0
      ? [...evaluatedStations].sort((a, b) => a.distanceKm - b.distanceKm)[0]
      : null;

  const freshestStation =
    evaluatedStations.length > 0
      ? [...evaluatedStations].sort((a, b) => a.ageMinutes - b.ageMinutes)[0]
      : null;

  // Bayesian fusion between weighted drift-adjusted stations and regional prior
  const priorW = MODEL_PARAMS.priorWeight;
  const totalStationWeightNow = evaluatedStations.reduce((sum, s) => sum + s.weight, 0);
  const totalStationWeightTarget = evaluatedStations.reduce(
    (sum, s) => sum + s.targetWeight,
    0
  );

  let posteriorMean;
  if (totalStationWeightTarget > 0) {
    const weightedSum = evaluatedStations.reduce(
      (sum, s) => sum + s.targetWeight * s.adjustedPm25,
      0
    );
    posteriorMean = (priorW * forecastAtTarget + weightedSum) / (priorW + totalStationWeightTarget);
  } else {
    posteriorMean = forecastAtTarget;
  }

  // Normalized contribution shares (for transparent breakdown UI)
  const denom = priorW + totalStationWeightTarget;
  const priorShare = Number(((priorW / denom) * 100).toFixed(1));
  const stationsWithShare = evaluatedStations.map((s) => ({
    ...s,
    contributionPct: Number(((s.targetWeight / denom) * 100).toFixed(1)),
  }));

  // Effective distance & effective age (weight-averaged across stations)
  const effDistKm =
    totalStationWeightNow > 0
      ? evaluatedStations.reduce((sum, s) => sum + s.weight * s.distanceKm, 0) /
        totalStationWeightNow
      : 18;

  const effAgeMin =
    totalStationWeightNow > 0
      ? evaluatedStations.reduce((sum, s) => sum + s.weight * s.ageMinutes, 0) /
        totalStationWeightNow
      : 360;

  // Weighted disagreement between stations (captures hyperlocal plumes!)
  let disagreementSigma = 0;
  if (evaluatedStations.length >= 2 && totalStationWeightTarget > 0) {
    const meanStations =
      evaluatedStations.reduce((sum, s) => sum + s.targetWeight * s.adjustedPm25, 0) /
      totalStationWeightTarget;
    const variance =
      evaluatedStations.reduce(
        (sum, s) => sum + s.targetWeight * Math.pow(s.adjustedPm25 - meanStations, 2),
        0
      ) / totalStationWeightTarget;
    disagreementSigma = Math.sqrt(variance) * 0.65;
  }

  // Combine 4 transparent uncertainty components into total 1-sigma (µg/m³)
  const spatialSigma = 4 + 3.1 * effDistKm;
  const temporalSigma = 2.5 + 8.5 * (effAgeMin / 60);
  const leadSigma = 5.5 * Math.sqrt(leadMinutes / 180);
  const rawSigma = Math.sqrt(
    spatialSigma * spatialSigma +
      temporalSigma * temporalSigma +
      leadSigma * leadSigma +
      disagreementSigma * disagreementSigma
  );
  const sigmaPm25 = Number((rawSigma * inversionPenalty).toFixed(1));

  // 90% plausible interval (roughly +/- 1.45 sigma, asymmetric floor at 10)
  const rangeRadius = 1.45 * sigmaPm25;
  const meanRounded = Math.round(posteriorMean);
  const lowPm25 = Math.max(10, Math.round(posteriorMean - rangeRadius * 0.85));
  const highPm25 = Math.round(posteriorMean + rangeRadius * 1.15);

  // Confidence score (0..100%)
  let confidence = Math.round(100 * (1 - Math.exp(-1.12 * totalStationWeightNow)));
  if (!nearestStation || nearestStation.distanceKm > 10) {
    confidence = Math.min(confidence, 48);
  }
  if (!freshestStation || freshestStation.ageMinutes > 180) {
    confidence = Math.min(confidence, 41);
  }
  if (leadMinutes > 360) {
    confidence = Math.min(confidence, Math.max(30, Math.round(confidence * 0.86)));
  }
  confidence = Math.max(8, Math.min(97, confidence));

  // Confidence-adjusted comparison score (lower is better!)
  const riskAdjustedScore = Math.round(posteriorMean + riskLambda * rangeRadius);

  // Raw naive value: what a naive app shows (just the nearest station's raw reading)
  const naiveRawPm25 = nearestStation ? nearestStation.rawPm25 : Math.round(forecastNow);

  const verdict = getDecisionVerdict(meanRounded, highPm25, confidence);

  // Generate human-readable explanation flags for the captain
  const flags = [];
  if (nearestStation && nearestStation.distanceKm <= 1.2 && nearestStation.ageMinutes <= 25) {
    flags.push({ type: 'good', text: `On-site fresh monitor (${nearestStation.distanceKm} km, ${nearestStation.relativeAge})` });
  }
  if (nearestStation && nearestStation.distanceKm > 6) {
    flags.push({ type: 'warn', text: `Nearest station is ${nearestStation.distanceKm} km away — hyperlocal smoke may differ` });
  }
  if (nearestStation && nearestStation.ageMinutes > 120) {
    flags.push({ type: 'warn', text: `Nearest station last reported ${nearestStation.relativeAge} (drift-adjusted)` });
  }
  if (nearestStation && freshestStation && nearestStation.id !== freshestStation.id && nearestStation.ageMinutes > 90) {
    flags.push({ type: 'info', text: `Nearby sensor is stale; leaning on fresher ${freshestStation.distanceKm} km feed` });
  }
  if (isInversionVolatilityHour(targetHourFloat)) {
    flags.push({ type: 'info', text: 'Winter inversion transition hour — extra volatility buffer added' });
  }

  return {
    ground: {
      ...ground,
      hourlyForecast: undefined, // keep card payload compact; expose separately on detail
    },
    hourlyForecast: hourly,
    targetHourFloat,
    targetLabel: formatHourLabel(targetHourFloat),
    leadMinutes: Math.round(leadMinutes),
    riskMode,
    metrics: {
      naiveRawPm25,
      forecastPriorPm25: Math.round(forecastAtTarget),
      targetForecastDelta: Math.round(targetForecastDelta),
      estimatedPm25: meanRounded,
      indiaAqi: pm25ToIndiaAqi(meanRounded),
      lowPm25,
      highPm25,
      sigmaPm25,
      uncertaintySpan: highPm25 - lowPm25,
      riskAdjustedScore,
      confidence,
      priorSharePct: priorShare,
      totalStationWeight: Number(totalStationWeightNow.toFixed(2)),
      effectiveDistanceKm: Number(effDistKm.toFixed(1)),
      effectiveAgeMinutes: Math.round(effAgeMin),
      uncertaintyBreakdown: {
        spatial: Number(spatialSigma.toFixed(1)),
        temporal: Number(temporalSigma.toFixed(1)),
        forecastLead: Number(leadSigma.toFixed(1)),
        disagreement: Number(disagreementSigma.toFixed(1)),
        inversionMultiplier: inversionPenalty,
      },
    },
    verdict,
    nearestStation,
    freshestStation,
    stations: stationsWithShare,
    flags,
  };
}

/**
 * Rank all grounds for a specific practice window AND find the single best
 * (ground, timeSlot) pair across the upcoming hours.
 */
export function compareGrounds(groundsWithStations, options = {}) {
  const riskMode = options.riskMode ?? 'balanced';
  const durationMinutes = options.durationMinutes ?? 90;
  const refMs = options.referenceTimeMs ?? Date.now();
  const refDate = new Date(refMs);
  const currentHourFloat =
    options.currentHourFloat ?? refDate.getHours() + refDate.getMinutes() / 60;
  const targetHourFloat = options.targetHourFloat ?? currentHourFloat;

  const evaluated = groundsWithStations.map(({ ground, stations }) =>
    evaluateGround(ground, stations, {
      referenceTimeMs: refMs,
      currentHourFloat,
      targetHourFloat,
      riskMode,
    })
  );

  // Sort by risk-adjusted score (lowest = cleanest safe choice)
  const ranked = [...evaluated].sort((a, b) => {
    if (riskMode === 'naive') {
      return a.metrics.naiveRawPm25 - b.metrics.naiveRawPm25;
    }
    return a.metrics.riskAdjustedScore - b.metrics.riskAdjustedScore;
  });

  // Also compute what a naive raw-reading leaderboard would pick
  const naivePick = [...evaluated].sort(
    (a, b) => a.metrics.naiveRawPm25 - b.metrics.naiveRawPm25
  )[0];
  const smartPick = [...evaluated].sort(
    (a, b) => a.metrics.riskAdjustedScore - b.metrics.riskAdjustedScore
  )[0];

  const naiveTrapActive =
    naivePick && smartPick && naivePick.ground.id !== smartPick.ground.id;

  // Sweep candidate daylight/floodlight practice windows over the next 24h
  const slotHours = [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20];
  let bestWindow = null;

  for (const item of groundsWithStations) {
    const canHostEvening = Boolean(item.ground.floodlights);
    for (const h of slotHours) {
      if (h >= 18 && !canHostEvening) continue;
      // Evaluate midpoint of the practice session
      const midHour = h + durationMinutes / 120;
      const result = evaluateGround(item.ground, item.stations, {
        referenceTimeMs: refMs,
        currentHourFloat,
        targetHourFloat: midHour,
        riskMode: riskMode === 'naive' ? 'balanced' : riskMode,
      });

      const slotRecord = {
        groundId: item.ground.id,
        groundName: item.ground.name,
        area: item.ground.area,
        startHour: h,
        endHour: h + durationMinutes / 60,
        startLabel: formatHourLabel(h),
        endLabel: formatHourLabel(h + durationMinutes / 60),
        estimatedPm25: result.metrics.estimatedPm25,
        lowPm25: result.metrics.lowPm25,
        highPm25: result.metrics.highPm25,
        confidence: result.metrics.confidence,
        riskAdjustedScore: result.metrics.riskAdjustedScore,
        verdict: result.verdict,
        floodlights: canHostEvening,
      };

      if (!bestWindow || slotRecord.riskAdjustedScore < bestWindow.riskAdjustedScore) {
        bestWindow = slotRecord;
      }
    }
  }

  return {
    evaluatedAt: new Date(refMs).toISOString(),
    riskMode,
    targetHourFloat,
    targetLabel: formatHourLabel(targetHourFloat),
    durationMinutes,
    ranked,
    smartPick,
    naivePick,
    naiveTrapActive,
    bestWindow,
    trapSummary: naiveTrapActive
      ? {
          naiveGroundName: naivePick.ground.name,
          naiveGroundId: naivePick.ground.id,
          naiveRawPm25: naivePick.metrics.naiveRawPm25,
          naiveDistanceKm: naivePick.nearestStation?.distanceKm ?? null,
          naiveAgeLabel: naivePick.nearestStation?.relativeAge ?? 'unknown',
          naiveHighPm25: naivePick.metrics.highPm25,
          smartGroundName: smartPick.ground.name,
          smartGroundId: smartPick.ground.id,
          smartEstimatedPm25: smartPick.metrics.estimatedPm25,
          smartHighPm25: smartPick.metrics.highPm25,
          smartConfidence: smartPick.metrics.confidence,
        }
      : null,
  };
}

/**
 * Generate a full 24-hour curve for one ground so the captain can visually
 * pick the cleanest time window with shaded uncertainty ribbons.
 */
export function buildHourlyCurve(ground, stations, options = {}) {
  const refMs = options.referenceTimeMs ?? Date.now();
  const refDate = new Date(refMs);
  const currentHourFloat =
    options.currentHourFloat ?? refDate.getHours() + refDate.getMinutes() / 60;
  const riskMode = options.riskMode ?? 'balanced';

  const hours = [];
  for (let h = 0; h < 24; h += 1) {
    const ev = evaluateGround(ground, stations, {
      referenceTimeMs: refMs,
      currentHourFloat,
      targetHourFloat: h,
      riskMode,
    });
    const forecastPt = (ground.hourlyForecast || []).find((p) => p.hour === h);
    hours.push({
      hour: h,
      label: formatHourLabel(h),
      shortLabel: h === 0 ? '12a' : h < 12 ? `${h}a` : h === 12 ? '12p' : `${h - 12}p`,
      estimatedPm25: ev.metrics.estimatedPm25,
      forecastPm25: forecastPt ? Math.round(forecastPt.pm25) : ev.metrics.forecastPriorPm25,
      lowPm25: ev.metrics.lowPm25,
      highPm25: ev.metrics.highPm25,
      confidence: ev.metrics.confidence,
      riskAdjustedScore: ev.metrics.riskAdjustedScore,
      windKmh: forecastPt?.windKmh ?? 6,
      inversion: isInversionVolatilityHour(h),
      verdictCode: ev.verdict.code,
    });
  }
  return hours;
}
