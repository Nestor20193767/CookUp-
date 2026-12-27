import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Crosshair,
  ExternalLink,
  Eye,
  MapPin,
  Star,
  X,
} from 'lucide-react';
import type { Experience } from '../types';
import { parsePhotos } from '../utils/photos';
import { soundEngine } from '../utils/soundEngine';
import { DoruletLogo } from './DoruletLogo';

interface ResolvedCoord {
  lat: number;
  lon: number;
  approximate: boolean;
}

interface MomentsMapWidgetProps {
  experiences: Experience[];
  resolvedCoords: Record<string, ResolvedCoord>;
  onOpenCard: (exp: Experience) => void;
}

const DARK_TILES = 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png';
const LIGHT_TILES = 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png';
const TILE_ATTRIBUTION = '&copy; OSM &copy; CARTO';

// Lima default center when no geolocated memories exist yet
const DEFAULT_CENTER: [number, number] = [-12.1165, -77.0282];

function getDocumentTheme(): 'dark' | 'light' {
  if (typeof document === 'undefined') return 'dark';
  return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
}

function buildDoruPinHtml(isSelected: boolean): string {
  return `
    <div class="doru-map-pin-doru ${isSelected ? 'is-selected' : ''}">
      <span class="doru-pin-halo"></span>
      <svg viewBox="0 0 200 200" width="28" height="28" aria-hidden="true" class="doru-pin-svg">
        <defs>
          <linearGradient id="doruPinFront" x1="15%" y1="10%" x2="85%" y2="90%">
            <stop offset="0%" stop-color="#F2B84B" />
            <stop offset="55%" stop-color="#F0944D" />
            <stop offset="100%" stop-color="#E87A5D" />
          </linearGradient>
          <radialGradient id="doruPinBack" cx="50%" cy="50%" r="50%">
            <stop offset="35%" stop-color="#A83E32" />
            <stop offset="72%" stop-color="#DE6B4F" />
            <stop offset="100%" stop-color="#EC8261" />
          </radialGradient>
        </defs>
        <path d="M 100 74 L 144 56 L 126 100 L 144 144 L 100 126 L 56 144 L 74 100 L 56 56 Z" fill="url(#doruPinBack)" />
        <path d="M 98.5 22 Q 100 18.5 101.5 22 C 107 73 127 93 178 98.5 Q 181.5 100 178 101.5 C 127 107 107 127 101.5 178 Q 100 181.5 98.5 178 C 93 127 73 107 22 101.5 Q 18.5 100 22 98.5 C 73 93 93 73 98.5 22 Z" fill="url(#doruPinFront)" />
      </svg>
    </div>
  `;
}

function buildRecuerdoPinHtml(isSelected: boolean): string {
  return `<div class="doru-map-pin-recuerdo ${isSelected ? 'is-selected' : ''}"><span class="doru-pin-dot"></span></div>`;
}

