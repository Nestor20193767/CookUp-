import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Check,
  Compass,
  Loader2,
  LocateFixed,
  Map as MapIcon,
  MapPin,
  Search,
  X,
} from 'lucide-react';
import { api } from '../api';
import type { PlaceSuggestion, ZoneOption } from '../types';
import { getSavedLang } from '../utils/i18n';
import { detectUserRegion } from '../utils/locale';
import { soundEngine } from '../utils/soundEngine';

interface PlaceSearchPickerProps {
  direccion: string;
  lat: number | null;
  lon: number | null;
  zones: ZoneOption[];
  isDoruScore?: boolean;
  onChange: (next: { direccion: string; lat: number | null; lon: number | null }) => void;
  onSuggestName?: (placeName: string) => void;
}

const OSM_TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const REGION_DEFAULT_CENTER: [number, number] = detectUserRegion().defaultCenter;

function buildPickerPinHtml(isDoru: boolean): string {
  if (isDoru) {
    return `
      <div class="doru-picker-pin is-doru">
        <span class="doru-pin-halo"></span>
        <svg viewBox="0 0 200 200" width="28" height="28" aria-hidden="true" class="doru-pin-svg">
          <defs>
            <linearGradient id="pickerPinGrad" x1="15%" y1="10%" x2="85%" y2="90%">
              <stop offset="0%" stop-color="#F2B84B" />
              <stop offset="55%" stop-color="#F0944D" />
              <stop offset="100%" stop-color="#E87A5D" />
            </linearGradient>
          </defs>
          <path d="M 100 74 L 144 56 L 126 100 L 144 144 L 100 126 L 56 144 L 74 100 L 56 56 Z" fill="#DE6B4F" />
          <path d="M 98.5 22 Q 100 18.5 101.5 22 C 107 73 127 93 178 98.5 Q 181.5 100 178 101.5 C 127 107 107 127 101.5 178 Q 100 181.5 98.5 178 C 93 127 73 107 22 101.5 Q 18.5 100 22 98.5 C 73 93 93 73 98.5 22 Z" fill="url(#pickerPinGrad)" />
        </svg>
      </div>
    `;
  }
  return `
    <div class="doru-picker-pin">
      <span class="doru-picker-dot"></span>
    </div>
  `;
}

