import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  FlatList,
  TouchableOpacity,
  Pressable,
  TextInput,
  Platform,
  Keyboard,
  Alert,
} from 'react-native';
import { GlassView, isGlassEffectAPIAvailable } from 'expo-glass-effect';
import { useRouter, useFocusEffect, useScrollToTop } from 'expo-router';
import { handleTabFocus } from '@/services/navigation/tabTracker';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ArrowRightLeft,
  Tag,
  Trash2,
  HandCoins,
  Search,
  X,
  Check,
  ChevronRight,
  ChevronDown,
  Smartphone,
  Shield,
  Target,
  Folder,
  AlertCircle,
  BarChart2,
} from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import * as Clipboard from 'expo-clipboard';
import { AppText, NativeLiquidMenu } from '@/components/ui';
import type { MenuAction } from '@/components/ui';
import { useExpenseStore, compareTransactions, getUserCategories, DEFAULT_INCOME_CATEGORIES } from '@/store/useExpenseStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import { ReviewPendingModal } from './ReviewPendingModal';
import { useShallow } from 'zustand/react/shallow';
import { expenseColors } from '@/constants/expenseColors';
import { ExpenseTransaction, ExpenseCategory, SavingsVault, EventFolder } from '@/types/expense';
import { formatMoney } from '@/utils/currency';
import { parseTxDate } from '@/utils/localDate';
import { CategoryIcon } from './CategoryIcon';
import { AddTransactionModal } from './AddTransactionModal';
import { SplitDetailsModal } from './SplitDetailsModal';
import { executeSmartQuery } from '@/services/onDeviceAi';

export interface LedgerGroupItem {
  type: 'single' | 'folder';
  tx?: ExpenseTransaction;
  folderKey?: string;
  folderName?: string;
  folderEmoji?: string;
  folderTxs?: ExpenseTransaction[];
  folderTotal?: number;
}

export interface LedgerMonthStats {
  monthKey: string;
  monthHeading: string;
  txnCount: number;
  totalSpent: number;
  totalSalary: number;
}

export interface LedgerDateGroup {
  dateKey: string;
  dateHeading: string;
  monthKey: string;
  isFirstInMonth: boolean;
  monthStats: LedgerMonthStats | null;
  items: LedgerGroupItem[];
}

const ROTATING_SEARCH_PLACEHOLDERS = [
  'Search merchant, category, or friend',
  'Try "Uber trips last weekend"',
  'Try "Food over ₹500"',
  'Try "Paid from Slice"',
];

// Module-level cache to avoid repeated expensive Intl / toLocaleDateString passes
const DATE_HEADING_CACHE = new Map<string, string>();
const MONTH_HEADING_CACHE = new Map<string, string>();

function formatCachedMonthHeading(monthKey: string): string {
  const cached = MONTH_HEADING_CACHE.get(monthKey);
  if (cached) return cached;
  const parts = monthKey.split('-').map(Number);
  const dateObj =
    parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1])
      ? new Date(parts[0], parts[1] - 1, 1)
      : new Date();

  const heading = dateObj.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  }).toUpperCase();
  MONTH_HEADING_CACHE.set(monthKey, heading);
  return heading;
}

function formatCachedDateHeading(dateKey: string, rawDate: string): string {
  const cached = DATE_HEADING_CACHE.get(dateKey);
  if (cached) return cached;
  const parts = dateKey.split('-').map(Number);
  const dateObj =
    parts.length === 3 && !isNaN(parts[0]) && !isNaN(parts[1]) && !isNaN(parts[2])
      ? new Date(parts[0], parts[1] - 1, parts[2])
      : new Date(rawDate);

  const heading = dateObj.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).toUpperCase();
  DATE_HEADING_CACHE.set(dateKey, heading);
  return heading;
}

// Helper to strip "(renewal)" / "(renew)" suffix once
function stripRenewal(val: string | null | undefined): string {
  if (!val) return '';
  return val.replace(/\s*\((?:renewal|renew)\)$/i, '').trim();
}

function cleanCtx(val: string | null | undefined): string | null {
  if (!val) return null;
  const cleaned = stripRenewal(val);
  return cleaned || null;
}

const FALLBACK_GENERAL_CAT: ExpenseCategory = {
  id: 'cat_misc',
  name: 'General',
  emoji: '⋯',
  color: '#8E95A5',
  iconName: 'MoreHorizontal',
};

const FALLBACK_SALARY_CAT: ExpenseCategory = {
  id: 'cat_salary',
  name: 'Salary / Income',
  emoji: '💼',
  color: '#8CD9C8',
  iconName: 'Briefcase',
};

const EMPTY_STRING_ARRAY: string[] = [];

// Isolated memoized search card so the 4s placeholder timer never re-renders the FlatList
interface RotatingSearchBoxProps {
  value: string;
  isFocused: boolean;
  inputRef: React.RefObject<any>;
  onChangeText: (text: string) => void;
  onClear: () => void;
  onFocus: () => void;
  onBlur: () => void;
  onSubmit: () => void;
  onDone: () => void;
}