function buildGoogleMapsUrl(exp: Experience, coord?: ResolvedCoord): string {
  if (exp.direccion && exp.direccion.trim()) {
    const query = `${exp.nombre} ${exp.direccion}`.trim();
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
  }
  if (coord) {
    return `https://www.google.com/maps/search/?api=1&query=${coord.lat},${coord.lon}`;
  }
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(exp.nombre)}`;
}

export const MomentsMapWidget: React.FC<MomentsMapWidgetProps> = ({
  experiences,
  resolvedCoords,
  onOpenCard,
}) => {
  const [filterMode, setFilterMode] = useState<'all' | 'dorus'>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [theme, setTheme] = useState<'dark' | 'light'>(() => getDocumentTheme());

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);

  // Watch Light <-> Dark theme changes so map tiles adapt immediately
  useEffect(() => {
    const obs = new MutationObserver(() => {
      setTheme(getDocumentTheme());
    });
    obs.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    return () => obs.disconnect();
  }, []);

  // Build pinned items list (exact lat/lon OR backend district-resolved coordinates)
  const mappedItems = useMemo(() => {
    const out: Array<{ exp: Experience; coord: ResolvedCoord; isDoru: boolean }> = [];
    for (const exp of experiences) {
      const isDoru = exp.puntaje >= 9.0;
      if (filterMode === 'dorus' && !isDoru) continue;

      let coord: ResolvedCoord | null = null;
      if (exp.lat != null && exp.lon != null && Number.isFinite(exp.lat) && Number.isFinite(exp.lon)) {
        coord = { lat: exp.lat, lon: exp.lon, approximate: false };
      } else if (resolvedCoords[exp.id]) {
        coord = resolvedCoords[exp.id];
      }
      if (coord) {
        out.push({ exp, coord, isDoru });
      }
    }
    return out;
  }, [experiences, resolvedCoords, filterMode]);

  const doruPinCount = useMemo(
    () =>
      experiences.filter((e) => {
        if (e.puntaje < 9.0) return false;
        return (e.lat != null && e.lon != null) || Boolean(resolvedCoords[e.id]);
      }).length,
    [experiences, resolvedCoords]
  );

  const selectedEntry = useMemo(
    () => mappedItems.find((item) => item.exp.id === selectedId) ?? null,
    [mappedItems, selectedId]
  );

  // Clear selection if filtered out
  useEffect(() => {
    if (selectedId && !mappedItems.some((m) => m.exp.id === selectedId)) {
      setSelectedId(null);
    }
  }, [mappedItems, selectedId]);

  const fitMapToPins = (animate = true) => {
    const map = mapRef.current;
    if (!map) return;
    if (mappedItems.length === 0) {
      map.setView(DEFAULT_CENTER, 12, { animate });
      return;
    }
    if (mappedItems.length === 1) {
      const { lat, lon } = mappedItems[0].coord;
      map.setView([lat, lon], 14, { animate });
      return;
    }
    const bounds = L.latLngBounds(
      mappedItems.map((m) => [m.coord.lat, m.coord.lon] as [number, number])
    );
    map.fitBounds(bounds, {
      paddingTopLeft: [36, 62],
      paddingBottomRight: [36, 48],
      maxZoom: 15,
      animate,
    });
  };

  // Initialize Leaflet Map once
  useEffect(() => {
    const el = mapContainerRef.current;
    if (!el || mapRef.current) return;

    const map = L.map(el, {
      center: DEFAULT_CENTER,
      zoom: 12,
      zoomControl: false, // Clean mobile UX: pinch-to-zoom, zero default gray +/- buttons
      attributionControl: true,
    });

    map.attributionControl.setPosition('bottomleft');
    map.attributionControl.setPrefix(false);

    const layer = L.tileLayer(theme === 'light' ? LIGHT_TILES : DARK_TILES, {
      attribution: TILE_ATTRIBUTION,
      maxZoom: 19,
      subdomains: 'abcd',
    }).addTo(map);

    const group = L.layerGroup().addTo(map);

    map.on('click', () => {
      setSelectedId(null);
    });

    mapRef.current = map;
    tileLayerRef.current = layer;
    markersLayerRef.current = group;

    // Ensure Leaflet measures container cleanly after tab animation
    const t = window.setTimeout(() => map.invalidateSize(), 260);

    return () => {
      window.clearTimeout(t);
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      markersLayerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Swap map tiles cleanly when Light <-> Dark Mode changes
  useEffect(() => {
    const layer = tileLayerRef.current;
    if (!layer) return;
    layer.setUrl(theme === 'light' ? LIGHT_TILES : DARK_TILES);
  }, [theme]);

  // Render custom L.divIcon markers & refit bounds when dataset/filter changes
  const prevPinKeyRef = useRef<string>('');
  useEffect(() => {
    const group = markersLayerRef.current;
    const map = mapRef.current;
    if (!group || !map) return;

    group.clearLayers();

    for (const item of mappedItems) {
      const isSelected = item.exp.id === selectedId;
      const icon = L.divIcon({
        className: 'doru-leaflet-div-icon',
        html: item.isDoru
          ? buildDoruPinHtml(isSelected)
          : buildRecuerdoPinHtml(isSelected),
        iconSize: item.isDoru ? [36, 36] : [24, 24],
        iconAnchor: item.isDoru ? [18, 18] : [12, 12],
      });

      const marker = L.marker([item.coord.lat, item.coord.lon], {
        icon,
        zIndexOffset: item.isDoru ? (isSelected ? 900 : 650) : isSelected ? 500 : 100,
      });

      marker.on('click', (ev) => {
        L.DomEvent.stopPropagation(ev);
        soundEngine.playChipTick();
        setSelectedId(item.exp.id);
        map.panTo([item.coord.lat, item.coord.lon], { animate: true, duration: 0.35 });
      });

      marker.addTo(group);
    }

    const pinKey = `${filterMode}:${mappedItems.map((m) => m.exp.id).join(',')}`;
    if (pinKey !== prevPinKeyRef.current) {
      prevPinKeyRef.current = pinKey;
      fitMapToPins(prevPinKeyRef.current !== '');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mappedItems, selectedId, filterMode]);

  const selectedThumb = selectedEntry ? parsePhotos(selectedEntry.exp.foto)[0] || '' : '';

  return (
    <section className="doru-map-frame" aria-label="Mapa interactivo de recuerdos">
      <div ref={mapContainerRef} className="doru-map-canvas" />

      {/* Subtle top & bottom perimeter vignette so floating controls always remain legible */}
      <div className="doru-map-vignette" aria-hidden="true" />

      {/* Top-Left Floating Glassmorphism Filter Bar (Todos / Solo Dorus) */}
      <div className="doru-map-controls-left">
        <button
          type="button"
          className={`doru-map-chip ${filterMode === 'all' ? 'active-neutral' : ''}`}
          onClick={() => {
            soundEngine.playChipTick();
            setFilterMode('all');
          }}
        >
          Todos
        </button>
        <button
          type="button"
          className={`doru-map-chip doru-map-chip-doru ${
            filterMode === 'dorus' ? 'active-doru' : ''
          }`}
          onClick={() => {
            soundEngine.playChipTick();
            setFilterMode('dorus');
          }}
        >
          <DoruletLogo size={13} mode="static" />
          <span>Solo Dorus</span>
          {doruPinCount > 0 && <em className="tabular">{doruPinCount}</em>}
        </button>
      </div>

      {/* Top-Right Circular "Centrar" Button */}
      <button
        type="button"
        className="doru-map-recenter-btn"
        onClick={() => {
          soundEngine.playTap();
          setSelectedId(null);
          fitMapToPins(true);
        }}
        aria-label="Centrar mapa"
        title="Centrar mapa"
      >
        <Crosshair size={16} strokeWidth={1.85} />
      </button>

      {/* Empty Map Overlay if no memories have a recognized location */}
      {mappedItems.length === 0 && (
        <div className="doru-map-empty-pill">
          <MapPin size={14} strokeWidth={1.75} />
          <span>
            {filterMode === 'dorus'
              ? 'Aún no hay Dorus con ubicación en este periodo'
              : 'Agrega una zona o dirección a tus recuerdos para verlos en el mapa'}
          </span>
        </div>
      )}

      {/* Anchored Bottom Floating Detail Card (Replaces generic Leaflet white popup!) */}
      {selectedEntry && (
        <div
          key={selectedEntry.exp.id}
          className={`doru-map-detail-card ${selectedEntry.isDoru ? 'is-doru' : ''}`}
          role="region"
          aria-label={`Detalle de ${selectedEntry.exp.nombre}`}
        >
          <button
            type="button"
            className="doru-map-detail-close"
            onClick={() => {
              soundEngine.playTap();
              setSelectedId(null);
            }}
            aria-label="Cerrar tarjeta del mapa"
          >
            <X size={14} strokeWidth={2} />
          </button>

          <div className="doru-map-detail-row">
            <div className="doru-map-detail-thumb">
              {selectedThumb ? (
                <img src={selectedThumb} alt={selectedEntry.exp.nombre} />
              ) : (
                <div className="doru-map-detail-thumb-empty">
                  <DoruletLogo size={26} mode="static" />
                </div>
              )}
            </div>

            <div className="doru-map-detail-info">
              <h4>{selectedEntry.exp.nombre}</h4>
              <p className="doru-map-detail-meta">
                <span>{selectedEntry.exp.direccion || selectedEntry.exp.categoria}</span>
                {selectedEntry.exp.fecha && <span> · {selectedEntry.exp.fecha}</span>}
              </p>
              <div className="doru-map-detail-bottom">
                <span
                  className={`doru-map-score-badge tabular ${
                    selectedEntry.isDoru ? 'is-doru' : ''
                  }`}
                >
                  {selectedEntry.isDoru ? (
                    <>
                      <DoruletLogo size={12} mode="static" />{' '}
                      {selectedEntry.exp.puntaje.toFixed(1)} · Doru
                    </>
                  ) : (
                    <>
                      <Star size={11} strokeWidth={1.75} fill="currentColor" />{' '}
                      {selectedEntry.exp.puntaje.toFixed(1)}
                    </>
                  )}
                </span>

                <div className="doru-map-detail-actions">
                  <button
                    type="button"
                    className="doru-map-action-primary"
                    onClick={() => {
                      soundEngine.playTap();
                      onOpenCard(selectedEntry.exp);
                    }}
                  >
                    <Eye size={13} strokeWidth={1.85} />
                    <span>Ver carta</span>
                  </button>
                  <a
                    href={buildGoogleMapsUrl(selectedEntry.exp, selectedEntry.coord)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="doru-map-action-maps"
                    onClick={() => soundEngine.playTap()}
                  >
                    <ExternalLink size={12} strokeWidth={1.85} />
                    <span>Maps</span>
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