export const PlaceSearchPicker: React.FC<PlaceSearchPickerProps> = ({
  direccion,
  lat,
  lon,
  zones,
  isDoruScore = false,
  onChange,
  onSuggestName,
}) => {
  const [results, setResults] = useState<PlaceSuggestion[]>([]);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [locating, setLocating] = useState(false);
  const [gpsError, setGpsError] = useState('');
  const [mapOpen, setMapOpen] = useState<boolean>(() => lat != null && lon != null);

  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const mapElRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const skipNextSearchRef = useRef(false);
  const latestReqRef = useRef(0);

  const hasCoords = lat != null && lon != null && Number.isFinite(lat) && Number.isFinite(lon);

  // Automatically reveal the mini-map when editing an experience that already has coordinates
  useEffect(() => {
    if (hasCoords) {
      setMapOpen(true);
    }
  }, [hasCoords]);

  // Close suggestions dropdown on outside click
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (!wrapperRef.current?.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  // Debounced Uber-style autocomplete search via backend /api/places/search
  useEffect(() => {
    if (skipNextSearchRef.current) {
      skipNextSearchRef.current = false;
      return;
    }
    const q = direccion.trim();
    if (q.length < 2 || !dropdownOpen) {
      setResults([]);
      setSearching(false);
      return;
    }

    const reqId = ++latestReqRef.current;
    setSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const biasLat = lat ?? REGION_DEFAULT_CENTER[0];
        const biasLon = lon ?? REGION_DEFAULT_CENTER[1];
        const hits = await api.searchPlaces(q, biasLat, biasLon, getSavedLang());
        if (reqId !== latestReqRef.current) return;
        setResults(hits);
      } catch {
        if (reqId === latestReqRef.current) setResults([]);
      } finally {
        if (reqId === latestReqRef.current) setSearching(false);
      }
    }, 320);

    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [direccion, dropdownOpen]);

  const isPeruRegion = detectUserRegion().countryCode === 'PE';
  const quickZones = useMemo(
    () =>
      isPeruRegion
        ? zones.filter((z) => z.lat != null && z.lon != null).slice(0, 8)
        : [],
    [zones, isPeruRegion]
  );

  const handleSelectSuggestion = (item: PlaceSuggestion) => {
    soundEngine.playPinDrop();
    skipNextSearchRef.current = true;
    setDropdownOpen(false);
    setResults([]);
    setGpsError('');
    setMapOpen(true);
    onChange({
      direccion: item.address,
      lat: item.lat,
      lon: item.lon,
    });
    if (onSuggestName && item.source === 'osm') {
      onSuggestName(item.name);
    }
  };

  const handleUseCurrentLocation = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsError('Tu navegador no permite obtener la ubicación GPS.');
      return;
    }
    soundEngine.playTap();
    setLocating(true);
    setGpsError('');

    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const nextLat = Number(pos.coords.latitude.toFixed(6));
        const nextLon = Number(pos.coords.longitude.toFixed(6));
        setMapOpen(true);
        try {
          const rev = await api.reversePlace(nextLat, nextLon, getSavedLang());
          skipNextSearchRef.current = true;
          onChange({
            direccion: rev.address || `${nextLat.toFixed(4)}, ${nextLon.toFixed(4)}`,
            lat: nextLat,
            lon: nextLon,
          });
          soundEngine.playPinDrop();
        } catch {
          skipNextSearchRef.current = true;
          onChange({
            direccion: direccion || `${nextLat.toFixed(4)}, ${nextLon.toFixed(4)}`,
            lat: nextLat,
            lon: nextLon,
          });
        } finally {
          setLocating(false);
        }
      },
      () => {
        setLocating(false);
        setGpsError('Activa el permiso de ubicación o busca el lugar arriba.');
      },
      { enableHighAccuracy: true, timeout: 9000, maximumAge: 60000 }
    );
  };

  const handleMapPinMove = async (nextLat: number, nextLon: number) => {
    const cleanLat = Number(nextLat.toFixed(6));
    const cleanLon = Number(nextLon.toFixed(6));
    soundEngine.playChipTick();
    skipNextSearchRef.current = true;
    onChange({
      direccion: direccion || 'Ubicando dirección...',
      lat: cleanLat,
      lon: cleanLon,
    });
    try {
      const rev = await api.reversePlace(cleanLat, cleanLon, getSavedLang());
      skipNextSearchRef.current = true;
      onChange({
        direccion: rev.address,
        lat: cleanLat,
        lon: cleanLon,
      });
    } catch {
      // Keep coordinates even if reverse lookup is momentarily offline
    }
  };

  // Initialize / destroy interactive Leaflet mini-map when mapOpen toggles
  useEffect(() => {
    if (!mapOpen) {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        markerRef.current = null;
      }
      return;
    }

    const el = mapElRef.current;
    if (!el || mapRef.current) return;

    const initialCenter: [number, number] = hasCoords
      ? [lat!, lon!]
      : REGION_DEFAULT_CENTER;

    const map = L.map(el, {
      center: initialCenter,
      zoom: hasCoords ? 16 : 12,
      zoomControl: false,
      attributionControl: true,
    });
    map.attributionControl.setPosition('bottomleft');
    map.attributionControl.setPrefix(false);

    L.tileLayer(OSM_TILES, {
      attribution: '&copy; OSM',
      maxZoom: 19,
    }).addTo(map);

    map.on('click', (ev: L.LeafletMouseEvent) => {
      handleMapPinMove(ev.latlng.lat, ev.latlng.lng);
    });

    mapRef.current = map;
    const t = window.setTimeout(() => map.invalidateSize(), 220);

    return () => {
      window.clearTimeout(t);
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapOpen]);

  // Keep draggable marker synced with (lat, lon, isDoruScore)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapOpen) return;

    if (!hasCoords) {
      if (markerRef.current) {
        markerRef.current.remove();
        markerRef.current = null;
      }
      return;
    }

    const icon = L.divIcon({
      className: 'doru-leaflet-div-icon',
      html: buildPickerPinHtml(isDoruScore),
      iconSize: [36, 36],
      iconAnchor: [18, 18],
    });

    if (!markerRef.current) {
      const m = L.marker([lat!, lon!], { icon, draggable: true }).addTo(map);
      m.on('dragend', () => {
        const pos = m.getLatLng();
        handleMapPinMove(pos.lat, pos.lng);
      });
      markerRef.current = m;
    } else {
      markerRef.current.setLatLng([lat!, lon!]);
      markerRef.current.setIcon(icon);
    }

    map.setView([lat!, lon!], Math.max(map.getZoom(), 15), { animate: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lat, lon, hasCoords, mapOpen, isDoruScore]);

  return (
    <div ref={wrapperRef} className="form-group place-picker-group">
      <div className="label-row">
        <label className="label-with-icon">
          <MapPin size={14} strokeWidth={1.75} /> Buscar ubicación o lugar
        </label>
        {hasCoords && (
          <span className="place-pinned-badge">
            <Check size={11} strokeWidth={2.5} /> En el mapa
          </span>
        )}
      </div>

      {/* Uber-style Search Input + Dropdown */}
      <div className="place-search-box">
        <div className="input-icon-wrap search-input-wrap place-input-wrap">
          {searching ? (
            <Loader2 size={15} strokeWidth={1.9} className="place-spin-icon" />
          ) : (
            <Search size={15} strokeWidth={1.75} className="search-lens-icon" />
          )}
          <input
            type="text"
            placeholder="Busca un café, restaurante, parque o ruta..."
            value={direccion}
            onFocus={() => setDropdownOpen(true)}
            onChange={(e) => {
              setDropdownOpen(true);
              setGpsError('');
              onChange({
                direccion: e.target.value,
                lat: e.target.value.trim() ? lat : null,
                lon: e.target.value.trim() ? lon : null,
              });
            }}
            autoComplete="off"
          />
          {direccion && (
            <button
              type="button"
              className="place-clear-btn"
              onClick={() => {
                soundEngine.playTap();
                setResults([]);
                setDropdownOpen(false);
                onChange({ direccion: '', lat: null, lon: null });
              }}
              aria-label="Limpiar dirección"
            >
              <X size={14} strokeWidth={2} />
            </button>
          )}
        </div>

        {/* Autocomplete Suggestions Dropdown */}
        {dropdownOpen && (results.length > 0 || (searching && direccion.trim().length >= 2)) && (
          <div className="place-suggestions-list" role="listbox">
            {searching && results.length === 0 && (
              <div className="place-suggestion-loading">
                <Loader2 size={14} strokeWidth={2} className="place-spin-icon" />
                <span>Buscando lugares cercanos...</span>
              </div>
            )}
            {results.map((item) => (
              <button
                key={item.id}
                type="button"
                className="place-suggestion-item"
                onClick={() => handleSelectSuggestion(item)}
              >
                <span className={`place-sug-icon ${item.source === 'zone' ? 'is-zone' : ''}`}>
                  {item.source === 'zone' ? (
                    <Compass size={14} strokeWidth={1.85} />
                  ) : (
                    <MapPin size={14} strokeWidth={1.85} />
                  )}
                </span>
                <span className="place-sug-copy">
                  <strong>{item.name}</strong>
                  <small>{item.subtitle}</small>
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Action Buttons: GPS Current Location + Toggle Interactive Mini-Map */}
      <div className="place-quick-actions">
        <button
          type="button"
          className="place-action-pill"
          disabled={locating}
          onClick={handleUseCurrentLocation}
        >
          {locating ? (
            <Loader2 size={13} strokeWidth={2} className="place-spin-icon" />
          ) : (
            <LocateFixed size={13} strokeWidth={1.85} />
          )}
          <span>{locating ? 'Ubicando...' : 'Mi ubicación'}</span>
        </button>

        <button
          type="button"
          className={`place-action-pill ${mapOpen ? 'is-active' : ''}`}
          onClick={() => {
            soundEngine.playChipTick();
            setMapOpen((v) => !v);
          }}
        >
          <MapIcon size={13} strokeWidth={1.85} />
          <span>{mapOpen ? 'Ocultar mapa' : 'Fijar en el mapa'}</span>
        </button>

        {hasCoords && (
          <button
            type="button"
            className="place-action-pill place-action-clear"
            onClick={() => {
              soundEngine.playTap();
              onChange({ direccion, lat: null, lon: null });
            }}
          >
            <X size={12} strokeWidth={2} />
            <span>Quitar pin</span>
          </button>
        )}
      </div>

      {gpsError && <p className="place-gps-error">{gpsError}</p>}

      {/* Quick Zone Chips when no pin is picked yet */}
      {!hasCoords && quickZones.length > 0 && (
        <div className="place-zone-rail" aria-label="Zonas rápidas">
          {quickZones.map((z) => (
            <button
              key={z.label}
              type="button"
              className="place-zone-chip"
              onClick={() => {
                soundEngine.playChipTick();
                skipNextSearchRef.current = true;
                setDropdownOpen(false);
                setMapOpen(true);
                onChange({
                  direccion: z.nombre,
                  lat: z.lat,
                  lon: z.lon,
                });
              }}
            >
              {z.label.split(',')[0]}
            </button>
          ))}
        </div>
      )}

      {/* Interactive Mini-Map (Tap or Drag Pin to Fine-Tune Exact Spot!) */}
      {mapOpen && (
        <div
          className="place-minimap-wrap doru-map-frame"
          onPointerDown={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
        >
          <div ref={mapElRef} className="place-minimap-canvas" />
          <div className="place-minimap-hint">
            <MapPin size={12} strokeWidth={2} />
            <span>
              {hasCoords
                ? 'Toca el mapa o arrastra el pin para ajustar'
                : 'Toca en el mapa para colocar el pin exacto'}
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
