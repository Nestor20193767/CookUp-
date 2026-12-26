import React, { useEffect, useState } from 'react';
import { Check, Database, Download, Edit2, Lock, Plus, Trash2, Upload, X } from 'lucide-react';
import { api, savePin } from '../api';
import type { Category, CurrencyCode, HealthInfo } from '../types';

interface SettingsViewProps {
  categories: Category[];
  health: HealthInfo | null;
  currency: CurrencyCode;
  onChangeCurrency: (next: CurrencyCode) => Promise<void>;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
  onLockedOut: () => void;
}

const EMOJI_PRESETS = ['🍽️', '🥾', '🏔️', '🏕️', '✈️', '🎉', '🛍️', '☕', '🍸', '🎬', '🏖️', '🎮', '💖', '✨'];

export const SettingsView: React.FC<SettingsViewProps> = ({
  categories,
  health,
  currency,
  onChangeCurrency,
  onRefresh,
  onNotify,
  onLockedOut,
}) => {
  const [selectedCurrency, setSelectedCurrency] = useState<CurrencyCode>(currency);
  const [savingCurrency, setSavingCurrency] = useState(false);

  useEffect(() => {
    setSelectedCurrency(currency);
  }, [currency]);
  const [newName, setNewName] = useState('');
  const [newIcon, setNewIcon] = useState('✨');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editName, setEditName] = useState('');
  const [editIcon, setEditIcon] = useState('✨');
  const [importing, setImporting] = useState(false);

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
      `¿Eliminar "${cat.name}"? También se borrarán sus ${cat.count} experiencia(s).`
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
      'Esto reemplazará las categorías y experiencias actuales por las del archivo Excel. ¿Continuar?'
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
          <h2>⚙️ Gestión & Respaldo</h2>
          <p className="muted-sub">Administra tus categorías y descarga copias de seguridad en Excel</p>
        </div>
      </div>

      {/* Default Currency Preference */}
      <section className="settings-card">
        <h3>💱 Moneda predeterminada</h3>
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
              🇵🇪 Soles (S/)
            </button>
            <button
              type="button"
              className={selectedCurrency === 'USD' ? 'active' : ''}
              onClick={() => setSelectedCurrency('USD')}
            >
              🇺🇸 Dólares ($)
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
            <Database size={20} />
          </div>
          <div>
            <h3>Tus recuerdos en la nube</h3>
            <p className="muted-sub">
              {health?.database === 'azure_sql'
                ? 'Sincronizados y guardados de forma segura'
                : 'Modo local activo'}
            </p>
          </div>
          <span className="status-pill-ok">● Activo</span>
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
            <Lock size={14} /> Cerrar sesión (bloquear con PIN)
          </button>
        )}
      </section>

      {/* Categories CRUD */}
      <section className="settings-card">
        <h3>🏷️ Categorías Activas ({categories.length})</h3>
        <div className="cat-manage-list">
          {categories.map((cat) => (
            <div key={cat.id} className="cat-manage-row">
              {editingId === cat.id ? (
                <div className="cat-edit-inline">
                  <select value={editIcon} onChange={(e) => setEditIcon(e.target.value)}>
                    {EMOJI_PRESETS.map((em) => (
                      <option key={em} value={em}>
                        {em}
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
                    <Check size={16} />
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => setEditingId(null)}
                    aria-label="Cancelar"
                  >
                    <X size={16} />
                  </button>
                </div>
              ) : (
                <>
                  <div className="cat-manage-info">
                    <span className="cat-manage-emoji">{cat.icon}</span>
                    <div>
                      <strong>{cat.name}</strong>
                      <span className="muted-sub">
                        {cat.count} registros • ⭐ {cat.avg_score.toFixed(1)}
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
                      <Edit2 size={16} />
                    </button>
                    {categories.length > 1 && (
                      <button
                        type="button"
                        className="icon-btn icon-btn-danger"
                        onClick={() => handleDelete(cat)}
                        aria-label="Eliminar"
                      >
                        <Trash2 size={16} />
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          ))}
        </div>

        <form onSubmit={handleCreate} className="add-cat-form">
          <div className="emoji-picker-row">
            {EMOJI_PRESETS.map((em) => (
              <button
                key={em}
                type="button"
                className={`emoji-btn ${newIcon === em ? 'active' : ''}`}
                onClick={() => setNewIcon(em)}
              >
                {em}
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
              <Plus size={16} /> Crear
            </button>
          </div>
        </form>
      </section>

      {/* Excel Export / Import */}
      <section className="settings-card">
        <h3>📑 Respaldo en Excel (.xlsx)</h3>
        <p className="muted-sub">
          Descarga todos tus recuerdos en Excel cuando quieras o sube un archivo para importarlos.
        </p>

        <div className="backup-actions">
          <button type="button" className="btn-gold" onClick={handleExport}>
            <Download size={16} /> Descargar Excel (.xlsx)
          </button>

          <label className="btn-ghost upload-label">
            <Upload size={16} />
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
