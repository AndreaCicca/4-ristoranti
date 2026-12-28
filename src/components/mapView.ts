import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { Episode, LocationGroup, MapScope, ThemeMode } from '../types/episode.ts';
import { escapeHtml } from '../lib/episodes.ts';

const TILE_URLS: Record<ThemeMode, string> = {
  light: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
  dark: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}'
};

const TILE_ATTR = 'Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ';

function createTileLayer(theme: ThemeMode): L.TileLayer {
  return L.tileLayer(TILE_URLS[theme], {
    attribution: TILE_ATTR,
    maxNativeZoom: 16,
    maxZoom: 18
  });
}

function makeAtlasIcon(group: LocationGroup, isActive: boolean): L.DivIcon {
  const count = group.episodes.length;
  const multi = count > 1;
  const classes = ['atlas-pin'];
  if (multi) classes.push('atlas-pin--multi');
  if (group.isAbroad) classes.push('atlas-pin--abroad');
  if (isActive) classes.push('is-active');

  const label = escapeHtml(group.label);
  const html = multi
    ? `<span class="atlas-pin-dot"></span><span class="atlas-pin-label">${label} · ${count}</span>`
    : `<span class="atlas-pin-dot"></span><span class="atlas-pin-tag">${label}</span>`;

  return L.divIcon({
    className: classes.join(' '),
    html,
    iconSize: multi ? [0, 0] : [14, 14],
    iconAnchor: multi ? [7, 7] : [7, 7]
  });
}

export class AtlasMapController {
  private map: L.Map;
  private tileLayer: L.TileLayer;
  private markersLayer: L.LayerGroup;
  private userLayer: L.LayerGroup;
  private groups: LocationGroup[] = [];
  private activeKey: string | null = null;
  private onSelectGroup: (group: LocationGroup) => void = () => {};

  constructor(container: HTMLElement, theme: ThemeMode) {
    this.map = L.map(container, {
      center: [41.8719, 12.5674],
      zoom: 6,
      zoomControl: true,
      scrollWheelZoom: true,
      preferCanvas: true
    });

    this.tileLayer = createTileLayer(theme).addTo(this.map);
    this.markersLayer = L.layerGroup().addTo(this.map);
    this.userLayer = L.layerGroup().addTo(this.map);

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => this.invalidateSize());
      ro.observe(container);
    }
  }

  public setTheme(theme: ThemeMode): void {
    this.map.removeLayer(this.tileLayer);
    this.tileLayer = createTileLayer(theme).addTo(this.map);
    this.tileLayer.bringToBack();
  }

  public renderGroups(
    groups: LocationGroup[],
    onSelectGroup: (group: LocationGroup) => void,
    activeKey: string | null = null
  ): void {
    this.groups = groups;
    this.onSelectGroup = onSelectGroup;
    this.activeKey = activeKey;
    this.markersLayer.clearLayers();

    for (const group of groups) {
      const marker = L.marker([group.lat, group.lon], {
        icon: makeAtlasIcon(group, group.key === this.activeKey),
        title: `${group.label} (${group.episodes.length})`,
        zIndexOffset: group.episodes.length > 1 ? 300 + group.episodes.length * 10 : group.isAbroad ? 200 : 100
      });

      const latest = group.episodes[0];
      const tooltipHtml =
        group.episodes.length > 1
          ? `<div class="map-tip"><strong>${escapeHtml(group.label)}</strong><span>${group.episodes.length} puntate · ultima ${escapeHtml(latest.code)}</span></div>`
          : `<div class="map-tip"><strong>${escapeHtml(group.label)}</strong><span>${escapeHtml(latest.code)} · ${escapeHtml(latest.winner)}</span></div>`;

      marker.bindTooltip(tooltipHtml, {
        direction: 'top',
        offset: [0, -10],
        className: 'editorial-tooltip',
        opacity: 1
      });

      marker.on('click', () => {
        this.activeKey = group.key;
        this.onSelectGroup(group);
      });

      marker.addTo(this.markersLayer);
    }
  }

  public fitScope(scope: MapScope): void {
    if (scope === 'italy') {
      const italyGroups = this.groups.filter((g) => !g.isAbroad);
      if (italyGroups.length > 0 && italyGroups.length <= 14) {
        const bounds = L.latLngBounds(italyGroups.map((g) => [g.lat, g.lon] as [number, number]));
        this.map.fitBounds(bounds, { padding: [46, 46], maxZoom: 8, animate: true });
      } else {
        this.map.setView([41.95, 12.55], 6, { animate: true });
      }
      return;
    }

    if (scope === 'abroad') {
      const abroadGroups = this.groups.filter((g) => g.isAbroad);
      if (abroadGroups.length > 0) {
        const bounds = L.latLngBounds(abroadGroups.map((g) => [g.lat, g.lon] as [number, number]));
        this.map.fitBounds(bounds, { padding: [52, 52], maxZoom: 5, animate: true });
      }
      return;
    }

    if (this.groups.length > 0) {
      const bounds = L.latLngBounds(this.groups.map((g) => [g.lat, g.lon] as [number, number]));
      this.map.fitBounds(bounds, { padding: [42, 42], maxZoom: 8, animate: true });
    }
  }

  public focusEpisode(episode: Episode): void {
    if (!episode.hasCoords || episode.lat === null || episode.lon === null) return;
    this.map.flyTo([episode.lat, episode.lon], Math.max(this.map.getZoom(), 9), {
      duration: 0.75
    });
  }

  public showUserLocation(lat: number, lon: number): void {
    this.userLayer.clearLayers();
    L.circleMarker([lat, lon], {
      radius: 8,
      weight: 2,
      color: '#0e6280',
      fillColor: '#0e6280',
      fillOpacity: 0.85
    })
      .bindTooltip('La tua posizione', { className: 'editorial-tooltip', direction: 'top' })
      .addTo(this.userLayer);

    L.circle([lat, lon], {
      radius: 25000,
      weight: 1,
      color: '#0e6280',
      opacity: 0.35,
      fillColor: '#0e6280',
      fillOpacity: 0.08
    }).addTo(this.userLayer);

    this.map.flyTo([lat, lon], 8, { duration: 0.8 });
  }

  public invalidateSize(): void {
    requestAnimationFrame(() => {
      this.map.invalidateSize({ pan: false });
    });
  }
}

