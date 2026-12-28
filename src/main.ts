import './styles/main.css';
import type {
  ArchiveScope,
  ArchiveSort,
  Episode,
  MapMode,
  MapScope,
  ThemeMode,
  ViewMode
} from './types/episode.ts';
import {
  ALL_SEASONS,
  EPISODES,
  EPISODES_DESC,
  buildEditorialNarrative,
  computeSeasonStats,
  computeStats,
  episodesToCsv,
  escapeHtml,
  getEpisodeById,
  normalizeText
} from './lib/episodes.ts';
import {
  REFERENCE_CITIES,
  findNearestRestaurants,
  formatDistanceKm,
  groupEpisodesByCoordinate
} from './lib/geo.ts';
import {
  getEffectiveEpisodeCoords,
  getEpisodePlaces,
  getPlacesCoverageStats,
  isResolvedPlace
} from './lib/places.ts';
import { QUICK_PROMPTS, generateSuggestions } from './lib/concierge.ts';
import {
  AtlasMapController,
  NearestMapController,
  type MapRestaurantMarkerItem
} from './components/mapView.ts';
import { EpisodeDrawer } from './components/drawer.ts';

interface AppState {
  view: ViewMode;
  theme: ThemeMode;
  selectedSeason: number | null;
  mapMode: MapMode;
  mapScope: MapScope;
  archiveSearch: string;
  archiveScope: ArchiveScope;
  archiveSeason: number | null;
  archiveSort: ArchiveSort;
  archiveGroupBySeason: boolean;
  nearestOrigin: { label: string; lat: number; lon: number; isGps: boolean };
  conciergeQuery: string;
}

const VIEW_WASHES: Record<ViewMode, [string, string, string]> = {
  atlas: ['#d96b43', '#b58c38', '#4f7752'],
  archive: ['#b58c38', '#52657a', '#b85332'],
  nearest: ['#2f7d8f', '#4f7752', '#c89b4b'],
  concierge: ['#c43723', '#3b5fa6', '#b58c38']
};

const ALL_SEASON_STATS = computeSeasonStats(EPISODES);

function detectInitialTheme(): ThemeMode {
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

const state: AppState = {
  view: 'atlas',
  theme: detectInitialTheme(),
  selectedSeason: null,
  mapMode: 'winners',
  mapScope: 'italy',
  archiveSearch: '',
  archiveScope: 'all',
  archiveSeason: null,
  archiveSort: 'recent',
  archiveGroupBySeason: true,
  nearestOrigin: {
    label: REFERENCE_CITIES[0].name,
    lat: REFERENCE_CITIES[0].lat,
    lon: REFERENCE_CITIES[0].lon,
    isGps: false
  },
  conciergeQuery: 'Cena romantica a Milano'
};

// Controllers
const atlasMap = new AtlasMapController(requireEl('atlasMap'), state.theme);
const nearestMap = new NearestMapController(requireEl('nearestMap'), state.theme);

const drawer = new EpisodeDrawer({
  onLocateOnMap(episode) {
    state.selectedSeason = null;
    state.mapMode = 'restaurants';
    state.mapScope = episode.isAbroad ? 'abroad' : 'all';
    setView('atlas');
    renderAtlas();

    const resolved = getEpisodePlaces(episode).filter(isResolvedPlace);
    requestAnimationFrame(() => {
      if (resolved.length > 0) {
        atlasMap.focusPoints(resolved.map((p) => [p.lat as number, p.lon as number]));
      } else {
        atlasMap.focusEpisode(episode);
      }
    });
  },
  onLocatePlaceOnMap(episode, place) {
    if (!isResolvedPlace(place)) return;
    state.selectedSeason = null;
    state.mapMode = 'restaurants';
    state.mapScope = episode.isAbroad ? 'abroad' : 'all';
    setView('atlas');
    renderAtlas();
    requestAnimationFrame(() => {
      atlasMap.focusPoint(place.lat as number, place.lon as number, 15);
    });
  },
  onCopyLink(episode) {
    const url = `${window.location.origin}${window.location.pathname}#ep=${encodeURIComponent(episode.id)}`;
    window.history.replaceState(null, '', `#ep=${encodeURIComponent(episode.id)}`);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard
        .writeText(url)
        .then(() => showToast(`Link copiato: ${episode.location} (${episode.code})`))
        .catch(() => showToast(`Link aggiornato nell'URL (${episode.code})`));
    } else {
      showToast(`Link aggiornato nell'URL (${episode.code})`);
    }
  }
});

let toastTimer: number | null = null;
let searchDebounceTimer: number | null = null;

function requireEl(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Elemento #${id} mancante`);
  return el;
}

function showToast(message: string): void {
  const toast = requireEl('toast');
  toast.textContent = message;
  toast.classList.remove('hidden');
  if (toastTimer !== null) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toast.classList.add('hidden');
  }, 2600);
}

