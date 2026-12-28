import type { GeoCandidate, GeocodingProvider, ProviderQuery } from '../../../src/types/places.ts';

const ARCGIS_URL =
  'https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates';

const FOOD_TYPE_PATTERN =
  /restaurant|food|pizza|seafood|bar or pub|cafe|coffee|winery|hotel|resort|inn|bakery|ice cream|deli|steak|sushi|tapas|brewery|bistro|nightlife|farm|ranch|bed and breakfast|diner|buffet|grill|lounge|tavern|pastry|pastries|chocolate|sandwich|burger|noodle|ramen|italian|japanese|chinese|thai|indian|mexican|french|spanish|greek|mediterranean|asian|vegetarian|vegan/i;

interface ArcGisCandidateRaw {
  address?: string;
  location?: { x: number; y: number };
  score?: number;
  attributes?: {
    Addr_type?: string;
    Match_addr?: string;
    PlaceName?: string;
    Place_addr?: string;
    Type?: string;
    City?: string;
    Region?: string;
    Postal?: string;
    Country?: string;
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithRetry(url: string, attempts = 3): Promise<Response | null> {
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': '4RistorantiAtlasGeocoder/1.0' }
      });
      if (res.ok) return res;
      if (res.status === 429 || res.status >= 500) {
        await sleep(600 * (i + 1));
        continue;
      }
      return null;
    } catch {
      await sleep(500 * (i + 1));
    }
  }
  return null;
}

export class ArcGisProvider implements GeocodingProvider {
  public readonly id = 'arcgis' as const;
  public readonly minIntervalMs = 80;

  public async search(query: ProviderQuery): Promise<GeoCandidate[]> {
    const params = new URLSearchParams({
      SingleLine: query.query,
      outFields: 'Addr_type,Match_addr,PlaceName,Place_addr,Type,City,Region,Postal,Country',
      maxLocations: String(query.maxResults ?? 6),
      f: 'json'
    });

    if (query.biasLon !== null && query.biasLat !== null) {
      params.set('location', `${query.biasLon},${query.biasLat}`);
    }
    if (query.countryCode) {
      params.set('sourceCountry', query.countryCode);
    }

    const res = await fetchWithRetry(`${ARCGIS_URL}?${params.toString()}`);
    if (!res) return [];

    const data = (await res.json()) as { candidates?: ArcGisCandidateRaw[] };
    const candidates = data.candidates ?? [];

    return candidates
      .filter((c) => c.location && Number.isFinite(c.location.x) && Number.isFinite(c.location.y))
      .map((c) => {
        const attr = c.attributes ?? {};
        const addrType = (attr.Addr_type ?? '').trim();
        const typeLabel = (attr.Type ?? '').trim();
        const isFoodPoi = addrType === 'POI' && FOOD_TYPE_PATTERN.test(typeLabel);
        const name = (attr.PlaceName || attr.Match_addr || c.address || '').trim();
        const rawAddr = (attr.Place_addr || '').trim();
        // Clean ArcGIS address if it equals just the city
        const city = (attr.City || '').trim();
        const address = rawAddr && rawAddr.toLowerCase() !== city.toLowerCase() ? rawAddr : '';

        return {
          provider: 'arcgis' as const,
          name,
          address,
          city,
          region: (attr.Region || '').trim(),
          postalCode: (attr.Postal || '').trim(),
          countryCode: (attr.Country || '').trim(),
          lat: c.location!.y,
          lon: c.location!.x,
          category: typeLabel || addrType,
          isFoodPoi,
          rawScore: typeof c.score === 'number' ? c.score : 0
        };
      });
  }
}
