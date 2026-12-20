/**
 * Standalone verification suite for the Clear Air Window scoring engine.
 * Run with: node backend/src/test-scoring.mjs
 */

import assert from 'node:assert/strict';
import {
  haversineKm,
  distanceWeight,
  freshnessWeight,
  evaluateGround,
  compareGrounds,
  buildHourlyCurve,
} from './scoring.mjs';
import { buildSeedSnapshot, buildDiurnalForecast } from './seedData.mjs';

const refMs = Date.parse('2026-12-20T09:30:00+05:30');
const snapshot = buildSeedSnapshot(refMs);

// 1. Haversine sanity check (IIT Delhi -> Noida Sec-62 is ~19 km)
const dist = haversineKm(28.545, 77.1926, 28.6279, 77.3649);
assert.ok(dist > 17 && dist < 21, `Expected ~19 km, got ${dist}`);

// 2. Monotonic decay checks
assert.ok(distanceWeight(0.4) > distanceWeight(5) && distanceWeight(5) > distanceWeight(12));
assert.ok(freshnessWeight(10) > freshnessWeight(90) && freshnessWeight(90) > freshnessWeight(240));

// 3. Naive trap verification: Noida has lower raw reading (108) than IITD (126),
//    but is 11.4 km away and 4h 18m stale, so Cautious/Balanced mode must prefer IITD!
const cmp = compareGrounds(snapshot, {
  referenceTimeMs: refMs,
  currentHourFloat: 9.5,
  targetHourFloat: 9.5,
  riskMode: 'balanced',
});

assert.equal(cmp.naivePick.ground.id, 'noida-sec62-nets', 'Naive pick should fall for stale low Noida reading');
assert.notEqual(cmp.smartPick.ground.id, 'noida-sec62-nets', 'Smart pick should reject stale distant Noida reading');
assert.equal(cmp.naiveTrapActive, true, 'Naive trap flag must be true');

const iitd = cmp.ranked.find((r) => r.ground.id === 'iit-delhi-oval');
const noida = cmp.ranked.find((r) => r.ground.id === 'noida-sec62-nets');
assert.ok(
  iitd.metrics.confidence > noida.metrics.confidence + 30,
  `IITD confidence (${iitd.metrics.confidence}) should far exceed Noida (${noida.metrics.confidence})`
);
assert.ok(
  noida.metrics.uncertaintySpan > iitd.metrics.uncertaintySpan * 2,
  `Noida uncertainty band (${noida.metrics.uncertaintySpan}) should be >2x wider than IITD (${iitd.metrics.uncertaintySpan})`
);

// 4. Empty station fallback -> low confidence & UNVERIFIED verdict
const bareGround = {
  id: 'unmonitored',
  name: 'Outer Paddock',
  area: 'Far Edge',
  lat: 28.4,
  lng: 77.5,
  hourlyForecast: buildDiurnalForecast(120),
};
const bareEval = evaluateGround(bareGround, [], {
  referenceTimeMs: refMs,
  currentHourFloat: 13,
  targetHourFloat: 13,
  riskMode: 'balanced',
});
assert.equal(bareEval.verdict.code, 'UNVERIFIED');
assert.ok(bareEval.metrics.confidence <= 20);

// 5. Diurnal drift compensation check: a 5:30 AM reading evaluated at 1:30 PM
//    should shift DOWN significantly as the morning inversion breaks up.
const driftGround = {
  id: 'drift-test',
  name: 'Drift Test Oval',
  area: 'Test',
  lat: 28.55,
  lng: 77.2,
  hourlyForecast: buildDiurnalForecast(120, 1.0),
};
const morningObs = {
  id: 'st-old',
  name: 'Morning Sensor',
  grade: 'regulatory',
  distanceKm: 1.0,
  pm25: 210,
  reportedAt: new Date(refMs - 4 * 3600000).toISOString(),
};
const driftEval = evaluateGround(driftGround, [morningObs], {
  referenceTimeMs: refMs,
  currentHourFloat: 9.5,
  targetHourFloat: 13.5,
  riskMode: 'balanced',
});
assert.ok(
  driftEval.stations[0].adjustedPm25 < 170,
  `Expected morning reading to drift down toward midday, got ${driftEval.stations[0].adjustedPm25}`
);

// 6. Hourly curve has 24 entries and best window is valid
const curve = buildHourlyCurve(snapshot[0].ground, snapshot[0].stations, {
  referenceTimeMs: refMs,
  currentHourFloat: 9.5,
});
assert.equal(curve.length, 24);
assert.ok(cmp.bestWindow && cmp.bestWindow.groundId);

console.log('ALL CLEAR AIR WINDOW SCORING TESTS PASSED');
console.log(
  JSON.stringify(
    {
      naivePick: cmp.naivePick.ground.name,
      smartPick: cmp.smartPick.ground.name,
      iitdConfidence: iitd.metrics.confidence,
      noidaConfidence: noida.metrics.confidence,
      bestWindow: `${cmp.bestWindow.groundName} @ ${cmp.bestWindow.startLabel}`,
    },
    null,
    2
  )
);
