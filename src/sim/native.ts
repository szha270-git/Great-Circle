import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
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
