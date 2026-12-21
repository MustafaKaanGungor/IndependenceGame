import type { ProvinceData } from '../map/types';

export interface Faction {
  id: string;
  /** Name printed on the map. */
  name: string;
  /** Map fill colour. */
  color: string;
  /** The player's faction. */
  player?: boolean;
  /** Its name is already printed as an outside country, so no faction name is drawn. */
  noLabel?: boolean;
}

/** Factions on the map. Colours follow old atlas conventions (e.g. British pink). */
export const FACTIONS: Faction[] = [
  { id: 'milli', name: 'Kuvâ-yi Milliye', color: '#d99a7c', player: true },
  { id: 'osmanli', name: 'Osmanlı Hükümeti', color: '#c9ac6e' },
  { id: 'yunan', name: 'Yunanistan', color: '#9dbcd6' },
  { id: 'ingiliz', name: 'İngiltere', color: '#e2b4bb' },
  { id: 'fransiz', name: 'Fransa', color: '#aaa9d6' },
  { id: 'italyan', name: 'İtalya', color: '#9ec79a' },
  { id: 'ermeni', name: 'Ermenistan', color: '#e5c66e' },
  { id: 'gurcu', name: 'Gürcistan', color: '#cdb0d9' },
  { id: 'azeri', name: 'Azerbaycan', color: '#8fc4bc' },
  { id: 'arap', name: 'Arap Hükümeti', color: '#dccf98' },
  // Western Thrace was still Bulgarian in May 1919.
  { id: 'bulgar', name: 'Bulgaristan', color: '#d9d0bd', noLabel: true },
];

/** Starting owner by today's country (Natural Earth code). */
const START_BY_COUNTRY: Record<string, string> = {
  TUR: 'milli',
  GRC: 'yunan',
  CYP: 'ingiliz',
  CYN: 'ingiliz',
  IRQ: 'ingiliz',
  ISR: 'ingiliz',
  PSX: 'ingiliz',
  LBN: 'fransiz',
  SYR: 'arap',
  JOR: 'arap',
  ARM: 'ermeni',
  GEO: 'gurcu',
  AZE: 'azeri',
};

/**
 * Starting owners that differ from the country default: the situation on
 * 19 May 1919, the day Mustafa Kemal landed at Samsun.
 */
const START_OVERRIDES: Record<string, string> = {
  // Istanbul government: the capital and Eastern Thrace (Istanbul itself under Allied occupation).
  istanbul: 'osmanli', catalca: 'osmanli', izmit: 'osmanli',
  edirne: 'osmanli', kirklareli: 'osmanli', tekirdag: 'osmanli', luleburgaz: 'osmanli', kesan: 'osmanli',
  // Western Thrace: Bulgarian until the Treaty of Neuilly (Nov 1919).
  gumulcine: 'bulgar', dedeagac: 'bulgar', iskece: 'bulgar',
  // Greek landing at İzmir, 15 May 1919. Imbros held by Greece since 1912.
  izmir: 'yunan', imroz: 'yunan',
  // Italian landings: Antalya (Mar 1919) and the south-west coast (Apr–May 1919). Dodecanese since 1912.
  antalya: 'italyan', kas: 'italyan', fethiye: 'italyan', marmaris: 'italyan', milas: 'italyan', kusadasi: 'italyan',
  rodos: 'italyan', istankoy: 'italyan',
  // French: Cilicia and the Syrian coast (from Dec 1918).
  adana: 'fransiz', mersin: 'fransiz', kozan: 'fransiz', osmaniye: 'fransiz', iskenderun: 'fransiz', antakya: 'fransiz',
  lazkiye: 'fransiz', tartus: 'fransiz',
  // British: the Dardanelles, Antep–Maraş–Urfa (until handed to France, Nov 1919),
  // Batum (Dec 1918 – Jul 1920) and Deir ez-Zor (until Dec 1919).
  gelibolu: 'ingiliz', canakkale: 'ingiliz',
  antep: 'ingiliz', maras: 'ingiliz', urfa: 'ingiliz', kilis: 'ingiliz', birecik: 'ingiliz',
  batum: 'ingiliz', artvin: 'ingiliz',
  deyrizor: 'ingiliz', 'ebu-kemal': 'ingiliz',
  // Armenia took Kars in April 1919 and claimed Nakhchivan.
  kars: 'ermeni', sarikamis: 'ermeni', kagizman: 'ermeni', nahcivan: 'ermeni',
  // Georgia held Ardahan.
  ardahan: 'gurcu',
};

/** Who owns each province at the start of the game. */
export function startingOwners(provinces: ProvinceData[]): Map<string, string> {
  const owners = new Map<string, string>();
  for (const p of provinces) {
    owners.set(p.id, START_OVERRIDES[p.id] ?? START_BY_COUNTRY[p.country ?? ''] ?? 'milli');
  }
  return owners;
}
