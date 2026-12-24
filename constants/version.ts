/**
 * Application Version and Release Configuration
 * Auto-synced with EAS Updates & Local Builds
 */
export const CURRENT_RELEASE_VERSION = "v1.4.0";
export const RELEASE_DESCRIPTION = "Premium keyboard-safe forms, truthful update diagnostics, and native update runtime boundary";
export const APP_BINARY_VERSION = "v1.0.0 (Build 1)";
export const ADMIN_NAME = "Tirtharaj";
export const AUTHOR_CREDIT = "Built with ❤️ by Tirtharaj";

export interface ReleaseHistoryItem {
  version: string;
  date: string;
  title?: string;
  notes: string[];
  type?: 'ota' | 'binary';
  isNativeBuild?: boolean;
}

export const INITIAL_RELEASE_HISTORY: ReleaseHistoryItem[] = [
  {
    version: "v1.4.0",
    date: "Dec 21, 2026",
    title: "Premium keyboard-safe forms, truthful update diagnostics, and native update runtime boundary",
    notes: [
          "Premium keyboard-safe forms, truthful update diagnostics, and native update runtime boundary"
    ],
    type: "ota",
    isNativeBuild: false,
  },
  {
    version: "v1.3.29",
    date: "Dec 10, 2026",
    title: "Unified on-device daily limit, top-right fixed segmented pills, and Month Trajectory chart with Budget, Salary & Total money lines",
    notes: [
      "Unified on-device daily limit, top-right fixed segmented pills, and Month Trajectory chart with Budget, Salary & Total money lines"
    ],
    type: "ota",
    isNativeBuild: false,
  },
  {
    version: "v1.3.28",
    date: "Dec 10, 2026",
    title: "Apple Native Liquid Glass Outlook, native swipe-down sheets, segmented filters, glass buttons, and Account/Goal keyboard & dark tint fixes",
    notes: [
          "Apple Native Liquid Glass Outlook, native swipe-down sheets, segmented filters, glass buttons, and Account/Goal keyboard & dark tint fixes"
    ],
    type: "ota",
    isNativeBuild: false,
  },
  {
    version: "v1.3.27",
    date: "Nov 27, 2026",
    title: "Polish Home Balance/Budget/Goals UI, inline Goals header pill,  \n    and native Goal drill-in views",
    notes: [
          "Polish Home Balance/Budget/Goals UI, inline Goals header pill,",
          "and native Goal drill-in views"
    ],
    type: "ota",
    isNativeBuild: false,
  },
  {
    version: "v1.3.26",
    date: "Nov 27, 2026",
    title: "Optimize Ledger performance, refine Goal Deposit & Month-End Buffer math, and polish Ledger & Add Transaction UI",
    notes: [
          "Optimize Ledger performance, refine Goal Deposit & Month-End Buffer math, and polish Ledger & Add Transaction UI"
    ],
    type: "ota",
    isNativeBuild: false,
  },
  {
    version: "v1.3.25",
    date: "Nov 27, 2026",
    title: "Fix account screen merchant names, virtualize account history, window Ledger months, and fix YYYY-MM budget commitment lookup",
    notes: [
          "Fix account screen merchant names, virtualize account history, window Ledger months, and fix YYYY-MM budget commitment lookup"
    ],
    type: "ota",
    isNativeBuild: false,
  },
  {
    version: "v1.3.24",
    date: "Nov 27, 2026",
    title: "Sort Review Transactions latest-first by date and timestamp",
    notes: [
          "Sort Review Transactions latest-first by date and timestamp"
    ],
    type: "ota",
    isNativeBuild: false,
  },
  {
    version: "v1.3.23",
    date: "Nov 27, 2026",
    title: "Fix Gmail dismiss persistence, Google OAuth token refresh, email parsing & categories, and inline merchant editing",
    notes: [
          "Fix Gmail dismiss persistence, Google OAuth token refresh, email parsing & categories, and inline merchant editing"
    ],
    type: "ota",
    isNativeBuild: false,
  },
  {
    version: "v1.3.22",
    date: "Nov 15, 2026",
    title: "Add Cigarettes, Drinks, Nightlife & lifestyle icons to Category & Icon Picker",
    notes: [
      "Add Cigarette, Beer, Wine, Martini, PartyPopper & lifestyle icons to Category Settings and Icon Picker",
      "Fix Vs Last Month category bar scaling, tick alignment, and neutral 0% badge"
    ],
    type: "ota",
    isNativeBuild: false,
  },
  {
    version: "v1.3.21",
    date: "Nov 11, 2026",
    title: "Fix 1-to-1 duplicate matching so manual entries match bank alerts",
    notes: [
          "Fix 1-to-1 duplicate matching so manual entries match bank alerts"
    ],
    type: "ota",
    isNativeBuild: false,
  },
  {
    version: "v1.3.20",
    date: "Nov 11, 2026",
    title: "Fix ledger spending alignment, receipt table merchant parsing, DD-MM-YYYY dates, and resync swallowed transactions",
    notes: [
          "Fix ledger spending alignment, receipt table merchant parsing, DD-MM-YYYY dates, and resync swallowed transactions"
    ],
    type: "ota",
    isNativeBuild: false,
  },
  {
    version: "v1.3.19",
    date: "Nov 11, 2026",
    title: "Universal bank matching, HTML email decoding, unique message IDs, and DD-MM-YYYY dates",
    notes: [
          "Universal bank matching, HTML email decoding, unique message IDs, and DD-MM-YYYY dates"
    ],
    type: "ota",
    isNativeBuild: false,
  },
  {
    version: "v1.3.18",
    date: "Nov 11, 2026",
    title: "Embed Google Client ID in build config and EAS preview environment",
    notes: [
          "Embed Google Client ID in build config and EAS preview environment"
    ],
    type: "ota",
    isNativeBuild: false,
  },
  {
    version: "v1.3.17",
    date: "Nov 10, 2026",
    title: "Side-by-side account & category chips with New and Already Logged review tabs",
    notes: [
          "Side-by-side account & category chips with New and Already Logged review tabs"
    ],
    type: "ota",
    isNativeBuild: false,
  },
  {
    version: "v1.3.16",
    date: "Nov 10, 2026",
    title: "Smart Gmail bank sync with intelligent account and duplicate detection",
    notes: [
          "Smart Gmail bank sync with intelligent account and duplicate detection"
    ],
    type: "ota",
    isNativeBuild: false,
  },
  {
    version: "v1.3.15",
    date: "Nov 8, 2026",
    title: "Restore stable release with Expo 58",
    notes: [
          "Restore stable release with Expo 58"
    ],
    type: "ota",
    isNativeBuild: false,
  },
  {
    version: "v1.3.12",
    date: "Nov 5, 2026",
    title: "Lock context chips to 1 line with compact auto-scaling for thousands, lakhs, and crores",
    notes: [
          "Lock context chips to 1 line with compact auto-scaling for thousands, lakhs, and crores"
    ],
    type: "ota",
    isNativeBuild: false,
  },
  {
    version: "v1.3.11",
    date: "Nov 5, 2026",
    title: "Fix credit card debt accounting to include live card spend in Net Balance and show Bank with Credit Due",
    notes: [
          "Fix credit card debt accounting to include live card spend in Net Balance and show Bank with Credit Due"
    ],
    type: "ota",
    isNativeBuild: false,
  },
  {
    version: "v1.3.10",
    date: "Nov 5, 2026",
    title: "Refined Net balance hero and smart dues breakdown without duplicate bank pill",
    notes: [
          "Refined Net balance hero and smart dues breakdown without duplicate bank pill"
    ],
    type: "ota",
    isNativeBuild: false,
  },
  {
    version: "v1.3.9",
    date: "Nov 5, 2026",
    title: "Sticky monthly ledger dividers with stats, true gross outflow spend tracking, and safe category percentages",
    notes: [
          "Sticky monthly ledger dividers with stats, true gross outflow spend tracking, and safe category percentages"
    ],
    type: "ota",
    isNativeBuild: false,
  },
  {
    version: "v1.3.8",
    date: "Nov 4, 2026",
    title: "Memoize Home dashboard analytics, throttle donut chart sweep & optimize menu passes",
    notes: [
          "Memoize Home dashboard analytics, throttle donut chart sweep & optimize menu passes"
    ],
    type: "ota",
    isNativeBuild: false,
  },
  {
    version: "v1.3.7",
    date: "Nov 4, 2026",
    title: "Optimize iOS cold start, virtualize ledger list, throttle rolling animations & batch SQLite audit logs",
    notes: [
          "Optimize iOS cold start, virtualize ledger list, throttle rolling animations & batch SQLite audit logs"
    ],
    type: "ota",
    isNativeBuild: false,
  },
  {
    version: "v1.3.6",
    date: "Nov 4, 2026",
    title: "Salary-anchored cash flow, expense-offsetting refunds, and strict non-salary isolation",
    notes: [
      "Strictly anchor monthly living cash flow and buffer capacity to Salary (cat_salary)",
      "Refunds directly offset monthly living expenses rather than falsely inflating income",
      "Bonus and non-salary inflows update account balances without distorting recurring monthly salary baseline",
      "Hide budget cycle allocation when logging non-salary inflows or refunds"
    ],
    type: "ota",
    isNativeBuild: false,
  },
  {
    version: "v1.3.5",
    date: "Nov 1, 2026",
    title: "Fix early salary goal allocation, streamline cash flow card, and remove auto-allocation after 25th",
    notes: [
          "Fix early salary goal allocation, streamline cash flow card, and remove auto-allocation after 25th"
    ],
    type: "ota",
    isNativeBuild: false,
  },
  {
    version: "v1.3.4",
    date: "Oct 29, 2026",
    title: "Fix split recovery pill layout overflow and clean redundant (Renewal) tags in ledger",
    notes: [
          "Fix split recovery pill layout overflow and clean redundant (Renewal) tags in ledger"
    ],
    type: "ota",
    isNativeBuild: false,
  },
  {
    version: "v1.3.3",
    date: "Oct 25, 2026",
    title: "Fixed commitments pacing engine, credit card overdue fix, and settings walkthrough tour",
    notes: [
          "Fixed commitments pacing engine, credit card overdue fix, and settings walkthrough tour"
    ],
    type: "ota",
    isNativeBuild: false,
  },
  {
    version: "v1.3.2",
    date: "Oct 25, 2026",
    title: "3D Vinyl Collectible Avatar System across Cashveil",
    notes: [
          "3D Vinyl Collectible Avatar System across Cashveil"
    ],
    type: "ota",
    isNativeBuild: false,
  },
  {
    version: "v1.3.1",
    date: "Oct 25, 2026",
    title: "Category icon mapping fix, sticky Save header in Category modal, and Software Update polish",
    notes: [
      "Fix category icon mapping so Flame, Laptop, Briefcase and all 30 icons save and display faithfully",
      "Add sticky top Save and Cancel buttons in Category editor so users never have to scroll to save",
      "Software Update: Display unique tail hash for Bundle ID and eliminate duplicate description layout",
      "Remove accidental navigation on budget breach coach alert",
    ],
    type: "ota",
    isNativeBuild: false,
  },
  {
    version: "v1.3.0",
    date: "Oct 25, 2026",
    title: "Premium polish - dynamic Budget + Buffer pills, tiered spending discipline, and month rollover buffer sweep",
    notes: [
          "Premium polish - dynamic Budget + Buffer pills, tiered spending discipline, and month rollover buffer sweep"
    ],
    type: "ota",
    isNativeBuild: false,
  },
  {
    version: "v1.2.9",
    date: "Oct 25, 2026",
    title: "Fix transaction long-press race condition and include pre-defined income categories in Ledger filter",
    notes: [
          "Fix transaction long-press race condition and include pre-defined income categories in Ledger filter"
    ],
    type: "ota",
    isNativeBuild: false,
  },
  {
    version: "v1.2.8",
    date: "Oct 25, 2026",
    title: "Fix credit card name truncation, smart split summarization, and budget-aware streak pacing",
    notes: [
          "Fix credit card name truncation, smart split summarization, and budget-aware streak pacing"
    ],
    type: "ota",
    isNativeBuild: false,
  },
  {
    version: "v1.2.7",
    date: "Oct 25, 2026",
    title: "Professional polish - unified buffer terminology, aligned unspent leftover, and clean non-repeating labels",
    notes: [
          "Professional polish - unified buffer terminology, aligned unspent leftover, and clean non-repeating labels"
    ],
    type: "ota",
    isNativeBuild: false,
  },
  {
    version: "v1.2.6",
    date: "Oct 25, 2026",
    title: "Auto-heal split returns from income, exact 31917 salary lock, and 7.9k cushion",
    notes: [
          "Auto-heal split returns from income, exact 31917 salary lock, and 7.9k cushion"
    ],
    type: "ota",
    isNativeBuild: false,
  },
  {
    version: "v1.2.5",
    date: "Oct 25, 2026",
    title: "Fix cushion buffer calculation, remove cashflow text overlap, top hero buffer state, and multi-goal funding",
    notes: [
          "Fix cushion buffer calculation, remove cashflow text overlap, top hero buffer state, and multi-goal funding"
    ],
    type: "ota",
    isNativeBuild: false,
  },
  {
    version: "v1.2.4",
    date: "Oct 25, 2026",
    title: "Dynamic salary cushion buffer, savings goal funding protection, and liquid reserve analytics",
    notes: [
          "Dynamic salary cushion buffer, savings goal funding protection, and liquid reserve analytics"
    ],
    type: "ota",
    isNativeBuild: false,
  },
  {
    version: "v1.2.3",
    date: "Oct 23, 2026",
    title: "Fix split settlement category persistence, lock predefined categories against manipulation, and fix participant layout for long names",
    notes: [
          "Fix split settlement category persistence, lock predefined categories against manipulation, and fix participant layout for long names"
    ],
    type: "ota",
    isNativeBuild: false,
  },
  {
    version: "v1.2.2",
    date: "Oct 14, 2026",
    title: "Dynamic safe pace harmonization, spike rejection in coach forecast, and fixed commitment shield for streaks",
    notes: [
          "Dynamic safe pace harmonization, spike rejection in coach forecast, and fixed commitment shield for streaks"
    ],
    type: "ota",
    isNativeBuild: false,
  },
  {
    version: "v1.2.1",
    date: "Oct 14, 2026",
    title: "Activity logs smooth scroll, filtered JSON export with IST timestamps, and financial audit trails",
    notes: [
          "Activity logs smooth scroll, filtered JSON export with IST timestamps, and financial audit trails"
    ],
    type: "ota",
    isNativeBuild: false,
  },
  {
    version: "v1.2.0",
    date: "Oct 13, 2026",
    notes: [
      "v1.2.0: Major native release"
    ],
    isNativeBuild: true,
  },
  {
    version: "v1.1.8",
    date: "Oct 7, 2026",
    title: "Fix Safe to spend amount visibility and smooth dynamic calendar carousel",
    notes: [
          "Fix Safe to spend amount visibility and smooth dynamic calendar carousel"
    ],
    type: "ota",
    isNativeBuild: false,
  },
  {
    version: "v1.1.7",
    date: "Oct 7, 2026",
    title: "Fix financial ledger invariants, calendar algorithms, and mobile UI layouts",
    notes: [
          "Fix financial ledger invariants, calendar algorithms, and mobile UI layouts"
    ],
    type: "ota",
    isNativeBuild: false,
  },
  {
    version: "v1.1.6",
    date: "Oct 7, 2026",
    title: "fix the unnecessary text... & minor bug fix...",
    notes: [
          "fix the unnecessary text... & minor bug fix..."
    ],
    type: "ota",
    isNativeBuild: false,
  },
  {
    version: "v1.1.5",
    date: "Oct 6, 2026",
    title: "Security Hardening & Apple-Style Update UI",
    notes: [
      "Local-first privacy hardening and clean update UI",
      "Biometric app lock fails closed and evaluates early on startup",
      "Apple HIG software update interface with clean version history",
    ],
    type: "ota",
    isNativeBuild: false,
  },
  {
    version: "v1.1.4",
    date: "Oct 6, 2026",
    title: "Software Update Redesign & Polish",
    notes: [
      "Authentic Apple iOS Software Update UI with typography hierarchy",
      "Clean version history table with build metadata",
    ],
    type: "ota",
    isNativeBuild: false,
  },
  {
    version: "v1.1.2",
    date: "Oct 6, 2026",
    title: "Cache Synchronization & Stability",
    notes: [
      "Improved cache synchronization and OTA update management",
      "Optimized storage persistence across cold restarts",
    ],
    type: "ota",
    isNativeBuild: false,
  },
  {
    version: "v1.1.1",
    date: "Oct 6, 2026",
    title: "Liquid UI & Ledger Enhancements",
    notes: [
      "Liquid glass context menus and haptic feedback",
      "Expense ledger refinements and performance upgrades",
    ],
    type: "ota",
    isNativeBuild: false,
  },
  {
    version: "v1.0.0",
    date: "Sep 2026",
    title: "Initial Base Release",
    notes: [
      "Complete offline-first expense & subscription tracking",
      "Native iOS App Intents and Home Screen shortcuts",
      "Biometric app lock with Face ID and passcode fallback",
    ],
    type: "binary",
    isNativeBuild: true,
  },
];
