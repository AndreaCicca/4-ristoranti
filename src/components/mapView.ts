import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import type { Episode, LocationGroup, MapScope, ThemeMode } from '../types/episode.ts';
import type { ResolvedPlace } from '../types/places.ts';
import { escapeHtml } from '../lib/episodes.ts';
import type { NearestRestaurantItem } from '../lib/geo.ts';

export interface MapRestaurantMarkerItem {
  id: string;
  episode: Episode;
  place: ResolvedPlace | null;
  name: string;
  address: string;
  lat: number;
  lon: number;
  isWinner: boolean;
  isExact: boolean;
  isApprox: boolean;
  isAbroad: boolean;
}

const TILE_URLS: Record<ThemeMode, string> = {
  light:
    'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}',
  dark:
    'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}'
};

const TILE_ATTR = 'Tiles &copy; Esri &mdash; Esri, DeLorme, NAVTEQ';

function createTileLayer(theme: ThemeMode): L.TileLayer {
  return L.tileLayer(TILE_URLS[theme], {
    attribution: TILE_ATTR,
    maxNativeZoom: 16,
    maxZoom: 18
  });
}

function makeAtlasGroupIcon(group: LocationGroup, isActive: boolean): L.DivIcon {
  const count = group.episodes.length;
  const multi = count > 1;
  const classes = ['atlas-pin'];
  if (multi) classes.push('atlas-pin--multi');
  if (group.isAbroad) classes.push('atlas-pin--abroad');
  if (isActive) classes.push('is-active');

  const label = escapeHtml(group.label);
  const html = multi
    ? `<span class="atlas-pin-dot"></span><span class="atlas-pin-label">${label} · ${count}</span>`
    : `<span class="atlas-pin-dot"></span>`;

  return L.divIcon({
    className: classes.join(' '),
    html,
    iconSize: multi ? [0, 0] : [14, 14],
    iconAnchor: multi ? [7, 7] : [7, 7]
  });
}

function makeRestaurantIcon(item: MapRestaurantMarkerItem, isActive: boolean): L.DivIcon {
  const classes = ['atlas-pin', 'atlas-pin--restaurant'];
  if (item.isWinner) classes.push('atlas-pin--winner');
  else classes.push('atlas-pin--competitor');
  if (item.isAbroad) classes.push('atlas-pin--abroad');
  if (!item.isExact && !item.isApprox) classes.push('atlas-pin--fallback');
  else if (item.isApprox) classes.push('atlas-pin--approx');
  if (isActive) classes.push('is-active');

  const size = item.isWinner ? 14 : 10;
  return L.divIcon({
    className: classes.join(' '),
    html: '<span class="atlas-pin-dot"></span>',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2]
  });
}

export class AtlasMapController {
  private map: L.Map;
  private tileLayer: L.TileLayer;
  private markersLayer: L.LayerGroup;
  private userLayer: L.LayerGroup;
  private lastCoords: Array<{ lat: number; lon: number; isAbroad: boolean }> = [];
  private activeKey: string | null = null;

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
    this.activeKey = activeKey;
    this.markersLayer.clearLayers();
    this.lastCoords = groups.map((g) => ({ lat: g.lat, lon: g.lon, isAbroad: g.isAbroad }));

