import React, { memo } from 'react';
import {
  InputAccessoryView,
  Keyboard,
  Platform,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { GlassView, isGlassEffectAPIAvailable } from 'expo-glass-effect';
import * as Haptics from 'expo-haptics';
import AppText from './AppText';

export interface KeyboardDoneToolbarProps {
  /** Must match `inputAccessoryViewID` on numeric TextInputs. */
  nativeID: string;
  /** Button label shown above the iOS keyboard. Default "Done". */
  label?: string;
  /** Optional custom press handler; always dismisses the keyboard. */
  onDone?: () => void;
}

/**
 * KeyboardDoneToolbar
 *
 * iOS-only keyboard accessory bar for `decimal-pad` / `number-pad` inputs
 * (which lack a system Return/Done key). Uses a native Liquid Glass pill
 * on iOS 26+ and a dark frosted BlurView bar on earlier iOS versions.
 */
const KeyboardDoneToolbar: React.FC<KeyboardDoneToolbarProps> = ({
  nativeID,
  label = 'Done',
  onDone,
}) => {
  if (Platform.OS !== 'ios') {
    return null;
  }

  const handlePress = () => {
    Haptics.selectionAsync().catch(() => {});
    Keyboard.dismiss();
    onDone?.();
  };

  const canUseGlass = isGlassEffectAPIAvailable();

  return (
    <InputAccessoryView nativeID={nativeID}>
      <View style={styles.barWrap}>
        {!canUseGlass && (
          <BlurView tint="systemMaterialDark" intensity={75} style={StyleSheet.absoluteFill} />
        )}
        <View style={styles.row}>
          <TouchableOpacity
            onPress={handlePress}
            activeOpacity={0.8}
            hitSlop={{ top: 8, bottom: 8, left: 12, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel={label}
            style={canUseGlass ? styles.doneTouchGlass : styles.doneBtnFallback}
          >
            {canUseGlass ? (
              <GlassView
                style={styles.donePillGlass}
                isInteractive={true}
                glassEffectStyle="regular"
                colorScheme="dark"
                tintColor="rgba(248, 177, 149, 0.24)"
              >
                <AppText style={styles.doneText}>{label}</AppText>
              </GlassView>
            ) : (
              <AppText style={styles.doneText}>{label}</AppText>
            )}
          </TouchableOpacity>
        </View>
      </View>
    </InputAccessoryView>
  );
};

const styles = StyleSheet.create({
  barWrap: {
    width: '100%',
    paddingHorizontal: 14,
    paddingVertical: 7,
    backgroundColor: 'rgba(18, 20, 26, 0.72)',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255, 255, 255, 0.1)',
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  doneTouchGlass: {
    borderRadius: 999,
    overflow: 'hidden',
  },
  donePillGlass: {
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderRadius: 999,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneBtnFallback: {
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: 'rgba(248, 177, 149, 0.18)',
    borderWidth: 1,
    borderColor: 'rgba(248, 177, 149, 0.32)',
  },
  doneText: {
    color: '#F8B195',
    fontSize: 14,
    fontWeight: '600',
  },
});

export default memo(KeyboardDoneToolbar);
