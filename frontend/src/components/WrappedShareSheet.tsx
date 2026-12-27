import React from 'react';
import { Download, MessageCircle, Share2, X } from 'lucide-react';
import { soundEngine } from '../utils/soundEngine';

interface WrappedShareSheetProps {
  isOpen: boolean;
  previewUrl: string | null;
  fileName: string;
  shareText: string;
  onClose: () => void;
}

export const WrappedShareSheet: React.FC<WrappedShareSheetProps> = ({
  isOpen,
  previewUrl,
  fileName,
  shareText,
  onClose,
}) => {
  if (!isOpen || !previewUrl) return null;

  const appUrl = typeof window !== 'undefined' ? window.location.origin : 'https://dorulet.app';
  const encodedText = encodeURIComponent(shareText);
  const encodedUrl = encodeURIComponent(appUrl);

  const handleDownload = () => {
    soundEngine.playTap();
    const a = document.createElement('a');
    a.href = previewUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  return (
    <div className="modal-backdrop share-sheet-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="share-fallback-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="modal-handle" />
        <header className="share-sheet-header">
          <div>
            <h3>Compartir Dorulet Wrapped</h3>
            <p>Descarga la imagen 9:16 para Instagram Stories o compártela directo</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar">
            <X size={18} strokeWidth={1.75} />
          </button>
        </header>

        <div className="share-preview-frame">
          <img src={previewUrl} alt="Vista previa Dorulet Wrapped" />
        </div>

        <button type="button" className="btn-gold full-width" onClick={handleDownload}>
          <Download size={16} strokeWidth={1.75} />
          <span>Descargar imagen (PNG 9:16)</span>
        </button>

        <div className="share-social-row">
          <a
            href={`https://wa.me/?text=${encodedText}%20${encodedUrl}`}
            target="_blank"
            rel="noopener noreferrer"
            className="share-social-btn"
            onClick={() => soundEngine.playTap()}
          >
            <MessageCircle size={15} strokeWidth={1.75} />
            <span>WhatsApp</span>
          </a>

          <a
            href={`https://twitter.com/intent/tweet?text=${encodedText}&url=${encodedUrl}`}
            target="_blank"
            rel="noopener noreferrer"
            className="share-social-btn"
            onClick={() => soundEngine.playTap()}
          >
            <Share2 size={15} strokeWidth={1.75} />
            <span>X / Twitter</span>
          </a>

          <a
            href={`https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}&quote=${encodedText}`}
            target="_blank"
            rel="noopener noreferrer"
            className="share-social-btn"
            onClick={() => soundEngine.playTap()}
          >
            <Share2 size={15} strokeWidth={1.75} />
            <span>Facebook</span>
          </a>
        </div>
      </div>
    </div>
  );
};
