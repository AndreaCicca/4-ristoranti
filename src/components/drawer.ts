import type { Episode, LocationGroup } from '../types/episode.ts';
import type { ResolvedPlace } from '../types/places.ts';
import { escapeHtml, googleSearchUrl, isWinnerCompetitor } from '../lib/episodes.ts';
import {
  appleMapsPlaceUrl,
  getEpisodePlaces,
  getPlaceForCompetitor,
  getWinnerPlace,
  googleMapsPlaceUrl,
  isResolvedPlace,
  precisionLabel
} from '../lib/places.ts';

export interface DrawerCallbacks {
  onLocateOnMap: (episode: Episode) => void;
  onLocatePlaceOnMap: (episode: Episode, place: ResolvedPlace) => void;
  onCopyLink: (episode: Episode) => void;
}

function precisionBadgeClass(place: ResolvedPlace | undefined): string {
  if (!place || place.precision === 'episode-fallback') return 'badge-neutral';
  if (place.precision === 'exact') return 'badge-positive';
  return 'badge-cyan';
}

export class EpisodeDrawer {
  private backdrop: HTMLElement;
  private drawer: HTMLElement;
  private content: HTMLElement;
  private closeBtn: HTMLButtonElement;
  private callbacks: DrawerCallbacks;
  private lastFocused: HTMLElement | null = null;
  private expandedCompetitorIndex: number | null = null;
  private currentEpisode: Episode | null = null;
  private currentBackGroup: LocationGroup | null = null;

