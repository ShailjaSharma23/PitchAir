/**
 * Seed campus cricket grounds (Delhi-NCR winter smog corridor) and realistic
 * station profiles that deliberately showcase asymmetric sensor coverage:
 *
 * - IIT Delhi Main Oval:    Station next door (0.4 km, 8 min ago) -> HIGH confidence
 * - Noida Sec-62 Nets:      Only a distant reading (11.4 km, 4h 18m ago) showing
 *                           a deceptively LOWER raw number -> CLASSIC NAIVE TRAP!
 * - North Campus DU Ground: Nearby sensor went offline (3h 15m ago) + fresher 3.8 km backup
 * - Dwarka Sec-11 Turf:     Two moderate-distance sensors that disagree slightly
 * - Aravalli Ridge Pitch:   Sparse outer-campus station (7.6 km, 55m ago), cleaner afternoon air
 */

/**
 * Generates a realistic 24-hour North-Indian winter smog diurnal PM2.5 curve.
 * Deep morning inversion spike (6-9 AM), midday convective breakup (1-4 PM),
 * and evening radiative cooling rebound (7-10 PM).
 */
export function buildDiurnalForecast(baseMiddayPm25, amplitude = 1.0, windBase = 5.5) {
  const multipliers = [
    1.36, 1.42, 1.48, 1.54, 1.62, 1.72, // 00-05
    1.80, 1.76, 1.58, 1.32, 1.12, 0.96, // 06-11
    0.84, 0.78, 0.75, 0.80, 0.92, 1.12, // 12-17
    1.34, 1.46, 1.48, 1.44, 1.40, 1.36, // 18-23
  ];
  const windCurve = [
    3.2, 2.9, 2.6, 2.4, 2.5, 2.8,
    3.1, 4.0, 5.8, 7.6, 9.2, 10.6,
    11.5, 11.8, 11.2, 9.8, 7.4, 5.2,
    4.1, 3.6, 3.4, 3.3, 3.1, 3.0,
  ];

  return multipliers.map((m, hour) => ({
    hour,
    pm25: Math.max(38, Math.round(baseMiddayPm25 * (1 + (m - 1) * amplitude))),
    windKmh: Number((windCurve[hour] * (windBase / 5.5)).toFixed(1)),
  }));
}

export const SEED_GROUNDS = [
  {
    id: 'iit-delhi-oval',
    name: 'IIT Delhi Main Oval',
    area: 'Hauz Khas, South Delhi',
    lat: 28.5450,
    lng: 77.1926,
    surface: 'Natural Turf',
    floodlights: true,
    netsCount: 6,
    baseMiddayPm25: 118,
    diurnalAmp: 0.92,
    windBase: 5.8,
    coverageNote: 'Reference CAAQMS station right outside the sports complex gate.',
  },
  {
    id: 'noida-sec62-nets',
    name: 'Noida Sec-62 Nets',
    area: 'Sector 62, Noida',
    lat: 28.6279,
    lng: 77.3649,
    surface: 'Astro Turf',
    floodlights: false,
    netsCount: 4,
    baseMiddayPm25: 136,
    diurnalAmp: 1.05,
    windBase: 4.9,
    coverageNote: 'Nearest active monitor is 11.4 km away and reports irregularly.',
  },
  {
    id: 'du-north-campus',
    name: 'North Campus DU Ground',
    area: 'Maurice Nagar, North Delhi',
    lat: 28.6863,
    lng: 77.2116,
    surface: 'Natural Turf',
    floodlights: true,
    netsCount: 5,
    baseMiddayPm25: 142,
    diurnalAmp: 1.12,
    windBase: 4.4,
    coverageNote: 'On-campus sensor stalled 3h ago; blending with fresher 3.9 km backup.',
  },
  {
    id: 'dwarka-sec11-turf',
    name: 'Dwarka Sec-11 Turf',
    area: 'Sector 11, Dwarka',
    lat: 28.5892,
    lng: 77.0497,
    surface: 'Matting + Turf',
    floodlights: true,
    netsCount: 4,
    baseMiddayPm25: 124,
    diurnalAmp: 0.88,
    windBase: 6.4,
    coverageNote: 'Two mid-range monitors show slight cross-wind plume disagreement.',
  },
  {
    id: 'aravalli-ridge-pitch',
    name: 'Aravalli Ridge Pitch',
    area: 'Gurugram Foothills',
    lat: 28.4595,
    lng: 77.0726,
    surface: 'Natural Turf',
    floodlights: false,
    netsCount: 3,
    baseMiddayPm25: 102,
    diurnalAmp: 0.78,
    windBase: 7.4,
    coverageNote: 'Lower baseline smog near ridge, but sparse sensor coverage (7.6 km).',
  },
];

