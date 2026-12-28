import rawData from '../../data/4ristoranti.json';
import type {
  DatasetStats,
  EditorialNarrative,
  Episode,
  RawEpisode,
  SeasonStat
} from '../types/episode.ts';
import { groupEpisodesByCoordinate } from './geo.ts';

const SHORT_MONTHS: Record<string, number> = {
  gen: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  mag: 4,
  giu: 5,
  lug: 6,
  ago: 7,
  set: 8,
  ott: 9,
  nov: 10,
  dic: 11
};

const FULL_MONTHS: Record<string, number> = {
  gennaio: 0,
  febbraio: 1,
  marzo: 2,
  aprile: 3,
  maggio: 4,
  giugno: 5,
  luglio: 6,
  agosto: 7,
  settembre: 8,
  ottobre: 9,
  novembre: 10,
  dicembre: 11
};

export function parseItalianDate(raw: string): Date | null {
  const cleaned = raw.trim().replace(/[º°]/g, '');
  if (!cleaned) return null;

  // Format 1: "04-mar-15"
  const shortMatch = cleaned.match(/^(\d{1,2})-([a-zà-ü]{3})-(\d{2})$/i);
  if (shortMatch) {
    const day = Number(shortMatch[1]);
    const month = SHORT_MONTHS[shortMatch[2].toLowerCase()];
    const year = 2000 + Number(shortMatch[3]);
    if (month !== undefined && day >= 1 && day <= 31) {
      const date = new Date(Date.UTC(year, month, day));
      if (!Number.isNaN(date.getTime())) return date;
    }
  }

  // Format 2: "1 aprile 2015", "22 dicembre 2024", "8 marzo 2026"
  const longMatch = cleaned.match(/^(\d{1,2})\s+([a-zà-ü]+)\s+(\d{4})$/i);
  if (longMatch) {
    const day = Number(longMatch[1]);
    const month = FULL_MONTHS[longMatch[2].toLowerCase()];
    const year = Number(longMatch[3]);
    if (month !== undefined && day >= 1 && day <= 31) {
      const date = new Date(Date.UTC(year, month, day));
      if (!Number.isNaN(date.getTime())) return date;
    }
  }

  return null;
}

function toIsoDate(date: Date | null): string {
  if (!date) return '';
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatDate(date: Date | null, fallback: string): string {
  if (!date) return fallback;
  // Use UTC timezone so the day never shifts by local offset
  return new Intl.DateTimeFormat('it-IT', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC'
  }).format(date);
}

export function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function normalizeRestaurantKey(value: string): string {
  return normalizeText(value)
    .replace(/\([^)]*\)/g, '')
    .replace(/[^a-z0-9]/g, '');
}

export function isWinnerCompetitor(competitor: string, winner: string): boolean {
  const c = normalizeRestaurantKey(competitor);
  const w = normalizeRestaurantKey(winner);
  if (!c || !w) return false;
  if (c === w) return true;
  if (c.length >= 4 && w.length >= 4 && (c.includes(w) || w.includes(c))) {
    return true;
  }
  return false;
}

export function isAbroadCoordinate(lat: number | null, lon: number | null): boolean {
  if (lat === null || lon === null) return false;
  return lat < 35 || lat > 47.5 || lon < 6.5 || lon > 19;
}

function buildEpisode(raw: RawEpisode): Episode {
  const yearNum = Number.parseInt(raw.Anno, 10) || 0;
  const seasonNum = Number.parseInt(raw.Stagione, 10) || 0;
  const episodeNum = Number.parseInt(raw.Puntata, 10) || 0;
  const airDate = parseItalianDate(raw.Prima_visione);
  const lat = typeof raw.Latitude === 'number' && Number.isFinite(raw.Latitude) ? raw.Latitude : null;
  const lon = typeof raw.Longitude === 'number' && Number.isFinite(raw.Longitude) ? raw.Longitude : null;
  const isNationalSpecial = raw.Location.trim().toLowerCase() === 'italia';
  const hasCoords = lat !== null && lon !== null && !isNationalSpecial;
  const isAbroad = hasCoords && isAbroadCoordinate(lat, lon);
  const competitors = raw.Concorrenti.split(',')
    .map((item) => item.trim())
    .filter(Boolean);

  return {
    id: `${raw.Anno}-${raw.Stagione}-${raw.Puntata}`,
    yearNum,
    seasonNum,
    episodeNum,
    seasonCode: `S${String(seasonNum).padStart(2, '0')}`,
    code: `S${String(seasonNum).padStart(2, '0')}·E${String(episodeNum).padStart(2, '0')}`,
    location: raw.Location.trim(),
    tema: raw.Tema.trim(),
    primaVisioneRaw: raw.Prima_visione.trim(),
    airDate,
    airDateIso: toIsoDate(airDate),
    formattedDate: formatDate(airDate, raw.Prima_visione.trim()),
    categoriaSpeciale: (raw['Categoria speciale'] ?? '').trim(),
    competitors,
    winner: raw.Vincitore.trim(),
    owner: raw.Titolare.trim(),
    lat,
    lon,
    hasCoords,
    isAbroad,
    isNationalSpecial
  };
}

