import React, { useState } from 'react';
import {
  View,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ScrollView,
  TextInput,
  KeyboardAvoidingView,
  Keyboard,
  Platform,
  Alert,
  StatusBar,
  Switch,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  X,
  Plus,
  ChevronRight,
  ChevronDown,
  Banknote,
  CreditCard,
  Wallet,
  PiggyBank,
  CalendarClock,
  ArrowUpRight,
  Check,
  Edit3,
} from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { GlassView, isGlassEffectAPIAvailable } from 'expo-glass-effect';
import {
  AppText,
  KeyboardDoneToolbar,
  LiquidGlassSegmentedControl,
  NativeLiquidMenu,
  SwipeDownSheet,
} from '@/components/ui';
import type { MenuAction } from '@/components/ui';
import { useExpenseStore, monthKeyOf } from '@/store/useExpenseStore';
import { useShallow } from 'zustand/react/shallow';
import { expenseColors } from '@/constants/expenseColors';
import { ExpenseAccount, SavingsVault } from '@/types/expense';
import { getCreditCardDueStatus } from '@/utils/creditCard';
import { EditAccountModal } from './EditAccountModal';
import { AccountIcon } from './AccountIcon';

const EMOJI_OPTIONS = ['🛡️', '🌴', '💻', '🚗', '🏠', '💍', '📚', '📈', '🎁', '⚡'];
const COLOR_OPTIONS = ['#8CD9C8', '#9DC6EB', '#F2AEC4', '#F4CD89', '#C4A7E7', '#F8A888'];
const GOAL_ACTION_TOOLBAR_ID = 'goal-action-numeric-done';
const GOAL_FORM_TOOLBAR_ID = 'goal-form-numeric-done';

interface AccountsListModalProps {
  visible: boolean;
  onClose: () => void;
  initialTab?: 'accounts' | 'goals';
  onPayBill?: (account: ExpenseAccount) => void;
}

