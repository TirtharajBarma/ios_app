import React, { memo, useCallback, useEffect, useState } from 'react';
import {
  LayoutChangeEvent,
  Platform,
  Pressable,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from 'react-native';
import { BlurView } from 'expo-blur';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import AppText from './AppText';

export interface LiquidGlassSegmentedControlProps<T extends string = string> {
  /** Array of segment values (e.g. ['1W', '1M', '6M', '1Y', 'ALL']) */
  values: T[];
  /** Optional custom labels dictionary if labels differ from values */
  labels?: Partial<Record<T, string>>;
  /** Currently selected value */
  selectedValue: T;
  /** Callback fired when a segment is selected */
  onValueChange: (value: T) => void;
  /** Optional outer container style overrides */
  style?: StyleProp<ViewStyle>;
  /** Compact inline mode for card/modal headers */
  compact?: boolean;
  /** Accent tint color for the active indicator (defaults to Cashveil brand peach #FF9D66) */
  tintColor?: string;
  /** Background glow color for the active indicator (Android/Web fallback) */
  indicatorGlowColor?: string;
}

/**
 * LiquidGlassSegmentedControl
 *
 * - On iOS: Real Apple SwiftUI `Picker` with `pickerStyle('segmented')`, giving iOS 26
 *   native Liquid Glass sliding pill refraction, drag-scrubbing, and system haptics.
 * - On Android / Web: Frosted `BlurView` + Reanimated 120fps spring sliding indicator.
 */
export const LiquidGlassSegmentedControl = <T extends string = string>({
  values,
  labels,
  selectedValue,
  onValueChange,
  style,
  compact = false,
  tintColor = '#FF9D66',
  indicatorGlowColor = 'rgba(255, 157, 102, 0.18)',
}: LiquidGlassSegmentedControlProps<T>) => {
  const [containerWidth, setContainerWidth] = useState<number>(0);
  const selectedIndex = Math.max(0, values.indexOf(selectedValue));

  const padding = compact ? 3 : 4;
  const availableWidth = containerWidth > 0 ? containerWidth - padding * 2 : 0;
  const segmentWidth = values.length > 0 && availableWidth > 0 ? availableWidth / values.length : 0;

  const indicatorX = useSharedValue<number>(selectedIndex * segmentWidth);

  useEffect(() => {
    if (segmentWidth > 0) {
      indicatorX.value = withSpring(selectedIndex * segmentWidth, {
        damping: 25,
        stiffness: 280,
        mass: 0.7,
      });
    }
  }, [selectedIndex, segmentWidth, indicatorX]);

  const handleContainerLayout = useCallback(
    (e: LayoutChangeEvent) => {
      const w = Math.round(e.nativeEvent.layout.width);
      if (w > 0 && w !== containerWidth) {
        setContainerWidth(w);
      }
    },
    [containerWidth]
  );

  const animatedIndicatorStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: indicatorX.value }],
    width: segmentWidth,
    opacity: segmentWidth > 0 ? 1 : 0,
  }));

  const handlePress = useCallback(
    (val: T) => {
      if (val !== selectedValue) {
        Haptics.selectionAsync().catch(() => {});
        onValueChange(val);
      }
    },
    [selectedValue, onValueChange]
  );

  if (Platform.OS === 'ios') {
    // Load @expo/ui/swift-ui lazily on iOS so Web/SSR exports do not invoke requireNativeViewManager.
    const { Host, Picker, Text: SuiText } =
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      require('@expo/ui/swift-ui') as typeof import('@expo/ui/swift-ui');
    const { controlSize, fixedSize, pickerStyle, tag } =
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      require('@expo/ui/swift-ui/modifiers') as typeof import('@expo/ui/swift-ui/modifiers');
    const picker = (
      <Picker
        selection={selectedValue}
        onSelectionChange={(val) => {
          const next = String(val) as T;
          if (next !== selectedValue && values.includes(next)) {
            Haptics.selectionAsync().catch(() => {});
            onValueChange(next);
          }
        }}
        modifiers={
          compact ? [pickerStyle('segmented'), controlSize('small')] : [pickerStyle('segmented')]
        }
      >
        {values.map((val) => (
          <SuiText
            key={val}
            modifiers={[tag(val), fixedSize({ horizontal: true, vertical: true })]}
          >
            {labels?.[val] ?? val}
          </SuiText>
        ))}
      </Picker>
    );

    if (compact) {
      return (
        <View style={[{ height: 30, justifyContent: 'center', alignItems: 'center', flexShrink: 0 }, style]}>
          <Host
            matchContents={true}
            alignment="center"
            ignoreSafeArea="all"
            colorScheme="dark"
            seedColor={tintColor}
            style={{ height: 30 }}
          >
            {picker}
          </Host>
        </View>
      );
    }

    return (
      <View style={style}>
        <Host
          matchContents={{ vertical: true }}
          alignment="center"
          ignoreSafeArea="all"
          colorScheme="dark"
          seedColor={tintColor}
          style={{ width: '100%' }}
        >
          {picker}
        </Host>
      </View>
    );
  }

  return (
    <View
      style={[styles.outerWrapper, compact && styles.outerWrapperCompact, style]}
      onLayout={handleContainerLayout}
    >
      <BlurView
        tint="systemMaterialDark"
        intensity={85}
        style={StyleSheet.absoluteFill}
      />

      <View style={styles.specularOverlay} pointerEvents="none" />

      {segmentWidth > 0 && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.indicator,
            compact && styles.indicatorCompact,
            {
              backgroundColor: indicatorGlowColor,
              borderColor: 'rgba(255, 157, 102, 0.38)',
            },
            animatedIndicatorStyle,
          ]}
        />
      )}

      <View style={[styles.segmentsRow, !compact && { width: '100%' }]}>
        {values.map((val) => {
          const isSelected = val === selectedValue;
          const displayLabel = labels?.[val] ?? val;

          return (
            <Pressable
              key={val}
              style={[styles.segmentButton, compact && styles.segmentButtonCompact]}
              onPress={() => handlePress(val)}
              android_ripple={{
                color: 'rgba(255, 157, 102, 0.12)',
                borderless: false,
              }}
              accessibilityRole="tab"
              accessibilityState={{ selected: isSelected }}
            >
              <AppText
                style={[
                  styles.segmentText,
                  compact && styles.segmentTextCompact,
                  isSelected && {
                    color: tintColor,
                    fontWeight: '800',
                  },
                ]}
                numberOfLines={1}
              >
                {displayLabel}
              </AppText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  outerWrapper: {
    borderRadius: 14,
    overflow: 'hidden',
    padding: 4,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    backgroundColor: Platform.select({
      android: '#14161E',
      default: 'rgba(18, 20, 26, 0.85)',
    }),
    position: 'relative',
    justifyContent: 'center',
  },
  outerWrapperCompact: {
    borderRadius: 11,
    padding: 3,
  },
  specularOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(255, 255, 255, 0.02)',
  },
  indicator: {
    position: 'absolute',
    top: 4,
    bottom: 4,
    left: 4,
    borderRadius: 10,
    borderWidth: 1,
    shadowColor: '#FF9D66',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 6,
    elevation: 2,
  },
  indicatorCompact: {
    top: 3,
    bottom: 3,
    left: 3,
    borderRadius: 8,
  },
  segmentsRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  segmentButton: {
    flex: 1,
    paddingVertical: 7,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1,
  },
  segmentButtonCompact: {
    paddingVertical: 5,
    paddingHorizontal: 10,
    minWidth: 56,
  },
  segmentText: {
    color: '#8E919D',
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.4,
  },
  segmentTextCompact: {
    fontSize: 11,
  },
});

export default memo(LiquidGlassSegmentedControl) as typeof LiquidGlassSegmentedControl;