const RotatingSearchBox = React.memo<RotatingSearchBoxProps>(({
  value,
  isFocused,
  inputRef,
  onChangeText,
  onClear,
  onFocus,
  onBlur,
  onSubmit,
  onDone,
}) => {
  const [placeholderIndex, setPlaceholderIndex] = useState(0);

  useEffect(() => {
    if (isFocused || value.length > 0) return;
    const timer = setInterval(() => {
      setPlaceholderIndex((prev) => (prev + 1) % ROTATING_SEARCH_PLACEHOLDERS.length);
    }, 4000);
    return () => clearInterval(timer);
  }, [isFocused, value.length]);

  return (
    <View style={styles.smartSearchCard}>
      <View style={[styles.inputContainer, isFocused && styles.inputContainerFocused]}>
        <Search size={15} color={isFocused ? expenseColors.accentPeach : '#7C8091'} style={{ marginRight: 8 }} />
        <TextInput
          ref={inputRef}
          style={styles.searchInput}
          placeholder={ROTATING_SEARCH_PLACEHOLDERS[placeholderIndex]}
          placeholderTextColor="#656978"
          value={value}
          onFocus={onFocus}
          onBlur={onBlur}
          onChangeText={onChangeText}
          autoCorrect={false}
          returnKeyType="done"
          blurOnSubmit={true}
          onSubmitEditing={onSubmit}
        />
        {value.length > 0 && (
          <TouchableOpacity
            onPress={onClear}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            style={styles.clearBtn}
            activeOpacity={0.65}
          >
            <X size={15} color={expenseColors.textSubtle} />
          </TouchableOpacity>
        )}
        {isFocused && (
          <TouchableOpacity
            onPress={onDone}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            style={styles.doneDismissBtn}
            activeOpacity={0.7}
          >
            <AppText style={styles.doneDismissText}>Done</AppText>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
});
RotatingSearchBox.displayName = 'RotatingSearchBox';

interface LedgerTransactionRowProps {
  tx: ExpenseTransaction;
  cat: ExpenseCategory;
  fromAccountLabel: string;
  toAccountLabel: string;
  vaultObj: SavingsVault | null;
  isLast: boolean;
  isSelectMode: boolean;
  isSelected: boolean;
  isOutlier: boolean;
  sym: string;
  formatAmount: (amount: number) => string;
  onOpenDetails: (txId: string) => void;
  onToggleSelect: (txId: string) => void;
  onEdit: (tx: ExpenseTransaction) => void;
  onEnterSelectWithTx: (txId: string) => void;
  onDelete: (txId: string) => void;
}

const LedgerTransactionRow = React.memo<LedgerTransactionRowProps>(({
  tx,
  cat,
  fromAccountLabel,
  toAccountLabel,
  vaultObj,
  isLast,
  isSelectMode,
  isSelected,
  isOutlier,
  sym,
  formatAmount,
  onOpenDetails,
  onToggleSelect,
  onEdit,
  onEnterSelectWithTx,
  onDelete,
}) => {
  const touchStartTimeRef = useRef(0);

  const isTransfer = tx.type === 'transfer';
  const isGoal = tx.type === 'vault_deposit' || tx.type === 'vault_withdraw' || tx.categoryId === 'cat_goal' || cat.id === 'cat_goal';
  const isDebtLend = tx.type === 'debt_lend';
  const isDebtBorrow = tx.type === 'debt_borrow';
  const isDebt = isDebtLend || isDebtBorrow;
  const isExpense = tx.type === 'expense' || !!tx.split || isDebtLend;
  const isIncome = tx.type === 'income' || isDebtBorrow;

  const isSettled = isDebt ? tx.isSettled : tx.split?.settled;

  const formattedVal = formatAmount(tx.amount);
  let amountDisplay = formattedVal;
  if (isDebtLend) {
    amountDisplay = isSettled ? `✓ ${formattedVal}` : `-${formattedVal}`;
  } else if (isDebtBorrow) {
    amountDisplay = isSettled ? `✓ ${formattedVal}` : `+${formattedVal}`;
  } else if (tx.type === 'vault_deposit' || tx.categoryId === 'cat_goal') {
    amountDisplay = formattedVal;
  } else if (tx.type === 'vault_withdraw') {
    amountDisplay = `+${formattedVal}`;
  } else if (isExpense) {
    amountDisplay = `-${formattedVal}`;
  } else if (isIncome) {
    amountDisplay = `+${formattedVal}`;
  } else if (isTransfer) {
    amountDisplay = `⇄ ${formattedVal}`;
  }

  const isSplit = Boolean(tx.split);
  const splitIsAllSettled = useMemo(() => {
    if (!tx.split) return false;
    if (tx.split.settled) return true;
    const splitTotalLent = tx.split.friendsShare || 0;
    if (splitTotalLent <= 0) return false;
    const splitCollected =
      tx.split.friends && tx.split.friends.length > 0
        ? tx.split.friends.filter((f) => f.settled).reduce((s, f) => s + f.amount, 0)
        : 0;
    return splitCollected >= splitTotalLent;
  }, [tx.split]);

  const isSplitReturn =
    cat.id === 'cat_split_return' ||
    cat.name?.toLowerCase().includes('split recovery') ||
    cat.name?.toLowerCase().includes('split received') ||
    Boolean(tx.settledTxId?.startsWith('split_settle:'));
  const isDebtRepayment = cat.id === 'cat_debt_repayment' || cat.name?.toLowerCase().includes('debt repayment');

  const { displayTitle, displayContext } = useMemo(() => {
    if (isDebtLend || isDebtBorrow) {
      const person = (tx.merchant || tx.borrowerOrLender || 'Friend').trim();
      const cleanedNote = stripRenewal(tx.note?.trim());
      const isDefaultDebtNote =
        !cleanedNote ||
        /^Lent to /i.test(cleanedNote) ||
        /^Borrowed from /i.test(cleanedNote) ||
        /^Recovered from /i.test(cleanedNote) ||
        /^Repaid to /i.test(cleanedNote);

      return {
        displayTitle: isDefaultDebtNote ? person : cleanedNote,
        displayContext: isDefaultDebtNote ? null : person,
      };
    }

    if (
      (isGoal || tx.vaultId) &&
      (tx.type === 'vault_deposit' || tx.type === 'vault_withdraw' || tx.categoryId === 'cat_goal')
    ) {
      const cleanNote = tx.note?.trim() || '';
      const matchGoal = /^(?:Saved to|Withdrawn from|Refund from deleted goal:?)\s*(.+)$/i.exec(cleanNote);
      const fallbackName = matchGoal ? matchGoal[1].trim() : cleanNote || 'Savings goal';
      const title = vaultObj ? vaultObj.name : fallbackName;

      return {
        displayTitle: stripRenewal(title),
        displayContext: null,
      };
    }

    if (tx.merchant && tx.merchant.trim()) {
      const isAutoTracked = tx.note?.startsWith('Auto-tracked');
      const merchantTrim = stripRenewal(tx.merchant.trim());

      const matchDotReason = /^From (.+?)\s*·\s*(.+)$/i.exec(merchantTrim);
      if (matchDotReason) {
        return {
          displayTitle: matchDotReason[1].trim(),
          displayContext: cleanCtx(matchDotReason[2]),
        };
      }

      const matchFromSimple = /^From (.+)$/i.exec(merchantTrim);
      if (matchFromSimple && (isSplitReturn || isDebtRepayment || isSettled)) {
        return {
          displayTitle: matchFromSimple[1].trim(),
          displayContext: !isAutoTracked && tx.note && tx.note.trim() ? cleanCtx(tx.note) : null,
        };
      }

      return {
        displayTitle: merchantTrim,
        displayContext: !isAutoTracked && tx.note && tx.note.trim() ? cleanCtx(tx.note) : null,
      };
    }

    if (!tx.note) {
      return {
        displayTitle: isTransfer ? 'Account transfer' : cat.name,
        displayContext: null,
      };
    }
    const trimmed = tx.note.trim();

    if (trimmed.includes(' - ')) {
      const parts = trimmed.split(' - ');
      return {
        displayTitle: stripRenewal(parts[0]),
        displayContext: cleanCtx(parts.slice(1).join(' - ')),
      };
    }

    const matchDotReason = /^From (.+?)\s*·\s*(.+)$/i.exec(trimmed);
    if (matchDotReason) {
      return {
        displayTitle: matchDotReason[1].trim(),
        displayContext: cleanCtx(matchDotReason[2]),
      };
    }

    const matchSplitWithReason = /^Received from (.+?)\s*\(\s*Split Share\s*-\s*(.+?)\s*\)$/i.exec(trimmed);
    if (matchSplitWithReason) {
      return {
        displayTitle: matchSplitWithReason[1].trim(),
        displayContext: cleanCtx(matchSplitWithReason[2]),
      };
    }

    const matchSplitSimple = /^Received from (.+?)\s*\((?:Split Share|Settled)[^)]*\)$/i.exec(trimmed);
    if (matchSplitSimple) {
      return {
        displayTitle: matchSplitSimple[1].trim(),
        displayContext: null,
      };
    }

    const matchRepaidTo = /^Repaid to (.+?)(?:\s*\(Debt Cleared\))?$/i.exec(trimmed);
    if (matchRepaidTo) {
      return {
        displayTitle: matchRepaidTo[1].trim(),
        displayContext: null,
      };
    }

    const matchFromSimple = /^From (.+)$/i.exec(trimmed);
    if (matchFromSimple && (isSplitReturn || isDebtRepayment || isSettled)) {
      return {
        displayTitle: matchFromSimple[1].trim(),
        displayContext: null,
      };
    }

    return {
      displayTitle: stripRenewal(trimmed),
      displayContext: null,
    };
  }, [tx, cat.name, vaultObj, isDebtLend, isDebtBorrow, isGoal, isTransfer, isSplitReturn, isDebtRepayment, isSettled]);

  const primaryMetaLabel = isGoal
    ? tx.type === 'vault_withdraw'
      ? 'Goal withdrawal'
      : 'Savings goal'
    : isTransfer
    ? `${fromAccountLabel} → ${toAccountLabel}`
    : isDebtLend
    ? isSettled
      ? 'Lent · Settled'
      : 'Lent'
    : isDebtBorrow
    ? isSettled
      ? 'Borrowed · Settled'
      : 'Borrowed'
    : isSplitReturn
    ? 'Split recovery'
    : isDebtRepayment
    ? tx.type === 'expense'
      ? 'Debt repaid'
      : 'Debt recovered'
    : cat.name;

  const inlineMetaText = [primaryMetaLabel, displayContext, tx.tag].filter(Boolean).join(' · ');

  const txActions: MenuAction[] = useMemo(
    () => [
      { id: 'details', title: 'View Details', image: 'info.circle' as any },
      { id: 'edit', title: 'Edit Transaction', image: 'pencil' as any },
      { id: 'copy', title: 'Copy Details', image: 'doc.on.doc' as any },
      { id: 'select', title: 'Select Item', image: 'checklist' as any },
      { id: 'delete', title: 'Delete Transaction', image: 'trash.fill' as any, attributes: { destructive: true } },
    ],
    []
  );

  const rowInner = (
    <>
      {isSelectMode && (
        <TouchableOpacity
          style={styles.checkboxTouchTarget}
          onPress={() => {
            Haptics.selectionAsync().catch(() => {});
            onToggleSelect(tx.id);
          }}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          {isSelected ? (
            <View style={styles.radioSelected}>
              <Check size={12} color="#0D0E12" strokeWidth={3.5} />
            </View>
          ) : (
            <View style={styles.radioUnselected} />
          )}
        </TouchableOpacity>
      )}

      <View
        style={[
          styles.categoryIconCircle,
          {
            backgroundColor: isGoal
              ? 'rgba(112, 214, 188, 0.12)'
              : isTransfer
              ? 'rgba(157, 198, 235, 0.12)'
              : '#20232C',
          },
        ]}
      >
        {isGoal ? (
          <Target size={16} color={expenseColors.accentGreen} strokeWidth={1.75} />
        ) : isTransfer ? (
          <ArrowRightLeft size={16} color="#9DC6EB" strokeWidth={1.75} />
        ) : isDebtLend ? (
          <HandCoins size={16} color={isSettled ? expenseColors.accentGreen : '#F48B8B'} strokeWidth={1.75} />
        ) : isDebtBorrow ? (
          <HandCoins size={16} color={isSettled ? expenseColors.accentGreen : '#F4CD89'} strokeWidth={1.75} />
        ) : (
          <CategoryIcon category={cat} size={16} color={cat.color || '#A2A5B0'} strokeWidth={1.75} fill={true} />
        )}
      </View>

      <View style={styles.transactionCenter}>
        <AppText style={styles.transactionTitle} numberOfLines={1} ellipsizeMode="tail">
          {displayTitle}
        </AppText>

        <View style={styles.badgeRow}>
          <AppText style={styles.rowMetaText} numberOfLines={1} ellipsizeMode="tail">
            {inlineMetaText}
          </AppText>

          {isSplit && (
            <View style={[styles.splitPill, splitIsAllSettled && styles.splitSettledPill]}>
              <AppText
                style={[styles.splitPillText, splitIsAllSettled && styles.splitSettledPillText]}
                numberOfLines={1}
              >
                {splitIsAllSettled ? 'Split · Settled' : 'Split'}
              </AppText>
            </View>
          )}

          {isOutlier && !isSplit && (
            <View style={styles.outlierBadge}>
              <AlertCircle size={9} color="#F8B195" strokeWidth={2} />
              <AppText style={styles.outlierBadgeText} numberOfLines={1}>
                High
              </AppText>
            </View>
          )}

          {tx.type === 'expense' && (tx.vaultId || tx.excludeFromBudget || Boolean(tx.goalFundedAmount && tx.goalFundedAmount > 0)) && (
            <View style={styles.goalFundedBadge}>
              <Shield size={9} color="#8CD9C8" strokeWidth={2} />
              <AppText style={styles.goalFundedBadgeText} numberOfLines={1}>
                {tx.goalFundedAmount && tx.goalFundedAmount < tx.amount
                  ? `Goal ${sym}${Math.round(tx.goalFundedAmount).toLocaleString('en-IN')}`
                  : 'Goal funded'}
              </AppText>
            </View>
          )}
        </View>
      </View>

      <View style={styles.amountCol}>
        <AppText
          style={[
            styles.transactionAmountText,
            isGoal && (tx.type === 'vault_withdraw' ? styles.incomeAmount : styles.goalDepositAmount),
            !isGoal && isDebtLend && (isSettled ? styles.settledAmount : styles.debtLendPendingAmount),
            !isGoal && isDebtBorrow && (isSettled ? styles.settledAmount : styles.debtBorrowPendingAmount),
            !isGoal && !isDebt && isExpense && styles.expenseAmount,
            !isGoal && !isDebt && isIncome && styles.incomeAmount,
            !isGoal && isTransfer && styles.transferAmount,
          ]}
          numberOfLines={1}
        >
          {amountDisplay}
        </AppText>
        {isSplit ? (
          <View style={styles.splitSubAmtRow}>
            <AppText style={styles.splitSubAmountText} numberOfLines={1} ellipsizeMode="tail">
              {splitIsAllSettled ? 'Settled' : `Your ${formatMoney(tx.split?.yourShare || 0, sym)}`}
            </AppText>
            <ChevronRight size={10} color="#7E8394" />
          </View>
        ) : (
          <AppText style={styles.accountSubText} numberOfLines={1} ellipsizeMode="tail">
            {fromAccountLabel}
          </AppText>
        )}
      </View>
    </>
  );

  if (isSelectMode) {
    return (
      <TouchableOpacity
        style={[styles.transactionRow, !isLast && styles.rowDivider]}
        activeOpacity={0.7}
        onPress={() => {
          Haptics.selectionAsync().catch(() => {});
          onToggleSelect(tx.id);
        }}
      >
        {rowInner}
      </TouchableOpacity>
    );
  }

  const handleTxPress = () => {
    Haptics.selectionAsync().catch(() => {});
    onOpenDetails(tx.id);
  };

  const rowTouchable =
    Platform.OS === 'ios' ? (
      <Pressable
        style={({ pressed }) => [
          styles.transactionRow,
          !isLast && styles.rowDivider,
          pressed && { opacity: 0.75 },
        ]}
        onPressIn={() => {
          touchStartTimeRef.current = Date.now();
        }}
        onPress={() => {
          if (Date.now() - touchStartTimeRef.current > 280) return;
          handleTxPress();
        }}
      >
        {rowInner}
      </Pressable>
    ) : (
      <View style={[styles.transactionRow, !isLast && styles.rowDivider]}>
        {rowInner}
      </View>
    );

  return (
    <NativeLiquidMenu
      title={(tx.note || (isTransfer ? 'Account Transfer' : cat.name)).toUpperCase()}
      actions={txActions}
      shouldOpenOnLongPress={true}
      onPress={handleTxPress}
      onSelect={(actionId) => {
        if (actionId === 'details') {
          Haptics.selectionAsync().catch(() => {});
          onOpenDetails(tx.id);
        } else if (actionId === 'edit') {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
          onEdit(tx);
        } else if (actionId === 'copy') {
          const formattedDate = parseTxDate(tx.date).toLocaleDateString('en-US', {
            day: 'numeric',
            month: 'short',
          });
          const copyText = `${(tx.note || cat.name).toUpperCase()}: ${amountDisplay} (${formattedDate.toUpperCase()})`;
          Clipboard.setStringAsync(copyText).catch(() => {});
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        } else if (actionId === 'select') {
          onEnterSelectWithTx(tx.id);
        } else if (actionId === 'delete') {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
          onDelete(tx.id);
        }
      }}
      style={{ width: '100%' }}
    >
      {rowTouchable}
    </NativeLiquidMenu>
  );
});
LedgerTransactionRow.displayName = 'LedgerTransactionRow';

interface LedgerFolderRowProps {
  folderKey: string;
  folderName: string;
  folderEmoji: string;
  folderTxs: ExpenseTransaction[];
  folderTotal: number;
  isLast: boolean;
  isSelectMode: boolean;
  isAllSelected: boolean;
  sym: string;
  onOpenFolder: (folderKey: string, folderName: string, folderEmoji: string) => void;
  onToggleSelectFolder: (txIds: string[], isAllSelected: boolean) => void;
  onEnterSelectWithFolder: (txIds: string[]) => void;
  onDissolveFolder: (folderKey: string) => void;
  onDeleteFolderAndTxs: (folderKey: string, txIds: string[]) => void;
}

const LedgerFolderRow = React.memo<LedgerFolderRowProps>(({
  folderKey,
  folderName,
  folderEmoji,
  folderTxs,
  folderTotal,
  isLast,
  isSelectMode,
  isAllSelected,
  sym,
  onOpenFolder,
  onToggleSelectFolder,
  onEnterSelectWithFolder,
  onDissolveFolder,
  onDeleteFolderAndTxs,
}) => {
  const touchStartTimeRef = useRef(0);
  const txIds = useMemo(() => folderTxs.map((t) => t.id), [folderTxs]);

  const folderActions: MenuAction[] = useMemo(
    () => [
      { id: 'details', title: 'Open Folder', image: 'folder.fill' as any },
      { id: 'copy', title: 'Copy Summary', image: 'doc.on.doc' as any },
      {
        id: 'select',
        title: isAllSelected ? 'Deselect All Items' : 'Select All Items',
        image: 'checkmark.circle' as any,
      },
      { id: 'dissolve', title: 'Dissolve Folder (Keep Items)', image: 'folder.badge.minus' as any },
      { id: 'delete', title: 'Delete Folder & All Items', image: 'trash' as any, attributes: { destructive: true } },
    ],
    [isAllSelected]
  );

  const folderRowInner = (
    <>
      {isSelectMode && (
        <TouchableOpacity
          style={styles.checkboxTouchTarget}
          onPress={() => {
            Haptics.selectionAsync().catch(() => {});
            onToggleSelectFolder(txIds, isAllSelected);
          }}
          hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        >
          {isAllSelected ? (
            <View style={styles.radioSelected}>
              <Check size={12} color="#0D0E12" strokeWidth={3.5} />
            </View>
          ) : (
            <View style={styles.radioUnselected} />
          )}
        </TouchableOpacity>
      )}

      <View style={styles.folderIconCircle}>
        <Folder size={16} color="#9DC6EB" strokeWidth={1.75} />
      </View>

      <View style={styles.folderInfoCol}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1, minWidth: 0 }}>
          <AppText style={[styles.folderTitleText, { flexShrink: 1 }]} numberOfLines={1}>
            {folderName}
          </AppText>
          <View style={[styles.tripFolderPill, { flexShrink: 0 }]}>
            <AppText style={styles.tripFolderPillText}>Folder</AppText>
          </View>
        </View>
        <AppText style={styles.folderSubText} numberOfLines={1}>
          {folderTxs.length} item{folderTxs.length !== 1 ? 's' : ''}
        </AppText>
      </View>

      <View style={styles.folderRightCol}>
        <AppText style={styles.folderTotalText} numberOfLines={1}>
          -{sym}{folderTotal.toLocaleString('en-IN')}
        </AppText>
        <ChevronRight size={15} color="#7E8394" />
      </View>
    </>
  );

  if (isSelectMode) {
    return (
      <TouchableOpacity
        style={[styles.folderRowContainer, !isLast && styles.rowDivider]}
        activeOpacity={0.7}
        onPress={() => {
          Haptics.selectionAsync().catch(() => {});
          onToggleSelectFolder(txIds, isAllSelected);
        }}
      >
        {folderRowInner}
      </TouchableOpacity>
    );
  }

  const handleFolderPress = () => {
    Haptics.selectionAsync().catch(() => {});
    onOpenFolder(folderKey, folderName, folderEmoji);
  };

  const folderTouchable =
    Platform.OS === 'ios' ? (
      <Pressable
        style={({ pressed }) => [
          styles.folderRowContainer,
          !isLast && styles.rowDivider,
          pressed && { opacity: 0.75 },
        ]}
        onPressIn={() => {
          touchStartTimeRef.current = Date.now();
        }}
        onPress={() => {
          if (Date.now() - touchStartTimeRef.current > 280) return;
          handleFolderPress();
        }}
      >
        {folderRowInner}
      </Pressable>
    ) : (
      <View style={[styles.folderRowContainer, !isLast && styles.rowDivider]}>
        {folderRowInner}
      </View>
    );

  return (
    <NativeLiquidMenu
      title={`${folderEmoji || '📁'} ${folderName.toUpperCase()}`}
      actions={folderActions}
      shouldOpenOnLongPress={true}
      onPress={handleFolderPress}
      onSelect={(actionId) => {
        if (actionId === 'details') {
          Haptics.selectionAsync().catch(() => {});
          onOpenFolder(folderKey, folderName, folderEmoji);
        } else if (actionId === 'copy') {
          const copyText = `${folderEmoji || '📁'} ${folderName.toUpperCase()}: -${sym}${folderTotal.toLocaleString('en-IN')} (${folderTxs.length} items)`;
          Clipboard.setStringAsync(copyText).catch(() => {});
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        } else if (actionId === 'select') {
          onEnterSelectWithFolder(txIds);
        } else if (actionId === 'dissolve') {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
          onDissolveFolder(folderKey);
        } else if (actionId === 'delete') {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
          Alert.alert(
            'Delete folder and its transactions?',
            `${folderTxs.length} transaction${folderTxs.length === 1 ? '' : 's'} in this folder will be deleted too. Use "Dissolve" to keep them.`,
            [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Delete all',
                style: 'destructive',
                onPress: () => onDeleteFolderAndTxs(folderKey, txIds),
              },
            ]
          );
        }
      }}
      style={{ width: '100%' }}
    >
      {folderTouchable}
    </NativeLiquidMenu>
  );
});
LedgerFolderRow.displayName = 'LedgerFolderRow';

