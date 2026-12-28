import type { ConciergeSuggestion, Episode } from '../types/episode.ts';
import { normalizeText } from './episodes.ts';

export const QUICK_PROMPTS: string[] = [
  'Cena romantica a Milano',
  'Pesce fresco vista mare',
  'Cucina in alta quota',
  'Miglior pizza a Napoli',
  'Pasta fresca e trattoria tradizionale',
  "Sfide all'estero"
];

const STOPWORDS = new Set([
  'con',
  'per',
  'che',
  'una',
  'uno',
  'degli',
  'delle',
  'della',
  'dello',
  'dalla',
  'dallo',
  'nel',
  'nella',
  'nello',
  'sul',
  'sulla',
  'alla',
  'alle',
  'allo',
  'dei',
  'dal',
  'non',
  'piu',
  'dove',
  'vorrei',
  'cerco',
  'miglior',
  'migliore',
  'ristorante',
  'ristoranti',
  'locale',
  'locali',
  'cena',
  'pranzo',
  'atmosfera'
]);

interface ConceptCluster {
  label: string;
  triggers: string[];
  keywords: string[];
  bonus: number;
}

const CONCEPT_CLUSTERS: ConceptCluster[] = [
  {
    label: 'Mare e cucina di pesce',
    triggers: ['mare', 'pesce', 'costa', 'spiaggia', 'lido', 'porto', 'frutti', 'cozze'],
    keywords: ['mare', 'pesce', 'costa', 'isola', 'spiaggia', 'trabocchi', 'porto', 'riviera', 'golfo', 'cozze', 'pescatori', 'granchio', 'pesca', 'tonno', 'spada', 'laguna'],
    bonus: 18
  },
  {
    label: 'Montagna e alta quota',
    triggers: ['montagna', 'quota', 'neve', 'rifugio', 'baita', 'alpi', 'dolomiti', 'sci'],
    keywords: ['montagna', 'alta quota', 'rifugio', 'malga', 'valle', 'alpi', 'dolomiti', 'baita', 'polenta', 'alpino', 'gran sasso', 'val'],
    bonus: 20
  },
  {
    label: 'Pizza e forni contemporanei',
    triggers: ['pizza', 'pizzeria', 'impasto', 'margherita', 'lievito'],
    keywords: ['pizza', 'pizzeria', 'impasto', 'forno'],
    bonus: 26
  },
  {
    label: 'Pasta e tradizione regionale',
    triggers: ['pasta', 'trattoria', 'osteria', 'piola', 'tradizione', 'tradizionale', 'ragu', 'carbonara'],
    keywords: ['pasta', 'fresca', 'trattoria', 'osteria', 'piola', 'tradizione', 'tradizionale', 'ragu', 'carbonara', 'cacio', 'amatriciana', 'tortellini', 'tigelle', 'familiare', 'storico'],
    bonus: 18
  },
  {
    label: 'Carne, brace e tartufo',
    triggers: ['carne', 'brace', 'bistecca', 'tartufo', 'griglia', 'manzo', 'fiorentina'],
    keywords: ['carne', 'brace', 'tartufo', 'manzo', 'griglia', 'bistecca', 'pecora', 'salsiccia', 'carni', 'braceria'],
    bonus: 20
  },
  {
    label: 'Cena romantica e panoramica',
    triggers: ['romantica', 'romantico', 'coppia', 'vista', 'panorama', 'panoramica', 'elegante'],
    keywords: ['vista', 'panoram', 'elegante', 'terrazza', 'lago', 'mare', 'roof', 'design', 'chic', 'stellat', 'collina', 'laguna'],
    bonus: 14
  },
  {
    label: 'Cucina moderna, fusion ed etnica',
    triggers: ['moderna', 'moderno', 'fusion', 'etnico', 'contemporanea', 'sperimentale', 'giovane', 'sushi'],
    keywords: ['etnico', 'fusion', 'sperimentale', 'contemporane', 'modern', 'sushi', 'giovane', 'bistrot', 'street', 'trendy', 'design', 'stravagante'],
    bonus: 16
  },
  {
    label: 'Vino ed enoteca',
    triggers: ['vino', 'vini', 'enoteca', 'cantina', 'vigneti', 'chianti', 'barolo'],
    keywords: ['vino', 'vini', 'enoteca', 'cantina', 'vign', 'langhe', 'chianti', 'franciacorta', 'prosecco', 'oltrepo'],
    bonus: 20
  },
  {
    label: 'Dolci e pasticceria',
    triggers: ['dolce', 'dolci', 'dessert', 'pasticceria', 'gelato', 'cannolo'],
    keywords: ['dolce', 'dolci', 'pasticcer', 'cannol', 'tiramisu'],
    bonus: 18
  }
];

