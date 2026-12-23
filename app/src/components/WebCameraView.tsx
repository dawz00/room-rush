import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { playSound } from '@/lib/feedback';
import { colors, radius, spacing } from '@/theme';

interface WebCameraViewProps {
  maxWidth: number;
  quality: number;
  itemIcon: string;
  itemLabel: string;
  hintText: string;
  timeText: string;
  cancelLabel: string;
  errorTitle: string;
  errorBody: string;
  onCapture: (data: { uri: string; base64: string }) => void;
  onCancel: () => void;
}

/**
 * In-browser rear camera capture using MediaDevices.getUserMedia (HTTPS required on phones).
 * Captures a single compressed JPEG frame without exposing a gallery/file picker.
 */
export function WebCameraView({
  maxWidth,
  quality,
  itemIcon,
  itemLabel,
  hintText,
  timeText,
  cancelLabel,
  errorTitle,
  errorBody,
  onCapture,
  onCancel,
}: WebCameraViewProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(false);
  const [flash, setFlash] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function start() {
      try {
        if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
          setError(true);
          return;
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((tr) => tr.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setReady(true);
      } catch {
        if (!cancelled) setError(true);
      }
    }

    void start();

    return () => {
      cancelled = true;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((tr) => tr.stop());
        streamRef.current = null;
      }
    };
  }, []);

  const handleSnap = () => {
    const video = videoRef.current;
    if (!video || !ready || video.videoWidth === 0 || video.videoHeight === 0) return;

    setFlash(true);
    playSound('shutter');
    const scale = video.videoWidth > maxWidth ? maxWidth / video.videoWidth : 1;
    const width = Math.round(video.videoWidth * scale);
    const height = Math.round(video.videoHeight * scale);

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, width, height);

    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }

    setTimeout(() => onCapture({ uri: dataUrl, base64 }), 70);
  };

  if (error) {
    return (
      <View style={styles.errorWrap}>
        <Card style={styles.errorCard}>
          <Text style={styles.errorEmoji}>📷</Text>
          <Text allowFontScaling style={styles.errorTitle}>
            {errorTitle}
          </Text>
          <Text allowFontScaling style={styles.errorBody}>
            {errorBody}
          </Text>
          <Button title={cancelLabel} variant="secondary" onPress={onCancel} />
        </Card>
      </View>
    );
  }

  return (
    <View style={styles.root}>
      {/* Live HTML5 video preview for Safari iOS & Chrome Android */}
      <video
        ref={videoRef}
        playsInline
        muted
        autoPlay
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          backgroundColor: '#000',
        }}
      />

      {flash ? (
        <View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(255,255,255,0.82)', zIndex: 20 }]}
        />
      ) : null}

      <View style={styles.top}>
        <View style={styles.topRow}>
          <Button title="✕" size="sm" variant="secondary" onPress={onCancel} style={styles.closeBtn} />
          <View style={styles.itemPill}>
            <Text style={styles.itemEmoji}>{itemIcon}</Text>
            <Text allowFontScaling numberOfLines={1} style={styles.itemText}>
              {itemLabel.toUpperCase()}
            </Text>
          </View>
          <View style={styles.timerPill}>
            <Text allowFontScaling={false} style={styles.timerText}>
              {timeText}
            </Text>
          </View>
        </View>
        <Text allowFontScaling style={styles.hint}>
          {hintText}
        </Text>
      </View>

      <View style={styles.bottom}>
        <View style={styles.shutterOuter}>
          <Button
            title=""
            onPress={handleSnap}
            disabled={!ready}
            style={styles.shutterInner}
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#000',
    justifyContent: 'space-between',
  },
  top: {
    paddingTop: 20,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.md,
    backgroundColor: 'rgba(11,16,32,0.55)',
    gap: spacing.xs,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  closeBtn: {
    minWidth: 42,
    paddingHorizontal: 10,
  },
  itemPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
    backgroundColor: 'rgba(17,24,39,0.86)',
    borderRadius: radius.full,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: colors.electricBlue,
  },
  itemEmoji: {
    fontSize: 18,
  },
  itemText: {
    color: colors.white,
    fontSize: 13,
    fontWeight: '900',
    flexShrink: 1,
  },
  timerPill: {
    backgroundColor: 'rgba(17,24,39,0.86)',
    borderRadius: radius.full,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  timerText: {
    color: colors.neonLime,
    fontSize: 13,
    fontWeight: '900',
  },
  hint: {
    color: colors.white,
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  bottom: {
    paddingVertical: 28,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(11,16,32,0.45)',
  },
  shutterOuter: {
    width: 82,
    height: 82,
    borderRadius: 41,
    borderWidth: 4,
    borderColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterInner: {
    width: 64,
    height: 64,
    minHeight: 64,
    borderRadius: 32,
    backgroundColor: colors.neonLime,
    paddingHorizontal: 0,
    paddingVertical: 0,
  },
  errorWrap: {
    flex: 1,
    backgroundColor: colors.bg,
    justifyContent: 'center',
    padding: spacing.lg,
  },
  errorCard: {
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.lg,
  },
  errorEmoji: {
    fontSize: 44,
  },
  errorTitle: {
    color: colors.white,
    fontSize: 20,
    fontWeight: '900',
    textAlign: 'center',
  },
  errorBody: {
    color: colors.textSecondary,
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
});