export const ExpenseLedger: React.FC = () => {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<FlatList>(null);
  const {
  accounts,
  categories,
  transactions,
  savingsVaults,
  eventFolders,
  activeAccountFilter,
  smartSearchQuery,
  selectedTransactionIds,
  currencySymbol,
  formatAmount,
  setActiveAccountFilter,
  setSmartSearchQuery,
  toggleSelectTransaction,
  clearSelectedTransactions,
  deleteEventFolder,
  removeTransactions,
  updateTransactionsCategory,
} = useExpenseStore(
  useShallow((s) => ({
    accounts: s.accounts,
    categories: s.categories,
    transactions: s.transactions,
    savingsVaults: s.savingsVaults,
    eventFolders: s.eventFolders,
    activeAccountFilter: s.activeAccountFilter,
    smartSearchQuery: s.smartSearchQuery,
    selectedTransactionIds: s.selectedTransactionIds,
    currencySymbol: s.currencySymbol,
    formatAmount: s.formatAmount,
    setActiveAccountFilter: s.setActiveAccountFilter,
    setSmartSearchQuery: s.setSmartSearchQuery,
    toggleSelectTransaction: s.toggleSelectTransaction,
    clearSelectedTransactions: s.clearSelectedTransactions,
    deleteEventFolder: s.deleteEventFolder,
    removeTransactions: s.removeTransactions,
    updateTransactionsCategory: s.updateTransactionsCategory,
  }))
);

  const [isSelectMode, setIsSelectMode] = useState(false);
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>('All');
  const [editingTx, setEditingTx] = useState<ExpenseTransaction | null>(null);
  const [selectedSplitTx, setSelectedSplitTx] = useState<ExpenseTransaction | null>(null);
  const [isReviewModalVisible, setIsReviewModalVisible] = useState(false);
  const pendingTransactions = useSettingsStore((s) => s.pendingTransactions);
  const [searchDraft, setSearchDraft] = useState(smartSearchQuery);
  const [prevExternalQuery, setPrevExternalQuery] = useState(smartSearchQuery);
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const [isAiCardExpanded, setIsAiCardExpanded] = useState(false);
  const [visibleMonthsCount, setVisibleMonthsCount] = useState(2);
  const isSearchActive = Boolean(smartSearchQuery.trim().length > 0);
  const searchInputRef = useRef<any>(null);
  const accountFilterScrollRef = useRef<any>(null);
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const sym = currencySymbol || '₹';

  // Keep local draft synced only if smartSearchQuery changed externally (e.g. resetAllData / deep link)
  if (smartSearchQuery !== prevExternalQuery) {
    setPrevExternalQuery(smartSearchQuery);
    setSearchDraft(smartSearchQuery);
  }

  useEffect(() => {
    return () => {
      if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    };
  }, []);

  const accountFilterList = useMemo(() => ['All', ...accounts.map((a) => a.name)], [accounts]);

  // O(1) lookup maps to avoid repeated array.find() calls per row
  const { accountById, accountIdByNameLower } = useMemo(() => {
    const byId = new Map<string, string>();
    const byName = new Map<string, string>();
    for (const acc of accounts) {
      byId.set(acc.id, acc.name);
      if (acc.name) byName.set(acc.name.trim().toLowerCase(), acc.id);
    }
    return { accountById: byId, accountIdByNameLower: byName };
  }, [accounts]);

  const categoryById = useMemo(() => {
    const map = new Map<string, ExpenseCategory>();
    for (const c of DEFAULT_INCOME_CATEGORIES) map.set(c.id, c);
    for (const c of categories) map.set(c.id, c);
    return map;
  }, [categories]);

  const vaultById = useMemo(() => {
    const map = new Map<string, SavingsVault>();
    for (const v of savingsVaults || []) map.set(v.id, v);
    return map;
  }, [savingsVaults]);

  const folderById = useMemo(() => {
    const map = new Map<string, EventFolder>();
    for (const f of eventFolders || []) map.set(f.id, f);
    return map;
  }, [eventFolders]);

  const selectedIdSet = useMemo(() => new Set(selectedTransactionIds), [selectedTransactionIds]);

  // Single-pass O(T) account counts instead of O(A * T)
  const accountTxCounts = useMemo(() => {
    const counts: Record<string, number> = { All: transactions.length };
    for (const acc of accounts) {
      counts[acc.name] = 0;
      counts[acc.id] = 0;
    }

    for (const t of transactions) {
      const matchedIds = new Set<string>();
      if (t.accountId && accountById.has(t.accountId)) matchedIds.add(t.accountId);
      if (t.toAccountId && accountById.has(t.toAccountId)) matchedIds.add(t.toAccountId);
      if (t.accountName) {
        const id = accountIdByNameLower.get(t.accountName.trim().toLowerCase());
        if (id) matchedIds.add(id);
      }
      if (t.toAccountName) {
        const id = accountIdByNameLower.get(t.toAccountName.trim().toLowerCase());
        if (id) matchedIds.add(id);
      }
      if (t.accountId) {
        const id = accountIdByNameLower.get(t.accountId.trim().toLowerCase());
        if (id) matchedIds.add(id);
      }
      matchedIds.forEach((id) => {
        counts[id] = (counts[id] || 0) + 1;
        const name = accountById.get(id);
        if (name) counts[name] = (counts[name] || 0) + 1;
      });
    }

    return counts;
  }, [accounts, transactions, accountById, accountIdByNameLower]);

  // Standard HIG tap active tab to scroll to top
  useScrollToTop(scrollRef);

  // Reset scroll to top ONLY when actively switching tabs from another tab
  useFocusEffect(
    useCallback(() => {
      handleTabFocus('ledger', () => {
        scrollRef.current?.scrollToOffset({ offset: 0, animated: false });
      });
    }, [])
  );

  // Scroll active account filter into view when selected
  useEffect(() => {
    if (activeAccountFilter && activeAccountFilter !== 'All') {
      const idx = accountFilterList.findIndex(
        (n) => n.toLowerCase() === activeAccountFilter.toLowerCase()
      );
      if (idx > 0) {
        accountFilterScrollRef.current?.scrollTo({ x: Math.max(0, (idx - 1) * 90), animated: true });
      }
    } else {
      accountFilterScrollRef.current?.scrollTo({ x: 0, animated: true });
    }
  }, [activeAccountFilter, accountFilterList]);

  const commitSearchQuery = useCallback(
    (q: string) => {
      setPrevExternalQuery(q);
      setSmartSearchQuery(q);
    },
    [setSmartSearchQuery]
  );

  const handleSearchChange = useCallback(
    (text: string) => {
      setSearchDraft(text);
      if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
      if (text.trim().length === 0) {
        commitSearchQuery('');
        setIsAiCardExpanded(false);
        return;
      }
      searchDebounceRef.current = setTimeout(() => {
        commitSearchQuery(text);
      }, 160);
    },
    [commitSearchQuery]
  );

  const handleClearSearch = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    setSearchDraft('');
    commitSearchQuery('');
    setIsAiCardExpanded(false);
  }, [commitSearchQuery]);

  const handleSubmitSearch = useCallback(() => {
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    commitSearchQuery(searchDraft);
    Keyboard.dismiss();
    setIsSearchFocused(false);
  }, [searchDraft, commitSearchQuery]);

  const handleDoneSearch = useCallback(() => {
    Haptics.selectionAsync().catch(() => {});
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    if (searchDraft !== smartSearchQuery) {
      commitSearchQuery(searchDraft);
    }
    Keyboard.dismiss();
    searchInputRef.current?.blur();
    setIsSearchFocused(false);
  }, [searchDraft, smartSearchQuery, commitSearchQuery]);

  const handleFocusSearch = useCallback(() => setIsSearchFocused(true), []);
  const handleBlurSearch = useCallback(() => setIsSearchFocused(false), []);

  const handleToggleSelectMode = useCallback(() => {
    Haptics.selectionAsync().catch(() => {});
    if (isSelectMode) {
      clearSelectedTransactions();
      setIsSelectMode(false);
    } else {
      setIsSelectMode(true);
    }
  }, [isSelectMode, clearSelectedTransactions]);

  // Category Actions for Batch Categorization
  const categoryMenuActions: MenuAction[] = useMemo(() => {
    return getUserCategories(categories)
      .map((c) => ({
        id: c.id,
        title: c.name,
        image: 'tag.fill' as any,
      }));
  }, [categories]);

  // Statistical Anomaly / Outlier Calculation (scoped to recent 90 days so it stays fast as history grows)
  const categoryAverages = useMemo(() => {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - 90);
    const cutoffStr = `${cutoff.getFullYear()}-${String(cutoff.getMonth() + 1).padStart(2, '0')}-${String(cutoff.getDate()).padStart(2, '0')}`;
    const byCat = new Map<string, number[]>();

    for (const t of transactions) {
      if (
        t.type !== 'expense' ||
        t.excludeFromBudget ||
        t.vaultId ||
        !t.categoryId ||
        (t.date || '') < cutoffStr
      ) {
        continue;
      }
      const amt = t.split ? (t.split.yourShare ?? t.amount) : t.amount;
      let list = byCat.get(t.categoryId);
      if (!list) {
        list = [];
        byCat.set(t.categoryId, list);
      }
      list.push(amt);
    }

    const map: Record<string, { avg: number; stdDev: number }> = {};
    byCat.forEach((amounts, catId) => {
      if (amounts.length < 2) return;
      const sum = amounts.reduce((acc, a) => acc + a, 0);
      const avg = sum / amounts.length;
      const variance = amounts.reduce((acc, a) => acc + Math.pow(a - avg, 2), 0) / amounts.length;
      map[catId] = { avg, stdDev: Math.sqrt(variance) };
    });
    return map;
  }, [transactions]);

  // Single-pass count of pending receivables/debts for the shortcut badge
  const pendingDebtsCount = useMemo(() => {
    let count = 0;
    for (const tx of transactions) {
      if ((tx.type === 'debt_lend' || tx.type === 'debt_borrow') && !tx.isSettled) {
        count += 1;
      } else if (tx.split && !tx.split.settled) {
        let pendingAmt = 0;
        if (tx.split.friends && tx.split.friends.length > 0) {
          for (const f of tx.split.friends) {
            if (!f.settled) pendingAmt += f.amount;
          }
        } else {
          pendingAmt = tx.split.friendsShare || 0;
        }
        if (pendingAmt > 0) count += 1;
      }
    }
    return count;
  }, [transactions]);

  const hasPendingDebts = pendingDebtsCount > 0;

  const accountFilteredTxs = useMemo(() => {
    if (!activeAccountFilter || activeAccountFilter === 'All') return transactions;
    const matchedAcc = accounts.find(
      (a) => a.id === activeAccountFilter || a.name.toLowerCase() === activeAccountFilter.toLowerCase()
    );
    const filterLower = activeAccountFilter.trim().toLowerCase();
    const matchedNameLower = matchedAcc?.name.trim().toLowerCase();
    return transactions.filter((t) => {
      const txAccNameLower = (t.accountName || '').trim().toLowerCase();
      const txToAccNameLower = (t.toAccountName || '').trim().toLowerCase();
      return (
        (matchedAcc && (t.accountId === matchedAcc.id || t.toAccountId === matchedAcc.id)) ||
        (matchedNameLower && (txAccNameLower === matchedNameLower || txToAccNameLower === matchedNameLower)) ||
        txAccNameLower === filterLower ||
        txToAccNameLower === filterLower ||
        t.accountId === activeAccountFilter
      );
    });
  }, [transactions, accounts, activeAccountFilter]);

  // Run executeSmartQuery ONCE per debounced query (instead of twice per keystroke)
  const aiResult = useMemo(() => {
    if (!smartSearchQuery.trim()) return null;
    return executeSmartQuery(smartSearchQuery, accountFilteredTxs, categories, accounts, sym);
  }, [smartSearchQuery, accountFilteredTxs, categories, accounts, sym]);

  const filteredTxs = useMemo(() => {
    const baseList = aiResult ? aiResult.matchedTransactions : accountFilteredTxs;
    if (selectedCategoryFilter === 'All') return baseList;
    return baseList.filter((t) => {
      if (t.categoryId === selectedCategoryFilter) return true;
      if (selectedCategoryFilter === 'cat_split_return' && Boolean(t.settledTxId?.startsWith('split_settle:'))) return true;
      if (
        selectedCategoryFilter === 'cat_salary' &&
        t.type === 'income' &&
        (!t.categoryId || t.categoryId === 'cat_income' || t.categoryId === 'cat_salary')
      ) {
        return true;
      }
      return false;
    });
  }, [aiResult, accountFilteredTxs, selectedCategoryFilter]);

  // Selected rows that are still visible (skipped when not in select mode)
  const visibleSelectedIds = useMemo(() => {
    if (!isSelectMode || selectedTransactionIds.length === 0) return EMPTY_STRING_ARRAY;
    const visible = new Set(filteredTxs.map((t) => t.id));
    return selectedTransactionIds.filter((id) => visible.has(id));
  }, [isSelectMode, filteredTxs, selectedTransactionIds]);

  const categoryFilterDropdownActions: MenuAction[] = useMemo(() => {
    const isAll = selectedCategoryFilter === 'All';
    const expenseCats = getUserCategories(categories);
    const incomeCats = DEFAULT_INCOME_CATEGORIES;

    return [
      {
        id: 'All',
        title: 'All Categories',
        image: 'tag.fill' as any,
        state: isAll ? 'on' : 'off',
      },
      ...expenseCats.map((c) => ({
        id: c.id,
        title: c.name,
        image: 'tag' as any,
        state: (selectedCategoryFilter === c.id ? 'on' : 'off') as 'on' | 'off',
      })),
      ...incomeCats.map((c) => {
        let sfImage = 'dollarsign.circle';
        if (c.id === 'cat_salary') sfImage = 'briefcase';
        else if (c.id === 'cat_freelance') sfImage = 'laptopcomputer';
        else if (c.id === 'cat_invest') sfImage = 'chart.line.uptrend.xyaxis';
        else if (c.id === 'cat_bonus') sfImage = 'gift';
        else if (c.id === 'cat_rental') sfImage = 'house';
        else if (c.id === 'cat_refund') sfImage = 'arrow.triangle.2.circlepath';
        return {
          id: c.id,
          title: c.name,
          image: sfImage as any,
          state: (selectedCategoryFilter === c.id ? 'on' : 'off') as 'on' | 'off',
        };
      }),
      {
        id: 'cat_split_return',
        title: 'Split Received',
        image: 'arrow.triangle.swap' as any,
        state: (selectedCategoryFilter === 'cat_split_return' ? 'on' : 'off') as 'on' | 'off',
      },
    ];
  }, [categories, selectedCategoryFilter]);

  const getCategoryObj = useCallback(
    (catId?: string, type?: string): ExpenseCategory => {
      if (catId) {
        const hit = categoryById.get(catId);
        if (hit) return hit;
      }
      if (
        type === 'income' ||
        catId?.includes('income') ||
        catId?.includes('salary') ||
        catId?.includes('bonus') ||
        catId?.includes('freelance') ||
        catId?.includes('invest')
      ) {
        return FALLBACK_SALARY_CAT;
      }
      return categoryById.get('cat_misc') || FALLBACK_GENERAL_CAT;
    },
    [categoryById]
  );

  const getAccountName = useCallback(
    (accId?: string, fallbackName?: string) => {
      if (!accId) return fallbackName || '';
      const accName = accountById.get(accId);
      if (accName) return accName;
      return fallbackName || accId.replace(/^acc_/, '').toUpperCase();
    },
    [accountById]
  );

  // Sort All Transactions Strictly Reverse-Chronologically (Newest Date First, Newest Added First)
  const sortedFilteredTxs = useMemo(() => {
    // The store keeps its primary transaction array ordered. Keep that reference
    // on the common unfiltered path; retain the sort fallback for legacy data.
    if (filteredTxs === transactions) {
      let isSorted = true;
      for (let i = 1; i < transactions.length; i += 1) {
        if (compareTransactions(transactions[i - 1], transactions[i]) > 0) {
          isSorted = false;
          break;
        }
      }
      if (isSorted) return transactions;
    }
    return [...filteredTxs].sort(compareTransactions);
  }, [filteredTxs, transactions]);

  const hasActiveFilter =
    isSearchActive || activeAccountFilter !== 'All' || selectedCategoryFilter !== 'All';

  const availableMonthCount = useMemo(() => {
    if (hasActiveFilter) return 0;
    const monthKeys = new Set<string>();
    for (const tx of sortedFilteredTxs) {
      const monthKey = (tx.date || '').slice(0, 7) || 'other';
      monthKeys.add(monthKey);
    }
    return monthKeys.size;
  }, [hasActiveFilter, sortedFilteredTxs]);

  // Group visible transactions by date and folder; older months are deferred until requested.
  const dateGroups: LedgerDateGroup[] = useMemo(() => {
    const groupsMap = new Map<string, { dateHeading: string; items: LedgerGroupItem[] }>();
    const monthStatsMap = new Map<string, LedgerMonthStats>();

    const visibleMonthKeys = new Set<string>();
    for (const tx of sortedFilteredTxs) {
      const rawDate = tx.date || '';
      const dateKey = rawDate.slice(0, 10);
      const monthKey = rawDate.slice(0, 7) || 'other';

      if (!hasActiveFilter && !visibleMonthKeys.has(monthKey)) {
        visibleMonthKeys.add(monthKey);
        if (visibleMonthKeys.size > visibleMonthsCount) break;
      }

      const dateHeading = formatCachedDateHeading(dateKey, rawDate);

      // Accumulate monthly stats
      if (!monthStatsMap.has(monthKey)) {
        monthStatsMap.set(monthKey, {
          monthKey,
          monthHeading: formatCachedMonthHeading(monthKey),
          txnCount: 0,
          totalSpent: 0,
          totalSalary: 0,
        });
      }
      const mStat = monthStatsMap.get(monthKey)!;
      mStat.txnCount += 1;

      if (tx.type === 'expense') {
        const share = tx.split ? tx.split.yourShare : tx.amount;
        mStat.totalSpent += share;
      } else if (tx.type === 'income') {
        if (tx.categoryId === 'cat_salary' || (!tx.categoryId && tx.note?.toLowerCase().includes('salary'))) {
          mStat.totalSalary += tx.amount;
        }
      }

      if (!groupsMap.has(dateKey)) {
        groupsMap.set(dateKey, { dateHeading, items: [] });
      }

      const currentGroup = groupsMap.get(dateKey)!;
      const folderKey = tx.folderId || (tx.folderName ? `name_${tx.folderName.toLowerCase()}` : null);

      if (folderKey) {
        const existing = currentGroup.items.find(
          (item) => item.type === 'folder' && item.folderKey === folderKey
        );
        const folderObj = tx.folderId ? folderById.get(tx.folderId) : undefined;
        const folderName = folderObj?.name || tx.folderName || 'Event';
        const folderEmoji = folderObj?.emoji || '🌴';

        if (existing && existing.folderTxs) {
          existing.folderTxs.push(tx);
          existing.folderTotal = (existing.folderTotal || 0) + (tx.type === 'expense' ? (tx.split ? tx.split.yourShare : tx.amount) : 0);
        } else {
          currentGroup.items.push({
            type: 'folder',
            folderKey,
            folderName,
            folderEmoji,
            folderTxs: [tx],
            folderTotal: tx.type === 'expense' ? (tx.split ? tx.split.yourShare : tx.amount) : 0,
          });
        }
      } else {
        currentGroup.items.push({
          type: 'single',
          tx,
        });
      }
    }

    // Return as array sorted strictly by ISO date descending (newest at top)
    const sortedEntries = Array.from(groupsMap.entries()).sort((a, b) => b[0].localeCompare(a[0]));

    return sortedEntries.map(([dateKey, val], idx) => {
      const monthKey = dateKey.slice(0, 7) || 'other';
      const prevMonthKey = idx > 0 ? sortedEntries[idx - 1][0].slice(0, 7) || 'other' : '';
      const isFirstInMonth = monthKey !== prevMonthKey;

      return {
        dateKey,
        dateHeading: val.dateHeading,
        monthKey,
        isFirstInMonth,
        monthStats: isFirstInMonth ? monthStatsMap.get(monthKey) || null : null,
        items: val.items,
      };
    });
  }, [hasActiveFilter, sortedFilteredTxs, folderById, visibleMonthsCount]);

  const displayedDateGroups = dateGroups;
  const hiddenMonthsCount = hasActiveFilter
    ? 0
    : Math.max(0, availableMonthCount - visibleMonthsCount);

  const handleOpenTxDetails = useCallback(
    (txId: string) => {
      router.push(`/transaction/${txId}`);
    },
    [router]
  );

  const handleEditTx = useCallback((tx: ExpenseTransaction) => {
    setEditingTx(tx);
  }, []);

  const handleEnterSelectWithTx = useCallback(
    (txId: string) => {
      setIsSelectMode(true);
      if (!selectedIdSet.has(txId)) {
        toggleSelectTransaction(txId);
      }
    },
    [selectedIdSet, toggleSelectTransaction]
  );

  const handleDeleteTx = useCallback(
    (txId: string) => {
      Alert.alert('Delete transaction?', 'This removes it and updates your account balance.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => removeTransactions([txId]) },
      ]);
    },
    [removeTransactions]
  );

  const handleOpenFolder = useCallback(
    (folderKey: string, folderName: string, folderEmoji: string) => {
      router.push({
        pathname: '/folder/[id]',
        params: {
          id: folderKey,
          name: folderName,
          emoji: folderEmoji,
        },
      });
    },
    [router]
  );

  const handleToggleSelectFolder = useCallback(
    (txIds: string[], isAllSelected: boolean) => {
      for (const id of txIds) {
        if (isAllSelected) {
          if (selectedIdSet.has(id)) toggleSelectTransaction(id);
        } else {
          if (!selectedIdSet.has(id)) toggleSelectTransaction(id);
        }
      }
    },
    [selectedIdSet, toggleSelectTransaction]
  );

  const handleEnterSelectWithFolder = useCallback(
    (txIds: string[]) => {
      setIsSelectMode(true);
      for (const id of txIds) {
        if (!selectedIdSet.has(id)) toggleSelectTransaction(id);
      }
    },
    [selectedIdSet, toggleSelectTransaction]
  );

  const handleDeleteFolderAndTxs = useCallback(
    (folderKey: string, txIds: string[]) => {
      removeTransactions(txIds);
      deleteEventFolder(folderKey);
    },
    [removeTransactions, deleteEventFolder]
  );

  const keyExtractor = useCallback((item: LedgerDateGroup) => item.dateKey, []);

  const renderDateGroupItem = useCallback(
    ({ item }: { item: LedgerDateGroup }) => (
      <View style={styles.dateGroupContainer}>
        {/* Month Banner at top of each month */}
        {item.isFirstInMonth && item.monthStats && (
          <View style={styles.monthHeaderCard}>
            <View style={styles.monthHeaderLeft}>
              <AppText style={styles.monthHeaderTitle}>{item.monthStats.monthHeading}</AppText>
              <AppText style={styles.monthHeaderSubtitle}>
                {item.monthStats.txnCount} transaction{item.monthStats.txnCount !== 1 ? 's' : ''}
              </AppText>
            </View>
            <View style={styles.monthHeaderRight}>
              <View style={styles.monthStatPillSpent}>
                <AppText style={styles.monthStatLabelSpent}>SPENT</AppText>
                <AppText style={styles.monthStatValueSpent}>
                  {sym}{item.monthStats.totalSpent.toLocaleString('en-IN')}
                </AppText>
              </View>
              {item.monthStats.totalSalary > 0 && (
                <View style={styles.monthStatPillIncome}>
                  <AppText style={styles.monthStatLabelIncome}>SALARY</AppText>
                  <AppText style={styles.monthStatValueIncome}>
                    {sym}{item.monthStats.totalSalary.toLocaleString('en-IN')}
                  </AppText>
                </View>
              )}
            </View>
          </View>
        )}

        {/* Apple Dark Floating Date Header Pill */}
        <View style={styles.dateHeaderPillWrapper}>
          <View style={styles.dateHeaderPill}>
            <AppText style={styles.dateHeadingText}>{item.dateHeading}</AppText>
          </View>
        </View>

        {/* Group Card */}
        <View style={styles.groupCard}>
          {item.items.map((subItem, idx) => {
            const isLast = idx === item.items.length - 1;
            if (subItem.type === 'folder' && subItem.folderKey && subItem.folderTxs) {
              const isAllSelected =
                isSelectMode &&
                subItem.folderTxs.length > 0 &&
                subItem.folderTxs.every((t) => selectedIdSet.has(t.id));
              return (
                <LedgerFolderRow
                  key={subItem.folderKey}
                  folderKey={subItem.folderKey}
                  folderName={subItem.folderName || 'Event'}
                  folderEmoji={subItem.folderEmoji || '🌴'}
                  folderTxs={subItem.folderTxs}
                  folderTotal={subItem.folderTotal || 0}
                  isLast={isLast}
                  isSelectMode={isSelectMode}
                  isAllSelected={isAllSelected}
                  sym={sym}
                  onOpenFolder={handleOpenFolder}
                  onToggleSelectFolder={handleToggleSelectFolder}
                  onEnterSelectWithFolder={handleEnterSelectWithFolder}
                  onDissolveFolder={deleteEventFolder}
                  onDeleteFolderAndTxs={handleDeleteFolderAndTxs}
                />
              );
            } else if (subItem.tx) {
              const tx = subItem.tx;
              const cat = getCategoryObj(tx.categoryId, tx.type);
              const catStats = categoryAverages[tx.categoryId];
              const effectivePersonalAmt = tx.split ? (tx.split.yourShare ?? tx.amount) : tx.amount;
              const isOutlier = Boolean(
                tx.type === 'expense' &&
                  !tx.excludeFromBudget &&
                  !tx.vaultId &&
                  !tx.goalFundedAmount &&
                  catStats &&
                  catStats.stdDev > 25 &&
                  effectivePersonalAmt > catStats.avg + 1.8 * catStats.stdDev
              );
              return (
                <LedgerTransactionRow
                  key={tx.id}
                  tx={tx}
                  cat={cat}
                  fromAccountLabel={getAccountName(tx.accountId, tx.accountName)}
                  toAccountLabel={getAccountName(tx.toAccountId, tx.toAccountName)}
                  vaultObj={tx.vaultId ? vaultById.get(tx.vaultId) || null : null}
                  isLast={isLast}
                  isSelectMode={isSelectMode}
                  isSelected={isSelectMode && selectedIdSet.has(tx.id)}
                  isOutlier={isOutlier}
                  sym={sym}
                  formatAmount={formatAmount}
                  onOpenDetails={handleOpenTxDetails}
                  onToggleSelect={toggleSelectTransaction}
                  onEdit={handleEditTx}
                  onEnterSelectWithTx={handleEnterSelectWithTx}
                  onDelete={handleDeleteTx}
                />
              );
            }
            return null;
          })}
        </View>
      </View>
    ),
    [
      sym,
      isSelectMode,
      selectedIdSet,
      getCategoryObj,
      getAccountName,
      vaultById,
      categoryAverages,
      formatAmount,
      handleOpenTxDetails,
      toggleSelectTransaction,
      handleEditTx,
      handleEnterSelectWithTx,
      handleDeleteTx,
      handleOpenFolder,
      handleToggleSelectFolder,
      handleEnterSelectWithFolder,
      deleteEventFolder,
      handleDeleteFolderAndTxs,
    ]
  );

  const renderEmptyList = useMemo(
    () => (
      <View style={styles.emptyStateContainer}>
        <View style={styles.emptyIconCircle}>
          <Search size={22} color={expenseColors.textMuted} />
        </View>
        <AppText style={styles.emptyStateTitle}>
          {smartSearchQuery ? 'No matching transactions' : 'No transactions found'}
        </AppText>
        <AppText style={styles.emptyStateSubtitle}>
          {smartSearchQuery
            ? `No transactions matched "${smartSearchQuery}".`
            : 'Try adjusting your account selection or add a new transaction.'}
        </AppText>
        {smartSearchQuery.length > 0 && (
          <TouchableOpacity
            style={styles.clearSearchBtn}
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              handleClearSearch();
            }}
            activeOpacity={0.8}
          >
            <AppText style={styles.clearSearchBtnText}>Clear Search</AppText>
          </TouchableOpacity>
        )}
        {activeAccountFilter !== 'All' && (
          <TouchableOpacity
            style={[styles.clearSearchBtn, { marginTop: 8 }]}
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              setActiveAccountFilter('All');
            }}
            activeOpacity={0.8}
          >
            <AppText style={styles.clearSearchBtnText}>Show All Accounts</AppText>
          </TouchableOpacity>
        )}
        {selectedCategoryFilter !== 'All' && (
          <TouchableOpacity
            style={[styles.clearSearchBtn, { marginTop: 8 }]}
            onPress={() => {
              Haptics.selectionAsync().catch(() => {});
              setSelectedCategoryFilter('All');
            }}
            activeOpacity={0.8}
          >
            <AppText style={styles.clearSearchBtnText}>Reset Category Filter</AppText>
          </TouchableOpacity>
        )}
      </View>
    ),
    [
      smartSearchQuery,
      activeAccountFilter,
      selectedCategoryFilter,
      handleClearSearch,
      setActiveAccountFilter,
    ]
  );

  return (
    <View style={styles.screenContainer}>
      {/* Top Safe Area Background */}
      <View style={{ height: insets.top, backgroundColor: expenseColors.bgPrimary, zIndex: 10 }} />

      {/* ── FIXED TOP SECTION (Header, Smart Search, Bank Filters, Receivables Summary) ── */}
      <View style={styles.fixedTopSection}>
        {/* Top Header Row */}
        <View style={styles.headerRow}>
          <TouchableOpacity
            onPress={handleToggleSelectMode}
            activeOpacity={0.7}
            style={styles.headerTextBtn}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
          >
            <AppText style={styles.headerTextBtnLabel}>
              {isSelectMode ? 'Done' : 'Select'}
            </AppText>
          </TouchableOpacity>

          <View style={styles.titleContainer}>
            <AppText style={styles.titleThe}>THE </AppText>
            <AppText style={styles.titleLedger}>LEDGER</AppText>
          </View>

          {/* Right Header: Pending Bank Alerts Pill or Spacer */}
          {pendingTransactions && pendingTransactions.length > 0 && !isSelectMode ? (
            <TouchableOpacity
              style={styles.headerAlertPill}
              activeOpacity={0.75}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                setIsReviewModalVisible(true);
              }}
            >
              <Smartphone size={12} color={expenseColors.accentPeach} strokeWidth={1.75} />
              <AppText style={styles.headerAlertText}>
                {pendingTransactions.length} new
              </AppText>
            </TouchableOpacity>
          ) : (
            <View style={styles.headerRightSpacer} />
          )}
        </View>

        {/* Smart Search Card (Isolated memoized component so 4s placeholder timer never re-renders FlatList) */}
        <RotatingSearchBox
          value={searchDraft}
          isFocused={isSearchFocused}
          inputRef={searchInputRef}
          onChangeText={handleSearchChange}
          onClear={handleClearSearch}
          onFocus={handleFocusSearch}
          onBlur={handleBlurSearch}
          onSubmit={handleSubmitSearch}
          onDone={handleDoneSearch}
        />

        {/* Compact Search Summary Bar */}
        {aiResult && isSearchActive && (
          <View style={styles.aiResultWrapper}>
            <TouchableOpacity
              style={[
                styles.aiCompactPill,
                isAiCardExpanded && styles.aiCompactPillExpanded,
              ]}
              activeOpacity={0.8}
              onPress={() => {
                Haptics.selectionAsync().catch(() => {});
                setIsAiCardExpanded((prev) => !prev);
              }}
            >
              <View style={styles.aiCompactLeft}>
                <View style={styles.aiSparkleIconBox}>
                  <BarChart2 size={12} color={expenseColors.accentPeach} strokeWidth={1.75} />
                </View>
                <AppText style={styles.aiCompactSummaryText} numberOfLines={1}>
                  {aiResult.metrics.find((m) => m.label === 'NET DUE' || m.label === 'NET PAYABLE') ? (
                    `${aiResult.detectedCriteria.friendName ? `${aiResult.detectedCriteria.friendName} · ` : ''}${aiResult.metrics.find((m) => m.label === 'NET DUE' || m.label === 'NET PAYABLE')?.sublabel} (${aiResult.metrics.find((m) => m.label === 'NET DUE' || m.label === 'NET PAYABLE')?.value})`
                  ) : (
                    <>
                      {aiResult.matchedTransactions.length} {aiResult.matchedTransactions.length === 1 ? 'match' : 'matches'}
                      {aiResult.metrics.find((m) => m.label === 'TOTAL') ? ` · Total ${aiResult.metrics.find((m) => m.label === 'TOTAL')?.value}` : ''}
                      {aiResult.metrics.find((m) => m.label === 'AVG') ? ` · Avg ${aiResult.metrics.find((m) => m.label === 'AVG')?.value}` : ''}
                    </>
                  )}
                </AppText>
              </View>
              <View style={styles.aiCompactRight}>
                <AppText style={styles.aiCompactDetailsBtnText}>
                  {isAiCardExpanded ? 'Less' : 'Details'}
                </AppText>
                <ChevronDown
                  size={12}
                  color={expenseColors.accentPeach}
                  style={{
                    transform: [{ rotate: isAiCardExpanded ? '180deg' : '0deg' }],
                  }}
                />
              </View>
            </TouchableOpacity>

            {/* Expanded Summary Breakdown (50/50 Metric Tiles) */}
            {isAiCardExpanded && (
              <View style={styles.aiExpandedDetailCard}>
                {/* Detected Criteria Tags */}
                {aiResult.detectedCriteria.filterTags && aiResult.detectedCriteria.filterTags.length > 0 && (
                  <View style={styles.detectedTagsRow}>
                    {aiResult.detectedCriteria.filterTags.map((tag) => (
                      <View key={tag.id} style={styles.detectedTagPill}>
                        <AppText style={styles.detectedTagText}>{tag.label}</AppText>
                      </View>
                    ))}
                  </View>
                )}

                <AppText style={styles.aiAnswerText}>{aiResult.naturalLanguageAnswer}</AppText>

                {aiResult.metrics.length > 0 && (
                  <View style={styles.aiMetricsRow}>
                    {aiResult.metrics.map((m) => (
                      <View
                        key={m.label}
                        style={[
                          styles.metricPill,
                          aiResult.metrics.length === 1 && { flexBasis: '100%' },
                        ]}
                      >
                        <AppText style={styles.metricLabel}>
                          {m.label.charAt(0) + m.label.slice(1).toLowerCase()}
                        </AppText>
                        <AppText style={styles.metricValue}>{m.value}</AppText>
                      </View>
                    ))}
                  </View>
                )}
              </View>
            )}
          </View>
        )}

        {/* Account Filters Row (All, HDFC, Slice, Cash...) - Only in Browse Mode */}
        {!isSearchActive && (
          <View>
            <ScrollView
              ref={accountFilterScrollRef}
              horizontal
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.filterScrollContainer}
              style={styles.filterScrollView}
            >
              {accountFilterList.map((filterName) => {
                const isActive = activeAccountFilter.toLowerCase() === filterName.toLowerCase();
                const count = accountTxCounts[filterName] ?? 0;
                const displayText = filterName === 'All'
                  ? `All (${transactions.length})`
                  : `${filterName} (${count})`;

                return (
                  <TouchableOpacity
                    key={filterName}
                    style={[
                      styles.filterPill,
                      isActive ? styles.filterPillActive : styles.filterPillInactive,
                    ]}
                    activeOpacity={0.7}
                    onPress={() => {
                      Keyboard.dismiss();
                      setIsSearchFocused(false);
                      Haptics.selectionAsync().catch(() => {});
                      if (isActive && filterName !== 'All') {
                        setActiveAccountFilter('All');
                      } else {
                        setActiveAccountFilter(filterName);
                      }
                    }}
                  >
                    <AppText
                      style={[
                        styles.filterPillText,
                        isActive ? styles.filterTextActive : styles.filterTextInactive,
                      ]}
                    >
                      {displayText}
                    </AppText>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        )}

        {/* Compact Category Filter Dropdown & Pending Dues Shortcut - Only in Browse Mode */}
        {!isSearchActive && (
          <View style={styles.categoryFilterRow}>
            <View style={styles.categoryFilterLeftGroup}>
              <NativeLiquidMenu
                title="Filter by Category"
                actions={categoryFilterDropdownActions}
                onSelect={(catId) => {
                  Haptics.selectionAsync().catch(() => {});
                  setSelectedCategoryFilter(catId);
                }}
                style={{ alignSelf: 'flex-start' }}
              >
                {Platform.OS === 'ios' && isGlassEffectAPIAvailable() ? (
                  <GlassView
                    style={[styles.categoryFilterTrigger, styles.categoryFilterTriggerGlass]}
                    isInteractive={true}
                    glassEffectStyle="regular"
                    colorScheme="dark"
                    tintColor={selectedCategoryFilter !== 'All' ? 'rgba(248, 177, 149, 0.22)' : undefined}
                  >
                    <View style={styles.categoryFilterTriggerLeft}>
                      <Tag size={13} color={selectedCategoryFilter !== 'All' ? expenseColors.accentPeach : '#8E919D'} />
                      <AppText
                        style={[
                          styles.categoryFilterTriggerText,
                          selectedCategoryFilter !== 'All' && styles.categoryFilterTriggerTextActive,
                        ]}
                        numberOfLines={1}
                      >
                        {selectedCategoryFilter === 'All'
                          ? 'All categories'
                          : getCategoryObj(selectedCategoryFilter)?.name || 'Category'}
                      </AppText>
                    </View>
                    <ChevronDown size={13} color={selectedCategoryFilter !== 'All' ? expenseColors.accentPeach : '#8E919D'} />
                  </GlassView>
                ) : (
                  <View style={[styles.categoryFilterTrigger, selectedCategoryFilter !== 'All' && styles.categoryFilterTriggerActive]}>
                    <View style={styles.categoryFilterTriggerLeft}>
                      <Tag size={13} color={selectedCategoryFilter !== 'All' ? expenseColors.accentPeach : '#8E919D'} />
                      <AppText
                        style={[
                          styles.categoryFilterTriggerText,
                          selectedCategoryFilter !== 'All' && styles.categoryFilterTriggerTextActive,
                        ]}
                        numberOfLines={1}
                      >
                        {selectedCategoryFilter === 'All'
                          ? 'All categories'
                          : getCategoryObj(selectedCategoryFilter)?.name || 'Category'}
                      </AppText>
                    </View>
                    <ChevronDown size={13} color={selectedCategoryFilter !== 'All' ? expenseColors.accentPeach : '#8E919D'} />
                  </View>
                )}
              </NativeLiquidMenu>

              {selectedCategoryFilter !== 'All' && (
                <TouchableOpacity
                  style={Platform.OS === 'ios' && isGlassEffectAPIAvailable() ? styles.glassButtonTouchWrap : styles.clearCategoryPill}
                  activeOpacity={0.75}
                  onPress={() => {
                    Haptics.selectionAsync().catch(() => {});
                    setSelectedCategoryFilter('All');
                  }}
                >
                  {Platform.OS === 'ios' && isGlassEffectAPIAvailable() ? (
                    <GlassView
                      style={[styles.clearCategoryPill, styles.clearCategoryPillGlass]}
                      isInteractive={true}
                      glassEffectStyle="regular"
                      colorScheme="dark"
                    >
                      <AppText style={styles.clearCategoryPillText}>Reset</AppText>
                      <X size={11} color={expenseColors.accentPeach} />
                    </GlassView>
                  ) : (
                    <>
                      <AppText style={styles.clearCategoryPillText}>Reset</AppText>
                      <X size={11} color={expenseColors.accentPeach} />
                    </>
                  )}
                </TouchableOpacity>
              )}
            </View>

            {/* Pending Dues / Debts Compact Shortcut Button on Right */}
            {hasPendingDebts && !isSelectMode && (
              <TouchableOpacity
                style={Platform.OS === 'ios' && isGlassEffectAPIAvailable() ? styles.glassButtonTouchWrap : styles.pendingDebtShortcutBtn}
                activeOpacity={0.75}
                onPress={() => {
                  Keyboard.dismiss();
                  setIsSearchFocused(false);
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                  router.push('/receivables');
                }}
              >
                {Platform.OS === 'ios' && isGlassEffectAPIAvailable() ? (
                  <GlassView
                    style={[styles.pendingDebtShortcutBtn, styles.pendingDebtShortcutGlass]}
                    isInteractive={true}
                    glassEffectStyle="regular"
                    colorScheme="dark"
                    tintColor="rgba(248, 177, 149, 0.16)"
                  >
                    <HandCoins size={12} color={expenseColors.accentPeach} strokeWidth={1.75} />
                    <AppText style={styles.pendingDebtShortcutText}>
                      {pendingDebtsCount} due
                    </AppText>
                    <ChevronRight size={11} color={expenseColors.accentPeach} />
                  </GlassView>
                ) : (
                  <>
                    <HandCoins size={12} color={expenseColors.accentPeach} strokeWidth={1.75} />
                    <AppText style={styles.pendingDebtShortcutText}>
                      {pendingDebtsCount} due
                    </AppText>
                    <ChevronRight size={11} color={expenseColors.accentPeach} />
                  </>
                )}
              </TouchableOpacity>
            )}
          </View>
        )}

      </View>

      {/* ── VIRTUALIZED INDEPENDENT SCROLLABLE TRANSACTIONS LIST ── */}
      <View style={{ flex: 1 }}>
        <FlatList
          ref={scrollRef}
          data={displayedDateGroups}
          keyExtractor={keyExtractor}
          renderItem={renderDateGroupItem}
          ListEmptyComponent={renderEmptyList}
          ListFooterComponent={
            hiddenMonthsCount > 0 ? (
              <TouchableOpacity
                style={styles.loadMoreMonthsBtn}
                activeOpacity={0.75}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  setVisibleMonthsCount((prev) => prev + 3);
                }}
              >
                <AppText style={styles.loadMoreMonthsText}>
                  Show older months ({hiddenMonthsCount} more)
                </AppText>
              </TouchableOpacity>
            ) : undefined
          }
          style={styles.transactionsScroll}
          contentContainerStyle={[
            styles.transactionsScrollContent,
            {
              paddingTop: 8,
              paddingBottom: insets.bottom + (isSelectMode ? 150 : 80),
            },
          ]}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          onScrollBeginDrag={() => {
            Keyboard.dismiss();
            setIsSearchFocused(false);
          }}
          showsVerticalScrollIndicator={false}
          initialNumToRender={5}
          maxToRenderPerBatch={5}
          updateCellsBatchingPeriod={32}
          windowSize={5}
          removeClippedSubviews={Platform.OS === 'android'}
        />
      </View>

      {/* ── FIXED BOTTOM ACTION BAR IN SELECTION MODE ── */}
      {isSelectMode && (
        <View style={[styles.bottomActionBarContainer, { bottom: insets.bottom + 64 }]}>
          {/* Left: Selected Count */}
          <AppText style={styles.selectedCountText}>
            {visibleSelectedIds.length} Selected
          </AppText>

          {/* Right Action Buttons: Delete, Category, X */}
          <View style={styles.actionBarRightButtons}>
            {/* Delete Action Button */}
            <TouchableOpacity
              style={[
                styles.deleteActionButton,
                visibleSelectedIds.length === 0 && { opacity: 0.5 },
              ]}
              disabled={visibleSelectedIds.length === 0}
              onPress={() => {
                if (visibleSelectedIds.length > 0) {
                  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
                  const ids = [...visibleSelectedIds];
                  Alert.alert(
                    `Delete ${ids.length} transaction${ids.length === 1 ? '' : 's'}?`,
                    'They will be removed and your account balances updated.',
                    [
                      { text: 'Cancel', style: 'cancel' },
                      {
                        text: 'Delete',
                        style: 'destructive',
                        onPress: () => {
                          removeTransactions(ids);
                          clearSelectedTransactions();
                          setIsSelectMode(false);
                        },
                      },
                    ]
                  );
                }
              }}
              activeOpacity={0.8}
            >
              <Trash2 size={13} color="#FFFFFF" />
              <AppText style={styles.deleteActionButtonText}>Delete</AppText>
            </TouchableOpacity>

            {/* Category Action Menu Button */}
            <NativeLiquidMenu
              title="Assign Category"
              actions={categoryMenuActions}
              style={{ alignSelf: 'flex-start' }}
              onSelect={(catId) => {
                if (visibleSelectedIds.length > 0) {
                  // Only expenses have a category; don't report success for income, transfers or debts
                  const chosen = new Set(visibleSelectedIds);
                  const eligible = transactions.filter((t) => chosen.has(t.id) && t.type === 'expense').map((t) => t.id);
                  if (eligible.length === 0) {
                    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
                    Alert.alert('Nothing to change', 'Only expenses can be moved to a category.');
                    return;
                  }
                  updateTransactionsCategory(eligible, catId);
                  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
                  clearSelectedTransactions();
                  setIsSelectMode(false);
                } else {
                  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
                }
              }}
            >
              <View
                style={[
                  styles.categoryActionButton,
                  selectedTransactionIds.length === 0 && { opacity: 0.5 },
                ]}
              >
                <Tag size={13} color="#FFFFFF" />
                <AppText style={styles.categoryActionButtonText}>Category</AppText>
              </View>
            </NativeLiquidMenu>

            {/* Close / X Icon Button */}
            <TouchableOpacity
              style={styles.closeActionButton}
              onPress={handleToggleSelectMode}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <X size={18} color="#A0A5B5" />
            </TouchableOpacity>
          </View>
        </View>
      )}

      {editingTx && (
        <AddTransactionModal
          visible={!!editingTx}
          initialTransaction={editingTx}
          onClose={() => setEditingTx(null)}
        />
      )}

      {selectedSplitTx && (
        <SplitDetailsModal
          visible={selectedSplitTx !== null}
          transaction={selectedSplitTx}
          onClose={() => setSelectedSplitTx(null)}
          onEdit={(tx) => {
            setSelectedSplitTx(null);
            setEditingTx(tx);
          }}
        />
      )}

      <ReviewPendingModal
        visible={isReviewModalVisible}
        onClose={() => setIsReviewModalVisible(false)}
      />

    </View>
  );
};

