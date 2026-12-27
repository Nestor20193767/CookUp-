import React, { useState } from 'react';
import { Lock } from 'lucide-react';
import { api, savePin } from '../api';
import { soundEngine } from '../utils/soundEngine';
import { DoruletLogo } from './DoruletLogo';

interface PinGateProps {
  onUnlocked: () => void;
}

export const PinGate: React.FC<PinGateProps> = ({ onUnlocked }) => {
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [shakeKey, setShakeKey] = useState(0);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pin.trim()) {
      soundEngine.playSoftError();
      setShakeKey((k) => k + 1);
      return;
    }
    soundEngine.unlock();
    setLoading(true);
    setError('');
    try {
      await api.verifyPin(pin.trim());
      savePin(pin.trim());
      soundEngine.playSaveRecuerdo();
      onUnlocked();
    } catch (err) {
      soundEngine.playSoftError();
      setShakeKey((k) => k + 1);
      setError(err instanceof Error ? err.message : 'Código incorrecto');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="pin-screen">
      <div
        key={shakeKey > 0 ? `shake-${shakeKey}` : 'pin-idle'}
        className={`pin-card ${shakeKey > 0 ? 'field-shake' : ''}`}
      >
        <div className="pin-logo-wrap">
          <DoruletLogo size={76} mode="loading" />
        </div>
        <h1>Dorulet</h1>
        <p>Donde viven los recuerdos que querrás repetir. Ingresa tu código privado.</p>

        <form onSubmit={handleSubmit} className="pin-form" noValidate>
          <div className="input-icon-wrap">
            <Lock size={17} strokeWidth={1.75} />
            <input
              type="password"
              inputMode="text"
              placeholder="Código de acceso"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              autoFocus
            />
          </div>
          {error && <div className="inline-error">{error}</div>}
          <button type="submit" className="btn-gold full-width" disabled={loading}>
            {loading ? 'Abriendo archivo...' : 'Entrar a Dorulet'}
          </button>
        </form>
      </div>
    </div>
  );
};
