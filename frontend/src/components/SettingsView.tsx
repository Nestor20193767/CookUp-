import React, { useEffect, useState } from 'react';
import {
  Check,
  Cloud,
  Coins,
  Download,
  Edit2,
  FileSpreadsheet,
  Lock,
  Monitor,
  Moon,
  Plus,
  Settings,
  Sun,
  Tag,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { api, savePin } from '../api';
import type { Category, CurrencyCode, HealthInfo } from '../types';
import type { ThemePreference } from '../utils/theme';
import { AppIcon, CATEGORY_ICON_OPTIONS } from './AppIcon';

interface SettingsViewProps {
  categories: Category[];
  health: HealthInfo | null;
  currency: CurrencyCode;
  themePref: ThemePreference;
  onChangeTheme: (next: ThemePreference) => void;
  onChangeCurrency: (next: CurrencyCode) => Promise<void>;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onLockedOut: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  categories,
  health,
  currency,
  themePref,
  onChangeTheme,
  onChangeCurrency,
  onRefresh,
  onNotify,
  onLockedOut,
}) => {
  const [selectedCurrency, setSelectedCurrency] = useState<CurrencyCode>(currency);
  const [savingCurrency, setSavingCurrency] = useState(false);
  const [newName, setNewName] = useState('');
  const [newIcon, setNewIcon] = useState('sparkles');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editName, setEditName] = useState('');
  const [editIcon, setEditIcon] = useState('sparkles');
  const [importing, setImporting] = useState(false);

  useEffect(() => {
    setSelectedCurrency(currency);
  }, [currency]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    try {
      await api.createCategory(newName.trim(), newIcon);
      setNewName('');
      await onRefresh();
      onNotify(`Categoría "${newName.trim()}" creada.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error al crear categoría', 'error');
    }
  };

  const handleSaveRename = async (id: number) => {
    if (!editName.trim()) return;
    try {
      await api.updateCategory(id, { name: editName.trim(), icon: editIcon });
      setEditingId(null);
      await onRefresh();
      onNotify('Categoría actualizada.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error al renombrar', 'error');
    }
  };

  const handleDelete = async (cat: Category) => {
    if (categories.length <= 1) {
      onNotify('Debe quedar al menos una categoría activa.', 'error');
      return;
    }
    const ok = window.confirm(
      `¿Eliminar "${cat.name}"? También se borrarán sus ${cat.count} recuerdo(s).`
    );
    if (!ok) return;
    try {
      await api.deleteCategory(cat.id);
      await onRefresh();
      onNotify(`Categoría "${cat.name}" eliminada.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error al eliminar', 'error');
    }
  };

  const handleExport = async () => {
    try {
      await api.exportExcel();
      onNotify('Archivo Excel (.xlsx) descargado.');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error al exportar', 'error');
    }
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const ok = window.confirm(
      'Esto reemplazará las categorías y recuerdos actuales por los del archivo Excel. ¿Continuar?'
    );
    if (!ok) {
      e.target.value = '';
      return;
    }
    setImporting(true);
    try {
      const res = await api.importExcel(file);
      await onRefresh();
      onNotify(res.message);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error al importar Excel', 'error');
    } finally {
      setImporting(false);
      e.target.value = '';
    }
  };

  return (
    <div className="view-stack">
      <div className="section-heading">
        <div>
          <h2 className="heading-with-icon">
            <Settings size={18} strokeWidth={1.75} className="accent-icon" />
            Ajustes & Archivo
          </h2>
          <p className="muted-sub">Personaliza tu moneda, categorías y respaldo en Excel</p>
        </div>
      </div>

      {/* Theme Appearance Preference (Auto follows iOS / Android System) */}
      <section className="settings-card">
        <h3 className="heading-with-icon">
          <Sun size={16} strokeWidth={1.75} className="accent-icon" />
          Apariencia
        </h3>
        <p className="muted-sub">
          Por defecto Dorulet sigue automáticamente el modo claro u oscuro de tu celular.
        </p>

        <div className="segmented-control mt-12">
          <button
            type="button"
            className={themePref === 'system' ? 'active' : ''}
            onClick={() => onChangeTheme('system')}
          >
            <Monitor size={14} strokeWidth={1.75} /> Sistema
          </button>
          <button
            type="button"
            className={themePref === 'light' ? 'active' : ''}
            onClick={() => onChangeTheme('light')}
          >
            <Sun size={14} strokeWidth={1.75} /> Claro
          </button>
          <button
            type="button"
            className={themePref === 'dark' ? 'active' : ''}
            onClick={() => onChangeTheme('dark')}
          >
            <Moon size={14} strokeWidth={1.75} /> Oscuro
          </button>
        </div>
      </section>

      {/* Default Currency Preference */}
      <section className="settings-card">
        <h3 className="heading-with-icon">
          <Coins size={16} strokeWidth={1.75} className="accent-icon" />
          Moneda predeterminada
        </h3>
        <p className="muted-sub">
          Elige si prefieres registrar tus montos por defecto en Soles (S/) o Dólares ($).
        </p>

        <div className="currency-pref-row mt-12">
          <div className="segmented-control">
            <button
              type="button"
              className={selectedCurrency === 'PEN' ? 'active' : ''}
              onClick={() => setSelectedCurrency('PEN')}
            >
              Soles (S/)
            </button>
            <button
              type="button"
              className={selectedCurrency === 'USD' ? 'active' : ''}
              onClick={() => setSelectedCurrency('USD')}
            >
              Dólares ($)
            </button>
          </div>
          <button
            type="button"
            className="btn-gold btn-sm"
            disabled={savingCurrency || selectedCurrency === currency}
            onClick={async () => {
              setSavingCurrency(true);
              try {
                await onChangeCurrency(selectedCurrency);
              } finally {
                setSavingCurrency(false);
              }
            }}
          >
            {savingCurrency ? 'Guardando...' : 'Guardar moneda'}
          </button>
        </div>
      </section>

      {/* Cloud Sync Status Card */}
      <section className="settings-card">
        <div className="status-row">
          <div className="status-icon">
            <Cloud size={20} strokeWidth={1.75} />
          </div>
          <div>
            <h3>Tu archivo privado</h3>
            <p className="muted-sub">
              {health?.database === 'azure_sql'
                ? 'Sincronizado y protegido en la nube de Dorulet'
                : 'Modo local activo'}
            </p>
          </div>
          <span className="status-pill-ok">Activo</span>
        </div>

        {health?.auth_required && (
          <button
            type="button"
            className="btn-ghost btn-sm mt-12"
            onClick={() => {
              savePin('');
              onLockedOut();
            }}
          >
            <Lock size={14} strokeWidth={1.75} /> Bloquear con código
          </button>
        )}
      </section>

      {/* Categories CRUD */}
      <section className="settings-card">
        <h3 className="heading-with-icon tabular">
          <Tag size={16} strokeWidth={1.75} className="accent-icon" />
          Categorías activas ({categories.length})
        </h3>
        <div className="cat-manage-list">
          {categories.map((cat) => (
            <div key={cat.id} className="cat-manage-row">
              {editingId === cat.id ? (
                <div className="cat-edit-inline">
                  <select value={editIcon} onChange={(e) => setEditIcon(e.target.value)}>
                    {CATEGORY_ICON_OPTIONS.map((opt) => (
                      <option key={opt.key} value={opt.key}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    autoFocus
                  />
                  <button
                    type="button"
                    className="icon-btn icon-btn-ok"
                    onClick={() => handleSaveRename(cat.id)}
                    aria-label="Guardar"
                  >
                    <Check size={16} strokeWidth={1.75} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => setEditingId(null)}
                    aria-label="Cancelar"
                  >
                    <X size={16} strokeWidth={1.75} />
                  </button>
                </div>
              ) : (
                <>
                  <div className="cat-manage-info">
                    <span className="cat-manage-icon-wrap">
                      <AppIcon name={cat.icon} size={18} />
                    </span>
                    <div>
                      <strong>{cat.name}</strong>
                      <span className="muted-sub tabular">
                        {cat.count} recuerdos • {cat.avg_score.toFixed(1)} / 10
                      </span>
                    </div>
                  </div>
                  <div className="cat-manage-actions">
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => {
                        setEditingId(cat.id);
                        setEditName(cat.name);
                        setEditIcon(cat.icon);
                      }}
                      aria-label="Renombrar"
                    >
                      <Edit2 size={15} strokeWidth={1.75} />
                    </button>
                    {categories.length > 1 && (
                      <button
                        type="button"
                        className="icon-btn icon-btn-danger"
                        onClick={() => handleDelete(cat)}
                        aria-label="Eliminar"
                      >
                        <Trash2 size={15} strokeWidth={1.75} />
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          ))}
        </div>

        <form onSubmit={handleCreate} className="add-cat-form">
          <div className="emoji-picker-row" aria-label="Elegir ícono de categoría">
            {CATEGORY_ICON_OPTIONS.map((opt) => (
              <button
                key={opt.key}
                type="button"
                title={opt.label}
                className={`emoji-btn ${newIcon === opt.key ? 'active' : ''}`}
                onClick={() => setNewIcon(opt.key)}
              >
                <AppIcon name={opt.key} size={17} />
              </button>
            ))}
          </div>
          <div className="quick-cat-row">
            <input
              type="text"
              placeholder="Nueva categoría (ej: Cafeterías, Hoteles...)"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
            />
            <button type="submit" className="btn-gold btn-sm">
              <Plus size={16} strokeWidth={1.75} /> Crear
            </button>
          </div>
        </form>
      </section>

      {/* Excel Export / Import */}
      <section className="settings-card">
        <h3 className="heading-with-icon">
          <FileSpreadsheet size={16} strokeWidth={1.75} className="indigo-icon" />
          Respaldo en Excel (.xlsx)
        </h3>
        <p className="muted-sub">
          Descarga todos tus recuerdos en Excel cuando quieras o sube un archivo para importarlos.
        </p>

        <div className="backup-actions">
          <button type="button" className="btn-gold" onClick={handleExport}>
            <Download size={16} strokeWidth={1.75} /> Descargar Excel (.xlsx)
          </button>

          <label className="btn-ghost upload-label">
            <Upload size={16} strokeWidth={1.75} />
            <span>{importing ? 'Importando...' : 'Importar Excel (.xlsx)'}</span>
            <input
              type="file"
              accept=".xlsx,.xls"
              onChange={handleImport}
              disabled={importing}
              hidden
            />
          </label>
        </div>
      </section>
    </div>
  );
};
