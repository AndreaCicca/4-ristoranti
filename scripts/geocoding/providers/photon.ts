import type { GeoCandidate, GeocodingProvider, ProviderQuery } from '../../../src/types/places.ts';

const PHOTON_URL = 'https://photon.komoot.io/api/';

const ALLOWED_OSM_KEYS = new Set(['amenity', 'tourism', 'shop', 'craft']);
const ALLOWED_OSM_VALUES = new Set([
  'restaurant',
  'fast_food',
  'cafe',
  'bar',
  'pub',
  'biergarten',
  'ice_cream',
  'hotel',
  'guest_house',
  'alpine_hut',
  'chalet',
  'farm',
  'bakery',
  'pastry',
  'deli',
  'winery',
  'wine',
  'butcher',
  'cheese',
  'food_court',
  'confectionery'
]);

interface PhotonFeature {
  geometry?: { coordinates?: [number, number] };
  properties?: {
    osm_key?: string;
    osm_value?: string;
    name?: string;
    street?: string;
    housenumber?: string;
    city?: string;
    town?: string;
    village?: string;
    county?: string;
    state?: string;
    postcode?: string;
    countrycode?: string;
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class PhotonProvider implements GeocodingProvider {
  public readonly id = 'photon' as const;
  public readonly minIntervalMs = 200;

  public async search(query: ProviderQuery): Promise<GeoCandidate[]> {
    const params = new URLSearchParams({
      q: query.query,
      limit: String(query.maxResults ?? 6)
    });

    if (query.biasLat !== null && query.biasLon !== null) {
      params.set('lat', String(query.biasLat));
      params.set('lon', String(query.biasLon));
    }

    let res: Response | null = null;
    for (let i = 0; i < 2; i++) {
      try {
        const attempt = await fetch(`${PHOTON_URL}?${params.toString()}`, {
          headers: { 'User-Agent': '4RistorantiAtlasGeocoder/1.0' }
        });
        if (attempt.ok) {
          res = attempt;
          break;
        }
        if (attempt.status === 429 || attempt.status >= 500) {
          await sleep(700 * (i + 1));
          continue;
        }
        return [];
      } catch {
        await sleep(500 * (i + 1));
      }
    }
    if (!res) return [];

    const data = (await res.json()) as { features?: PhotonFeature[] };
    const features = data.features ?? [];

    return features
      .filter((f) => f.geometry?.coordinates && f.geometry.coordinates.length === 2)
      .map((f) => {
        const p = f.properties ?? {};
        const osmKey = (p.osm_key ?? '').toLowerCase();
        const osmValue = (p.osm_value ?? '').toLowerCase();
        const isFoodPoi = ALLOWED_OSM_KEYS.has(osmKey) && ALLOWED_OSM_VALUES.has(osmValue);
        const city = (p.city || p.town || p.village || p.county || '').trim();
        const streetLine = [p.street, p.housenumber].filter(Boolean).join(' ').trim();
        const postcode = (p.postcode || '').trim();
        const address = [streetLine, postcode, city].filter(Boolean).join(', ');

        return {
          provider: 'photon' as const,
          name: (p.name || '').trim(),
          address: streetLine ? address : '',
          city,
          region: (p.state || '').trim(),
          postalCode: postcode,
          countryCode: (p.countrycode || '').toUpperCase(),
          lat: f.geometry!.coordinates![1],
          lon: f.geometry!.coordinates![0],
          category: `${osmKey}:${osmValue}`,
          isFoodPoi,
          rawScore: isFoodPoi ? 75 : 0
        };
      });
  }
}
