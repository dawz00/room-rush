import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { radius, spacing, useAppTheme, useThemedStyles, type PaletteColors } from '@/theme';

type ToastKind = 'info' | 'success' | 'error' | 'warning';

interface ToastState {
  message: string;
  kind: ToastKind;
  id: number;
}

interface ToastContextValue {
  showToast: (message: string, kind?: ToastKind) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const { colors } = useAppTheme();
  const styles = useThemedStyles(makeStyles);
  const [toast, setToast] = useState<ToastState | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((message: string, kind: ToastKind = 'info') => {
    if (timerRef.current) clearTimeout(timerRef.current);
    const id = Date.now();
    setToast({ message, kind, id });
    timerRef.current = setTimeout(() => {
      setToast((cur) => (cur?.id === id ? null : cur));
    }, 3200);
  }, []);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const borderColor =
    toast?.kind === 'success'
      ? colors.success
      : toast?.kind === 'error'
        ? colors.error
        : toast?.kind === 'warning'
          ? colors.warning
          : colors.electricBlue;

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      {toast ? (
        <View pointerEvents="none" style={styles.container}>
          <View style={[styles.toast, { borderColor }]}>
            <View style={[styles.dot, { backgroundColor: borderColor }]} />
            <Text allowFontScaling style={styles.text}>
              {toast.message}
            </Text>
          </View>
        </View>
      ) : null}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}

const makeStyles = (c: PaletteColors) => ({
  container: {
    position: 'absolute' as const,
    left: spacing.lg,
    right: spacing.lg,
    bottom: 92,
    alignItems: 'center' as const,
    zIndex: 9999,
  },
  toast: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing.sm,
    backgroundColor: c.surface2,
    borderRadius: radius.full,
    borderWidth: 1.5,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    maxWidth: '100%' as const,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  text: {
    color: c.textPrimary,
    fontSize: 13,
    fontWeight: '700' as const,
    flexShrink: 1,
  },
});