/**
 * Create realistic station observations anchored to `referenceTimeMs` so the
 * relative staleness stays crisp whenever a judge opens the app or runs ingest.
 */
export function buildDemoStations(groundId, referenceTimeMs = Date.now()) {
  const minAgo = (m) => new Date(referenceTimeMs - m * 60000).toISOString();

  const catalog = {
    'iit-delhi-oval': [
      {
        id: 'st-iitd-gate',
        name: 'IITD Sports Complex Gate',
        provider: 'CPCB / CAAQMS',
        grade: 'regulatory',
        lat: 28.5472,
        lng: 77.1955,
        distanceKm: 0.37,
        pm25: 126,
        pm10: 214,
        reportedAt: minAgo(8),
      },
      {
        id: 'st-rkp-sec4',
        name: 'R.K. Puram Sector 4',
        provider: 'DPCC',
        grade: 'regulatory',
        lat: 28.5632,
        lng: 77.1869,
        distanceKm: 2.1,
        pm25: 134,
        pm10: 229,
        reportedAt: minAgo(19),
      },
      {
        id: 'st-hauz-khas-opt',
        name: 'Hauz Khas Enclave Node',
        provider: 'Campus Low-Cost',
        grade: 'community',
        lat: 28.5418,
        lng: 77.2041,
        distanceKm: 1.18,
        pm25: 121,
        pm10: 198,
        reportedAt: minAgo(14),
      },
    ],
    'noida-sec62-nets': [
      {
        id: 'st-noida-sec125',
        name: 'Noida Sec-125 Regional',
        provider: 'UPPCB',
        grade: 'regulatory',
        lat: 28.5447,
        lng: 77.3231,
        distanceKm: 11.4,
        // Intentionally LOWER raw number from >4h ago to illustrate the Naive Trap!
        pm25: 108,
        pm10: 192,
        reportedAt: minAgo(258), // 4h 18m ago!
      },
    ],
    'du-north-campus': [
      {
        id: 'st-du-library',
        name: 'DU Arts Faculty Roof',
        provider: 'Campus Low-Cost',
        grade: 'community',
        lat: 28.6889,
        lng: 77.2099,
        distanceKm: 0.34,
        pm25: 164,
        pm10: 278,
        reportedAt: minAgo(195), // Stalled 3h 15m ago!
      },
      {
        id: 'st-ashok-vihar',
        name: 'Ashok Vihar CAAQMS',
        provider: 'DPCC',
        grade: 'regulatory',
        lat: 28.6954,
        lng: 77.1816,
        distanceKm: 3.1,
        pm25: 152,
        pm10: 256,
        reportedAt: minAgo(24),
      },
    ],
    'dwarka-sec11-turf': [
      {
        id: 'st-dwarka-sec8',
        name: 'Dwarka Sec-8 Metro',
        provider: 'DPCC',
        grade: 'regulatory',
        lat: 28.571,
        lng: 77.0719,
        distanceKm: 2.97,
        pm25: 118,
        pm10: 205,
        reportedAt: minAgo(21),
      },
      {
        id: 'st-najafgarh-road',
        name: 'Najafgarh Corridor East',
        provider: 'Campus Low-Cost',
        grade: 'community',
        lat: 28.6092,
        lng: 77.0185,
        distanceKm: 3.77,
        pm25: 162, // Disagreeing hyperlocal spike!
        pm10: 268,
        reportedAt: minAgo(32),
      },
    ],
    'aravalli-ridge-pitch': [
      {
        id: 'st-ggm-teri',
        name: 'TERI Gram Ridge Station',
        provider: 'HSPCB',
        grade: 'regulatory',
        lat: 28.427,
        lng: 77.1419,
        distanceKm: 7.64,
        pm25: 111,
        pm10: 184,
        reportedAt: minAgo(58),
      },
    ],
  };

  return catalog[groundId] ?? [
    {
      id: `st-regional-${groundId}`,
      name: 'Regional Outer Station',
      provider: 'UPPCB / CPCB',
      grade: 'regional',
      lat: 28.56,
      lng: 77.21,
      distanceKm: 9.2,
      pm25: 132,
      pm10: 218,
      reportedAt: minAgo(140),
    },
  ];
}

export function buildSeedSnapshot(referenceTimeMs = Date.now()) {
  return SEED_GROUNDS.map((g) => ({
    ground: {
      ...g,
      hourlyForecast: buildDiurnalForecast(g.baseMiddayPm25, g.diurnalAmp, g.windBase),
    },
    stations: buildDemoStations(g.id, referenceTimeMs),
  }));
}
