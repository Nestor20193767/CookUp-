import React, { useState } from 'react';
import { Lock, Sparkles } from 'lucide-react';
import { api, savePin } from '../api';

interface PinGateProps {
  onUnlocked: () => void;
}

export const PinGate: React.FC<PinGateProps> = ({ onUnlocked }) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pin.trim()) return;
    setLoading(true);
    setError('');
    try {
      await api.verifyPin(pin.trim());
      savePin(pin.trim());
      onUnlocked();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Código incorrecto');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="pin-screen">
      <div className="pin-card">
        <div className="pin-badge">
          <Sparkles size={28} />
        </div>
        <h1>CookUp VIP</h1>
        <p>Espacio privado de rankings y recuerdos. Ingresa tu código de acceso.</p>

        <form onSubmit={handleSubmit} className="pin-form">
          <div className="input-icon-wrap">
            <Lock size={18} />
            <input
              type="password"
              inputMode="text"
              placeholder="Código secreto"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              autoFocus
            />
          </div>
          {error && <div className="inline-error">{error}</div>}
          <button type="submit" className="btn-gold full-width" disabled={loading || !pin.trim()}>
            {loading ? 'Verificando...' : 'Desbloquear CookUp'}
          </button>
        </form>
      </div>
    </div>
  );
};
