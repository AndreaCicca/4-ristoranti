import type { GeoCandidate, GeocodingProvider, ProviderQuery } from '../../../src/types/places.ts';

const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';

const ALLOWED_CLASSES = new Set(['amenity', 'tourism', 'shop', 'craft']);
const ALLOWED_TYPES = new Set([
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
  'food_court'
]);

interface NominatimItem {
  lat?: string;
  lon?: string;
  class?: string;
  type?: string;
  name?: string;
  display_name?: string;
  address?: {
    road?: string;
    house_number?: string;
    postcode?: string;
    city?: string;
    town?: string;
    village?: string;
    municipality?: string;
    county?: string;
    state?: string;
    country_code?: string;
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class NominatimProvider implements GeocodingProvider {
  public readonly id = 'nominatim' as const;
  public readonly minIntervalMs = 1100;
  private lastCallAt = 0;

  public async search(query: ProviderQuery): Promise<GeoCandidate[]> {
    const now = Date.now();
    const wait = this.minIntervalMs - (now - this.lastCallAt);
    if (wait > 0) await sleep(wait);
    this.lastCallAt = Date.now();

    const params = new URLSearchParams({
      q: query.query,
      format: 'json',
      addressdetails: '1',
      limit: String(query.maxResults ?? 4)
    });

    try {
      const res = await fetch(`${NOMINATIM_URL}?${params.toString()}`, {
        headers: {
          'User-Agent': '4RistorantiAtlas/1.0 (https://github.com/AndreaCicca/4-ristoranti)'
        }
      });
      if (!res.ok) return [];
      const items = (await res.json()) as NominatimItem[];
      return items
        .filter((item) => item.lat && item.lon)
        .map((item) => {
          const cls = (item.class || '').toLowerCase();
          const type = (item.type || '').toLowerCase();
          const isFoodPoi = ALLOWED_CLASSES.has(cls) && ALLOWED_TYPES.has(type);
          const addr = item.address ?? {};
          const city = (
            addr.city ||
            addr.town ||
            addr.village ||
            addr.municipality ||
            addr.county ||
            ''
          ).trim();
          const streetLine = [addr.road, addr.house_number].filter(Boolean).join(' ').trim();
          const postcode = (addr.postcode || '').trim();
          const address = [streetLine, postcode, city].filter(Boolean).join(', ');

          return {
            provider: 'nominatim' as const,
            name: (item.name || item.display_name?.split(',')[0] || '').trim(),
            address: streetLine ? address : '',
            city,
            region: (addr.state || '').trim(),
            postalCode: postcode,
            countryCode: (addr.country_code || '').toUpperCase(),
            lat: Number(item.lat),
            lon: Number(item.lon),
            category: `${cls}:${type}`,
            isFoodPoi,
            rawScore: isFoodPoi ? 80 : 0
          };
        });
    } catch {
      return [];
    }
  }
}