function applyTheme(theme: ThemeMode, persist = true): void {
  state.theme = theme;
  document.documentElement.dataset.theme = theme;
  if (persist) {
    try {
      window.localStorage.setItem('4r_theme', theme);
    } catch {
      // Ignore storage errors
    }
  }

  const btn = requireEl('themeToggleBtn');
  const label = btn.querySelector('.theme-toggle-label');
  const isDark = theme === 'dark';
  btn.setAttribute('aria-pressed', String(isDark));
  btn.setAttribute('aria-label', isDark ? 'Attiva modalità chiara' : 'Attiva modalità scura');
  if (label) label.textContent = isDark ? 'Chiaro' : 'Scuro';

  atlasMap.setTheme(theme);
  nearestMap.setTheme(theme);
}

function applyViewWashes(view: ViewMode): void {
  const [w1, w2, w3] = VIEW_WASHES[view];
  const root = document.documentElement.style;
  root.setProperty('--wash-1', w1);
  root.setProperty('--wash-2', w2);
  root.setProperty('--wash-3', w3);
}

function setView(view: ViewMode): void {
  state.view = view;
  applyViewWashes(view);

  document.querySelectorAll<HTMLButtonElement>('#viewModeSwitcher .mode-btn').forEach((btn) => {
    const active = btn.dataset.view === view;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });

  requireEl('atlasView').classList.toggle('hidden', view !== 'atlas');
  requireEl('archiveView').classList.toggle('hidden', view !== 'archive');
  requireEl('nearestView').classList.toggle('hidden', view !== 'nearest');
  requireEl('conciergeView').classList.toggle('hidden', view !== 'concierge');
  requireEl('seasonStripSection').classList.toggle('hidden', view !== 'atlas');

  if (view === 'atlas') {
    atlasMap.invalidateSize();
  } else if (view === 'archive') {
    renderArchive();
  } else if (view === 'nearest') {
    renderNearest();
    nearestMap.invalidateSize();
  } else if (view === 'concierge') {
    renderConcierge();
  }
}

function getAtlasEpisodes(): Episode[] {
  if (state.selectedSeason === null) return EPISODES;
  return EPISODES.filter((ep) => ep.seasonNum === state.selectedSeason);
}

function buildRestaurantMarkers(episodes: Episode[], onlyWinners: boolean): MapRestaurantMarkerItem[] {
  const items: MapRestaurantMarkerItem[] = [];

  for (const episode of episodes) {
    const places = getEpisodePlaces(episode);
    if (onlyWinners) {
      const winnerPlace = places.find((p) => p.isWinner);
      if (isResolvedPlace(winnerPlace)) {
        items.push({
          id: winnerPlace.key,
          episode,
          place: winnerPlace,
          name: winnerPlace.name,
          address: winnerPlace.address || '',
          lat: winnerPlace.lat as number,
          lon: winnerPlace.lon as number,
          isWinner: true,
          isExact: winnerPlace.precision === 'exact',
          isApprox: winnerPlace.precision === 'approx',
          isAbroad: episode.isAbroad
        });
      } else {
        const eff = getEffectiveEpisodeCoords(episode);
        if (eff) {
          items.push({
            id: `${episode.id}::winner-fallback`,
            episode,
            place: winnerPlace ?? null,
            name: episode.winner,
            address: eff.place?.address ? `Area tappa · ${eff.place.address}` : '',
            lat: eff.lat,
            lon: eff.lon,
            isWinner: true,
            isExact: false,
            isApprox: Boolean(eff.place),
            isAbroad: episode.isAbroad
          });
        }
      }
      continue;
    }

    for (const place of places) {
      if (!isResolvedPlace(place)) continue;
      items.push({
        id: place.key,
        episode,
        place,
        name: place.name,
        address: place.address || '',
        lat: place.lat as number,
        lon: place.lon as number,
        isWinner: place.isWinner,
        isExact: place.precision === 'exact',
        isApprox: place.precision === 'approx',
        isAbroad: episode.isAbroad
      });
    }
  }

  return items;
}

