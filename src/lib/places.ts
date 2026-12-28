import rawPlaces from '../../data/places.json';
import type { Episode } from '../types/episode.ts';
import type { PlacesDataset, ResolvedPlace } from '../types/places.ts';

function normalizeAscii(value: string): string {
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

export function cleanCompetitorName(raw: string): string {
  const match = raw.trim().match(/^(.+?)\s*\(([^)]+)\)\s*$/);
  return match ? match[1].trim() : raw.trim();
}

export function makePlaceKey(episodeId: string, rawOrCleanName: string): string {
  const clean = cleanCompetitorName(rawOrCleanName);
  const slug = normalizeAscii(clean)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `${episodeId}::${slug}`;
}

const dataset = rawPlaces as unknown as PlacesDataset;
const PLACES_MAP: Record<string, ResolvedPlace> = dataset?.places ?? {};

export function getPlaceForCompetitor(
  episodeId: string,
  rawName: string
): ResolvedPlace | undefined {
  return PLACES_MAP[makePlaceKey(episodeId, rawName)];
}

export function isResolvedPlace(place: ResolvedPlace | undefined): place is ResolvedPlace {
  return Boolean(
    place &&
      place.precision !== 'episode-fallback' &&
      typeof place.lat === 'number' &&
      typeof place.lon === 'number'
  );
}

export function getEpisodePlaces(episode: Episode): ResolvedPlace[] {
  const out: ResolvedPlace[] = [];
  for (const raw of episode.competitors) {
    const place = getPlaceForCompetitor(episode.id, raw);
    if (place) out.push(place);
  }
  return out;
}

export function getWinnerPlace(episode: Episode): ResolvedPlace | undefined {
  const places = getEpisodePlaces(episode);
  return places.find((p) => p.isWinner);
}

export function getEffectiveEpisodeCoords(
  episode: Episode
): { lat: number; lon: number; isExact: boolean; place?: ResolvedPlace } | null {
  const winnerPlace = getWinnerPlace(episode);
  if (isResolvedPlace(winnerPlace)) {
    return {
      lat: winnerPlace.lat as number,
      lon: winnerPlace.lon as number,
      isExact: true,
      place: winnerPlace
    };
  }

  const resolvedCompetitors = getEpisodePlaces(episode).filter(isResolvedPlace);
  if (resolvedCompetitors.length > 0) {
    const avgLat =
      resolvedCompetitors.reduce((s, p) => s + (p.lat as number), 0) / resolvedCompetitors.length;
    const avgLon =
      resolvedCompetitors.reduce((s, p) => s + (p.lon as number), 0) / resolvedCompetitors.length;
    return { lat: avgLat, lon: avgLon, isExact: false, place: resolvedCompetitors[0] };
  }

  if (episode.hasCoords && episode.lat !== null && episode.lon !== null) {
    return { lat: episode.lat, lon: episode.lon, isExact: false };
  }
  return null;
}

export function getPlacesCoverageStats(episodes: Episode[]): {
  total: number;
  exact: number;
  approx: number;
  resolved: number;
  winnersTotal: number;
  winnersResolved: number;
} {
  let total = 0;
  let exact = 0;
  let approx = 0;
  let winnersTotal = 0;
  let winnersResolved = 0;

  for (const ep of episodes) {
    const places = getEpisodePlaces(ep);
    for (const p of places) {
      total++;
      if (p.precision === 'exact') exact++;
      else if (p.precision === 'approx') approx++;
      if (p.isWinner) {
        winnersTotal++;
        if (p.precision !== 'episode-fallback') winnersResolved++;
      }
    }
  }

  return {
    total,
    exact,
    approx,
    resolved: exact + approx,
    winnersTotal,
    winnersResolved
  };
}

export function precisionLabel(place: ResolvedPlace | undefined): string {
  if (!place || place.precision === 'episode-fallback') return 'Solo località';
  if (place.precision === 'exact') return 'Indirizzo verificato';
  return 'Posizione stimata';
}

export function googleMapsPlaceUrl(
  name: string,
  place: ResolvedPlace | undefined,
  fallbackLocation: string
): string {
  if (isResolvedPlace(place)) {
    const query = place.address ? `${place.name}, ${place.address}` : `${place.lat},${place.lon}`;
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
  }
  const q = encodeURIComponent(`${name} ${fallbackLocation}`.trim());
  return `https://www.google.com/maps/search/?api=1&query=${q}`;
}

export function appleMapsPlaceUrl(
  name: string,
  place: ResolvedPlace | undefined,
  fallbackLocation: string
): string {
  if (isResolvedPlace(place)) {
    const params = new URLSearchParams({
      ll: `${place.lat},${place.lon}`,
      q: place.address ? `${place.name}, ${place.address}` : place.name
    });
    return `https://maps.apple.com/?${params.toString()}`;
  }
  const q = encodeURIComponent(`${name} ${fallbackLocation}`.trim());
  return `https://maps.apple.com/?q=${q}`;
}
