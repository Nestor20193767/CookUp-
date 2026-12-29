import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Bug,
  Camera,
  Check,
  Lightbulb,
  MessageSquarePlus,
  Send,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { api } from '../api';
import { compressImageToDataUrl } from '../utils/imageCompress';
import { useI18n } from '../utils/i18n';
import { soundEngine } from '../utils/soundEngine';
import { DoruletLogo } from './DoruletLogo';

interface FeedbackSheetProps {
  isOpen: boolean;
  onClose: () => void;
  onNotify?: (msg: string, type?: 'success' | 'error') => void;
}

type FeedbackCategory = 'idea' | 'bug' | 'account';

export const FeedbackSheet: React.FC<FeedbackSheetProps> = ({
  isOpen,
  onClose,
  onNotify,
}) => {
  const { lang, t } = useI18n();
  const [category, setCategory] = useState<FeedbackCategory>('idea');
  const [message, setMessage] = useState('');
  const [screenshot, setScreenshot] = useState<string | null>(null);
  const [processingImg, setProcessingImg] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [shakeKey, setShakeKey] = useState(0);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setSent(false);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const handlePickScreenshot = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setProcessingImg(true);
    setError('');
    try {
      const dataUrl = await compressImageToDataUrl(file);
      setScreenshot(dataUrl);
      soundEngine.playPhotoShutter();
    } catch (err) {
      soundEngine.playSoftError();
      setError(
        err instanceof Error
          ? err.message
          : lang === 'en'
          ? 'Could not process the screenshot.'
          : 'No se pudo procesar la captura.'
      );
    } finally {
      setProcessingImg(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending) return;
    const clean = message.trim();
    if (clean.length < 4) {
      soundEngine.playSoftError();
      setShakeKey((k) => k + 1);
      setError(
        lang === 'en'
          ? 'Please write at least a few words so we can help.'
          : 'Cuéntanos un poquito más (mínimo 4 caracteres).'
      );
      return;
    }

    soundEngine.unlock();
    setSending(true);
    setError('');
    try {
      const tz = (() => {
        try {
          return Intl.DateTimeFormat().resolvedOptions().timeZone || '';
        } catch {
          return '';
        }
      })();
      await api.submitFeedback({
        category,
        message: clean,
        ...(screenshot ? { screenshot } : {}),
        app_lang: lang,
        timezone: tz,
        user_agent:
          typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 250) : '',
      });
      soundEngine.playSaveRecuerdo();
      setSent(true);
      setMessage('');
      setScreenshot(null);
      onNotify?.(
        lang === 'en'
          ? 'Feedback received — thank you!'
          : '¡Gracias! Recibimos tu mensaje.'
      );
    } catch (err) {
      soundEngine.playSoftError();
      setError(
        err instanceof Error
          ? err.message
          : lang === 'en'
          ? 'Could not send feedback right now.'
          : 'No se pudo enviar el mensaje en este momento.'
      );
    } finally {
      setSending(false);
    }
  };

  const categories: Array<{
    key: FeedbackCategory;
    label: string;
    icon: React.ReactNode;
  }> = [
    { key: 'idea', label: t('fb_cat_idea'), icon: <Lightbulb size={14} strokeWidth={2} /> },
    { key: 'bug', label: t('fb_cat_bug'), icon: <Bug size={14} strokeWidth={2} /> },
    { key: 'account', label: t('fb_cat_account'), icon: <UserCheck size={14} strokeWidth={2} /> },
  ];

  return (
    <div
      className="doru-frameless-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={t('fb_title')}
      onClick={onClose}
    >
      <div className="doru-frameless-shell feedback-sheet-shell" onClick={(e) => e.stopPropagation()}>
        <div className="doru-feature-header">
          <div className="doru-feature-title-block">
            <h2 className="heading-with-icon">
              <MessageSquarePlus size={19} strokeWidth={1.9} className="accent-icon" />
              {t('fb_title')}
            </h2>
            <p className="doru-feature-sub">{t('fb_sub')}</p>
          </div>
          <button
            type="button"
            className="doru-sheet-close-btn"
            onClick={() => {
              soundEngine.playTap();
              onClose();
            }}
            aria-label={t('fb_close')}
          >
            <X size={18} strokeWidth={2} />
          </button>
        </div>

        {sent ? (
          <div className="feedback-success-card">
            <div className="feedback-success-icon">
              <DoruletLogo size={54} mode="static" />
              <span className="feedback-check-badge">
                <Check size={15} strokeWidth={2.8} />
              </span>
            </div>
            <h3>{t('fb_success_title')}</h3>
            <p>{t('fb_success_sub')}</p>
            <button
              type="button"
              className="btn-gold full-width mt-12"
              onClick={() => {
                soundEngine.playTap();
                onClose();
              }}
            >
              {t('fb_close')}
            </button>
          </div>
        ) : (
          <form
            key={shakeKey > 0 ? `fb-err-${shakeKey}` : 'fb-form'}
            className={`feedback-form ${shakeKey > 0 && error ? 'field-shake' : ''}`}
            onSubmit={handleSubmit}
          >
            <div className="pill-selector feedback-cat-pills" role="radiogroup" aria-label="Category">
              {categories.map((cat) => (
                <button
                  key={cat.key}
                  type="button"
                  className={`select-pill ${category === cat.key ? 'active' : ''}`}
                  onClick={() => {
                    soundEngine.playChipTick();
                    setCategory(cat.key);
                  }}
                >
                  {cat.icon}
                  <span>{cat.label}</span>
                </button>
              ))}
            </div>

            <div className="form-group">
              <textarea
                rows={4}
                maxLength={1800}
                placeholder={t('fb_msg_ph')}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
              />
              <div className="feedback-char-row">
                <span className="muted-sub">
                  {lang === 'en'
                    ? 'Timezone & device info are attached automatically.'
                    : 'Adjuntamos tu zona horaria y navegador automáticamente.'}
                </span>
                <span className="muted-sub tabular">{message.length}/1800</span>
              </div>
            </div>

            <div className="form-group">
              <input
                ref={fileRef}
                type="file"
                accept="image/*,.heic,.heif,.webp,.avif"
                hidden
                onChange={handlePickScreenshot}
              />
              {screenshot ? (
                <div className="feedback-screenshot-preview">
                  <img src={screenshot} alt="Screenshot preview" />
                  <button
                    type="button"
                    className="feedback-screenshot-remove"
                    onClick={() => {
                      soundEngine.playTap();
                      setScreenshot(null);
                    }}
                    aria-label="Remove screenshot"
                  >
                    <Trash2 size={15} strokeWidth={2} />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="btn-ghost full-width"
                  disabled={processingImg}
                  onClick={() => {
                    soundEngine.playTap();
                    fileRef.current?.click();
                  }}
                >
                  <Camera size={16} strokeWidth={1.85} />
                  <span>
                    {processingImg
                      ? lang === 'en'
                        ? 'Processing image...'
                        : 'Procesando imagen...'
                      : t('fb_screenshot')}
                  </span>
                </button>
              )}
            </div>

            {error && (
              <div className="auth-error-msg auth-error-with-icon" role="alert">
                <AlertCircle size={15} strokeWidth={2} />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              className="btn-gold full-width"
              disabled={sending || processingImg}
            >
              <Send size={15} strokeWidth={2} />
              <span>{sending ? t('fb_sending') : t('fb_send')}</span>
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