function renderSeasonStrip(): void {
  const track = requireEl('seasonStripTrack');
  const allChip = `
    <button type="button" class="season-chip ${state.selectedSeason === null ? 'active' : ''}" data-season="ALL">
      <span class="season-chip-code">Tutte</span>
      <span class="season-chip-meta">${EPISODES.length} ep.</span>
    </button>
  `;
  const seasonChips = ALL_SEASON_STATS.map(
    (s) => `
      <button type="button" class="season-chip ${state.selectedSeason === s.seasonNum ? 'active' : ''}" data-season="${s.seasonNum}">
        <span class="season-chip-code">S${String(s.seasonNum).padStart(2, '0')}</span>
        <span class="season-chip-meta">${escapeHtml(s.yearLabel)} · ${s.count}</span>
      </button>
    `
  ).join('');

  track.innerHTML = allChip + seasonChips;

  track.querySelectorAll<HTMLButtonElement>('[data-season]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const val = btn.dataset.season;
      state.selectedSeason = val === 'ALL' || !val ? null : Number(val);
      if (state.selectedSeason !== null) {
        const subset = getAtlasEpisodes();
        const hasAbroad = subset.some((e) => e.isAbroad);
        if (state.mapScope === 'abroad' && !hasAbroad) {
          state.mapScope = 'italy';
        }
      }
      renderAtlas();
    });
  });

  const hint = requireEl('seasonStripHint');
  hint.textContent =
    state.selectedSeason === null
      ? `Mostrando tutte le ${ALL_SEASONS.length} stagioni · clicca una stagione per filtrare`
      : `Stagione ${state.selectedSeason} attiva · clicca "Tutte" per tornare all'atlante completo`;
}

