import fs from 'node:fs';
import path from 'node:path';
import type { RawEpisode } from '../../src/types/episode.ts';
import type {
  ManualOverride,
  PlacesDataset,
  PlacesStats,
  ProviderId,
  ResolvedPlace
} from '../../src/types/places.ts';
import {
  buildQueryVariants,
  isWinnerMatch,
  makePlaceKey,
  parseCompetitorName,
  resolveAreaContext
} from './queryBuilder.ts';
import {
  applyMultiProviderConsensus,
  classifyResult,
  evaluateCandidate,
  haversineKm,
  type ScoredCandidate
} from './scoring.ts';
import { ArcGisProvider } from './providers/arcgis.ts';
import { PhotonProvider } from './providers/photon.ts';
import { NominatimProvider } from './providers/nominatim.ts';

export interface GeocodeOptions {
  onlyWinners?: boolean;
  retryMissing?: boolean;
  force?: boolean;
  deep?: boolean;
  season?: number | null;
  limit?: number | null;
  reportOnly?: boolean;
  concurrency?: number;
}

interface WorkItem {
  key: string;
  episode: RawEpisode;
  episodeId: string;
  rawName: string;
  isWinner: boolean;
}

const ROOT = process.cwd();
const EPISODES_PATH = path.join(ROOT, 'data', '4ristoranti.json');
const PLACES_PATH = path.join(ROOT, 'data', 'places.json');
const OVERRIDES_PATH = path.join(ROOT, 'data', 'places.overrides.json');

function loadJson<T>(filePath: string, fallback: T): T {
  if (!fs.existsSync(filePath)) return fallback;
  const content = fs.readFileSync(filePath, 'utf8').trim();
  if (!content) return fallback;
  return JSON.parse(content) as T;
}

function savePlacesDataset(places: Record<string, ResolvedPlace>): PlacesDataset {
  const sortedEntries = Object.entries(places).sort(([a], [b]) => a.localeCompare(b));
  const sortedMap: Record<string, ResolvedPlace> = {};
  for (const [k, v] of sortedEntries) sortedMap[k] = v;

  const stats = computePlacesStats(Object.values(sortedMap));
  const dataset: PlacesDataset = {
    version: 1,
    generatedAt: new Date().toISOString(),
    stats,
    places: sortedMap
  };

  fs.mkdirSync(path.dirname(PLACES_PATH), { recursive: true });
  fs.writeFileSync(PLACES_PATH, JSON.stringify(dataset, null, 2) + '\n', 'utf8');
  return dataset;
}

export function computePlacesStats(list: ResolvedPlace[]): PlacesStats {
  let exact = 0;
  let approx = 0;
  let fallback = 0;
  let winnersTotal = 0;
  let winnersResolved = 0;
  const byProvider: Record<string, number> = {};

  for (const p of list) {
    if (p.precision === 'exact') exact++;
    else if (p.precision === 'approx') approx++;
    else fallback++;

    if (p.isWinner) {
      winnersTotal++;
      if (p.precision !== 'episode-fallback') winnersResolved++;
    }
    const prov = p.provider ?? 'none';
    byProvider[prov] = (byProvider[prov] ?? 0) + 1;
  }

  return {
    total: list.length,
    exact,
    approx,
    fallback,
    winnersTotal,
    winnersResolved,
    byProvider
  };
}

function buildEpisodeId(ep: RawEpisode): string {
  return `${ep.Anno}-${ep.Stagione}-${ep.Puntata}`;
}

function buildWorkItems(episodes: RawEpisode[], options: GeocodeOptions): WorkItem[] {
  const items: WorkItem[] = [];
  for (const episode of episodes) {
    if (options.season !== undefined && options.season !== null) {
      if (Number(episode.Stagione) !== options.season) continue;
    }
    const episodeId = buildEpisodeId(episode);
    const competitors = episode.Concorrenti.split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    for (const rawName of competitors) {
      const parsed = parseCompetitorName(rawName);
      const isWinner = isWinnerMatch(parsed.cleanName, episode.Vincitore);
      if (options.onlyWinners && !isWinner) continue;
      items.push({
        key: makePlaceKey(episodeId, parsed.cleanName),
        episode,
        episodeId,
        rawName,
        isWinner
      });
    }
  }
  return options.limit ? items.slice(0, options.limit) : items;
}

