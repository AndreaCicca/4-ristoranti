import type { RawEpisode } from '../../src/types/episode.ts';

export interface ParsedCompetitor {
  rawName: string;
  cleanName: string;
  coreName: string;
  hintTown: string;
}

export interface AreaContext {
  lat: number | null;
  lon: number | null;
  maxRadiusKm: number;
  countryCode: string;
  isWideRegion: boolean;
  isNational: boolean;
  isStrictCity: boolean;
}

const CULINARY_PREFIX_PATTERNS: RegExp[] = [
  /^(bio\s+agriturismo|bioagriturismo|agriturismo|ittiturismo|country\s+house)\s+/i,
  /^(antica\s+|nuova\s+|vecchia\s+|piccola\s+|grande\s+)?(ristorante|trattoria|osteria|pizzeria|locanda|taverna|bistrot|bistro|bacaro|enoteca|cantina|rifugio|malga|braceria|rosticceria|focacceria|piadineria|friggitoria|pescheria|gastronomia|macelleria|salumeria|paninoteca|panificio|gelateria|pasticceria|caffetteria|caffe|cafe|bar|pub|restaurant|birreria|vineria|griglieria|steak\s*house|sushi\s+bar|sushi|bottega|cascina|masseria|tenuta|villa|palazzo|albergo|hotel|dispensa|casa|cucina|lido|bagno|chiosco|piola|crotto|stube|ristorantino|osterie|trattorie)\s+/i
];

// Explicit reliable anchors for unmapped areas and city episodes whose JSON coords pointed to the province centroid
const AREA_ANCHORS: Record<string, { lat: number; lon: number; radiusKm: number; isWide?: boolean }> = {
  Romagna: { lat: 44.14, lon: 12.24, radiusKm: 95, isWide: true },
  "Promontorio dell'Argentario": { lat: 42.42, lon: 11.15, radiusKm: 30, isWide: true },
  Etruria: { lat: 42.55, lon: 11.95, radiusKm: 95, isWide: true },
  Emilia: { lat: 44.65, lon: 10.75, radiusKm: 130, isWide: true },
  'Pescara e Costa dei Trabocchi': { lat: 42.34, lon: 14.42, radiusKm: 65, isWide: true },
  'Parco regionale Riviera di Ulisse': { lat: 41.25, lon: 13.55, radiusKm: 45, isWide: true },
  'Riviera del Conero': { lat: 43.55, lon: 13.6, radiusKm: 40, isWide: true },
  "Val di Chiana e Val d'Orcia": { lat: 43.1, lon: 11.75, radiusKm: 65, isWide: true },
  'Basilicata - Via Herculea': { lat: 40.55, lon: 15.95, radiusKm: 95, isWide: true },
  'Oltrepò Pavese': { lat: 44.95, lon: 9.18, radiusKm: 55, isWide: true },
  'Castelli Romani': { lat: 41.73, lon: 12.69, radiusKm: 35, isWide: true },
  Ciociaria: { lat: 41.64, lon: 13.35, radiusKm: 60, isWide: true },
  Lunigiana: { lat: 44.2709, lon: 9.969, radiusKm: 35, isWide: true },
  Pantelleria: { lat: 36.8315, lon: 11.945, radiusKm: 15, isWide: false },
  Pisa: { lat: 43.7228, lon: 10.4017, radiusKm: 15, isWide: false },
  Matera: { lat: 40.6664, lon: 16.6043, radiusKm: 15, isWide: false },
  Siena: { lat: 43.3188, lon: 11.3308, radiusKm: 15, isWide: false },
  Lecce: { lat: 40.3515, lon: 18.175, radiusKm: 15, isWide: false },
  Lucca: { lat: 43.8429, lon: 10.5027, radiusKm: 15, isWide: false },
  Taranto: { lat: 40.4644, lon: 17.247, radiusKm: 15, isWide: false },
  Viterbo: { lat: 42.4207, lon: 12.1077, radiusKm: 15, isWide: false },
  Treviso: { lat: 45.6669, lon: 12.243, radiusKm: 15, isWide: false },
  Ferrara: { lat: 44.8381, lon: 11.6198, radiusKm: 15, isWide: false }
};

const ABROAD_COUNTRIES: Record<string, string> = {
  Londra: 'GBR',
  Edimburgo: 'GBR',
  'Monaco di Baviera': 'DEU',
  'Hong Kong': 'HKG',
  Fuerteventura: 'ESP',
  Lisbona: 'PRT'
};

const WIDE_REGION_PATTERNS =
  /^(puglia|toscana|sardegna|sicilia|trentino|alto adige|marche|abruzzo|calabria|umbria|basilicata|lombardia|emilia|romagna|lazio|campania|veneto|liguria|piemonte|molise|valle d'aosta|friuli|maremma|langhe|salento|cilento|gargano|chianti|monferrato|franciacorta|colli piacentini|maceratese|modenese|gran sasso|etna|lago di|litorale|costiera|cinque terre|riviera|val |valle|parco|oltrepo|castelli romani|ciociaria|etruria|versilia|irpinia|sannio|barbagia|gallura|garfagnana|lunigiana|valtellina|alta valtellina|dolomiti|brianza|comasco|cremonese|ferrarese|ravennate|fiorentino|senese|grossetano|pontino|vesuvio|aspromonte|sila|madonie|nebrodi|iblei|eolie|isola d'elba|mugello|casentino|valtiberina|valdarno|crete|collio|carso|cadore|carnia|valsugana|val di|costa|delta del po|canavese|valpolicella|astigiano|fuerteventura)/i;

