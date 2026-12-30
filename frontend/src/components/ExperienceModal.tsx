import React, { useEffect, useRef, useState } from 'react';
import {
  Calendar,
  Camera,
  Check,
  Coins,
  ImagePlus,
  Lock,
  Orbit,
  PenLine,
  Plus,
  Repeat,
  Sparkles,
  Star,
  Tag,
  Trash2,
  User,
  Users,
  X,
} from 'lucide-react';
import type {
  Category,
  CurrencyCode,
  Experience,
  ExperiencePayload,
  OrbitInfo,
  ZoneOption,
} from '../types';
import { compressImageToDataUrl } from '../utils/imageCompress';
import { useI18n } from '../utils/i18n';
import { CURRENCIES, getCurrencyMeta, getLocalIsoDate, isValidCurrency } from '../utils/locale';
import { MAX_PHOTOS_PER_EXPERIENCE, parsePhotos, serializePhotos } from '../utils/photos';
import { soundEngine } from '../utils/soundEngine';
import { AppIcon } from './AppIcon';
import { DoruletLogo } from './DoruletLogo';
import { PlaceSearchPicker } from './PlaceSearchPicker';
import { UserAvatar } from './UserAvatar';

interface ExperienceModalProps {
  isOpen: boolean;
  closing?: boolean;
  categories: Category[];
  zones: ZoneOption[];
  defaultCurrency: CurrencyCode;
  editing: Experience | null;
  initialDate?: string | null;
  initialDraft?: {
    nombre?: string;
    categoriaName?: string;
    direccion?: string;
    lat?: number | null;
    lon?: number | null;
    rango_costo?: string;
    puntaje?: number;
    comentarios?: string;
    compania?: string;
    quien_fue?: string;
  } | null;
  personalSpaceId?: string;
  activeSpaceId?: string;
  orbits?: OrbitInfo[];
  currentUserName?: string;
  activeOrbit?: OrbitInfo | null;
  onClose: () => void;
  onSave: (payload: ExperiencePayload, editingId?: string) => Promise<void>;
  onDelete?: (exp: Experience) => void;
  onQuickCreateCategory: (name: string) => Promise<Category | null>;
}

const REASONS = [
  'Casual / Salida cotidiana',
  'Cita Romántica',
  'Trekking / Cumbre',
  'Aniversario',
  'Cumpleaños',
  'Viaje / Vacaciones',
  'Celebración de Logro',
  'Antojo Especial',
  'Salida con Amigos',
  'Reunión Familiar',
  'Otra razón...',
];

const COMPANIONS = ['En Pareja', 'Con Amigos', 'En Familia', 'Solo', 'Trabajo', 'Pasajeros'];
const COSTS = ['$', '$$', '$$$', '$$$$'];
const WOULD_RETURN = ['¡Sin duda!', 'Tal vez', 'No volvería'];

const DRAFT_STORAGE_KEY = 'dorulet_memory_draft_v1';
const DRAFT_OPEN_FLAG = 'dorulet_memory_modal_open';

export function hasSavedMemoryDraft(): boolean {
  try {
    return sessionStorage.getItem(DRAFT_OPEN_FLAG) === '1';
  } catch {
    return false;
  }
}

export function clearMemoryDraft(): void {
  try {
    sessionStorage.removeItem(DRAFT_STORAGE_KEY);
    sessionStorage.removeItem(DRAFT_OPEN_FLAG);
  } catch {
    // ignore
  }
}

function getCompanionPlaceholder(compania: string): string {
  if (compania === 'En Pareja') return 'Pasajeros externos (ej: Lucía, amigos...)';
  if (compania === 'Con Amigos') return 'Pasajeros externos (ej: Valeria, Pablo...)';
  if (compania === 'En Familia') return 'Pasajeros externos (ej: Mamá, Papá, Hermano...)';
  if (compania === 'Trabajo') return 'Pasajeros externos (ej: Team Diseño, Oficina...)';
  if (compania === 'Pasajeros') return 'Ej: Personas fuera de la Órbita, invitados...';
  return 'Nombre de quien te acompañó';
}

function getDoruletRatingMicrocopy(score: number): { filledStars: number; label: string } {
  if (score >= 9.0) return { filledStars: 5, label: 'Inolvidable, para repetir siempre' };
  if (score >= 7.5) return { filledStars: 4, label: 'Gran recuerdo, vale la pena volver' };
  if (score >= 5.0) return { filledStars: 3, label: 'Buen momento, cumplió' };
  return { filledStars: 2, label: 'Anécdota para contar (y no repetir)' };
}

