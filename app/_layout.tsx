import "../global.css";
import { Stack, useRouter } from "expo-router";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { useEffect, useState, useRef } from "react";
import { AppState, View, StyleSheet, TouchableOpacity, Platform } from "react-native";
import { Lock } from "lucide-react-native";
import * as LocalAuthentication from "expo-local-authentication";

import { initDatabase } from "@/database/database";
import { initAuditLogs, installConsoleCapture, logAction, logWarn, logInfo, logException } from "@/utils/auditLog";
import { requestNotificationPermissions, rescheduleAllAppNotifications } from "@/utils/notifications";
import AsyncStorage from "@/utils/storage";
import { useSettingsStore } from "@/store/useSettingsStore";
import { useExpenseStore, monthKeyOf } from "@/store/useExpenseStore";
import { drainPendingQuickAdds, syncShortcutsParameters } from "@/services/expense/quickAddNative";
import { syncGmailTransactions } from "@/services/expense/gmailSyncService";
import { checkAndAutoApplyUpdates } from "@/services/updates/updateManager";
import { colors, radius } from "@/constants";
import { AppText } from "@/components/ui";
import { authState } from "@/utils/auth";

/**
 * Reconciles expenses the iOS App Intent saved while the app was terminated.
 *
 * The intent writes the persisted state itself, then leaves a durable outbox
 * entry. Draining it here re-reads the ledger from disk and replays anything
 * that went missing, so a save the user already saw confirmed in Shortcuts can
 * never be dropped by a stale in-memory snapshot.
 */
function drainQuickAdds() {
  drainPendingQuickAdds().catch(() => {});
  syncShortcutsParameters().catch(() => {});
}