export function printReport(episodes: RawEpisode[], dataset: PlacesDataset): void {
  const { stats } = dataset;
  const pct = (n: number, d: number) => (d > 0 ? `${Math.round((n / d) * 100)}%` : '0%');
  console.log('\n=== REPORT COPERTURA GEOCODING ===');
  console.log(`Totale ristoranti: ${stats.total}`);
  console.log(`  Esatti (exact):       ${stats.exact} (${pct(stats.exact, stats.total)})`);
  console.log(`  Approssimati:         ${stats.approx} (${pct(stats.approx, stats.total)})`);
  console.log(`  Fallback episodio:    ${stats.fallback} (${pct(stats.fallback, stats.total)})`);
  console.log(
    `  Vincitori risolti:    ${stats.winnersResolved}/${stats.winnersTotal} (${pct(stats.winnersResolved, stats.winnersTotal)})`
  );
  console.log('  Per provider:        ', stats.byProvider);

  const bySeason = new Map<number, { total: number; resolved: number }>();
  for (const ep of episodes) {
    const s = Number(ep.Stagione);
    const b = bySeason.get(s) ?? { total: 0, resolved: 0 };
    const id = buildEpisodeId(ep);
    for (const raw of ep.Concorrenti.split(',').map((x) => x.trim()).filter(Boolean)) {
      const key = makePlaceKey(id, parseCompetitorName(raw).cleanName);
      const place = dataset.places[key];
      b.total++;
      if (place && place.precision !== 'episode-fallback') b.resolved++;
    }
    bySeason.set(s, b);
  }

  console.log('\nCopertura per stagione:');
  for (const [s, b] of Array.from(bySeason.entries()).sort((a, b) => a[0] - b[0])) {
    console.log(`  S${String(s).padStart(2, '0')}: ${b.resolved}/${b.total} (${pct(b.resolved, b.total)})`);
  }

  const missingWinners = Object.values(dataset.places).filter(
    (p) => p.isWinner && p.precision === 'episode-fallback'
  );
  if (missingWinners.length > 0) {
    console.log(`\nVincitori senza indirizzo esatto (${missingWinners.length}):`);
    for (const m of missingWinners.slice(0, 30)) {
      console.log(`  - ${m.episodeId}: ${m.rawName}`);
    }
    if (missingWinners.length > 30) {
      console.log(`  ... e altri ${missingWinners.length - 30}`);
    }
  }
}