export const ExperienceModal: React.FC<ExperienceModalProps> = ({
  isOpen,
  closing = false,
  categories,
  zones,
  defaultCurrency,
  editing,
  initialDate = null,
  initialDraft = null,
  personalSpaceId = '',
  activeSpaceId = '',
  orbits = [],
  currentUserName = '',
  activeOrbit = null,
  onClose,
  onSave,
  onDelete,
  onQuickCreateCategory,
}) => {
  const { lang } = useI18n();
  const today = getLocalIsoDate();

  const [categoryId, setCategoryId] = useState<number>(categories[0]?.id ?? 0);
  const [nombre, setNombre] = useState('');
  const [puntaje, setPuntaje] = useState(9.0);
  const [puntajeText, setPuntajeText] = useState('9.0');
  const [fecha, setFecha] = useState(today);
  const [direccion, setDireccion] = useState('');
  const [lat, setLat] = useState<number | null>(null);
  const [lon, setLon] = useState<number | null>(null);
  const [razonChoice, setRazonChoice] = useState('Cita Romántica');
  const [razonCustom, setRazonCustom] = useState('');
  const [compania, setCompania] = useState('En Pareja');
  const [quienFue, setQuienFue] = useState('');
  const [rangoCosto, setRangoCosto] = useState('$$');
  const [montoText, setMontoText] = useState('');
  const [moneda, setMoneda] = useState<CurrencyCode>(defaultCurrency);
  const [volveria, setVolveria] = useState('¡Sin duda!');
  const [comentarios, setComentarios] = useState('');
  const [etiquetas, setEtiquetas] = useState('');
  const [fotos, setFotos] = useState<string[]>([]);
  const [processingPhotos, setProcessingPhotos] = useState(false);
  const [selectedDestinations, setSelectedDestinations] = useState<string[]>([]);

  const [showNewCat, setShowNewCat] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [shakeField, setShakeField] = useState<{ field: 'nombre' | 'category'; key: number } | null>(null);
  const nombreInputRef = useRef<HTMLInputElement | null>(null);

  // Threshold crossing burst when sliding from < 9.0 to >= 9.0 (fires once per crossing)
  const prevScoreRef = useRef<number>(9.0);
  const [doruCrossKey, setDoruCrossKey] = useState(0);

  // Swipe-down-to-close on modal handle/header OR form top (scrollTop === 0) with velocity check
  const [sheetDragY, setSheetDragY] = useState(0);
  const sheetDragStartRef = useRef<{ x: number; y: number; time: number; active: boolean } | null>(null);
  const modalFormRef = useRef<HTMLFormElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setShakeField(null);
    setShowNewCat(false);
    setNewCatName('');
    setSheetDragY(0);
    setDoruCrossKey(0);

    if (editing) {
      setCategoryId(editing.category_id);
      setNombre(editing.nombre);
      setPuntaje(editing.puntaje);
      setPuntajeText(editing.puntaje.toFixed(1));
      prevScoreRef.current = editing.puntaje;
      setFecha(editing.fecha || today);
      setDireccion(editing.direccion || '');
      setLat(editing.lat);
      setLon(editing.lon);
      if (REASONS.includes(editing.razon_especial)) {
        setRazonChoice(editing.razon_especial);
        setRazonCustom('');
      } else {
        setRazonChoice('Otra razón...');
        setRazonCustom(editing.razon_especial || '');
      }
      setCompania(editing.compania || 'En Pareja');
      setQuienFue(editing.quien_fue || '');
      setRangoCosto(editing.rango_costo || '$$');
      setMontoText(editing.monto != null ? String(editing.monto) : '');
      setMoneda(editing.moneda || defaultCurrency);
      setVolveria(editing.volveria || '¡Sin duda!');
      setComentarios(editing.comentarios || '');
      setEtiquetas(editing.etiquetas || '');
      setFotos(parsePhotos(editing.foto));
    } else {
      // Restore unsaved draft if Android reloaded the PWA while taking a camera photo!
      let restored: Record<string, unknown> | null = null;
      try {
        const rawDraft = sessionStorage.getItem(DRAFT_STORAGE_KEY);
        if (rawDraft) restored = JSON.parse(rawDraft) as Record<string, unknown>;
      } catch {
        restored = null;
      }

      if (restored && typeof restored === 'object') {
        const savedCatId = Number(restored.categoryId || 0);
        const validCat = categories.some((c) => c.id === savedCatId)
          ? savedCatId
          : categories[0]?.id ?? 0;
        setCategoryId(validCat);
        setNombre(String(restored.nombre || ''));
        const p = Number(restored.puntaje ?? 9.0);
        const safeP = Number.isFinite(p) ? p : 9.0;
        setPuntaje(safeP);
        setPuntajeText(safeP.toFixed(1));
        prevScoreRef.current = safeP;
        setFecha(String(restored.fecha || initialDate || today));
        setDireccion(String(restored.direccion || ''));
        setLat(typeof restored.lat === 'number' ? restored.lat : null);
        setLon(typeof restored.lon === 'number' ? restored.lon : null);
        setRazonChoice(String(restored.razonChoice || 'Cita Romántica'));
        setRazonCustom(String(restored.razonCustom || ''));
        setCompania(String(restored.compania || (activeOrbit ? 'En Pareja' : 'Solo')));
        setQuienFue(String(restored.quienFue || ''));
        setRangoCosto(String(restored.rangoCosto || '$$'));
        setMontoText(String(restored.montoText || ''));
        setMoneda(isValidCurrency(restored.moneda) ? restored.moneda : defaultCurrency);
        setVolveria(String(restored.volveria || '¡Sin duda!'));
        setComentarios(String(restored.comentarios || ''));
        setEtiquetas(String(restored.etiquetas || ''));
        setFotos(Array.isArray(restored.fotos) ? (restored.fotos as string[]) : []);
        const defaultDest = activeSpaceId || personalSpaceId;
        setSelectedDestinations(
          Array.isArray(restored.selectedDestinations) && restored.selectedDestinations.length > 0
            ? (restored.selectedDestinations as string[])
            : defaultDest
            ? [defaultDest]
            : []
        );
      } else {
        const matchedCat = initialDraft?.categoriaName
          ? categories.find(
              (c) => c.name.toLowerCase() === initialDraft.categoriaName!.toLowerCase()
            )
          : undefined;
        setCategoryId(matchedCat?.id ?? categories[0]?.id ?? 0);
        setNombre(initialDraft?.nombre || '');
        const initScore = initialDraft?.puntaje ?? 9.0;
        setPuntaje(initScore);
        setPuntajeText(initScore.toFixed(1));
        prevScoreRef.current = initScore;
        setFecha(initialDate || today);
        setDireccion(initialDraft?.direccion || '');
        setLat(initialDraft?.lat ?? null);
        setLon(initialDraft?.lon ?? null);
        setRazonChoice('Cita Romántica');
        setRazonCustom('');
        // Pre-fill companion & participants (from Sincronía or Orbit defaults)
        const defaultCompania =
          initialDraft?.compania ||
          (activeOrbit
            ? activeOrbit.orbit_type === 'amigos'
              ? 'Con Amigos'
              : activeOrbit.orbit_type === 'familia'
              ? 'En Familia'
              : activeOrbit.orbit_type === 'trabajo'
              ? 'Trabajo'
              : 'En Pareja'
            : 'Solo');
        setCompania(defaultCompania);
        setQuienFue(initialDraft?.quien_fue || '');
        setRangoCosto(initialDraft?.rango_costo || '$$');
        setMontoText('');
        setMoneda(defaultCurrency);
        setVolveria('¡Sin duda!');
        setComentarios(initialDraft?.comentarios || '');
        setEtiquetas('');
        setFotos([]);
        const defaultDest = activeSpaceId || personalSpaceId;
        setSelectedDestinations(defaultDest ? [defaultDest] : []);
      }
    }
  }, [isOpen, editing, initialDate, categories, today, defaultCurrency, activeSpaceId, personalSpaceId, activeOrbit]);

  // Continuously persist create-mode draft to sessionStorage so Android camera OOM reloads never lose work
  useEffect(() => {
    if (!isOpen || editing) return;
    try {
      sessionStorage.setItem(DRAFT_OPEN_FLAG, '1');
      const draftObj = {
        categoryId,
        nombre,
        puntaje,
        fecha,
        direccion,
        lat,
        lon,
        razonChoice,
        razonCustom,
        compania,
        quienFue,
        rangoCosto,
        montoText,
        moneda,
        volveria,
        comentarios,
        etiquetas,
        selectedDestinations,
        fotos,
      };
      const serialized = JSON.stringify(draftObj);
      if (serialized.length < 2_200_000) {
        sessionStorage.setItem(DRAFT_STORAGE_KEY, serialized);
      } else {
        sessionStorage.setItem(
          DRAFT_STORAGE_KEY,
          JSON.stringify({ ...draftObj, fotos: fotos.slice(0, 1) })
        );
      }
    } catch {
      // ignore quota limits
    }
  }, [
    isOpen,
    editing,
    categoryId,
    nombre,
    puntaje,
    fecha,
    direccion,
    lat,
    lon,
    razonChoice,
    razonCustom,
    compania,
    quienFue,
    rangoCosto,
    montoText,
    moneda,
    volveria,
    comentarios,
    etiquetas,
    selectedDestinations,
    fotos,
  ]);

  // Lock background page scroll while modal is open & prevent native pull-to-refresh when swiping down at form top
  useEffect(() => {
    if (!isOpen) return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverscroll = document.documentElement.style.overscrollBehavior;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overscrollBehavior = 'none';

    const formEl = modalFormRef.current;
    let startX = 0;
    let startY = 0;
    const onTouchStart = (ev: TouchEvent) => {
      const t = ev.touches[0];
      if (!t) return;
      startX = t.clientX;
      startY = t.clientY;
    };
    const onTouchMove = (ev: TouchEvent) => {
      if (!formEl) return;
      if ((ev.target as HTMLElement)?.closest?.('.place-minimap-wrap')) return;
      const t = ev.touches[0];
      if (!t) return;
      const dx = t.clientX - startX;
      const dy = t.clientY - startY;
      if (formEl.scrollTop <= 1 && dy > 6 && Math.abs(dy) > Math.abs(dx)) {
        ev.preventDefault();
      }
    };
    formEl?.addEventListener('touchstart', onTouchStart, { passive: true });
    formEl?.addEventListener('touchmove', onTouchMove, { passive: false });

    return () => {
      formEl?.removeEventListener('touchstart', onTouchStart);
      formEl?.removeEventListener('touchmove', onTouchMove);
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overscrollBehavior = prevHtmlOverscroll;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const feedback = getDoruletRatingMicrocopy(puntaje);

  const handleScoreChange = (nextScore: number, syncText = true) => {
    const clamped = Math.min(10, Math.max(1, Math.round(nextScore * 10) / 10));
    const prev = prevScoreRef.current;
    prevScoreRef.current = clamped;
    setPuntaje(clamped);
    if (syncText) {
      setPuntajeText(clamped.toFixed(1));
    }

    // Fire 1 Medium haptic + crystal chime + star pop + golden sheen ONLY when crossing < 9.0 -> >= 9.0
    if (prev < 9.0 && clamped >= 9.0) {
      setDoruCrossKey((k) => k + 1);
      soundEngine.playDoruThreshold();
      try {
        if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          navigator.vibrate(22);
        }
      } catch {
        // ignore
      }
    }
  };

  const handleSheetDragStart = (e: React.PointerEvent, fromForm = false) => {
    if (fromForm) {
      if (
        (e.target as HTMLElement)?.closest?.(
          'input, textarea, select, button, label, .place-minimap-wrap, .place-suggestions-list'
        )
      ) {
        return;
      }
      if ((modalFormRef.current?.scrollTop ?? 0) > 1) return;
    } else {
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }
    sheetDragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      time: performance.now(),
      active: !fromForm,
    };
  };

  const handleSheetDragMove = (e: React.PointerEvent) => {
    const st = sheetDragStartRef.current;
    if (!st) return;
    const dx = e.clientX - st.x;
    const dy = e.clientY - st.y;

    if (!st.active) {
      if (dy > 10 && Math.abs(dy) > Math.abs(dx) * 1.15 && (modalFormRef.current?.scrollTop ?? 0) <= 1) {
        st.active = true;
      } else if (Math.abs(dx) > 10 || dy < -6) {
        sheetDragStartRef.current = null;
        return;
      } else {
        return;
      }
    }

    setSheetDragY(Math.max(0, dy));
  };

  const handleSheetDragEnd = (e?: React.PointerEvent) => {
    const st = sheetDragStartRef.current;
    if (!st) return;
    const dy = e ? Math.max(0, e.clientY - st.y) : sheetDragY;
    const dt = Math.max(1, performance.now() - st.time);
    const vy = dy / dt;
    const wasActive = st.active;
    sheetDragStartRef.current = null;

    if (wasActive && (dy > 100 || (dy > 42 && vy > 0.5))) {
      soundEngine.playTap();
      setSheetDragY(0);
      clearMemoryDraft();
      onClose();
    } else {
      setSheetDragY(0);
    }
  };

  const handlePhotosUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    const files = Array.from(fileList);
    e.target.value = ''; // Allow taking/picking another photo immediately on iOS/Android

    const remainingSlots = MAX_PHOTOS_PER_EXPERIENCE - fotos.length;
    if (remainingSlots <= 0) {
      setError(`Puedes guardar hasta ${MAX_PHOTOS_PER_EXPERIENCE} fotos por recuerdo.`);
      return;
    }

    setProcessingPhotos(true);
    setError('');
    try {
      const selected = files.slice(0, remainingSlots);
      const compressedList: string[] = [];
      for (const f of selected) {
        const dataUrl = await compressImageToDataUrl(f);
        compressedList.push(dataUrl);
      }
      setFotos((prev) => [...prev, ...compressedList].slice(0, MAX_PHOTOS_PER_EXPERIENCE));
      if (compressedList.length > 0) {
        soundEngine.playPhotoShutter();
      }
      if (files.length > remainingSlots) {
        setError(`Se agregaron ${remainingSlots} foto(s) (máximo ${MAX_PHOTOS_PER_EXPERIENCE} por recuerdo).`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudieron procesar las fotos.');
    } finally {
      setProcessingPhotos(false);
    }
  };

  const handleAddQuickCat = async () => {
    if (!newCatName.trim()) return;
    const created = await onQuickCreateCategory(newCatName.trim());
    if (created) {
      setCategoryId(created.id);
      setNewCatName('');
      setShowNewCat(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nombre.trim()) {
      soundEngine.playSoftError();
      setShakeField({ field: 'nombre', key: Date.now() });
      setError('Ingresa el nombre del lugar, experiencia o momento.');
      nombreInputRef.current?.focus();
      return;
    }
    if (!categoryId) {
      soundEngine.playSoftError();
      setShakeField({ field: 'category', key: Date.now() });
      setError('Selecciona una categoría.');
      return;
    }

    const finalReason =
      razonChoice === 'Otra razón...'
        ? razonCustom.trim() || 'Especial'
        : razonChoice;

    const normalizedAmount = montoText.trim().replace(',', '.');
    let parsedMonto: number | null = null;
    if (normalizedAmount !== '') {
      const num = Number(normalizedAmount);
      if (Number.isNaN(num) || num < 0) {
        soundEngine.playSoftError();
        setError('Ingresa un monto válido (por ejemplo: 85.50).');
        return;
      }
      parsedMonto = Number(num.toFixed(2));
    }

    // Unlock Web Audio inside direct tap gesture so iOS Safari plays post-save sound cleanly
    soundEngine.unlock();
    setSaving(true);
    setError('');
    try {
      await onSave(
        {
          category_id: categoryId,
          nombre: nombre.trim(),
          puntaje: Number(puntaje.toFixed(1)),
          fecha,
          direccion: direccion.trim(),
          lat,
          lon,
          razon_especial: finalReason,
          comentarios: comentarios.trim(),
          compania,
          quien_fue: compania === 'Solo' ? (currentUserName || '') : quienFue.trim(),
          rango_costo: rangoCosto,
          monto: parsedMonto,
          moneda,
          volveria,
          etiquetas: etiquetas.trim(),
          foto: serializePhotos(fotos),
          target_spaces:
            !editing && selectedDestinations.length > 0 ? selectedDestinations : undefined,
        },
        editing?.id
      );
      clearMemoryDraft();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al guardar el recuerdo.');
    } finally {
      setSaving(false);
    }
  };

  const modalBackdropAlpha = Math.max(0.18, 0.68 - Math.min(0.5, sheetDragY / 450));
  const modalSheetScale = Math.max(0.94, 1 - sheetDragY / 1800);

  return (
    <div
      className={`modal-backdrop ${closing ? 'modal-backdrop-closing' : ''}`}
      style={
        sheetDragY > 0
          ? { backgroundColor: `rgba(2, 6, 23, ${modalBackdropAlpha.toFixed(2)})` }
          : undefined
      }
      onClick={() => {
        clearMemoryDraft();
        onClose();
      }}
    >
      <div
        className={`modal-sheet ${closing ? 'modal-sheet-closing' : ''}`}
        style={
          sheetDragY > 0
            ? {
                animation: 'none',
                transform: `translate3d(0, ${sheetDragY}px, 0) scale(${modalSheetScale.toFixed(3)})`,
                transition: 'none',
              }
            : {
                transition: 'transform 0.24s cubic-bezier(0.22, 1, 0.36, 1)',
              }
        }
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="modal-drag-zone"
          onPointerDown={(e) => handleSheetDragStart(e, false)}
          onPointerMove={handleSheetDragMove}
          onPointerUp={handleSheetDragEnd}
          onPointerCancel={() => handleSheetDragEnd()}
        >
          <div className="modal-handle" />
          <header className="modal-header">
            <div>
              <h2 className={editing ? 'modal-title-edit-pulse' : ''}>
                {editing ? 'Editar Recuerdo' : 'Nuevo Recuerdo'}
              </h2>
              <p>Califica el presente y guárdalo en tu Álbum de recuerdos</p>
            </div>
            <button
              type="button"
              className="icon-btn"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => {
                clearMemoryDraft();
                onClose();
              }}
              aria-label="Cerrar"
            >
              <X size={20} strokeWidth={1.75} />
            </button>
          </header>
        </div>

        <form
          ref={modalFormRef}
          onSubmit={handleSubmit}
          className="modal-form"
          onPointerDown={(e) => handleSheetDragStart(e, true)}
          onPointerMove={handleSheetDragMove}
          onPointerUp={handleSheetDragEnd}
          onPointerCancel={() => handleSheetDragEnd()}
          noValidate
        >
          {error && <div className="inline-error">{error}</div>}

          {/* Guardar en: Compact Multi-Destination Selector (Mi Álbum + Órbitas) */}
          {!editing && personalSpaceId && orbits.length > 0 && (
            <div className="form-group dest-picker-group">
              <label className="heading-with-icon">
                <Orbit size={14} strokeWidth={1.85} className="accent-icon" />
                Guardar en:
              </label>
              <div className="dest-chip-rail">
                {[
                  { id: personalSpaceId, label: 'Mi Álbum', isPrivate: true },
                  ...orbits.map((o) => ({ id: o.id, label: o.name, isPrivate: false })),
                ].map((dest) => {
                  const isOn = selectedDestinations.includes(dest.id);
                  return (
                    <button
                      key={dest.id}
                      type="button"
                      className={`dest-chip ${isOn ? 'active' : ''}`}
                      onClick={() => {
                        soundEngine.playChipTick();
                        setSelectedDestinations((prev) => {
                          if (prev.includes(dest.id)) {
                            // Always keep at least 1 destination selected
                            if (prev.length <= 1) return prev;
                            return prev.filter((x) => x !== dest.id);
                          }
                          return [...prev, dest.id];
                        });
                      }}
                    >
                      {dest.isPrivate ? (
                        <Lock size={12} strokeWidth={2} />
                      ) : (
                        <Orbit size={12} strokeWidth={2} />
                      )}
                      <span>{dest.label}</span>
                      {isOn && <Check size={12} strokeWidth={2.5} />}
                    </button>
                  );
                })}
              </div>
              <span className="field-hint">
                {selectedDestinations.length === 1 && selectedDestinations[0] === personalSpaceId
                  ? '100% privado en tu Mi Álbum.'
                  : 'Solo se comparten los recuerdos elegidos · nunca tu ubicación en vivo.'}
              </span>
            </div>
          )}

          {/* Nombre */}
          <div
            key={shakeField?.field === 'nombre' ? `shake-n-${shakeField.key}` : 'field-n'}
            className={`form-group ${shakeField?.field === 'nombre' ? 'field-shake' : ''}`}
          >
            <label>Nombre del lugar, experiencia o momento *</label>
            <input
              ref={nombreInputRef}
              type="text"
              className={shakeField?.field === 'nombre' ? 'field-invalid' : ''}
              placeholder={
                lang === 'en'
                  ? 'e.g. Rooftop sunset, Specialty coffee, Ramen bar...'
                  : 'Ej: Café de especialidad, Mirador al atardecer, Cena...'
              }
              value={nombre}
              onChange={(e) => {
                setNombre(e.target.value);
                if (shakeField?.field === 'nombre') setShakeField(null);
              }}
            />
          </div>

          {/* Categoría + Quick Add */}
          <div
            key={shakeField?.field === 'category' ? `shake-c-${shakeField.key}` : 'field-c'}
            className={`form-group ${shakeField?.field === 'category' ? 'field-shake' : ''}`}
          >
            <div className="label-row">
              <label>Categoría *</label>
              <button
                type="button"
                className="link-btn"
                onClick={() => {
                  soundEngine.playTap();
                  setShowNewCat((v) => !v);
                }}
              >
                <Plus size={14} strokeWidth={1.75} /> Nueva categoría
              </button>
            </div>

            {showNewCat && (
              <div className="quick-cat-row">
                <input
                  type="text"
                  placeholder="Ej: Cafeterías, Hoteles, Películas..."
                  value={newCatName}
                  onChange={(e) => setNewCatName(e.target.value)}
                />
                <button
                  type="button"
                  className="btn-gold btn-sm"
                  onClick={() => {
                    soundEngine.playChipTick();
                    handleAddQuickCat();
                  }}
                >
                  Crear
                </button>
              </div>
            )}

            <div className="pill-selector">
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  className={`select-pill ${categoryId === cat.id ? 'active' : ''}`}
                  onClick={() => {
                    soundEngine.playChipTick();
                    setCategoryId(cat.id);
                    if (shakeField?.field === 'category') setShakeField(null);
                  }}
                >
                  <AppIcon name={cat.icon} size={14} />
                  <span>{cat.name}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Puntaje Dorulet Slider (espectro vivo: lavanda <6.0 -> coral 6.0-8.9 -> oro 9.0+) */}
          <div
            className={`form-group score-box ${
              puntaje >= 9.0
                ? 'score-box-doru'
                : puntaje < 6.0
                ? 'score-box-low'
                : 'score-box-mid'
            }`}
          >
            {puntaje >= 9.0 && doruCrossKey > 0 && (
              <span key={doruCrossKey} className="score-box-sheen" aria-hidden="true" />
            )}
            <div className="score-box-top">
              <div className="score-label-stack">
                <label>Calificación</label>
                {puntaje >= 9.0 && (
                  <span className="doru-live-pill">
                    <span
                      key={doruCrossKey}
                      className={`doru-live-star ${doruCrossKey > 0 ? 'doru-star-cross-pop' : ''}`}
                    >
                      <DoruletLogo size={14} mode="static" />
                    </span>
                    Doru desbloqueado
                  </span>
                )}
              </div>
              <div className="score-big tabular">
                <Star size={18} strokeWidth={1.75} fill="currentColor" />
                <input
                  type="text"
                  inputMode="decimal"
                  aria-label="Escribir puntaje del 1 al 10"
                  className="score-inline-input tabular"
                  value={puntajeText}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (/^[0-9.,]{0,4}$/.test(val)) {
                      setPuntajeText(val);
                      const cleaned = val.trim().replace(',', '.');
                      if (cleaned) {
                        const parsed = Number(cleaned);
                        if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 10) {
                          handleScoreChange(parsed, false);
                        }
                      }
                    }
                  }}
                  onBlur={() => setPuntajeText(puntaje.toFixed(1))}
                />
                <small>/ 10</small>
              </div>
            </div>
            <input
              type="range"
              min={1}
              max={10}
              step={0.1}
              value={puntaje}
              onChange={(e) => handleScoreChange(parseFloat(e.target.value))}
              className="gold-slider"
            />
            <div className="score-feedback">
              <span className="star-row" aria-hidden="true">
                {[1, 2, 3, 4, 5].map((n) => (
                  <Star
                    key={n}
                    size={14}
                    strokeWidth={1.75}
                    className={n <= feedback.filledStars ? 'star-filled' : 'star-empty'}
                    fill={n <= feedback.filledStars ? 'currentColor' : 'none'}
                  />
                ))}
              </span>
              <span>{feedback.label}</span>
            </div>
          </div>

          {/* Fecha */}
          <div className="form-group">
            <label className="label-with-icon">
              <Calendar size={14} strokeWidth={1.75} /> Fecha
            </label>
            <input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} />
          </div>

          {/* Buscador de lugares estilo Uber + GPS + Mini-mapa interactivo */}
          <PlaceSearchPicker
            direccion={direccion}
            lat={lat}
            lon={lon}
            zones={zones}
            isDoruScore={puntaje >= 9.0}
            onChange={({ direccion: nextDir, lat: nextLat, lon: nextLon }) => {
              setDireccion(nextDir);
              setLat(nextLat);
              setLon(nextLon);
            }}
            onSuggestName={(placeName) => {
              if (!nombre.trim()) {
                setNombre(placeName);
              }
            }}
          />

          {/* Razón Especial */}
          <div className="form-group">
            <label className="label-with-icon">
              <Sparkles size={14} strokeWidth={1.75} /> Ocasión especial
            </label>
            <div className="pill-selector">
              {REASONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  className={`select-pill ${razonChoice === r ? 'active' : ''}`}
                  onClick={() => {
                    soundEngine.playChipTick();
                    setRazonChoice(r);
                  }}
                >
                  {r}
                </button>
              ))}
            </div>
            {razonChoice === 'Otra razón...' && (
              <input
                type="text"
                className="mt-8"
                placeholder="Escribe la ocasión especial (ej: Primer mes, Graduación...)"
                value={razonCustom}
                onChange={(e) => setRazonCustom(e.target.value)}
              />
            )}
          </div>

          {/* Compañía: Solo usa tu perfil automáticamente; los demás modos permiten anotar con quién estuviste */}
          <div className="form-group">
            <label className="label-with-icon">
              <Users size={14} strokeWidth={1.75} /> ¿Con quién fuiste?
            </label>
            <div className="pill-selector">
              {COMPANIONS.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={`select-pill ${compania === c ? 'active' : ''}`}
                  onClick={() => {
                    soundEngine.playChipTick();
                    setCompania(c);
                  }}
                >
                  {c}
                </button>
              ))}
            </div>
            {compania !== 'Solo' && (
              <div className="solo-name-box mt-8">
                <label className="label-with-icon">
                  <User size={14} strokeWidth={1.75} />{' '}
                  {activeOrbit
                    ? 'Participantes de la Órbita y Pasajeros externos'
                    : 'Pasajeros / acompañantes (opcional)'}
                </label>
                {activeOrbit && activeOrbit.members.length > 0 && (
                  <div className="companion-quick-chips">
                    {activeOrbit.members.map((m) => {
                      const firstName = m.display_name.split(' ')[0];
                      const parts = quienFue
                        .split(',')
                        .map((p) => p.trim())
                        .filter(Boolean);
                      const included = parts.some(
                        (p) => p.toLowerCase() === firstName.toLowerCase()
                      );
                      return (
                        <button
                          key={m.user_id}
                          type="button"
                          className={`dest-chip dest-chip-member ${included ? 'active' : ''}`}
                          onClick={() => {
                            soundEngine.playChipTick();
                            setQuienFue((prev) => {
                              const curParts = prev
                                .split(',')
                                .map((p) => p.trim())
                                .filter(Boolean);
                              if (
                                curParts.some(
                                  (p) => p.toLowerCase() === firstName.toLowerCase()
                                )
                              ) {
                                return curParts
                                  .filter(
                                    (p) => p.toLowerCase() !== firstName.toLowerCase()
                                  )
                                  .join(', ');
                              }
                              return [...curParts, firstName].join(', ');
                            });
                          }}
                        >
                          <UserAvatar
                            name={m.display_name}
                            avatar={m.avatar}
                            color={m.avatar_color}
                            size={18}
                          />
                          <span>{firstName}</span>
                          {included && <Check size={12} strokeWidth={2.5} />}
                        </button>
                      );
                    })}
                  </div>
                )}
                <input
                  type="text"
                  placeholder={getCompanionPlaceholder(compania)}
                  value={quienFue}
                  onChange={(e) => setQuienFue(e.target.value)}
                  maxLength={240}
                />
              </div>
            )}
          </div>

          {/* Monto exacto en moneda local (PEN, USD, COP, MXN, ARS) */}
          <div className="form-group">
            <label className="label-with-icon">
              <Coins size={14} strokeWidth={1.75} />{' '}
              {lang === 'en' ? 'Amount spent (optional)' : 'Monto gastado (opcional)'}
            </label>
            <div className="amount-input-row amount-input-row-multi">
              <div className="currency-switch currency-switch-multi" role="radiogroup" aria-label="Currency">
                {CURRENCIES.map((cur) => (
                  <button
                    key={cur.code}
                    type="button"
                    className={moneda === cur.code ? 'active' : ''}
                    title={`${cur.labelEs} (${cur.code})`}
                    onClick={() => {
                      soundEngine.playChipTick();
                      setMoneda(cur.code);
                    }}
                  >
                    {cur.symbol}
                  </button>
                ))}
              </div>
              <input
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                placeholder={
                  lang === 'en'
                    ? getCurrencyMeta(moneda).placeholderEn
                    : getCurrencyMeta(moneda).placeholderEs
                }
                value={montoText}
                onChange={(e) => setMontoText(e.target.value)}
              />
            </div>
          </div>

          <div className="form-row-2">
            <div className="form-group">
              <label>Nivel de precio</label>
              <div className="segmented-control">
                {COSTS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={rangoCosto === c ? 'active' : ''}
                    onClick={() => {
                      soundEngine.playChipTick();
                      setRangoCosto(c);
                    }}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>

            <div className="form-group">
              <label className="label-with-icon">
                <Repeat size={14} strokeWidth={1.75} /> ¿Volverías?
              </label>
              <div className="segmented-control">
                {WOULD_RETURN.map((w) => (
                  <button
                    key={w}
                    type="button"
                    className={volveria === w ? 'active' : ''}
                    onClick={() => {
                      soundEngine.playChipTick();
                      setVolveria(w);
                    }}
                  >
                    {w}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Comentarios */}
          <div className="form-group">
            <label className="label-with-icon">
              <PenLine size={14} strokeWidth={1.75} /> Historia y comentarios
            </label>
            <textarea
              rows={3}
              placeholder="¿Qué momento, plato o vista quieren recordar siempre?"
              value={comentarios}
              onChange={(e) => setComentarios(e.target.value)}
            />
          </div>

          {/* Etiquetas */}
          <div className="form-group">
            <label className="label-with-icon">
              <Tag size={14} strokeWidth={1.75} /> Etiquetas (separadas por comas)
            </label>
            <input
              type="text"
              placeholder="Ej: Atardecer, Romántico, Cumbre, Postres"
              value={etiquetas}
              onChange={(e) => setEtiquetas(e.target.value)}
            />
          </div>

          {/* Fotos del Recuerdo (Cámara directa + Galería múltiple en iOS/Android) */}
          <div className="form-group">
            <div className="label-row">
              <label className="label-with-icon">
                <Camera size={14} strokeWidth={1.75} /> Fotos del recuerdo (opcional)
              </label>
              <span className="muted-sub tabular">
                {fotos.length} / {MAX_PHOTOS_PER_EXPERIENCE}
              </span>
            </div>

            {fotos.length > 0 && (
              <div className="multi-photo-grid">
                {fotos.map((src, idx) => (
                  <div key={`${idx}-${src.slice(-16)}`} className="multi-photo-tile photo-tile-enter">
                    <img src={src} alt={`Foto ${idx + 1}`} />
                    {idx === 0 && <span className="photo-cover-badge">Portada</span>}
                    <button
                      type="button"
                      className="photo-remove-btn"
                      onClick={() => setFotos((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label={`Quitar foto ${idx + 1}`}
                    >
                      <Trash2 size={13} strokeWidth={1.75} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {fotos.length < MAX_PHOTOS_PER_EXPERIENCE && (
              <div className="photo-action-row">
                <label className="photo-action-btn">
                  <Camera size={18} strokeWidth={1.75} />
                  <span>{processingPhotos ? 'Procesando...' : 'Tomar foto'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={handlePhotosUpload}
                    disabled={processingPhotos}
                    className="sr-file-input"
                  />
                </label>

                <label className="photo-action-btn">
                  <ImagePlus size={18} strokeWidth={1.75} />
                  <span>{processingPhotos ? 'Convirtiendo a JPG...' : 'Subir fotos'}</span>
                  <input
                    type="file"
                    accept="image/*,.heic,.heif,.hif,.webp,.png,.jpg,.jpeg,.jfif,.avif,.bmp,.gif"
                    multiple
                    onChange={handlePhotosUpload}
                    disabled={processingPhotos}
                    className="sr-file-input"
                  />
                </label>
              </div>
            )}
          </div>

          <div className="modal-footer">
            <button
              type="button"
              className="btn-ghost"
              onClick={() => {
                clearMemoryDraft();
                onClose();
              }}
            >
              Cancelar
            </button>
            <button
              type="submit"
              className={`btn-gold modal-submit-btn ${!editing && puntaje >= 9.0 ? 'btn-doru-morph' : ''}`}
              disabled={saving}
            >
              {saving ? (
                'Guardando...'
              ) : editing ? (
                'Guardar cambios'
              ) : puntaje >= 9.0 ? (
                <>
                  <span>Crear DORU</span>
                  <Star size={14} strokeWidth={2.1} fill="currentColor" />
                </>
              ) : (
                'Guardar recuerdo'
              )}
            </button>
          </div>

          {editing && onDelete && (
            <button
              type="button"
              className="btn-delete-subtle modal-delete-link"
              onClick={() => onDelete(editing)}
            >
              <Trash2 size={14} strokeWidth={1.75} />
              <span>
                {editing.puntaje >= 9.0 ? 'Eliminar este Doru' : 'Eliminar este recuerdo'}
              </span>
            </button>
          )}
        </form>
      </div>
    </div>
  );
};