function renderAtlas(): void {
  renderSeasonStrip();

  const episodes = getAtlasEpisodes();
  const stats = computeStats(episodes);
  const coverage = getPlacesCoverageStats(episodes);
  const narrative = buildEditorialNarrative(episodes, stats, state.selectedSeason);

  const hero = requireEl('editorialHero');
  hero.dataset.mood = narrative.mood;
  requireEl('heroBadge').textContent = narrative.eyebrowBadge;
  requireEl('heroPeriodTag').textContent = narrative.periodTag;
  requireEl('atlasHeadline').textContent = narrative.headline;
  requireEl('heroPulseLabel').textContent = narrative.pulseLabel;
  requireEl('heroPulseValue').textContent = narrative.pulseValue;
  requireEl('heroPulseDelta').textContent = narrative.pulseDelta;
  requireEl('heroPulseCaption').textContent = narrative.pulseCaption;

  requireEl('kpiEpisodes').textContent = String(stats.totalEpisodes);
  requireEl('kpiEpisodesSub').textContent =
    state.selectedSeason === null
      ? `In ${stats.totalSeasons} stagioni (${stats.yearRange})`
      : `Anno ${stats.yearRange}`;
  requireEl('kpiLocations').textContent = `${coverage.resolved}/${coverage.total}`;
  requireEl('kpiLocationsSub').textContent =
    `${coverage.winnersResolved}/${coverage.winnersTotal} vincitori verificati`;
  requireEl('kpiCompetitors').textContent = String(stats.totalCompetitors);
  requireEl('kpiAbroad').textContent = String(stats.abroadEpisodes);
  requireEl('kpiAbroadSub').textContent =
    stats.abroadEpisodes === 1 ? 'Sfida fuori Italia' : 'Sfide fuori Italia';
  requireEl('kpiSpecials').textContent = String(stats.specialCategoriesCount);

  // Coverage badge
  requireEl('mapCoverageBadge').textContent =
    `${coverage.resolved}/${coverage.total} indirizzi trovati`;

  // Map mode & scope buttons
  document.querySelectorAll<HTMLButtonElement>('#mapModeGroup .seg-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.mode === state.mapMode);
  });

  const abroadBtn = requireEl('mapScopeAbroadBtn');
  abroadBtn.textContent = stats.abroadEpisodes > 0 ? `Estero (${stats.abroadEpisodes})` : 'Estero';

  document.querySelectorAll<HTMLButtonElement>('#mapScopeGroup .seg-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.scope === state.mapScope);
  });

  const unmappedEffectiveCount = episodes.filter((ep) => !getEffectiveEpisodeCoords(ep)).length;
  const unmappedBtn = requireEl('openUnmappedBtn');
  const unmappedLabel = requireEl('unmappedLinkLabel');
  if (unmappedEffectiveCount > 0) {
    unmappedBtn.classList.remove('hidden');
    unmappedLabel.textContent =
      unmappedEffectiveCount === 1
        ? '1 senza coordinate →'
        : `${unmappedEffectiveCount} senza coordinate →`;
  } else {
    unmappedBtn.classList.add('hidden');
  }

  const indexTitle = requireEl('mapIndexTitle');
  const indexList = requireEl('mapIndexList');

  if (state.mapMode === 'locations') {
    const allGroups = groupEpisodesByCoordinate(episodes);
    const visibleGroups =
      state.mapScope === 'italy'
        ? allGroups.filter((g) => !g.isAbroad)
        : state.mapScope === 'abroad'
          ? allGroups.filter((g) => g.isAbroad)
          : allGroups;

    atlasMap.renderGroups(visibleGroups, (group) => drawer.openGroup(group));
    atlasMap.fitScope(state.mapScope);

    indexTitle.textContent = 'TAPPE MAPPATE';
    requireEl('mapIndexCount').textContent = `${visibleGroups.length}`;
    if (visibleGroups.length === 0) {
      indexList.innerHTML = `<div class="empty-state"><p>Nessuna tappa mappata per questo filtro.</p></div>`;
    } else {
      indexList.innerHTML = visibleGroups
        .map(
          (g) => `
            <button type="button" class="map-index-item" data-group-key="${escapeHtml(g.key)}">
              <span class="map-index-loc">${escapeHtml(g.label)}</span>
              <span class="map-index-meta">${g.episodes.length > 1 ? `${g.episodes.length} ep.` : escapeHtml(g.episodes[0].code)}</span>
            </button>
          `
        )
        .join('');

      indexList.querySelectorAll<HTMLButtonElement>('[data-group-key]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const group = visibleGroups.find((g) => g.key === btn.dataset.groupKey);
          if (!group) return;
          atlasMap.focusEpisode(group.episodes[0]);
          drawer.openGroup(group);
        });
      });
    }
  } else {
    const onlyWinners = state.mapMode === 'winners';
    const rawItems = buildRestaurantMarkers(episodes, onlyWinners);
    const visibleItems =
      state.mapScope === 'italy'
        ? rawItems.filter((i) => !i.isAbroad)
        : state.mapScope === 'abroad'
          ? rawItems.filter((i) => i.isAbroad)
          : rawItems;

    visibleItems.sort((a, b) => a.name.localeCompare(b.name, 'it'));

    atlasMap.renderRestaurants(visibleItems, (item) => {
      drawer.openEpisode(item.episode, null, item.name);
    });
    atlasMap.fitScope(state.mapScope);

    indexTitle.textContent = onlyWinners ? 'VINCITORI MAPPATI' : 'RISTORANTI MAPPATI';
    requireEl('mapIndexCount').textContent = `${visibleItems.length}`;

    if (visibleItems.length === 0) {
      indexList.innerHTML = `<div class="empty-state"><p>Nessun ristorante mappato per questo filtro.</p></div>`;
    } else {
      indexList.innerHTML = visibleItems
        .map((item) => {
          const dotClass = item.isExact
            ? 'is-exact'
            : item.isApprox
              ? 'is-approx'
              : 'is-episode-fallback';
          const titleLabel = item.isExact
            ? 'Indirizzo verificato'
            : item.isApprox
              ? 'Posizione stimata'
              : 'Solo coordinate tappa';
          return `
            <button type="button" class="map-index-item" data-place-id="${escapeHtml(item.id)}">
              <span class="map-index-item-main">
                <span class="precision-dot ${dotClass}" title="${titleLabel}"></span>
                <span class="map-index-loc">${escapeHtml(item.name)}</span>
              </span>
              <span class="map-index-meta">${escapeHtml(item.episode.location)}</span>
            </button>
          `;
        })
        .join('');

      indexList.querySelectorAll<HTMLButtonElement>('[data-place-id]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const item = visibleItems.find((i) => i.id === btn.dataset.placeId);
          if (!item) return;
          atlasMap.focusPoint(item.lat, item.lon, 15);
          drawer.openEpisode(item.episode, null, item.name);
        });
      });
    }
  }

  // Prose & marginalia
  requireEl('atlasProse').innerHTML = narrative.paragraphs
    .map((p) => `<p>${escapeHtml(p)}</p>`)
    .join('');

  requireEl('atlasNotes').innerHTML = narrative.notes
    .map(
      (note) => `
        <article class="insight-card">
          <div class="insight-top">
            <span class="insight-cat">${escapeHtml(note.category)}</span>
            <span class="insight-metric">${escapeHtml(note.metric)}</span>
          </div>
          <h4 class="insight-title">${escapeHtml(note.title)}</h4>
          <p class="insight-body">${escapeHtml(note.body)}</p>
        </article>
      `
    )
    .join('');

  // Bars: top cities (always computed on full dataset when on ALL, else active subset)
  const citySource = computeStats(episodes).topCities;
  const maxCity = Math.max(...citySource.map((c) => c.count), 1);
  const cityBars = requireEl('cityBars');
  cityBars.innerHTML = citySource
    .map((c) => {
      const pct = Math.round((c.count / maxCity) * 100);
      return `
        <button type="button" class="bar-row" data-bar-city="${escapeHtml(c.key)}">
          <span class="bar-row-label">${escapeHtml(c.label)}</span>
          <span class="bar-track"><span class="bar-fill" style="width:${pct}%"></span></span>
          <span class="bar-row-val">${c.count} ep.</span>
        </button>
      `;
    })
    .join('');

  cityBars.querySelectorAll<HTMLButtonElement>('[data-bar-city]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const city = citySource.find((c) => c.key === btn.dataset.barCity);
      if (city) drawer.openGroup(city.group);
    });
  });
}

