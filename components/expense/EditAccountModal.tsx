import React, { useState, useEffect, useMemo } from 'react';
import {
  View,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  Alert,
  Platform,
  Keyboard,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import {
  X,
  Landmark,
  CreditCard as LucideCreditCard,
  Wallet as LucideWallet,
  Info,
  Edit3,
  Archive,
  Trash2,
  ChevronRight,
  Calculator,
  Sparkles,
  CheckCircle2,
  Calendar,
  Clock,
} from 'lucide-react-native';
import { SymbolView } from 'expo-symbols';
import * as Haptics from 'expo-haptics';
import { GlassView, isGlassEffectAPIAvailable } from 'expo-glass-effect';
import { AppText, KeyboardDoneToolbar, SwipeDownSheet } from '@/components/ui';
import { useExpenseStore } from '@/store/useExpenseStore';
import { useShallow } from 'zustand/react/shallow';
import { expenseColors } from '@/constants/expenseColors';
import { ExpenseAccount } from '@/types/expense';
import { roundMoney } from '@/utils/currency';
import { logAction } from '@/utils/auditLog';
import { getCreditCardDueStatus } from '@/utils/creditCard';
import { AccountIcon } from './AccountIcon';

interface EditAccountModalProps {
  visible: boolean;
  account: ExpenseAccount | null; // null = Add Account mode
  onClose: () => void;
  onDeleted?: () => void;
  onSaved?: (accountName?: string) => void;
}

const EDIT_ACCOUNT_NUMERIC_TOOLBAR_ID = 'edit-account-numeric-done';

type AccountType = 'savings' | 'credit' | 'wallet' | 'cash';

export const EditAccountModal: React.FC<EditAccountModalProps> = ({
  visible,
  account,
  onClose,
  onDeleted,
  onSaved,
}) => {
  const {
  addAccount,
  updateAccount,
  deleteAccount,
  archiveAccount,
  unarchiveAccount,
  transactions,
  currencySymbol,
} = useExpenseStore(
  useShallow((s) => ({
    addAccount: s.addAccount,
    updateAccount: s.updateAccount,
    deleteAccount: s.deleteAccount,
    archiveAccount: s.archiveAccount,
    unarchiveAccount: s.unarchiveAccount,
    transactions: s.transactions,
    currencySymbol: s.currencySymbol,
  }))
);
  const sym = currencySymbol || '₹';

  const [name, setName] = useState<string>('');
  const [type, setType] = useState<AccountType>('savings');
  const [openingBalance, setOpeningBalance] = useState<string>('0');
  const [showBalanceInput, setShowBalanceInput] = useState<boolean>(false);
  const [balanceMode, setBalanceMode] = useState<'historical' | 'reconcile'>('historical');
  const [currentBalanceInput, setCurrentBalanceInput] = useState<string>('0');
  const [dueDayInput, setDueDayInput] = useState<string>('');
  const [billingDayInput, setBillingDayInput] = useState<string>('');

  const isEditMode = account !== null;

  useEffect(() => {
    if (account) {
      setName(account.name);
      setType(account.type || 'savings');
      setOpeningBalance((account.openingBalance ?? 0).toString());
      const currentVal = (account.type === 'credit' ? account.dueAmount || 0 : account.balance) || 0;
      setCurrentBalanceInput(currentVal.toString());
      setBalanceMode('historical');
      setDueDayInput(account.dueDay ? account.dueDay.toString() : '');
      setBillingDayInput(account.billingDay ? account.billingDay.toString() : '');
    } else {
      setName('');
      setType('savings');
      setOpeningBalance('0');
      setCurrentBalanceInput('0');
      setBalanceMode('historical');
      setDueDayInput('');
      setBillingDayInput('');
    }
    setShowBalanceInput(false);
  }, [account, visible]);

  // Number of transactions linked to this account & calculate net transactional flow
  const netTxEffect = useMemo(() => {
    if (!account) return { incomeSum: 0, expenseSum: 0, netBalanceEffect: 0, netDueEffect: 0, count: 0 };
    const accNameLower = (account.name || '').trim().toLowerCase();
    let incomeSum = 0;
    let expenseSum = 0;
    let count = 0;

    for (const t of transactions) {
      const isFrom =
        t.accountId === account.id ||
        (t.accountName && accNameLower && t.accountName.trim().toLowerCase() === accNameLower);
      const isTo =
        t.toAccountId === account.id ||
        (t.toAccountName && accNameLower && t.toAccountName.trim().toLowerCase() === accNameLower);

      if (!isFrom && !isTo) continue;
      count += 1;

      if (t.type === 'expense' && isFrom) {
        expenseSum += t.amount;
      } else if (t.type === 'income' && isFrom) {
        incomeSum += t.amount;
      } else if (t.type === 'transfer') {
        if (isFrom) expenseSum += t.amount;
        if (isTo) incomeSum += t.amount;
      } else if (t.type === 'debt_lend' && isFrom) {
        expenseSum += t.amount;
      } else if (t.type === 'debt_borrow' && isFrom) {
        incomeSum += t.amount;
      } else if (t.type === 'vault_deposit' && isFrom) {
        expenseSum += t.amount;
      } else if (t.type === 'vault_withdraw' && isFrom) {
        incomeSum += t.amount;
      }
    }

    return {
      incomeSum: roundMoney(incomeSum),
      expenseSum: roundMoney(expenseSum),
      netBalanceEffect: roundMoney(incomeSum - expenseSum),
      netDueEffect: roundMoney(expenseSum - incomeSum),
      count,
    };
  }, [account, transactions]);

  const linkedTxCount = netTxEffect.count;

  // Calculate required opening balance from known current balance:
  // For Bank/Savings: Known Current = Opening + (Income - Expense) => Opening = Known Current - (Income - Expense)
  // For Credit: Known Due = Opening Due + (Expense - Income) => Opening Due = Known Due - (Expense - Income)
  const calculatedOpeningFromReconciliation = useMemo(() => {
    if (!account) return 0;
    const clean = currentBalanceInput.trim().replace(/,/g, '');
    const entered = clean === '' ? 0 : parseFloat(clean);
    if (isNaN(entered)) return 0;

    const isCreditType = type === 'credit';
    if (isCreditType) {
      return roundMoney(Math.max(0, entered - netTxEffect.netDueEffect));
    } else {
      return roundMoney(entered - netTxEffect.netBalanceEffect);
    }
  }, [account, currentBalanceInput, type, netTxEffect]);

  const creditDuePreview = useMemo(() => {
    if (type !== 'credit') return null;
    const parsedDue = dueDayInput.trim() ? parseInt(dueDayInput.trim(), 10) : undefined;
    const parsedBill = billingDayInput.trim() ? parseInt(billingDayInput.trim(), 10) : undefined;
    const dueAmt = account?.dueAmount || parseFloat(openingBalance || '0') || 0;
    // Stored unbilled amount is only valid for the saved billing day.
    return getCreditCardDueStatus(parsedDue, parsedBill, dueAmt, undefined, parsedBill === account?.billingDay ? account?.unbilledDue : undefined);
  }, [type, dueDayInput, billingDayInput, account, openingBalance]);

  const handleSave = () => {
    if (!name.trim()) {
      alert('Please enter an account name.');
      return;
    }

    const isCreditType = type === 'credit';
    let numOpening = parseFloat(openingBalance.trim().replace(/,/g, '')) || 0;
    const parsedDueDay = isCreditType && dueDayInput.trim() ? Math.min(31, Math.max(1, parseInt(dueDayInput.trim(), 10))) : undefined;
    const parsedBillingDay = isCreditType && billingDayInput.trim() ? Math.min(31, Math.max(1, parseInt(billingDayInput.trim(), 10))) : undefined;

    if (isEditMode && account) {
      if (balanceMode === 'reconcile') {
        numOpening = calculatedOpeningFromReconciliation;
        const enteredClean = parseFloat(currentBalanceInput.trim().replace(/,/g, '')) || 0;
        logAction('account', `Reconciled account "${name.trim()}" to actual ${isCreditType ? 'due' : 'balance'} ${sym}${enteredClean}`, {
          accountId: account.id,
          accountName: name.trim(),
          enteredTarget: enteredClean,
          calculatedOpening: numOpening,
          netEffect: isCreditType ? netTxEffect.netDueEffect : netTxEffect.netBalanceEffect,
        });
      }

      updateAccount(account.id, {
        name: name.trim(),
        type,
        openingBalance: numOpening,
        dueDay: parsedDueDay,
        billingDay: parsedBillingDay,
      });
    } else {
      addAccount({
        name: name.trim(),
        type,
        openingBalance: numOpening,
        balance: isCreditType ? 0 : numOpening,
        dueAmount: isCreditType && numOpening > 0 ? numOpening : undefined,
        statusType: isCreditType && numOpening > 0 ? 'due' : 'positive',
        dueDay: parsedDueDay,
        billingDay: parsedBillingDay,
      });
    }

    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    onSaved?.(name.trim());
    onClose();
  };

  const handleArchive = () => {
    if (!account) return;
    if (account.isArchived) {
      unarchiveAccount(account.id);
      onClose();
    } else {
      Alert.alert(
        'Archive Account',
        `Are you sure you want to archive "${account.name}"?`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Archive',
            style: 'default',
            onPress: () => {
              archiveAccount(account.id);
              onClose();
            },
          },
        ]
      );
    }
  };

  const handleDelete = () => {
    if (!account) return;
    Alert.alert(
      'Delete Account',
      `Are you sure you want to delete "${account.name}"? Linked transactions will be preserved.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            deleteAccount(account.id);
            onClose();
            onDeleted?.();
          },
        },
      ]
    );
  };

  const insets = useSafeAreaInsets();

  return (
    <SwipeDownSheet
      visible={visible}
      onClose={() => {
        Keyboard.dismiss();
        onClose();
      }}
      heightRatio={0.88}
      surfaceTint="rgba(16, 17, 22, 0.92)"
      containerStyle={{
        backgroundColor: '#101114',
        paddingTop: 30,
        paddingBottom: 0,
        paddingHorizontal: 0,
      }}
    >
      <View style={styles.container}>
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerSideLeft}>
            <TouchableOpacity
              onPress={() => {
                Keyboard.dismiss();
                onClose();
              }}
              style={styles.closeBtn}
              accessibilityRole="button"
              accessibilityLabel="Close account editor"
            >
              <X size={18} color="#B8BDCC" />
            </TouchableOpacity>
          </View>
          <AppText style={styles.headerTitle}>
            {isEditMode ? 'EDIT ACCOUNT' : 'ADD ACCOUNT'}
          </AppText>
          <View style={styles.headerSideRight}>
            <TouchableOpacity
              style={
                Platform.OS === 'ios' && isGlassEffectAPIAvailable()
                  ? styles.headerSaveBtnGlassTouch
                  : styles.headerSaveBtn
              }
              onPress={() => {
                Keyboard.dismiss();
                handleSave();
              }}
              activeOpacity={0.8}
              accessibilityRole="button"
              accessibilityLabel={isEditMode ? 'Save changes' : 'Create account'}
            >
              {Platform.OS === 'ios' && isGlassEffectAPIAvailable() ? (
                <GlassView
                  style={[styles.headerSaveBtn, styles.headerSaveBtnGlass]}
                    // The outer TouchableOpacity owns the action. An interactive
                    // GlassView here can swallow the tap on native sheet builds.
                    isInteractive={false}
                  glassEffectStyle="regular"
                  colorScheme="dark"
                  tintColor={expenseColors.accentPeach}
                >
                  <AppText style={styles.headerSaveBtnText}>
                    {isEditMode ? 'Save' : 'Create'}
                  </AppText>
                </GlassView>
              ) : (
                <AppText style={styles.headerSaveBtnText}>
                  {isEditMode ? 'Save' : 'Create'}
                </AppText>
              )}
            </TouchableOpacity>
          </View>
        </View>

        <KeyboardAwareScrollView
          style={styles.scroll}
          contentContainerStyle={[styles.scrollContent, { paddingBottom: Math.max(insets.bottom, 24) + 80 }]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          bottomOffset={24}
          extraKeyboardSpace={16}
        >
          {/* ACCOUNT NAME */}
          <View style={styles.section}>
            <AppText style={styles.label}>ACCOUNT NAME</AppText>
            <TextInput
              style={styles.textInput}
              placeholder="e.g. HDFC, Slice, SBI"
              placeholderTextColor="#73798C"
              value={name}
              onChangeText={setName}
              returnKeyType="done"
              onSubmitEditing={() => Keyboard.dismiss()}
            />
          </View>

          {/* ACCOUNT TYPE */}
          <View style={styles.section}>
            <AppText style={styles.label}>ACCOUNT TYPE</AppText>
            <View style={styles.typeRow}>
              <TouchableOpacity
                style={[
                  styles.typePill,
                  type === 'savings' && styles.typePillSelected,
                ]}
                onPress={() => {
                  Keyboard.dismiss();
                  setType('savings');
                }}
              >
                {Platform.OS === 'ios' ? (
                  <SymbolView
                    name="building.columns.fill"
                    size={14}
                    tintColor={type === 'savings' ? '#0F1015' : '#8E919D'}
                  />
                ) : (
                  <Landmark
                    size={14}
                    color={type === 'savings' ? '#0F1015' : '#8E919D'}
                  />
                )}
                <AppText
                  style={[
                    styles.typePillText,
                    type === 'savings' && styles.typePillTextSelected,
                  ]}
                >
                  SAVINGS
                </AppText>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.typePill,
                  type === 'credit' && styles.typePillSelected,
                ]}
                onPress={() => {
                  Keyboard.dismiss();
                  setType('credit');
                }}
              >
                {Platform.OS === 'ios' ? (
                  <SymbolView
                    name="creditcard.fill"
                    size={14}
                    tintColor={type === 'credit' ? '#0F1015' : '#8E919D'}
                  />
                ) : (
                  <LucideCreditCard
                    size={14}
                    color={type === 'credit' ? '#0F1015' : '#8E919D'}
                  />
                )}
                <AppText
                  style={[
                    styles.typePillText,
                    type === 'credit' && styles.typePillTextSelected,
                  ]}
                >
                  CREDIT
                </AppText>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.typePill,
                  type === 'wallet' && styles.typePillSelected,
                ]}
                onPress={() => {
                  Keyboard.dismiss();
                  setType('wallet');
                }}
              >
                {Platform.OS === 'ios' ? (
                  <SymbolView
                    name="wallet.pass.fill"
                    size={14}
                    tintColor={type === 'wallet' ? '#0F1015' : '#8E919D'}
                  />
                ) : (
                  <LucideWallet
                    size={14}
                    color={type === 'wallet' ? '#0F1015' : '#8E919D'}
                  />
                )}
                <AppText
                  style={[
                    styles.typePillText,
                    type === 'wallet' && styles.typePillTextSelected,
                  ]}
                >
                  WALLET
                </AppText>
              </TouchableOpacity>
            </View>
          </View>

          {/* INFO BANNER */}
          <View style={styles.infoBanner}>
            <Info size={16} color="#8E919D" />
            <AppText style={styles.infoText}>
              {linkedTxCount} transaction{linkedTxCount !== 1 ? 's' : ''} linked to this account.
            </AppText>
          </View>

          {/* CREDIT CARD STATEMENT & DUE TRACKING */}
          {type === 'credit' && (
            <View style={styles.creditCardSettingsBox}>
              <View style={styles.creditCardSettingsHeader}>
                <Calendar size={14} color={expenseColors.accentPeach} />
                <AppText style={styles.creditCardSettingsTitle}>STATEMENT & DUE DATES</AppText>
              </View>
              <AppText style={styles.inputHelpText}>
                Set your monthly billing cycle to track due dates and settle bills easily.
              </AppText>

              <View style={styles.cycleInputsRow}>
                <View style={styles.cycleInputCol}>
                  <AppText style={styles.cycleInputLabel}>PAYMENT DUE DAY</AppText>
                  <View style={styles.cycleInputWrapper}>
                    <TextInput
                      style={styles.cycleDayInput}
                      placeholder="e.g. 5"
                      placeholderTextColor="#555866"
                      keyboardType="number-pad"
                      inputAccessoryViewID={EDIT_ACCOUNT_NUMERIC_TOOLBAR_ID}
                      maxLength={2}
                      value={dueDayInput}
                      onChangeText={(val) => {
                        const clean = val.replace(/[^0-9]/g, '');
                        if (!clean) {
                          setDueDayInput('');
                          return;
                        }
                        const num = parseInt(clean, 10);
                        setDueDayInput(Math.min(31, Math.max(1, num)).toString());
                      }}
                      returnKeyType="done"
                      onSubmitEditing={() => Keyboard.dismiss()}
                    />
                    <AppText style={styles.cycleDaySuffix}>of month</AppText>
                  </View>
                </View>

                <View style={styles.cycleInputCol}>
                  <AppText style={styles.cycleInputLabel}>BILL GENERATION</AppText>
                  <View style={styles.cycleInputWrapper}>
                    <TextInput
                      style={styles.cycleDayInput}
                      placeholder="e.g. 18"
                      placeholderTextColor="#555866"
                      keyboardType="number-pad"
                      inputAccessoryViewID={EDIT_ACCOUNT_NUMERIC_TOOLBAR_ID}
                      maxLength={2}
                      value={billingDayInput}
                      onChangeText={(val) => {
                        const clean = val.replace(/[^0-9]/g, '');
                        if (!clean) {
                          setBillingDayInput('');
                          return;
                        }
                        const num = parseInt(clean, 10);
                        setBillingDayInput(Math.min(31, Math.max(1, num)).toString());
                      }}
                      returnKeyType="done"
                      onSubmitEditing={() => Keyboard.dismiss()}
                    />
                    <AppText style={styles.cycleDaySuffix}>of month</AppText>
                  </View>
                </View>
              </View>

              {/* Cycle presets chips */}
              <View style={styles.cyclePresetsRow}>
                <TouchableOpacity
                  style={styles.cyclePresetChip}
                  onPress={() => {
                    Keyboard.dismiss();
                    Haptics.selectionAsync().catch(() => {});
                    setDueDayInput('5');
                    setBillingDayInput('18');
                  }}
                >
                  <AppText style={styles.cyclePresetChipText}>Bill 18th • Due 5th</AppText>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.cyclePresetChip}
                  onPress={() => {
                    Keyboard.dismiss();
                    Haptics.selectionAsync().catch(() => {});
                    setDueDayInput('15');
                    setBillingDayInput('25');
                  }}
                >
                  <AppText style={styles.cyclePresetChipText}>Bill 25th • Due 15th</AppText>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.cyclePresetChip}
                  onPress={() => {
                    Keyboard.dismiss();
                    Haptics.selectionAsync().catch(() => {});
                    setDueDayInput('20');
                    setBillingDayInput('1');
                  }}
                >
                  <AppText style={styles.cyclePresetChipText}>Bill 1st • Due 20th</AppText>
                </TouchableOpacity>
              </View>

              {/* Live Preview of Due Status */}
              {creditDuePreview?.hasDueInfo && (
                <View style={styles.duePreviewBadge}>
                  <Clock size={12} color={creditDuePreview.isUrgent ? '#FF6B6B' : expenseColors.accentPeach} />
                  <AppText style={[styles.duePreviewText, creditDuePreview.isUrgent && styles.duePreviewUrgentText]}>
                    Status: {creditDuePreview.badgeLabel} {creditDuePreview.dueDateFormatted ? `(${creditDuePreview.dueDateFormatted})` : ''}
                  </AppText>
                </View>
              )}
            </View>
          )}

          {/* ADJUST OPENING BALANCE CARD */}
          <TouchableOpacity
            style={styles.balanceCard}
            onPress={() => {
              Keyboard.dismiss();
              setShowBalanceInput(!showBalanceInput);
            }}
            activeOpacity={0.75}
          >
            <View style={styles.balanceIconBox}>
              <Edit3 size={18} color="#FFFFFF" />
            </View>
            <View style={{ flex: 1 }}>
              <AppText style={styles.balanceCardTitle}>
                {type === 'credit' ? 'Opening Card Due / Balance' : 'Opening Balance'}
              </AppText>
              <AppText style={styles.balanceCardSub}>
                {isEditMode && account
                  ? type === 'credit'
                    ? `Current Due: ${sym}${(account.dueAmount || 0).toLocaleString('en-IN')} • Base Opening: ${sym}${parseFloat(openingBalance || '0').toLocaleString('en-IN')}`
                    : `Current: ${sym}${account.balance.toLocaleString('en-IN')} • Base Opening: ${sym}${parseFloat(openingBalance || '0').toLocaleString('en-IN')}`
                  : `Base Opening: ${sym}${parseFloat(openingBalance || '0').toLocaleString('en-IN')}`}
              </AppText>
            </View>
            <ChevronRight size={18} color="#8E919D" />
          </TouchableOpacity>

          {/* Balance / Due Input Fields when expanded */}
          {showBalanceInput && (
            <View style={styles.balanceInputBlock}>
              {isEditMode && account && (
                <View style={styles.balanceModeToggleRow}>
                  <TouchableOpacity
                    style={[
                      styles.balanceModeTab,
                      balanceMode === 'historical' && styles.balanceModeTabActive,
                    ]}
                    onPress={() => {
                      Keyboard.dismiss();
                      Haptics.selectionAsync().catch(() => {});
                      setBalanceMode('historical');
                    }}
                  >
                    <Edit3 size={12} color={balanceMode === 'historical' ? '#0F1015' : '#8E919D'} />
                    <AppText
                      style={[
                        styles.balanceModeTabText,
                        balanceMode === 'historical' && styles.balanceModeTabTextActive,
                      ]}
                    >
                      HISTORICAL OPENING
                    </AppText>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[
                      styles.balanceModeTab,
                      balanceMode === 'reconcile' && styles.balanceModeTabActive,
                    ]}
                    onPress={() => {
                      Keyboard.dismiss();
                      Haptics.selectionAsync().catch(() => {});
                      setBalanceMode('reconcile');
                    }}
                  >
                    <Calculator size={12} color={balanceMode === 'reconcile' ? '#0F1015' : '#8E919D'} />
                    <AppText
                      style={[
                        styles.balanceModeTabText,
                        balanceMode === 'reconcile' && styles.balanceModeTabTextActive,
                      ]}
                    >
                      RECONCILE TO ACTUAL
                    </AppText>
                  </TouchableOpacity>
                </View>
              )}

              {balanceMode === 'historical' || !isEditMode ? (
                <View style={styles.section}>
                  <AppText style={styles.label}>
                    {type === 'credit' ? `STARTING OPENING DUE (${sym})` : `STARTING OPENING BALANCE (${sym})`}
                  </AppText>
                  <AppText style={styles.inputHelpText}>
                    Enter the starting balance before historical transactions were imported.
                  </AppText>
                  <TextInput
                    style={styles.textInput}
                    placeholder="0"
                    placeholderTextColor="#555866"
                    keyboardType="decimal-pad"
                    inputAccessoryViewID={EDIT_ACCOUNT_NUMERIC_TOOLBAR_ID}
                    value={openingBalance}
                    onChangeText={setOpeningBalance}
                    returnKeyType="done"
                    onSubmitEditing={() => Keyboard.dismiss()}
                  />
                </View>
              ) : (
                <View style={styles.reconcileContainer}>
                  <View style={styles.section}>
                    <AppText style={styles.label}>
                      {type === 'credit' ? `KNOWN ACTUAL CURRENT DUE (${sym})` : `KNOWN ACTUAL CURRENT BALANCE (${sym})`}
                    </AppText>
                    <AppText style={styles.inputHelpText}>
                      Enter what your actual bank app shows right now. The ledger will calculate the required historical opening balance.
                    </AppText>
                    <TextInput
                      style={styles.textInput}
                      placeholder="e.g. 400"
                      placeholderTextColor="#555866"
                      keyboardType="decimal-pad"
                      inputAccessoryViewID={EDIT_ACCOUNT_NUMERIC_TOOLBAR_ID}
                      value={currentBalanceInput}
                      onChangeText={setCurrentBalanceInput}
                      returnKeyType="done"
                      onSubmitEditing={() => Keyboard.dismiss()}
                    />
                  </View>

                  {/* Live Reconciliation Breakdown Card */}
                  <View style={styles.reconcileResultCard}>
                    <View style={styles.reconcileResultHeader}>
                      <Sparkles size={14} color={expenseColors.accentPeach} />
                      <AppText style={styles.reconcileResultTitle}>AUTOMATIC RECONCILIATION</AppText>
                    </View>

                    <View style={styles.reconcileRow}>
                      <AppText style={styles.reconcileRowLabel}>
                        {type === 'credit' ? 'Known Current Due:' : 'Known Current Balance:'}
                      </AppText>
                      <AppText style={styles.reconcileRowValue}>
                        {sym}{parseFloat(currentBalanceInput || '0').toLocaleString('en-IN')}
                      </AppText>
                    </View>

                    <View style={styles.reconcileRow}>
                      <AppText style={styles.reconcileRowLabel}>
                        {type === 'credit' ? 'Net Card Spending:' : 'Net Transactions Effect:'}
                      </AppText>
                      <AppText
                        style={[
                          styles.reconcileRowValue,
                          {
                            color:
                              (type === 'credit' ? netTxEffect.netDueEffect : netTxEffect.netBalanceEffect) >= 0
                                ? expenseColors.accentGreen
                                : '#FF6B6B',
                          },
                        ]}
                      >
                        {(type === 'credit' ? netTxEffect.netDueEffect : netTxEffect.netBalanceEffect) >= 0 ? '+' : ''}
                        {sym}
                        {Math.abs(type === 'credit' ? netTxEffect.netDueEffect : netTxEffect.netBalanceEffect).toLocaleString('en-IN')}
                      </AppText>
                    </View>

                    <View style={styles.reconcileDivider} />

                    <View style={styles.reconcileRow}>
                      <AppText style={styles.reconcileFinalLabel}>Calculated Historical Opening:</AppText>
                      <AppText style={styles.reconcileFinalValue}>
                        {sym}{calculatedOpeningFromReconciliation.toLocaleString('en-IN')}
                      </AppText>
                    </View>

                    <AppText style={styles.reconcileFormulaText}>
                      Formula: {sym}{calculatedOpeningFromReconciliation.toLocaleString('en-IN')} (Opening) +{' '}
                      {(type === 'credit' ? netTxEffect.netDueEffect : netTxEffect.netBalanceEffect) >= 0 ? '' : '-'}
                      {sym}
                      {Math.abs(type === 'credit' ? netTxEffect.netDueEffect : netTxEffect.netBalanceEffect).toLocaleString('en-IN')}{' '}
                      (Transactions) = {sym}
                      {parseFloat(currentBalanceInput || '0').toLocaleString('en-IN')} (Target)
                    </AppText>
                  </View>
                </View>
              )}
            </View>
          )}

          {/* ARCHIVE / DELETE BUTTONS (EDIT MODE ONLY) */}
          {isEditMode && (
            <View style={styles.actionButtonsStack}>
              <TouchableOpacity
                style={styles.archiveBtn}
                onPress={() => {
                  Keyboard.dismiss();
                  handleArchive();
                }}
                activeOpacity={0.75}
              >
                <Archive size={16} color="#A0A5B5" />
                <AppText style={styles.archiveBtnText}>
                  {account?.isArchived ? 'Restore Account' : 'Archive Account'}
                </AppText>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.deleteBtn}
                onPress={() => {
                  Keyboard.dismiss();
                  handleDelete();
                }}
                activeOpacity={0.75}
              >
                <Trash2 size={16} color="#FF6B6B" />
                <AppText style={styles.deleteBtnText}>Delete Account</AppText>
              </TouchableOpacity>
            </View>
          )}

        </KeyboardAwareScrollView>
      </View>
      <KeyboardDoneToolbar nativeID={EDIT_ACCOUNT_NUMERIC_TOOLBAR_ID} />
    </SwipeDownSheet>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.08)',
  },
  headerSideLeft: {
    minWidth: 72,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  headerSideRight: {
    minWidth: 72,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: 'rgba(255, 255, 255, 0.09)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  headerSaveBtn: {
    minWidth: 72,
    minHeight: 38,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderRadius: 999,
    backgroundColor: expenseColors.accentPeach,
  },
  headerSaveBtnGlassTouch: {
    minWidth: 72,
    borderRadius: 999,
    overflow: 'hidden',
  },
  headerSaveBtnGlass: {
    backgroundColor: 'transparent',
    overflow: 'hidden',
  },
  headerSaveBtnText: {
    color: '#0F1015',
    fontSize: 13,
    fontWeight: '800',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
    gap: 16,
  },
  section: {
    gap: 6,
  },
  label: {
    color: '#A5ABB8',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  inputHelpText: {
    color: '#959BA9',
    fontSize: 11,
    lineHeight: 15,
    marginBottom: 4,
  },
  textInput: {
    backgroundColor: '#1B1E26',
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
    minHeight: 50,
    color: '#FFFFFF',
    fontSize: 15,
    lineHeight: 20,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.10)',
    includeFontPadding: false,
    textAlignVertical: 'center',
  },
  typeRow: {
    flexDirection: 'row',
    gap: 8,
  },
  typePill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#1B1E26',
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  typePillSelected: {
    backgroundColor: expenseColors.accentPeach,
  },
  typePillText: {
    color: '#8E919D',
    fontSize: 12,
    fontWeight: '700',
  },
  typePillTextSelected: {
    color: '#0F1015',
    fontWeight: '800',
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#1A1D23',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
  },
  infoText: {
    color: '#8E919D',
    fontSize: 12,
    flex: 1,
  },
  balanceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1A1D23',
    borderRadius: 14,
    padding: 14,
    gap: 12,
  },
  balanceIconBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: '#232633',
    alignItems: 'center',
    justifyContent: 'center',
  },
  balanceCardTitle: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  balanceCardSub: {
    color: expenseColors.textMuted,
    fontSize: 12,
    marginTop: 2,
  },
  balanceInputBlock: {
    backgroundColor: '#1A1D23',
    borderRadius: 14,
    padding: 14,
    gap: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
  },
  balanceModeToggleRow: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 6,
  },
  balanceModeTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#101114',
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
  },
  balanceModeTabActive: {
    backgroundColor: expenseColors.accentPeach,
    borderColor: expenseColors.accentPeach,
  },
  balanceModeTabText: {
    color: '#8E919D',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  balanceModeTabTextActive: {
    color: '#0F1015',
    fontWeight: '800',
  },
  reconcileContainer: {
    gap: 12,
  },
  reconcileResultCard: {
    backgroundColor: '#101114',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 157, 102, 0.25)',
    gap: 6,
  },
  reconcileResultHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  reconcileResultTitle: {
    color: expenseColors.accentPeach,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  reconcileRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  reconcileRowLabel: {
    color: '#8E919D',
    fontSize: 11,
  },
  reconcileRowValue: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  reconcileDivider: {
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    marginVertical: 4,
  },
  reconcileFinalLabel: {
    color: expenseColors.accentPeach,
    fontSize: 12,
    fontWeight: '800',
  },
  reconcileFinalValue: {
    color: expenseColors.accentPeach,
    fontSize: 13,
    fontWeight: '900',
  },
  reconcileFormulaText: {
    color: '#696C75',
    fontSize: 10,
    marginTop: 4,
    fontStyle: 'italic',
  },
  actionButtonsStack: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 8,
  },
  archiveBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#1A1D23',
    height: 48,
    borderRadius: 12,
  },
  archiveBtnText: {
    color: '#A0A5B5',
    fontSize: 13,
    fontWeight: '600',
  },
  deleteBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#27191C',
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 107, 107, 0.15)',
  },
  deleteBtnText: {
    color: '#FF6B6B',
    fontSize: 13,
    fontWeight: '700',
  },
  creditCardSettingsBox: {
    backgroundColor: '#1A1D23',
    borderRadius: 14,
    padding: 14,
    gap: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 157, 102, 0.2)',
  },
  creditCardSettingsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  creditCardSettingsTitle: {
    color: expenseColors.accentPeach,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  cycleInputsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  cycleInputCol: {
    flex: 1,
    gap: 4,
  },
  cycleInputLabel: {
    color: expenseColors.textSubtle,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  cycleInputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#101114',
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 44,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  cycleDayInput: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
    padding: 0,
    includeFontPadding: false,
    textAlignVertical: 'center',
  },
  cycleDaySuffix: {
    color: '#696C75',
    fontSize: 11,
    fontWeight: '500',
  },
  cyclePresetsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 2,
  },
  cyclePresetChip: {
    backgroundColor: '#101114',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  cyclePresetChipText: {
    color: '#A0A5B5',
    fontSize: 10,
    fontWeight: '600',
  },
  duePreviewBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255, 157, 102, 0.1)',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    alignSelf: 'flex-start',
    marginTop: 2,
  },
  duePreviewText: {
    color: expenseColors.accentPeach,
    fontSize: 11,
    fontWeight: '700',
  },
  duePreviewUrgentText: {
    color: '#FF6B6B',
  },
});
