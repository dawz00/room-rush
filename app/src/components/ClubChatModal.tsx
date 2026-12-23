import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Avatar, useToast } from '@/components/ui';
import { getClubMessages, getFriendlyError, sendClubGift, sendClubMessage } from '@/lib/api';
import { useAuth } from '@/lib/authContext';
import type { Club, ClubMessage } from '@/lib/types';
import { radius, spacing, useAppTheme, useThemedStyles, type PaletteColors } from '@/theme';

const QUICK_EMOJIS = ['🔥', '🏆', '😂', '💪', '👀', '⚡'];

interface ClubChatModalProps {
  visible: boolean;
  club: Club | null;
  onClose: () => void;
}

export function ClubChatModal({ visible, club, onClose }: ClubChatModalProps) {
  const { user, language, refreshProfile } = useAuth();
  const { colors } = useAppTheme();
  const { showToast } = useToast();
  const styles = useThemedStyles(makeStyles);

  const [messages, setMessages] = useState<ClubMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [giftBusy, setGiftBusy] = useState(false);
  const [draft, setDraft] = useState('');
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView> | null>(null);

  const loadMessages = useCallback(async (showSpinner = false) => {
    if (!club) return;
    if (showSpinner) setLoading(true);
    try {
      const list = await getClubMessages(club.id, 40);
      setMessages(Array.isArray(list) ? list : []);
    } catch {
      // keep existing messages quietly on transient poll error
    } finally {
      if (showSpinner) setLoading(false);
    }
  }, [club]);

  useEffect(() => {
    if (!visible || !club) return;
    const init = setTimeout(() => {
      void loadMessages(true);
    }, 0);
    // Gentle 6s poll ONLY while the chat modal is open (0 background cost)
    const timer = setInterval(() => {
      void loadMessages(false);
    }, 6000);
    return () => {
      clearTimeout(init);
      clearInterval(timer);
    };
  }, [visible, club, loadMessages]);

  useEffect(() => {
    if (messages.length > 0 && visible) {
      const t = setTimeout(() => scrollRef.current?.scrollToEnd({ animated: false }), 60);
      return () => clearTimeout(t);
    }
  }, [messages.length, visible]);

  const handleSend = async (body: string, kind: 'text' | 'emoji' = 'text') => {
    if (!club || sending) return;
    const clean = body.trim();
    if (!clean) return;
    setSending(true);
    try {
      await sendClubMessage(club.id, clean, kind);
      if (kind === 'text') setDraft('');
      await loadMessages(false);
    } catch (err) {
      showToast(getFriendlyError(err, language), 'error');
    } finally {
      setSending(false);
    }
  };

  const handleGift = async () => {
    if (!club || giftBusy) return;
    setGiftBusy(true);
    try {
      const res = await sendClubGift(club.id);
      showToast(
        language === 'ru'
          ? `🎁 Подарок отправлен! +${res.coins_each} 🪙 каждому (${res.members_rewarded})`
          : `🎁 Gift sent! +${res.coins_each} 🪙 each (${res.members_rewarded})`,
        'success'
      );
      await Promise.all([loadMessages(false), refreshProfile()]);
    } catch (err) {
      showToast(getFriendlyError(err, language), 'error');
    } finally {
      setGiftBusy(false);
    }
  };

  if (!club) return null;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Pressable style={styles.backdropDismiss} onPress={onClose} />
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={styles.headerLeft}>
              <Text style={{ fontSize: 22 }}>{club.icon || '🛡️'}</Text>
              <View style={{ flex: 1 }}>
                <Text allowFontScaling numberOfLines={1} style={styles.title}>
                  [{club.tag}] {club.name}
                </Text>
                <Text allowFontScaling={false} style={styles.subtitle}>
                  {language === 'ru' ? 'Лёгкий чат клуба' : 'Lightweight club chat'}
                </Text>
              </View>
            </View>
            <Pressable
              onPress={() => void handleGift()}
              disabled={giftBusy}
              style={({ pressed }) => [styles.giftPill, pressed && { opacity: 0.78 }]}
            >
              <Text allowFontScaling={false} style={styles.giftPillText}>
                {giftBusy ? '…' : language === 'ru' ? '🎁 +25' : '🎁 +25'}
              </Text>
            </Pressable>
            <Pressable onPress={onClose} style={styles.closeBtn}>
              <Ionicons name="close" size={20} color={colors.textPrimary} />
            </Pressable>
          </View>

          <ScrollView
            ref={scrollRef}
            style={styles.messagesScroll}
            contentContainerStyle={styles.messagesContent}
            keyboardShouldPersistTaps="handled"
          >
            {loading ? (
              <ActivityIndicator color={colors.neonLime} style={{ marginTop: spacing.lg }} />
            ) : messages.length === 0 ? (
              <Text allowFontScaling style={styles.emptyText}>
                {language === 'ru'
                  ? 'Пока тихо. Кинь реакцию или напиши первым!'
                  : 'Quiet in here. Drop a reaction or say hi!'}
              </Text>
            ) : (
              messages.map((m) => {
                const mine = m.user_id === user?.id;
                const isGift = m.kind === 'gift';
                const isEmoji = m.kind === 'emoji';
                return (
                  <View
                    key={m.id}
                    style={[
                      styles.msgRow,
                      mine && !isGift && styles.msgRowMine,
                      isGift && styles.msgGiftWrap,
                    ]}
                  >
                    {!mine && !isGift ? <Avatar avatarKey={m.avatar} size={26} /> : null}
                    <View
                      style={[
                        styles.bubble,
                        mine && !isGift && styles.bubbleMine,
                        isGift && styles.bubbleGift,
                        isEmoji && styles.bubbleEmoji,
                      ]}
                    >
                      {!mine && !isGift ? (
                        <Text allowFontScaling={false} style={styles.author}>
                          @{m.username}
                        </Text>
                      ) : null}
                      <Text
                        allowFontScaling
                        style={[
                          styles.msgBody,
                          isEmoji && styles.msgEmoji,
                          isGift && styles.msgGiftText,
                          mine && !isGift && styles.msgBodyMine,
                        ]}
                      >
                        {m.body}
                      </Text>
                    </View>
                  </View>
                );
              })
            )}
          </ScrollView>

          <View style={styles.emojiRow}>
            {QUICK_EMOJIS.map((em) => (
              <Pressable
                key={em}
                disabled={sending}
                onPress={() => void handleSend(em, 'emoji')}
                style={({ pressed }) => [styles.emojiBtn, pressed && { transform: [{ scale: 0.9 }] }]}
              >
                <Text style={{ fontSize: 18 }}>{em}</Text>
              </Pressable>
            ))}
          </View>

          <View style={styles.inputRow}>
            <TextInput
              value={draft}
              onChangeText={setDraft}
              placeholder={language === 'ru' ? 'Сообщение…' : 'Message…'}
              placeholderTextColor={colors.textMuted}
              maxLength={200}
              style={styles.input}
              onSubmitEditing={() => void handleSend(draft, 'text')}
              returnKeyType="send"
            />
            <Pressable
              disabled={sending || draft.trim().length === 0}
              onPress={() => void handleSend(draft, 'text')}
              style={({ pressed }) => [
                styles.sendBtn,
                (sending || draft.trim().length === 0) && { opacity: 0.45 },
                pressed && { transform: [{ scale: 0.94 }] },
              ]}
            >
              <Ionicons name="send" size={17} color={colors.inkOnLime} />
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const makeStyles = (c: PaletteColors) => ({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.68)',
    justifyContent: 'flex-end' as const,
  },
  backdropDismiss: {
    flex: 1,
  },
  sheet: {
    height: '74%' as const,
    backgroundColor: c.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: spacing.lg,
    gap: spacing.xs,
  },
  header: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing.xs,
    paddingBottom: spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: c.surfaceBorder,
  },
  headerLeft: {
    flex: 1,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing.xs,
  },
  title: {
    color: c.textPrimary,
    fontSize: 15,
    fontWeight: '900' as const,
  },
  subtitle: {
    color: c.textMuted,
    fontSize: 11,
    fontWeight: '700' as const,
  },
  giftPill: {
    backgroundColor: c.primarySoft,
    borderWidth: 1,
    borderColor: c.neonLime,
    borderRadius: radius.full,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  giftPillText: {
    color: c.neonLime,
    fontSize: 12,
    fontWeight: '900' as const,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: c.surface2,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  messagesScroll: {
    flex: 1,
  },
  messagesContent: {
    gap: spacing.xs,
    paddingVertical: spacing.sm,
  },
  emptyText: {
    color: c.textMuted,
    fontSize: 13,
    textAlign: 'center' as const,
    marginTop: spacing.xl,
  },
  msgRow: {
    flexDirection: 'row' as const,
    alignItems: 'flex-end' as const,
    gap: 6,
  },
  msgRowMine: {
    justifyContent: 'flex-end' as const,
  },
  msgGiftWrap: {
    justifyContent: 'center' as const,
  },
  bubble: {
    maxWidth: '78%' as const,
    backgroundColor: c.surface2,
    borderRadius: radius.md,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
  },
  bubbleMine: {
    backgroundColor: c.neonLime,
    borderColor: c.neonLime,
  },
  bubbleGift: {
    maxWidth: '94%' as const,
    backgroundColor: c.primarySoft,
    borderColor: c.neonLime,
    alignItems: 'center' as const,
  },
  bubbleEmoji: {
    backgroundColor: 'transparent',
    borderColor: 'transparent',
    paddingHorizontal: 2,
    paddingVertical: 0,
  },
  author: {
    color: c.electricBlue,
    fontSize: 10,
    fontWeight: '900' as const,
    marginBottom: 1,
  },
  msgBody: {
    color: c.textPrimary,
    fontSize: 13,
    fontWeight: '600' as const,
  },
  msgBodyMine: {
    color: c.inkOnLime,
  },
  msgEmoji: {
    fontSize: 28,
  },
  msgGiftText: {
    color: c.neonLime,
    fontSize: 12,
    fontWeight: '800' as const,
    textAlign: 'center' as const,
  },
  emojiRow: {
    flexDirection: 'row' as const,
    justifyContent: 'space-between' as const,
    gap: 6,
    paddingVertical: 4,
  },
  emojiBtn: {
    flex: 1,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    paddingVertical: 6,
    borderRadius: radius.md,
    backgroundColor: c.surface2,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
  },
  inputRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing.xs,
  },
  input: {
    flex: 1,
    backgroundColor: c.surface2,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: radius.full,
    color: c.textPrimary,
    fontSize: 14,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  sendBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: c.neonLime,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
});
