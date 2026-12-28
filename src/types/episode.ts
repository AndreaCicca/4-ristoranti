export interface RawEpisode {
  Anno: string;
  Stagione: string;
  Puntata: string;
  Location: string;
  Tema: string;
  Prima_visione: string;
  'Categoria speciale'?: string | null;
  Concorrenti: string;
  Vincitore: string;
  Titolare: string;
  Latitude: number | null;
  Longitude: number | null;
}

export interface Episode {
  id: string;
  yearNum: number;
  seasonNum: number;
  episodeNum: number;
  seasonCode: string;
  code: string;
  location: string;
  tema: string;
  primaVisioneRaw: string;
  airDate: Date | null;
  airDateIso: string;
  formattedDate: string;
  categoriaSpeciale: string;
  competitors: string[];
  winner: string;
  owner: string;
  lat: number | null;
  lon: number | null;
  hasCoords: boolean;
  isAbroad: boolean;
  isNationalSpecial: boolean;
}

export interface LocationGroup {
  key: string;
  label: string;
  lat: number;
  lon: number;
  isAbroad: boolean;
  episodes: Episode[];
}

export type ViewMode = 'atlas' | 'archive' | 'nearest' | 'concierge';
export type MapMode = 'winners' | 'restaurants' | 'locations';
export type MapScope = 'italy' | 'abroad' | 'all';
export type ArchiveScope = 'all' | 'italy' | 'abroad' | 'unmapped';
export type ArchiveSort =
  | 'recent'
  | 'oldest'
  | 'location-asc'
  | 'winner-asc';
export type ThemeMode = 'light' | 'dark';

export interface ConciergeSuggestion {
  episode: Episode;
  score: number;
  reasons: string[];
}

export interface SeasonStat {
  seasonNum: number;
  count: number;
  yearLabel: string;
  abroadCount: number;
  specialCount: number;
}

export interface CityStat {
  label: string;
  key: string;
  count: number;
  group: LocationGroup;
}

export interface DatasetStats {
  totalEpisodes: number;
  totalSeasons: number;
  totalCompetitors: number;
  mappedEpisodes: number;
  uniqueLocations: number;
  abroadEpisodes: number;
  unmappedEpisodes: number;
  nationalSpecialEpisodes: number;
  specialCategoriesCount: number;
  yearRange: string;
  seasonStats: SeasonStat[];
  topCities: CityStat[];
}

export interface EditorialNote {
  category: string;
  metric: string;
  title: string;
  body: string;
}

export interface EditorialNarrative {
  eyebrowBadge: string;
  periodTag: string;
  headline: string;
  pulseLabel: string;
  pulseValue: string;
  pulseDelta: string;
  pulseCaption: string;
  paragraphs: string[];
  notes: EditorialNote[];
  mood: 'expanding' | 'stable' | 'focused';
}