export async function runGeocodingPipeline(options: GeocodeOptions = {}): Promise<PlacesDataset> {
  const episodes = loadJson<RawEpisode[]>(EPISODES_PATH, []);
  const existingDataset = loadJson<PlacesDataset>(PLACES_PATH, {
    version: 1,
    generatedAt: '',
    stats: computePlacesStats([]),
    places: {}
  });
  const overrides = loadJson<Record<string, ManualOverride>>(OVERRIDES_PATH, {});

  if (options.reportOnly) {
    printReport(episodes, existingDataset);
    return existingDataset;
  }

  const arcgis = new ArcGisProvider();
  const photon = new PhotonProvider();
  const nominatim = new NominatimProvider();
  const places: Record<string, ResolvedPlace> = { ...existingDataset.places };

  const workItems = buildWorkItems(episodes, options);
  const toProcess: WorkItem[] = [];

  for (const item of workItems) {
    const manual = overrides[item.key];
    if (manual) {
      const parsed = parseCompetitorName(item.rawName);
      const area = resolveAreaContext(item.episode);
      places[item.key] = {
        key: item.key,
        episodeId: item.episodeId,
        name: parsed.cleanName,
        rawName: parsed.rawName,
        hintTown: parsed.hintTown,
        isWinner: item.isWinner,
        lat: manual.lat,
        lon: manual.lon,
        address: manual.address,
        city: manual.city ?? null,
        region: manual.region ?? null,
        postalCode: manual.postalCode ?? null,
        countryCode: manual.countryCode ?? area.countryCode,
        matchedName: parsed.cleanName,
        provider: 'manual',
        precision: 'exact',
        confidence: 'high',
        confidenceScore: 100,
        distanceFromAreaKm:
          area.lat !== null && area.lon !== null
            ? Number(haversineKm(area.lat, area.lon, manual.lat, manual.lon).toFixed(2))
            : null,
        verifiedBy: ['manual'],
        updatedAt: new Date().toISOString()
      };
      continue;
    }

    const existing = places[item.key];
    if (existing && !options.force) {
      if (options.retryMissing) {
        if (existing.precision !== 'episode-fallback') continue;
      } else {
        continue;
      }
    }
    toProcess.push(item);
  }

  console.log(
    `Geocoding avviato: ${toProcess.length} ristoranti da elaborare (${Object.keys(overrides).length} override manuali, ${Object.keys(places).length} in cache).`
  );

  let processed = 0;
  let dirty = 0;

  const resolveOne = async (item: WorkItem): Promise<void> => {
    const parsed = parseCompetitorName(item.rawName);
    const area = resolveAreaContext(item.episode);
    const variants = buildQueryVariants(parsed, item.episode, area);
    const allScored: ScoredCandidate[] = [];

    const collectFromProvider = async (
      provider: { id: ProviderId; search: typeof arcgis.search },
      queryStrings: string[]
    ) => {
      for (const q of queryStrings) {
        const candidates = await provider.search({
          query: q,
          biasLat: area.lat,
          biasLon: area.lon,
          countryCode: area.countryCode
        });
        for (const cand of candidates) {
          const scored = evaluateCandidate(cand, parsed, area, item.episode.Location);
          if (scored) allScored.push(scored);
        }
        // Early stop if we already have a strong exact match
        const bestSoFar = allScored.reduce((m, x) => Math.max(m, x.score), 0);
        if (bestSoFar >= 88) break;
      }
    };

    // Pass 1: ArcGIS (best POI & street-address database)
    await collectFromProvider(arcgis, variants);
    let ranked = applyMultiProviderConsensus(allScored);

    // Pass 2: Photon fallback if no high-confidence result
    if (ranked.length === 0 || ranked[0].score < 80) {
      await collectFromProvider(photon, variants.slice(0, 2));
      ranked = applyMultiProviderConsensus(allScored);
    }

    // Pass 3: Nominatim fallback for winners or --deep
    if ((item.isWinner || options.deep) && (ranked.length === 0 || ranked[0].score < 76)) {
      await collectFromProvider(nominatim, variants.slice(0, 1));
      ranked = applyMultiProviderConsensus(allScored);
    }

    const best = ranked[0];
    const now = new Date().toISOString();

    if (best) {
      const { precision, confidence } = classifyResult(best);
      if (precision !== 'episode-fallback') {
        places[item.key] = {
          key: item.key,
          episodeId: item.episodeId,
          name: parsed.cleanName,
          rawName: parsed.rawName,
          hintTown: parsed.hintTown,
          isWinner: item.isWinner,
          lat: Number(best.candidate.lat.toFixed(6)),
          lon: Number(best.candidate.lon.toFixed(6)),
          address: best.candidate.address || null,
          city: best.candidate.city || null,
          region: best.candidate.region || null,
          postalCode: best.candidate.postalCode || null,
          countryCode: best.candidate.countryCode || area.countryCode,
          matchedName: best.candidate.name || null,
          provider: best.candidate.provider,
          precision,
          confidence,
          confidenceScore: best.score,
          distanceFromAreaKm:
            best.distanceKm !== null ? Number(best.distanceKm.toFixed(2)) : null,
          verifiedBy: best.verifiedBy,
          updatedAt: now
        };
      } else {
        places[item.key] = makeFallbackPlace(item, parsed, now);
      }
    } else {
      places[item.key] = makeFallbackPlace(item, parsed, now);
    }

    processed++;
    dirty++;
    if (processed % 20 === 0 || processed === toProcess.length) {
      const r = places[item.key];
      const tag = r.precision === 'exact' ? 'EXACT' : r.precision === 'approx' ? 'APPROX' : 'MISS';
      console.log(`[${processed}/${toProcess.length}] ${tag} ${item.episodeId} ${parsed.cleanName} (${r.provider ?? '-'})`);
    }
    if (dirty >= 25) {
      dirty = 0;
      savePlacesDataset(places);
    }
  };

  // Controlled concurrency pool (ArcGIS + Photon tolerate 4 parallel workers easily; Nominatim self-throttles at 1.1s)
  const concurrency = Math.max(1, Math.min(6, options.concurrency ?? 4));
  let cursor = 0;
  const workers = Array.from({ length: concurrency }, async () => {
    while (true) {
      const idx = cursor++;
      if (idx >= toProcess.length) break;
      await resolveOne(toProcess[idx]);
    }
  });
  await Promise.all(workers);

  const finalDataset = savePlacesDataset(places);
  printReport(episodes, finalDataset);
  return finalDataset;
}

function makeFallbackPlace(
  item: WorkItem,
  parsed: ReturnType<typeof parseCompetitorName>,
  now: string
): ResolvedPlace {
  return {
    key: item.key,
    episodeId: item.episodeId,
    name: parsed.cleanName,
    rawName: parsed.rawName,
    hintTown: parsed.hintTown,
    isWinner: item.isWinner,
    lat: null,
    lon: null,
    address: null,
    city: null,
    region: null,
    postalCode: null,
    countryCode: null,
    matchedName: null,
    provider: null,
    precision: 'episode-fallback',
    confidence: 'low',
    confidenceScore: 0,
    distanceFromAreaKm: null,
    verifiedBy: [],
    updatedAt: now
  };
}
