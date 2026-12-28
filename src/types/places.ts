export type PlacePrecision = 'exact' | 'approx' | 'episode-fallback';
export type PlaceConfidence = 'high' | 'medium' | 'low';
export type ProviderId = 'arcgis' | 'photon' | 'nominatim' | 'manual';

export interface GeoCandidate {
  provider: ProviderId;
  name: string;
  address: string;
  city: string;
  region: string;
  postalCode: string;
  countryCode: string;
  lat: number;
  lon: number;
  category: string;
  isFoodPoi: boolean;
  rawScore: number;
}

export interface ProviderQuery {
  query: string;
  biasLat: number | null;
  biasLon: number | null;
  countryCode: string | null;
  maxResults?: number;
}

export interface GeocodingProvider {
  id: ProviderId;
  minIntervalMs: number;
  search(query: ProviderQuery): Promise<GeoCandidate[]>;
}

export interface ResolvedPlace {
  key: string;
  episodeId: string;
  name: string;
  rawName: string;
  hintTown: string;
  isWinner: boolean;
  lat: number | null;
  lon: number | null;
  address: string | null;
  city: string | null;
  region: string | null;
  postalCode: string | null;
  countryCode: string | null;
  matchedName: string | null;
  provider: ProviderId | null;
  precision: PlacePrecision;
  confidence: PlaceConfidence;
  confidenceScore: number;
  distanceFromAreaKm: number | null;
  verifiedBy: ProviderId[];
  updatedAt: string;
}

export interface PlacesStats {
  total: number;
  exact: number;
  approx: number;
  fallback: number;
  winnersTotal: number;
  winnersResolved: number;
  byProvider: Record<string, number>;
}

export interface PlacesDataset {
  version: 1;
  generatedAt: string;
  stats: PlacesStats;
  places: Record<string, ResolvedPlace>;
}

export interface ManualOverride {
  lat: number;
  lon: number;
  address: string;
  city?: string;
  region?: string;
  postalCode?: string;
  countryCode?: string;
  note?: string;
}
