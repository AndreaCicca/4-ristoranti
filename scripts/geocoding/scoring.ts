import type {
  GeoCandidate,
  PlaceConfidence,
  PlacePrecision,
  ProviderId
} from '../../src/types/places.ts';
import type { AreaContext, ParsedCompetitor } from './queryBuilder.ts';
import { normalizeAscii, stripCulinaryPrefixes } from './queryBuilder.ts';

const GENERIC_TOKENS = new Set([
  'il', 'la', 'lo', 'le', 'i', 'gli', 'un', 'uno', 'una',
  'di', 'del', 'della', 'dello', 'dei', 'delle', 'degli',
  'da', 'dal', 'dalla', 'dallo', 'dai', 'dalle',
  'al', 'alla', 'allo', 'all', 'ai', 'alle',
  'in', 'nel', 'nella', 'nello', 'con', 'per', 'sul', 'sulla',
  'the', 'and', 'of', 'a', 'an', 'de', 'do', 'dos', 'das', 'du',
  'ristorante', 'trattoria', 'osteria', 'pizzeria', 'agriturismo',
  'bioagriturismo', 'bio', 'locanda', 'taverna', 'bistrot', 'bistro',
  'bacaro', 'enoteca', 'cantina', 'rifugio', 'malga', 'braceria',
  'restaurant', 'bar', 'cafe', 'caffe', 'pub', 'hotel', 'inn',
  'country', 'house', 'ittiturismo', 'cucina', 'food', 'relax',
  'wine', 'vineria', 'spiaggia', 'beach', 'fish', 'sushi', 'piola',
  'antica', 'nuova', 'vecchia', 'osteria', 'salumeria', 'dispensa',
  'lido', 'bagno', 'villa', 'cascina', 'tenuta', 'masseria', 'relax',
  'gourmet', 'osteria', 'ristorantino', 'grill', 'steak', 'osteria',
  'e', 'srl'
]);

const ISO2_TO_ISO3: Record<string, string> = {
  IT: 'ITA',
  GB: 'GBR',
  UK: 'GBR',
  DE: 'DEU',
  HK: 'HKG',
  ES: 'ESP',
  PT: 'PRT',
  FR: 'FRA',
  CH: 'CHE',
  AT: 'AUT'
};

