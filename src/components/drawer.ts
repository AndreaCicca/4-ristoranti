import type { Episode, LocationGroup } from '../types/episode.ts';
import {
  appleMapsUrl,
  escapeHtml,
  googleMapsUrl,
  googleSearchUrl,
  isWinnerCompetitor
} from '../lib/episodes.ts';

export interface DrawerCallbacks {
  onLocateOnMap: (episode: Episode) => void;
  onCopyLink: (episode: Episode) => void;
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
          Seleziona una puntata per aprire la scheda completa con vincitore, concorrenti e collegamenti diretti alle mappe.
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

  public openEpisode(episode: Episode, backGroup: LocationGroup | null = null): void {
    this.currentEpisode = episode;
    this.currentBackGroup = backGroup;
    this.expandedCompetitorIndex = null;
    this.show();
    this.renderEpisode(episode, backGroup);
  }

  private renderEpisode(episode: Episode, backGroup: LocationGroup | null): void {
    const coordText =
      episode.hasCoords && episode.lat !== null && episode.lon !== null
        ? `${episode.lat.toFixed(4)}°, ${episode.lon.toFixed(4)}°`
        : episode.isNationalSpecial
          ? 'Speciale nazionale'
          : 'Non georeferenziata';

    const winnerGmaps = googleMapsUrl(episode.winner, episode.isNationalSpecial ? '' : episode.location);
    const winnerAmaps = appleMapsUrl(episode.winner, episode.isNationalSpecial ? '' : episode.location);
    const winnerSearch = googleSearchUrl(episode.winner, episode.isNationalSpecial ? '' : episode.location);

    const competitorsHtml = episode.competitors
      .map((name, idx) => {
        const isWinner = isWinnerCompetitor(name, episode.winner);
        const isExpanded = this.expandedCompetitorIndex === idx;
        const searchLocation = episode.isNationalSpecial ? '' : episode.location;
        return `
          <div class="drawer-comp-item ${isWinner ? 'is-winner' : ''} ${isExpanded ? 'is-expanded' : ''}">
            <button type="button" class="drawer-comp-trigger" data-comp-idx="${idx}" aria-expanded="${isExpanded}">
              <span class="drawer-comp-name">${escapeHtml(name)}</span>
              <span class="drawer-comp-right">
                ${isWinner ? '<span class="badge badge-gold">Vincitore</span>' : ''}
                <span class="drawer-comp-chevron" aria-hidden="true">${isExpanded ? '−' : '+'}</span>
              </span>
            </button>
            ${
              isExpanded
                ? `
                  <div class="drawer-comp-links">
                    <a class="action-link" href="${escapeHtml(googleMapsUrl(name, searchLocation))}" target="_blank" rel="noopener noreferrer">Google Maps ↗</a>
                    <a class="action-link" href="${escapeHtml(appleMapsUrl(name, searchLocation))}" target="_blank" rel="noopener noreferrer">Apple Maps ↗</a>
                    <a class="action-link" href="${escapeHtml(googleSearchUrl(name, searchLocation))}" target="_blank" rel="noopener noreferrer">Cerca sul web ↗</a>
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
            <span class="badge badge-gold">Titolare: ${escapeHtml(episode.owner)}</span>
          </div>
          <h3 class="drawer-winner-name">${escapeHtml(episode.winner)}</h3>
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
            <span>Titolare vincitore</span>
            <strong>${escapeHtml(episode.owner || '—')}</strong>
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
            episode.hasCoords
              ? '<button type="button" class="action-link" id="drawerLocateBtn">Mostra sulla mappa →</button>'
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
      this.lastFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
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
