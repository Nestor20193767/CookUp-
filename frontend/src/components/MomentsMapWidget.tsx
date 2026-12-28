import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Crosshair,
  ExternalLink,
  Eye,
  Flame,
  Map as MapIcon,
  MapPin,
  Play,
  Share2,
  Sparkles,
  Star,
  Waypoints,
  X,
} from 'lucide-react';
import type { Experience } from '../types';
import { requestGyroPermission, useGyroParallax } from '../hooks/useGyroParallax';
import {
  buildConstellation,
  formatKm,
  resolveGeoExperiences,
  suggestConstellationTitle,
  type ConstellationMode,
  type ResolvedCoordEntry,
} from '../utils/constellation';
import { parsePhotos } from '../utils/photos';
import { soundEngine } from '../utils/soundEngine';
import { ConstellationFlythroughModal } from './ConstellationFlythroughModal';
import { ConstellationPosterModal } from './ConstellationPosterModal';
import { DoruletLogo } from './DoruletLogo';

interface MomentsMapWidgetProps {
  experiences: Experience[];
  resolvedCoords: Record<string, ResolvedCoordEntry>;
  rangeLabel?: string;
  onOpenCard: (exp: Experience) => void;
}

const OSM_TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const TILE_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>';

const DEFAULT_CENTER: [number, number] = [-12.1165, -77.0282];

const CONSTELLATION_BG_STARS = Array.from({ length: 28 }, (_, i) => ({
  top: `${((i * 37 + 7) % 88) + 4}%`,
  left: `${((i * 53 + 11) % 90) + 5}%`,
  size: i % 5 === 0 ? 2.6 : i % 3 === 0 ? 1.8 : 1.3,
  delay: `${(i % 7) * 0.45}s`,
}));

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

