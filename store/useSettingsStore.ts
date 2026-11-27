import { create } from "zustand";
import AsyncStorage from "@/utils/storage";
import type { ShareGroup } from "@/types/shared";
import type { PendingTransaction } from "@/types/expense";
import { comparePendingTransactionsDesc } from "@/utils/financialParser";
import { isSupabaseConfigured, updateMyName } from "@/api/supabase";
import { logAction, logException } from "@/utils/auditLog";

export type AppearanceMode = "system" | "light" | "dark";
export type NotificationTiming = "1day" | "3days" | "1week";

interface SettingsState {
  // Personalization
  userName: string;
  userEmail: string;
  userTagline: string;
  userAvatarId: string;
  setUserName: (name: string) => Promise<void>;
  setUserEmail: (email: string) => Promise<void>;
  setUserTagline: (tagline: string) => Promise<void>;
  setUserAvatarId: (avatarId: string) => Promise<void>;

  // Currency (stored as code: "INR", "USD", etc.)
  currencyCode: string;
  setCurrencyCode: (code: string) => Promise<void>;

  // Appearance (pending)
  appearance: AppearanceMode;
  setAppearance: (mode: AppearanceMode) => Promise<void>;

  // Notifications
  notificationsEnabled: boolean;
  setNotificationsEnabled: (enabled: boolean) => Promise<void>;
  notificationTiming: NotificationTiming;
  setNotificationTiming: (timing: NotificationTiming) => Promise<void>;
  dailyExpenseReminderEnabled: boolean;
  setDailyExpenseReminderEnabled: (enabled: boolean) => Promise<void>;
  afternoonReminderEnabled: boolean;
  setAfternoonReminderEnabled: (enabled: boolean) => Promise<void>;
  afternoonReminderTime: { hour: number; minute: number };
  setAfternoonReminderTime: (time: { hour: number; minute: number }) => Promise<void>;
  nightReminderEnabled: boolean;
  setNightReminderEnabled: (enabled: boolean) => Promise<void>;
  nightReminderTime: { hour: number; minute: number };
  setNightReminderTime: (time: { hour: number; minute: number }) => Promise<void>;
  billDueReminderEnabled: boolean;
  setBillDueReminderEnabled: (enabled: boolean) => Promise<void>;
  subscriptionReminderEnabled: boolean;
  setSubscriptionReminderEnabled: (enabled: boolean) => Promise<void>;

  // Privacy
  faceIdEnabled: boolean;
  setFaceIdEnabled: (enabled: boolean) => Promise<void>;
  analyticsEnabled: boolean;
  setAnalyticsEnabled: (enabled: boolean) => Promise<void>;
  crashReportsEnabled: boolean;
  setCrashReportsEnabled: (enabled: boolean) => Promise<void>;

  /**
   * True once the user has saved the "Add Expense" action as their own tile in
   * the Shortcuts app. The Back Tap picker only lists saved tiles, so the
   * shortcut cannot be assigned to Back Tap until this is done.
   */
  shortcutSaved: boolean;
  setShortcutSaved: (saved: boolean) => Promise<void>;

  // Custom Categories
  customCategories: string[];
  addCustomCategory: (cat: string) => Promise<void>;

  // Shared Groups (supabase) — a user can belong to several at once.
  shareGroups: ShareGroup[];
  setShareGroups: (groups: ShareGroup[]) => Promise<void>;
  /** Back-compat: first group, or null. Callers that need multi-group should read `shareGroups`. */
  shareGroup: ShareGroup | null;
  setShareGroup: (group: ShareGroup | null) => Promise<void>;

  // Auto-Track Transactions (Android SMS & Notification sync)
  autoTrackSmsEnabled: boolean;
  setAutoTrackSmsEnabled: (enabled: boolean) => Promise<void>;
  autoTrackAutoApprove: boolean;
  setAutoTrackAutoApprove: (enabled: boolean) => Promise<void>;
  autoTrackDefaultAccountId: string | null;
  setAutoTrackDefaultAccountId: (id: string | null) => Promise<void>;
  pendingTransactions: PendingTransaction[];
  dismissedPendingIds: string[];
  addPendingTransaction: (tx: PendingTransaction) => Promise<void>;
  updatePendingTransaction: (
    id: string,
    patch: Partial<Pick<PendingTransaction, 'merchant' | 'suggestedCategoryId' | 'suggestedAccountId'>>
  ) => Promise<void>;
  dismissPendingTransaction: (id: string, opts?: { remember?: boolean }) => Promise<void>;
  clearAllPendingTransactions: () => Promise<void>;

  // Reset & Load
  resetSettings: () => Promise<void>;
  loadSettings: () => Promise<void>;
}

