import { Image } from 'expo-image';
import { useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppSymbol } from '@/components/AppSymbol';
import { Button } from '@/components/Button';
import { layout, radius, spacing, type, useColors } from '@/theme';

type Props = { image: { uri: string; width: number; height: number }; mode?: 'inline' | 'column' | 'standalone' };

export function ReceiptPhoto({ image, mode = 'inline' }: Props) {
  const c = useColors();
  const { height } = useWindowDimensions();
  const [expanded, setExpanded] = useState(false);
  const [focused, setFocused] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  const [failed, setFailed] = useState(false);
  const close = () => {
    setExpanded(false);
    setZoomed(false);
  };

  if (failed) {
    return (
      <Text accessibilityRole="alert" style={[type.body, styles.error, { color: c.textSecondary, backgroundColor: c.surface }]}>
        Photo unavailable. You can still review and edit the details.
      </Text>
    );
  }

  return (
    <>
      <Pressable
        accessibilityLabel="View full receipt photo"
        accessibilityRole="button"
        onPress={() => setExpanded(true)}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={({ pressed }) => [
          styles.preview,
          mode === 'column' && styles.large,
          mode === 'standalone' && { height: Math.min(400, height * 0.39) },
          { backgroundColor: c.surface, opacity: pressed ? 0.75 : 1 },
          focused && { outlineWidth: 2, outlineColor: c.accent },
        ]}>
        <Image source={image} style={layout.fill} contentFit="contain" onError={() => setFailed(true)} />
        <View style={[styles.expand, { backgroundColor: c.background }]}>
          <AppSymbol
            name={{ ios: 'arrow.up.left.and.arrow.down.right', android: 'fullscreen', web: 'fullscreen' }}
            size={16}
            tintColor={c.text}
          />
        </View>
      </Pressable>
      {expanded && (
        <Modal onRequestClose={close} onAccessibilityEscape={close}>
          <SafeAreaView style={[layout.fill, { backgroundColor: c.background }]}>
            <View style={[layout.toolbar, styles.close]}>
              {Platform.OS === 'android' && (
                <Button
                  title={zoomed ? 'Fit width' : 'Zoom in'}
                  variant="link"
                  icon={{ android: zoomed ? 'zoom_out' : 'zoom_in' }}
                  onPress={() => setZoomed(!zoomed)}
                />
              )}
              <Button variant="link" title="Done" onPress={close} />
            </View>
            <ScrollView
              contentContainerStyle={styles.imageArea}
              maximumZoomScale={4}
              centerContent>
              {zoomed ? (
                <ScrollView horizontal nestedScrollEnabled contentContainerStyle={styles.zoom}>
                  <Image
                    source={image}
                    style={{ width: '100%', aspectRatio: image.width / image.height }}
                    contentFit="contain"
                    accessibilityLabel="Enlarged receipt photo"
                  />
                </ScrollView>
              ) : (
                <Image
                  source={image}
                  style={{ width: '100%', aspectRatio: image.width / image.height }}
                  contentFit="contain"
                  accessibilityLabel="Receipt photo"
                />
              )}
            </ScrollView>
          </SafeAreaView>
        </Modal>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  preview: { height: 168, borderRadius: radius.md, overflow: 'hidden' },
  large: { height: 440, width: '44%' },
  expand: {
    position: 'absolute', right: spacing.compact, bottom: spacing.compact,
    borderRadius: radius.sm, padding: spacing.sm,
  },
  close: { justifyContent: Platform.OS === 'android' ? 'space-between' : 'flex-end', paddingHorizontal: spacing.lg },
  zoom: { width: '200%' },
  error: { textAlign: 'center', padding: spacing.lg, borderRadius: radius.md },
  imageArea: { flexGrow: 1, justifyContent: 'center' },
});
