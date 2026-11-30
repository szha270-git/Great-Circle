import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { Share } from '@capacitor/share';
import { StatusBar, Style } from '@capacitor/status-bar';

let initialized = false;
let lastOverflowHapticMs = 0;

function isNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

/**
 * Configures native iOS status bar styling (dark text on archival paper #F7F4EC).
 * Safely no-ops on web / mobile Safari.
 */
export async function initNativeBridge(): Promise<void> {
  if (initialized || !isNativeApp()) return;
  initialized = true;
  try {
    await StatusBar.setStyle({ style: Style.Light });
  } catch {
    // Ignore if plugin is unavailable on current platform
  }
}

/**
 * Light tactile tick when launching a new route or fifth-freedom tag service.
 */
export function triggerRouteOpenedHaptic(): void {
  if (!isNativeApp()) return;
  void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
}

/**
 * Crisp mechanical detent when turning the Flight Logbook Gacha Dispenser.
 */
export function triggerDispenserPullHaptic(): void {
  if (!isNativeApp()) return;
  void Haptics.impact({ style: ImpactStyle.Medium }).catch(() => {});
}

/**
 * Subtle success pulse when unlocking a Logbook achievement.
 */
export function triggerAchievementHaptic(): void {
  if (!isNativeApp()) return;
  void Haptics.notification({ type: NotificationType.Success }).catch(() => {});
}

/**
 * Throttled warning tap when a Rush-mode airport enters critical overflow (>75%).
 */
export function triggerCriticalOverflowHaptic(): void {
  if (!isNativeApp()) return;
  const now = Date.now();
  if (now - lastOverflowHapticMs < 3500) return;
  lastOverflowHapticMs = now;
  void Haptics.notification({ type: NotificationType.Warning }).catch(() => {});
}

/**
 * Light tactile tick when a dragged route preview magnetically snaps onto a destination airport.
 */
export function triggerMagneticSnapHaptic(): void {
  if (!isNativeApp()) return;
  void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
}

/**
 * Crisp ink-stamp detent when pinning a city stamp in the Flight Logbook.
 */
export function triggerStampPinHaptic(): void {
  if (!isNativeApp()) return;
  void Haptics.impact({ style: ImpactStyle.Medium }).catch(() => {});
}

function dataUrlToBlob(dataUrl: string): Blob {
  const commaIdx = dataUrl.indexOf(',');
  const header = commaIdx >= 0 ? dataUrl.slice(0, commaIdx) : 'data:image/png;base64';
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const mimeMatch = /data:([^;]+);/.exec(header);
  const mime = mimeMatch ? mimeMatch[1] : 'image/png';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

/**
 * Shares a generated Airline Dispatch Poster PNG via the native iOS Share Sheet
 * (Filesystem Cache + Capacitor Share) or Web Share API with PNG download fallback.
 */
export async function sharePosterImage(
  dataUrl: string,
  filename: string,
  title: string
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const safeName = filename.endsWith('.png') ? filename : `${filename}.png`;

  if (isNativeApp()) {
    const commaIdx = dataUrl.indexOf(',');
    const base64Data = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
    try {
      const written = await Filesystem.writeFile({
        path: safeName,
        data: base64Data,
        directory: Directory.Cache,
      });
      await Share.share({
        title,
        text: title,
        files: [written.uri],
        dialogTitle: title,
      });
      return 'shared';
    } catch (err) {
      const msg = err instanceof Error ? err.message.toLowerCase() : '';
      if (msg.includes('cancel')) {
        return 'cancelled';
      }
      throw err;
    }
  }

  // Web / Safari: try Web Share API with File first
  if (typeof navigator !== 'undefined' && typeof File !== 'undefined') {
    try {
      const blob = dataUrlToBlob(dataUrl);
      const file = new File([blob], safeName, { type: 'image/png' });
      if (
        typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({ files: [file] })
      ) {
        await navigator.share({
          title,
          text: title,
          files: [file],
        });
        return 'shared';
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return 'cancelled';
      }
      // Fall through to crisp PNG download fallback
    }
  }

  // Universal PNG download fallback
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = safeName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  return 'downloaded';
}