function buildGoogleMapsUrl(exp: Experience, coord?: ResolvedCoordEntry): string {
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
  rangeLabel = 'Todo',
  onOpenCard,
}) => {
  const [viewMode, setViewMode] = useState<'map' | 'constellation' | 'heat'>('map');
  const [filterMode, setFilterMode] = useState<'all' | 'dorus'>('all');
  const [constellationMode, setConstellationMode] = useState<ConstellationMode>('astronomical');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [drawAnimKey, setDrawAnimKey] = useState(0);

  // Overlays for 3D Flythrough & 2D Shareable Astral Poster
  const [flythroughOpen, setFlythroughOpen] = useState(false);
  const [posterOpen, setPosterOpen] = useState(false);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const constLayerRef = useGyroParallax<HTMLDivElement>(viewMode === 'constellation');

  // Unified coordinate resolution (identical to Annual Story & 3D Flythrough)
  const allGeoItems = useMemo(
    () => resolveGeoExperiences(experiences, resolvedCoords),
    [experiences, resolvedCoords]
  );

  const mappedItems = useMemo(
    () => (filterMode === 'dorus' ? allGeoItems.filter((i) => i.isDoru) : allGeoItems),
    [allGeoItems, filterMode]
  );

  const doruPinCount = useMemo(
    () => allGeoItems.filter((i) => i.isDoru).length,
    [allGeoItems]
  );

  // Build real Haversine + Prim / Chronological constellation graph
  const constellationGraph = useMemo(
    () =>
      buildConstellation(
        allGeoItems.map((i) => ({ exp: i.exp, lat: i.coord.lat, lon: i.coord.lon })),
        constellationMode,
        360,
        320,
        0.16
      ),
    [allGeoItems, constellationMode]
  );

  const constellationTitle = useMemo(
    () =>
      suggestConstellationTitle(
        allGeoItems.map((i) => i.exp),
        rangeLabel
      ),
    [allGeoItems, rangeLabel]
  );

  const selectedEntry = useMemo(() => {
    const pool = viewMode === 'constellation' ? allGeoItems : mappedItems;
    return pool.find((item) => item.exp.id === selectedId) ?? null;
  }, [allGeoItems, mappedItems, selectedId, viewMode]);

  useEffect(() => {
    const pool = viewMode === 'constellation' ? allGeoItems : mappedItems;
    if (selectedId && !pool.some((m) => m.exp.id === selectedId)) {
      setSelectedId(null);
    }
  }, [allGeoItems, mappedItems, selectedId, viewMode]);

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
      zoomControl: false,
      attributionControl: true,
    });

    map.attributionControl.setPosition('bottomleft');
    map.attributionControl.setPrefix(false);

    L.tileLayer(OSM_TILES, {
      attribution: TILE_ATTRIBUTION,
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);

    map.on('click', () => {
      setSelectedId(null);
    });

    mapRef.current = map;
    markersLayerRef.current = group;

    const t = window.setTimeout(() => map.invalidateSize(), 260);

    return () => {
      window.clearTimeout(t);
      map.remove();
      mapRef.current = null;
      markersLayerRef.current = null;
    };
  }, []);

  // Re-measure Leaflet cleanly when switching back from Constellation -> Map/Brillo
  useEffect(() => {
    if ((viewMode === 'map' || viewMode === 'heat') && mapRef.current) {
      const t = window.setTimeout(() => mapRef.current?.invalidateSize(), 200);
      return () => window.clearTimeout(t);
    }
  }, [viewMode]);

  // Render custom L.divIcon markers OR Zonas de Brillo radial heat halos
  const prevPinKeyRef = useRef<string>('');
  useEffect(() => {
    const group = markersLayerRef.current;
    const map = mapRef.current;
    if (!group || !map) return;

    group.clearLayers();

    if (viewMode === 'heat') {
      for (const item of mappedItems) {
        const score = Number(item.exp.puntaje || 7.5);
        const intensity = Math.max(0.25, Math.min(1, (score - 4.5) / 5.5));
        const baseRadius = item.isDoru ? 620 : 380;
        // Outer soft aura
        L.circle([item.coord.lat, item.coord.lon], {
          radius: baseRadius * 1.45,
          stroke: false,
          fillColor: item.isDoru ? '#F2B84B' : '#8B85F5',
          fillOpacity: item.isDoru ? 0.16 * intensity : 0.11 * intensity,
          interactive: false,
        }).addTo(group);
        // Inner warm core
        const core = L.circle([item.coord.lat, item.coord.lon], {
          radius: baseRadius * 0.65,
          stroke: false,
          fillColor: item.isDoru ? '#E87A5D' : '#F2B84B',
          fillOpacity: item.isDoru ? 0.36 * intensity : 0.22 * intensity,
        });
        core.on('click', (ev) => {
          L.DomEvent.stopPropagation(ev);
          soundEngine.playChipTick();
          setSelectedId(item.exp.id);
        });
        core.addTo(group);
      }
    } else {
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
    }

    const pinKey = `${filterMode}:${mappedItems.map((m) => m.exp.id).join(',')}`;
    if (pinKey !== prevPinKeyRef.current) {
      prevPinKeyRef.current = pinKey;
      fitMapToPins(prevPinKeyRef.current !== '');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mappedItems, selectedId, filterMode, viewMode]);

  const selectedThumb = selectedEntry ? parsePhotos(selectedEntry.exp.foto)[0] || '' : '';

  const handleToggleViewMode = (next: 'map' | 'constellation' | 'heat') => {
    if (next === viewMode) return;
    soundEngine.playSwitch(next !== 'map');
    setSelectedId(null);
    setViewMode(next);
    if (next === 'constellation') {
      requestGyroPermission();
      setDrawAnimKey((k) => k + 1);
    }
  };

  return (
    <div className="doru-map-widget-shell">
      {/* Compact 3-way Switch: Mapa · Constelación · Brillo */}
      <div className="map-mode-switch-bar map-mode-3way" role="tablist" aria-label="Vista del mapa">
        <span
          className={`map-mode-slider ${
            viewMode === 'constellation'
              ? 'is-mid'
              : viewMode === 'heat'
              ? 'is-end'
              : ''
          }`}
          aria-hidden="true"
        />
        <button
          type="button"
          role="tab"
          aria-selected={viewMode === 'map'}
          className={viewMode === 'map' ? 'active' : ''}
          onClick={() => handleToggleViewMode('map')}
        >
          <MapIcon size={14} strokeWidth={1.85} />
          <span>Mapa</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={viewMode === 'constellation'}
          className={viewMode === 'constellation' ? 'active' : ''}
          onClick={() => handleToggleViewMode('constellation')}
        >
          <Sparkles size={14} strokeWidth={1.85} />
          <span>Constelación</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={viewMode === 'heat'}
          className={viewMode === 'heat' ? 'active' : ''}
          onClick={() => handleToggleViewMode('heat')}
        >
          <Flame size={14} strokeWidth={1.85} />
          <span>Brillo</span>
        </button>
      </div>

      {/* Shared Editorial Frame (Smooth 350ms crossfade between Leaflet Map/Brillo & Deep-Sky Constellation) */}
      <section
        className={`doru-map-frame ${viewMode === 'constellation' ? 'is-constellation-mode' : ''}`}
        aria-label={
          viewMode === 'constellation'
            ? 'Constelación de recuerdos'
            : viewMode === 'heat'
            ? 'Zonas de Brillo'
            : 'Mapa interactivo de recuerdos'
        }
      >
        {/* LAYER A: Interactive OpenStreetMap Canvas */}
        <div
          className={`doru-map-layer-wrap ${viewMode === 'constellation' ? 'is-faded-out' : ''}`}
        >
          <div ref={mapContainerRef} className="doru-map-canvas" />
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

          {mappedItems.length === 0 && (
            <div className="doru-map-empty-pill">
              <MapPin size={14} strokeWidth={1.75} />
              <span>
                {filterMode === 'dorus'
                  ? 'Aún no hay Dorus con ubicación en este periodo'
                  : 'Agrega una ubicación a tus recuerdos para verlos en el mapa'}
              </span>
            </div>
          )}
        </div>

        {/* LAYER B: Deep-Sky Constellation Interactive Canvas (#070B14) + Gyro Parallax */}
        <div
          ref={constLayerRef}
          className={`doru-constellation-layer ${
            viewMode === 'constellation' ? 'is-visible' : ''
          }`}
          onClick={() => setSelectedId(null)}
        >
          {/* Twinkling Deep-Night Background Stars */}
          <div className="constellation-sky-dots" aria-hidden="true">
            {CONSTELLATION_BG_STARS.map((st, idx) => (
              <span
                key={idx}
                className="annual-star-dot"
                style={{
                  top: st.top,
                  left: st.left,
                  width: `${st.size}px`,
                  height: `${st.size}px`,
                  animationDelay: st.delay,
                }}
              />
            ))}
          </div>

          {/* Top-Left Compact Toggle: Constelación (Prim) <-> Ruta (Cronológico) */}
          <div
            className="constellation-controls-left"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className={`doru-const-chip ${
                constellationMode === 'astronomical' ? 'active' : ''
              }`}
              onClick={() => {
                soundEngine.playChipTick();
                setConstellationMode('astronomical');
                setDrawAnimKey((k) => k + 1);
              }}
            >
              <Sparkles size={12} strokeWidth={1.9} />
              <span>Constelación</span>
            </button>
            <button
              type="button"
              className={`doru-const-chip ${
                constellationMode === 'chronological' ? 'active' : ''
              }`}
              onClick={() => {
                soundEngine.playChipTick();
                setConstellationMode('chronological');
                setDrawAnimKey((k) => k + 1);
              }}
            >
              <Waypoints size={12} strokeWidth={1.9} />
              <span>Ruta</span>
            </button>
          </div>

          {/* Top-Right Live Distance & Stars Badge */}
          {constellationGraph.nodes.length > 0 && (
            <div className="constellation-distance-badge tabular">
              <strong>{formatKm(constellationGraph.totalKm)}</strong>
              <span>
                · {constellationGraph.nodes.length}{' '}
                {constellationGraph.nodes.length === 1 ? 'estrella' : 'estrellas'}
              </span>
            </div>
          )}

          {/* Empty State if 0 geolocated memories exist (explicitly shows 0/2 requirement) */}
          {constellationGraph.nodes.length === 0 ? (
            <div className="constellation-empty-sky">
              <DoruletLogo size={42} mode="static" />
              <strong>Tu cielo aún está despejado</strong>
              <p>
                Necesitas al menos <strong>2 recuerdos con ubicación</strong> para trazar tu
                primera constelación y calcular kilómetros reales.
              </p>
              <div className="const-req-pill tabular">
                <span className="const-req-dots" aria-hidden="true">
                  <i />
                  <i />
                </span>
                <span>0 / 2 recuerdos con ubicación</span>
              </div>
            </div>
          ) : (
            <svg
              key={`${constellationMode}-${drawAnimKey}`}
              className="constellation-interactive-svg"
              viewBox={`0 0 ${constellationGraph.width} ${constellationGraph.height}`}
              role="img"
              aria-label={`Constelación con ${constellationGraph.nodes.length} estrellas y ${formatKm(constellationGraph.totalKm)}`}
            >
              <defs>
                <linearGradient id="constLineGold" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#F2B84B" />
                  <stop offset="100%" stopColor="#E87A5D" />
                </linearGradient>
                <radialGradient id="constDoruHalo" cx="50%" cy="50%" r="50%">
                  <stop offset="0%" stopColor="#F2B84B" stopOpacity="0.55" />
                  <stop offset="55%" stopColor="#E87A5D" stopOpacity="0.16" />
                  <stop offset="100%" stopColor="#F2B84B" stopOpacity="0" />
                </radialGradient>
              </defs>

              {/* Subtle Astronomical Coordinate Circle (4px depth parallax) */}
              <g className="gyro-ring-layer">
                <circle
                  cx={constellationGraph.width / 2}
                  cy={constellationGraph.height / 2}
                  r={Math.min(constellationGraph.width, constellationGraph.height) * 0.42}
                  fill="none"
                  stroke="rgba(248, 250, 252, 0.08)"
                  strokeWidth="1"
                  strokeDasharray="3 5"
                />
              </g>

              {/* Animated Constellation Lines */}
              {constellationGraph.edges.map((ed, idx) => (
                <line
                  key={ed.id}
                  x1={ed.x1}
                  y1={ed.y1}
                  x2={ed.x2}
                  y2={ed.y2}
                  stroke={ed.involvesDoru ? 'url(#constLineGold)' : 'rgba(139, 133, 245, 0.48)'}
                  strokeWidth={ed.involvesDoru ? 1.55 : 1.2}
                  strokeLinecap="round"
                  strokeDasharray={Math.max(1, ed.lengthPx)}
                  style={
                    {
                      '--edge-len': Math.max(1, ed.lengthPx),
                      '--edge-delay': `${Math.min(idx * 90, 900)}ms`,
                    } as React.CSSProperties
                  }
                  className="const-edge-reveal"
                />
              ))}

              {/* Interactive Star Nodes */}
              {constellationGraph.nodes.map((nd, idx) => {
                const isSelected = nd.id === selectedId;
                return (
                  <g
                    key={nd.id}
                    transform={`translate(${nd.x}, ${nd.y})`}
                    className={`const-star-hit ${isSelected ? 'is-selected' : ''}`}
                    style={{ '--node-delay': `${Math.min(idx * 65, 780)}ms` } as React.CSSProperties}
                    onClick={(e) => {
                      e.stopPropagation();
                      soundEngine.playConstellationStep(idx, nd.isDoru);
                      setSelectedId(nd.id);
                    }}
                  >
                    {/* Generous invisible hit target for easy mobile tapping */}
                    <circle cx={0} cy={0} r={18} fill="transparent" />

                    {nd.isDoru ? (
                      <>
                        <circle
                          cx={0}
                          cy={0}
                          r={isSelected ? 21 : 15}
                          fill="url(#constDoruHalo)"
                          className="const-node-halo-pulse"
                        />
                        <g
                          transform={`scale(${isSelected ? 0.115 : 0.09}) translate(-100, -100)`}
                          className="const-node-pop"
                        >
                          <path
                            d="M 100 74 L 144 56 L 126 100 L 144 144 L 100 126 L 56 144 L 74 100 L 56 56 Z"
                            fill="#DE6B4F"
                          />
                          <path
                            d="M 98.5 22 Q 100 18.5 101.5 22 C 107 73 127 93 178 98.5 Q 181.5 100 178 101.5 C 127 107 107 127 101.5 178 Q 100 181.5 98.5 178 C 93 127 73 107 22 101.5 Q 18.5 100 22 98.5 C 73 93 93 73 98.5 22 Z"
                            fill="url(#constLineGold)"
                          />
                        </g>
                      </>
                    ) : (
                      <g className="const-node-pop">
                        {isSelected && (
                          <circle
                            cx={0}
                            cy={0}
                            r={11}
                            fill="rgba(139, 133, 245, 0.28)"
                          />
                        )}
                        <circle
                          cx={0}
                          cy={0}
                          r={isSelected ? 5 : 3.4}
                          fill="#F8FAFC"
                          stroke="#8B85F5"
                          strokeWidth={1.35}
                        />
                      </g>
                    )}
                  </g>
                );
              })}
            </svg>
          )}

          {/* Bottom Floating Action Buttons (Recorrer 3D + Compartir 2D) OR 1/2 progress hint */}
          {constellationGraph.nodes.length === 1 && !selectedEntry && (
            <div className="constellation-one-star-hint" onClick={(e) => e.stopPropagation()}>
              <span className="const-req-dots" aria-hidden="true">
                <i className="is-lit" />
                <i />
              </span>
              <span>
                <strong>1 / 2 estrellas</strong> · Agrega 1 recuerdo más con ubicación para trazar
                tu constelación
              </span>
            </div>
          )}

          {constellationGraph.nodes.length >= 2 && !selectedEntry && (
            <div
              className="constellation-bottom-actions"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                className="const-action-play"
                onClick={() => {
                  requestGyroPermission();
                  soundEngine.unlock();
                  soundEngine.playTap();
                  setFlythroughOpen(true);
                }}
              >
                <Play size={13} strokeWidth={2} fill="currentColor" />
                <span>Recorrer</span>
              </button>
              <button
                type="button"
                className="const-action-share"
                onClick={() => {
                  soundEngine.playTap();
                  setPosterOpen(true);
                }}
              >
                <Share2 size={13} strokeWidth={1.85} />
                <span>Compartir</span>
              </button>
            </div>
          )}
        </div>

        {/* SHARED Anchored Bottom Floating Detail Card (Works identically in Map & Constellation!) */}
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

      {/* 3D Cinematic Constellation Flythrough Overlay */}
      <ConstellationFlythroughModal
        isOpen={flythroughOpen}
        graph={constellationGraph}
        title={constellationTitle}
        onClose={() => setFlythroughOpen(false)}
        onSharePoster={() => {
          setFlythroughOpen(false);
          setPosterOpen(true);
        }}
      />

      {/* 2D Shareable 9:16 "Carta Astral Dorulet" PNG Modal */}
      <ConstellationPosterModal
        isOpen={posterOpen}
        graph={constellationGraph}
        title={constellationTitle}
        mode={constellationMode}
        onChangeMode={setConstellationMode}
        onClose={() => setPosterOpen(false)}
      />
    </div>
  );
};