const styles = StyleSheet.create({
  headerAlertPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#171920',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
  },
  headerAlertText: {
    color: expenseColors.accentPeach,
    fontSize: 11,
    fontWeight: '600',
  },
  screenContainer: {
    flex: 1,
    backgroundColor: expenseColors.bgPrimary,
  },
  fixedTopSection: {
    backgroundColor: expenseColors.bgPrimary,
    zIndex: 5,
  },
  transactionsScroll: {
    flex: 1,
  },
  transactionsScrollContent: {
    flexGrow: 1,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 18,
  },
  headerTextBtn: {
    minWidth: 60,
    justifyContent: 'center',
  },
  headerTextBtnLabel: {
    color: expenseColors.accentPeach,
    fontSize: 15,
    fontWeight: '500',
  },
  titleContainer: {
    flexDirection: 'row',
    alignItems: 'baseline',
  },
  titleThe: {
    color: expenseColors.textPrimary,
    fontSize: 24,
    lineHeight: 30,
    fontStyle: 'italic',
    fontFamily: Platform.select({ ios: 'Georgia', android: 'serif', default: 'serif' }),
    letterSpacing: 0.5,
  },
  titleLedger: {
    color: expenseColors.textPrimary,
    fontSize: 24,
    lineHeight: 30,
    fontWeight: '800',
    letterSpacing: 1.5,
  },
  headerRightSpacer: {
    minWidth: 60,
  },
  smartSearchCard: {
    marginHorizontal: 16,
    marginBottom: 12,
  },
  inputContainer: {
    backgroundColor: '#171920',
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
  },
  inputContainerFocused: {
    borderColor: 'rgba(248, 177, 149, 0.4)',
    backgroundColor: '#1B1E27',
  },
  searchInput: {
    flex: 1,
    color: expenseColors.textPrimary,
    fontSize: 14,
    padding: 0,
  },
  clearBtn: {
    padding: 4,
    marginRight: 4,
  },
  doneDismissBtn: {
    backgroundColor: 'rgba(248, 177, 149, 0.14)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    marginLeft: 4,
  },
  doneDismissText: {
    color: expenseColors.accentPeach,
    fontSize: 12,
    fontWeight: '600',
  },
  presetsWrapper: {
    marginBottom: 10,
  },
  presetsScrollContent: {
    paddingHorizontal: 16,
    gap: 8,
  },
  searchPresetPill: {
    backgroundColor: '#1C1E28',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  searchPresetText: {
    color: '#D1D3DC',
    fontSize: 12,
    fontWeight: '600',
  },
  detectedTagsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 10,
  },
  detectedTagPill: {
    backgroundColor: 'rgba(235, 178, 154, 0.16)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(235, 178, 154, 0.3)',
  },
  detectedTagText: {
    color: '#FFD7C7',
    fontSize: 11,
    fontWeight: '700',
  },
  aiResultWrapper: {
    marginHorizontal: 16,
    marginBottom: 10,
  },
  aiCompactPill: {
    backgroundColor: '#171920',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  aiCompactPillExpanded: {
    borderBottomLeftRadius: 4,
    borderBottomRightRadius: 4,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    backgroundColor: '#1B1E27',
  },
  aiCompactLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    marginRight: 8,
  },
  aiSparkleIconBox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  aiCompactSummaryText: {
    color: '#EDEDED',
    fontSize: 12,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
    flex: 1,
  },
  aiCompactRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  aiCompactDetailsBtnText: {
    color: expenseColors.accentPeach,
    fontSize: 12,
    fontWeight: '600',
  },
  aiExpandedDetailCard: {
    backgroundColor: '#171920',
    borderWidth: 1,
    borderTopWidth: 0,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    borderBottomLeftRadius: 14,
    borderBottomRightRadius: 14,
    padding: 14,
    paddingTop: 12,
  },
  aiInsightCard: {
    backgroundColor: 'rgba(235, 178, 154, 0.08)',
    marginHorizontal: 16,
    marginBottom: 14,
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(235, 178, 154, 0.35)',
  },
  aiInsightTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  aiInsightBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(235, 178, 154, 0.2)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 7,
  },
  aiInsightBadgeText: {
    color: expenseColors.accentPeach,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  aiEngineSubtext: {
    color: expenseColors.textMuted,
    fontSize: 11,
    fontWeight: '500',
  },
  aiAnswerText: {
    color: '#EDEDED',
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '500',
    marginBottom: 12,
  },
  aiMetricsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  metricPill: {
    flexGrow: 1,
    flexBasis: '47%',
    backgroundColor: '#20232C',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  metricLabel: {
    color: '#8E919D',
    fontSize: 11,
    fontWeight: '500',
  },
  metricValue: {
    color: expenseColors.accentGreen,
    fontSize: 13,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  filterScrollView: {
    height: 32,
    flexGrow: 0,
    flexShrink: 0,
    marginBottom: 8,
  },
  filterScrollContainer: {
    height: 32,
    paddingHorizontal: 16,
    gap: 6,
    alignItems: 'center',
    flexDirection: 'row',
  },
  filterPill: {
    height: 30,
    paddingHorizontal: 12,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterPillActive: {
    backgroundColor: '#EDEDED',
  },
  filterPillInactive: {
    backgroundColor: '#171920',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
  },
  filterPillText: {
    fontSize: 12,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  filterTextActive: {
    color: '#101114',
    fontWeight: '600',
  },
  filterTextInactive: {
    color: '#8E919D',
  },

  // ── Compact Category Filter Dropdown & Pending Dues Shortcut ──
  categoryFilterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    marginBottom: 10,
  },
  categoryFilterLeftGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 1,
  },
  categoryFilterTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    backgroundColor: '#171920',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
    alignSelf: 'flex-start',
  },
  categoryFilterTriggerActive: {
    backgroundColor: 'rgba(248, 177, 149, 0.1)',
    borderColor: 'rgba(248, 177, 149, 0.3)',
  },
  categoryFilterTriggerGlass: {
    backgroundColor: 'transparent',
    borderWidth: 0,
    borderRadius: 999,
    overflow: 'hidden',
  },
  glassButtonTouchWrap: {
    borderRadius: 999,
    overflow: 'hidden',
  },
  categoryFilterTriggerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  categoryFilterTriggerText: {
    color: '#8E919D',
    fontSize: 12,
    fontWeight: '500',
  },
  categoryFilterTriggerTextActive: {
    color: expenseColors.accentPeach,
    fontWeight: '600',
  },
  clearCategoryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#20232C',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
  },
  clearCategoryPillGlass: {
    backgroundColor: 'transparent',
    borderWidth: 0,
    borderRadius: 999,
    overflow: 'hidden',
  },
  clearCategoryPillText: {
    color: expenseColors.accentPeach,
    fontSize: 12,
    fontWeight: '500',
  },
  pendingDebtShortcutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#171920',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(248, 177, 149, 0.25)',
  },
  pendingDebtShortcutGlass: {
    backgroundColor: 'transparent',
    borderWidth: 0,
    borderRadius: 999,
    overflow: 'hidden',
  },
  pendingDebtShortcutText: {
    color: expenseColors.accentPeach,
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },

  // ── Active Account Filter Banner ──
  activeAccountFilterBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#171920',
    borderWidth: 1,
    borderColor: 'rgba(248, 177, 149, 0.25)',
    borderRadius: 12,
    marginHorizontal: 16,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginBottom: 8,
  },
  activeAccountFilterLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    marginRight: 8,
  },
  activeAccountFilterText: {
    color: '#D1D4DE',
    fontSize: 12,
    fontWeight: '500',
  },
  activeAccountFilterHighlight: {
    color: expenseColors.accentPeach,
    fontWeight: '600',
  },
  clearAccountFilterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#20232C',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  clearAccountFilterBtnText: {
    color: expenseColors.accentPeach,
    fontSize: 11,
    fontWeight: '600',
  },

  // ── Month Banner Header ──
  monthHeaderCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#171920',
    borderRadius: 16,
    marginHorizontal: 16,
    marginTop: 12,
    marginBottom: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
  },
  monthHeaderLeft: {
    flex: 1,
    gap: 2,
  },
  monthHeaderTitle: {
    color: '#EDEDED',
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '800',
    letterSpacing: 1.0,
  },
  monthHeaderSubtitle: {
    color: '#8E919D',
    fontSize: 11.5,
    lineHeight: 15,
    fontWeight: '500',
  },
  monthHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  monthStatPillSpent: {
    alignItems: 'flex-end',
    gap: 1,
  },
  monthStatLabelSpent: {
    color: '#8E919D',
    fontSize: 9.5,
    lineHeight: 12,
    fontWeight: '700',
    letterSpacing: 0.7,
  },
  monthStatValueSpent: {
    color: '#F48B8B',
    fontSize: 13,
    lineHeight: 17,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  monthStatPillIncome: {
    alignItems: 'flex-end',
    gap: 1,
  },
  monthStatLabelIncome: {
    color: '#8E919D',
    fontSize: 9.5,
    lineHeight: 12,
    fontWeight: '700',
    letterSpacing: 0.7,
  },
  monthStatValueIncome: {
    color: '#A9DFBF',
    fontSize: 13,
    lineHeight: 17,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },

  // ── Date Group Header ──
  dateGroupContainer: {
    marginBottom: 16,
  },
  dateHeaderPillWrapper: {
    alignItems: 'flex-start',
    paddingHorizontal: 20,
    marginBottom: 8,
  },
  dateHeaderPill: {
    paddingHorizontal: 0,
    paddingVertical: 2,
  },
  dateHeadingText: {
    color: '#8E919D',
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '700',
    letterSpacing: 0.8,
  },

  groupCard: {
    backgroundColor: '#171920',
    borderRadius: 16,
    marginHorizontal: 16,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
    overflow: 'hidden',
  },
  transactionRow: {
    width: '100%',
    maxWidth: '100%',
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  rowDebtLendBg: {
    backgroundColor: 'rgba(244, 139, 139, 0.055)',
  },
  rowDebtBorrowBg: {
    backgroundColor: 'rgba(244, 205, 137, 0.055)',
  },
  rowSplitBg: {
    backgroundColor: 'rgba(255, 157, 102, 0.055)',
  },
  rowSettledBg: {
    backgroundColor: 'rgba(112, 214, 188, 0.035)',
  },
  rowDivider: {
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.04)',
  },

  // ── Folder Row (Single item that pushes into dedicated page) ──
  folderRowContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  folderIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: '#202330',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  folderInfoCol: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
    marginRight: 8,
  },
  folderTitleText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  folderCountBadge: {
    backgroundColor: 'rgba(235, 178, 154, 0.18)',
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 6,
  },
  folderCountBadgeText: {
    color: expenseColors.accentPeach,
    fontSize: 10,
    fontWeight: '800',
  },
  folderSubText: {
    color: '#7E8394',
    fontSize: 11,
    marginTop: 2,
  },
  folderRightCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  folderTotalText: {
    color: expenseColors.accentPeach,
    fontSize: 14,
    fontWeight: '800',
  },

  // ── Circular Checkbox (Shifted right in selection mode) ──
  checkboxTouchTarget: {
    paddingRight: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  radioUnselected: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#4E5365',
    backgroundColor: 'transparent',
  },
  radioSelected: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#FF9D66',
    alignItems: 'center',
    justifyContent: 'center',
  },

  categoryIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
    flexShrink: 0,
  },
  transactionCenter: {
    flex: 1,
    minWidth: 0,
    justifyContent: 'center',
    marginRight: 8,
    overflow: 'hidden',
  },
  transactionTitle: {
    color: '#EDEDED',
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '500',
    marginBottom: 2,
    flexShrink: 1,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'nowrap',
    gap: 6,
    maxWidth: '100%',
    minWidth: 0,
    flexShrink: 1,
    overflow: 'hidden',
  },
  rowMetaText: {
    color: '#8E919D',
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '400',
    flexShrink: 1,
  },
  transferFlowPill: {
    maxWidth: '100%',
    flexShrink: 1,
    minWidth: 0,
    backgroundColor: 'rgba(96, 165, 250, 0.15)',
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 6,
  },
  transferFlowText: {
    color: '#9DC6EB',
    fontSize: 10,
    lineHeight: 14,
    fontWeight: '700',
    flexShrink: 1,
  },
  debtLentPill: {
    maxWidth: '100%',
    flexShrink: 1,
    minWidth: 0,
    backgroundColor: expenseColors.accentRedBg,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 6,
  },
  debtLentText: {
    color: expenseColors.accentRed,
    fontSize: 10,
    lineHeight: 14,
    fontWeight: '700',
    flexShrink: 1,
  },
  debtBorrowPill: {
    maxWidth: '100%',
    flexShrink: 1,
    minWidth: 0,
    backgroundColor: 'rgba(244, 205, 137, 0.12)',
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 6,
  },
  debtBorrowText: {
    color: '#F4CD89',
    fontSize: 10,
    lineHeight: 14,
    fontWeight: '700',
    flexShrink: 1,
  },
  settledPill: {
    backgroundColor: expenseColors.accentGreenBg,
  },
  settledPillText: {
    color: expenseColors.accentGreen,
  },
  tripTagBadge: {
    // Cap the pill so a long label cannot push the flexShrink:0 amount
    // column off the row. Android text metrics are wider than iOS, so this
    // overflowed on standalone Android builds.
    maxWidth: '100%',
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(235, 178, 154, 0.15)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  tripTagBadgeText: {
    color: expenseColors.accentPeach,
    fontSize: 10,
    fontWeight: '700',
  },
  splitPill: {
    maxWidth: '100%',
    flexShrink: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(255, 157, 102, 0.12)',
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 6,
  },
  splitPillText: {
    color: '#FF9D66',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  tripFolderPill: {
    // Cap the pill so a long label cannot push the flexShrink:0 amount
    // column off the row. Android text metrics are wider than iOS, so this
    // overflowed on standalone Android builds.
    maxWidth: '100%',
    flexShrink: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: 'rgba(167, 139, 250, 0.15)',
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 6,
  },
  tripFolderPillText: {
    color: '#A78BFA',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  splitSettledPill: {
    backgroundColor: 'rgba(169, 223, 191, 0.15)',
  },
  splitSettledPillText: {
    color: '#A9DFBF',
  },
  splitReturnPill: {
    flexShrink: 0,
    maxWidth: 125,
    minWidth: 0,
    backgroundColor: 'rgba(169, 223, 191, 0.12)',
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 6,
  },
  splitReturnPillText: {
    color: '#A9DFBF',
    fontSize: 10,
    lineHeight: 14,
    fontWeight: '700',
    flexShrink: 1,
  },
  debtRepaidPill: {
    maxWidth: '100%',
    flexShrink: 1,
    minWidth: 0,
    backgroundColor: 'rgba(96, 165, 250, 0.12)',
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 6,
  },
  debtRepaidPillText: {
    color: '#9DC6EB',
    fontSize: 10,
    lineHeight: 14,
    fontWeight: '700',
    flexShrink: 1,
  },
  debtRecoveredPill: {
    maxWidth: '100%',
    flexShrink: 1,
    minWidth: 0,
    backgroundColor: expenseColors.accentGreenBg,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 6,
  },
  debtRecoveredPillText: {
    color: expenseColors.accentGreen,
    fontSize: 10,
    lineHeight: 14,
    fontWeight: '700',
    flexShrink: 1,
  },
  splitContextPill: {
    maxWidth: '100%',
    flexShrink: 1,
    minWidth: 0,
    backgroundColor: 'rgba(255, 255, 255, 0.07)',
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  splitContextPillText: {
    color: '#D1D5DB',
    fontSize: 10,
    lineHeight: 14,
    fontWeight: '700',
    letterSpacing: 0.3,
    flexShrink: 1,
  },
  splitPeoplePill: {
    // Cap the pill so a long label cannot push the flexShrink:0 amount
    // column off the row. Android text metrics are wider than iOS, so this
    // overflowed on standalone Android builds.
    maxWidth: '100%',
    flexShrink: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  splitPeoplePillText: {
    color: '#D1D5DB',
    fontSize: 10,
    fontWeight: '700',
  },
  splitStatusPill: {
    // Cap the pill so a long label cannot push the flexShrink:0 amount
    // column off the row. Android text metrics are wider than iOS, so this
    // overflowed on standalone Android builds.
    maxWidth: '100%',
    flexShrink: 1,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  splitStatusPillText: {
    fontSize: 10,
    fontWeight: '700',
  },
  splitCleanSubRow: {
    marginTop: 4,
  },
  splitCleanSubText: {
    color: '#8E919D',
    fontSize: 11,
    fontWeight: '500',
  },
  splitCleanBold: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  splitSubAmtRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 2,
    marginTop: 2,
    maxWidth: 135,
    flexShrink: 1,
  },
  splitSubAmountText: {
    color: '#7E8394',
    fontSize: 10,
    fontWeight: '500',
    textAlign: 'right',
    flexShrink: 1,
  },
  accountSubText: {
    color: '#7E8394',
    fontSize: 10,
    fontWeight: '600',
    letterSpacing: 0.2,
    marginTop: 2,
    textAlign: 'right',
    maxWidth: 140,
    flexShrink: 1,
  },
  categoryPill: {
    maxWidth: 145,
    flexShrink: 1,
    backgroundColor: '#232633',
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 6,
  },
  categoryPillText: {
    fontSize: 10,
    lineHeight: 14,
    fontWeight: '700',
  },
  transactionDateText: {
    color: '#7E8394',
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '500',
  },
  amountCol: {
    alignItems: 'flex-end',
    justifyContent: 'center',
    marginLeft: 6,
    flexShrink: 0,
    minWidth: 70,
  },
  transactionAmountText: {
    fontSize: 15,
    lineHeight: 19,
    fontWeight: '600',
    textAlign: 'right',
    letterSpacing: -0.2,
    fontVariant: ['tabular-nums'],
    flexShrink: 0,
    paddingRight: 2,
  },
  expenseAmount: {
    color: expenseColors.accentRed,
  },
  incomeAmount: {
    color: expenseColors.accentGreen,
  },
  goalDepositAmount: {
    color: '#A9DFBF',
  },
  goalPill: {
    maxWidth: '100%',
    flexShrink: 1,
    backgroundColor: 'rgba(169, 223, 191, 0.12)',
    paddingHorizontal: 7,
    paddingVertical: 1.5,
    borderRadius: 6,
  },
  goalPillText: {
    color: '#A9DFBF',
    fontSize: 10,
    lineHeight: 14,
    fontWeight: '700',
  },
  transferAmount: {
    color: '#9DC6EB',
  },
  debtLendPendingAmount: {
    color: expenseColors.accentRed, // Pastel Coral / Red when pending
  },
  debtBorrowPendingAmount: {
    color: '#F4CD89', // Warm Yellow when pending
  },
  settledAmount: {
    color: expenseColors.accentGreen, // Pastel Green when settled
  },
  debtLendAmount: {
    color: expenseColors.accentRed,
  },
  debtBorrowAmount: {
    color: '#F4CD89',
  },
  outlierBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    maxWidth: '100%',
    flexShrink: 0,
    backgroundColor: 'rgba(248, 177, 149, 0.12)',
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 6,
  },
  outlierBadgeText: {
    color: '#F8B195',
    fontSize: 10,
    fontWeight: '600',
  },
  goalFundedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    maxWidth: '100%',
    flexShrink: 0,
    backgroundColor: 'rgba(140, 217, 200, 0.12)',
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 6,
  },
  goalFundedBadgeText: {
    color: '#8CD9C8',
    fontSize: 10,
    fontWeight: '600',
  },
  emptyStateContainer: {
    paddingVertical: 48,
    alignItems: 'center',
    paddingHorizontal: 28,
  },
  emptyIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#1E202B',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  emptyStateTitle: {
    color: expenseColors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
    marginBottom: 6,
    textAlign: 'center',
  },
  emptyStateSubtitle: {
    color: expenseColors.textMuted,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 16,
  },
  clearSearchBtn: {
    backgroundColor: 'rgba(235, 178, 154, 0.16)',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: expenseColors.accentPeach,
  },
  clearSearchBtnText: {
    color: expenseColors.accentPeach,
    fontSize: 13,
    fontWeight: '700',
  },



  // ── FIXED BOTTOM ACTION BAR IN SELECTION MODE ──
  bottomActionBarContainer: {
    position: 'absolute',
    left: 16,
    right: 16,
    backgroundColor: '#171920',
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.45,
    shadowRadius: 14,
    elevation: 12,
    zIndex: 999,
  },
  selectedCountText: {
    color: '#EDEDED',
    fontSize: 14,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  actionBarRightButtons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  deleteActionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: expenseColors.accentRed,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    flexShrink: 0,
  },
  deleteActionButtonText: {
    color: '#101114',
    fontSize: 13,
    fontWeight: '600',
  },
  categoryActionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: expenseColors.accentPeach,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
    flexShrink: 0,
  },
  categoryActionButtonText: {
    color: '#101114',
    fontSize: 13,
    fontWeight: '600',
  },
  closeActionButton: {
    padding: 6,
    marginLeft: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadMoreMonthsBtn: {
    alignSelf: 'center',
    marginTop: 12,
    marginBottom: 16,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#171920',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
  },
  loadMoreMonthsText: {
    color: '#EDEDED',
    fontSize: 13,
    fontWeight: '500',
  },
});