    for (const group of groups) {
      const marker = L.marker([group.lat, group.lon], {
        icon: makeAtlasGroupIcon(group, group.key === this.activeKey),
        title: `${group.label} (${group.episodes.length})`,
        zIndexOffset:
          group.episodes.length > 1 ? 300 + group.episodes.length * 10 : group.isAbroad ? 200 : 100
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
        onSelectGroup(group);
      });

      marker.addTo(this.markersLayer);
    }
  }

  public renderRestaurants(
    items: MapRestaurantMarkerItem[],
    onSelect: (item: MapRestaurantMarkerItem) => void,
    activeId: string | null = null
  ): void {
    this.activeKey = activeId;
    this.markersLayer.clearLayers();
    this.lastCoords = items.map((item) => ({
      lat: item.lat,
      lon: item.lon,
      isAbroad: item.isAbroad
    }));

    for (const item of items) {
      const marker = L.marker([item.lat, item.lon], {
        icon: makeRestaurantIcon(item, item.id === activeId),
        title: item.name,
        zIndexOffset: item.isWinner ? 320 : 140
      });

      const roleTag = item.isWinner ? '<em class="map-tip-role">VINCITORE</em>' : '';
      const addrLine = item.address
        ? `<span class="map-tip-addr">${escapeHtml(item.address)}</span>`
        : '<span class="map-tip-addr">Coordinate tappa (indirizzo non verificato)</span>';

      const tooltipHtml = `
        <div class="map-tip">
          <div class="map-tip-head"><strong>${escapeHtml(item.name)}</strong>${roleTag}</div>
          ${addrLine}
          <span>${escapeHtml(item.episode.code)} · ${escapeHtml(item.episode.location)}</span>
        </div>
      `;

      marker.bindTooltip(tooltipHtml, {
        direction: 'top',
        offset: [0, -10],
        className: 'editorial-tooltip',
        opacity: 1
      });

      marker.on('click', () => {
        this.activeKey = item.id;
        onSelect(item);
      });

      marker.addTo(this.markersLayer);
    }
  }

  public fitScope(scope: MapScope): void {
    if (scope === 'italy') {
      const italy = this.lastCoords.filter((c) => !c.isAbroad);
      if (italy.length > 0 && italy.length <= 24) {
        const bounds = L.latLngBounds(italy.map((c) => [c.lat, c.lon] as [number, number]));
        this.map.fitBounds(bounds, { padding: [46, 46], maxZoom: 12, animate: true });
      } else {
        this.map.setView([41.95, 12.55], 6, { animate: true });
      }
      return;
    }

    if (scope === 'abroad') {
      const abroad = this.lastCoords.filter((c) => c.isAbroad);
      if (abroad.length > 0) {
        const bounds = L.latLngBounds(abroad.map((c) => [c.lat, c.lon] as [number, number]));
        this.map.fitBounds(bounds, { padding: [52, 52], maxZoom: 6, animate: true });
      }
      return;
    }

    if (this.lastCoords.length > 0) {
      const bounds = L.latLngBounds(this.lastCoords.map((c) => [c.lat, c.lon] as [number, number]));
      this.map.fitBounds(bounds, { padding: [42, 42], maxZoom: 12, animate: true });
    }
  }

  public focusPoint(lat: number, lon: number, zoom = 14): void {
    this.map.flyTo([lat, lon], Math.max(this.map.getZoom(), zoom), { duration: 0.75 });
  }

  public focusPoints(coords: Array<[number, number]>): void {
    if (coords.length === 0) return;
    if (coords.length === 1) {
      this.focusPoint(coords[0][0], coords[0][1], 14);
      return;
    }
    this.map.fitBounds(L.latLngBounds(coords), {
      padding: [64, 64],
      maxZoom: 14,
      animate: true
    });
  }

  public focusEpisode(episode: Episode): void {
    if (!episode.hasCoords || episode.lat === null || episode.lon === null) return;
    this.focusPoint(episode.lat, episode.lon, 10);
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
      radius: 15000,
      weight: 1,
      color: '#0e6280',
      opacity: 0.35,
      fillColor: '#0e6280',
      fillOpacity: 0.08
    }).addTo(this.userLayer);

    this.map.flyTo([lat, lon], 10, { duration: 0.8 });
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
    items: NearestRestaurantItem[],
    onSelectItem: (item: NearestRestaurantItem) => void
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

    items.forEach((item, index) => {
      boundsCoords.push([item.lat, item.lon]);

      const rankIcon = L.divIcon({
        className: `nearest-rank-pin ${item.isWinner ? 'is-winner' : ''}`,
        html: `<span>${index + 1}</span>`,
        iconSize: [26, 26],
        iconAnchor: [13, 13]
      });

      const marker = L.marker([item.lat, item.lon], {
        icon: rankIcon,
        zIndexOffset: 300 - index * 10
      });

      const distLabel =
        item.distanceKm < 1
          ? `${Math.round(item.distanceKm * 1000)} m`
          : `${item.distanceKm.toFixed(item.distanceKm < 10 ? 1 : 0).replace('.', ',')} km`;

      marker.bindTooltip(
        `<div class="map-tip"><strong>#${index + 1} ${escapeHtml(item.displayName)}</strong><span class="map-tip-addr">${escapeHtml(item.subtitle)}</span><span>${escapeHtml(distLabel)} · ${escapeHtml(item.episode.code)}</span></div>`,
        {
          className: 'editorial-tooltip',
          direction: 'top',
          offset: [0, -12],
          opacity: 1
        }
      );

      marker.on('click', () => onSelectItem(item));
      marker.addTo(this.markersLayer);
    });

    if (boundsCoords.length > 1) {
      this.map.fitBounds(L.latLngBounds(boundsCoords), {
        padding: [42, 42],
        maxZoom: 13,
        animate: true
      });
    } else {
      this.map.setView([origin.lat, origin.lon], 10);
    }
  }

  public invalidateSize(): void {
    requestAnimationFrame(() => {
      this.map.invalidateSize({ pan: false });
    });
  }
}