const STORAGE_KEY = "@expense_settings_v3";
const LEGACY_STORAGE_KEY_V3 = "@legacy_settings_v3";
const LEGACY_STORAGE_KEY_V2 = "@legacy_settings_v2";

// Serialised so concurrent read-modify-write saves can't clobber each other's keys.
let saveChain: Promise<void> = Promise.resolve();
function save(patch: Record<string, unknown>): Promise<void> {
  saveChain = saveChain.then(async () => {
    try {
      const current = await AsyncStorage.getItem(STORAGE_KEY);
      const parsed = current ? JSON.parse(current) : {};
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ ...parsed, ...patch }));
    } catch (e) {
      console.warn("Failed to save setting:", e);
    }
  });
  return saveChain;
}

/** Best-effort: keep every group's member list showing the latest display name. */
async function saveNameToServer(userName: string) {
  if (!userName.trim() || !isSupabaseConfigured()) return;
  try {
    await updateMyName(userName);
  } catch (e) {
    // Transient (offline) — group members fall back to the stored snapshot
    // and the name is re-sent on joins / app start.
    console.warn("Failed to push display name to groups:", e);
  }
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  userName: "",
  userEmail: "",
  userTagline: "",
  userAvatarId: "avatar_astro",
  currencyCode: "INR",
  appearance: "system",
  notificationsEnabled: true,
  notificationTiming: "1day",
  dailyExpenseReminderEnabled: true,
  afternoonReminderEnabled: true,
  afternoonReminderTime: { hour: 14, minute: 0 },
  nightReminderEnabled: true,
  nightReminderTime: { hour: 21, minute: 30 },
  billDueReminderEnabled: true,
  subscriptionReminderEnabled: true,
  faceIdEnabled: false,
  analyticsEnabled: false,
  crashReportsEnabled: true,
  shortcutSaved: false,
  customCategories: [],
  shareGroups: [],
  shareGroup: null,

  autoTrackSmsEnabled: false,
  autoTrackAutoApprove: false,
  autoTrackDefaultAccountId: null,
  pendingTransactions: [],
  dismissedPendingIds: [],

  setUserName: async (userName) => { set({ userName }); await save({ userName }); await saveNameToServer(userName); if (userName) logAction('settings', 'Display name updated'); },
  setUserEmail: async (userEmail) => { set({ userEmail }); await save({ userEmail }); if (userEmail) logAction('settings', 'Profile email updated'); },
  setUserTagline: async (userTagline) => { set({ userTagline }); await save({ userTagline }); },
  setUserAvatarId: async (userAvatarId) => { set({ userAvatarId }); await save({ userAvatarId }); logAction('settings', 'Profile avatar updated', { userAvatarId }); },
  setCurrencyCode: async (currencyCode) => { set({ currencyCode }); await save({ currencyCode }); logAction('settings', `Display currency changed to ${currencyCode}`, { currencyCode }); },
  setAppearance: async (appearance) => { set({ appearance }); await save({ appearance }); logAction('settings', `Appearance changed to ${appearance}`, { appearance }); },
  setNotificationsEnabled: async (notificationsEnabled) => { set({ notificationsEnabled }); await save({ notificationsEnabled }); logAction('settings', `Notifications ${notificationsEnabled ? 'enabled' : 'disabled'}`); },
  setNotificationTiming: async (notificationTiming) => { set({ notificationTiming }); await save({ notificationTiming }); logAction('settings', `Notification timing set to ${notificationTiming}`, { notificationTiming }); },
  setDailyExpenseReminderEnabled: async (dailyExpenseReminderEnabled) => { set({ dailyExpenseReminderEnabled }); await save({ dailyExpenseReminderEnabled }); },
  setAfternoonReminderEnabled: async (afternoonReminderEnabled) => { set({ afternoonReminderEnabled }); await save({ afternoonReminderEnabled }); },
  setAfternoonReminderTime: async (afternoonReminderTime) => { set({ afternoonReminderTime }); await save({ afternoonReminderTime }); },
  setNightReminderEnabled: async (nightReminderEnabled) => { set({ nightReminderEnabled }); await save({ nightReminderEnabled }); },
  setNightReminderTime: async (nightReminderTime) => { set({ nightReminderTime }); await save({ nightReminderTime }); },
  setBillDueReminderEnabled: async (billDueReminderEnabled) => { set({ billDueReminderEnabled }); await save({ billDueReminderEnabled }); },
  setSubscriptionReminderEnabled: async (subscriptionReminderEnabled) => { set({ subscriptionReminderEnabled }); await save({ subscriptionReminderEnabled }); },
  setFaceIdEnabled: async (faceIdEnabled) => { set({ faceIdEnabled }); await save({ faceIdEnabled }); logAction('security', `Face ID lock ${faceIdEnabled ? 'enabled' : 'disabled'}`); },
  setAnalyticsEnabled: async (analyticsEnabled) => { set({ analyticsEnabled }); await save({ analyticsEnabled }); logAction('settings', `Analytics ${analyticsEnabled ? 'enabled' : 'disabled'}`); },
  setShortcutSaved: async (shortcutSaved) => { set({ shortcutSaved }); await save({ shortcutSaved }); },
  setCrashReportsEnabled: async (crashReportsEnabled) => { set({ crashReportsEnabled }); await save({ crashReportsEnabled }); logAction('settings', `Crash reports ${crashReportsEnabled ? 'enabled' : 'disabled'}`); },

  setAutoTrackSmsEnabled: async (autoTrackSmsEnabled) => {
    set({ autoTrackSmsEnabled });
    await save({ autoTrackSmsEnabled });
    logAction('settings', `Auto-track transactions ${autoTrackSmsEnabled ? 'enabled' : 'disabled'}`);
  },
  setAutoTrackAutoApprove: async (autoTrackAutoApprove) => {
    set({ autoTrackAutoApprove });
    await save({ autoTrackAutoApprove });
  },
  setAutoTrackDefaultAccountId: async (autoTrackDefaultAccountId) => {
    set({ autoTrackDefaultAccountId });
    await save({ autoTrackDefaultAccountId });
  },
  addPendingTransaction: async (tx) => {
    const current = get().pendingTransactions || [];
    const dismissed = get().dismissedPendingIds || [];
    if (dismissed.includes(tx.id)) {
      return;
    }
    const existingIndex = current.findIndex((item) => item.id === tx.id);
    if (existingIndex >= 0) {
      const updated = [...current];
      updated[existingIndex] = tx;
      updated.sort(comparePendingTransactionsDesc);
      set({ pendingTransactions: updated });
      await save({ pendingTransactions: updated });
      return;
    }
    // Only filter out immediate duplicate broadcasts (e.g. identical SMS duplicates)
    // Never drop distinct emails or transactions with different merchants
    const isNearDuplicate =
      tx.source !== 'email' &&
      current.some(
        (item) =>
          item.amount === tx.amount &&
          item.type === tx.type &&
          (item.merchant || '').toLowerCase() === (tx.merchant || '').toLowerCase() &&
          Math.abs(item.timestamp - tx.timestamp) < 60000
      );
    if (isNearDuplicate) return;
    const updated = [tx, ...current].sort(comparePendingTransactionsDesc);
    set({ pendingTransactions: updated });
    await save({ pendingTransactions: updated });
    logAction('transaction', 'Added pending auto-tracked transaction', { id: tx.id, amount: tx.amount });
  },
  updatePendingTransaction: async (id, patch) => {
    const current = get().pendingTransactions || [];
    const idx = current.findIndex((item) => item.id === id);
    if (idx < 0) return;
    const updated = [...current];
    updated[idx] = { ...updated[idx], ...patch };
    set({ pendingTransactions: updated });
    await save({ pendingTransactions: updated });
  },
  dismissPendingTransaction: async (id, opts) => {
    const current = get().pendingTransactions || [];
    const updated = current.filter((item) => item.id !== id);
    const shouldRemember = opts?.remember !== false;
    if (!shouldRemember) {
      set({ pendingTransactions: updated });
      await save({ pendingTransactions: updated });
      return;
    }
    const existingDismissed = get().dismissedPendingIds || [];
    const nextDismissed = existingDismissed.includes(id)
      ? existingDismissed
      : [...existingDismissed, id].slice(-500);
    set({ pendingTransactions: updated, dismissedPendingIds: nextDismissed });
    await save({ pendingTransactions: updated, dismissedPendingIds: nextDismissed });
  },
  clearAllPendingTransactions: async () => {
    set({ pendingTransactions: [] });
    await save({ pendingTransactions: [] });
  },

  addCustomCategory: async (category) => {
    const trimmed = category.trim();
    if (!trimmed) return;
    const current = get().customCategories || [];
    const alreadyExists = current.some((c) => c.toLowerCase() === trimmed.toLowerCase());
    if (alreadyExists) return;
    const updated = [...current, trimmed];
    set({ customCategories: updated });
    await save({ customCategories: updated });
    logAction('category', `Added custom category: ${trimmed}`);
  },

  setShareGroups: async (groups) => {
    const shareGroups = groups ?? [];
    set({ shareGroups, shareGroup: shareGroups[0] ?? null });
    await save({ shareGroups });
  },

  setShareGroup: async (group) => {
    const shareGroups = group ? [group] : [];
    set({ shareGroups, shareGroup: group });
    await save({ shareGroups });
    if (group) logAction('sync', `Joined share group: ${group.name}`, { id: group.id });
  },

  resetSettings: async () => {
    const cleanSettings = {
      userName: "",
      userEmail: "",
      userTagline: "",
      userAvatarId: "avatar_astro",
      currencyCode: "INR",
      appearance: "system" as AppearanceMode,
      notificationsEnabled: true,
      notificationTiming: "1day" as NotificationTiming,
      dailyExpenseReminderEnabled: true,
      afternoonReminderEnabled: true,
      afternoonReminderTime: { hour: 14, minute: 0 },
      nightReminderEnabled: true,
      nightReminderTime: { hour: 21, minute: 30 },
      billDueReminderEnabled: true,
      subscriptionReminderEnabled: true,
      faceIdEnabled: false,
      analyticsEnabled: false,
      crashReportsEnabled: true,
      customCategories: [],
      shareGroups: [],
      shareGroup: null,
      shortcutSaved: false,
      autoTrackSmsEnabled: false,
      autoTrackAutoApprove: false,
      autoTrackDefaultAccountId: null as string | null,
      pendingTransactions: [] as PendingTransaction[],
      dismissedPendingIds: [] as string[],
    };
    set(cleanSettings);
    await AsyncStorage.removeItem(STORAGE_KEY);
    await AsyncStorage.removeItem(LEGACY_STORAGE_KEY_V3);
    await AsyncStorage.removeItem(LEGACY_STORAGE_KEY_V2);
    await save(cleanSettings);
    logAction('security', 'Settings were reset to factory defaults');
  },

  loadSettings: async () => {
    try {
      let stored = await AsyncStorage.getItem(STORAGE_KEY);
      if (!stored) {
        stored = await AsyncStorage.getItem(LEGACY_STORAGE_KEY_V3);
      }
      if (stored) {
        const p = JSON.parse(stored);
        const shareGroups = Array.isArray(p.shareGroups)
          ? p.shareGroups
          : p.shareGroup
            ? [p.shareGroup] // v2 single-group → v3 array migration
            : [];
        set({
          userName: p.userName ?? "",
          userEmail: p.userEmail ?? "",
          userTagline: p.userTagline ?? "",
          userAvatarId: p.userAvatarId ?? "avatar_astro",
          currencyCode: p.currencyCode ?? "INR",
          appearance: p.appearance ?? "system",
          notificationsEnabled: p.notificationsEnabled ?? true,
          notificationTiming: p.notificationTiming ?? "1day",
          dailyExpenseReminderEnabled: p.dailyExpenseReminderEnabled ?? true,
          afternoonReminderEnabled: p.afternoonReminderEnabled ?? true,
          afternoonReminderTime: p.afternoonReminderTime ?? { hour: 14, minute: 0 },
          nightReminderEnabled: p.nightReminderEnabled ?? true,
          nightReminderTime: p.nightReminderTime ?? { hour: 21, minute: 30 },
          billDueReminderEnabled: p.billDueReminderEnabled ?? true,
          subscriptionReminderEnabled: p.subscriptionReminderEnabled ?? true,
          faceIdEnabled: p.faceIdEnabled ?? false,
          analyticsEnabled: p.analyticsEnabled ?? false,
          crashReportsEnabled: p.crashReportsEnabled ?? true,
          customCategories: p.customCategories ?? [],
          shareGroups,
          shareGroup: shareGroups[0] ?? null,
          autoTrackSmsEnabled: p.autoTrackSmsEnabled ?? false,
          autoTrackAutoApprove: p.autoTrackAutoApprove ?? false,
          autoTrackDefaultAccountId: p.autoTrackDefaultAccountId ?? null,
          pendingTransactions: Array.isArray(p.pendingTransactions)
            ? [...p.pendingTransactions].sort(comparePendingTransactionsDesc)
            : [],
          dismissedPendingIds: Array.isArray(p.dismissedPendingIds) ? p.dismissedPendingIds : [],
        });
      } else {
        // First run (or pre-v3): honor a legacy single-group entry if present.
        const legacy = await AsyncStorage.getItem(LEGACY_STORAGE_KEY_V2);
        if (legacy) {
          const p = JSON.parse(legacy);
          const shareGroups = p.shareGroup ? [p.shareGroup] : [];
          if (shareGroups.length > 0) {
            set({ shareGroups, shareGroup: shareGroups[0] });
            await save({ shareGroups });
          }
        }
      }
    } catch (e) {
      console.warn("Failed to load settings:", e);
    }
  },
}));