function getFilteredArchiveEpisodes(): Episode[] {
  const query = normalizeText(state.archiveSearch);

  let list = EPISODES_DESC.filter((ep) => {
    if (state.archiveSeason !== null && ep.seasonNum !== state.archiveSeason) return false;
    if (state.archiveScope === 'italy' && (ep.isAbroad || ep.isNationalSpecial)) return false;
    if (state.archiveScope === 'abroad' && !ep.isAbroad) return false;
    if (state.archiveScope === 'unmapped' && getEffectiveEpisodeCoords(ep) !== null) return false;

    if (query) {
      const placesText = getEpisodePlaces(ep)
        .map((p) => `${p.address ?? ''} ${p.city ?? ''}`)
        .join(' ');
      const haystack = normalizeText(
        `${ep.location} ${ep.tema} ${ep.winner} ${ep.owner} ${ep.categoriaSpeciale} ${ep.competitors.join(' ')} ${placesText} ${ep.seasonNum} ${ep.yearNum} ${ep.code}`
      );
      if (!haystack.includes(query)) return false;
    }
    return true;
  });

  if (state.archiveSort === 'oldest') {
    list = [...list].sort((a, b) => a.seasonNum - b.seasonNum || a.episodeNum - b.episodeNum);
  } else if (state.archiveSort === 'location-asc') {
    list = [...list].sort((a, b) => a.location.localeCompare(b.location, 'it'));
  } else if (state.archiveSort === 'winner-asc') {
    list = [...list].sort((a, b) => a.winner.localeCompare(b.winner, 'it'));
  } else {
    list = [...list].sort((a, b) => b.seasonNum - a.seasonNum || b.episodeNum - a.episodeNum);
  }

  return list;
}

function renderEpisodeRowHtml(ep: Episode): string {
  const tags: string[] = [];
  if (ep.isAbroad) tags.push('<span class="badge badge-cyan">Estero</span>');
  if (ep.isNationalSpecial) tags.push('<span class="badge badge-violet">Italia</span>');
  if (!ep.hasCoords && !ep.isNationalSpecial) {
    tags.push('<span class="badge badge-neutral">Area</span>');
  }

  return `
    <tr tabindex="0" data-arch-ep="${escapeHtml(ep.id)}">
      <td class="ep-code">${escapeHtml(ep.code)}</td>
      <td>
        <div class="ep-location-wrap">
          <span class="ep-location">${escapeHtml(ep.location)}</span>
          ${tags.join('')}
        </div>
      </td>
      <td class="ep-tema">${escapeHtml(ep.tema)}</td>
      <td>
        <div class="ep-winner-cell">
          <span class="ep-winner">${escapeHtml(ep.winner)}</span>
          <span class="ep-owner">${escapeHtml(ep.owner)}</span>
        </div>
      </td>
      <td>${ep.categoriaSpeciale ? `<span class="badge badge-gold">${escapeHtml(ep.categoriaSpeciale)}</span>` : '<span class="ep-date">—</span>'}</td>
      <td class="ep-date">${escapeHtml(ep.formattedDate)}</td>
    </tr>
  `;
}

function renderTableBlock(rowsHtml: string): string {
  return `
    <div class="table-scroll">
      <table class="ep-table">
        <thead>
          <tr>
            <th>Cod.</th>
            <th>Location</th>
            <th>Tema della sfida</th>
            <th>Vincitore</th>
            <th>Categoria speciale</th>
            <th>Prima visione</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>
  `;
}