function tokenize(query: string): string[] {
  return normalizeText(query)
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 3 && !STOPWORDS.has(token));
}

export function generateSuggestions(
  query: string,
  episodes: Episode[],
  limit = 6
): ConciergeSuggestion[] {
  const clean = query.trim();
  if (!clean) return [];

  const normalizedQuery = normalizeText(clean);
  const tokens = tokenize(clean);
  const wantsAbroad =
    normalizedQuery.includes('estero') ||
    normalizedQuery.includes('europa') ||
    normalizedQuery.includes('fuori italia') ||
    normalizedQuery.includes('internazionale');

  const scored: Array<{ episode: Episode; rawScore: number; reasons: string[] }> = [];

  for (const episode of episodes) {
    const locNorm = normalizeText(episode.location);
    const temaNorm = normalizeText(episode.tema);
    const specNorm = normalizeText(episode.categoriaSpeciale);
    const winNorm = normalizeText(episode.winner);
    const ownerNorm = normalizeText(episode.owner);
    const compNorm = normalizeText(episode.competitors.join(' '));

    let rawScore = 0;
    const reasons = new Set<string>();

    if (wantsAbroad && episode.isAbroad) {
      rawScore += 42;
      reasons.add('Tappa internazionale');
    }

    for (const token of tokens) {
      let matched = false;
      if (locNorm.includes(token)) {
        rawScore += 32;
        reasons.add(`Match su location (${episode.location})`);
        matched = true;
      }
      if (specNorm && specNorm.includes(token)) {
        rawScore += 24;
        reasons.add(`Categoria speciale: ${episode.categoriaSpeciale}`);
        matched = true;
      }
      if (temaNorm.includes(token)) {
        rawScore += 18;
        reasons.add('Tema coerente');
        matched = true;
      }
      if (winNorm.includes(token) || compNorm.includes(token) || ownerNorm.includes(token)) {
        rawScore += 16;
        reasons.add('Ristorante o titolare citato');
        matched = true;
      }
      if (!matched) {
        // Light prefix fallback for Italian plurals/inflections
        const stem = token.slice(0, Math.max(4, token.length - 1));
        if (stem.length >= 4) {
          if (temaNorm.includes(stem) || specNorm.includes(stem)) {
            rawScore += 9;
            reasons.add('Affinità lessicale nel tema');
          }
        }
      }
    }

    const fullHaystack = `${locNorm} ${temaNorm} ${specNorm} ${winNorm} ${compNorm}`;
    for (const cluster of CONCEPT_CLUSTERS) {
      const triggered = cluster.triggers.some((t) => normalizedQuery.includes(t));
      if (!triggered) continue;
      if (cluster.keywords.some((kw) => fullHaystack.includes(kw))) {
        rawScore += cluster.bonus;
        reasons.add(cluster.label);
      }
    }

    if (rawScore > 0) {
      scored.push({
        episode,
        rawScore,
        reasons: Array.from(reasons).slice(0, 3)
      });
    }
  }

  scored.sort((a, b) => {
    if (b.rawScore !== a.rawScore) return b.rawScore - a.rawScore;
    if (b.episode.seasonNum !== a.episode.seasonNum) {
      return b.episode.seasonNum - a.episode.seasonNum;
    }
    return b.episode.episodeNum - a.episode.episodeNum;
  });

  const top = scored.slice(0, limit);
  if (top.length === 0) return [];

  const maxRaw = Math.max(top[0].rawScore, 36);
  return top.map((item) => ({
    episode: item.episode,
    score: Math.max(28, Math.min(99, Math.round((item.rawScore / maxRaw) * 96))),
    reasons: item.reasons.length > 0 ? item.reasons : ['Coerenza generale con la richiesta']
  }));
}
