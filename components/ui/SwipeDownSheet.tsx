/**
 * SwipeDownSheet
 *
 * Native bottom sheet powered by `@expo/ui`:
 * - iOS 26+: Real Apple Liquid Glass SwiftUI `.sheet` with native drag indicator,
 *   concentric corners, and rubber-band swipe-down dismissal.
 * - Android: Material 3 Jetpack Compose `ModalBottomSheet`.
 * - Web: `BottomSheetDialog`.
 *
 * Supports both fixed-fraction detents (`heightRatio`) for scrollable sheets
 * and automatic content-sizing (`fitToContents`).
 */
import React, { useMemo } from "react";
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { BottomSheet, RNHostView } from "@expo/ui";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { colors } from "@/constants";

export interface SwipeDownSheetProps {
  visible: boolean;
  onClose: () => void;
  children: React.ReactNode;
  containerStyle?: StyleProp<ViewStyle>;
  /** Height as a fraction of screen (0-1). Ignored when `fitToContents` is true. */
  heightRatio?: number;
  /** Auto-size the sheet to fit its content height. */
  fitToContents?: boolean;
  /** Show the native grabber handle at the top of the sheet. Default true. */
  showDragIndicator?: boolean;
  /** Optional dark frosted surface tint for iOS sheets with dense forms over bright content. */
  surfaceTint?: string;
}

export default function SwipeDownSheet({
  visible,
  onClose,
  children,
  containerStyle,
  heightRatio,
  fitToContents = false,
  showDragIndicator = true,
  surfaceTint,
}: SwipeDownSheetProps) {
  const insets = useSafeAreaInsets();
  const useFit = fitToContents || heightRatio === undefined;
  const flatStyle = useMemo(() => StyleSheet.flatten(containerStyle) || {}, [containerStyle]);

  const iosModifiers = useMemo(() => {
    if (Platform.OS !== "ios") return undefined;
    // Load SwiftUI modifiers only on iOS so Web/SSR and Android exports never evaluate @expo/ui/swift-ui.
    const { preferredColorScheme } =
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      require("@expo/ui/swift-ui/modifiers") as typeof import("@expo/ui/swift-ui/modifiers");
    return [preferredColorScheme("dark")];
  }, []);

  const snapPoints = useMemo(
    () =>
      !useFit && typeof heightRatio === "number"
        ? [{ fraction: Math.min(0.98, Math.max(0.25, heightRatio)) }]
        : undefined,
    [useFit, heightRatio]
  );

  const padLeft = typeof flatStyle.paddingHorizontal === "number"
    ? flatStyle.paddingHorizontal
    : typeof flatStyle.paddingLeft === "number"
    ? flatStyle.paddingLeft
    : 20;
  const padRight = typeof flatStyle.paddingHorizontal === "number"
    ? flatStyle.paddingHorizontal
    : typeof flatStyle.paddingRight === "number"
    ? flatStyle.paddingRight
    : 20;
  const requestedTop = typeof flatStyle.paddingTop === "number" ? flatStyle.paddingTop : undefined;
  const minTopPad = showDragIndicator ? (Platform.OS === "ios" ? 30 : 14) : 14;
  const padTop = requestedTop !== undefined ? Math.max(minTopPad, requestedTop) : minTopPad;
  const padBottom = typeof flatStyle.paddingBottom === "number"
    ? flatStyle.paddingBottom
    : Platform.OS === "ios"
    ? 14
    : Math.max(insets.bottom + 14, 22);

  const androidBg =
    typeof flatStyle.backgroundColor === "string"
      ? flatStyle.backgroundColor
      : colors.surface;

  const innerPaddingStyle: ViewStyle = {
    paddingTop: padTop,
    paddingBottom: padBottom,
    paddingLeft: padLeft,
    paddingRight: padRight,
  };

  return (
    <BottomSheet
      isPresented={visible}
      onDismiss={onClose}
      showDragIndicator={showDragIndicator}
      snapPoints={snapPoints}
      contentPadding={{ top: 0, bottom: 0, left: 0, right: 0 }}
      // Leave containerColor undefined on iOS unless surfaceTint is supplied for dense forms
      // (`presentationBackground` paints the grabber and bottom home-indicator safe area edge-to-edge).
      containerColor={Platform.OS === "ios" ? surfaceTint : androidBg}
      scrimColor={Platform.OS === "android" ? "rgba(0, 0, 0, 0.62)" : undefined}
      modifiers={iosModifiers}
    >
      <RNHostView matchContents={useFit ? { vertical: true } : false}>
        <View style={[useFit ? styles.fitInner : styles.flexInner, innerPaddingStyle]}>
          {children}
        </View>
      </RNHostView>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  fitInner: {
    width: "100%",
    paddingBottom: 10,
  },
  flexInner: {
    flex: 1,
    width: "100%",
  },
});
