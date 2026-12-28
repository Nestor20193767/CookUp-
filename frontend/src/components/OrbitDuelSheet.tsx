import React, { useEffect, useRef, useState } from 'react';
import {
  Lock,
  Plus,
  Sparkles,
  Star,
  Swords,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../api';
import type { Category, OrbitDuel } from '../types';
import { soundEngine } from '../utils/soundEngine';
import { AppIcon } from './AppIcon';
import { DoruletLogo } from './DoruletLogo';
import { FeatureHeroArt } from './FeatureHeroArt';
import { ScratchRevealCanvas } from './ScratchRevealCanvas';
import { UserAvatar } from './UserAvatar';

interface OrbitDuelSheetProps {
  open: boolean;
  categories: Category[];
  activeSpaceName: string;
  onClose: () => void;
  onSaveDuelAsMemory: (duel: OrbitDuel) => void;
}

export const OrbitDuelSheet: React.FC<OrbitDuelSheetProps> = ({
  open,
  categories,
  activeSpaceName,
  onClose,
  onSaveDuelAsMemory,
}) => {
  const [duels, setDuels] = useState<OrbitDuel[]>([]);
  const [loading, setLoading] = useState(false);
  const [creating, setCreating] = useState(false);

  // Create form
  const [nombre, setNombre] = useState('');
  const [categoria, setCategoria] = useState(
    categories[0]?.name || 'Restaurantes & Gastronomía'
  );
  const [myScore, setMyScore] = useState(8.5);
  const [myComment, setMyComment] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Voting on an existing duel
  const [votingDuelId, setVotingDuelId] = useState<string | null>(null);
  const [voteScore, setVoteScore] = useState(8.5);
  const [voteComment, setVoteComment] = useState('');
  const [scratchedMap, setScratchedMap] = useState<Record<string, boolean>>({});
  const [heroKey, setHeroKey] = useState(0);
  const [dragY, setDragY] = useState(0);
  const dragStartRef = useRef<number | null>(null);

  useEffect(() => {
    if (!open) return;
    setCreating(false);
    setVotingDuelId(null);
    setDragY(0);
    setHeroKey((k) => k + 1);
    setLoading(true);
    api
      .listDuels()
      .then((res) => setDuels(res))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [open]);

  if (!open) return null;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nombre.trim() || submitting) return;
    setSubmitting(true);
    try {
      const catObj = categories.find((c) => c.name === categoria);
      const created = await api.createDuel({
        nombre: nombre.trim(),
        categoria,
        category_icon: catObj?.icon || 'sparkles',
        my_puntaje: myScore,
        my_comentario: myComment.trim(),
      });
      setDuels((prev) => [created, ...prev]);
      setNombre('');
      setMyComment('');
      setMyScore(8.5);
      setCreating(false);
      soundEngine.playSaveRecuerdo();
    } catch {
      soundEngine.playSoftError();
    } finally {
      setSubmitting(false);
    }
  };

  const handleVote = async (duelId: string) => {
    if (submitting) return;
    setSubmitting(true);
    try {
      const updated = await api.voteDuel(duelId, voteScore, voteComment.trim());
      setDuels((prev) => prev.map((d) => (d.id === duelId ? updated : d)));
      setVotingDuelId(null);
      setVoteComment('');
      if (updated.status === 'revealed') {
        soundEngine.playSaveDoru();
      } else {
        soundEngine.playSaveRecuerdo();
      }
    } catch {
      soundEngine.playSoftError();
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    soundEngine.playTap();
    setDuels((prev) => prev.filter((d) => d.id !== id));
    try {
      await api.deleteDuel(id);
    } catch {
      // ignore
    }
  };

  return (
    <div className="doru-frameless-overlay" onClick={onClose} role="dialog" aria-modal="true">
      <div
        className="doru-frameless-shell"
        style={
          dragY > 0
            ? { transform: `translate3d(0, ${dragY}px, 0)`, transition: 'none' }
            : undefined
        }
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="doru-frameless-top"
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
          <div className="doru-feature-header">
            <div className="doru-feature-title-block">
              <h2>Sincronía</h2>
              <p className="doru-feature-sub">
                Calificación secreta en {activeSpaceName} — toca las espadas para chocar
              </p>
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

        <FeatureHeroArt key={heroKey} variant="sincronia" />

        <div className="doru-feature-body">
          {!creating ? (
            <button
              type="button"
              className="btn-gold btn-full"
              onClick={() => {
                soundEngine.playTap();
                setCreating(true);
              }}
            >
              <Plus size={16} strokeWidth={2} /> Nueva Sincronía
            </button>
          ) : (
            <form className="duel-form" onSubmit={handleCreate}>
              <input
                type="text"
                className="doru-input"
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                placeholder="¿Qué lugar o experiencia van a calificar?"
                maxLength={140}
                required
              />
              <select
                className="doru-select"
                value={categoria}
                onChange={(e) => setCategoria(e.target.value)}
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>

              <div className="duel-score-picker">
                <div className="duel-score-head">
                  <span>Tu puntaje secreto</span>
                  <strong className={`tabular ${myScore >= 9 ? 'accent-gold-text' : ''}`}>
                    ★ {myScore.toFixed(1)} / 10
                  </strong>
                </div>
                <input
                  type="range"
                  min={1}
                  max={10}
                  step={0.1}
                  value={myScore}
                  onChange={(e) => {
                    const next = parseFloat(e.target.value);
                    if (myScore < 9 && next >= 9) soundEngine.playDoruThreshold();
                    setMyScore(next);
                  }}
                />
              </div>

              <input
                type="text"
                className="doru-input"
                value={myComment}
                onChange={(e) => setMyComment(e.target.value)}
                placeholder="Comentario secreto (opcional)"
                maxLength={240}
              />

              <div className="duel-form-actions">
                <button
                  type="button"
                  className="btn-ghost btn-sm"
                  onClick={() => setCreating(false)}
                >
                  Cancelar
                </button>
                <button type="submit" className="btn-gold btn-sm" disabled={submitting || !nombre.trim()}>
                  <Lock size={13} /> {submitting ? 'Sellando...' : 'Sellar mi voto'}
                </button>
              </div>
            </form>
          )}

          {loading ? (
            <div className="wish-empty">
              <DoruletLogo size={34} mode="loading" />
              <span>Cargando duelos...</span>
            </div>
          ) : duels.length === 0 ? (
            <div className="wish-empty">
              <Swords size={26} className="accent-icon" />
              <strong>Aún no hay rondas de Sincronía</strong>
              <p className="muted-sub">
                Cada uno califica en secreto; al votar ambos despejan el Polvo Estelar para descubrir su % de sincronía.
              </p>
            </div>
          ) : (
            <div className="duel-list">
              {duels.map((d) => (
                <article key={d.id} className={`duel-card ${d.status === 'revealed' ? 'is-revealed' : ''}`}>
                  <div className="duel-card-top">
                    <div>
                      <span className="wish-cat-pill">
                        <AppIcon name={d.category_icon} size={11} /> {d.categoria}
                      </span>
                      <h3>{d.nombre}</h3>
                    </div>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => handleDelete(d.id)}
                      aria-label="Eliminar duelo"
                    >
                      <Trash2 size={14} strokeWidth={1.8} />
                    </button>
                  </div>

                  {d.status === 'open' ? (
                    <div className="duel-open-box">
                      <div className="duel-status-row">
                        <Lock size={13} className="accent-icon" />
                        <span>
                          {d.my_voted
                            ? `Tu voto está sellado (${d.votes_count}/${d.expected_voters}) · Esperando a los demás...`
                            : `${d.created_by_name} ya selló su puntaje secreto. ¡Te toca votar!`}
                        </span>
                      </div>

                      {!d.my_voted && votingDuelId !== d.id && (
                        <button
                          type="button"
                          className="btn-gold btn-sm"
                          onClick={() => {
                            soundEngine.playTap();
                            setVotingDuelId(d.id);
                            setVoteScore(8.5);
                            setVoteComment('');
                          }}
                        >
                          <Star size={13} /> Calificar en secreto
                        </button>
                      )}

                      {votingDuelId === d.id && (
                        <div className="duel-inline-vote">
                          <div className="duel-score-head">
                            <span>Tu voto secreto</span>
                            <strong className="tabular">★ {voteScore.toFixed(1)}</strong>
                          </div>
                          <input
                            type="range"
                            min={1}
                            max={10}
                            step={0.1}
                            value={voteScore}
                            onChange={(e) => {
                              const next = parseFloat(e.target.value);
                              if (voteScore < 9 && next >= 9) soundEngine.playDoruThreshold();
                              setVoteScore(next);
                            }}
                          />
                          <input
                            type="text"
                            className="doru-input"
                            value={voteComment}
                            onChange={(e) => setVoteComment(e.target.value)}
                            placeholder="Tu veredicto (opcional)"
                            maxLength={200}
                          />
                          <div className="duel-form-actions">
                            <button
                              type="button"
                              className="btn-ghost btn-sm"
                              onClick={() => setVotingDuelId(null)}
                            >
                              Cancelar
                            </button>
                            <button
                              type="button"
                              className="btn-gold btn-sm"
                              disabled={submitting}
                              onClick={() => handleVote(d.id)}
                            >
                              <Sparkles size={13} /> Revelar resultado
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="duel-revealed-wrap">
                      <ScratchRevealCanvas
                        label="Desliza para despejar"
                        onRevealed={() =>
                          setScratchedMap((prev) => ({ ...prev, [d.id]: true }))
                        }
                      >
                        <div className="duel-result-inner">
                          <div className="duel-sync-banner">
                            <span className="duel-sync-pct tabular">{d.sync_pct ?? 100}% sincronía</span>
                            <span className="duel-avg-pill tabular">
                              <Star size={12} fill="currentColor" /> Promedio {(d.avg_score ?? 0).toFixed(1)}
                            </span>
                          </div>
                          <div className="duel-votes-grid">
                            {d.votes.map((v) => (
                              <div key={v.user_id} className="duel-vote-chip">
                                <UserAvatar
                                  name={v.display_name}
                                  avatar={v.avatar}
                                  color={v.avatar_color}
                                  size={28}
                                />
                                <div className="duel-vote-info">
                                  <strong>{v.display_name.split(' ')[0]}</strong>
                                  {v.comentario && <span>“{v.comentario}”</span>}
                                </div>
                                <span className={`duel-vote-score tabular ${(v.puntaje ?? 0) >= 9 ? 'is-doru' : ''}`}>
                                  {(v.puntaje ?? 0).toFixed(1)}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      </ScratchRevealCanvas>

                      {scratchedMap[d.id] && (
                        <button
                          type="button"
                          className="btn-gold btn-full mt-8 wish-card"
                          onClick={() => {
                            soundEngine.playTap();
                            onSaveDuelAsMemory(d);
                          }}
                        >
                          <Sparkles size={14} strokeWidth={2} /> Completar y guardar en el Álbum
                        </button>
                      )}
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