export function normalizeCountryCode(code: string): string {
  const upper = code.trim().toUpperCase();
  if (upper.length === 3) return upper;
  return ISO2_TO_ISO3[upper] ?? upper;
}

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 6371 * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  const prev = new Array<number>(b.length + 1);
  const curr = new Array<number>(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

function similarityRatio(a: string, b: string): number {
  if (!a || !b) return 0;
  const maxLen = Math.max(a.length, b.length);
  return 1 - levenshtein(a, b) / maxLen;
}

function distinctiveTokens(text: string): string[] {
  const cleaned = normalizeAscii(text)
    .replace(/['’`]/g, ' ')
    .replace(/&/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ');
  const tokens = cleaned
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !GENERIC_TOKENS.has(t));
  if (tokens.length > 0) return tokens;
  // Fallback: keep all tokens >= 2 if the name is composed only of generic words
  return cleaned.split(/\s+/).filter((t) => t.length >= 2);
}

function compactKey(text: string): string {
  return normalizeAscii(stripCulinaryPrefixes(text)).replace(/[^a-z0-9]/g, '');
}

export interface NameSimilarityResult {
  tokenOverlap: number;
  coreSimilarity: number;
  exactCore: boolean;
  score: number;
}

export function computeNameSimilarity(
  queryName: string,
  candidateName: string
): NameSimilarityResult {
  const qCompact = compactKey(queryName);
  const cCompact = compactKey(candidateName);

  const exactCore =
    Boolean(qCompact && cCompact) &&
    (qCompact === cCompact ||
      (qCompact.length >= 5 && cCompact.includes(qCompact) && qCompact.length / cCompact.length >= 0.55) ||
      (cCompact.length >= 5 && qCompact.includes(cCompact) && cCompact.length / qCompact.length >= 0.55));

  const coreSimilarity = similarityRatio(qCompact, cCompact);

  const qTokens = distinctiveTokens(queryName);
  const cTokens = distinctiveTokens(candidateName);

  let matchedWeight = 0;
  for (const qt of qTokens) {
    let best = 0;
    for (const ct of cTokens) {
      if (qt === ct) {
        best = 1;
        break;
      }
      if (qt.length >= 4 && ct.length >= 4) {
        if (ct.includes(qt) || qt.includes(ct)) {
          best = Math.max(best, 0.88);
        } else {
          const sim = similarityRatio(qt, ct);
          if (sim >= 0.78) best = Math.max(best, sim);
        }
      }
    }
    // Check joined compact match for cases like "Kiosquito46" vs "Kiosquito 46"
    if (best < 0.8 && qt.length >= 4 && cCompact.includes(qt)) {
      best = 0.9;
    }
    matchedWeight += best;
  }

  const tokenOverlap = qTokens.length > 0 ? matchedWeight / qTokens.length : coreSimilarity;

  // Compact-join substring bonus (handles "Kiosquito46" vs "Kiosquito 46")
  const baseScore = exactCore
    ? Math.max(tokenOverlap, coreSimilarity, 0.92)
    : Math.max(tokenOverlap * 0.7 + coreSimilarity * 0.3, tokenOverlap * 0.92, coreSimilarity * 0.92);

  return {
    tokenOverlap,
    coreSimilarity,
    exactCore,
    score: Math.min(1, baseScore)
  };
}

export interface ScoredCandidate {
  candidate: GeoCandidate;
  score: number;
  distanceKm: number | null;
  nameSim: NameSimilarityResult;
  verifiedBy: ProviderId[];
}

export function evaluateCandidate(
  candidate: GeoCandidate,
  parsed: ParsedCompetitor,
  area: AreaContext,
  locationLabel: string
): ScoredCandidate | null {
  if (!candidate.isFoodPoi) return null;

  // Country check
  const candCountry = normalizeCountryCode(candidate.countryCode);
  if (candCountry && candCountry !== area.countryCode) {
    return null;
  }

  // Distance spatial fence
  let distanceKm: number | null = null;
  if (area.lat !== null && area.lon !== null) {
    distanceKm = haversineKm(area.lat, area.lon, candidate.lat, candidate.lon);
    if (!area.isNational && distanceKm > area.maxRadiusKm) {
      return null;
    }
  }

  // Penalize non-restaurant B&B/hotel mismatches when the candidate name explicitly says B&B/guest house
  const isBnbMismatch =
    /\b(b&b|b & b|bed and breakfast|affittacamere|guest house|casa vacanze)\b/i.test(candidate.name) &&
    !/\b(b&b|hotel|albergo|agriturismo|country house|masseria|villa|palazzo)\b/i.test(parsed.rawName);
  if (isBnbMismatch) return null;

  // Name similarity (strict anti-false-positive gate)
  const simClean = computeNameSimilarity(parsed.cleanName, candidate.name);
  const simCore = computeNameSimilarity(parsed.coreName, candidate.name);
  const nameSim = simClean.score >= simCore.score ? simClean : simCore;

  if (!nameSim.exactCore && nameSim.tokenOverlap < 0.5 && nameSim.coreSimilarity < 0.68) {
    return null;
  }

  const qToks = distinctiveTokens(parsed.coreName);
  const cToks = distinctiveTokens(candidate.name);

  // Single-token names must share the first letter or have very high Levenshtein similarity (blocks Dainotti's -> Pacinotti's)
  if (qToks.length === 1 && cToks.length === 1 && !nameSim.exactCore) {
    if (qToks[0][0] !== cToks[0][0] && nameSim.coreSimilarity < 0.86) {
      return null;
    }
  }

  // Reject candidates collapsing a multi-word restaurant name down to a single generic/last word (blocks Shaolin state of harmony -> Harmony)
  if (qToks.length >= 3 && cToks.length === 1 && !nameSim.exactCore) {
    return null;
  }

  // Reject candidates whose matched name is wildly longer with unrelated words when overlap is borderline
  if (
    !nameSim.exactCore &&
    nameSim.tokenOverlap < 0.65 &&
    cToks.length >= qToks.length + 3
  ) {
    return null;
  }

  // Strict city check for city-only Italian episodes without an explicit hintTown
  const cityTextNorm = normalizeAscii(`${candidate.city} ${candidate.address}`);
  if (area.isStrictCity && !parsed.hintTown && distanceKm !== null) {
    const locNorm = normalizeAscii(locationLabel);
    const cityNormOnly = normalizeAscii(candidate.city || '');
    const exactCityMatch =
      (cityNormOnly && (cityNormOnly === locNorm || cityNormOnly.includes(locNorm) || locNorm.includes(cityNormOnly))) ||
      (locNorm.length >= 4 && cityTextNorm.includes(locNorm));
    if (!exactCityMatch && distanceKm > 10) {
      return null;
    }
  }

  // Strict hintTown check for national or wide-region episodes when hintTown is a real municipality
  if (parsed.hintTown && (area.isNational || area.isWideRegion)) {
    const hintNorm = normalizeAscii(parsed.hintTown);
    const geoNorm = normalizeAscii(`${candidate.city} ${candidate.address} ${candidate.region}`);
    const hintWords = hintNorm.split(/\s+/).filter((w) => w.length >= 4);
    const matchesHint =
      geoNorm.includes(hintNorm) ||
      (hintWords.length >= 2 && hintWords.every((w) => geoNorm.includes(w)));
    if (!matchesHint && distanceKm !== null && (area.isNational || distanceKm > 12)) {
      return null;
    }
  }

  let score = nameSim.score * 62;

  // Street address bonus
  const hasAddress = Boolean(candidate.address && candidate.address.trim().length >= 5);
  if (hasAddress) score += 10;

  // Distance quality bonus
  if (distanceKm !== null) {
    if (area.isNational) {
      score += 10;
    } else if (distanceKm <= 8) {
      score += 14;
    } else if (distanceKm <= 25) {
      score += 11;
    } else if (distanceKm <= 55) {
      score += 7;
    } else {
      score += 3;
    }
  } else {
    score += 5;
  }

  // Hint town or episode city match bonus
  const cityNorm = normalizeAscii(`${candidate.city} ${candidate.address}`);
  if (parsed.hintTown) {
    const hintNorm = normalizeAscii(parsed.hintTown);
    if (cityNorm.includes(hintNorm)) {
      score += 14;
    } else if (!area.isWideRegion) {
      score -= 8;
    }
  } else if (!area.isWideRegion && !area.isNational) {
    const locNorm = normalizeAscii(locationLabel);
    if (locNorm.length >= 3 && cityNorm.includes(locNorm)) {
      score += 8;
    }
  }

  // Provider raw score light contribution
  if (candidate.rawScore > 0) {
    score += Math.min(8, (candidate.rawScore / 100) * 8);
  }

  return {
    candidate,
    score: Math.max(0, Math.min(100, Math.round(score))),
    distanceKm,
    nameSim,
    verifiedBy: [candidate.provider]
  };
}

export function applyMultiProviderConsensus(scored: ScoredCandidate[]): ScoredCandidate[] {
  if (scored.length <= 1) return scored;

  const grouped = scored.map((item) => ({
    ...item,
    verifiedBy: new Set<ProviderId>(item.verifiedBy)
  }));

  for (let i = 0; i < grouped.length; i++) {
    for (let j = i + 1; j < grouped.length; j++) {
      const a = grouped[i];
      const b = grouped[j];
      if (a.candidate.provider === b.candidate.provider) continue;
      const dist = haversineKm(a.candidate.lat, a.candidate.lon, b.candidate.lat, b.candidate.lon);
      if (dist <= 0.5) {
        a.verifiedBy.add(b.candidate.provider);
        b.verifiedBy.add(a.candidate.provider);
        a.score = Math.min(100, a.score + 10);
        b.score = Math.min(100, b.score + 10);
      }
    }
  }

  return grouped
    .map((g) => ({
      ...g,
      verifiedBy: Array.from(g.verifiedBy)
    }))
    .sort((a, b) => b.score - a.score);
}

export function classifyResult(scored: ScoredCandidate): {
  precision: PlacePrecision;
  confidence: PlaceConfidence;
} {
  const hasAddress = Boolean(scored.candidate.address && scored.candidate.address.trim().length >= 5);
  if (
    scored.score >= 76 &&
    (hasAddress || (scored.distanceKm !== null && scored.distanceKm <= 30 && scored.nameSim.exactCore))
  ) {
    return { precision: 'exact', confidence: 'high' };
  }
  if (scored.score >= 58) {
    return { precision: 'approx', confidence: 'medium' };
  }
  return { precision: 'episode-fallback', confidence: 'low' };
}
