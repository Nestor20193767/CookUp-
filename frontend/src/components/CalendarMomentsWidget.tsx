import React, { useMemo, useState } from 'react';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Plus,
  Star,
} from 'lucide-react';
import type { Experience } from '../types';
import { getCoverPhoto } from '../utils/photos';
import { soundEngine } from '../utils/soundEngine';
import { DoruletLogo } from './DoruletLogo';

interface CalendarMomentsWidgetProps {
  experiences: Experience[];
  onOpenCard: (exp: Experience) => void;
  onAddForDate?: (isoDate: string) => void;
}

const ES_MONTH_LABELS = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

const ES_WEEKDAY_SHORT = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];

const ES_WEEKDAY_LONG = [
  'Domingo',
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
];

function formatFullSpanishDate(iso: string): string {
  const parts = iso.split('-').map((n) => parseInt(n, 10));
  if (parts.length !== 3 || parts.some(Number.isNaN)) return iso;
  const [y, m, d] = parts;
  const dt = new Date(y, m - 1, d);
  const wd = ES_WEEKDAY_LONG[dt.getDay()] || '';
  const monthName = (ES_MONTH_LABELS[m - 1] || '').toLowerCase();
  return `${wd} ${d} de ${monthName}`;
}

export const CalendarMomentsWidget: React.FC<CalendarMomentsWidgetProps> = ({
  experiences,
  onOpenCard,
  onAddForDate,
}) => {
  // Default to latest memory's month (or current month if empty)
  const initialDate = useMemo(() => {
    const dated = experiences
      .map((e) => (e.fecha || '').slice(0, 10))
      .filter((f) => /^\d{4}-\d{2}-\d{2}$/.test(f))
      .sort();
    if (dated.length > 0) {
      const latest = dated[dated.length - 1];
      const [y, m] = latest.split('-').map(Number);
      return { year: y, month: m - 1 };
    }
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  }, [experiences]);

  const [viewYear, setViewYear] = useState(initialDate.year);
  const [viewMonth, setViewMonth] = useState(initialDate.month); // 0..11
  const [monthSlideDir, setMonthSlideDir] = useState<'none' | 'next' | 'prev'>('none');
  const [monthSlideKey, setMonthSlideKey] = useState(0);
  const [selectedIso, setSelectedIso] = useState<string | null>(null);
  const [selectAnimKey, setSelectAnimKey] = useState(0);

  // Group experiences by YYYY-MM-DD
  const byDate = useMemo(() => {
    const map = new Map<string, Experience[]>();
    experiences.forEach((e) => {
      const iso = (e.fecha || '').slice(0, 10);
      if (!iso) return;
      const list = map.get(iso) || [];
      list.push(e);
      map.set(iso, list);
    });
    map.forEach((list) => list.sort((a, b) => b.puntaje - a.puntaje));
    return map;
  }, [experiences]);

  const monthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}`;

  const monthStats = useMemo(() => {
    let total = 0;
    let dorus = 0;
    byDate.forEach((list, iso) => {
      if (iso.startsWith(monthPrefix)) {
        total += list.length;
        dorus += list.filter((e) => e.puntaje >= 9.0).length;
      }
    });
    return { total, dorus };
  }, [byDate, monthPrefix]);

  // Build Monday-first calendar cells for (viewYear, viewMonth)
  const calendarCells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1);
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    // Convert JS getDay() (Sun=0..Sat=6) to Monday-first offset (Mon=0..Sun=6)
    const leadingBlanks = (firstDay.getDay() + 6) % 7;

    const cells: Array<{
      key: string;
      dayNum: number | null;
      iso: string | null;
      items: Experience[];
      hasDoru: boolean;
    }> = [];

    for (let i = 0; i < leadingBlanks; i += 1) {
      cells.push({ key: `blank-${i}`, dayNum: null, iso: null, items: [], hasDoru: false });
    }

    for (let d = 1; d <= daysInMonth; d += 1) {
      const iso = `${monthPrefix}-${String(d).padStart(2, '0')}`;
      const items = byDate.get(iso) || [];
      const hasDoru = items.some((e) => e.puntaje >= 9.0);
      cells.push({ key: iso, dayNum: d, iso, items, hasDoru });
    }

    return cells;
  }, [viewYear, viewMonth, monthPrefix, byDate]);

  const stepMonth = (delta: -1 | 1) => {
    soundEngine.playChipTick();
    let nextM = viewMonth + delta;
    let nextY = viewYear;
    if (nextM < 0) {
      nextM = 11;
      nextY -= 1;
    } else if (nextM > 11) {
      nextM = 0;
      nextY += 1;
    }
    setMonthSlideDir(delta > 0 ? 'next' : 'prev');
    setMonthSlideKey((k) => k + 1);
    setViewMonth(nextM);
    setViewYear(nextY);
    setSelectedIso(null);
  };

  const handleSelectDay = (iso: string) => {
    soundEngine.playChipTick();
    if (selectedIso === iso) {
      setSelectedIso(null);
    } else {
      setSelectedIso(iso);
      setSelectAnimKey((k) => k + 1);
    }
  };

  const selectedItems = selectedIso ? byDate.get(selectedIso) || [] : [];
  const todayIso = useMemo(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
      now.getDate()
    ).padStart(2, '0')}`;
  }, []);

  return (
    <div className="cal-widget">
      {/* Header: Month/Year Selector + Discreet Month Pill */}
      <div className="cal-header">
        <div className="cal-nav-row">
          <button
            type="button"
            className="cal-nav-btn"
            onClick={() => stepMonth(-1)}
            aria-label="Mes anterior"
          >
            <ChevronLeft size={16} strokeWidth={2} />
          </button>
          <strong className="cal-month-title">
            {ES_MONTH_LABELS[viewMonth]} {viewYear}
          </strong>
          <button
            type="button"
            className="cal-nav-btn"
            onClick={() => stepMonth(1)}
            aria-label="Mes siguiente"
          >
            <ChevronRight size={16} strokeWidth={2} />
          </button>
        </div>

        <span className="cal-month-pill tabular">
          <CalendarDays size={12} strokeWidth={1.85} />
          <span>
            {monthStats.total} {monthStats.total === 1 ? 'recuerdo' : 'recuerdos'}
          </span>
          {monthStats.dorus > 0 && (
            <>
              <em>·</em>
              <strong className="cal-pill-gold">
                {monthStats.dorus} {monthStats.dorus === 1 ? 'Doru' : 'Dorus'}
              </strong>
            </>
          )}
        </span>
      </div>

      {/* Weekday Labels (L-D) */}
      <div className="cal-weekdays" aria-hidden="true">
        {ES_WEEKDAY_SHORT.map((wd) => (
          <span key={wd}>{wd}</span>
        ))}
      </div>

      {/* Day Grid (smooth directional slide on month navigation) */}
      <div
        key={`cal-grid-${monthPrefix}-${monthSlideKey}`}
        className={`cal-grid ${
          monthSlideDir === 'next'
            ? 'cal-grid-slide-next'
            : monthSlideDir === 'prev'
            ? 'cal-grid-slide-prev'
            : ''
        }`}
        role="grid"
        aria-label={`Calendario de ${ES_MONTH_LABELS[viewMonth]} ${viewYear}`}
      >
        {calendarCells.map((cell) => {
          if (!cell.iso || cell.dayNum === null) {
            return <div key={cell.key} className="cal-cell cal-cell-empty" />;
          }
          const isSelected = selectedIso === cell.iso;
          const isToday = cell.iso === todayIso;
          const count = cell.items.length;

          return (
            <button
              key={cell.key}
              type="button"
              className={`cal-cell ${cell.hasDoru ? 'is-doru-day' : count > 0 ? 'has-memories' : ''} ${
                isSelected ? 'is-selected' : ''
              } ${isToday ? 'is-today' : ''}`}
              onClick={() => handleSelectDay(cell.iso!)}
              aria-pressed={isSelected}
              aria-label={`${cell.dayNum} de ${ES_MONTH_LABELS[viewMonth]}, ${count} recuerdos`}
            >
              <span className="cal-day-num tabular">{cell.dayNum}</span>

              <div className="cal-day-markers" aria-hidden="true">
                {cell.hasDoru ? (
                  <span className="cal-doru-mini">
                    <DoruletLogo size={11} mode="static" />
                    {count > 1 && <em className="tabular">{count}</em>}
                  </span>
                ) : count > 0 && count <= 3 ? (
                  Array.from({ length: count }).map((_, idx) => (
                    <span key={idx} className="cal-recuerdo-dot" />
                  ))
                ) : count > 3 ? (
                  <span className="cal-count-mini tabular">{count}</span>
                ) : null}
              </div>
            </button>
          );
        })}
      </div>

      {/* Smooth Expandable Selected-Day Drawer (grid-template-rows + opacity + translateY) */}
      <div className={`cal-drawer-collapse ${selectedIso ? 'is-open' : ''}`}>
        <div className="cal-drawer-collapse-inner">
          {selectedIso && (
            <div key={`${selectedIso}-${selectAnimKey}`} className="cal-drawer-panel">
              <div className="cal-drawer-head">
                <strong className="cal-drawer-date">
                  {formatFullSpanishDate(selectedIso)}
                </strong>
                <span className="cal-drawer-count tabular">
                  {selectedItems.length === 0
                    ? 'Sin recuerdos'
                    : `${selectedItems.length} ${
                        selectedItems.length === 1 ? 'recuerdo' : 'recuerdos'
                      }`}
                </span>
              </div>

              {selectedItems.length === 0 ? (
                <div className="cal-drawer-empty">
                  <p>No guardaron recuerdos este día todavía.</p>
                  {onAddForDate && (
                    <button
                      type="button"
                      className="btn-gold btn-sm"
                      onClick={() => {
                        soundEngine.playTap();
                        onAddForDate(selectedIso);
                      }}
                    >
                      <Plus size={14} strokeWidth={2} /> Agregar recuerdo
                    </button>
                  )}
                </div>
              ) : (
                <div className="cal-drawer-list">
                  {selectedItems.map((exp) => {
                    const isDoru = exp.puntaje >= 9.0;
                    const thumb = getCoverPhoto(exp.foto);
                    return (
                      <button
                        key={exp.id}
                        type="button"
                        className={`cal-day-card ${isDoru ? 'is-doru' : ''}`}
                        onClick={() => {
                          soundEngine.playTap();
                          onOpenCard(exp);
                        }}
                      >
                        <div className="cal-day-card-thumb">
                          {thumb ? (
                            <img src={thumb} alt={exp.nombre} />
                          ) : (
                            <DoruletLogo size={22} mode="static" />
                          )}
                        </div>
                        <div className="cal-day-card-body">
                          <div className="cal-day-card-top">
                            <strong>{exp.nombre}</strong>
                            <span
                              className={`doru-map-score-badge tabular ${isDoru ? 'is-doru' : ''}`}
                            >
                              {isDoru ? (
                                <>
                                  <DoruletLogo size={11} mode="static" /> {exp.puntaje.toFixed(1)} · Doru
                                </>
                              ) : (
                                <>
                                  <Star size={10} strokeWidth={1.75} fill="currentColor" />{' '}
                                  {exp.puntaje.toFixed(1)}
                                </>
                              )}
                            </span>
                          </div>
                          {exp.direccion && (
                            <span className="cal-day-card-loc">
                              <MapPin size={11} strokeWidth={1.75} /> {exp.direccion}
                            </span>
                          )}
                          {exp.comentarios && (
                            <p className="cal-day-card-note">“{exp.comentarios}”</p>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
