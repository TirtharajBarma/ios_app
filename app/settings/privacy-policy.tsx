import React from "react";
import { ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ChevronLeft } from "lucide-react-native";

import { AppText } from "@/components/ui";
import { colors, spacing } from "@/constants";

export default function PrivacyPolicyScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backButton} hitSlop={12}>
          <ChevronLeft size={24} color={colors.accent} />
        </TouchableOpacity>
        <AppText variant="headline" weight="700" color={colors.white}>Privacy Policy</AppText>
        <View style={styles.headerSpacer} />
      </View>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing[32] }]}
      >
        <AppText style={styles.updated}>Effective date: December 8, 2026</AppText>
        <AppText style={styles.body}>
          Cashveil is a local-first personal expense tracker. This policy explains what the app stores, what optional network features do, and how you can remove your data.
        </AppText>
        <Section title="Data stored on your device">
          Cashveil stores ledger entries, accounts, budgets, categories, subscription records, settings, exports, and local audit history on your device. Cashveil does not operate a user account, cloud ledger, shared-group service, advertising SDK, analytics service, or crash-reporting service.
        </Section>
        <Section title="Optional Gmail import">
          If you choose Gmail import, Google authenticates you and grants Cashveil the read-only Gmail access you approve. Cashveil uses that access to find transaction emails, keeps OAuth session data on your device, and parses the message content locally. Cashveil does not upload your Gmail messages or transaction amounts to a Cashveil server. You can disconnect Gmail in the app or revoke access from your Google Account.
        </Section>
        <Section title="Optional network requests">
          The app may contact a public exchange-rate service when refreshing currency rates, request website icons for subscription logos, and contact Expo's update service for app updates. If you explicitly choose WhatsApp sharing, the selected message may include a person's name, bill title, and amount and is handed to WhatsApp or its web fallback. Cashveil does not send ledger data to a Cashveil server.
        </Section>
        <Section title="Data deletion">
          Use “Erase All Stored Data” in Cashveil to remove local ledger, account, budget, subscription, settings, Gmail OAuth, and Gmail sync-history data. Uninstalling the app or clearing its storage also removes local data. Google account access can be revoked in Google's account settings.
        </Section>
        <Section title="Security and responsibility">
          Cashveil uses device storage and optional device biometrics to protect local access. Keep your device protected and export a backup before deleting data. Cashveil is an informational utility, not financial, tax, investment, or legal advice.
        </Section>
        <Section title="Contact">
          For privacy questions or deletion help, contact the developer through the project's support channel: github.com/TirtharajBarma/ios_app/issues.
        </Section>
      </ScrollView>
    </View>
  );
}

function Section({ title, children }: { title: string; children: string }) {
  return (
    <View style={styles.section}>
      <AppText variant="subheadline" weight="700" color={colors.white}>{title}</AppText>
      <AppText variant="footnote" color={colors.textMuted} style={styles.body}>{children}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#101114" },
  header: { minHeight: 58, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: spacing[16] },
  backButton: { width: 44, height: 44, justifyContent: "center", alignItems: "flex-start" },
  headerSpacer: { width: 44 },
  content: { paddingHorizontal: spacing[16], gap: spacing[20] },
  updated: { color: colors.textMuted, fontSize: 12 },
  section: { gap: spacing[8] },
  body: { lineHeight: 19 },
});
