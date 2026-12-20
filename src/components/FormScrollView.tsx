import { createContext, useRef } from 'react';
import { Platform, ScrollView, type ScrollViewProps, type ViewInstance, type ScrollViewInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { layout, spacing } from '@/theme';

export const FocusedField = createContext<(field: ViewInstance | null) => void>(() => {});

export function FormScrollView({ children, contentContainerStyle }: ScrollViewProps) {
  const height = useRef(0);
  const scroll = useRef<ScrollViewInstance>(null);
  const active = useRef<ViewInstance | null>(null);
  const offset = useRef(0);

  // Android scrolls just the input into view. Include its hint or error too.
  const reveal = () => {
    const viewport = scroll.current;
    const field = active.current;
    const content = viewport?.getInnerViewRef();
    if (!viewport || !field || !content) return;
    field.measureLayout(content, (_, y, __, fieldHeight) => {
      const target = y + fieldHeight + spacing.sm - height.current;
      if (active.current === field && target > offset.current && fieldHeight < height.current) {
        viewport.scrollTo({ y: target });
      }
    });
  };

  if (Platform.OS !== 'android') {
    return (
      <ScrollView
        contentContainerStyle={contentContainerStyle}
        contentInsetAdjustmentBehavior="automatic"
        automaticallyAdjustKeyboardInsets
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
    );
  }

  return (
    <SafeAreaView edges={['bottom']} style={layout.fill}>
      <ScrollView
        ref={scroll}
        contentContainerStyle={contentContainerStyle}
        onScroll={(event) => { offset.current = event.nativeEvent.contentOffset.y; }}
        onLayout={({ nativeEvent }) => { height.current = nativeEvent.layout.height; requestAnimationFrame(reveal); }}
        onContentSizeChange={reveal}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled">
        <FocusedField.Provider value={(field) => {
          active.current = field;
          if (field) requestAnimationFrame(reveal);
        }}>
          {children}
        </FocusedField.Provider>
      </ScrollView>
    </SafeAreaView>
  );
}