export const EPISODES: Episode[] = (rawData as RawEpisode[])
  .map(buildEpisode)
  .sort((a, b) => a.seasonNum - b.seasonNum || a.episodeNum - b.episodeNum);

export const EPISODES_DESC: Episode[] = [...EPISODES].sort(
  (a, b) => b.seasonNum - a.seasonNum || b.episodeNum - a.episodeNum
);

export const ALL_SEASONS: number[] = Array.from(new Set(EPISODES.map((e) => e.seasonNum))).sort(
  (a, b) => b - a
);

export function getEpisodeById(id: string): Episode | undefined {
  return EPISODES.find((ep) => ep.id === id);
}

export function getSeasonYearLabel(episodes: Episode[]): string {
  const years = Array.from(new Set(episodes.map((e) => e.yearNum))).sort((a, b) => a - b);
  if (years.length === 0) return '—';
  if (years.length === 1) return String(years[0]);
  return `${years[0]}–${years[years.length - 1]}`;
}

export function googleMapsUrl(query: string, location: string): string {
  const q = encodeURIComponent(`${query} ${location}`.trim());
  return `https://www.google.com/maps/search/?api=1&query=${q}`;
}

export function appleMapsUrl(query: string, location: string): string {
  const q = encodeURIComponent(`${query} ${location}`.trim());
  return `https://maps.apple.com/?q=${q}`;
}

