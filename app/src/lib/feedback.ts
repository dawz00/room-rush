import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

let hapticsEnabled = true;
let soundEnabled = true;

export function setHapticsEnabled(enabled: boolean) {
  hapticsEnabled = enabled;
}

export function setSoundEnabled(enabled: boolean) {
  soundEnabled = enabled;
}

export type HapticKind = 'light' | 'medium' | 'heavy' | 'success' | 'warning' | 'error';

// Lightweight Web Audio API sound synthesizer (pleasant subtle chimes for browser play!)
function playWebTone(
  notes: { freq: number; duration: number; delay?: number; type?: OscillatorType; gain?: number }[]
) {
  if (!soundEnabled || Platform.OS !== 'web' || typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    for (const n of notes) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = n.type ?? 'sine';
      osc.frequency.setValueAtTime(n.freq, now + (n.delay ?? 0));
      const peak = n.gain ?? 0.08;
      g.gain.setValueAtTime(0.0001, now + (n.delay ?? 0));
      g.gain.exponentialRampToValueAtTime(peak, now + (n.delay ?? 0) + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, now + (n.delay ?? 0) + n.duration);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now + (n.delay ?? 0));
      osc.stop(now + (n.delay ?? 0) + n.duration + 0.02);
    }
    setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 900);
  } catch {
    // Audio playback may be blocked before first gesture
  }
}

export function playSound(kind: 'tap' | 'tick' | 'countdown' | 'shutter' | 'success' | 'error' | 'victory') {
  if (!soundEnabled || Platform.OS !== 'web') return;
  switch (kind) {
    case 'tap':
      playWebTone([{ freq: 520, duration: 0.06, type: 'sine', gain: 0.04 }]);
      break;
    case 'tick':
      playWebTone([{ freq: 720, duration: 0.05, type: 'triangle', gain: 0.05 }]);
      break;
    case 'countdown':
      playWebTone([{ freq: 620, duration: 0.12, type: 'sine', gain: 0.06 }]);
      break;
    case 'shutter':
      playWebTone([
        { freq: 340, duration: 0.04, type: 'triangle', gain: 0.07 },
        { freq: 880, duration: 0.06, delay: 0.03, type: 'sine', gain: 0.04 },
      ]);
      break;
    case 'success':
      playWebTone([
        { freq: 523, duration: 0.12, delay: 0, type: 'sine', gain: 0.08 },
        { freq: 659, duration: 0.12, delay: 0.08, type: 'sine', gain: 0.08 },
        { freq: 784, duration: 0.22, delay: 0.16, type: 'sine', gain: 0.09 },
      ]);
      break;
    case 'error':
      playWebTone([
        { freq: 240, duration: 0.14, delay: 0, type: 'triangle', gain: 0.08 },
        { freq: 190, duration: 0.2, delay: 0.11, type: 'triangle', gain: 0.07 },
      ]);
      break;
    case 'victory':
      playWebTone([
        { freq: 523, duration: 0.14, delay: 0, type: 'sine', gain: 0.09 },
        { freq: 659, duration: 0.14, delay: 0.1, type: 'sine', gain: 0.09 },
        { freq: 784, duration: 0.16, delay: 0.2, type: 'sine', gain: 0.09 },
        { freq: 1046, duration: 0.34, delay: 0.3, type: 'sine', gain: 0.1 },
      ]);
      break;
  }
}

export function triggerHaptic(kind: HapticKind = 'light') {
  if (Platform.OS === 'web') {
    if (kind === 'success') playSound('success');
    else if (kind === 'error') playSound('error');
    else if (kind === 'warning') playSound('tick');
    else playSound('tap');
    return;
  }
  if (!hapticsEnabled) return;
  try {
    switch (kind) {
      case 'light':
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        break;
      case 'medium':
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        break;
      case 'heavy':
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
        break;
      case 'success':
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        break;
      case 'warning':
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        break;
      case 'error':
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        break;
    }
  } catch {
    // Ignore on unsupported devices
  }
}
