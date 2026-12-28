import type { Episode, LocationGroup } from '../types/episode.ts';

export interface ReferenceCity {
  id: string;
  name: string;
  lat: number;
  lon: number;
}

export const REFERENCE_CITIES: ReferenceCity[] = [
  { id: 'milano', name: 'Milano', lat: 45.4642, lon: 9.19 },
  { id: 'roma', name: 'Roma', lat: 41.9028, lon: 12.4964 },
  { id: 'torino', name: 'Torino', lat: 45.0703, lon: 7.6869 },
  { id: 'napoli', name: 'Napoli', lat: 40.8518, lon: 14.2681 },
  { id: 'bologna', name: 'Bologna', lat: 44.4949, lon: 11.3426 },
  { id: 'firenze', name: 'Firenze', lat: 43.7696, lon: 11.2558 },
  { id: 'venezia', name: 'Venezia', lat: 45.4408, lon: 12.3155 },
  { id: 'palermo', name: 'Palermo', lat: 38.1157, lon: 13.3615 }
];

const EARTH_RADIUS_KM = 6371;

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_KM * c;
}

export function formatDistanceKm(distanceKm: number): string {
  if (distanceKm < 1) {
    return `${Math.round(distanceKm * 1000)} m`;
  }
  return `${distanceKm.toFixed(distanceKm < 10 ? 1 : 0).replace('.', ',')} km`;
}

export function groupEpisodesByCoordinate(episodes: Episode[]): LocationGroup[] {
  const buckets = new Map<string, Episode[]>();

  for (const ep of episodes) {
    if (!ep.hasCoords || ep.lat === null || ep.lon === null) continue;
    const key = `${ep.lat.toFixed(5)},${ep.lon.toFixed(5)}`;
    const list = buckets.get(key) ?? [];
    list.push(ep);
    buckets.set(key, list);
  }

  return Array.from(buckets.entries())
    .map(([key, list]) => {
      const sorted = [...list].sort(
        (a, b) => b.seasonNum - a.seasonNum || b.episodeNum - a.episodeNum
      );
      const primary = sorted[0];
      return {
        key,
        label: primary.location,
        lat: primary.lat as number,
        lon: primary.lon as number,
        isAbroad: primary.isAbroad,
        episodes: sorted
      };
    })
    .sort((a, b) => a.label.localeCompare(b.label, 'it'));
}

export function findNearestEpisodes(
  lat: number,
  lon: number,
  episodes: Episode[],
  limit = 8
): Array<{ episode: Episode; distanceKm: number }> {
  return episodes
    .filter((ep) => ep.hasCoords && ep.lat !== null && ep.lon !== null)
    .map((episode) => ({
      episode,
      distanceKm: haversineKm(lat, lon, episode.lat as number, episode.lon as number)
    }))
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, limit);
}
