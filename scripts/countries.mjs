// Which countries are split into playable provinces, and how the others are
// grouped and named on the map.
//
// Borders come from Natural Earth (modern borders). They are an approximation
// of the 1919–1923 situation: names below use the states of that time.
// Natural Earth country names are on the right.

/** Countries whose land is divided into playable provinces. */
export const PLAYABLE_COUNTRIES = [
  'Turkey',
  'Greece',
  'Cyprus',
  'N. Cyprus',
  'Cyprus U.N. Buffer Zone',
  'Dhekelia',
  'Akrotiri',
  'Syria',
  'Lebanon',
  'Iraq',
  'Armenia',
  'Georgia',
  'Azerbaijan',
  'Israel',
  'Palestine',
  'Jordan',
];

/** Outside (non-playable) areas: map label → Natural Earth countries it covers. */
export const NEUTRAL_REGIONS = {
  'İran': ['Iran'],
  'Bulgaristan': ['Bulgaria'],
  'Romanya': ['Romania', 'Moldova'],
  'Sırp-Hırvat-Sloven Krallığı': ['Serbia', 'Kosovo', 'Montenegro', 'Macedonia', 'Bosnia and Herz.', 'Croatia', 'Slovenia'],
  'Arnavutluk': ['Albania'],
  'Sovyet Rusya': ['Russia', 'Ukraine', 'Kazakhstan', 'Turkmenistan'],
  'İtalya': ['Italy'],
  'Macaristan': ['Hungary'],
  'Avusturya': ['Austria'],
  'Çekoslovakya': ['Slovakia'],
  'Mısır': ['Egypt'],
  'Arabistan': ['Saudi Arabia'],
  'Kuveyt': ['Kuwait'],
  'Libya': ['Libya'],
};

/**
 * Hand-tuned name placement for outside areas.
 *   box:       only this part of the country (lon/lat) is used to fit the name;
 *              by default it is the visible map area plus a small margin.
 *   sizeScale: multiply the fitted font size.
 */
export const LABEL_OPTIONS = {
  'Romanya': { box: { latMax: 46.6 } },
  'Sırp-Hırvat-Sloven Krallığı': { box: { lonMin: 17.2, latMax: 46.3 }, sizeScale: 1.3 },
  'Sovyet Rusya': { box: { latMin: 43.2, latMax: 46.6 } },
  'İran': { box: { latMax: 37.8 } },
  'Libya': { box: { latMax: 30.8 } },
  'Mısır': { box: { latMax: 30.6 } },
  'Arabistan': { box: { latMax: 30.5 } },
};

/**
 * Countries whose real (today's) province borders shape the game provinces,
 * by Natural Earth admin-1 country code (adm0_a3). Data: data/ne_10m_admin_1.geojson.
 */
export const REAL_PROVINCE_COUNTRIES = [
  'TUR', 'GRC', 'CYP', 'CYN', 'SYR', 'LBN', 'IRQ', 'ARM', 'GEO', 'AZE', 'ISR', 'PSX', 'JOR',
];