export function googleSearchUrl(query: string, location: string): string {
  const q = encodeURIComponent(`${query} ${location}`.trim());
  return `https://www.google.com/search?q=${q}`;
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function computeSeasonStats(allEpisodes: Episode[] = EPISODES): SeasonStat[] {
  const map = new Map<number, Episode[]>();
  for (const ep of allEpisodes) {
    const bucket = map.get(ep.seasonNum) ?? [];
    bucket.push(ep);
    map.set(ep.seasonNum, bucket);
  }
  return Array.from(map.entries())
    .sort((a, b) => b[0] - a[0])
    .map(([seasonNum, list]) => ({
      seasonNum,
      count: list.length,
      yearLabel: getSeasonYearLabel(list),
      abroadCount: list.filter((e) => e.isAbroad).length,
      specialCount: list.filter((e) => Boolean(e.categoriaSpeciale)).length
    }));
}

export function computeStats(episodes: Episode[]): DatasetStats {
  const groups = groupEpisodesByCoordinate(episodes);
  const seasonSet = new Set(episodes.map((e) => e.seasonNum));
  const specialSet = new Set(
    episodes.map((e) => e.categoriaSpeciale).filter(Boolean).map((c) => normalizeText(c))
  );
  const totalCompetitors = episodes.reduce((sum, e) => sum + e.competitors.length, 0);
  const mappedEpisodes = episodes.filter((e) => e.hasCoords).length;
  const abroadEpisodes = episodes.filter((e) => e.isAbroad).length;
  const nationalSpecialEpisodes = episodes.filter((e) => e.isNationalSpecial).length;
  const unmappedEpisodes = episodes.filter((e) => !e.hasCoords).length;

  const topCities = [...groups]
    .sort((a, b) => b.episodes.length - a.episodes.length || a.label.localeCompare(b.label, 'it'))
    .slice(0, 8)
    .map((group) => ({
      label: group.label,
      key: group.key,
      count: group.episodes.length,
      group
    }));

  return {
    totalEpisodes: episodes.length,
    totalSeasons: seasonSet.size,
    totalCompetitors,
    mappedEpisodes,
    uniqueLocations: groups.length,
    abroadEpisodes,
    unmappedEpisodes,
    nationalSpecialEpisodes,
    specialCategoriesCount: specialSet.size,
    yearRange: getSeasonYearLabel(episodes),
    seasonStats: computeSeasonStats(EPISODES),
    topCities
  };
}

export function buildEditorialNarrative(
  episodes: Episode[],
  stats: DatasetStats,
  selectedSeason: number | null
): EditorialNarrative {
  const sortedDesc = [...episodes].sort(
    (a, b) => b.seasonNum - a.seasonNum || b.episodeNum - a.episodeNum
  );
  const latest = sortedDesc[0];
  const oldest = sortedDesc[sortedDesc.length - 1];
  const abroadList = sortedDesc.filter((e) => e.isAbroad);
  const nationalList = sortedDesc.filter((e) => e.isNationalSpecial);
  const specialExamples = Array.from(
    new Set(sortedDesc.map((e) => e.categoriaSpeciale).filter(Boolean))
  ).slice(0, 4);

  if (selectedSeason === null) {
    const topCity = stats.topCities[0];
    const secondCity = stats.topCities[1];
    const abroadNames = abroadList.map((e) => e.location).join(', ');

    return {
      eyebrowBadge: 'Archivio completo',
      periodTag: `${stats.yearRange} · ${stats.totalSeasons} stagioni`,
      headline: `Dal nord al sud, ${stats.totalSeasons} stagioni di sfide a tavola.`,
      pulseLabel: 'RISTORANTI IN GARA',
      pulseValue: String(stats.totalCompetitors),
      pulseDelta: `${stats.totalEpisodes} puntate`,
      pulseCaption: `${stats.uniqueLocations} coordinate distinte mappate`,
      mood: 'expanding',
      paragraphs: [
        `Dal debutto di ${oldest ? `${oldest.location} (${oldest.formattedDate})` : 'Milano (4 marzo 2015)'} fino a ${latest ? `${latest.location} (${latest.formattedDate})` : 'oggi'}, 4 Ristoranti ha costruito un atlante capillare della ristorazione italiana: ${stats.totalEpisodes} puntate, ${stats.totalCompetitors} insegne messe alla prova e ${stats.totalSeasons} stagioni raccontate tra location, menu, servizio, conto e categoria speciale.`,
        `La geografia del programma concentra il baricentro su ${topCity ? `${topCity.label} (${topCity.count} tappe)` : 'Milano'}${secondCity ? ` e ${secondCity.label} (${secondCity.count})` : ''}, ma esce spesso dalle metropoli per seguire valli, borghi, litorali e cucine di frontiera. Sei sfide hanno superato il confine italiano: ${abroadNames}.`,
        `A partire dalle stagioni centrali, il piatto «special» ha trasformato ogni puntata in una piccola monografia regionale: ${stats.specialCategoriesCount} categorie distinte censite nell'archivio, tra cui ${specialExamples.join(', ')}. Le ${stats.unmappedEpisodes} tappe ad area vasta o nazionali restano consultabili nell'archivio completo.`
      ],
      notes: [
        {
          category: 'Baricentro',
          metric: topCity ? `${topCity.count} tappe` : '—',
          title: topCity ? `${topCity.label} guida la classifica` : 'Metropoli protagoniste',
          body: secondCity
            ? `Seguono ${secondCity.label} (${secondCity.count}) e ${stats.topCities[2]?.label ?? 'altri capoluoghi'} (${stats.topCities[2]?.count ?? 0}).`
            : 'Le grandi città ospitano più edizioni tematiche.'
        },
        {
          category: 'Fuori confine',
          metric: `${stats.abroadEpisodes} episodi`,
          title: 'Le trasferte internazionali',
          body: abroadNames || 'Nessuna trasferta estera nel filtro attuale.'
        },
        {
          category: 'Speciali',
          metric: `${stats.specialCategoriesCount} piatti`,
          title: 'Il fattore «Categoria speciale»',
          body: 'Piatti bandiera e tecniche locali assegnano i punti decisivi nel finale di puntata.'
        },
        {
          category: 'Copertura',
          metric: `${stats.mappedEpisodes}/${stats.totalEpisodes}`,
          title: 'Tappe georeferenziate',
          body: `${stats.unmappedEpisodes} puntate coprono intere aree o speciali nazionali (${nationalList.length} "Italia").`
        }
      ]
    };
  }

  const seasonCount = episodes.length;
  const firstDate = oldest ? oldest.formattedDate : '—';
  const lastDate = latest ? latest.formattedDate : '—';
  const seasonLocations = sortedDesc.map((e) => e.location);
  const previewLocs = seasonLocations.slice(0, 5).join(', ');
  const seasonAbroad = abroadList.map((e) => e.location);

  return {
    eyebrowBadge: `Stagione ${selectedSeason}`,
    periodTag: `${stats.yearRange} · ${seasonCount} puntate`,
    headline: `Stagione ${selectedSeason}: ${seasonCount} tappe tra ${oldest?.location ?? 'Italia'} e ${latest?.location ?? 'Italia'}.`,
    pulseLabel: 'INSEGNE IN GARA',
    pulseValue: String(stats.totalCompetitors),
    pulseDelta: `${seasonCount} puntate`,
    pulseCaption: `${stats.mappedEpisodes} georeferenziate sulla mappa`,
    mood: 'focused',
    paragraphs: [
      `Messa in onda tra ${firstDate} e ${lastDate}, la stagione ${selectedSeason} attraversa ${seasonCount} location — tra cui ${previewLocs}${seasonLocations.length > 5 ? ' e altre ancora' : ''} — portando in tavola ${stats.totalCompetitors} ristoranti concorrenti.`,
      specialExamples.length > 0
        ? `Il filo conduttore gastronomico passa dalle categorie speciali introdotte lungo il percorso, come ${specialExamples.join(', ')}. Ogni tappa mette a confronto quattro visioni diverse dello stesso territorio.`
        : `In questa stagione l'attenzione si concentra integralmente sui quattro voti classici: location, menu, servizio e conto, con l'aggiunta del bonus finale di Alessandro Borghese.`,
      seasonAbroad.length > 0
        ? `Il viaggio include anche una tappa oltre confine: ${seasonAbroad.join(', ')}.`
        : nationalList.length > 0
          ? `Questa annata include ${nationalList.length} speciali di respiro nazionale (${nationalList.map((e) => e.tema).join('; ')}).`
          : `Tutte le sfide selezionate si svolgono su territorio italiano, dal centro storico alle aree di provincia.`
    ],
    notes: [
      {
        category: 'Apertura',
        metric: oldest?.code ?? '—',
        title: oldest?.location ?? '—',
        body: oldest ? `${oldest.tema}. Vince ${oldest.winner} (${oldest.owner}).` : ''
      },
      {
        category: 'Chiusura',
        metric: latest?.code ?? '—',
        title: latest?.location ?? '—',
        body: latest ? `${latest.tema}. Vince ${latest.winner} (${latest.owner}).` : ''
      },
      {
        category: 'Special',
        metric: `${stats.specialCategoriesCount}`,
        title: 'Categorie speciali nella stagione',
        body: specialExamples.length > 0 ? specialExamples.join(' · ') : 'Nessuna categoria speciale registrata.'
      },
      {
        category: 'Mappa',
        metric: `${stats.mappedEpisodes}/${seasonCount}`,
        title: 'Tappe posizionabili',
        body:
          stats.unmappedEpisodes > 0
            ? `${stats.unmappedEpisodes} episodi di questa stagione sono visibili nell'Archivio (area vasta o nazionale).`
            : 'Tutte le puntate della stagione sono posizionate sulla mappa.'
      }
    ]
  };
}

function escapeCsvCell(value: string): string {
  if (/[",\n\r;]/.test(value)) {
    return `"${value.replaceAll('"', '""')}"`;
  }
  return value;
}

export function episodesToCsv(episodes: Episode[]): string {
  const header = [
    'Stagione',
    'Puntata',
    'Anno',
    'Prima visione',
    'Location',
    'Tema',
    'Categoria speciale',
    'Vincitore',
    'Titolare',
    'Concorrenti',
    'Latitudine',
    'Longitudine'
  ];
  const rows = episodes.map((e) =>
    [
      String(e.seasonNum),
      String(e.episodeNum),
      String(e.yearNum),
      e.formattedDate,
      e.location,
      e.tema,
      e.categoriaSpeciale,
      e.winner,
      e.owner,
      e.competitors.join(' | '),
      e.lat === null ? '' : String(e.lat),
      e.lon === null ? '' : String(e.lon)
    ]
      .map(escapeCsvCell)
      .join(';')
  );
  return '\uFEFF' + [header.join(';'), ...rows].join('\r\n');
}