  constructor(callbacks: DrawerCallbacks) {
    this.callbacks = callbacks;
    this.backdrop = this.requireEl('drawerBackdrop');
    this.drawer = this.requireEl('episodeDrawer');
    this.content = this.requireEl('drawerContent');
    this.closeBtn = this.requireEl('closeDrawerBtn') as HTMLButtonElement;

    this.closeBtn.addEventListener('click', () => this.close());
    this.backdrop.addEventListener('click', () => this.close());
    window.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && !this.drawer.classList.contains('hidden')) {
        this.close();
      }
    });
  }

  private requireEl(id: string): HTMLElement {
    const el = document.getElementById(id);
    if (!el) throw new Error(`Elemento #${id} mancante nel DOM`);
    return el;
  }

  public isOpen(): boolean {
    return !this.drawer.classList.contains('hidden');
  }

  public openGroup(group: LocationGroup): void {
    if (group.episodes.length === 1) {
      this.openEpisode(group.episodes[0], null);
      return;
    }

    this.currentEpisode = null;
    this.currentBackGroup = group;
    this.expandedCompetitorIndex = null;
    this.show();

    const rowsHtml = group.episodes
      .map(
        (ep) => `
          <button type="button" class="drawer-group-item" data-ep-id="${escapeHtml(ep.id)}">
            <div class="drawer-group-head">
              <span class="mono drawer-group-code">${escapeHtml(ep.code)}</span>
              <span class="mono drawer-group-date">${escapeHtml(ep.formattedDate)}</span>
            </div>
            <p class="drawer-group-tema">${escapeHtml(ep.tema)}</p>
            <div class="drawer-group-foot">
              <span class="badge badge-gold">Vincitore: ${escapeHtml(ep.winner)}</span>
              ${
                ep.categoriaSpeciale
                  ? `<span class="badge badge-neutral">${escapeHtml(ep.categoriaSpeciale)}</span>`
                  : ''
              }
            </div>
          </button>
        `
      )
      .join('');

    this.content.innerHTML = `
      <div class="drawer-header">
        <div class="drawer-header-text">
          <div class="drawer-badges">
            <span class="badge badge-gold">${group.episodes.length} puntate</span>
            ${group.isAbroad ? '<span class="badge badge-cyan">Estero</span>' : '<span class="badge badge-neutral">Italia</span>'}
          </div>
          <h2 id="drawerTitle" class="drawer-title">${escapeHtml(group.label)}</h2>
          <p class="drawer-meta mono">${group.lat.toFixed(4)}° N, ${group.lon.toFixed(4)}° E</p>
        </div>
      </div>

      <div class="drawer-body">
        <p class="drawer-verdict">
          Seleziona una puntata per aprire la scheda completa con vincitore, indirizzi verificati e concorrenti.
        </p>
        <div class="drawer-group-list">
          ${rowsHtml}
        </div>
      </div>
    `;

    this.content.querySelectorAll<HTMLButtonElement>('[data-ep-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const epId = btn.dataset.epId;
        const found = group.episodes.find((item) => item.id === epId);
        if (found) this.openEpisode(found, group);
      });
    });
  }

  public openEpisode(
    episode: Episode,
    backGroup: LocationGroup | null = null,
    highlightCompetitor?: string
  ): void {
    this.currentEpisode = episode;
    this.currentBackGroup = backGroup;
    if (highlightCompetitor) {
      const idx = episode.competitors.findIndex((raw) => {
        const p = getPlaceForCompetitor(episode.id, raw);
        return p?.name === highlightCompetitor || raw === highlightCompetitor;
      });
      this.expandedCompetitorIndex = idx >= 0 ? idx : null;
    } else {
      this.expandedCompetitorIndex = null;
    }
    this.show();
    this.renderEpisode(episode, backGroup);
  }

  private renderEpisode(episode: Episode, backGroup: LocationGroup | null): void {
    const winnerPlace = getWinnerPlace(episode);
    const hasAnyResolved = getEpisodePlaces(episode).some(isResolvedPlace);

    const coordText = isResolvedPlace(winnerPlace)
      ? `${(winnerPlace.lat as number).toFixed(5)}°, ${(winnerPlace.lon as number).toFixed(5)}°`
      : episode.hasCoords && episode.lat !== null && episode.lon !== null
        ? `${episode.lat.toFixed(4)}°, ${episode.lon.toFixed(4)}°`
        : episode.isNationalSpecial
          ? 'Speciale nazionale'
          : 'Non georeferenziata';

    const searchFallbackLoc = episode.isNationalSpecial ? '' : episode.location;
    const winnerGmaps = googleMapsPlaceUrl(episode.winner, winnerPlace, searchFallbackLoc);
    const winnerAmaps = appleMapsPlaceUrl(episode.winner, winnerPlace, searchFallbackLoc);
    const winnerSearch = googleSearchUrl(episode.winner, searchFallbackLoc);

    const competitorsHtml = episode.competitors
      .map((name, idx) => {
        const isWinner = isWinnerCompetitor(name, episode.winner);
        const isExpanded = this.expandedCompetitorIndex === idx;
        const place = getPlaceForCompetitor(episode.id, name);
        const resolved = isResolvedPlace(place);
        const compAddress = resolved && place.address ? place.address : null;

        return `
          <div class="drawer-comp-item ${isWinner ? 'is-winner' : ''} ${isExpanded ? 'is-expanded' : ''}">
            <button type="button" class="drawer-comp-trigger" data-comp-idx="${idx}" aria-expanded="${isExpanded}">
              <div class="drawer-comp-meta">
                <span class="drawer-comp-name">${escapeHtml(name)}</span>
                ${
                  compAddress
                    ? `<span class="drawer-comp-addr mono">${escapeHtml(compAddress)}</span>`
                    : ''
                }
              </div>
              <span class="drawer-comp-right">
                ${isWinner ? '<span class="badge badge-gold">Vincitore</span>' : ''}
                ${resolved ? `<span class="precision-dot is-${place.precision}" title="${escapeHtml(precisionLabel(place))}"></span>` : ''}
                <span class="drawer-comp-chevron" aria-hidden="true">${isExpanded ? '−' : '+'}</span>
              </span>
            </button>
            ${
              isExpanded
                ? `
                  <div class="drawer-comp-links">
                    <a class="action-link" href="${escapeHtml(googleMapsPlaceUrl(name, place, searchFallbackLoc))}" target="_blank" rel="noopener noreferrer">Google Maps ↗</a>
                    <a class="action-link" href="${escapeHtml(appleMapsPlaceUrl(name, place, searchFallbackLoc))}" target="_blank" rel="noopener noreferrer">Apple Maps ↗</a>
                    <a class="action-link" href="${escapeHtml(googleSearchUrl(name, searchFallbackLoc))}" target="_blank" rel="noopener noreferrer">Cerca sul web ↗</a>
                    ${
                      resolved
                        ? `<button type="button" class="action-link" data-locate-comp-idx="${idx}">Centra sulla mappa →</button>`
                        : ''
                    }
                  </div>
                `
                : ''
            }
          </div>
        `;
      })
      .join('');

    this.content.innerHTML = `
      ${
        backGroup
          ? `<button type="button" class="drawer-back-btn mono" id="drawerBackBtn">← Tutte le ${backGroup.episodes.length} puntate a ${escapeHtml(backGroup.label)}</button>`
          : ''
      }
      <div class="drawer-header">
        <div class="drawer-header-text">
          <div class="drawer-badges">
            <span class="badge badge-neutral">Stagione ${episode.seasonNum} · Puntata ${episode.episodeNum}</span>
            <span class="badge badge-neutral">${episode.yearNum}</span>
            ${episode.isAbroad ? '<span class="badge badge-cyan">Estero</span>' : ''}
            ${episode.isNationalSpecial ? '<span class="badge badge-violet">Speciale Italia</span>' : ''}
            ${episode.categoriaSpeciale ? `<span class="badge badge-gold">${escapeHtml(episode.categoriaSpeciale)}</span>` : ''}
          </div>
          <h2 id="drawerTitle" class="drawer-title">${escapeHtml(episode.location)}</h2>
        </div>
      </div>

      <div class="drawer-body">
        <p class="drawer-verdict">${escapeHtml(episode.tema)}</p>

        <section class="drawer-winner-box" aria-label="Ristorante vincitore">
          <div class="drawer-winner-eyebrow">
            <span class="mono">VINCITORE DELLA SFIDA</span>
            <span class="badge ${precisionBadgeClass(winnerPlace)}">${escapeHtml(precisionLabel(winnerPlace))}</span>
          </div>
          <h3 class="drawer-winner-name">${escapeHtml(episode.winner)}</h3>
          ${
            isResolvedPlace(winnerPlace) && winnerPlace.address
              ? `<p class="drawer-winner-addr mono">${escapeHtml(winnerPlace.address)}</p>`
              : ''
          }
          <p class="drawer-winner-owner">Titolare: <strong>${escapeHtml(episode.owner)}</strong></p>
          <div class="drawer-winner-links">
            <a class="btn-ink btn-sm" href="${escapeHtml(winnerGmaps)}" target="_blank" rel="noopener noreferrer">Google Maps ↗</a>
            <a class="btn-outline btn-sm" href="${escapeHtml(winnerAmaps)}" target="_blank" rel="noopener noreferrer">Apple Maps ↗</a>
            <a class="action-link" href="${escapeHtml(winnerSearch)}" target="_blank" rel="noopener noreferrer">Cerca info ↗</a>
          </div>
        </section>

        <div class="drawer-kpis">
          <div class="drawer-kpi">
            <span>Prima visione</span>
            <strong>${escapeHtml(episode.formattedDate)}</strong>
          </div>
          <div class="drawer-kpi">
            <span>Categoria speciale</span>
            <strong>${escapeHtml(episode.categoriaSpeciale || '—')}</strong>
          </div>
          <div class="drawer-kpi">
            <span>Fonte indirizzo</span>
            <strong>${escapeHtml(winnerPlace?.provider ? winnerPlace.provider.toUpperCase() : '—')}</strong>
          </div>
          <div class="drawer-kpi">
            <span>Coordinate</span>
            <strong>${escapeHtml(coordText)}</strong>
          </div>
        </div>

        <section class="drawer-comp-section">
          <h3 class="drawer-section-label mono">CONCORRENTI (${episode.competitors.length})</h3>
          <div class="drawer-comp-list">
            ${competitorsHtml}
          </div>
        </section>

        <div class="drawer-actions">
          ${
            hasAnyResolved || episode.hasCoords
              ? `<button type="button" class="action-link" id="drawerLocateBtn">${hasAnyResolved ? 'Mostra i ristoranti sulla mappa →' : 'Mostra sulla mappa →'}</button>`
              : ''
          }
          <button type="button" class="action-link" id="drawerCopyLinkBtn">Copia link puntata</button>
        </div>
      </div>
    `;

    const backBtn = document.getElementById('drawerBackBtn');
    if (backBtn && backGroup) {
      backBtn.addEventListener('click', () => this.openGroup(backGroup));
    }

    this.content.querySelectorAll<HTMLButtonElement>('[data-comp-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.compIdx);
        this.expandedCompetitorIndex = this.expandedCompetitorIndex === idx ? null : idx;
        if (this.currentEpisode) {
          this.renderEpisode(this.currentEpisode, this.currentBackGroup);
        }
      });
    });

    this.content.querySelectorAll<HTMLButtonElement>('[data-locate-comp-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.locateCompIdx);
        const raw = episode.competitors[idx];
        const place = raw ? getPlaceForCompetitor(episode.id, raw) : undefined;
        if (place && isResolvedPlace(place)) {
          this.close();
          this.callbacks.onLocatePlaceOnMap(episode, place);
        }
      });
    });

    const locateBtn = document.getElementById('drawerLocateBtn');
    if (locateBtn) {
      locateBtn.addEventListener('click', () => {
        this.close();
        this.callbacks.onLocateOnMap(episode);
      });
    }

    const copyBtn = document.getElementById('drawerCopyLinkBtn');
    if (copyBtn) {
      copyBtn.addEventListener('click', () => this.callbacks.onCopyLink(episode));
    }
  }

  private show(): void {
    if (this.drawer.classList.contains('hidden')) {
      this.lastFocused =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
    }
    this.backdrop.classList.remove('hidden');
    this.drawer.classList.remove('hidden');
    this.drawer.scrollTop = 0;
    document.body.classList.add('drawer-open');
    this.closeBtn.focus({ preventScroll: true });
  }

  public close(): void {
    this.backdrop.classList.add('hidden');
    this.drawer.classList.add('hidden');
    document.body.classList.remove('drawer-open');
    if (this.lastFocused) {
      this.lastFocused.focus({ preventScroll: true });
      this.lastFocused = null;
    }
  }
}