export default function RootLayout() {
  const router = useRouter();
  const { loadSettings } = useSettingsStore();
  const [isLocked, setIsLocked] = useState(false);
  // Hides the screen while the app is inactive/in the background so the app-switcher snapshot shows no financial data
  const [isObscured, setIsObscured] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const [biometricLabel, setBiometricLabel] = useState("Unlock");
  const appState = useRef(AppState.currentState);

  // Initial setup: load db and lock the app on start if faceId is enabled in storage
  useEffect(() => {
    async function initialize() {
      let isBiometricProtected = false;
      try {
        // Read lock preference BEFORE any database, network, or UI operations
        let settingsStr = await AsyncStorage.getItem("@expense_settings_v3");
        if (!settingsStr) {
          settingsStr = await AsyncStorage.getItem("@legacy_settings_v3");
        }
        if (settingsStr) {
          try {
            const parsed = JSON.parse(settingsStr);
            if (parsed.faceIdEnabled) {
              isBiometricProtected = true;
              setIsLocked(true);
              setTimeout(() => authenticate(), 150);
            }
          } catch {}
        }

        logInfo("app", "App launch started");
        installConsoleCapture();

        // Load critical essentials concurrently (eliminates cold start waterfall)
        await Promise.all([
          loadSettings().catch((e) => console.warn("Startup: loadSettings error:", e)),
          initDatabase().catch((e) => console.warn("Startup: initDatabase error:", e)),
        ]);

        // Unblock UI immediately so the user doesn't wait on background tasks
        setIsReady(true);

        // Best-effort, non-blocking background initialization tasks
        initAuditLogs().catch(() => {});
        requestNotificationPermissions().catch(() => {});

        logInfo("app", "App initialized successfully", {
          hasBiometrics: useSettingsStore.getState().faceIdEnabled,
        });

        // A cold start after an App Intent run has no AppState transition, so
        // drain the native outbox here too.
        drainQuickAdds();
        syncGmailTransactions().catch(() => {});

        // Non-blocking background check for OTA updates and 2-day auto-apply
        checkAndAutoApplyUpdates().catch(() => {});
        rescheduleAllAppNotifications().catch(() => {});
      } catch (e) {
        logException("app", "Startup initialization failed", e);
        console.warn("Startup initialization failed:", e);
        if (isBiometricProtected) {
          setIsLocked(true); // Fail closed
        }
      }
      setIsReady(true);
    }
    initialize();
  }, [router, loadSettings]);

  const authenticate = async () => {
    try {
      const hasHW = await LocalAuthentication.hasHardwareAsync();
      const enrolled = await LocalAuthentication.isEnrolledAsync();
      if (hasHW && enrolled) {
        const types = await LocalAuthentication.supportedAuthenticationTypesAsync();
        const hasFaceId = types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION);
        setBiometricLabel(hasFaceId ? "Unlock with Face ID" : "Unlock with Fingerprint");
      } else {
        setBiometricLabel("Unlock with Passcode");
      }

      authState.isAuthenticating = true;
      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: "Unlock Cashveil",
        fallbackLabel: "Use Passcode",
        disableDeviceFallback: false,
      });

      if (result.success) {
        setIsLocked(false);
        logAction("security", "App unlocked via biometrics");
      } else {
        // Fail closed
        setIsLocked(true);
        logWarn("security", "Biometric unlock cancelled or failed");
      }
    } catch (e) {
      logException("security", "Biometric authentication error", e);
      console.warn("Auth failed:", e);
      // Fail closed: never unlock the app on error
      setIsLocked(true);
    } finally {
      // Clear flag after small delay to let AppState state transitions settle
      setTimeout(() => {
        authState.isAuthenticating = false;
      }, 800);
    }
  };

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (nextAppState) => {
      if (useSettingsStore.getState().faceIdEnabled) {
        setIsObscured(nextAppState !== "active");
      }
      if (
        appState.current === "background" &&
        nextAppState === "active"
      ) {
        if (authState.isAuthenticating) {
          // Bypassing AppState change because it was triggered by the biometric modal dismissing itself!
          appState.current = nextAppState;
          return;
        }

        const faceId = useSettingsStore.getState().faceIdEnabled;
        if (faceId) {
          setIsLocked(true);
          logAction("security", "App locked on resume");
          authenticate();
        }

        drainQuickAdds();
        syncGmailTransactions().catch(() => {});
        if (!useExpenseStore.getState().selectedMonth) {
          useExpenseStore.getState().setSelectedMonth(monthKeyOf());
        }
        useExpenseStore.getState().refreshCardCycles();
        rescheduleAllAppNotifications().catch(() => {});
      }
      appState.current = nextAppState;
    });

    return () => {
      subscription.remove();
    };
  }, []);

  if (!isReady) {
    return <View style={{ flex: 1, backgroundColor: "#111113" }} />;
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <KeyboardProvider>
        <Stack
          screenOptions={{
          headerShown: false,
          animation: "default",
          gestureEnabled: true,
          fullScreenGestureEnabled: Platform.OS === "ios",
          gestureDirection: "horizontal",
        }}
        >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen
          name="quick-add-expense"
          options={{
            presentation: "formSheet",
            sheetAllowedDetents: [0.88, 1.0],
            sheetGrabberVisible: true,
            sheetCornerRadius: 28,
            sheetExpandsWhenScrolledToEdge: true,
            headerShown: false,
            animation: "slide_from_bottom",
          }}
        />
        <Stack.Screen
          name="add/search"
          options={{
            presentation: "formSheet",
            sheetAllowedDetents: [0.92, 1.0],
            sheetGrabberVisible: true,
            sheetCornerRadius: 28,
            sheetExpandsWhenScrolledToEdge: true,
            headerShown: false,
            animation: "slide_from_bottom",
          }}
        />
        <Stack.Screen
          name="add/paid"
          options={{
            headerShown: false,
            animation: "default",
            gestureEnabled: true,
            fullScreenGestureEnabled: true,
          }}
        />
        <Stack.Screen
          name="subscription/[id]"
          options={{
            headerShown: false,
            animation: "default",
            gestureEnabled: true,
            fullScreenGestureEnabled: true,
          }}
        />
        <Stack.Screen
          name="subscriptions"
          options={{
            headerShown: false,
            animation: "default",
            gestureEnabled: true,
            fullScreenGestureEnabled: true,
          }}
        />
        <Stack.Screen
          name="settings"
          options={{
            headerShown: false,
            animation: "default",
            gestureEnabled: true,
            fullScreenGestureEnabled: true,
          }}
        />
        <Stack.Screen
          name="folder/[id]"
          options={{
            headerShown: false,
            animation: "default",
            gestureEnabled: true,
            fullScreenGestureEnabled: true,
          }}
        />
        <Stack.Screen
          name="receivables/index"
          options={{
            headerShown: false,
            animation: "default",
            gestureEnabled: true,
            fullScreenGestureEnabled: true,
          }}
        />
        <Stack.Screen
          name="account/[id]"
          options={{
            headerShown: false,
            animation: "default",
            gestureEnabled: true,
            fullScreenGestureEnabled: true,
          }}
        />
        <Stack.Screen
          name="transaction/[id]"
          options={{
            headerShown: false,
            animation: "default",
            gestureEnabled: true,
            fullScreenGestureEnabled: true,
          }}
        />
        </Stack>
      </KeyboardProvider>

      {isObscured && !isLocked && <View pointerEvents="none" style={styles.privacyCover} />}

      {isLocked && (
        <View style={styles.lockOverlay}>
          <View style={styles.lockContent}>
            <View style={styles.lockIconBox}>
              <Lock size={32} color={colors.accent} />
            </View>
            <AppText variant="title3" weight="800" color={colors.white} style={styles.lockTitle}>
              App Locked
            </AppText>
            <AppText variant="body" color={colors.textMuted} style={styles.lockSubtitle}>
              Authentication is required to view your subscription details.
            </AppText>
            <TouchableOpacity
              onPress={authenticate}
              style={styles.unlockBtn}
              activeOpacity={0.85}
              accessibilityLabel="Unlock app with biometrics"
              accessibilityRole="button"
              accessibilityHint="Authenticates using Face ID or fingerprint"
            >
              <AppText variant="body" weight="700" color={colors.black}>
                {biometricLabel}
              </AppText>
            </TouchableOpacity>
          </View>
        </View>
      )}
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  privacyCover: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "#111113",
    zIndex: 99998,
  },
  lockOverlay: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "#111113",
    zIndex: 99999,
    alignItems: "center",
    justifyContent: "center",
  },
  lockContent: {
    alignItems: "center",
    paddingHorizontal: 40,
    width: "100%",
  },
  lockIconBox: {
    width: 72,
    height: 72,
    borderRadius: 24,
    backgroundColor: "rgba(255, 96, 48, 0.15)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 24,
  },
  lockTitle: {
    textAlign: "center",
    marginBottom: 8,
  },
  lockSubtitle: {
    textAlign: "center",
    lineHeight: 22,
    marginBottom: 36,
  },
  unlockBtn: {
    backgroundColor: colors.accent,
    paddingHorizontal: 32,
    paddingVertical: 14,
    borderRadius: radius[16],
    shadowColor: colors.accent,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 4,
  },
});