export const AccountsListModal: React.FC<AccountsListModalProps> = ({
  visible,
  onClose,
  initialTab,
  onPayBill,
}) => {
  const {
  accounts,
  transactions,
  savingsVaults,
  currencySymbol,
  deleteAccount,
  archiveAccount,
  unarchiveAccount,
  addSavingsVault,
  updateSavingsVault,
  deleteSavingsVault,
  depositToVault,
  withdrawFromVault,
  getTotalBalance,
  getTotalSavedInVaults,
} = useExpenseStore(
  useShallow((s) => ({
    accounts: s.accounts,
    transactions: s.transactions,
    savingsVaults: s.savingsVaults,
    currencySymbol: s.currencySymbol,
    deleteAccount: s.deleteAccount,
    archiveAccount: s.archiveAccount,
    unarchiveAccount: s.unarchiveAccount,
    addSavingsVault: s.addSavingsVault,
    updateSavingsVault: s.updateSavingsVault,
    deleteSavingsVault: s.deleteSavingsVault,
    depositToVault: s.depositToVault,
    withdrawFromVault: s.withdrawFromVault,
    getTotalBalance: s.getTotalBalance,
    getTotalSavedInVaults: s.getTotalSavedInVaults,
  }))
);

  const sym = currencySymbol || '₹';
  const totalBalance = getTotalBalance();
  const totalSavedInVaults = getTotalSavedInVaults();
  const totalVaultTarget = (savingsVaults || []).reduce((sum, v) => sum + (v.targetAmount || 0), 0);
  const totalMonthlyGoalTarget = (savingsVaults || []).reduce((sum, v) => sum + (v.monthlyTarget || 0), 0);

  // Real liquid cash available in bank accounts (excluding credit cards)
  const liquidAccounts = accounts.filter((a) => a.type !== 'credit' && !a.isArchived);
  const liquidBankBalance = liquidAccounts.reduce((sum, a) => sum + a.balance, 0);
  const creditAccounts = accounts.filter((a) => a.type === 'credit' && !a.isArchived);
  const totalCreditDues = creditAccounts.reduce((sum, a) => sum + (a.dueAmount || 0) - (a.unbilledDue || 0), 0);

  const now = new Date();
  const currentCalMonthKey = monthKeyOf(now);
  const nextCalMonthKey = monthKeyOf(new Date(now.getFullYear(), now.getMonth() + 1, 1));

  const [activeTab, setActiveTab] = useState<'accounts' | 'goals'>(initialTab || 'accounts');

  React.useEffect(() => {
    if (visible) {
      if (initialTab) setActiveTab(initialTab);
      setShowActionModal(false);
      setShowNewGoalModal(false);
      setEditingVault(null);
    }
  }, [visible, initialTab]);
  const [selectedAccountForEdit, setSelectedAccountForEdit] = useState<ExpenseAccount | null>(null);
  const [showEditModal, setShowEditModal] = useState<boolean>(false);

  // Savings Goal Creation / Edit Modal
  const [showNewGoalModal, setShowNewGoalModal] = useState<boolean>(false);
  const [editingVault, setEditingVault] = useState<SavingsVault | null>(null);
  const [goalName, setGoalName] = useState<string>('');
  const [goalTarget, setGoalTarget] = useState<string>('');
  const [goalMonthlyTarget, setGoalMonthlyTarget] = useState<string>('');
  const [goalEmoji, setGoalEmoji] = useState<string>('🛡️');
  const [goalColor, setGoalColor] = useState<string>('#8CD9C8');

  // Quick Action Sheet (Deposit / Withdraw from Goal)
  const [selectedVault, setSelectedVault] = useState<SavingsVault | null>(null);
  const [actionType, setActionType] = useState<'deposit' | 'withdraw'>('deposit');
  const [actionAmount, setActionAmount] = useState<string>('');
  const [sourceAccountId, setSourceAccountId] = useState<string>(liquidAccounts[0]?.id || '');
  const selectedSourceAccount = liquidAccounts.find((account) => account.id === sourceAccountId);
  const [allocateDepositToNextMonth, setAllocateDepositToNextMonth] = useState<boolean>(false);
  const [showActionModal, setShowActionModal] = useState<boolean>(false);
  const [isActionAmountFocused, setIsActionAmountFocused] = useState<boolean>(false);

  // Active (non-archived) accounts
  const activeAccounts = accounts.filter((a) => !a.isArchived);
  const archivedAccounts = accounts.filter((a) => a.isArchived);

  const getAccountTxCount = (accountId: string) => {
    return transactions.filter((t) => t.accountId === accountId).length;
  };

  const getAccountIcon = (account: ExpenseAccount) => {
    const name = account.name.toLowerCase();
    const type = account.type || 'savings';
    if (type === 'credit' || name.includes('axis') || name.includes('icici') || name.includes('card')) {
      return <CreditCard size={18} color="#A0A5B5" />;
    }
    if (type === 'wallet' || name.includes('wallet') || name.includes('pay')) {
      return <Wallet size={18} color="#A0A5B5" />;
    }
    return <Banknote size={18} color="#A0A5B5" />;
  };

  const handleOpenEdit = (account: ExpenseAccount) => {
    setSelectedAccountForEdit(account);
    setShowEditModal(true);
  };

  const openCreateGoal = () => {
    setEditingVault(null);
    setGoalName('');
    setGoalTarget('');
    setGoalMonthlyTarget('');
    setGoalEmoji('🛡️');
    setGoalColor('#8CD9C8');
    setShowNewGoalModal(true);
  };

  const openEditGoal = (vault: SavingsVault) => {
    setEditingVault(vault);
    setGoalName(vault.name);
    setGoalTarget(vault.targetAmount ? vault.targetAmount.toString() : '');
    setGoalMonthlyTarget(vault.monthlyTarget && vault.monthlyTarget > 0 ? vault.monthlyTarget.toString() : '');
    setGoalEmoji(vault.emoji || '🛡️');
    setGoalColor(vault.color || '#8CD9C8');
    setShowNewGoalModal(true);
    Haptics.selectionAsync().catch(() => {});
  };

  const handleOpenAdd = () => {
    if (activeTab === 'accounts') {
      setSelectedAccountForEdit(null);
      setShowEditModal(true);
    } else {
      openCreateGoal();
    }
  };

  const openDeposit = (vault: SavingsVault, prefilledAmount?: number) => {
    setSelectedVault(vault);
    setActionType('deposit');
    setActionAmount(prefilledAmount ? prefilledAmount.toString() : '');
    setSourceAccountId(liquidAccounts[0]?.id || '');
    const activeMonth = useExpenseStore.getState().selectedMonth;
    const isViewingNextMonth =
      Boolean(activeMonth) && activeMonth.trim().toLowerCase() === nextCalMonthKey.trim().toLowerCase();
    setAllocateDepositToNextMonth(isViewingNextMonth);
    setShowActionModal(true);
    Haptics.selectionAsync().catch(() => {});
  };

  const openWithdraw = (vault: SavingsVault) => {
    setSelectedVault(vault);
    setActionType('withdraw');
    setActionAmount('');
    setSourceAccountId(liquidAccounts[0]?.id || '');
    setShowActionModal(true);
    Haptics.selectionAsync().catch(() => {});
  };

  const handleDeleteVault = (vault: SavingsVault) => {
    if (vault.currentAmount > 0) {
      const refundAcc = accounts.find((a) => a.type !== 'credit' && a.statusType !== 'due' && !a.isArchived) || accounts[0];
      Alert.alert(
        `Delete ${vault.name}?`,
        `This goal has ${sym}${vault.currentAmount.toLocaleString('en-IN')} saved inside it. The full amount will be safely refunded back to ${refundAcc?.name || 'Primary Account'}.`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Refund & Delete',
            style: 'destructive',
            onPress: () => {
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
              deleteSavingsVault(vault.id, refundAcc?.id);
            },
          },
        ]
      );
    } else {
      Alert.alert(
        `Delete ${vault.name}?`,
        'Are you sure you want to delete this savings goal?',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Delete',
            style: 'destructive',
            onPress: () => {
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
              deleteSavingsVault(vault.id);
            },
          },
        ]
      );
    }
  };

  const handleConfirmAction = () => {
    Keyboard.dismiss();
    const amt = parseFloat(actionAmount);
    if (isNaN(amt) || amt <= 0 || !selectedVault) {
      Alert.alert('Invalid Amount', 'Please enter a valid amount.');
      return;
    }
    if (!liquidAccounts.some((account) => account.id === sourceAccountId)) {
      Alert.alert('Select an Account', 'Add or select an active bank, cash, or wallet account first.');
      return;
    }

    if (actionType === 'deposit') {
      const allocMonth = allocateDepositToNextMonth ? nextCalMonthKey : undefined;
      depositToVault(selectedVault.id, amt, sourceAccountId || undefined, allocMonth);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } else {
      if (amt > selectedVault.currentAmount) {
        Alert.alert('Insufficient Balance', `You only have ${sym}${selectedVault.currentAmount.toLocaleString('en-IN')} in this goal.`);
        return;
      }
      withdrawFromVault(selectedVault.id, amt, sourceAccountId || undefined);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    }

    setShowActionModal(false);
    setActionAmount('');
    setAllocateDepositToNextMonth(false);
  };

  const handleSaveGoal = () => {
    Keyboard.dismiss();
    const target = parseFloat(goalTarget);
    if (!goalName.trim() || isNaN(target) || target <= 0) {
      Alert.alert('Invalid Goal', 'Please enter a goal name and target amount.');
      return;
    }
    const parsedMonthly = parseFloat(goalMonthlyTarget);
    const monthlyTarget = !isNaN(parsedMonthly) && parsedMonthly > 0 ? parsedMonthly : undefined;

    if (editingVault) {
      updateSavingsVault(editingVault.id, {
        name: goalName.trim(),
        emoji: goalEmoji,
        targetAmount: target,
        monthlyTarget,
        color: goalColor,
        isCompleted: editingVault.currentAmount >= target,
      });
    } else {
      addSavingsVault({
        name: goalName.trim(),
        emoji: goalEmoji,
        targetAmount: target,
        monthlyTarget,
        color: goalColor,
      });
    }

    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setShowNewGoalModal(false);
    setEditingVault(null);
    setGoalName('');
    setGoalTarget('');
    setGoalMonthlyTarget('');
  };

  const insets = useSafeAreaInsets();
  const androidTopPadding = Platform.OS === 'android' ? Math.max(insets.top, StatusBar.currentHeight || 0, 24) + 10 : 0;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      statusBarTranslucent={true}
      onRequestClose={onClose}
    >
      <View style={[styles.container, { paddingTop: androidTopPadding }]}>
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={styles.headerBtn} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <X size={20} color="#8E919D" />
          </TouchableOpacity>

          {/* Segmented Control */}
          <LiquidGlassSegmentedControl<'accounts' | 'goals'>
            values={['accounts', 'goals']}
            labels={{ accounts: 'Accounts', goals: 'Goals' }}
            selectedValue={activeTab}
            onValueChange={setActiveTab}
            compact={true}
          />

          <TouchableOpacity
            onPress={handleOpenAdd}
            style={Platform.OS === 'ios' && isGlassEffectAPIAvailable() ? styles.addBtnGlassTouch : styles.addBtn}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            {Platform.OS === 'ios' && isGlassEffectAPIAvailable() ? (
              <GlassView
                style={[styles.addBtn, styles.addBtnGlass]}
                isInteractive={true}
                glassEffectStyle="regular"
                colorScheme="dark"
              >
                <Plus size={18} color="#EDEDED" strokeWidth={2.2} />
              </GlassView>
            ) : (
              <Plus size={18} color="#EDEDED" strokeWidth={2.2} />
            )}
          </TouchableOpacity>
        </View>

        <ScrollView
          style={styles.scroll}
          contentContainerStyle={[styles.scrollContent, { paddingBottom: insets.bottom + 40 }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {activeTab === 'accounts' ? (
            <>
              {/* Summary Stats Pill */}
              <View style={styles.summaryBar}>
                <View style={styles.summaryBarRow}>
                  <AppText style={styles.summaryBarLabel}>TOTAL NET BALANCE</AppText>
                  <AppText style={styles.summaryBarVal}>{sym}{totalBalance.toLocaleString('en-IN')}</AppText>
                </View>
                {totalCreditDues > 0 ? (
                  <View style={styles.summaryChipsRow}>
                    <View style={styles.summaryChip}>
                      <AppText style={styles.summaryChipLabel}>Bank </AppText>
                      <AppText style={styles.summaryChipVal}>{sym}{liquidBankBalance.toLocaleString('en-IN')}</AppText>
                    </View>
                    <View style={[styles.summaryChip, styles.summaryChipDue]}>
                      <AppText style={styles.summaryChipDueLabel}>Bills </AppText>
                      <AppText style={styles.summaryChipDueVal}>{sym}{totalCreditDues.toLocaleString('en-IN')}</AppText>
                    </View>
                  </View>
                ) : (
                  <AppText style={styles.summaryBarSub}>
                    Across {activeAccounts.length} active account{activeAccounts.length === 1 ? '' : 's'}
                  </AppText>
                )}
              </View>

              <AppText style={styles.sectionTitle}>ACTIVE ACCOUNTS</AppText>

              {/* Accounts List */}
              <View style={styles.listStack}>
                {activeAccounts.map((account) => {
                  const txCount = getAccountTxCount(account.id) || account.txnCountThisMonth || 0;
                  const isCredit = account.type === 'credit';
                  const isDue = isCredit && (account.dueAmount ?? 0) > 0;
                  const dueStatus = isCredit ? getCreditCardDueStatus(account.dueDay, account.billingDay, account.dueAmount || 0, undefined, account.unbilledDue) : null;
                  const unbilled = account.unbilledDue || 0;
                  const billedDue = (account.dueAmount || 0) - unbilled;
                  const onlyUnbilled = isCredit && unbilled > 0 && billedDue <= 0;

                  return (
                    <TouchableOpacity
                      key={account.id}
                      style={styles.accountRow}
                      onPress={() => handleOpenEdit(account)}
                      activeOpacity={0.7}
                    >
                      {/* Left Icon */}
                      <AccountIcon name={account.name} type={account.type || 'savings'} size={18} containerSize={40} borderRadius={12} />

                      {/* Middle Info */}
                      <View style={styles.infoCol}>
                        <View style={styles.nameRow}>
                          <AppText style={styles.accountName} numberOfLines={1} ellipsizeMode="tail">
                            {account.name}
                          </AppText>
                        </View>
                        {isCredit ? (
                          <View style={styles.creditDueDetails}>
                            <AppText style={onlyUnbilled ? styles.unbilledText : styles.dueText} numberOfLines={1}>
                              {onlyUnbilled ? 'Unbilled amount' : 'Due amount'}: {sym}{(onlyUnbilled ? account.dueAmount || 0 : billedDue).toLocaleString('en-IN')}
                            </AppText>
                            {!onlyUnbilled && dueStatus?.dueDateFormatted && (
                              <AppText style={styles.dueDateText} numberOfLines={1}>
                                Due {dueStatus.dueDateFormatted}
                              </AppText>
                            )}
                            {unbilled > 0 && (
                              <AppText style={styles.upcomingText} numberOfLines={1}>
                                {onlyUnbilled ? 'Not yet billed' : `+${sym}${unbilled.toLocaleString('en-IN')} upcoming`}
                              </AppText>
                            )}
                          </View>
                        ) : (
                          <AppText style={styles.balanceText}>
                            {sym}{account.balance.toLocaleString('en-IN')}
                          </AppText>
                        )}
                      </View>

                      {/* Right: Pay Bill, transaction count, and disclosure */}
                      <View style={styles.rightGroup}>
                        {isDue && !onlyUnbilled && onPayBill && (
                          <TouchableOpacity
                            style={styles.payBillBtn}
                            activeOpacity={0.8}
                            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                            onPress={(e) => {
                              e.stopPropagation();
                              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                              onPayBill(account);
                              onClose();
                            }}
                          >
                            <AppText style={styles.payBillBtnText}>Pay</AppText>
                          </TouchableOpacity>
                        )}
                        <View style={styles.txBadge}>
                          <AppText style={styles.txBadgeText}>{txCount} txns</AppText>
                        </View>
                        <ChevronRight size={18} color="#555866" />
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {archivedAccounts.length > 0 && (
                <>
                  <AppText style={[styles.sectionTitle, { marginTop: 18 }]}>ARCHIVED ACCOUNTS</AppText>
                  <View style={styles.listStack}>
                    {archivedAccounts.map((account) => {
                      const txCount = getAccountTxCount(account.id) || account.txnCountThisMonth || 0;
                      return (
                        <TouchableOpacity
                          key={account.id}
                          style={[styles.accountRow, { opacity: 0.85 }]}
                          activeOpacity={0.75}
                          onPress={() => handleOpenEdit(account)}
                        >
                          <AccountIcon name={account.name} type={account.type || 'savings'} size={18} containerSize={40} borderRadius={12} />
                          <View style={styles.infoCol}>
                            <AppText style={styles.accountName} numberOfLines={1} ellipsizeMode="tail">
                              {account.name}
                            </AppText>
                            <AppText style={styles.balanceText}>
                              Archived • {sym}{account.balance.toLocaleString('en-IN')}
                            </AppText>
                          </View>
                          <TouchableOpacity
                            style={styles.unarchiveBtn}
                            activeOpacity={0.7}
                            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                            onPress={(e) => {
                              e.stopPropagation();
                              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
                              unarchiveAccount(account.id);
                            }}
                          >
                            <AppText style={styles.unarchiveBtnText}>Restore</AppText>
                          </TouchableOpacity>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </>
              )}
            </>
          ) : (
            <>
              {/* 50-50 Goals Summary Card */}
              <View style={styles.goalSummaryCard}>
                <View style={styles.goalSummaryHeader}>
                  <AppText style={styles.goalSummaryHeaderTitle}>Savings summary</AppText>
                  <AppText style={styles.goalSummaryHeaderSub}>
                    {savingsVaults.length} active {savingsVaults.length === 1 ? 'goal' : 'goals'}
                  </AppText>
                </View>

                <View style={styles.goalSummaryHalfRow}>
                  <View style={styles.goalSummaryTile}>
                    <AppText style={styles.goalSummaryTileLabel}>Total saved</AppText>
                    <AppText style={[styles.goalSummaryTileVal, { color: expenseColors.accentGreen }]}>
                      {sym}{totalSavedInVaults.toLocaleString('en-IN')}
                    </AppText>
                  </View>
                  <View style={styles.goalSummaryTile}>
                    <AppText style={styles.goalSummaryTileLabel}>
                      {totalMonthlyGoalTarget > 0 ? 'Monthly reserved' : 'Total target'}
                    </AppText>
                    <AppText style={styles.goalSummaryTileVal}>
                      {sym}{(totalMonthlyGoalTarget > 0 ? totalMonthlyGoalTarget : totalVaultTarget).toLocaleString('en-IN')}
                      {totalMonthlyGoalTarget > 0 ? '/mo' : ''}
                    </AppText>
                  </View>
                </View>
              </View>

              <AppText style={styles.sectionTitle}>Savings goals</AppText>

              {savingsVaults.length === 0 ? (
                <View style={styles.emptyGoalsBox}>
                  <PiggyBank size={32} color={expenseColors.accentPeach} strokeWidth={1.75} />
                  <AppText style={styles.emptyGoalsTitle}>No savings goals yet</AppText>
                  <AppText style={styles.emptyGoalsSub}>
                    Create dedicated buckets for an emergency fund, trips, or big purchases.
                  </AppText>
                  <TouchableOpacity
                    style={styles.emptyCreateBtn}
                    onPress={openCreateGoal}
                    activeOpacity={0.85}
                  >
                    <Plus size={15} color="#101114" strokeWidth={2.25} />
                    <AppText style={styles.emptyCreateBtnText}>Create first goal</AppText>
                  </TouchableOpacity>
                </View>
              ) : (
                <View style={styles.goalsListStack}>
                  {savingsVaults.map((vault) => {
                    const progressPct = vault.targetAmount > 0
                      ? Math.min(Math.round((vault.currentAmount / vault.targetAmount) * 100), 100)
                      : 0;

                    const remainingTarget = Math.max(0, vault.targetAmount - vault.currentAmount);
                    const statusSub = vault.currentAmount >= vault.targetAmount
                      ? 'Goal reached'
                      : `${sym}${remainingTarget.toLocaleString('en-IN')} remaining`;

                    const vaultActions: MenuAction[] = [
                      {
                        id: 'deposit',
                        title: 'Save Money',
                        image: 'plus.circle.fill' as any,
                      },
                      {
                        id: 'withdraw',
                        title: 'Withdraw Funds',
                        image: 'arrow.up.right.circle.fill' as any,
                      },
                      {
                        id: 'edit',
                        title: 'Edit Goal',
                        image: 'pencil' as any,
                      },
                      {
                        id: 'delete',
                        title: 'Delete Goal',
                        image: 'trash.fill' as any,
                        attributes: { destructive: true },
                      },
                    ];

                    return (
                      <NativeLiquidMenu
                        key={vault.id}
                        title={vault.name}
                        actions={vaultActions}
                        shouldOpenOnLongPress={true}
                        onSelect={(actionId) => {
                          if (actionId === 'deposit') {
                            openDeposit(vault);
                          } else if (actionId === 'withdraw') {
                            openWithdraw(vault);
                          } else if (actionId === 'edit') {
                            openEditGoal(vault);
                          } else if (actionId === 'delete') {
                            handleDeleteVault(vault);
                          }
                        }}
                        style={{ alignSelf: 'stretch' }}
                      >
                        <View style={styles.goalCard}>
                          <View style={styles.goalTopRow}>
                            <View style={styles.goalEmojiBox}>
                              <AppText style={styles.goalEmojiText}>{vault.emoji}</AppText>
                            </View>
                            <View style={styles.goalInfoCol}>
                              <AppText style={styles.goalName} numberOfLines={1}>{vault.name}</AppText>
                              <AppText style={styles.goalTargetText} numberOfLines={1}>
                                {vault.monthlyTarget && vault.monthlyTarget > 0
                                  ? `${sym}${vault.monthlyTarget.toLocaleString('en-IN')}/mo reserved`
                                  : statusSub}
                              </AppText>
                            </View>
                            <TouchableOpacity
                              style={styles.goalEditIconBtn}
                              onPress={() => openEditGoal(vault)}
                              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                              accessibilityLabel={`Edit ${vault.name}`}
                            >
                              <Edit3 size={13} color="#8E919D" strokeWidth={1.75} />
                            </TouchableOpacity>
                            <View style={[styles.goalPctPill, { backgroundColor: `${vault.color}20` }]}>
                              <AppText style={[styles.goalPctText, { color: vault.color }]}>
                                {progressPct}%
                              </AppText>
                            </View>
                          </View>

                          {/* Progress Track */}
                          <View style={styles.progressBarTrack}>
                            <View
                              style={[
                                styles.progressBarFill,
                                {
                                  width: `${progressPct}%`,
                                  backgroundColor: vault.color,
                                },
                              ]}
                            />
                          </View>

                          {vault.monthlyTarget && vault.monthlyTarget > 0 ? (
                            <AppText style={styles.goalPaceNote}>{statusSub}</AppText>
                          ) : null}

                          {/* 50-50 Saved / Target Breakdown */}
                          <View style={styles.goalMetricsHalfRow}>
                            <View style={styles.goalMetricTile}>
                              <AppText style={styles.savedLabel}>Saved</AppText>
                              <AppText style={styles.savedValue}>
                                {sym}{vault.currentAmount.toLocaleString('en-IN')}
                              </AppText>
                            </View>
                            <View style={styles.goalMetricTile}>
                              <AppText style={styles.savedLabel}>Target</AppText>
                              <AppText style={styles.targetValue}>
                                {sym}{vault.targetAmount.toLocaleString('en-IN')}
                              </AppText>
                            </View>
                          </View>

                          {/* Actions Row */}
                          <View style={styles.goalActionBtns}>
                            {vault.currentAmount > 0 && (
                              <TouchableOpacity
                                style={styles.goalWithdrawBtn}
                                onPress={() => openWithdraw(vault)}
                                activeOpacity={0.8}
                              >
                                <ArrowUpRight size={13} color="#A2A5B0" strokeWidth={1.75} />
                                <AppText style={styles.goalWithdrawBtnText}>Withdraw</AppText>
                              </TouchableOpacity>
                            )}

                            <TouchableOpacity
                              style={[styles.goalDepositBtn, { backgroundColor: vault.color }]}
                              onPress={() => openDeposit(vault)}
                              activeOpacity={0.85}
                            >
                              <Plus size={13} color="#101114" strokeWidth={2.5} />
                              <AppText style={styles.goalDepositBtnText}>Save</AppText>
                            </TouchableOpacity>
                          </View>
                        </View>
                      </NativeLiquidMenu>
                    );
                  })}
                </View>
              )}
            </>
          )}
        </ScrollView>

        {/* Save to Goal / Withdraw from Goal Native Liquid Glass Sheet */}
        <SwipeDownSheet
          visible={showActionModal}
          onClose={() => {
            Keyboard.dismiss();
            setIsActionAmountFocused(false);
            setShowActionModal(false);
          }}
          heightRatio={actionType === 'deposit' ? 0.78 : 0.68}
          surfaceTint="rgba(18, 20, 26, 0.94)"
          containerStyle={{
            backgroundColor: '#161820',
            paddingTop: 30,
            paddingBottom: 0,
            paddingHorizontal: 0,
          }}
        >
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? undefined : 'height'}
            style={styles.actionSheetShell}
          >
            <View style={styles.goalSheetHeader}>
              <AppText style={styles.sheetHeaderTitle} numberOfLines={1}>
                {actionType === 'deposit'
                  ? `Save to ${selectedVault?.name || ''}`
                  : `Withdraw from ${selectedVault?.name || ''}`}
              </AppText>
              <View style={styles.sheetHeaderRightGroup}>
                {isActionAmountFocused && (
                  <TouchableOpacity
                    onPress={() => Keyboard.dismiss()}
                    style={styles.goalSheetSaveTop}
                    hitSlop={8}
                  >
                    <AppText style={styles.goalSheetSaveTopText}>Done</AppText>
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  onPress={() => {
                    Keyboard.dismiss();
                    setIsActionAmountFocused(false);
                    setShowActionModal(false);
                  }}
                  style={styles.sheetCloseCircle}
                  hitSlop={10}
                >
                  <X size={16} color="#B8BDCC" />
                </TouchableOpacity>
              </View>
            </View>

            <ScrollView
              style={styles.scroll}
              contentContainerStyle={styles.actionSheetScrollContent}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="interactive"
              automaticallyAdjustKeyboardInsets={false}
              showsVerticalScrollIndicator={false}
            >
              <View style={styles.drillGoalContextCard}>
                <View style={styles.subSheetEmojiBadge}>
                  <AppText style={styles.sheetEmoji}>{selectedVault?.emoji}</AppText>
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={styles.sheetTitle} numberOfLines={1}>
                    {selectedVault?.name}
                  </AppText>
                  <AppText style={styles.sheetSub}>
                    Saved {sym}{selectedVault?.currentAmount.toLocaleString('en-IN')} of {sym}{selectedVault?.targetAmount.toLocaleString('en-IN')}
                  </AppText>
                </View>
              </View>

              <View style={styles.amountInputContainer}>
                <AppText style={styles.amountCurrencySymbol}>{sym}</AppText>
                <TextInput
                  style={styles.amountInput}
                  placeholder="0"
                  placeholderTextColor="#666C7E"
                  keyboardType="decimal-pad"
                  inputAccessoryViewID={GOAL_ACTION_TOOLBAR_ID}
                  value={actionAmount}
                  onChangeText={setActionAmount}
                  onFocus={() => setIsActionAmountFocused(true)}
                  onBlur={() => setIsActionAmountFocused(false)}
                />
              </View>

              <View style={styles.presetChipsRow}>
                {[500, 1000, 2000, 5000].map((amt) => (
                  <TouchableOpacity
                    key={amt}
                    style={styles.presetChip}
                    onPress={() => {
                      Haptics.selectionAsync().catch(() => {});
                      setActionAmount(amt.toString());
                      Keyboard.dismiss();
                    }}
                  >
                    <AppText style={styles.presetChipText}>+{sym}{amt.toLocaleString('en-IN')}</AppText>
                  </TouchableOpacity>
                ))}
              </View>

              {liquidAccounts.length > 0 ? (
                <View style={styles.accountSelectSection}>
                  <AppText style={styles.accountSelectLabel}>
                    {actionType === 'deposit' ? 'Deduct from account' : 'Transfer into account'}
                  </AppText>
                  <NativeLiquidMenu
                    title={actionType === 'deposit' ? 'Deduct from account' : 'Transfer into account'}
                    actions={liquidAccounts.map((account) => ({
                      id: account.id,
                      title: account.name,
                      subLabel: `${sym}${account.balance.toLocaleString('en-IN')}`,
                      state: sourceAccountId === account.id ? 'on' : 'off',
                    }))}
                    onSelect={(accountId) => {
                      setSourceAccountId(accountId);
                      Keyboard.dismiss();
                    }}
                  >
                    <View
                      style={styles.accountSelectTrigger}
                      accessible
                      accessibilityRole="button"
                      accessibilityLabel={
                        selectedSourceAccount
                          ? `${actionType === 'deposit' ? 'Deduct from' : 'Transfer into'} ${selectedSourceAccount.name}, ${sym}${selectedSourceAccount.balance.toLocaleString('en-IN')}`
                          : 'Choose an account'
                      }
                    >
                      <View style={styles.accountSelectTriggerCopy}>
                        <AppText style={styles.accountSelectTriggerName} numberOfLines={1}>
                          {selectedSourceAccount?.name || 'Choose account'}
                        </AppText>
                        {selectedSourceAccount && (
                          <AppText style={styles.accountSelectTriggerBalance} numberOfLines={1}>
                            {sym}{selectedSourceAccount.balance.toLocaleString('en-IN')}
                          </AppText>
                        )}
                      </View>
                      <ChevronDown size={18} color="#A0A5B5" />
                    </View>
                  </NativeLiquidMenu>
                </View>
              ) : (
                <AppText style={styles.noLiquidAccountText}>
                  Add a bank, cash, or wallet account before saving to a goal.
                </AppText>
              )}

              {actionType === 'deposit' && (
                <View style={styles.allocatedMonthCard}>
                  <View style={{ flex: 1, paddingRight: 12 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 2 }}>
                      <CalendarClock size={13} color={expenseColors.accentGreen} strokeWidth={1.75} />
                      <AppText style={styles.allocatedMonthTitle}>Budget cycle allocation</AppText>
                    </View>
                    <AppText style={styles.allocatedMonthSubtitle}>
                      {allocateDepositToNextMonth
                        ? `Counts toward ${nextCalMonthKey} buffer`
                        : `Counts toward ${currentCalMonthKey} (this month)`}
                    </AppText>
                  </View>
                  <Switch
                    value={allocateDepositToNextMonth}
                    onValueChange={(val) => {
                      Haptics.selectionAsync().catch(() => {});
                      setAllocateDepositToNextMonth(val);
                    }}
                    trackColor={{ false: '#2B2E3D', true: expenseColors.accentGreen }}
                    thumbColor="#FFFFFF"
                  />
                </View>
              )}
            </ScrollView>

            <View
              style={[
                styles.stickyFooter,
                {
                  paddingBottom: isActionAmountFocused
                    ? 12
                    : Math.max(insets.bottom, 16),
                },
              ]}
            >
              <TouchableOpacity
                style={[
                  Platform.OS === 'ios' && isGlassEffectAPIAvailable()
                    ? styles.stickyCtaGlassTouch
                    : [
                        styles.confirmActionBtn,
                        { backgroundColor: selectedVault?.color || expenseColors.accentPeach },
                      ],
                  liquidAccounts.length === 0 && styles.confirmActionBtnDisabled,
                ]}
                onPress={handleConfirmAction}
                activeOpacity={0.85}
                disabled={liquidAccounts.length === 0}
                accessibilityState={{ disabled: liquidAccounts.length === 0 }}
              >
                {Platform.OS === 'ios' && isGlassEffectAPIAvailable() ? (
                  <GlassView
                    style={[styles.confirmActionBtn, styles.stickyCtaGlass]}
                    isInteractive={liquidAccounts.length > 0}
                    glassEffectStyle="regular"
                    colorScheme="dark"
                    tintColor={selectedVault?.color || expenseColors.accentPeach}
                  >
                    <PiggyBank size={17} color="#101114" strokeWidth={2} />
                    <AppText style={styles.confirmActionBtnText}>
                      {actionType === 'deposit' ? `Save to ${selectedVault?.name}` : 'Confirm withdrawal'}
                    </AppText>
                  </GlassView>
                ) : (
                  <>
                    <PiggyBank size={17} color="#101114" strokeWidth={2} />
                    <AppText style={styles.confirmActionBtnText}>
                      {actionType === 'deposit' ? `Save to ${selectedVault?.name}` : 'Confirm withdrawal'}
                    </AppText>
                  </>
                )}
              </TouchableOpacity>
            </View>
          </KeyboardAvoidingView>
          <KeyboardDoneToolbar nativeID={GOAL_ACTION_TOOLBAR_ID} />
        </SwipeDownSheet>

        {/* Create / Edit Savings Goal Native Liquid Glass Sheet */}
        <SwipeDownSheet
          visible={showNewGoalModal}
          onClose={() => {
            Keyboard.dismiss();
            setShowNewGoalModal(false);
            setEditingVault(null);
          }}
          heightRatio={0.86}
          surfaceTint="rgba(16, 17, 22, 0.92)"
          containerStyle={{
            backgroundColor: '#101114',
            paddingTop: 30,
            paddingBottom: 0,
            paddingHorizontal: 0,
          }}
        >
          {(() => {
            const parsedTarget = parseFloat(goalTarget) || 0;
            const parsedMonthly = parseFloat(goalMonthlyTarget) || 0;
            const savedNow = editingVault?.currentAmount || 0;
            const previewPct = parsedTarget > 0 ? Math.min(Math.round((savedNow / parsedTarget) * 100), 100) : 0;
            return (
              <KeyboardAvoidingView
                behavior={Platform.OS === 'ios' ? undefined : 'height'}
                style={styles.goalSheetShell}
              >
                <View style={styles.goalSheetHeader}>
                  <TouchableOpacity
                    onPress={() => {
                      Keyboard.dismiss();
                      setShowNewGoalModal(false);
                      setEditingVault(null);
                    }}
                    style={styles.sheetCloseCircle}
                    hitSlop={10}
                  >
                    <X size={16} color="#A0A5B5" />
                  </TouchableOpacity>
                  <AppText style={styles.drillHeaderTitle} numberOfLines={1}>
                    {editingVault ? 'Edit savings goal' : 'Create savings goal'}
                  </AppText>
                  <TouchableOpacity
                    onPress={handleSaveGoal}
                    style={styles.goalSheetSaveTop}
                    hitSlop={8}
                  >
                    <AppText style={styles.goalSheetSaveTopText}>Save</AppText>
                  </TouchableOpacity>
                </View>

                <ScrollView
                  style={styles.scroll}
                  contentContainerStyle={[styles.scrollContent, { paddingBottom: 24 }]}
                  keyboardShouldPersistTaps="handled"
                  keyboardDismissMode="interactive"
                  automaticallyAdjustKeyboardInsets={false}
                  showsVerticalScrollIndicator={false}
                >
                  <View style={styles.drillFormBody}>
                    {/* Live Goal Preview Card */}
                    <View style={styles.goalPreviewCard}>
                      <View style={styles.goalTopRow}>
                        <View style={styles.goalEmojiBox}>
                          <AppText style={styles.goalEmojiText}>{goalEmoji}</AppText>
                        </View>
                        <View style={styles.goalInfoCol}>
                          <AppText style={styles.goalName} numberOfLines={1}>
                            {goalName.trim() || 'Goal name'}
                          </AppText>
                          <AppText style={styles.goalTargetText} numberOfLines={1}>
                            {parsedMonthly > 0
                              ? `${sym}${parsedMonthly.toLocaleString('en-IN')}/mo reserved`
                              : parsedTarget > 0
                              ? `${sym}${savedNow.toLocaleString('en-IN')} / ${sym}${parsedTarget.toLocaleString('en-IN')}`
                              : 'Set a target amount'}
                          </AppText>
                        </View>
                        <View style={[styles.goalPctPill, { backgroundColor: `${goalColor}20` }]}>
                          <AppText style={[styles.goalPctText, { color: goalColor }]}>
                            {previewPct}%
                          </AppText>
                        </View>
                      </View>
                      <View style={[styles.progressBarTrack, { marginBottom: 0 }]}>
                        <View
                          style={[
                            styles.progressBarFill,
                            { width: `${previewPct}%`, backgroundColor: goalColor },
                          ]}
                        />
                      </View>
                    </View>

                    {/* Grouped Matte Form Card */}
                    <View style={styles.goalFormCard}>
                      <View style={styles.inputGroup}>
                        <AppText style={styles.fieldLabel}>Icon</AppText>
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 2 }}>
                          {EMOJI_OPTIONS.map((e) => (
                            <TouchableOpacity
                              key={e}
                              style={[styles.emojiPickItem, goalEmoji === e && styles.emojiPickItemActive]}
                              onPress={() => {
                                Haptics.selectionAsync().catch(() => {});
                                setGoalEmoji(e);
                              }}
                            >
                              <AppText style={styles.emojiPickText}>{e}</AppText>
                            </TouchableOpacity>
                          ))}
                        </ScrollView>
                      </View>

                      <View style={styles.inputGroup}>
                        <AppText style={styles.fieldLabel}>Goal name</AppText>
                        <TextInput
                          style={styles.formInput}
                          placeholder="e.g. Emergency Fund, Goa Trip, MacBook"
                          placeholderTextColor="#555866"
                          value={goalName}
                          returnKeyType="next"
                          onChangeText={setGoalName}
                        />
                      </View>

                      {/* 50-50 Target & Monthly Contribution Row */}
                      <View style={styles.inputGroup}>
                        <View style={styles.goalFormHalfRow}>
                          <View style={styles.goalFormHalfCol}>
                            <AppText style={styles.fieldLabel}>Target ({sym})</AppText>
                            <TextInput
                              style={[styles.formInput, styles.formNumericInput]}
                              placeholder="50,000"
                              placeholderTextColor="#555866"
                              keyboardType="decimal-pad"
                              inputAccessoryViewID={GOAL_FORM_TOOLBAR_ID}
                              value={goalTarget}
                              onChangeText={setGoalTarget}
                            />
                          </View>
                          <View style={styles.goalFormHalfCol}>
                            <AppText style={styles.fieldLabel}>Monthly ({sym})</AppText>
                            <TextInput
                              style={[styles.formInput, styles.formNumericInput]}
                              placeholder="3,000"
                              placeholderTextColor="#555866"
                              keyboardType="decimal-pad"
                              inputAccessoryViewID={GOAL_FORM_TOOLBAR_ID}
                              value={goalMonthlyTarget}
                              onChangeText={setGoalMonthlyTarget}
                            />
                          </View>
                        </View>
                        <AppText style={styles.fieldHint}>
                          Optional monthly amount is auto-reserved from your salary buffer.
                        </AppText>
                      </View>

                      <View style={[styles.inputGroup, { marginBottom: 0 }]}>
                        <AppText style={styles.fieldLabel}>Accent color</AppText>
                        <View style={styles.colorsRow}>
                          {COLOR_OPTIONS.map((c) => (
                            <TouchableOpacity
                              key={c}
                              style={[
                                styles.colorDot,
                                { backgroundColor: c },
                                goalColor === c && styles.colorDotActive,
                              ]}
                              onPress={() => {
                                Haptics.selectionAsync().catch(() => {});
                                setGoalColor(c);
                              }}
                            >
                              {goalColor === c && <Check size={12} color="#101114" strokeWidth={3} />}
                            </TouchableOpacity>
                          ))}
                        </View>
                      </View>
                    </View>
                  </View>
                </ScrollView>

                <View
                  style={[
                    styles.stickyFooter,
                    {
                      paddingBottom:
                        Platform.OS === 'ios'
                          ? Math.max(insets.bottom, 12)
                          : Math.max(insets.bottom, 14),
                    },
                  ]}
                >
                  <TouchableOpacity
                    style={
                      Platform.OS === 'ios' && isGlassEffectAPIAvailable()
                        ? styles.stickyCtaGlassTouch
                        : styles.createGoalBtn
                    }
                    onPress={handleSaveGoal}
                    activeOpacity={0.85}
                  >
                    {Platform.OS === 'ios' && isGlassEffectAPIAvailable() ? (
                      <GlassView
                        style={[styles.createGoalBtn, styles.stickyCtaGlass]}
                        isInteractive={true}
                        glassEffectStyle="regular"
                        colorScheme="dark"
                        tintColor={expenseColors.accentPeach}
                      >
                        <Check size={16} color="#101114" strokeWidth={2.25} />
                        <AppText style={styles.createGoalBtnText}>
                          {editingVault ? 'Save changes' : 'Create savings goal'}
                        </AppText>
                      </GlassView>
                    ) : (
                      <>
                        <Check size={16} color="#101114" strokeWidth={2.25} />
                        <AppText style={styles.createGoalBtnText}>
                          {editingVault ? 'Save changes' : 'Create savings goal'}
                        </AppText>
                      </>
                    )}
                  </TouchableOpacity>
                </View>
                <KeyboardDoneToolbar nativeID={GOAL_FORM_TOOLBAR_ID} />
              </KeyboardAvoidingView>
            );
          })()}
        </SwipeDownSheet>

        {/* Edit / Add Account Sheet */}
        <EditAccountModal
          visible={showEditModal}
          account={selectedAccountForEdit}
          onClose={() => setShowEditModal(false)}
        />
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#101114',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.05)',
  },
  headerBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerBackBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    minWidth: 64,
    height: 36,
  },
  headerBackText: {
    color: '#EDEDED',
    fontSize: 15,
    fontWeight: '500',
  },
  headerBackSpacer: {
    minWidth: 64,
  },
  drillHeaderTitle: {
    flex: 1,
    color: '#EDEDED',
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'center',
  },
  tabSegment: {
    flexDirection: 'row',
    backgroundColor: '#171920',
    borderRadius: 12,
    padding: 3,
    gap: 3,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
  },
  tabBtn: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 9,
  },
  tabBtnActive: {
    backgroundColor: expenseColors.accentPeach,
  },
  tabBtnText: {
    color: '#8E919D',
    fontSize: 12,
    fontWeight: '500',
  },
  tabBtnTextActive: {
    color: '#101114',
    fontWeight: '600',
  },
  addBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#171920',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  addBtnGlassTouch: {
    width: 34,
    height: 34,
    borderRadius: 17,
    overflow: 'hidden',
  },
  addBtnGlass: {
    backgroundColor: 'transparent',
    borderWidth: 0,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
    gap: 14,
  },
  summaryBar: {
    backgroundColor: '#1A1D23',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.05)',
    gap: 4,
  },
  summaryBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  summaryBarLabel: {
    color: '#707587',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  summaryBarVal: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  summaryBarSub: {
    color: '#8E919D',
    fontSize: 11,
    fontWeight: '600',
  },
  summaryChipsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  summaryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
  },
  summaryChipLabel: {
    color: '#8E919D',
    fontSize: 11,
    fontWeight: '600',
  },
  summaryChipVal: {
    color: '#E1E4EA',
    fontSize: 11,
    fontWeight: '700',
  },
  summaryChipDue: {
    backgroundColor: 'rgba(244, 139, 139, 0.08)',
    borderColor: 'rgba(244, 139, 139, 0.18)',
  },
  summaryChipDueLabel: {
    color: '#F48B8B',
    fontSize: 11,
    fontWeight: '600',
  },
  summaryChipDueVal: {
    color: '#F48B8B',
    fontSize: 11,
    fontWeight: '700',
  },
  sectionTitle: {
    color: expenseColors.textSubtle,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginTop: 4,
  },
  listStack: {
    gap: 12,
  },
  accountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1A1D23',
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.05)',
    gap: 14,
  },
  iconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#232633',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  infoCol: {
    flex: 1,
    minWidth: 0,
    marginRight: 8,
    justifyContent: 'center',
    gap: 3,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minWidth: 0,
  },
  accountName: {
    color: '#FFFFFF',
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '700',
    flexShrink: 1,
  },
  creditDueDetails: {
    gap: 1,
  },
  dueBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    flexShrink: 0,
  },
  dueBadgeUpcoming: {
    backgroundColor: 'rgba(255, 157, 102, 0.15)',
  },
  dueBadgeUrgent: {
    backgroundColor: 'rgba(255, 107, 107, 0.15)',
  },
  dueBadgePaid: {
    backgroundColor: 'rgba(169, 223, 191, 0.12)',
  },
  dueBadgeUnbilled: {
    backgroundColor: 'rgba(126, 182, 255, 0.14)',
  },
  dueBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  dueBadgeUpcomingText: {
    color: expenseColors.accentPeach,
  },
  dueBadgeUrgentText: {
    color: '#FF6B6B',
  },
  dueBadgePaidText: {
    color: expenseColors.accentGreen,
  },
  dueBadgeUnbilledText: {
    color: '#7EB6FF',
  },
  balanceText: {
    color: '#8E95A5',
    fontSize: 13,
    lineHeight: 17,
    fontWeight: '500',
  },
  dueText: {
    color: expenseColors.accentRed,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '600',
  },
  dueDateText: {
    color: '#A0A5B5',
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '500',
  },
  upcomingText: {
    color: '#7EB6FF',
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '500',
  },
  unbilledText: {
    color: '#8E95A5',
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
  },
  rightGroup: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    flexShrink: 0,
  },
  payBillBtn: {
    backgroundColor: expenseColors.accentPeach,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 7,
  },
  payBillBtnText: {
    color: '#0F1015',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  txBadge: {
    backgroundColor: '#232633',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  txBadgeText: {
    color: '#8E95A5',
    fontSize: 11,
    fontWeight: '600',
  },
  unarchiveBtn: {
    backgroundColor: '#272224',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 157, 102, 0.35)',
  },
  unarchiveBtnText: {
    color: '#FF9D66',
    fontSize: 12,
    fontWeight: '700',
  },

  // Goals List Styles (Quiet matte #171920 / #20232C + 50-50 tiles, preserving vault colors)
  goalSummaryCard: {
    backgroundColor: '#171920',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
    gap: 10,
  },
  goalSummaryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  goalSummaryHeaderTitle: {
    color: '#EDEDED',
    fontSize: 14,
    fontWeight: '600',
  },
  goalSummaryHeaderSub: {
    color: '#8E919D',
    fontSize: 12,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  goalSummaryHalfRow: {
    flexDirection: 'row',
    gap: 10,
  },
  goalSummaryTile: {
    flex: 1,
    backgroundColor: '#20232C',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
    gap: 4,
  },
  goalSummaryTileLabel: {
    color: '#8E919D',
    fontSize: 11,
    fontWeight: '500',
  },
  goalSummaryTileVal: {
    color: '#EDEDED',
    fontSize: 16,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  goalsListStack: {
    gap: 12,
  },
  goalCard: {
    backgroundColor: '#171920',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
  },
  goalTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
  },
  goalEmojiBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: '#20232C',
    alignItems: 'center',
    justifyContent: 'center',
  },
  goalEmojiText: {
    fontSize: 18,
  },
  goalInfoCol: {
    flex: 1,
    minWidth: 0,
  },
  goalName: {
    color: '#EDEDED',
    fontSize: 15,
    lineHeight: 19,
    fontWeight: '600',
  },
  goalTargetText: {
    color: '#8E919D',
    fontSize: 12,
    lineHeight: 16,
    marginTop: 1,
    fontVariant: ['tabular-nums'],
  },
  goalPctPill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  goalEditIconBtn: {
    width: 30,
    height: 30,
    borderRadius: 10,
    backgroundColor: '#20232C',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
  },
  goalPctText: {
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  progressBarTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: '#20232C',
    overflow: 'hidden',
    marginBottom: 10,
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 3,
  },
  goalMetricsHalfRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 12,
  },
  goalMetricTile: {
    flex: 1,
    backgroundColor: '#20232C',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.05)',
    gap: 2,
  },
  savedLabel: {
    color: '#8E919D',
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '500',
  },
  savedValue: {
    color: '#EDEDED',
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  targetValue: {
    color: '#A2A5B0',
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  goalActionBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  goalWithdrawBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: '#20232C',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
  },
  goalWithdrawBtnText: {
    color: '#EDEDED',
    fontSize: 13,
    fontWeight: '500',
  },
  goalDepositBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
  },
  goalDepositBtnText: {
    color: '#101114',
    fontSize: 13,
    fontWeight: '600',
  },
  emptyGoalsBox: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#171920',
    borderRadius: 16,
    padding: 28,
    marginTop: 6,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
  },
  emptyGoalsTitle: {
    color: '#EDEDED',
    fontSize: 16,
    fontWeight: '600',
    marginTop: 12,
    marginBottom: 6,
  },
  emptyGoalsSub: {
    color: '#8E919D',
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
    marginBottom: 18,
  },
  emptyCreateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: expenseColors.accentPeach,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
  },
  emptyCreateBtnText: {
    color: '#101114',
    fontSize: 14,
    fontWeight: '600',
  },

  // In-Sheet Drill-In Views
  actionSheetShell: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  goalSheetShell: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  actionSheetScrollContent: {
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 20,
    gap: 14,
  },
  sheetHeaderRightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  drillContainer: {
    gap: 14,
  },
  stickyFooter: {
    paddingHorizontal: 18,
    paddingTop: 10,
    backgroundColor: 'transparent',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
  },
  sheetTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  sheetHeaderTitle: {
    flex: 1,
    color: '#EDEDED',
    fontSize: 17,
    fontWeight: '700',
  },
  sheetCloseCircle: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  goalSheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.06)',
    gap: 10,
  },
  goalSheetSaveTop: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(248, 177, 149, 0.16)',
  },
  goalSheetSaveTopText: {
    color: expenseColors.accentPeach,
    fontSize: 13,
    fontWeight: '700',
  },
  stickyCtaGlassTouch: {
    borderRadius: 14,
    overflow: 'hidden',
  },
  stickyCtaGlass: {
    backgroundColor: 'transparent',
    overflow: 'hidden',
  },
  drillFormBody: {
    gap: 14,
  },
  goalPreviewCard: {
    backgroundColor: '#171920',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
  },
  goalFormCard: {
    backgroundColor: '#171920',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
  },
  drillGoalContextCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#171920',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
  },
  subSheetEmojiBadge: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#20232C',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetEmoji: {
    fontSize: 22,
  },
  sheetTitle: {
    color: '#EDEDED',
    fontSize: 16,
    lineHeight: 21,
    fontWeight: '600',
  },
  sheetSub: {
    color: '#8E919D',
    fontSize: 12,
    lineHeight: 16,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },
  amountInputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#171920',
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
  },
  amountCurrencySymbol: {
    color: expenseColors.accentPeach,
    fontSize: 32,
    lineHeight: 38,
    fontWeight: '500',
    marginRight: 6,
  },
  amountInput: {
    color: '#EDEDED',
    fontSize: 32,
    lineHeight: 38,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
    includeFontPadding: false,
    paddingVertical: 0,
    minWidth: 100,
  },
  presetChipsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  presetChip: {
    flex: 1,
    backgroundColor: '#171920',
    paddingVertical: 9,
    borderRadius: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
  },
  presetChipText: {
    color: '#EDEDED',
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  accountSelectSection: {
    gap: 8,
  },
  accountSelectTrigger: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: '#171920',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  accountSelectTriggerCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  accountSelectTriggerName: {
    color: '#EDEDED',
    fontSize: 14,
    fontWeight: '600',
  },
  accountSelectTriggerBalance: {
    color: '#8E95A5',
    fontSize: 12,
    fontWeight: '500',
  },
  noLiquidAccountText: {
    color: '#8E95A5',
    fontSize: 12,
    lineHeight: 17,
  },
  allocatedMonthCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#171920',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
  },
  allocatedMonthTitle: {
    color: '#8E919D',
    fontSize: 11,
    fontWeight: '500',
  },
  allocatedMonthSubtitle: {
    color: '#EDEDED',
    fontSize: 13,
    fontWeight: '500',
    marginTop: 2,
    lineHeight: 17,
  },
  accountSelectLabel: {
    color: '#8E919D',
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
  },
  confirmActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 14,
  },
  confirmActionBtnDisabled: {
    opacity: 0.45,
  },
  confirmActionBtnText: {
    color: '#101114',
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '600',
  },
  emojiPickItem: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: '#20232C',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
  },
  emojiPickItemActive: {
    borderColor: expenseColors.accentGreen,
    backgroundColor: expenseColors.accentGreenBg,
  },
  emojiPickText: {
    fontSize: 20,
  },
  inputGroup: {
    marginBottom: 16,
    gap: 6,
  },
  goalFormHalfRow: {
    flexDirection: 'row',
    gap: 10,
  },
  goalFormHalfCol: {
    flex: 1,
    gap: 6,
  },
  fieldLabel: {
    color: '#8E919D',
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
  },
  fieldHint: {
    color: '#656A7B',
    fontSize: 11,
    lineHeight: 15,
    marginTop: 2,
  },
  formInput: {
    backgroundColor: '#20232C',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: '#EDEDED',
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '500',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
    includeFontPadding: false,
    textAlignVertical: 'center',
  },
  formNumericInput: {
    fontVariant: ['tabular-nums'],
  },
  colorsRow: {
    flexDirection: 'row',
    gap: 12,
    paddingVertical: 4,
  },
  colorDot: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  colorDotActive: {
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  createGoalBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: expenseColors.accentPeach,
    paddingVertical: 14,
    borderRadius: 14,
  },
  createGoalBtnText: {
    color: '#101114',
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '600',
  },
  goalPaceNote: {
    color: '#8E919D',
    fontSize: 12,
    fontWeight: '400',
    marginBottom: 10,
    fontVariant: ['tabular-nums'],
  },
});