// Non-geographic parenthetical hints that must NOT be used as town names
const NON_GEO_HINTS = new Set([
  'russia',
  'cina',
  'cinese',
  'cuba',
  'cubano',
  'eritreo',
  'eritrea',
  'giappone',
  'giapponese',
  'messico',
  'messicano',
  'spagna',
  'spagnolo',
  'francia',
  'francese',
  'grecia',
  'greco',
  'india',
  'indiano',
  'brasile',
  'brasiliano',
  'usa',
  'corea',
  'libano',
  'marocco',
  'peru',
  'argentina',
  'thailandia',
  'duomo',
  'porta venezia',
  'bullona',
  'isola',
  'navigli',
  'brera',
  'trastevere',
  'pigneto',
  'centro'
]);

export function normalizeAscii(value: string): string {
  return value
    .replace(/[øØ]/g, 'o')
    .replace(/[æÆ]/g, 'ae')
    .replace(/[ß]/g, 'ss')
    .replace(/[łŁ]/g, 'l')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function slugifyKeyPart(value: string): string {
  return normalizeAscii(value)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function makePlaceKey(episodeId: string, cleanName: string): string {
  return `${episodeId}::${slugifyKeyPart(cleanName)}`;
}

export function stripCulinaryPrefixes(name: string): string {
  let result = name.trim();
  for (let i = 0; i < 2; i++) {
    let changed = false;
    for (const pattern of CULINARY_PREFIX_PATTERNS) {
      const next = result.replace(pattern, '').trim();
      if (next.length >= 3 && next !== result) {
        result = next;
        changed = true;
      }
    }
    if (!changed) break;
  }
  return result;
}

export function parseCompetitorName(raw: string): ParsedCompetitor {
  const rawName = raw.trim();
  const parenMatch = rawName.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
  const cleanName = parenMatch ? parenMatch[1].trim() : rawName;
  let hintTown = parenMatch ? parenMatch[2].trim() : '';

  // Filter out non-geographic parenthetical hints (nationalities, quotes, city districts)
  if (hintTown) {
    const normHint = normalizeAscii(hintTown);
    if (
      /^["'“”]/.test(hintTown) ||
      NON_GEO_HINTS.has(normHint)
    ) {
      hintTown = '';
    }
  }

  const coreName = stripCulinaryPrefixes(cleanName);
  return { rawName, cleanName, coreName, hintTown };
}

export function isWinnerMatch(cleanCompetitor: string, winner: string): boolean {
  const c = normalizeAscii(cleanCompetitor)
    .replace(/\([^)]*\)/g, '')
    .replace(/[^a-z0-9]/g, '');
  const w = normalizeAscii(winner)
    .replace(/\([^)]*\)/g, '')
    .replace(/[^a-z0-9]/g, '');
  if (!c || !w) return false;
  if (c === w) return true;
  if (c.length >= 4 && w.length >= 4 && (c.includes(w) || w.includes(c))) {
    return true;
  }
  return false;
}

export function resolveAreaContext(episode: RawEpisode): AreaContext {
  const loc = episode.Location.trim();
  if (loc.toLowerCase() === 'italia') {
    return {
      lat: 42.5,
      lon: 12.5,
      maxRadiusKm: 1200,
      countryCode: 'ITA',
      isWideRegion: true,
      isNational: true,
      isStrictCity: false
    };
  }

  const countryCode = ABROAD_COUNTRIES[loc] ?? 'ITA';
  const anchor = AREA_ANCHORS[loc];
  if (anchor) {
    const isWide = Boolean(anchor.isWide);
    return {
      lat: anchor.lat,
      lon: anchor.lon,
      maxRadiusKm: anchor.radiusKm,
      countryCode,
      isWideRegion: isWide,
      isNational: false,
      isStrictCity: !isWide && countryCode === 'ITA'
    };
  }

  const lat =
    typeof episode.Latitude === 'number' && Number.isFinite(episode.Latitude)
      ? episode.Latitude
      : null;
  const lon =
    typeof episode.Longitude === 'number' && Number.isFinite(episode.Longitude)
      ? episode.Longitude
      : null;

  const isWideRegion =
    WIDE_REGION_PATTERNS.test(normalizeAscii(loc)) ||
    /\b(provincia|dintorni| e )\b/i.test(loc);

  return {
    lat,
    lon,
    maxRadiusKm: isWideRegion ? 135 : 15,
    countryCode,
    isWideRegion,
    isNational: false,
    isStrictCity: !isWideRegion && countryCode === 'ITA'
  };
}

export function buildQueryVariants(
  parsed: ParsedCompetitor,
  episode: RawEpisode,
  area: AreaContext
): string[] {
  const loc = episode.Location.trim();
  const targetPlace = parsed.hintTown || (area.isNational ? 'Italia' : loc);
  const variants: string[] = [];
  const seen = new Set<string>();

  const push = (q: string) => {
    const clean = q.replace(/\s+/g, ' ').trim();
    const key = clean.toLowerCase();
    if (clean && !seen.has(key)) {
      seen.add(key);
      variants.push(clean);
    }
  };

  const shortCore = parsed.coreName.split(/\s+-\s+/)[0].trim();

  // Variant 1: Core name + target place
  push(`${parsed.coreName} ${targetPlace}`);

  // Variant 2: Full clean name + target place
  if (parsed.cleanName !== parsed.coreName) {
    push(`${parsed.cleanName} ${targetPlace}`);
  }

  // Variant 3: Short core or hintTown + region
  if (shortCore.length >= 3 && shortCore !== parsed.coreName) {
    push(`${shortCore} ${targetPlace}`);
  } else if (
    parsed.hintTown &&
    !area.isNational &&
    normalizeAscii(parsed.hintTown) !== normalizeAscii(loc)
  ) {
    push(`${parsed.coreName} ${parsed.hintTown}, ${loc}`);
  } else if (area.isNational) {
    push(`${parsed.cleanName} Italia`);
  }

  return variants.slice(0, 3);
}