function renderArchive(): void {
  const list = getFilteredArchiveEpisodes();
  const stats = computeStats(list);

  requireEl('archKpiCount').textContent = String(stats.totalEpisodes);
  requireEl('archKpiCountSub').textContent = `Su ${EPISODES.length} totali`;
  requireEl('archKpiComp').textContent = String(stats.totalCompetitors);
  requireEl('archKpiSeasons').textContent = String(stats.totalSeasons);
  requireEl('archKpiYears').textContent = stats.yearRange;
  requireEl('archKpiSpecials').textContent = String(stats.specialCategoriesCount);

  const hasFilters =
    Boolean(state.archiveSearch.trim()) ||
    state.archiveScope !== 'all' ||
    state.archiveSeason !== null;
  requireEl('archiveResetBtn').classList.toggle('hidden', !hasFilters);
  requireEl('archiveSearchClearBtn').classList.toggle('hidden', !state.archiveSearch);

  document.querySelectorAll<HTMLButtonElement>('#archiveScopeGroup .seg-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.scope === state.archiveScope);
  });

  const seasonSelect = requireEl('archiveSeasonSelect') as HTMLSelectElement;
  seasonSelect.value = state.archiveSeason === null ? 'ALL' : String(state.archiveSeason);

  const sortSelect = requireEl('archiveSortSelect') as HTMLSelectElement;
  sortSelect.value = state.archiveSort;

  const groupToggle = requireEl('archiveGroupToggleBtn');
  groupToggle.setAttribute('aria-pressed', String(state.archiveGroupBySeason));

  const container = requireEl('archiveResults');
  if (list.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <h3>Nessuna puntata trovata</h3>
        <p>Prova a cambiare parole chiave o a reimpostare i filtri di ricerca.</p>
      </div>
    `;
    return;
  }

  const canGroup =
    state.archiveGroupBySeason &&
    (state.archiveSort === 'recent' || state.archiveSort === 'oldest');
  if (canGroup) {
    const groups = new Map<number, Episode[]>();
    for (const ep of list) {
      const bucket = groups.get(ep.seasonNum) ?? [];
      bucket.push(ep);
      groups.set(ep.seasonNum, bucket);
    }

    container.innerHTML = Array.from(groups.entries())
      .map(([seasonNum, items]) => {
        const yearSet = Array.from(new Set(items.map((e) => e.yearNum))).sort();
        const yearText =
          yearSet.length === 1 ? String(yearSet[0]) : `${yearSet[0]}–${yearSet[yearSet.length - 1]}`;
        return `
          <section class="season-group">
            <div class="season-group-head">
              <h3 class="season-group-title">Stagione ${seasonNum}</h3>
              <span class="season-group-meta mono">${escapeHtml(yearText)} · ${items.length} ${items.length === 1 ? 'puntata' : 'puntate'}</span>
            </div>
            ${renderTableBlock(items.map(renderEpisodeRowHtml).join(''))}
          </section>
        `;
      })
      .join('');
  } else {
    container.innerHTML = renderTableBlock(list.map(renderEpisodeRowHtml).join(''));
  }

  container.querySelectorAll<HTMLTableRowElement>('[data-arch-ep]').forEach((row) => {
    const open = () => {
      const ep = getEpisodeById(row.dataset.archEp ?? '');
      if (ep) drawer.openEpisode(ep);
    };
    row.addEventListener('click', open);
    row.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        open();
      }
    });
  });
}

function renderNearest(): void {
  const chipsContainer = requireEl('nearestCityChips');
  chipsContainer.innerHTML = REFERENCE_CITIES.map((city) => {
    const active = !state.nearestOrigin.isGps && state.nearestOrigin.label === city.name;
    return `
      <button type="button" class="cat-chip ${active ? 'active' : ''}" data-city-id="${city.id}">
        ${escapeHtml(city.name)}
      </button>
    `;
  }).join('');

  chipsContainer.querySelectorAll<HTMLButtonElement>('[data-city-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const city = REFERENCE_CITIES.find((c) => c.id === btn.dataset.cityId);
      if (!city) return;
      state.nearestOrigin = { label: city.name, lat: city.lat, lon: city.lon, isGps: false };
      renderNearest();
    });
  });

  const nearest = findNearestRestaurants(
    state.nearestOrigin.lat,
    state.nearestOrigin.lon,
    EPISODES,
    8
  );

  requireEl('nearestStatus').textContent = state.nearestOrigin.isGps
    ? `Partenza dalla tua posizione GPS (${state.nearestOrigin.lat.toFixed(3)}°, ${state.nearestOrigin.lon.toFixed(3)}°) · 8 ristoranti più vicini`
    : `Partenza da ${state.nearestOrigin.label} · 8 ristoranti più vicini su indirizzi reali`;

  nearestMap.renderNearest(state.nearestOrigin, nearest, (item) => {
    drawer.openEpisode(item.episode, null, item.displayName);
  });

  const listEl = requireEl('nearestList');
  listEl.innerHTML = nearest
    .map(
      (item, index) => `
        <button type="button" class="nearest-card" data-nearest-idx="${index}">
          <span class="nearest-rank">#${index + 1}</span>
          <div class="nearest-card-main">
            <span class="nearest-card-title">${escapeHtml(item.displayName)}</span>
            <span class="nearest-card-tema">${escapeHtml(item.subtitle)}</span>
            <span class="nearest-card-meta">${escapeHtml(item.episode.code)} · ${item.isWinner ? 'Vincitore' : 'Concorrente'} · ${escapeHtml(item.episode.location)}</span>
          </div>
          <span class="nearest-dist">${escapeHtml(formatDistanceKm(item.distanceKm))}</span>
        </button>
      `
    )
    .join('');

  listEl.querySelectorAll<HTMLButtonElement>('[data-nearest-idx]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.nearestIdx);
      const item = nearest[idx];
      if (item) drawer.openEpisode(item.episode, null, item.displayName);
    });
  });
}

function renderConcierge(): void {
  const input = requireEl('conciergeInput') as HTMLInputElement;
  input.value = state.conciergeQuery;

  const quickEl = requireEl('conciergeQuickPrompts');
  quickEl.innerHTML = QUICK_PROMPTS.map(
    (prompt) => `
      <button type="button" class="cat-chip ${state.conciergeQuery === prompt ? 'active' : ''}" data-quick-prompt="${escapeHtml(prompt)}">
        ${escapeHtml(prompt)}
      </button>
    `
  ).join('');

  quickEl.querySelectorAll<HTMLButtonElement>('[data-quick-prompt]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.conciergeQuery = btn.dataset.quickPrompt ?? '';
      renderConcierge();
    });
  });

  const resultsEl = requireEl('conciergeResults');
  const suggestions = generateSuggestions(state.conciergeQuery, EPISODES, 6);

  if (!state.conciergeQuery.trim()) {
    resultsEl.innerHTML = `
      <div class="empty-state">
        <h3>Scrivi cosa cerchi</h3>
        <p>Esempio: «pesce fresco vista mare», «osteria a Bologna», oppure seleziona un suggerimento qui sopra.</p>
      </div>
    `;
    return;
  }

  if (suggestions.length === 0) {
    resultsEl.innerHTML = `
      <div class="empty-state">
        <h3>Nessuna corrispondenza diretta</h3>
        <p>Prova termini più ampi come una città, «pizza», «pesce», «montagna» o «pasta».</p>
      </div>
    `;
    return;
  }

  resultsEl.innerHTML = suggestions
    .map(
      (item, index) => `
        <button type="button" class="concierge-card" data-conc-ep="${escapeHtml(item.episode.id)}">
          <div class="concierge-card-top">
            <div>
              <span class="mono" style="font-size:0.74rem;color:var(--ink-muted);margin-right:8px;">#${index + 1} · ${escapeHtml(item.episode.code)}</span>
              <span class="concierge-card-loc">${escapeHtml(item.episode.location)}</span>
            </div>
            <span class="concierge-score-val">Affinità ${item.score}/100</span>
          </div>
          <div class="concierge-score-track">
            <div class="concierge-score-fill" style="width:${item.score}%"></div>
          </div>
          <p class="concierge-card-tema">${escapeHtml(item.episode.tema)}</p>
          <div class="concierge-card-reasons">
            ${item.reasons.map((r) => `<span class="badge badge-neutral">${escapeHtml(r)}</span>`).join('')}
            ${
              item.episode.categoriaSpeciale
                ? `<span class="badge badge-gold">Special: ${escapeHtml(item.episode.categoriaSpeciale)}</span>`
                : ''
            }
          </div>
          <div class="concierge-card-foot">
            <span>Vincitore: <strong>${escapeHtml(item.episode.winner)}</strong> (${escapeHtml(item.episode.owner)})</span>
            <span>${escapeHtml(item.episode.formattedDate)}</span>
          </div>
        </button>
      `
    )
    .join('');

  resultsEl.querySelectorAll<HTMLButtonElement>('[data-conc-ep]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ep = getEpisodeById(btn.dataset.concEp ?? '');
      if (ep) drawer.openEpisode(ep);
    });
  });
}

function requestUserLocation(onSuccess: (lat: number, lon: number) => void): void {
  if (!('geolocation' in navigator)) {
    showToast('Geolocalizzazione non supportata dal browser.');
    return;
  }
  showToast('Richiesta posizione in corso...');
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      onSuccess(pos.coords.latitude, pos.coords.longitude);
    },
    (err) => {
      const msg =
        err.code === err.PERMISSION_DENIED
          ? 'Permesso posizione negato: puoi scegliere una città preset.'
          : 'Impossibile determinare la posizione attuale.';
      showToast(msg);
    },
    { enableHighAccuracy: false, timeout: 8000 }
  );
}

function populateArchiveSeasonSelect(): void {
  const select = requireEl('archiveSeasonSelect') as HTMLSelectElement;
  select.innerHTML =
    '<option value="ALL">Tutte le stagioni</option>' +
    ALL_SEASONS.map((s) => `<option value="${s}">Stagione ${s}</option>`).join('');
}

function openDeepLinkFromHash(): void {
  const hash = window.location.hash;
  const match = hash.match(/^#ep=(.+)$/);
  if (!match) return;
  const id = decodeURIComponent(match[1]);
  const ep = getEpisodeById(id);
  if (ep) drawer.openEpisode(ep);
}

function bindEvents(): void {
  // View switcher
  document.querySelectorAll<HTMLButtonElement>('#viewModeSwitcher .mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const view = btn.dataset.view as ViewMode | undefined;
      if (view) setView(view);
    });
  });

  // Theme toggle
  requireEl('themeToggleBtn').addEventListener('click', () => {
    applyTheme(state.theme === 'dark' ? 'light' : 'dark');
  });

  // Map mode (Vincitori / Tutti i ristoranti / Per località)
  document.querySelectorAll<HTMLButtonElement>('#mapModeGroup .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.mode as MapMode | undefined;
      if (!mode) return;
      state.mapMode = mode;
      renderAtlas();
    });
  });

  // Map scope
  document.querySelectorAll<HTMLButtonElement>('#mapScopeGroup .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const scope = btn.dataset.scope as MapScope | undefined;
      if (!scope) return;
      state.mapScope = scope;
      renderAtlas();
    });
  });

  // Unmapped shortcut
  requireEl('openUnmappedBtn').addEventListener('click', () => {
    state.archiveScope = 'unmapped';
    state.archiveSeason = state.selectedSeason;
    state.archiveSearch = '';
    (requireEl('archiveSearchInput') as HTMLInputElement).value = '';
    setView('archive');
  });

  // Atlas locate user
  requireEl('locateUserBtn').addEventListener('click', () => {
    requestUserLocation((lat, lon) => {
      atlasMap.showUserLocation(lat, lon);
      showToast('Mappa centrata sulla tua posizione.');
    });
  });

  // Archive search
  const archInput = requireEl('archiveSearchInput') as HTMLInputElement;
  archInput.addEventListener('input', () => {
    state.archiveSearch = archInput.value;
    if (searchDebounceTimer !== null) window.clearTimeout(searchDebounceTimer);
    searchDebounceTimer = window.setTimeout(() => renderArchive(), 120);
  });

  requireEl('archiveSearchClearBtn').addEventListener('click', () => {
    state.archiveSearch = '';
    archInput.value = '';
    renderArchive();
    archInput.focus();
  });

  // Archive scope
  document.querySelectorAll<HTMLButtonElement>('#archiveScopeGroup .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const scope = btn.dataset.scope as ArchiveScope | undefined;
      if (!scope) return;
      state.archiveScope = scope;
      renderArchive();
    });
  });

  // Archive selects
  (requireEl('archiveSeasonSelect') as HTMLSelectElement).addEventListener('change', (e) => {
    const val = (e.target as HTMLSelectElement).value;
    state.archiveSeason = val === 'ALL' ? null : Number(val);
    renderArchive();
  });

  (requireEl('archiveSortSelect') as HTMLSelectElement).addEventListener('change', (e) => {
    state.archiveSort = (e.target as HTMLSelectElement).value as ArchiveSort;
    renderArchive();
  });

  requireEl('archiveGroupToggleBtn').addEventListener('click', () => {
    state.archiveGroupBySeason = !state.archiveGroupBySeason;
    renderArchive();
  });

  requireEl('archiveResetBtn').addEventListener('click', () => {
    state.archiveSearch = '';
    state.archiveScope = 'all';
    state.archiveSeason = null;
    archInput.value = '';
    renderArchive();
  });

  requireEl('archiveExportCsvBtn').addEventListener('click', () => {
    const rows = getFilteredArchiveEpisodes();
    const csv = episodesToCsv(rows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `4-ristoranti-${rows.length}-puntate.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`Esportate ${rows.length} puntate in CSV.`);
  });

  // Nearest GPS
  requireEl('nearestGpsBtn').addEventListener('click', () => {
    requestUserLocation((lat, lon) => {
      state.nearestOrigin = { label: 'Posizione GPS', lat, lon, isGps: true };
      renderNearest();
      showToast('Distanze aggiornate dalla tua posizione.');
    });
  });

  // Concierge form
  requireEl('conciergeForm').addEventListener('submit', (e) => {
    e.preventDefault();
    state.conciergeQuery = (requireEl('conciergeInput') as HTMLInputElement).value;
    renderConcierge();
  });

  // Global keyboard shortcut: "/" opens Archive search
  window.addEventListener('keydown', (e) => {
    if (e.key !== '/' || drawer.isOpen()) return;
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    e.preventDefault();
    setView('archive');
    requestAnimationFrame(() => archInput.focus());
  });

  window.addEventListener('hashchange', openDeepLinkFromHash);
}

// Init
const initialStats = computeStats(EPISODES);
requireEl('datasetStatusText').textContent = `${EPISODES.length} puntate · ${ALL_SEASONS.length} stagioni`;
requireEl('conciergeSubtitle').textContent =
  `Descrivi una città, un piatto, un'atmosfera o un'occasione: il motore analizza localmente tutte le ${EPISODES.length} puntate e i ${initialStats.totalCompetitors} concorrenti.`;
requireEl('colophonNote').textContent =
  `4 Ristoranti · Atlante editoriale basato sul dataset locale ${initialStats.yearRange} (${EPISODES.length} puntate, ${ALL_SEASONS.length} stagioni).`;
populateArchiveSeasonSelect();
applyTheme(state.theme, false);
applyViewWashes(state.view);
bindEvents();
renderAtlas();
openDeepLinkFromHash();
