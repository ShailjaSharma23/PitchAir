/**
 * Clear Air Window — Spatio-Temporal Confidence-Weighted Scoring Engine
 * Browser-bundled mirror of backend/src/scoring.mjs so AWS Amplify can build
 * `appRoot: frontend` standalone and interactive sliders run at 60 fps.
 */

export const MODEL_PARAMS = {
  distanceScaleKm: 4.5,
  distancePower: 1.5,
  temporalHalfLifeMin: 90,
  priorWeight: 0.35,
  gradeWeights: {
    regulatory: 1.0,
    community: 0.78,
    regional: 0.45,
  },
  riskLambda: {
    cautious: 0.85,
    balanced: 0.40,
    naive: 0.0,
  },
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

export function distanceWeight(distanceKm) {
  const d = Math.max(0, Number(distanceKm) || 0);
  return 1 / (1 + Math.pow(d / MODEL_PARAMS.distanceScaleKm, MODEL_PARAMS.distancePower));
}

export function freshnessWeight(ageMinutes) {
  const age = Math.max(0, Number(ageMinutes) || 0);
  return Math.exp((-Math.LN2 * age) / MODEL_PARAMS.temporalHalfLifeMin);
}

export function isInversionVolatilityHour(hourOfDay) {
  const h = ((hourOfDay % 24) + 24) % 24;
  return (h >= 5.5 && h <= 9.5) || (h >= 17 && h <= 20.5);
}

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

  let leadMinutes = (targetHourFloat - currentHourFloat) * 60;
  if (leadMinutes < -30) {
    leadMinutes += 24 * 60;
  }
  leadMinutes = Math.max(0, leadMinutes);

  const inversionPenalty = isInversionVolatilityHour(targetHourFloat) ? 1.18 : 1.0;

  const evaluatedStations = stations
    .map((station) => {
      const distKm =
        typeof station.distanceKm === 'number'
          ? station.distanceKm
          : haversineKm(ground.lat, ground.lng, station.lat, station.lng);

      const reportedMs = station.reportedAt
        ? new Date(station.reportedAt).getTime()
        : refMs - 180 * 60000;
      const rawAgeMin = Math.max(0, (refMs - reportedMs) / 60000);
      const projectedAgeMin = rawAgeMin + leadMinutes;

      const gradeKey = station.grade || 'regulatory';
      const qGrade = MODEL_PARAMS.gradeWeights[gradeKey] ?? 0.85;
      const wDist = distanceWeight(distKm);
      const wTime = freshnessWeight(rawAgeMin);
      const wTimeAtTarget = freshnessWeight(projectedAgeMin);
      const combinedWeight = wDist * wTime * qGrade;
      const targetCombinedWeight = wDist * wTimeAtTarget * qGrade;

      const hoursBack = rawAgeMin / 60;
      const obsHourFloat = (((currentHourFloat - hoursBack) % 24) + 24) % 24;
      const forecastAtObs = getForecastAtHour(hourly, obsHourFloat);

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

  const nearestStation =
    evaluatedStations.length > 0
      ? [...evaluatedStations].sort((a, b) => a.distanceKm - b.distanceKm)[0]
      : null;

  const freshestStation =
    evaluatedStations.length > 0
      ? [...evaluatedStations].sort((a, b) => a.ageMinutes - b.ageMinutes)[0]
      : null;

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
    posteriorMean =
      (priorW * forecastAtTarget + weightedSum) / (priorW + totalStationWeightTarget);
  } else {
    posteriorMean = forecastAtTarget;
  }

  const denom = priorW + totalStationWeightTarget;
  const priorShare = Number(((priorW / denom) * 100).toFixed(1));
  const stationsWithShare = evaluatedStations.map((s) => ({
    ...s,
    contributionPct: Number(((s.targetWeight / denom) * 100).toFixed(1)),
  }));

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

  const rangeRadius = 1.45 * sigmaPm25;
  const meanRounded = Math.round(posteriorMean);
  const lowPm25 = Math.max(10, Math.round(posteriorMean - rangeRadius * 0.85));
  const highPm25 = Math.round(posteriorMean + rangeRadius * 1.15);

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

  const riskAdjustedScore = Math.round(posteriorMean + riskLambda * rangeRadius);
  const naiveRawPm25 = nearestStation ? nearestStation.rawPm25 : Math.round(forecastNow);
  const verdict = getDecisionVerdict(meanRounded, highPm25, confidence);

  const flags = [];
  if (nearestStation && nearestStation.distanceKm <= 1.2 && nearestStation.ageMinutes <= 25) {
    flags.push({
      type: 'good',
      text: `On-site fresh monitor (${nearestStation.distanceKm} km, ${nearestStation.relativeAge})`,
    });
  }
  if (nearestStation && nearestStation.distanceKm > 6) {
    flags.push({
      type: 'warn',
      text: `Nearest station is ${nearestStation.distanceKm} km away — hyperlocal smoke may differ`,
    });
  }
  if (nearestStation && nearestStation.ageMinutes > 120) {
    flags.push({
      type: 'warn',
      text: `Nearest station last reported ${nearestStation.relativeAge} (drift-adjusted)`,
    });
  }
  if (
    nearestStation &&
    freshestStation &&
    nearestStation.id !== freshestStation.id &&
    nearestStation.ageMinutes > 90
  ) {
    flags.push({
      type: 'info',
      text: `Nearby sensor is stale; leaning on fresher ${freshestStation.distanceKm} km feed`,
    });
  }
  if (isInversionVolatilityHour(targetHourFloat)) {
    flags.push({
      type: 'info',
      text: 'Winter inversion transition hour — extra volatility buffer added',
    });
  }

  return {
    ground: {
      ...ground,
      hourlyForecast: undefined,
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

  const ranked = [...evaluated].sort((a, b) => {
    if (riskMode === 'naive') {
      return a.metrics.naiveRawPm25 - b.metrics.naiveRawPm25;
    }
    return a.metrics.riskAdjustedScore - b.metrics.riskAdjustedScore;
  });

  const naivePick = [...evaluated].sort(
    (a, b) => a.metrics.naiveRawPm25 - b.metrics.naiveRawPm25
  )[0];
  const smartPick = [...evaluated].sort(
    (a, b) => a.metrics.riskAdjustedScore - b.metrics.riskAdjustedScore
  )[0];

  const naiveTrapActive =
    Boolean(naivePick && smartPick && naivePick.ground.id !== smartPick.ground.id);

  const slotHours = [6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20];
  let bestWindow = null;

  for (const item of groundsWithStations) {
    const canHostEvening = Boolean(item.ground.floodlights);
    for (const h of slotHours) {
      if (h >= 18 && !canHostEvening) continue;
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
