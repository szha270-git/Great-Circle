import { useMemo, useState } from 'react';
import type { LogbookState } from '../sim/logbook';
import { sharePosterImage, triggerStampPinHaptic } from '../sim/native';
import {
  POSTER_HEIGHT,
  POSTER_WIDTH,
  generateDispatchPoster,
} from '../sim/poster';
import type { PosterArtworkMode } from '../sim/poster';
import { playStampThud } from '../sim/sound';
import type { GameState, MapViewMode } from '../types/game';

interface DispatchPosterModalProps {
  state: GameState;
  logbook: LogbookState;
  activeViewMode: MapViewMode;
  differentiateWithoutColour: boolean;
  onClose: () => void;
}

export function DispatchPosterModal({
  state,
  logbook,
  activeViewMode,
  differentiateWithoutColour,
  onClose,
}: DispatchPosterModalProps) {
  const [artwork, setArtwork] = useState<PosterArtworkMode>('globe');
  const [sharing, setSharing] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const posterDataUrl = useMemo(
    () =>
      generateDispatchPoster(state, logbook, {
        artwork,
        activeViewMode,
        differentiateWithoutColour,
      }),
    [state, logbook, artwork, activeViewMode, differentiateWithoutColour]
  );

  const handleShare = async () => {
    if (!posterDataUrl || sharing) return;
    setSharing(true);
    setStatusMessage(null);
    triggerStampPinHaptic();
    playStampThud();
    try {
      const slug = state.airlineName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'great-circle';
      const filename = `${slug}-dispatch-y${Math.max(1, state.year - 2025)}.png`;
      const outcome = await sharePosterImage(
        posterDataUrl,
        filename,
        `${state.airlineName} · Great Circle Dispatch`
      );
      if (outcome === 'shared') {
        setStatusMessage('Poster shared');
      } else if (outcome === 'downloaded') {
        setStatusMessage('Poster PNG saved');
      }
    } catch {
      setStatusMessage('Could not share poster on this device');
    } finally {
      setSharing(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="dispatch-poster-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        id="dispatch-poster-modal"
        data-testid="dispatch-poster-modal"
        className="poster-sheet"
      >
        <div className="manual-header">
          <div>
            <div className="start-header-kicker">
              ARCHIVAL AVIATION PRINT · {POSTER_WIDTH}×{POSTER_HEIGHT}
            </div>
            <h2 id="dispatch-poster-title">Airline Dispatch Poster</h2>
          </div>
          <button
            id="close-poster-btn"
            type="button"
            className="manual-close-btn"
            onClick={onClose}
            aria-label="Close dispatch poster preview"
          >
            ×
          </button>
        </div>

        <div className="poster-body">
          <div className="poster-controls-bar">
            <div
              className="segmented two poster-mode-switch"
              role="group"
              aria-label="Poster map artwork style"
            >
              <button
                id="poster-mode-globe"
                type="button"
                aria-pressed={artwork === 'globe'}
                className={`seg-btn ${artwork === 'globe' ? 'active' : ''}`}
                onClick={() => {
                  setArtwork('globe');
                  setStatusMessage(null);
                }}
              >
                <span>3D Globe</span>
                <small>Matte sphere + twilight</small>
              </button>
              <button
                id="poster-mode-flat"
                type="button"
                aria-pressed={artwork === 'flat'}
                className={`seg-btn ${artwork === 'flat' ? 'active' : ''}`}
                onClick={() => {
                  setArtwork('flat');
                  setStatusMessage(null);
                }}
              >
                <span>Flat map</span>
                <small>Active chart projection</small>
              </button>
            </div>
          </div>

          <div className="poster-preview-frame">
            {posterDataUrl ? (
              <img
                src={posterDataUrl}
                alt={`${state.airlineName} Airline Dispatch Poster`}
                className="poster-preview-img"
                data-testid="dispatch-poster-preview"
                data-artwork-mode={artwork}
              />
            ) : (
              <div className="empty-note">Generating poster preview…</div>
            )}
          </div>

          <div className="poster-footer-actions">
            {statusMessage ? (
              <span className="badge good mono" role="status" aria-live="polite">
                {statusMessage}
              </span>
            ) : (
              <span className="row-sub">
                4:5 high-DPI archival print · ready for Save Image, AirDrop, or social.
              </span>
            )}
            <button
              id="share-poster-btn"
              type="button"
              className="btn-primary poster-share-btn"
              disabled={!posterDataUrl || sharing}
              onClick={() => {
                void handleShare();
              }}
            >
              {sharing ? 'Preparing…' : 'Share / save poster'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