export class NearestMapController {
  private map: L.Map;
  private tileLayer: L.TileLayer;
  private markersLayer: L.LayerGroup;

  constructor(container: HTMLElement, theme: ThemeMode) {
    this.map = L.map(container, {
      center: [41.9028, 12.4964],
      zoom: 6,
      zoomControl: true,
      scrollWheelZoom: false
    });

    this.tileLayer = createTileLayer(theme).addTo(this.map);
    this.markersLayer = L.layerGroup().addTo(this.map);

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => this.invalidateSize());
      ro.observe(container);
    }
  }

  public setTheme(theme: ThemeMode): void {
    this.map.removeLayer(this.tileLayer);
    this.tileLayer = createTileLayer(theme).addTo(this.map);
    this.tileLayer.bringToBack();
  }

  public renderNearest(
    origin: { label: string; lat: number; lon: number },
    items: Array<{ episode: Episode; distanceKm: number }>,
    onSelectEpisode: (ep: Episode) => void
  ): void {
    this.markersLayer.clearLayers();
    const boundsCoords: Array<[number, number]> = [[origin.lat, origin.lon]];

    const originIcon = L.divIcon({
      className: 'nearest-origin-pin',
      html: '<span></span>',
      iconSize: [16, 16],
      iconAnchor: [8, 8]
    });

    L.marker([origin.lat, origin.lon], { icon: originIcon, zIndexOffset: 500 })
      .bindTooltip(`Partenza: ${escapeHtml(origin.label)}`, {
        className: 'editorial-tooltip',
        direction: 'top'
      })
      .addTo(this.markersLayer);

    items.forEach(({ episode, distanceKm }, index) => {
      if (episode.lat === null || episode.lon === null) return;
      boundsCoords.push([episode.lat, episode.lon]);

      const rankIcon = L.divIcon({
        className: 'nearest-rank-pin',
        html: `<span>${index + 1}</span>`,
        iconSize: [26, 26],
        iconAnchor: [13, 13]
      });

      const marker = L.marker([episode.lat, episode.lon], {
        icon: rankIcon,
        zIndexOffset: 300 - index * 10
      });

      const distLabel =
        distanceKm < 1
          ? `${Math.round(distanceKm * 1000)} m`
          : `${distanceKm.toFixed(distanceKm < 10 ? 1 : 0).replace('.', ',')} km`;

      marker.bindTooltip(
        `<div class="map-tip"><strong>#${index + 1} ${escapeHtml(episode.location)}</strong><span>${escapeHtml(distLabel)} · ${escapeHtml(episode.winner)}</span></div>`,
        {
          className: 'editorial-tooltip',
          direction: 'top',
          offset: [0, -12],
          opacity: 1
        }
      );

      marker.on('click', () => onSelectEpisode(episode));
      marker.addTo(this.markersLayer);
    });

    if (boundsCoords.length > 1) {
      this.map.fitBounds(L.latLngBounds(boundsCoords), {
        padding: [42, 42],
        maxZoom: 12,
        animate: true
      });
    } else {
      this.map.setView([origin.lat, origin.lon], 8);
    }
  }

  public invalidateSize(): void {
    requestAnimationFrame(() => {
      this.map.invalidateSize({ pan: false });
    });
  }
}
