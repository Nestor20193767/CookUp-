import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Compass,
  ExternalLink,
  MapPin,
  Plus,
  Shuffle,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../api';
import type { Category, Experience, WishlistItem } from '../types';
import { soundEngine } from '../utils/soundEngine';
import { AppIcon } from './AppIcon';
import { DoruletLogo } from './DoruletLogo';
import { FeatureHeroArt } from './FeatureHeroArt';

interface WishlistIndecisoSheetProps {
  open: boolean;
  initialTab?: 'wishlist' | 'indeciso';
  categories: Category[];
  experiences: Experience[];
  activeSpaceName: string;
  onClose: () => void;
  onConvertToMemory: (item: WishlistItem) => void;
  onOpenExperience?: (exp: Experience) => void;
}

const BUDGETS = ['$', '$$', '$$$', '$$$$'];

interface CandidateChoice {
  kind: 'wishlist' | 'repeat';
  id: string;
  nombre: string;
  categoria: string;
  category_icon: string;
  direccion: string;
  rango_costo: string;
  puntaje?: number;
  nota?: string;
  wishlistItem?: WishlistItem;
  experience?: Experience;
}

export const WishlistIndecisoSheet: React.FC<WishlistIndecisoSheetProps> = ({
  open,
  initialTab = 'wishlist',
  categories,
  experiences,
  activeSpaceName,
  onClose,
  onConvertToMemory,
  onOpenExperience,
}) => {
  const [tab, setTab] = useState<'wishlist' | 'indeciso'>(initialTab);
  const [items, setItems] = useState<WishlistItem[]>([]);
  const [loading, setLoading] = useState(false);

  // Add form state
  const [nombre, setNombre] = useState('');
  const [categoria, setCategoria] = useState(
    categories[0]?.name || 'Restaurantes & Gastronomía'
  );
  const [direccion, setDireccion] = useState('');
  const [rangoCosto, setRangoCosto] = useState('$$');
  const [nota, setNota] = useState('');
  const [saving, setSaving] = useState(false);

  // Modo Indeciso state
  const [sourceFilter, setSourceFilter] = useState<'all' | 'repeat' | 'wishlist'>('all');
  const [catFilter, setCatFilter] = useState<string>('Todas');
  const [budgetFilter, setBudgetFilter] = useState<string>('Todos');
  const [spinning, setSpinning] = useState(false);
  const [picked, setPicked] = useState<CandidateChoice | null>(null);
  const [dragY, setDragY] = useState(0);
  const dragStartRef = useRef<number | null>(null);

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setPicked(null);
    setDragY(0);
    setLoading(true);
    api
      .listWishlist()
      .then((res) => setItems(res))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [open, initialTab]);

  const candidates = useMemo<CandidateChoice[]>(() => {
    const out: CandidateChoice[] = [];
    if (sourceFilter === 'all' || sourceFilter === 'wishlist') {
      items.forEach((w) => {
        out.push({
          kind: 'wishlist',
          id: w.id,
          nombre: w.nombre,
          categoria: w.categoria,
          category_icon: w.category_icon,
          direccion: w.direccion,
          rango_costo: w.rango_costo || '$$',
          nota: w.nota,
          wishlistItem: w,
        });
      });
    }
    if (sourceFilter === 'all' || sourceFilter === 'repeat') {
      experiences
        .filter((e) => (e.volveria || '').toLowerCase().includes('sin duda'))
        .forEach((e) => {
          out.push({
            kind: 'repeat',
            id: e.id,
            nombre: e.nombre,
            categoria: e.categoria,
            category_icon: e.category_icon,
            direccion: e.direccion,
            rango_costo: e.rango_costo || '$$',
            puntaje: e.puntaje,
            nota: e.comentarios,
            experience: e,
          });
        });
    }
    return out.filter((c) => {
      if (catFilter !== 'Todas' && c.categoria !== catFilter) return false;
      if (budgetFilter !== 'Todos' && c.rango_costo !== budgetFilter) return false;
      return true;
    });
  }, [items, experiences, sourceFilter, catFilter, budgetFilter]);

  if (!open) return null;

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nombre.trim() || saving) return;
    setSaving(true);
    try {
      const catObj = categories.find((c) => c.name === categoria);
      const created = await api.createWishlist({
        nombre: nombre.trim(),
        categoria,
        category_icon: catObj?.icon || 'sparkles',
        direccion: direccion.trim(),
        rango_costo: rangoCosto,
        nota: nota.trim(),
      });
      setItems((prev) => [created, ...prev]);
      setNombre('');
      setDireccion('');
      setNota('');
      soundEngine.playSaveRecuerdo();
    } catch {
      soundEngine.playSoftError();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    soundEngine.playTap();
    setItems((prev) => prev.filter((x) => x.id !== id));
    try {
      await api.deleteWishlist(id);
    } catch {
      // ignore
    }
  };

  const handleSpin = () => {
    if (candidates.length === 0 || spinning) {
      soundEngine.playSoftError();
      return;
    }
    setSpinning(true);
    let ticks = 0;
    const delays = [55, 65, 75, 85, 100, 120, 145, 180];
    const runStep = () => {
      soundEngine.playRouletteTick(ticks);
      const randomTemp = candidates[Math.floor(Math.random() * candidates.length)];
      setPicked(randomTemp);
      ticks += 1;
      if (ticks < delays.length) {
        window.setTimeout(runStep, delays[ticks]);
      } else {
        const finalPick = candidates[Math.floor(Math.random() * candidates.length)];
        setPicked(finalPick);
        setSpinning(false);
        soundEngine.playBadgePop();
        soundEngine.haptic([15, 35, 22]);
      }
    };
    runStep();
  };

  return (
    <div className="modal-backdrop doru-feature-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div
        className="doru-feature-sheet"
        style={
          dragY > 0
            ? { transform: `translate3d(0, ${dragY}px, 0)`, transition: 'none' }
            : undefined
        }
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="doru-sheet-drag-zone"
          onPointerDown={(e) => {
            dragStartRef.current = e.clientY;
          }}
          onPointerMove={(e) => {
            if (dragStartRef.current === null) return;
            const dy = Math.max(0, e.clientY - dragStartRef.current);
            setDragY(dy);
          }}
          onPointerUp={() => {
            if (dragY > 85) {
              soundEngine.playTap();
              onClose();
            }
            dragStartRef.current = null;
            setDragY(0);
          }}
          onPointerCancel={() => {
            dragStartRef.current = null;
            setDragY(0);
          }}
        >
          <div className="doru-sheet-handle" />

          <div className="doru-feature-header">
            <div className="doru-feature-title-block">
              <h2>{tab === 'wishlist' ? 'Próximos Destinos' : 'Brújula'}</h2>
              <p className="doru-feature-sub">{activeSpaceName}</p>
            </div>
            <button
              type="button"
              className="doru-sheet-close-btn"
              onClick={() => {
                soundEngine.playTap();
                onClose();
              }}
              aria-label="Cerrar"
            >
              <X size={18} strokeWidth={2} />
            </button>
          </div>
        </div>

        <FeatureHeroArt key={tab} variant={tab === 'wishlist' ? 'telescope' : 'compass'} />

        <div className="wishlist-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'wishlist'}
            className={`wishlist-tab-btn ${tab === 'wishlist' ? 'active' : ''}`}
            onClick={() => {
              soundEngine.playChipTick();
              setTab('wishlist');
            }}
          >
            <BookmarkPlus size={14} strokeWidth={2} />
            <span>Próximos Destinos ({items.length})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'indeciso'}
            className={`wishlist-tab-btn ${tab === 'indeciso' ? 'active' : ''}`}
            onClick={() => {
              soundEngine.playChipTick();
              setTab('indeciso');
            }}
          >
            <Compass size={14} strokeWidth={2} />
            <span>Brújula</span>
          </button>
        </div>

        <div className="doru-feature-body">
          {tab === 'wishlist' ? (
            <>
              <form className="wish-add-form" onSubmit={handleAdd}>
                <input
                  type="text"
                  className="doru-input"
                  value={nombre}
                  onChange={(e) => setNombre(e.target.value)}
                  placeholder="Ej: Ramen Bar, Lomas de Lúcumo, Café..."
                  maxLength={140}
                  required
                />
                <div className="wish-add-row">
                  <select
                    className="doru-select"
                    value={categoria}
                    onChange={(e) => setCategoria(e.target.value)}
                    aria-label="Categoría"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <div className="wish-budget-pills">
                    {BUDGETS.map((b) => (
                      <button
                        key={b}
                        type="button"
                        className={`wish-budget-btn ${rangoCosto === b ? 'active' : ''}`}
                        onClick={() => {
                          soundEngine.playChipTick();
                          setRangoCosto(b);
                        }}
                      >
                        {b}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="wish-add-row">
                  <input
                    type="text"
                    className="doru-input"
                    value={direccion}
                    onChange={(e) => setDireccion(e.target.value)}
                    placeholder="Zona o dirección (opcional)"
                    maxLength={180}
                  />
                  <button type="submit" className="btn-gold btn-sm doru-submit-compact" disabled={saving || !nombre.trim()}>
                    <Plus size={15} strokeWidth={2} /> {saving ? '...' : 'Anotar'}
                  </button>
                </div>
              </form>

              {loading ? (
                <div className="wish-empty">
                  <DoruletLogo size={34} mode="loading" />
                  <span>Cargando tu lista...</span>
                </div>
              ) : items.length === 0 ? (
                <div className="wish-empty">
                  <Sparkles size={24} className="accent-icon" />
                  <strong>Aún no tienen planes anotados</strong>
                  <p className="muted-sub">
                    Guarda aquí restaurantes, cafés o rutas que vean en redes para no olvidarlos.
                  </p>
                </div>
              ) : (
                <div className="wish-list">
                  {items.map((item) => (
                    <article key={item.id} className="wish-card">
                      <div className="wish-card-main">
                        <div className="wish-card-head">
                          <span className="wish-cat-pill">
                            <AppIcon name={item.category_icon} size={12} /> {item.categoria}
                          </span>
                          <span className="wish-budget-tag">{item.rango_costo}</span>
                        </div>
                        <h3>{item.nombre}</h3>
                        {item.direccion && (
                          <span className="wish-loc">
                            <MapPin size={12} strokeWidth={1.75} /> {item.direccion}
                          </span>
                        )}
                        {item.nota && <p className="wish-note">{item.nota}</p>}
                      </div>
                      <div className="wish-card-actions">
                        <button
                          type="button"
                          className="btn-gold btn-sm"
                          onClick={() => {
                            soundEngine.playTap();
                            onConvertToMemory(item);
                          }}
                        >
                          <Sparkles size={13} strokeWidth={2} /> Convertir en Recuerdo
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          onClick={() => handleDelete(item.id)}
                          aria-label="Eliminar de Por Vivir"
                        >
                          <Trash2 size={14} strokeWidth={1.8} />
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </>
          ) : (
            <div className="indeciso-wrap">
              <div className="indeciso-filters">
                <div className="indeciso-pill-row">
                  {(
                    [
                      { id: 'all', label: 'Todos' },
                      { id: 'repeat', label: 'Para repetir' },
                      { id: 'wishlist', label: 'Próximos Destinos' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      className={`select-pill ${sourceFilter === opt.id ? 'active' : ''}`}
                      onClick={() => {
                        soundEngine.playChipTick();
                        setSourceFilter(opt.id);
                      }}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                <div className="wish-add-row">
                  <select
                    className="doru-select"
                    value={catFilter}
                    onChange={(e) => {
                      soundEngine.playChipTick();
                      setCatFilter(e.target.value);
                    }}
                  >
                    <option value="Todas">Todas las categorías</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <select
                    className="doru-select"
                    value={budgetFilter}
                    onChange={(e) => {
                      soundEngine.playChipTick();
                      setBudgetFilter(e.target.value);
                    }}
                  >
                    <option value="Todos">Cualquier presupuesto</option>
                    {BUDGETS.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className={`indeciso-stage ${spinning ? 'is-spinning' : ''} ${picked && !spinning ? 'is-picked' : ''}`}>
                {picked ? (
                  <>
                    <span className="indeciso-badge">
                      {picked.kind === 'wishlist' ? '✦ De Próximos Destinos' : '✦ Favorito Para Repetir'}
                    </span>
                    <h3 className="indeciso-title">{picked.nombre}</h3>
                    <div className="indeciso-meta">
                      <span>
                        <AppIcon name={picked.category_icon} size={13} /> {picked.categoria}
                      </span>
                      <span>{picked.rango_costo}</span>
                      {picked.puntaje != null && (
                        <span className="tabular">
                          <Star size={12} fill="currentColor" /> {picked.puntaje.toFixed(1)}
                        </span>
                      )}
                    </div>
                    {picked.direccion && (
                      <span className="wish-loc">
                        <MapPin size={12} /> {picked.direccion}
                      </span>
                    )}
                    {!spinning && (
                      <div className="indeciso-result-actions">
                        {picked.wishlistItem && (
                          <button
                            type="button"
                            className="btn-gold btn-sm"
                            onClick={() => onConvertToMemory(picked.wishlistItem!)}
                          >
                            <Sparkles size={13} /> Ya fuimos · Calificar
                          </button>
                        )}
                        {picked.experience && onOpenExperience && (
                          <button
                            type="button"
                            className="btn-ghost btn-sm"
                            onClick={() => {
                              onClose();
                              onOpenExperience(picked.experience!);
                            }}
                          >
                            <ExternalLink size={13} /> Ver carta 3D
                          </button>
                        )}
                      </div>
                    )}
                  </>
                ) : (
                  <div className="indeciso-idle">
                    <DoruletLogo size={46} mode="static" />
                    <strong>
                      {candidates.length > 0
                        ? `${candidates.length} ${candidates.length === 1 ? 'opción lista' : 'opciones listas'}`
                        : 'Sin opciones con este filtro'}
                    </strong>
                    <p className="muted-sub">
                      Toca el botón y deja que Dorulet elija el plan de hoy.
                    </p>
                  </div>
                )}
              </div>

              <button
                type="button"
                className="btn-gold btn-full"
                disabled={spinning || candidates.length === 0}
                onClick={handleSpin}
              >
                <Shuffle size={16} strokeWidth={2} />
                {spinning ? 'Girando...' : picked ? 'Gira la Brújula otra vez' : 'Gira la Brújula'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
