import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  View,
  StyleSheet,
  Modal,
  TouchableOpacity,
  Pressable,
  TextInput,
  ScrollView,
  Switch,
  Platform,
  KeyboardAvoidingView,
  Keyboard,
  Alert,
  StatusBar,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  X,
  Calendar as CalendarIcon,
  Wallet,
  CreditCard,
  Banknote,
  ArrowRight,
  Users,
  Tag,
  ChevronDown,
  Check,
  HandCoins,
  AlertCircle,
  Plus,
  Zap,
  Trash2,
  Briefcase,
  Laptop,
  TrendingUp,
  Gift,
  Home,
  RefreshCw,
  Coins,
  Shield,
  PiggyBank,
  Building2,
  CalendarClock,
  CheckCircle2,
  Folder,
} from 'lucide-react-native';
import * as Haptics from 'expo-haptics';
import { AppText, NativeLiquidMenu } from '@/components/ui';
import type { MenuAction } from '@/components/ui';
import { useExpenseStore, getUserCategories, monthKeyOf, DEFAULT_INCOME_CATEGORIES } from '@/store/useExpenseStore';
import { parseAmountInput } from '@/utils/amount';
import { useShallow } from 'zustand/react/shallow';
import { useSubscriptionStore } from '@/store/useSubscriptionStore';
import { useSettingsStore } from '@/store/useSettingsStore';
import { advanceCycleDate, getNextRenewalDate, toDate } from '@/utils/date';
import { normalizeSubName, toSubscriptionCategory } from '@/utils/subscriptionUtils';
import { createExpense } from '@/services/expense/createExpense';
import * as db from '@/database/database';
import { expenseColors } from '@/constants/expenseColors';
import { CategoryIcon, getCategoryBgColor } from './CategoryIcon';
import { AccountIcon } from './AccountIcon';
import { DatePickerModal } from './DatePickerModal';
import { EditAccountModal } from './EditAccountModal';
import { format, isToday, isYesterday, subDays } from 'date-fns';
import { ExpenseAccount, ExpenseCategory, ExpenseTransaction, QuickExpensePreset, SavingsVault } from '@/types/expense';

interface AddTransactionModalProps {
  visible: boolean;
  onClose: () => void;
  initialTransaction?: ExpenseTransaction | null;
  initialTab?: TabMode;
  initialFromAccountId?: string;
  initialToAccountId?: string;
  initialAmount?: number;
  initialNote?: string;
}

type TabMode = 'expense' | 'income' | 'transfer' | 'debt';
type DebtType = 'lend' | 'borrow';
type BillingCycle = 'monthly' | 'yearly';

const SUGGESTED_TAGS = ['🌴 Goa Trip', '🎉 Night Out', '💍 Wedding', '☕ Work Lunch', '🚗 Road Trip'];

export const INCOME_CATEGORIES: ExpenseCategory[] = DEFAULT_INCOME_CATEGORIES;

const VENDOR_CATEGORY_MAP: Record<string, string> = {
  // Food & Dining
  swiggy: 'cat_food',
  zomato: 'cat_food',
  starbucks: 'cat_food',
  mcdonald: 'cat_food',
  kfc: 'cat_food',
  dominos: 'cat_food',
  burger: 'cat_food',
  pizza: 'cat_food',
  chai: 'cat_food',
  tea: 'cat_food',
  coffee: 'cat_food',
  cafe: 'cat_food',
  lunch: 'cat_food',
  dinner: 'cat_food',
  breakfast: 'cat_food',
  restaurant: 'cat_food',
  subway: 'cat_food',
  biryani: 'cat_food',

  // Cigarettes & Tobacco
  cig: 'cat_cig',
  cigarette: 'cat_cig',
  smoke: 'cat_cig',
  tobacco: 'cat_cig',
  pan: 'cat_cig',
  goldflake: 'cat_cig',
  marlboro: 'cat_cig',
  advance: 'cat_cig',

  // Transport & Travel
  uber: 'cat_trans',
  ola: 'cat_trans',
  rapido: 'cat_trans',
  metro: 'cat_trans',
  auto: 'cat_trans',
  cab: 'cat_trans',
  petrol: 'cat_trans',
  fuel: 'cat_trans',
  diesel: 'cat_trans',
  flight: 'cat_trans',
  indigo: 'cat_trans',
  irctc: 'cat_trans',
  train: 'cat_trans',
  toll: 'cat_trans',
  parking: 'cat_trans',

  // Shopping
  amazon: 'cat_shop',
  flipkart: 'cat_shop',
  myntra: 'cat_shop',
  blinkit: 'cat_shop',
  zepto: 'cat_shop',
  instamart: 'cat_shop',
  zara: 'cat_shop',
  hm: 'cat_shop',
  grocery: 'cat_shop',
  groceries: 'cat_shop',
  supermarket: 'cat_shop',

  // Entertainment
  movie: 'cat_ent',
  cinema: 'cat_ent',
  pvr: 'cat_ent',
  inox: 'cat_ent',
  game: 'cat_ent',
  steam: 'cat_ent',
  playstation: 'cat_ent',

  // Subscriptions & Streaming
  netflix: 'cat_subs',
  spotify: 'cat_subs',
  prime: 'cat_subs',
  hotstar: 'cat_subs',
  youtube: 'cat_subs',
  apple: 'cat_subs',
  icloud: 'cat_subs',
  google: 'cat_subs',
  github: 'cat_subs',
  openai: 'cat_subs',
  chatgpt: 'cat_subs',

  // Health & Medical
  pharmacy: 'cat_health',
  medicine: 'cat_health',
  apollo: 'cat_health',
  hospital: 'cat_health',
  doctor: 'cat_health',
  gym: 'cat_health',
  cult: 'cat_health',
  meds: 'cat_health',

  // Utilities
  electricity: 'cat_util',
  wifi: 'cat_util',
  broadband: 'cat_util',
  jio: 'cat_util',
  airtel: 'cat_util',
  recharge: 'cat_util',
  water: 'cat_util',
  gas: 'cat_util',
  rent: 'cat_util',
};

const getAccountIcon = (name: string, type?: string) => {
  return <AccountIcon name={name} type={type || 'savings'} size={14} containerSize={26} borderRadius={8} />;
};

const getCategorySfSymbol = (catId: string, name?: string): string => {
  const n = (name || '').toLowerCase();
  const id = (catId || '').toLowerCase();
  if (id.includes('food') || n.includes('food') || n.includes('dining') || n.includes('eat') || n.includes('coffee')) return 'fork.knife';
  if (id.includes('shop') || n.includes('shop') || n.includes('store') || n.includes('buy')) return 'bag.fill';
  if (id.includes('trans') || id.includes('travel') || n.includes('travel') || n.includes('uber') || n.includes('fuel')) return 'car.fill';
  if (id.includes('cig') || n.includes('smoke') || n.includes('tobacco')) return 'flame.fill';
  if (id.includes('health') || n.includes('med') || n.includes('doctor') || n.includes('gym')) return 'cross.case.fill';
  if (id.includes('util') || n.includes('bill') || n.includes('power') || n.includes('wifi')) return 'bolt.fill';
  if (id.includes('ent') || n.includes('movie') || n.includes('game') || n.includes('music')) return 'tv.fill';
  if (id.includes('edu') || n.includes('course') || n.includes('book')) return 'book.fill';
  if (id.includes('inv') || n.includes('stock') || n.includes('crypto')) return 'chart.line.uptrend.xyaxis';
  if (id.includes('sal') || n.includes('salary') || n.includes('pay')) return 'banknote.fill';
  if (id.includes('free') || n.includes('work') || n.includes('client')) return 'laptopcomputer';
  if (id.includes('groc') || n.includes('grocery') || n.includes('market')) return 'cart.fill';
  if (id.includes('rent') || n.includes('home') || n.includes('house')) return 'house.fill';
  return 'tag.fill';
};

const getAccountSfSymbol = (name: string): string => {
  const n = (name || '').toLowerCase();
  if (n.includes('card') || n.includes('credit') || n.includes('myzone') || n.includes('neo')) return 'creditcard.fill';
  if (n.includes('wallet') || n.includes('slice') || n.includes('pay')) return 'wallet.pass.fill';
  if (n.includes('cash')) return 'banknote.fill';
  return 'building.columns.fill';
};

export const AddTransactionModal: React.FC<AddTransactionModalProps> = ({
  visible,
  onClose,
  initialTransaction,
  initialTab,
  initialFromAccountId,
  initialToAccountId,
  initialAmount,
  initialNote,
}) => {
  const {
  categories,
  accounts,
  savingsVaults,
  eventFolders,
  addEventFolder,
  addTransaction,
  updateTransaction,
  depositToVault,
  withdrawFromVault,
  addSavingsVault,
  currencySymbol,
  quickPresets,
  addQuickPreset,
  deleteQuickPreset,
  transactions,
  learnedMerchantRules,
  saveLearnedMerchantRule,
} = useExpenseStore(
  useShallow((s) => ({
    categories: s.categories,
    accounts: s.accounts,
    savingsVaults: s.savingsVaults,
    eventFolders: s.eventFolders,
    addEventFolder: s.addEventFolder,
    addTransaction: s.addTransaction,
    updateTransaction: s.updateTransaction,
    depositToVault: s.depositToVault,
    withdrawFromVault: s.withdrawFromVault,
    addSavingsVault: s.addSavingsVault,
    currencySymbol: s.currencySymbol,
    quickPresets: s.quickPresets,
    addQuickPreset: s.addQuickPreset,
    deleteQuickPreset: s.deleteQuickPreset,
    transactions: s.transactions,
    learnedMerchantRules: s.learnedMerchantRules,
    saveLearnedMerchantRule: s.saveLearnedMerchantRule,
  }))
);
  const sym = currencySymbol || '₹';
  const { subscriptions, addSubscription, updateSubscription, removeSubscription } = useSubscriptionStore();
  const currencyCode = useSettingsStore((s) => s.currencyCode) || 'INR';

  const insets = useSafeAreaInsets();
  const androidTopPadding = Platform.OS === 'android' ? Math.max(insets.top, StatusBar.currentHeight || 0, 24) + 10 : 0;

  const [tabMode, setTabMode] = useState<TabMode>('expense');
  const [debtType, setDebtType] = useState<DebtType>('lend');
  const [amount, setAmount] = useState<string>('');
  const [merchant, setMerchant] = useState<string>('');
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const [selectedGoalId, setSelectedGoalId] = useState<string>('');
  const [isGoalFundEnabled, setIsGoalFundEnabled] = useState<boolean>(false);
  const [goalFundAllocations, setGoalFundAllocations] = useState<Record<string, string>>({});
  const [goalAllocationAmount, setGoalAllocationAmount] = useState<string>('');
  const [selectedFolderId, setSelectedFolderId] = useState<string>('');
  const [toAccountId, setToAccountId] = useState<string>('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('');
  const [txDate, setTxDate] = useState<Date>(new Date());
  const [note, setNote] = useState<string>('');
  const [selectedTag, setSelectedTag] = useState<string>('');
  const [customTagInput, setCustomTagInput] = useState<string>('');
  const [isAllocateToNextMonth, setIsAllocateToNextMonth] = useState<boolean>(false);

  const currentMonthKey = useMemo(() => monthKeyOf(txDate), [txDate]);
  const nextMonthKey = useMemo(() => {
    const nextMonthDate = new Date(txDate.getFullYear(), txDate.getMonth() + 1, 1);
    return monthKeyOf(nextMonthDate);
  }, [txDate]);

  // Multi-Friend Split in Expense Mode
  const [isSplitEnabled, setIsSplitEnabled] = useState<boolean>(false);
  const [yourShare, setYourShare] = useState<string>('');
  const [splitFriends, setSplitFriends] = useState<Array<{ id: string; name: string; amount: string }>>([
    { id: 'f_1', name: '', amount: '' },
  ]);
  const [splitExplanationModal, setSplitExplanationModal] = useState<{
    visible: boolean;
    mode: 'all_equal' | 'they_owe' | 'auto_balance';
  } | null>(null);

  // Debt Person Name
  const [debtPerson, setDebtPerson] = useState<string>('');

  // Subscription toggle & fields
  const [isSubscription, setIsSubscription] = useState<boolean>(false);
  const [billingCycle, setBillingCycle] = useState<BillingCycle>('monthly');
  const [nextBillDate, setNextBillDate] = useState<Date>(() => advanceCycleDate(new Date(), 'monthly'));
  // True once nextBillDate was loaded from a sub or picked by the user; otherwise it follows txDate + cycle
  const nextBillTouched = useRef(false);
  // Undo hook for a subscription created during the current save (cleared when the save finishes)
  const rollbackRef = useRef<null | (() => Promise<void>)>(null);
  useEffect(() => {
    if (!nextBillTouched.current) {
      // First renewal after today (backdated payments must not leave a past "next bill")
      const now = new Date();
      setNextBillDate(getNextRenewalDate(txDate, billingCycle, 1, txDate > now ? txDate : now));
    }
  }, [txDate, billingCycle]);

  /** Single path for picking a category: the subscription toggle follows it (user may still flip it afterwards). */
  const isSubsCategory = (catId: string) =>
    catId === 'cat_subs' || (categories.find((c) => c.id === catId)?.name?.toLowerCase().includes('subscript') ?? false);
  const applyCategory = (catId: string) => {
    setSelectedCategoryId(catId);
    setIsSubscription(isSubsCategory(catId));
  };

  // Goal creation sheet & multi-goal allocation
  const [goalAllocations, setGoalAllocations] = useState<Record<string, string>>({});
  const [showNewGoalSheet, setShowNewGoalSheet] = useState<boolean>(false);
  const [inlineGoalName, setInlineGoalName] = useState<string>('');
  const [inlineGoalTarget, setInlineGoalTarget] = useState<string>('');
  const [inlineGoalMonthlyTarget, setInlineGoalMonthlyTarget] = useState<string>('');
  const [inlineGoalEmoji, setInlineGoalEmoji] = useState<string>('🛡️');
  const [inlineGoalColor, setInlineGoalColor] = useState<string>('#8CD9C8');

  const isVaultTx = Boolean(
    initialTransaction && (initialTransaction.type === 'vault_deposit' || initialTransaction.type === 'vault_withdraw')
  );
  const isVaultDepositTx = initialTransaction?.type === 'vault_deposit';
  const editingVaultObj =
    isVaultTx && initialTransaction?.vaultId
      ? savingsVaults.find((v) => v.id === initialTransaction.vaultId) || null
      : null;

  // Event Folder creation sheet
  const [showNewFolderModal, setShowNewFolderModal] = useState<boolean>(false);
  const [newFolderName, setNewFolderName] = useState<string>('');
  const [newFolderEmoji, setNewFolderEmoji] = useState<string>('🌴');

  // Quick Preset creation modal
  const [showAddPresetModal, setShowAddPresetModal] = useState<boolean>(false);
  const [newPresetLabel, setNewPresetLabel] = useState<string>('');
  const [newPresetEmoji, setNewPresetEmoji] = useState<string>('⚡');
  const [newPresetAmount, setNewPresetAmount] = useState<string>('');
  const [newPresetCatId, setNewPresetCatId] = useState<string>(getUserCategories(categories)[0]?.id || 'cat_shop');

  const [showAddAccountModal, setShowAddAccountModal] = useState<boolean>(false);

  // Date Pickers
  const [showTxDatePicker, setShowTxDatePicker] = useState<boolean>(false);
  const [showNextBillDatePicker, setShowNextBillDatePicker] = useState<boolean>(false);

  // Reset or populate fields whenever the modal is opened / initialTransaction changes
  useEffect(() => {
    if (visible) {
      if (initialTransaction) {
        const tx = initialTransaction;
        if (tx.type === 'income') {
          setTabMode('income');
        } else if (tx.type === 'transfer') {
          setTabMode('transfer');
        } else if (tx.type === 'debt_lend') {
          setTabMode('debt');
          setDebtType('lend');
        } else if (tx.type === 'debt_borrow') {
          setTabMode('debt');
          setDebtType('borrow');
        } else {
          setTabMode('expense');
        }

        const isIncomeTx = tx.type === 'income';
        setAmount(tx.amount.toString());
        if (tx.merchant) {
          setMerchant(tx.merchant);
          setNote(tx.note || '');
        } else if (tx.note && tx.note.includes(' - ')) {
          const parts = tx.note.split(' - ');
          setMerchant(parts[0]);
          setNote(parts.slice(1).join(' - '));
        } else {
          setMerchant(tx.note || '');
          setNote('');
        }
        setSelectedAccountId(tx.accountId || '');
        setToAccountId(tx.toAccountId || '');
        const isSplitSettle = tx.categoryId === 'cat_split_return' || Boolean(tx.settledTxId?.startsWith('split_settle:'));
        const isDebtRepaySettle = tx.categoryId === 'cat_debt_repayment' || Boolean(tx.settledTxId?.startsWith('debt_settle:'));
        setSelectedCategoryId(
          isSplitSettle
            ? 'cat_split_return'
            : isDebtRepaySettle
            ? 'cat_debt_repayment'
            : tx.categoryId && (isIncomeTx ? INCOME_CATEGORIES.some((c) => c.id === tx.categoryId) : categories.some((c) => c.id === tx.categoryId))
            ? tx.categoryId
            : isIncomeTx
            ? 'cat_salary'
            : ''
        );
        setSelectedFolderId(tx.folderId || '');
        const hasGoalFunding = Boolean((tx.goalFundedAmount && tx.goalFundedAmount > 0) || (tx.vaultId && tx.type === 'expense'));
        setIsGoalFundEnabled(hasGoalFunding);
        if (hasGoalFunding) {
          if (tx.goalAllocations && Object.keys(tx.goalAllocations).length > 0) {
            const mapped: Record<string, string> = {};
            Object.entries(tx.goalAllocations).forEach(([k, v]) => {
              mapped[k] = v.toString();
            });
            setGoalFundAllocations(mapped);
          } else if (tx.vaultId) {
            setGoalFundAllocations({
              [tx.vaultId]: (tx.goalFundedAmount || tx.amount).toString(),
            });
          }
        } else {
          setGoalFundAllocations({});
        }
        setSelectedTag(tx.tag || '');
        setCustomTagInput('');
        setDebtPerson(tx.borrowerOrLender || '');

        if (tx.date) {
          const parsed = new Date(tx.date);
          setTxDate(isNaN(parsed.getTime()) ? new Date() : parsed);
        } else {
          setTxDate(new Date());
        }

        if (tx.split) {
          setIsSplitEnabled(true);
          setYourShare(tx.split.yourShare.toString());
          if (tx.split.friends && tx.split.friends.length > 0) {
            setSplitFriends(tx.split.friends.map(f => ({ id: f.id, name: f.name, amount: (f.amount ?? 0).toString() })));
          } else {
            setSplitFriends([{ id: `f_${Date.now()}`, name: tx.split.friendNames || '', amount: (tx.split.friendsShare ?? 0).toString() }]);
          }
        } else {
          setIsSplitEnabled(false);
          setYourShare('');
          setSplitFriends([{ id: `f_${Date.now()}`, name: '', amount: '' }]);
        }

        if (tx.allocatedMonth) {
          setIsAllocateToNextMonth(true);
        } else {
          setIsAllocateToNextMonth(false);
        }

        setIsSubscription(!!tx.subscriptionId || tx.categoryId === 'cat_subs');
        // Show the linked subscription's real schedule so saving does not overwrite it with form defaults
        const linkedSub = tx.subscriptionId
          ? useSubscriptionStore.getState().subscriptions.find((x) => x.id === tx.subscriptionId)
          : undefined;
        if (linkedSub) {
          nextBillTouched.current = true;
          // The form only offers monthly/yearly; other cycles keep the sub's own value on save
          setBillingCycle(linkedSub.billingCycle === 'yearly' ? 'yearly' : 'monthly');
          setNextBillDate(toDate(linkedSub.nextBillingDate));
        } else {
          nextBillTouched.current = false;
          setBillingCycle('monthly');
        }
      } else {
        nextBillTouched.current = false;
        setTabMode(initialTab || 'expense');
        setDebtType('lend');
        setAmount(initialAmount !== undefined && initialAmount > 0 ? initialAmount.toString() : '');
        setMerchant(initialNote || '');
        setSelectedAccountId(initialFromAccountId || '');
        setSelectedGoalId('');
        setIsGoalFundEnabled(false);
        setGoalFundAllocations({});
        setGoalAllocationAmount('');
        setGoalAllocations({});
        setSelectedFolderId('');
        setSelectedCategoryId('');
        const nowDate = new Date();
        setTxDate(nowDate);
        setIsAllocateToNextMonth(false);
        setToAccountId(initialToAccountId || '');
        setBillingCycle('monthly');
        setNextBillDate(advanceCycleDate(nowDate, 'monthly'));
        setNote('');
        setSelectedTag('');
        setCustomTagInput('');
        setIsSplitEnabled(false);
        setYourShare('');
        setSplitFriends([{ id: `f_${Date.now()}`, name: '', amount: '' }]);
        setDebtPerson('');
        setIsSubscription(false);
      }
    }
  }, [visible, initialTransaction, initialTab, initialFromAccountId, initialToAccountId, initialAmount, initialNote]);

  const scrollViewRef = useRef<ScrollView>(null);
  const [keyboardHeight, setKeyboardHeight] = useState<number>(0);

  const handleInputFocus = (offset: number) => {
    setTimeout(() => {
      scrollViewRef.current?.scrollTo({ y: offset, animated: true });
    }, 120);
  };

  useEffect(() => {
    const showSub = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
      (e) => {
        setKeyboardHeight(e.endCoordinates.height);
      }
    );
    const hideSub = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide',
      () => {
        setKeyboardHeight(0);
      }
    );
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  // Auto-calculate friend share
  const numAmount = parseAmountInput(amount);
  // An explicit "0" share is valid (the other people pay it all); only a blank falls back to an even split
  const numYourShare =
    yourShare.trim() !== ''
      ? parseAmountInput(yourShare)
      : numAmount > 0 ? Math.round((numAmount * 100) / 2) / 100 : 0;
  const totalFriendsEntered = splitFriends.reduce((sum, f) => sum + (parseFloat(f.amount) || 0), 0);
  const friendsShare = totalFriendsEntered > 0 ? totalFriendsEntered : Math.max(0, numAmount - numYourShare);

  const totalGoalFunded = useMemo(() => {
    if (!isGoalFundEnabled) return 0;
    return Object.entries(goalFundAllocations).reduce((sum, [, amtStr]) => {
      const val = parseFloat(amtStr);
      return !isNaN(val) && val > 0 ? sum + val : sum;
    }, 0);
  }, [isGoalFundEnabled, goalFundAllocations]);

  const handleAmountChange = (text: string) => {
    setAmount(text);
    const parsed = parseAmountInput(text);
    if (parsed > 0 && isSplitEnabled && !yourShare) {
      setYourShare((Math.round((parsed * 100) / 2) / 100).toString());
    }
  };

  const handleSplitRemainingEqually = () => {
    if (numAmount <= 0) return;
    const currentMyShare = parseFloat(yourShare) || 0;
    const remainingCents = Math.max(0, Math.round(numAmount * 100) - Math.round(currentMyShare * 100));
    const activeFriends = splitFriends.length;
    if (activeFriends === 0) return;

    const baseCents = Math.floor(remainingCents / activeFriends);
    const remainderCents = remainingCents % activeFriends;

    setSplitFriends(
      splitFriends.map((f, i) => {
        const friendCents = baseCents + (i < remainderCents ? 1 : 0);
        const friendVal = friendCents / 100;
        return {
          ...f,
          amount: friendVal % 1 === 0 ? friendVal.toString() : friendVal.toFixed(2),
        };
      })
    );
    Haptics.selectionAsync().catch(() => {});
  };

  const handleSplitAllEqually = () => {
    if (numAmount <= 0) return;
    const totalPeople = 1 + splitFriends.length;
    const totalCents = Math.round(numAmount * 100);
    const baseCents = Math.floor(totalCents / totalPeople);
    const remainderCents = totalCents % totalPeople;

    const myShareCents = baseCents + (remainderCents > 0 ? 1 : 0);
    const myShareVal = myShareCents / 100;
    setYourShare(myShareVal % 1 === 0 ? myShareVal.toString() : myShareVal.toFixed(2));

    setSplitFriends(
      splitFriends.map((f, i) => {
        const friendCents = baseCents + (i + 1 < remainderCents ? 1 : 0);
        const friendVal = friendCents / 100;
        return {
          ...f,
          amount: friendVal % 1 === 0 ? friendVal.toString() : friendVal.toFixed(2),
        };
      })
    );
    Haptics.selectionAsync().catch(() => {});
  };

  const handleTheyOweAll = () => {
    if (numAmount <= 0 || splitFriends.length === 0) return;
    setYourShare('0');
    const totalPeople = splitFriends.length;
    const totalCents = Math.round(numAmount * 100);
    const baseCents = Math.floor(totalCents / totalPeople);
    const remainderCents = totalCents % totalPeople;

    setSplitFriends(
      splitFriends.map((f, i) => {
        const friendCents = baseCents + (i < remainderCents ? 1 : 0);
        const friendVal = friendCents / 100;
        return {
          ...f,
          amount: friendVal % 1 === 0 ? friendVal.toString() : friendVal.toFixed(2),
        };
      })
    );
    Haptics.selectionAsync().catch(() => {});
  };

  const handleAutoBalanceMyShare = () => {
    const friendsSumCents = splitFriends.reduce((sum, f) => sum + Math.round((parseFloat(f.amount) || 0) * 100), 0);
    const totalCents = Math.round(numAmount * 100);
    const myShareCents = Math.max(0, totalCents - friendsSumCents);
    const myShareVal = myShareCents / 100;
    setYourShare(myShareVal % 1 === 0 ? myShareVal.toString() : myShareVal.toFixed(2));
    Haptics.selectionAsync().catch(() => {});
  };

  const handleAddSplitFriend = () => {
    const nextFriends = [...splitFriends, { id: `f_${Date.now()}_${Math.random().toString(36).substr(2, 3)}`, name: '', amount: '' }];
    setSplitFriends(nextFriends);
    Haptics.selectionAsync().catch(() => {});
  };

  const handleRemoveSplitFriend = (id: string) => {
    if (splitFriends.length <= 1) return;
    const remaining = splitFriends.filter((f) => f.id !== id);
    setSplitFriends(remaining);
    // Auto-rebalance your share live
    if (numAmount > 0) {
      const friendsSum = remaining.reduce((sum, f) => sum + (parseFloat(f.amount) || 0), 0);
      setYourShare(Math.max(0, numAmount - friendsSum).toString());
    }
    Haptics.selectionAsync().catch(() => {});
  };

  // Dynamic Historical Amount Chips: based on typed merchant or selected category
  const frequentAmounts = useMemo(() => {
    if (tabMode !== 'expense' && tabMode !== 'income') return [];
    const cleanMerchant = merchant.trim().toLowerCase();

    // 1. If merchant is typed (>= 2 chars), search past transactions matching this merchant
    if (cleanMerchant.length >= 2) {
      const matchingTxs = transactions.filter(
        (t) => t.type === tabMode && (t.note || '').toLowerCase().includes(cleanMerchant) && t.amount > 0
      );
      if (matchingTxs.length > 0) {
        const freqMap: Record<number, number> = {};
        matchingTxs.forEach((t) => {
          const val = Math.round(t.amount);
          freqMap[val] = (freqMap[val] || 0) + 1;
        });
        return Object.entries(freqMap)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 4)
          .map(([amt]) => Number(amt));
      }
    }

    // 2. If category is selected, find top amounts in this category
    if (selectedCategoryId) {
      const matchingCatTxs = transactions.filter(
        (t) => t.type === tabMode && t.categoryId === selectedCategoryId && t.amount > 0
      );
      if (matchingCatTxs.length >= 2) {
        const freqMap: Record<number, number> = {};
        matchingCatTxs.forEach((t) => {
          const val = Math.round(t.amount);
          freqMap[val] = (freqMap[val] || 0) + 1;
        });
        return Object.entries(freqMap)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 4)
          .map(([amt]) => Number(amt));
      }
    }

    return [];
  }, [transactions, tabMode, merchant, selectedCategoryId]);

  const handleMerchantChange = (text: string) => {
    setMerchant(text);
    if (tabMode === 'expense') {
      const lower = text.toLowerCase().trim();
      if (!lower) return;

      // 1. Check learned merchant rules from store
      // Rules are saved under a normalised key (letters and digits only), so look them up the same way
      const learnedKey = lower.replace(/[^a-z0-9]/g, '').slice(0, 30);
      if (learnedMerchantRules && learnedKey && learnedMerchantRules[learnedKey]) {
        const learnedCatId = learnedMerchantRules[learnedKey];
        if (categories.some((c) => c.id === learnedCatId)) {
          applyCategory(learnedCatId);
          return;
        }
      }

      // 2. Check predefined vendor map
      for (const [key, catId] of Object.entries(VENDOR_CATEGORY_MAP)) {
        // Short keys ("pan", "tea", "ola") must be whole words, or "Japan" would match "pan"
        const hit = key.length <= 4 ? new RegExp(`\\b${key}\\b`).test(lower) : lower.includes(key);
        if (hit) {
          if (categories.some((c) => c.id === catId)) {
            applyCategory(catId);
            return;
          }
        }
      }

      // 3. Fuzzy search history in past transactions
      if (lower.length >= 3) {
        const pastMatch = transactions.find(
          (t) =>
            t.type === 'expense' &&
            ((t.note || '').toLowerCase().includes(lower) || (t.merchant || '').toLowerCase().includes(lower)) &&
            t.categoryId
        );
        if (pastMatch && pastMatch.categoryId && categories.some((c) => c.id === pastMatch.categoryId)) {
          applyCategory(pastMatch.categoryId);
          if (pastMatch.accountId && accounts.some((a) => a.id === pastMatch.accountId) && !selectedAccountId) {
            setSelectedAccountId(pastMatch.accountId);
          }
        }
      }
    }
  };

  const handleApplyPreset = (preset: QuickExpensePreset) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setAmount(preset.amount.toString());
    applyCategory(preset.categoryId);
    if (preset.accountId && accounts.some((a) => a.id === preset.accountId)) {
      setSelectedAccountId(preset.accountId);
    }
    setMerchant(preset.note || preset.label);
  };

  const handleCreateFolder = () => {
    if (!newFolderName.trim()) {
      Alert.alert('Invalid Name', 'Please enter a folder name.');
      return;
    }
    const created = addEventFolder({
      name: newFolderName.trim(),
      emoji: newFolderEmoji || '📁',
    });
    setSelectedFolderId(created.id);
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setShowNewFolderModal(false);
    setNewFolderName('');
  };

  const handleCreatePreset = () => {
    const amt = parseFloat(newPresetAmount);
    if (!newPresetLabel.trim() || isNaN(amt) || amt <= 0) {
      Alert.alert('Invalid Preset', 'Please enter a valid label and amount.');
      return;
    }
    addQuickPreset({
      label: newPresetLabel.trim(),
      emoji: newPresetEmoji.trim() || '⚡',
      amount: amt,
      categoryId: newPresetCatId,
      note: newPresetLabel.trim(),
    });
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    setShowAddPresetModal(false);
    setNewPresetLabel('');
    setNewPresetAmount('');
  };

  const handleSaveInner = async () => {
    if (isNaN(numAmount) || numAmount <= 0) {
      Alert.alert('Invalid Amount', 'Please enter a valid amount.');
      return;
    }

    if (accounts.length === 0) {
      Alert.alert(
        'Account Required',
        'You must have at least one account (Bank, Credit Card, or Cash) to record transactions.',
        [
          { text: 'Add Account', onPress: () => setShowAddAccountModal(true) },
          { text: 'Cancel', style: 'cancel' },
        ]
      );
      return;
    }

    if (tabMode === 'transfer' && accounts.length < 2) {
      Alert.alert(
        'Two Accounts Required',
        'Transferring money requires at least two accounts. Please add another account.',
        [
          { text: 'Add Account', onPress: () => setShowAddAccountModal(true) },
          { text: 'Cancel', style: 'cancel' },
        ]
      );
      return;
    }

    if (tabMode === 'transfer') {
      if (!selectedAccountId || !toAccountId) {
        Alert.alert('Incomplete Transfer', 'Please select both source (From) and destination (To) accounts.');
        return;
      }
      if (selectedAccountId === toAccountId) {
        Alert.alert('Transfer Error', 'Please select two different accounts for the transfer.');
        return;
      }
    }

    const selectedFolderObj = eventFolders.find((f) => f.id === selectedFolderId);
    const finalTag = selectedFolderObj?.name || (customTagInput.trim() ? customTagInput.trim() : selectedTag);
    const finalMerchant = merchant.trim();
    const finalNote = note.trim();

    if (tabMode === 'transfer') {
      if (initialTransaction) {
        updateTransaction(initialTransaction.id, {
          amount: numAmount,
          type: 'transfer',
          categoryId: 'cat_fin',
          accountId: selectedAccountId,
          toAccountId: toAccountId,
          date: format(txDate, 'yyyy-MM-dd'),
          merchant: finalMerchant || undefined,
          note: finalNote || (finalMerchant ? undefined : 'Account Transfer'),
          tag: finalTag || undefined,
        });
      } else {
        addTransaction({
          amount: numAmount,
          type: 'transfer',
          categoryId: 'cat_fin',
          accountId: selectedAccountId,
          toAccountId: toAccountId,
          date: format(txDate, 'yyyy-MM-dd'),
          merchant: finalMerchant || undefined,
          note: finalNote || (finalMerchant ? undefined : 'Account Transfer'),
          tag: finalTag || undefined,
        });
      }
    } else if (tabMode === 'debt') {
      if (initialTransaction) {
        updateTransaction(initialTransaction.id, {
          amount: numAmount,
          type: debtType === 'lend' ? 'debt_lend' : 'debt_borrow',
          categoryId: 'cat_fin',
          accountId: selectedAccountId,
          date: format(txDate, 'yyyy-MM-dd'),
          borrowerOrLender: debtPerson.trim() || undefined,
          merchant: debtPerson.trim() || undefined,
          note: finalNote || (debtType === 'lend' ? `Lent to ${debtPerson || 'Friend'}` : `Borrowed from ${debtPerson || 'Friend'}`),
          tag: finalTag || undefined,
        });
      } else {
        addTransaction({
          amount: numAmount,
          type: debtType === 'lend' ? 'debt_lend' : 'debt_borrow',
          categoryId: 'cat_fin',
          accountId: selectedAccountId,
          date: format(txDate, 'yyyy-MM-dd'),
          borrowerOrLender: debtPerson.trim() || undefined,
          merchant: debtPerson.trim() || undefined,
          note: finalNote || (debtType === 'lend' ? `Lent to ${debtPerson || 'Friend'}` : `Borrowed from ${debtPerson || 'Friend'}`),
          tag: finalTag || undefined,
        });
      }
    } else if (tabMode === 'expense') {
      // The toggle is the single source of truth (it follows the category, and the user can opt out)
      const isSubscriptionExpense = isSubscription;
      const dayStr = format(txDate, 'yyyy-MM-dd');

      let linkedSubscriptionId: string | undefined = isSubscriptionExpense ? initialTransaction?.subscriptionId : undefined;

      if (isSubscriptionExpense) {
        const typedName = finalMerchant || finalNote;
        const trimmedName = typedName || selectedCatObj?.name || 'Subscription';
        const nameKey = normalizeSubName(typedName);
        // A linked id always wins; name matching is only used with a real, normalised name
        const matchedSub =
          (initialTransaction?.subscriptionId && subscriptions.find((s) => s.id === initialTransaction.subscriptionId)) ||
          (nameKey ? subscriptions.find((s) => normalizeSubName(s.name) === nameKey) : undefined);

        const effectiveSubShare = isSplitEnabled ? numYourShare : undefined;
        const paidAmount = isSplitEnabled ? numYourShare : numAmount;

        if (matchedSub) {
          linkedSubscriptionId = matchedSub.id;
          if (initialTransaction) {
            // Editing: touch the subscription only for what the user actually changed
            const patch: Record<string, any> = {};
            if (numAmount !== initialTransaction.amount) patch.price = numAmount;
            if ((matchedSub.billingCycle === 'monthly' || matchedSub.billingCycle === 'yearly') && billingCycle !== matchedSub.billingCycle) {
              patch.billingCycle = billingCycle;
            }
            if (format(nextBillDate, 'yyyy-MM-dd') !== format(toDate(matchedSub.nextBillingDate), 'yyyy-MM-dd')) {
              patch.nextBillingDate = format(nextBillDate, 'yyyy-MM-dd');
            }
            const prevSplit = initialTransaction.split;
            if (isSplitEnabled !== !!prevSplit || (isSplitEnabled && numYourShare !== prevSplit?.yourShare)) {
              patch.splitEnabled = isSplitEnabled;
              patch.splitType = isSplitEnabled ? 'share' : undefined;
              patch.splitValue = effectiveSubShare;
            }
            if (Object.keys(patch).length > 0) await updateSubscription(matchedSub.id, patch);
            // Keep the payment row in step with the edited ledger entry
            if (initialTransaction.date) {
              await db.updatePaymentRowOnDay(matchedSub.id, initialTransaction.date.slice(0, 10), {
                amount: paidAmount,
                date: dayStr,
              });
            }
          } else {
            // Repeat payment for an existing subscription: schedule/price/split stay as they are
            await db.createTransaction({
              id: `${matchedSub.id}-tx-${dayStr}`,
              subscriptionId: matchedSub.id,
              amount: paidAmount,
              currency: matchedSub.currency || currencyCode,
              date: dayStr,
            });
          }
        } else {
          const cat = categories.find((c) => c.id === selectedCategoryId);
          const newSub = await addSubscription({
            name: trimmedName,
            price: numAmount,
            currency: currencyCode as any,
            billingCycle: billingCycle,
            category: toSubscriptionCategory(cat?.name),
            paymentMethod: fromAccObj?.name || 'Default',
            color: cat?.color || '#FF9D66',
            startDate: dayStr,
            nextBillingDate: format(nextBillDate, 'yyyy-MM-dd'),
            reminderEnabled: false,
            reminderDays: 1,
            isTrial: false,
            splitEnabled: isSplitEnabled,
            splitType: isSplitEnabled ? 'share' : undefined,
            splitValue: effectiveSubShare,
          });
          linkedSubscriptionId = newSub.id;
          rollbackRef.current = async () => {
            await removeSubscription(newSub.id).catch(() => {});
          };

          // addSubscription back-fills history rows; keep exactly one payment row dated txDate
          await db.deleteTransactionsBySubscriptionId(newSub.id);
          await db.createTransaction({
            id: `${newSub.id}-tx-${dayStr}`,
            subscriptionId: newSub.id,
            amount: paidAmount,
            currency: currencyCode,
            date: dayStr,
          });
        }
      }

      // Parse active goal fund allocations
      const activeFundAllocations: Record<string, number> = {};
      let finalFundedSum = 0;
      let primaryVaultId: string | undefined = undefined;
      let maxAlloc = 0;

      if (isGoalFundEnabled) {
        Object.entries(goalFundAllocations).forEach(([vaultId, amtStr]) => {
          const val = parseFloat(amtStr);
          if (!isNaN(val) && val > 0) {
            activeFundAllocations[vaultId] = val;
            finalFundedSum += val;
            if (val > maxAlloc) {
              maxAlloc = val;
              primaryVaultId = vaultId;
            }
          }
        });
      }

      const isFullyFunded = finalFundedSum >= numAmount;

      // Auto-withdraw from allocated vaults for new transactions
      if (!initialTransaction && isGoalFundEnabled && finalFundedSum > 0) {
        Object.entries(activeFundAllocations).forEach(([vaultId, allocAmt]) => {
          withdrawFromVault(vaultId, allocAmt, selectedAccountId);
        });
      }

      if (isSplitEnabled) {
        const existingFriends = initialTransaction?.split?.friends || [];
        const mappedFriends = splitFriends
          .filter((f) => f.name.trim() && (parseFloat(f.amount) || 0) > 0)
          .map((f) => {
            const prev = existingFriends.find((ef) => ef.id === f.id || ef.name.toLowerCase() === f.name.trim().toLowerCase());
            return {
              id: f.id,
              name: f.name.trim(),
              amount: parseFloat(f.amount) || 0,
              settled: prev ? prev.settled ?? false : false,
            };
          });

        const friendNamesStr = mappedFriends.map((f) => f.name).join(', ') || 'Friends';
        const totalFriendsSum = mappedFriends.reduce((sum, f) => sum + f.amount, 0);

        const isFullySettled = mappedFriends.length > 0
          ? mappedFriends.every((f) => f.settled)
          : (initialTransaction?.split?.settled ?? false);

        const splitData = {
          totalPaid: numAmount,
          yourShare: numYourShare,
          friendsShare: totalFriendsSum > 0 ? totalFriendsSum : friendsShare,
          friendNames: friendNamesStr,
          friends: mappedFriends.length > 0 ? mappedFriends : undefined,
          settled: isFullySettled,
        };

        if (initialTransaction) {
          updateTransaction(initialTransaction.id, {
            amount: numAmount,
            type: 'expense',
            categoryId: selectedCategoryId,
            accountId: selectedAccountId,
            folderId: selectedFolderId || undefined,
            folderName: selectedFolderObj?.name || undefined,
            vaultId: primaryVaultId || undefined,
            goalFundedAmount: finalFundedSum > 0 ? Math.min(finalFundedSum, numAmount) : undefined,
            goalAllocations: Object.keys(activeFundAllocations).length > 0 ? activeFundAllocations : undefined,
            excludeFromBudget: isFullyFunded,
            date: format(txDate, 'yyyy-MM-dd'),
            merchant: finalMerchant || `Split with ${friendNamesStr}`,
            note: finalNote || undefined,
            tag: finalTag || undefined,
            split: splitData,
            subscriptionId: linkedSubscriptionId,
          });
        } else {
          addTransaction({
            amount: numAmount,
            type: 'expense',
            categoryId: selectedCategoryId,
            accountId: selectedAccountId,
            folderId: selectedFolderId || undefined,
            folderName: selectedFolderObj?.name || undefined,
            vaultId: primaryVaultId || undefined,
            goalFundedAmount: finalFundedSum > 0 ? Math.min(finalFundedSum, numAmount) : undefined,
            goalAllocations: Object.keys(activeFundAllocations).length > 0 ? activeFundAllocations : undefined,
            excludeFromBudget: isFullyFunded,
            date: format(txDate, 'yyyy-MM-dd'),
            merchant: finalMerchant || `Split with ${friendNamesStr}`,
            note: finalNote || undefined,
            tag: finalTag || undefined,
            split: splitData,
            subscriptionId: linkedSubscriptionId,
          });
        }
      } else {
        if (initialTransaction) {
          if (isVaultTx) {
            const finalAllocatedMonth = isVaultDepositTx && isAllocateToNextMonth ? nextMonthKey : undefined;
            const effectiveNote = finalNote || finalMerchant || initialTransaction.note;
            updateTransaction(initialTransaction.id, {
              amount: numAmount,
              type: initialTransaction.type,
              vaultId: initialTransaction.vaultId,
              categoryId: initialTransaction.categoryId || 'cat_goal',
              accountId: selectedAccountId,
              date: format(txDate, 'yyyy-MM-dd'),
              allocatedMonth: finalAllocatedMonth,
              note: effectiveNote,
              tag: finalTag || undefined,
              goalFundedAmount: undefined,
              goalAllocations: undefined,
              excludeFromBudget: false,
              split: undefined,
              subscriptionId: undefined,
              folderId: undefined,
              folderName: undefined,
            });
          } else {
            updateTransaction(initialTransaction.id, {
              amount: numAmount,
              type: 'expense',
              vaultId: primaryVaultId ? primaryVaultId : undefined,
              goalFundedAmount: finalFundedSum > 0 ? Math.min(finalFundedSum, numAmount) : undefined,
              goalAllocations: Object.keys(activeFundAllocations).length > 0 ? activeFundAllocations : undefined,
              excludeFromBudget: isFullyFunded,
              categoryId: selectedCategoryId,
              accountId: selectedAccountId,
              folderId: selectedFolderId || undefined,
              folderName: selectedFolderObj?.name || undefined,
              date: format(txDate, 'yyyy-MM-dd'),
              allocatedMonth: undefined,
              merchant: finalMerchant || undefined,
              note: finalNote || (finalMerchant ? undefined : (selectedCatObj?.name || 'Expense')),
              tag: finalTag || undefined,
              split: undefined,
              subscriptionId: linkedSubscriptionId,
            });
          }
        } else {
          const quickAddResult = createExpense({
            amount: numAmount,
            categoryId: selectedCategoryId,
            accountId: selectedAccountId,
            folderId: selectedFolderId || undefined,
            folderName: selectedFolderObj?.name || undefined,
            date: format(txDate, 'yyyy-MM-dd'),
            merchant: finalMerchant || undefined,
            note: finalNote || (finalMerchant ? undefined : (selectedCatObj?.name || 'Expense')),
            tag: finalTag || undefined,
            subscriptionId: linkedSubscriptionId,
            vaultId: primaryVaultId || undefined,
            goalFundedAmount: finalFundedSum > 0 ? Math.min(finalFundedSum, numAmount) : undefined,
            goalAllocations: Object.keys(activeFundAllocations).length > 0 ? activeFundAllocations : undefined,
            excludeFromBudget: isFullyFunded,
          });
          if (!quickAddResult.ok) {
            await rollbackRef.current?.();
            Alert.alert('Could not save', quickAddResult.error);
            return;
          }
        }
      }
    } else if (tabMode === 'income') {
      const isSplitSettle =
        selectedCategoryId === 'cat_split_return' ||
        initialTransaction?.categoryId === 'cat_split_return' ||
        Boolean(initialTransaction?.settledTxId?.startsWith('split_settle:'));

      const isDebtRepaySettle =
        selectedCategoryId === 'cat_debt_repayment' ||
        initialTransaction?.categoryId === 'cat_debt_repayment' ||
        Boolean(initialTransaction?.settledTxId?.startsWith('debt_settle:'));

      const finalIncomeCatId = isSplitSettle
        ? 'cat_split_return'
        : isDebtRepaySettle
        ? 'cat_debt_repayment'
        : selectedCategoryId && INCOME_CATEGORIES.some((c) => c.id === selectedCategoryId)
        ? selectedCategoryId
        : 'cat_salary';

      const effectiveAccId = selectedAccountId || accounts[0]?.id || 'acc_primary';
      const finalAllocatedMonth = (isAllocateToNextMonth && finalIncomeCatId === 'cat_salary') ? nextMonthKey : undefined;

      const isSplitDotFormat = Boolean(finalMerchant && /^From (.+?)\s*·\s*(.+)$/i.test(finalMerchant));
      const effectiveMerchant = isSplitSettle && isSplitDotFormat ? undefined : (finalMerchant || undefined);
      const effectiveNote = isSplitSettle && isSplitDotFormat ? finalMerchant : (finalNote || (finalMerchant ? undefined : 'Income'));

      if (initialTransaction) {
        updateTransaction(initialTransaction.id, {
          amount: numAmount,
          type: 'income',
          categoryId: finalIncomeCatId,
          accountId: effectiveAccId,
          date: format(txDate, 'yyyy-MM-dd'),
          allocatedMonth: finalAllocatedMonth,
          merchant: effectiveMerchant,
          note: effectiveNote,
          tag: finalTag || undefined,
        });
      } else {
        addTransaction({
          amount: numAmount,
          type: 'income',
          categoryId: finalIncomeCatId,
          accountId: effectiveAccId,
          date: format(txDate, 'yyyy-MM-dd'),
          allocatedMonth: finalAllocatedMonth,
          merchant: finalMerchant || undefined,
          note: finalNote || (finalMerchant ? undefined : 'Income'),
          tag: finalTag || undefined,
        });

        // 1. Process multi-goal split allocations
        const activeAllocations = Object.entries(goalAllocations).filter(([id, amtStr]) => {
          const amt = parseFloat(amtStr);
          return !isNaN(amt) && amt > 0 && savingsVaults.some((v) => v.id === id);
        });

        if (activeAllocations.length > 0) {
          activeAllocations.forEach(([vaultId, amtStr]) => {
            const allocAmt = parseFloat(amtStr);
            depositToVault(vaultId, Math.min(allocAmt, numAmount), effectiveAccId, finalAllocatedMonth);
          });
        } else if (selectedGoalId) {
          const alloc = parseFloat(goalAllocationAmount) || numAmount;
          depositToVault(selectedGoalId, Math.min(alloc, numAmount), effectiveAccId, finalAllocatedMonth);
        }
      }
    }

    if (merchant.trim() && selectedCategoryId && tabMode === 'expense' && saveLearnedMerchantRule) {
      saveLearnedMerchantRule(merchant.trim().toLowerCase(), selectedCategoryId);
    }

    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    onClose();
  };

  // One save at a time: a second tap while saving must not create duplicate transactions or subscriptions
  const savingRef = useRef(false);
  const handleSave = async () => {
    if (savingRef.current) return;
    savingRef.current = true;
    try {
      await handleSaveInner();
    } catch (e) {
      // Undo a subscription created earlier in this save so it is not left without a ledger entry
      await rollbackRef.current?.();
      console.error('Failed to save transaction', e);
      Alert.alert('Could not save', e instanceof Error ? e.message : 'Something went wrong. Please try again.');
    } finally {
      rollbackRef.current = null;
      savingRef.current = false;
    }
  };

  const isSystemPredefinedTx = Boolean(
    initialTransaction &&
    (initialTransaction.categoryId === 'cat_split_return' ||
      initialTransaction.categoryId === 'cat_debt_repayment' ||
      initialTransaction.settledTxId?.startsWith('split_settle:') ||
      initialTransaction.settledTxId?.startsWith('debt_settle:'))
  );

  const userExpenseCategories = getUserCategories(categories);
  const activeCategories = tabMode === 'income' ? INCOME_CATEGORIES : userExpenseCategories;
  const selectedCatObj =
    (isSystemPredefinedTx && selectedCategoryId === 'cat_split_return')
      ? { id: 'cat_split_return', name: 'Split Received', color: expenseColors.accentGreen, iconName: 'Users' }
      : (isSystemPredefinedTx && selectedCategoryId === 'cat_debt_repayment')
      ? { id: 'cat_debt_repayment', name: 'Debt Repayment', color: '#88C0D0', iconName: 'Coins' }
      : activeCategories.find((c) => c.id === selectedCategoryId) || null;
  const fromAccObj = accounts.find((a) => a.id === selectedAccountId) || null;
  const toAccObj = accounts.find((a) => a.id === toAccountId) || null;
  const isCreditCardPayment = toAccObj?.statusType === 'due' || toAccObj?.type === 'credit';

  // Keep primary root menu compact (<= 6 items) so iOS UIKit always presents the popover DOWNWARDS, preserving user's configured order
  const primaryCategories = userExpenseCategories.slice(0, 6);
  if (selectedCategoryId && !primaryCategories.some((c) => c.id === selectedCategoryId)) {
    const selObj = userExpenseCategories.find((c) => c.id === selectedCategoryId);
    if (selObj) primaryCategories.push(selObj);
  }
  const otherCategories = userExpenseCategories.filter(
    (c) => !primaryCategories.some((p) => p.id === c.id)
  );

  const categoryActions = tabMode === 'income'
    ? INCOME_CATEGORIES.map((cat) => ({
        id: cat.id,
        title: cat.name,
        image: (cat.id === 'cat_salary'
          ? 'briefcase.fill'
          : cat.id === 'cat_freelance'
          ? 'laptopcomputer'
          : cat.id === 'cat_invest'
          ? 'chart.line.uptrend.xyaxis'
          : cat.id === 'cat_bonus'
          ? 'gift.fill'
          : cat.id === 'cat_rental'
          ? 'house.fill'
          : cat.id === 'cat_refund'
          ? 'arrow.clockwise'
          : 'banknote.fill') as any,
        state: (selectedCategoryId === cat.id ? 'on' : 'off') as 'on' | 'off',
      }))
    : [
        ...primaryCategories.map((cat) => ({
          id: cat.id,
          title: cat.name,
          image: getCategorySfSymbol(cat.id, cat.name) as any,
          state: (selectedCategoryId === cat.id ? 'on' : 'off') as 'on' | 'off',
        })),
        ...(otherCategories.length > 0
          ? [
              {
                id: '__MORE_CATEGORIES__',
                title: 'More Categories...',
                image: 'ellipsis.circle' as any,
                subactions: otherCategories.map((cat) => ({
                  id: cat.id,
                  title: cat.name,
                  image: getCategorySfSymbol(cat.id, cat.name) as any,
                  state: (selectedCategoryId === cat.id ? 'on' : 'off') as 'on' | 'off',
                })),
              },
            ]
          : []),
      ];

  const getAccountMenuSubtitle = (acc: ExpenseAccount) => {
    if (acc.type === 'credit') {
      const due = acc.dueAmount || 0;
      return due > 0 ? `Due: ${sym}${due.toLocaleString('en-IN')}` : 'No Due';
    }
    return `Bal: ${sym}${acc.balance.toLocaleString('en-IN')}`;
  };

  const accountActions: MenuAction[] = [
    ...accounts.map((acc) => ({
      id: acc.id,
      title: `${acc.name} (${getAccountMenuSubtitle(acc)})`,
      image: getAccountSfSymbol(acc.name) as any,
      state: (selectedAccountId === acc.id ? 'on' : 'off') as 'on' | 'off',
    })),
    {
      id: '__ADD_ACCOUNT__',
      title: 'Add New Account...',
      image: 'plus.circle' as any,
    },
  ];

  const fromAccountActions: MenuAction[] = [
    ...accounts.map((acc) => ({
      id: acc.id,
      title: `${acc.name} (${getAccountMenuSubtitle(acc)})`,
      image: getAccountSfSymbol(acc.name) as any,
      state: (selectedAccountId === acc.id ? 'on' : 'off') as 'on' | 'off',
      attributes: toAccountId === acc.id ? { disabled: true } : undefined,
    })),
    {
      id: '__ADD_ACCOUNT__',
      title: 'Add New Account...',
      image: 'plus.circle' as any,
    },
  ];

  const toAccountActions: MenuAction[] = [
    ...accounts.map((acc) => ({
      id: acc.id,
      title: `${acc.name} (${getAccountMenuSubtitle(acc)})`,
      image: getAccountSfSymbol(acc.name) as any,
      state: (toAccountId === acc.id ? 'on' : 'off') as 'on' | 'off',
      attributes: selectedAccountId === acc.id ? { disabled: true } : undefined,
    })),
    {
      id: '__ADD_ACCOUNT__',
      title: 'Add New Account...',
      image: 'plus.circle' as any,
    },
  ];

  const sortedFolders = useMemo(
    () => [...(eventFolders || [])].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    [eventFolders]
  );
  const selectedFolderObj = eventFolders.find((f) => f.id === selectedFolderId);

  const folderActions: MenuAction[] = [
    { id: '', title: 'None (Regular Daily Expense)', image: 'folder' as any },
    ...sortedFolders.map((f) => ({
      id: f.id,
      title: `${f.emoji ? `${f.emoji} ` : ''}${f.name}`,
      image: 'folder.fill' as any,
      state: (selectedFolderId === f.id ? 'on' : 'off') as 'on' | 'off',
    })),
    { id: '__NEW_FOLDER__', title: '+ Create New Event Folder...', image: 'plus.circle.fill' as any },
  ];

  const goalActions: MenuAction[] = [
    { id: '', title: 'None (Keep 100% in Bank Account)', image: 'xmark.circle' as any },
    ...savingsVaults.map((vault) => ({
      id: vault.id,
      title: `${vault.emoji} ${vault.name} • Saved: ${sym}${vault.currentAmount.toLocaleString('en-IN')} / ${sym}${vault.targetAmount.toLocaleString('en-IN')}`,
      image: 'shield.fill' as any,
      state: (selectedGoalId === vault.id ? 'on' : 'off') as 'on' | 'off',
    })),
    { id: '__CREATE_GOAL__', title: '+ Create New Goal...', image: 'plus.circle.fill' as any },
  ];

  const modeThemeColor = expenseColors.accentPeach;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      statusBarTranslucent={true}
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 12 : 0}
        style={[styles.container, { paddingTop: androidTopPadding }]}
      >
        {/* iOS Drag Handle */}
        {Platform.OS === 'ios' && (
          <View style={styles.dragHandleContainer}>
            <View style={styles.dragHandle} />
          </View>
        )}

        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={styles.closeBtn} activeOpacity={0.7} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <X size={18} color="#A0A5B5" />
          </TouchableOpacity>
          <AppText style={styles.headerTitle}>
            {isVaultTx
              ? isVaultDepositTx
                ? 'Edit goal deposit'
                : 'Edit goal withdrawal'
              : initialTransaction
              ? 'Edit transaction'
              : 'New transaction'}
          </AppText>
          <TouchableOpacity onPress={handleSave} style={styles.headerDoneBtn} activeOpacity={0.7} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <AppText style={styles.headerDoneText}>{initialTransaction ? 'Update' : 'Save'}</AppText>
          </TouchableOpacity>
        </View>

        <ScrollView
          ref={scrollViewRef}
          style={styles.scroll}
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: Math.max(insets.bottom, 20) + 40 },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          automaticallyAdjustKeyboardInsets={true}
          bounces={true}
          overScrollMode="never"
        >
          {/* Segmented Type Control (Hidden when editing a Goal Deposit / Withdrawal) */}
          {isVaultTx ? (
            <View style={styles.vaultBannerCard}>
              <View style={styles.vaultBannerLeft}>
                <View style={styles.vaultBannerIconWrap}>
                  <PiggyBank size={18} color="#8CD9C8" strokeWidth={1.75} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={styles.vaultBannerEyebrow}>
                    {isVaultDepositTx ? 'Savings goal deposit' : 'Savings goal withdrawal'}
                  </AppText>
                  <AppText style={styles.vaultBannerTitle} numberOfLines={1}>
                    {editingVaultObj?.name || 'Savings goal'}
                  </AppText>
                  <AppText style={styles.vaultBannerSubtitle}>
                    {isVaultDepositTx
                      ? 'Locks savings into your goal vault · Not counted as an expense'
                      : 'Moves funds from your goal vault back into your bank account'}
                  </AppText>
                </View>
              </View>
            </View>
          ) : (
            <View style={styles.typeSegment}>
              <TouchableOpacity
                style={[styles.typeBtn, tabMode === 'expense' && styles.typeBtnActive]}
                onPress={() => { Haptics.selectionAsync().catch(() => {}); setTabMode('expense'); }}
              >
                <AppText style={[styles.typeBtnText, tabMode === 'expense' && styles.typeBtnTextActive]}>
                  Expense
                </AppText>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.typeBtn, tabMode === 'income' && styles.typeBtnActive]}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  setTabMode('income');
                  if (!selectedCategoryId || !INCOME_CATEGORIES.some((c) => c.id === selectedCategoryId)) {
                    setSelectedCategoryId('cat_salary');
                  }
                }}
              >
                <AppText style={[styles.typeBtnText, tabMode === 'income' && styles.typeBtnTextActive]}>
                  Income
                </AppText>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.typeBtn, tabMode === 'transfer' && styles.typeBtnActive]}
                onPress={() => { Haptics.selectionAsync().catch(() => {}); setTabMode('transfer'); }}
              >
                <AppText style={[styles.typeBtnText, tabMode === 'transfer' && styles.typeBtnTextActive]}>
                  Transfer
                </AppText>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.typeBtn, tabMode === 'debt' && styles.typeBtnActive]}
                onPress={() => { Haptics.selectionAsync().catch(() => {}); setTabMode('debt'); }}
              >
                <AppText style={[styles.typeBtnText, tabMode === 'debt' && styles.typeBtnTextActive]}>
                  Debt
                </AppText>
              </TouchableOpacity>
            </View>
          )}

          {/* DEBT SUB-SEGMENT (50-50: Lend vs Borrow) */}
          {tabMode === 'debt' && (
            <View style={styles.debtSegment}>
              <TouchableOpacity
                style={[
                  styles.debtSubBtn,
                  debtType === 'lend' && styles.debtSubBtnActive,
                ]}
                onPress={() => setDebtType('lend')}
              >
                <HandCoins size={14} color={debtType === 'lend' ? '#0D0E12' : '#A0A5B5'} strokeWidth={1.75} />
                <AppText
                  style={[
                    styles.debtSubBtnText,
                    debtType === 'lend' && styles.debtSubBtnTextActive,
                  ]}
                >
                  I lent (they owe)
                </AppText>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.debtSubBtn,
                  debtType === 'borrow' && styles.debtSubBtnActive,
                ]}
                onPress={() => setDebtType('borrow')}
              >
                <Banknote size={14} color={debtType === 'borrow' ? '#0D0E12' : '#A0A5B5'} strokeWidth={1.75} />
                <AppText
                  style={[
                    styles.debtSubBtnText,
                    debtType === 'borrow' && styles.debtSubBtnTextActive,
                  ]}
                >
                  I borrowed (I owe)
                </AppText>
              </TouchableOpacity>
            </View>
          )}

          {/* QUICK-SELECT FREQUENT EXPENSES (Only shown when user has saved presets) */}
          {!isVaultTx && tabMode === 'expense' && quickPresets && quickPresets.length > 0 && (
            <View style={styles.presetSection}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.presetScroll}
              >
                {quickPresets.map((preset) => (
                  <TouchableOpacity
                    key={preset.id}
                    style={styles.presetChip}
                    activeOpacity={0.75}
                    onPress={() => handleApplyPreset(preset)}
                  >
                    <AppText style={styles.presetEmoji}>{preset.emoji || '⚡'}</AppText>
                    <View>
                      <AppText style={styles.presetLabel} numberOfLines={1}>
                        {preset.label}
                      </AppText>
                      <AppText style={styles.presetAmt}>
                        {sym}{preset.amount.toLocaleString('en-IN')}
                      </AppText>
                    </View>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>
          )}

          {/* INTERACTIVE TRANSFER HERO CARD (50/50 From & To) */}
          {tabMode === 'transfer' && (
            <View style={styles.transferHeroCard}>
              <View style={styles.transferHeroHeader}>
                <AppText style={styles.transferHeroTitle}>Account transfer</AppText>
                <AppText style={styles.transferHeroSubtitle}>Move funds between your accounts</AppText>
              </View>

              <View style={styles.transferDropdownRow}>
                {/* FROM ACCOUNT */}
                <View style={styles.transferColumn}>
                  <NativeLiquidMenu
                    title="Debit Account (From)"
                    actions={fromAccountActions}
                    onSelect={(accId) => {
                      if (accId === '__ADD_ACCOUNT__') {
                        setShowAddAccountModal(true);
                      } else {
                        Haptics.selectionAsync().catch(() => {});
                        setSelectedAccountId(accId);
                      }
                    }}
                    style={{ alignSelf: 'stretch' }}
                  >
                    <View style={styles.transferSelectBox}>
                      <AppText style={styles.transferBoxLabel}>From</AppText>
                      <View style={styles.transferBoxContent}>
                        <View style={styles.transferBoxIconWrap}>
                          {fromAccObj ? getAccountIcon(fromAccObj.name) : <Building2 size={13} color="#7E8394" />}
                        </View>
                        <AppText
                          style={[
                            styles.transferBoxAccountName,
                            !fromAccObj && styles.transferBoxPlaceholder,
                          ]}
                          numberOfLines={1}
                          ellipsizeMode="tail"
                        >
                          {fromAccObj ? fromAccObj.name : 'Select'}
                        </AppText>
                        <ChevronDown size={14} color="#8E919D" style={{ flexShrink: 0, marginLeft: 2 }} />
                      </View>
                    </View>
                  </NativeLiquidMenu>
                </View>

                {/* ARROW */}
                <View style={styles.transferArrowWrap}>
                  <ArrowRight size={15} color="#9DC6EB" strokeWidth={1.75} />
                </View>

                {/* TO ACCOUNT */}
                <View style={styles.transferColumn}>
                  <NativeLiquidMenu
                    title="Credit Account (To)"
                    actions={toAccountActions}
                    onSelect={(accId) => {
                      if (accId === '__ADD_ACCOUNT__') {
                        setShowAddAccountModal(true);
                      } else {
                        Haptics.selectionAsync().catch(() => {});
                        setToAccountId(accId);
                      }
                    }}
                    style={{ alignSelf: 'stretch' }}
                  >
                    <View
                      style={[
                        styles.transferSelectBox,
                        isCreditCardPayment && styles.creditCardSelectBox,
                      ]}
                    >
                      <AppText style={styles.transferBoxLabel}>To</AppText>
                      <View style={styles.transferBoxContent}>
                        <View style={styles.transferBoxIconWrap}>
                          {toAccObj ? getAccountIcon(toAccObj.name) : <Building2 size={13} color="#7E8394" />}
                        </View>
                        <AppText
                          style={[
                            styles.transferBoxAccountName,
                            !toAccObj && styles.transferBoxPlaceholder,
                          ]}
                          numberOfLines={1}
                          ellipsizeMode="tail"
                        >
                          {toAccObj ? toAccObj.name : 'Select'}
                        </AppText>
                        <ChevronDown size={14} color="#8E919D" style={{ flexShrink: 0, marginLeft: 2 }} />
                      </View>
                    </View>
                  </NativeLiquidMenu>
                </View>
              </View>

              <View style={styles.transferHeroFooter}>
                <AppText style={styles.transferExplainText}>
                  {fromAccObj && toAccObj
                    ? isCreditCardPayment
                      ? `Pays ${toAccObj.name} card bill and reduces due balance without counting as a monthly expense.`
                      : `Moves funds from ${fromAccObj.name} into ${toAccObj.name}.`
                    : 'Select source and destination accounts.'}
                </AppText>
              </View>
            </View>
          )}

          {/* HERO AMOUNT INPUT SECTION (100% Width Focal Moment) */}
          <View style={styles.heroAmountCard}>
            <AppText style={styles.heroAmountLabel}>
              {isVaultTx
                ? isVaultDepositTx
                  ? 'Deposit amount'
                  : 'Withdrawal amount'
                : tabMode === 'expense' && isSplitEnabled
                ? 'Total bill'
                : tabMode === 'debt'
                ? debtType === 'lend' ? 'Amount lent' : 'Amount borrowed'
                : tabMode === 'income'
                ? 'Income amount'
                : 'Amount'}
            </AppText>
            <View style={styles.heroAmountRow}>
              <AppText style={styles.heroCurrency}>{sym}</AppText>
              <TextInput
                style={styles.heroAmountInput}
                placeholder="0"
                placeholderTextColor="rgba(255, 255, 255, 0.25)"
                keyboardType="decimal-pad"
                value={amount}
                onChangeText={handleAmountChange}
                autoFocus={false}
              />
            </View>
          </View>

          {/* DEBT PERSON INPUT (100% Width) */}
          {tabMode === 'debt' && (
            <View style={styles.section}>
              <AppText style={styles.label}>
                {debtType === 'lend' ? 'Lent to' : 'Borrowed from'}
              </AppText>
              <TextInput
                style={styles.textInput}
                placeholder="Person name"
                placeholderTextColor="#555866"
                value={debtPerson}
                onChangeText={setDebtPerson}
                onFocus={() => handleInputFocus(80)}
              />
            </View>
          )}

          {/* MERCHANT / DESCRIPTION (100% Width, auto-categorizes silently) */}
          {tabMode !== 'debt' && !isVaultTx && (
            <View style={styles.section}>
              <AppText style={styles.label}>
                {tabMode === 'transfer' ? 'Transfer note (optional)' : 'Merchant or description'}
              </AppText>
              <TextInput
                style={styles.textInput}
                placeholder={
                  tabMode === 'transfer'
                    ? 'Credit card bill, top-up'
                    : 'Swiggy, Uber, Rent'
                }
                placeholderTextColor="#555866"
                value={merchant}
                onChangeText={handleMerchantChange}
                onFocus={() => handleInputFocus(100)}
              />

              {/* Seamless Contextual Amount Suggestions */}
              {frequentAmounts.length > 0 && (
                <View style={styles.frequentAmountsWrapper}>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.frequentAmountsScroll}
                  >
                    <AppText style={styles.frequentAmountsLabel}>Frequent:</AppText>
                    {frequentAmounts.map((amt) => {
                      const isSelected = amount === amt.toString();
                      return (
                        <TouchableOpacity
                          key={amt}
                          style={[
                            styles.frequentAmountChip,
                            isSelected && styles.frequentAmountChipSelected,
                          ]}
                          activeOpacity={0.75}
                          onPress={() => {
                            Haptics.selectionAsync().catch(() => {});
                            handleAmountChange(amt.toString());
                          }}
                        >
                          <AppText
                            style={[
                              styles.frequentAmountChipText,
                              isSelected && styles.frequentAmountChipTextSelected,
                            ]}
                          >
                            {sym}{amt.toLocaleString('en-IN')}
                          </AppText>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </View>
              )}
            </View>
          )}

          {/* ── SIDE-BY-SIDE: CATEGORY & ACCOUNT DROPDOWNS (50/50 Layout) ── */}
          {isVaultTx ? (
            <View style={styles.section}>
              <AppText style={styles.label}>
                {isVaultDepositTx ? 'Deduct from account' : 'Transfer into account'}
              </AppText>
              <NativeLiquidMenu
                title={isVaultDepositTx ? 'Deduct From Account' : 'Transfer Into Account'}
                actions={accountActions}
                onSelect={(accId) => {
                  if (accId === '__ADD_ACCOUNT__') {
                    setShowAddAccountModal(true);
                  } else {
                    Haptics.selectionAsync().catch(() => {});
                    setSelectedAccountId(accId);
                  }
                }}
                style={{ alignSelf: 'stretch' }}
              >
                <View style={styles.dropdownTrigger}>
                  <View style={styles.dropdownTriggerLeft}>
                    {fromAccObj && (
                      <View style={styles.dropdownIconCircle}>
                        {getAccountIcon(fromAccObj.name)}
                      </View>
                    )}
                    <View style={{ flexShrink: 1 }}>
                      <AppText style={styles.dropdownTriggerValue} numberOfLines={1}>
                        {fromAccObj ? fromAccObj.name : 'Select account'}
                      </AppText>
                      {fromAccObj && (
                        <AppText style={styles.dropdownTriggerSub} numberOfLines={1}>
                          {getAccountMenuSubtitle(fromAccObj)}
                        </AppText>
                      )}
                    </View>
                  </View>
                  <ChevronDown size={15} color="#7E8394" />
                </View>
              </NativeLiquidMenu>
            </View>
          ) : (tabMode === 'expense' || tabMode === 'income') ? (
            <View style={styles.sideBySideRow}>
              {/* Left Column: Category Dropdown (50%) */}
              <View style={styles.dropdownColumn}>
                <AppText style={styles.label}>Category</AppText>
                {isSystemPredefinedTx ? (
                  <View style={[styles.dropdownTrigger, styles.dropdownTriggerLocked]}>
                    <View style={styles.dropdownTriggerLeft}>
                      {selectedCatObj && (
                        <View
                          style={[
                            styles.dropdownIconCircle,
                            { backgroundColor: getCategoryBgColor(selectedCatObj.color, '25') },
                          ]}
                        >
                          <CategoryIcon
                            category={selectedCatObj}
                            size={14}
                            color={selectedCatObj.color}
                            strokeWidth={1.75}
                            fill
                          />
                        </View>
                      )}
                      <AppText style={styles.dropdownTriggerValue} numberOfLines={1}>
                        {selectedCatObj ? selectedCatObj.name : 'Predefined'}
                      </AppText>
                    </View>
                  </View>
                ) : (
                  <NativeLiquidMenu
                    title="Category"
                    actions={categoryActions}
                    onSelect={(catId) => {
                      Haptics.selectionAsync().catch(() => {});
                      if (tabMode === 'expense') applyCategory(catId);
                      else setSelectedCategoryId(catId);
                    }}
                    style={{ alignSelf: 'stretch' }}
                  >
                    <View style={styles.dropdownTrigger}>
                      <View style={styles.dropdownTriggerLeft}>
                        {selectedCatObj && (
                          <View
                            style={[
                              styles.dropdownIconCircle,
                              { backgroundColor: getCategoryBgColor(selectedCatObj.color, '25') },
                            ]}
                          >
                            <CategoryIcon
                              category={selectedCatObj}
                              size={14}
                              color={selectedCatObj.color}
                              strokeWidth={1.75}
                              fill
                            />
                          </View>
                        )}
                        <AppText style={styles.dropdownTriggerValue} numberOfLines={1}>
                          {selectedCatObj ? selectedCatObj.name : 'Select'}
                        </AppText>
                      </View>
                      <ChevronDown size={15} color="#7E8394" />
                    </View>
                  </NativeLiquidMenu>
                )}
              </View>

              {/* Right Column: Account Dropdown (50%) */}
              <View style={styles.dropdownColumn}>
                <AppText style={styles.label}>
                  {tabMode === 'income' ? 'Receive in' : 'Paid from'}
                </AppText>
                <NativeLiquidMenu
                  title={tabMode === 'income' ? 'Receive In' : 'Paid From'}
                  actions={accountActions}
                  onSelect={(accId) => {
                    if (accId === '__ADD_ACCOUNT__') {
                      setShowAddAccountModal(true);
                    } else {
                      Haptics.selectionAsync().catch(() => {});
                      setSelectedAccountId(accId);
                    }
                  }}
                  style={{ alignSelf: 'stretch' }}
                >
                  <View style={styles.dropdownTrigger}>
                    <View style={styles.dropdownTriggerLeft}>
                      {fromAccObj && (
                        <View style={styles.dropdownIconCircle}>
                          {getAccountIcon(fromAccObj.name)}
                        </View>
                      )}
                      <View style={{ flexShrink: 1 }}>
                        <AppText style={styles.dropdownTriggerValue} numberOfLines={1}>
                          {fromAccObj ? fromAccObj.name : 'Select'}
                        </AppText>
                        {fromAccObj && (
                          <AppText style={styles.dropdownTriggerSub} numberOfLines={1}>
                            {getAccountMenuSubtitle(fromAccObj)}
                          </AppText>
                        )}
                      </View>
                    </View>
                    <ChevronDown size={15} color="#7E8394" />
                  </View>
                </NativeLiquidMenu>
              </View>
            </View>
          ) : tabMode === 'debt' ? (
            /* Full Width Dropdown for Debt Account */
            <View style={styles.section}>
              <AppText style={styles.label}>
                {debtType === 'borrow' ? 'Received in account' : 'Paid from account'}
              </AppText>
              <NativeLiquidMenu
                title={debtType === 'borrow' ? 'Receive In' : 'Paid From'}
                actions={accountActions}
                onSelect={(accId) => {
                  if (accId === '__ADD_ACCOUNT__') {
                    setShowAddAccountModal(true);
                  } else {
                    Haptics.selectionAsync().catch(() => {});
                    setSelectedAccountId(accId);
                  }
                }}
                style={{ alignSelf: 'stretch' }}
              >
                <View style={styles.dropdownTrigger}>
                  <View style={styles.dropdownTriggerLeft}>
                    {fromAccObj && (
                      <View style={styles.dropdownIconCircle}>
                        {getAccountIcon(fromAccObj.name)}
                      </View>
                    )}
                    <View style={{ flexShrink: 1 }}>
                      <AppText style={styles.dropdownTriggerValue} numberOfLines={1}>
                        {fromAccObj ? fromAccObj.name : 'Select account'}
                      </AppText>
                      {fromAccObj && (
                        <AppText style={styles.dropdownTriggerSub} numberOfLines={1}>
                          {getAccountMenuSubtitle(fromAccObj)}
                        </AppText>
                      )}
                    </View>
                  </View>
                  <ChevronDown size={15} color="#7E8394" />
                </View>
              </NativeLiquidMenu>
            </View>
          ) : null}

          {/* ── TRANSACTION DATE SELECTOR (Today / Yesterday / Calendar Picker) ── */}
          <View style={styles.section}>
            <AppText style={styles.label}>Date</AppText>
            <View style={styles.dateSelectorRow}>
              <TouchableOpacity
                style={[
                  styles.dateQuickChip,
                  isToday(txDate) && styles.dateQuickChipActive,
                ]}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  setTxDate(new Date());
                }}
                activeOpacity={0.7}
              >
                <AppText
                  style={[
                    styles.dateQuickChipText,
                    isToday(txDate) && styles.dateQuickChipTextActive,
                  ]}
                >
                  Today
                </AppText>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.dateQuickChip,
                  isYesterday(txDate) && styles.dateQuickChipActive,
                ]}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  setTxDate(subDays(new Date(), 1));
                }}
                activeOpacity={0.7}
              >
                <AppText
                  style={[
                    styles.dateQuickChipText,
                    isYesterday(txDate) && styles.dateQuickChipTextActive,
                  ]}
                >
                  Yesterday
                </AppText>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.datePickerTriggerBtn,
                  !isToday(txDate) && !isYesterday(txDate) && styles.datePickerTriggerBtnActive,
                ]}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  setShowTxDatePicker(true);
                }}
                activeOpacity={0.7}
              >
                <CalendarIcon
                  size={14}
                  color={!isToday(txDate) && !isYesterday(txDate) ? '#FF9D66' : '#A0A5B5'}
                />
                <AppText
                  style={[
                    styles.datePickerTriggerText,
                    !isToday(txDate) && !isYesterday(txDate) && styles.datePickerTriggerTextActive,
                  ]}
                  numberOfLines={1}
                >
                  {format(txDate, 'dd MMM yyyy')}
                </AppText>
                <ChevronDown size={14} color="#7E8394" />
              </TouchableOpacity>
            </View>
          </View>

          {/* ── BUDGET MONTH ALLOCATION (Salary Income & Goal Deposits) ── */}
          {((tabMode === 'income' && (!selectedCategoryId || selectedCategoryId === 'cat_salary')) || initialTransaction?.type === 'vault_deposit') && (
            <View style={styles.section}>
              <View style={styles.allocatedMonthCard}>
                <View style={{ flex: 1, paddingRight: 12 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 2 }}>
                    <CalendarClock size={14} color={expenseColors.accentGreen} strokeWidth={1.75} />
                    <AppText style={styles.allocatedMonthTitle}>Budget cycle</AppText>
                  </View>
                  <AppText style={styles.allocatedMonthSubtitle}>
                    {isAllocateToNextMonth
                      ? `Funds ${nextMonthKey} cash flow and buffer`
                      : `Funds ${currentMonthKey}`}
                  </AppText>
                </View>
                <Switch
                  value={isAllocateToNextMonth}
                  onValueChange={(val) => {
                    Haptics.selectionAsync().catch(() => {});
                    setIsAllocateToNextMonth(val);
                  }}
                  trackColor={{ false: '#2B2E3D', true: expenseColors.accentGreen }}
                  thumbColor="#FFFFFF"
                />
              </View>
            </View>
          )}

          {/* ── EVENT / TRIP FOLDER SELECTOR (100% Width) ── */}
          {!isVaultTx && tabMode === 'expense' && (
            <View style={styles.section}>
              <AppText style={styles.label}>Event or trip folder (optional)</AppText>
              <NativeLiquidMenu
                title="Event / Trip Folder"
                actions={folderActions}
                onSelect={(folderId) => {
                  if (folderId === '__NEW_FOLDER__') {
                    setShowNewFolderModal(true);
                  } else {
                    Haptics.selectionAsync().catch(() => {});
                    setSelectedFolderId(folderId);
                  }
                }}
                style={{ alignSelf: 'stretch' }}
              >
                <View style={styles.dropdownTrigger}>
                  <View style={styles.dropdownTriggerLeft}>
                    <AppText style={styles.dropdownTriggerValue} numberOfLines={1}>
                      {selectedFolderObj
                        ? selectedFolderObj.name
                        : 'None (regular expense)'}
                    </AppText>
                  </View>
                  <ChevronDown size={15} color="#7E8394" />
                </View>
              </NativeLiquidMenu>
            </View>
          )}

          {/* ── FUND FROM SAVINGS GOALS (100% Width) ── */}
          {!isVaultTx && tabMode === 'expense' && savingsVaults.length > 0 && (
            <View style={styles.goalFundContainer}>
              <View style={styles.goalFundToggleRow}>
                <View style={{ flex: 1, paddingRight: 8 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 2 }}>
                    <Shield size={14} color={isGoalFundEnabled ? '#8CD9C8' : '#8E919D'} strokeWidth={1.75} />
                    <AppText style={styles.goalFundToggleTitle}>Fund from savings goal</AppText>
                  </View>
                  <AppText style={styles.goalFundToggleSubtitle}>
                    {isGoalFundEnabled
                      ? totalGoalFunded > 0
                        ? `${sym}${totalGoalFunded.toLocaleString('en-IN')} pre-funded · ${totalGoalFunded >= numAmount ? '100% covered' : `${sym}${Math.max(0, numAmount - totalGoalFunded).toLocaleString('en-IN')} from budget`}`
                        : 'Select goals to fund this spend'
                      : 'Pay 100% from monthly living budget'}
                  </AppText>
                </View>
                <Switch
                  value={isGoalFundEnabled}
                  onValueChange={(val) => {
                    Haptics.selectionAsync().catch(() => {});
                    setIsGoalFundEnabled(val);
                    if (!val) {
                      setGoalFundAllocations({});
                    } else if (savingsVaults.length === 1 && numAmount > 0) {
                      const v = savingsVaults[0];
                      const alloc = Math.min(numAmount, v.currentAmount);
                      setGoalFundAllocations({ [v.id]: (alloc > 0 ? alloc : numAmount).toString() });
                    }
                  }}
                  trackColor={{ false: '#2B2E3D', true: '#8CD9C8' }}
                  thumbColor="#FFFFFF"
                />
              </View>

              {isGoalFundEnabled && (
                <View style={styles.goalFundBody}>
                  {savingsVaults.map((vault) => {
                    const allocStr = goalFundAllocations[vault.id];
                    const isAllocated = allocStr !== undefined;
                    const allocVal = parseFloat(allocStr || '0') || 0;

                    return (
                      <View key={vault.id} style={[styles.goalFundCard, isAllocated && styles.goalFundCardActive]}>
                        <TouchableOpacity
                          style={styles.goalFundCardHeader}
                          activeOpacity={0.7}
                          onPress={() => {
                            Haptics.selectionAsync().catch(() => {});
                            setGoalFundAllocations((prev) => {
                              const next = { ...prev };
                              if (next[vault.id] !== undefined) {
                                delete next[vault.id];
                              } else {
                                const alreadyAllocated = Object.entries(next).reduce(
                                  (sum, [, val]) => sum + (parseFloat(val) || 0),
                                  0
                                );
                                const needed = Math.max(0, numAmount - alreadyAllocated);
                                const suggested = Math.min(needed > 0 ? needed : numAmount, vault.currentAmount);
                                next[vault.id] = (suggested > 0 ? suggested : (numAmount > 0 ? numAmount : 1000)).toString();
                              }
                              return next;
                            });
                          }}
                        >
                          <View style={styles.goalFundLeft}>
                            <View style={[styles.goalCheckbox, isAllocated && styles.goalCheckboxActive]}>
                              {isAllocated && <Check size={12} color="#0D0E12" strokeWidth={3} />}
                            </View>
                            <AppText style={{ fontSize: 16 }}>{vault.emoji}</AppText>
                            <View style={{ flex: 1 }}>
                              <AppText style={styles.goalFundName} numberOfLines={1}>
                                {vault.name}
                              </AppText>
                              <AppText style={styles.goalFundBalance}>
                                Saved: {sym}{vault.currentAmount.toLocaleString('en-IN')}
                              </AppText>
                            </View>
                          </View>
                          <AppText style={[styles.goalFundStatus, isAllocated && { color: '#8CD9C8' }]}>
                            {isAllocated ? `${sym}${allocVal.toLocaleString('en-IN')}` : 'Not used'}
                          </AppText>
                        </TouchableOpacity>

                        {isAllocated && (
                          <View style={styles.goalFundInputRow}>
                            <View style={styles.goalFundInputWrapper}>
                              <AppText style={styles.goalFundCurrency}>{sym}</AppText>
                              <TextInput
                                style={styles.goalFundTextInput}
                                value={allocStr}
                                placeholder="0"
                                placeholderTextColor="#5E6272"
                                keyboardType="numeric"
                                onChangeText={(t) => {
                                  setGoalFundAllocations((prev) => ({
                                    ...prev,
                                    [vault.id]: t,
                                  }));
                                }}
                              />
                            </View>
                            <TouchableOpacity
                              style={styles.goalFundMaxChip}
                              activeOpacity={0.7}
                              onPress={() => {
                                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                                const maxPossible = Math.min(numAmount > 0 ? numAmount : vault.currentAmount, vault.currentAmount);
                                setGoalFundAllocations((prev) => ({
                                  ...prev,
                                  [vault.id]: maxPossible.toString(),
                                }));
                              }}
                            >
                              <AppText style={styles.goalFundMaxText}>Max ({sym}{vault.currentAmount.toLocaleString('en-IN')})</AppText>
                            </TouchableOpacity>
                          </View>
                        )}
                      </View>
                    );
                  })}

                  {numAmount > 0 && (
                    <View style={styles.goalFundSummaryBar}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 2 }}>
                        <AppText style={{ fontSize: 11, color: '#8E919D' }}>Pre-funded by Goals:</AppText>
                        <AppText style={{ fontSize: 11, color: '#8CD9C8', fontFamily: 'PlusJakartaSans-SemiBold' }}>
                          {sym}{Math.min(totalGoalFunded, numAmount).toLocaleString('en-IN')}
                        </AppText>
                      </View>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                        <AppText style={{ fontSize: 11, color: '#8E919D' }}>From Monthly Living Budget:</AppText>
                        <AppText style={{ fontSize: 11, color: totalGoalFunded >= numAmount ? '#8CD9C8' : '#FF9D66', fontFamily: 'PlusJakartaSans-SemiBold' }}>
                          {sym}{Math.max(0, numAmount - totalGoalFunded).toLocaleString('en-IN')}
                        </AppText>
                      </View>
                    </View>
                  )}
                </View>
              )}
            </View>
          )}

          {/* ── MULTI-FRIEND SPLIT BILL (Expense Mode) ── */}
          {!isVaultTx && tabMode === 'expense' && (
            <View style={styles.splitBillContainer}>
              <View style={styles.splitToggleRow}>
                <View style={{ flex: 1 }}>
                  <AppText style={styles.splitToggleTitle}>Split with friends</AppText>
                  <AppText style={styles.splitToggleSubtitle}>
                    You paid the full bill · Long-press a mode for details
                  </AppText>
                </View>
                <Switch
                  value={isSplitEnabled}
                  onValueChange={(val) => {
                    setIsSplitEnabled(val);
                    if (val && !yourShare && numAmount > 0) {
                      setYourShare(Math.round(numAmount / 2).toString());
                    }
                  }}
                  trackColor={{ false: '#2B2E3D', true: expenseColors.accentPeach }}
                  thumbColor="#FFFFFF"
                />
              </View>

              {isSplitEnabled && (
                <View style={styles.splitBody}>
                  {/* Quick Split Mode Presets */}
                  <View style={styles.smartSplitPresetsRow}>
                    <TouchableOpacity
                      style={styles.smartSplitPresetChip}
                      onPress={handleSplitAllEqually}
                      onLongPress={() => {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                        setSplitExplanationModal({ visible: true, mode: 'all_equal' });
                      }}
                      activeOpacity={0.7}
                    >
                      <Zap size={11} color="#FF9D66" strokeWidth={1.75} />
                      <AppText style={styles.smartSplitPresetText}>Equal</AppText>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.smartSplitPresetChip}
                      onPress={handleTheyOweAll}
                      onLongPress={() => {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                        setSplitExplanationModal({ visible: true, mode: 'they_owe' });
                      }}
                      activeOpacity={0.7}
                    >
                      <Users size={11} color="#A9DFBF" strokeWidth={1.75} />
                      <AppText style={styles.smartSplitPresetText}>They owe all</AppText>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.smartSplitPresetChip}
                      onPress={handleAutoBalanceMyShare}
                      onLongPress={() => {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
                        setSplitExplanationModal({ visible: true, mode: 'auto_balance' });
                      }}
                      activeOpacity={0.7}
                    >
                      <RefreshCw size={11} color="#9DC6EB" strokeWidth={1.75} />
                      <AppText style={styles.smartSplitPresetText}>Auto-balance</AppText>
                    </TouchableOpacity>
                  </View>

                  {/* 50-50 Split Summary: Your Share (editable) & Friends Owe (live) */}
                  <View style={styles.splitHalfRow}>
                    <View style={styles.splitHalfCard}>
                      <AppText style={styles.splitShareLabel}>Your share ({sym})</AppText>
                      <TextInput
                        style={styles.splitShareInput}
                        placeholder="0"
                        placeholderTextColor="#555866"
                        keyboardType="decimal-pad"
                        value={yourShare}
                        onChangeText={setYourShare}
                        onFocus={() => handleInputFocus(480)}
                      />
                    </View>
                    <View style={styles.splitHalfCardMuted}>
                      <AppText style={styles.splitFriendsOweLabel}>Friends owe</AppText>
                      <AppText style={styles.splitFriendsOweValue} numberOfLines={1}>
                        {sym}{friendsShare.toLocaleString('en-IN')}
                      </AppText>
                    </View>
                  </View>

                  <View style={styles.splitFriendsHeader}>
                    <AppText style={styles.splitFriendsLabel}>Friends</AppText>
                    <TouchableOpacity onPress={handleSplitRemainingEqually} style={styles.splitEquallyBtn}>
                      <Zap size={11} color="#FF9D66" strokeWidth={1.75} />
                      <AppText style={styles.splitEquallyText}>Split remaining equally</AppText>
                    </TouchableOpacity>
                  </View>

                  {/* Friends List */}
                  {splitFriends.map((friend, idx) => (
                    <View key={friend.id} style={styles.splitFriendRow}>
                      <TextInput
                        style={styles.splitFriendNameInput}
                        placeholder={`Friend ${idx + 1} Name`}
                        placeholderTextColor="#555866"
                        value={friend.name}
                        onChangeText={(t) => {
                          setSplitFriends(splitFriends.map((f) => f.id === friend.id ? { ...f, name: t } : f));
                        }}
                        onFocus={() => handleInputFocus(550 + idx * 65)}
                      />
                      <View style={styles.splitFriendAmtWrap}>
                        <AppText style={styles.splitFriendAmtSym}>{sym}</AppText>
                        <TextInput
                          style={styles.splitFriendAmtInput}
                          placeholder="0"
                          placeholderTextColor="#555866"
                          keyboardType="decimal-pad"
                          value={friend.amount}
                          onChangeText={(t) => {
                            const nextFriends = splitFriends.map((f) => f.id === friend.id ? { ...f, amount: t } : f);
                            setSplitFriends(nextFriends);
                            if (numAmount > 0) {
                              const friendsSum = nextFriends.reduce((sum, f) => sum + (parseFloat(f.amount) || 0), 0);
                              setYourShare(Math.max(0, numAmount - friendsSum).toString());
                            }
                          }}
                          onFocus={() => handleInputFocus(550 + idx * 65)}
                        />
                      </View>
                      {splitFriends.length > 1 && (
                        <TouchableOpacity
                          onPress={() => handleRemoveSplitFriend(friend.id)}
                          style={styles.splitFriendRemoveBtn}
                          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                        >
                          <X size={14} color="#FF725E" />
                        </TouchableOpacity>
                      )}
                    </View>
                  ))}

                  {/* Add Friend Button */}
                  <TouchableOpacity
                    style={styles.addFriendRowBtn}
                    onPress={handleAddSplitFriend}
                    activeOpacity={0.7}
                  >
                    <Plus size={13} color="#FF9D66" strokeWidth={2} />
                    <AppText style={styles.addFriendRowBtnText}>Add friend</AppText>
                  </TouchableOpacity>

                  {/* Dynamic Real-Time Balance Validation Status */}
                  {numAmount > 0 && (
                    <View
                      style={[
                        styles.splitSummaryBox,
                        (numYourShare + totalFriendsEntered) === numAmount
                          ? styles.splitSummaryBalanced
                          : (numAmount - (numYourShare + totalFriendsEntered)) > 0
                          ? styles.splitSummaryUnder
                          : styles.splitSummaryOver,
                      ]}
                    >
                      {(numYourShare + totalFriendsEntered) === numAmount ? (
                        <CheckCircle2 size={13} color="#A9DFBF" strokeWidth={1.75} />
                      ) : (
                        <AlertCircle
                          size={13}
                          color={(numAmount - (numYourShare + totalFriendsEntered)) > 0 ? '#F4CD89' : '#F48B8B'}
                          strokeWidth={1.75}
                        />
                      )}
                      <AppText
                        style={[
                          styles.splitSummaryText,
                          (numYourShare + totalFriendsEntered) === numAmount
                            ? styles.splitSummaryTextBalanced
                            : (numAmount - (numYourShare + totalFriendsEntered)) > 0
                            ? styles.splitSummaryTextUnder
                            : styles.splitSummaryTextOver,
                        ]}
                      >
                        {(numYourShare + totalFriendsEntered) === numAmount
                          ? `Balanced: ${sym}${numAmount.toLocaleString('en-IN')} allocated`
                          : (numAmount - (numYourShare + totalFriendsEntered)) > 0
                          ? `${sym}${(numAmount - (numYourShare + totalFriendsEntered)).toLocaleString('en-IN')} unallocated · Tap Auto-balance`
                          : `Exceeds total bill by ${sym}${Math.abs((numYourShare + totalFriendsEntered) - numAmount).toLocaleString('en-IN')}`}
                      </AppText>
                    </View>
                  )}
                </View>
              )}
            </View>
          )}

          {/* ALLOCATE TO SAVINGS GOALS (For Income Mode - Pay Yourself First) */}
          {tabMode === 'income' && (
            <View style={styles.section}>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                <AppText style={styles.label}>Savings goals</AppText>
                <TouchableOpacity
                  style={styles.inlineAddGoalBtn}
                  onPress={() => {
                    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                    setShowNewGoalSheet(true);
                  }}
                  activeOpacity={0.7}
                >
                  <Plus size={12} color="#FF9D66" />
                  <AppText style={styles.inlineAddGoalBtnText}>New goal</AppText>
                </TouchableOpacity>
              </View>

              {savingsVaults.length === 0 ? (
                <TouchableOpacity
                  style={styles.emptyGoalPromptCard}
                  onPress={() => setShowNewGoalSheet(true)}
                  activeOpacity={0.75}
                >
                  <PiggyBank size={16} color="#FF9D66" strokeWidth={1.75} />
                  <View style={{ flex: 1 }}>
                    <AppText style={styles.emptyGoalTitle}>Create your first savings goal</AppText>
                    <AppText style={styles.emptyGoalSub}>Emergency fund, travel, or upcoming purchases</AppText>
                  </View>
                  <Plus size={16} color="#FF9D66" />
                </TouchableOpacity>
              ) : (
                <View style={styles.goalAllocationsContainer}>
                  {savingsVaults.map((vault) => {
                    const isAllocated = goalAllocations[vault.id] !== undefined;
                    const allocatedVal = goalAllocations[vault.id] || '';

                    return (
                      <View key={vault.id} style={[styles.goalAllocCard, isAllocated && styles.goalAllocCardActive]}>
                        <TouchableOpacity
                          style={styles.goalAllocHeaderRow}
                          activeOpacity={0.7}
                          onPress={() => {
                            Haptics.selectionAsync().catch(() => {});
                            setGoalAllocations((prev) => {
                              const next = { ...prev };
                              if (next[vault.id] !== undefined) {
                                delete next[vault.id];
                              } else {
                                const suggested = numAmount > 0 ? Math.round(numAmount * 0.1).toString() : '1000';
                                next[vault.id] = suggested;
                                handleInputFocus(220);
                              }
                              return next;
                            });
                          }}
                        >
                          <View style={styles.goalAllocLeft}>
                            <View style={[styles.goalCheckbox, isAllocated && styles.goalCheckboxActive]}>
                              {isAllocated && <Check size={12} color="#0D0E12" strokeWidth={3} />}
                            </View>
                            <AppText style={styles.goalAllocEmoji}>{vault.emoji}</AppText>
                            <View>
                              <AppText style={styles.goalAllocName}>{vault.name}</AppText>
                              <AppText style={styles.goalAllocMeta}>
                                Saved: {sym}{vault.currentAmount.toLocaleString('en-IN')} / {sym}{vault.targetAmount.toLocaleString('en-IN')}
                              </AppText>
                            </View>
                          </View>
                          <AppText style={[styles.goalAllocStatus, isAllocated && { color: '#A9DFBF' }]}>
                            {isAllocated ? 'Allocating' : 'Untouched'}
                          </AppText>
                        </TouchableOpacity>

                        {isAllocated && (
                          <View style={styles.goalAllocInputSection}>
                            <View style={styles.goalInputRow}>
                              <AppText style={styles.goalInputPrefix}>{sym}</AppText>
                              <TextInput
                                style={styles.goalAmountInput}
                                placeholder="0"
                                placeholderTextColor="#555866"
                                keyboardType="decimal-pad"
                                returnKeyType="done"
                                onSubmitEditing={Keyboard.dismiss}
                                value={allocatedVal}
                                onFocus={() => {
                                  handleInputFocus(220);
                                }}
                                onChangeText={(t) => {
                                  setGoalAllocations((prev) => ({
                                    ...prev,
                                    [vault.id]: t,
                                  }));
                                }}
                              />
                            </View>
                            {/* Quick % chips */}
                            {numAmount > 0 && (
                              <View style={styles.goalQuickPercentRow}>
                                {[
                                  { label: '10%', val: Math.round(numAmount * 0.1) },
                                  { label: '20%', val: Math.round(numAmount * 0.2) },
                                  { label: '30%', val: Math.round(numAmount * 0.3) },
                                  { label: '50%', val: Math.round(numAmount * 0.5) },
                                ].map((chip) => (
                                  <TouchableOpacity
                                    key={chip.label}
                                    style={styles.goalQuickPercentChip}
                                    onPress={() => {
                                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                                      setGoalAllocations((prev) => ({
                                        ...prev,
                                        [vault.id]: chip.val.toString(),
                                      }));
                                    }}
                                  >
                                    <AppText style={styles.goalQuickPercentText}>{chip.label}</AppText>
                                  </TouchableOpacity>
                                ))}
                              </View>
                            )}
                          </View>
                        )}
                      </View>
                    );
                  })}

                  {/* Multi-Goal Split Summary (50-50 Grid) */}
                  {numAmount > 0 && (
                    <View style={styles.goalSplitSummaryRow}>
                      <View style={styles.goalSplitSummaryTile}>
                        <AppText style={styles.goalSummaryLabel}>Allocated to goals</AppText>
                        <AppText style={styles.goalSummaryValGreen}>
                          {sym}
                          {Object.entries(goalAllocations)
                            .reduce((sum, [, amtStr]) => sum + (parseFloat(amtStr) || 0), 0)
                            .toLocaleString('en-IN')}
                        </AppText>
                      </View>
                      <View style={styles.goalSplitSummaryTile}>
                        <AppText style={styles.goalSummaryLabel}>Left in bank</AppText>
                        <AppText style={styles.goalSummaryValWhite}>
                          {sym}
                          {Math.max(
                            0,
                            numAmount -
                              Object.entries(goalAllocations).reduce(
                                (sum, [, amtStr]) => sum + (parseFloat(amtStr) || 0),
                                0
                              )
                          ).toLocaleString('en-IN')}
                        </AppText>
                      </View>
                    </View>
                  )}
                </View>
              )}
            </View>
          )}

          {/* NOTES (OPTIONAL) (100% Width) */}
          <View style={styles.section}>
            <AppText style={styles.label}>Notes (optional)</AppText>
            <TextInput
              style={styles.textInput}
              placeholder="Add details"
              placeholderTextColor="#555866"
              value={note}
              onChangeText={setNote}
              onFocus={() => handleInputFocus(180)}
            />
          </View>

          {/* SUBSCRIPTION TOGGLE (100% Card, 50-50 Inner Fields) */}
          {!isVaultTx && tabMode === 'expense' && (
            <View style={styles.subscriptionCard}>
              <View style={styles.subHeaderRow}>
                <View style={{ flex: 1 }}>
                  <AppText style={styles.subTitle}>Recurring subscription</AppText>
                  <AppText style={styles.subSubtitle}>
                    Track renewal dates and monthly cost
                  </AppText>
                </View>
                <Switch
                  value={isSubscription}
                  onValueChange={setIsSubscription}
                  trackColor={{
                    false: '#2B2E3D',
                    true: expenseColors.accentPeach,
                  }}
                  thumbColor="#FFFFFF"
                />
              </View>

              {isSubscription && (
                <View style={styles.subFieldsHalfRow}>
                  <View style={styles.subFieldCol}>
                    <AppText style={styles.subFieldLabel}>Billing cycle</AppText>
                    <View style={styles.cycleSegment}>
                      <TouchableOpacity
                        style={[
                          styles.cycleBtn,
                          billingCycle === 'monthly' && styles.cycleBtnActive,
                        ]}
                        onPress={() => {
                          nextBillTouched.current = false;
                          setBillingCycle('monthly');
                        }}
                      >
                        <AppText
                          style={[
                            styles.cycleBtnText,
                            billingCycle === 'monthly' && styles.cycleBtnTextActive,
                          ]}
                        >
                          Monthly
                        </AppText>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[
                          styles.cycleBtn,
                          billingCycle === 'yearly' && styles.cycleBtnActive,
                        ]}
                        onPress={() => {
                          nextBillTouched.current = false;
                          setBillingCycle('yearly');
                        }}
                      >
                        <AppText
                          style={[
                            styles.cycleBtnText,
                            billingCycle === 'yearly' && styles.cycleBtnTextActive,
                          ]}
                        >
                          Yearly
                        </AppText>
                      </TouchableOpacity>
                    </View>
                  </View>

                  <View style={styles.subFieldCol}>
                    <AppText style={styles.subFieldLabel}>Next bill date</AppText>
                    <TouchableOpacity
                      style={styles.nextDateBtn}
                      onPress={() => setShowNextBillDatePicker(true)}
                    >
                      <CalendarIcon size={14} color="#A0A5B5" />
                      <AppText style={styles.nextDateBtnText} numberOfLines={1}>
                        {format(nextBillDate, 'dd MMM yyyy')}
                      </AppText>
                    </TouchableOpacity>
                  </View>
                </View>
              )}
            </View>
          )}

          {/* Bottom Action Save Button */}
          <TouchableOpacity
            style={[styles.saveBtn, { backgroundColor: modeThemeColor }]}
            onPress={handleSave}
            activeOpacity={0.85}
          >
            <AppText style={styles.saveBtnText}>
              {isVaultTx
                ? isVaultDepositTx
                  ? 'Update Goal Deposit'
                  : 'Update Goal Withdrawal'
                : tabMode === 'expense'
                ? 'Save Expense'
                : tabMode === 'income'
                ? 'Save Income'
                : tabMode === 'transfer'
                ? 'Execute Transfer'
                : 'Record Debt'}
            </AppText>
          </TouchableOpacity>
        </ScrollView>

        {/* CREATE QUICK PRESET MODAL */}
        <Modal
          visible={showAddPresetModal}
          transparent
          statusBarTranslucent={true}
          animationType="fade"
          onRequestClose={() => setShowAddPresetModal(false)}
        >
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={styles.modalBackdrop}
          >
            <Pressable
              style={StyleSheet.absoluteFill}
              onPress={() => setShowAddPresetModal(false)}
            />
            <View style={styles.presetModalCard}>
              <View style={styles.presetModalHeader}>
                <AppText style={styles.presetModalTitle}>New quick preset</AppText>
                <TouchableOpacity onPress={() => setShowAddPresetModal(false)}>
                  <X size={18} color="#A0A5B5" />
                </TouchableOpacity>
              </View>

              <AppText style={styles.modalFieldLabel}>Preset label</AppText>
              <TextInput
                style={styles.textInput}
                placeholder="e.g. Metro, Coffee, Groceries"
                placeholderTextColor="#555866"
                value={newPresetLabel}
                onChangeText={setNewPresetLabel}
              />

              <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
                <View style={{ flex: 1 }}>
                  <AppText style={styles.modalFieldLabel}>Icon</AppText>
                  <TextInput
                    style={styles.textInput}
                    placeholder="☕"
                    placeholderTextColor="#555866"
                    value={newPresetEmoji}
                    onChangeText={setNewPresetEmoji}
                  />
                </View>
                <View style={{ flex: 2 }}>
                  <AppText style={styles.modalFieldLabel}>Amount ({sym})</AppText>
                  <TextInput
                    style={[styles.textInput, { fontVariant: ['tabular-nums'] }]}
                    placeholder="120"
                    placeholderTextColor="#555866"
                    keyboardType="decimal-pad"
                    value={newPresetAmount}
                    onChangeText={setNewPresetAmount}
                  />
                </View>
              </View>

              <AppText style={[styles.modalFieldLabel, { marginTop: 12 }]}>Category</AppText>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, marginVertical: 6 }}>
                {getUserCategories(categories).map((c) => (
                  <TouchableOpacity
                    key={c.id}
                    onPress={() => setNewPresetCatId(c.id)}
                    style={[
                      styles.modalCatChip,
                      newPresetCatId === c.id && { borderColor: c.color, backgroundColor: `${c.color}25` },
                    ]}
                  >
                    <AppText style={{ color: '#EDEDED', fontSize: 12, fontWeight: '500' }}>
                      {c.name}
                    </AppText>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              <TouchableOpacity
                style={styles.presetModalSaveBtn}
                activeOpacity={0.85}
                onPress={handleCreatePreset}
              >
                <AppText style={styles.presetModalSaveBtnText}>Save preset</AppText>
              </TouchableOpacity>
            </View>
          </KeyboardAvoidingView>
        </Modal>

        {/* Transaction Date Picker Modal */}
        <DatePickerModal
          visible={showTxDatePicker}
          selectedDate={txDate}
          onSelectDate={setTxDate}
          onClose={() => setShowTxDatePicker(false)}
          title="Transaction Date"
        />

        {/* Next Bill Date Picker Modal */}
        <DatePickerModal
          visible={showNextBillDatePicker}
          selectedDate={nextBillDate}
          onSelectDate={(d: Date) => { nextBillTouched.current = true; setNextBillDate(d); }}
          onClose={() => setShowNextBillDatePicker(false)}
          title="Next Billing Date"
        />

        {/* Embedded Add Account Modal */}
        <EditAccountModal
          visible={showAddAccountModal}
          account={null}
          onClose={() => setShowAddAccountModal(false)}
        />

        {/* Inline Create Goal Sheet Modal */}
        <Modal
          visible={showNewGoalSheet}
          transparent
          statusBarTranslucent={true}
          animationType="slide"
          onRequestClose={() => setShowNewGoalSheet(false)}
        >
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={{ flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.75)', justifyContent: 'flex-end' }}
          >
            <TouchableOpacity
              style={StyleSheet.absoluteFill}
              activeOpacity={1}
              onPress={() => setShowNewGoalSheet(false)}
            />
            <View
              style={{
                backgroundColor: '#171920',
                borderTopLeftRadius: 22,
                borderTopRightRadius: 22,
                padding: 20,
                paddingBottom: Platform.OS === 'ios' ? 36 : 24,
                borderTopWidth: 1,
                borderTopColor: 'rgba(255, 255, 255, 0.08)',
              }}
            >
              <View
                style={{
                  width: 36,
                  height: 4,
                  borderRadius: 2,
                  backgroundColor: 'rgba(255, 255, 255, 0.18)',
                  alignSelf: 'center',
                  marginBottom: 16,
                }}
              />
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: 16,
                }}
              >
                <AppText style={{ color: '#EDEDED', fontSize: 17, fontWeight: '600' }}>
                  Create savings goal
                </AppText>
                <TouchableOpacity
                  onPress={() => setShowNewGoalSheet(false)}
                  style={{
                    width: 30,
                    height: 30,
                    borderRadius: 15,
                    backgroundColor: '#20232C',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <X size={16} color="#8E919D" />
                </TouchableOpacity>
              </View>

              <View style={{ marginBottom: 14, gap: 6 }}>
                <AppText style={styles.inlineSheetFieldLabel}>
                  Goal name
                </AppText>
                <TextInput
                  style={styles.inlineSheetInput}
                  placeholder="e.g. Emergency Fund, Goa Trip, MacBook"
                  placeholderTextColor="#555866"
                  value={inlineGoalName}
                  onChangeText={setInlineGoalName}
                />
              </View>

              <View style={{ flexDirection: 'row', gap: 10, marginBottom: 14 }}>
                <View style={{ flex: 1, gap: 6 }}>
                  <AppText style={styles.inlineSheetFieldLabel}>
                    Target ({sym})
                  </AppText>
                  <TextInput
                    style={styles.inlineSheetInput}
                    placeholder="50000"
                    placeholderTextColor="#555866"
                    keyboardType="decimal-pad"
                    value={inlineGoalTarget}
                    onChangeText={setInlineGoalTarget}
                  />
                </View>

                <View style={{ flex: 1, gap: 6 }}>
                  <AppText style={styles.inlineSheetFieldLabel}>
                    Monthly ({sym})
                  </AppText>
                  <TextInput
                    style={styles.inlineSheetInput}
                    placeholder="Optional (e.g. 3000)"
                    placeholderTextColor="#555866"
                    keyboardType="decimal-pad"
                    value={inlineGoalMonthlyTarget}
                    onChangeText={setInlineGoalMonthlyTarget}
                  />
                </View>
              </View>

              <TouchableOpacity
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  backgroundColor: expenseColors.accentPeach,
                  paddingVertical: 14,
                  borderRadius: 14,
                }}
                onPress={() => {
                  const target = parseFloat(inlineGoalTarget);
                  if (!inlineGoalName.trim() || isNaN(target) || target <= 0) {
                    Alert.alert('Invalid Goal', 'Please enter a goal name and target amount.');
                    return;
                  }
                  const monthlyVal = parseFloat(inlineGoalMonthlyTarget);
                  addSavingsVault({
                    name: inlineGoalName.trim(),
                    emoji: inlineGoalEmoji,
                    targetAmount: target,
                    monthlyTarget: !isNaN(monthlyVal) && monthlyVal > 0 ? monthlyVal : undefined,
                    color: inlineGoalColor,
                  });
                  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
                  setShowNewGoalSheet(false);
                  setInlineGoalName('');
                  setInlineGoalTarget('');
                  setInlineGoalMonthlyTarget('');
                }}
                activeOpacity={0.85}
              >
                <AppText style={{ color: '#101114', fontSize: 15, fontWeight: '600' }}>
                  Save goal
                </AppText>
              </TouchableOpacity>
            </View>
          </KeyboardAvoidingView>
        </Modal>

        {/* Inline Create Event Folder Sheet Modal */}
        <Modal
          visible={showNewFolderModal}
          transparent
          statusBarTranslucent={true}
          animationType="slide"
          onRequestClose={() => setShowNewFolderModal(false)}
        >
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
            style={{ flex: 1, backgroundColor: 'rgba(0, 0, 0, 0.75)', justifyContent: 'flex-end' }}
          >
            <TouchableOpacity
              style={StyleSheet.absoluteFill}
              activeOpacity={1}
              onPress={() => setShowNewFolderModal(false)}
            />
            <View
              style={{
                backgroundColor: '#171920',
                borderTopLeftRadius: 22,
                borderTopRightRadius: 22,
                padding: 20,
                paddingBottom: Platform.OS === 'ios' ? 36 : 24,
                borderTopWidth: 1,
                borderTopColor: 'rgba(255, 255, 255, 0.08)',
              }}
            >
              <View
                style={{
                  width: 36,
                  height: 4,
                  borderRadius: 2,
                  backgroundColor: 'rgba(255, 255, 255, 0.18)',
                  alignSelf: 'center',
                  marginBottom: 16,
                }}
              />
              <View
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: 16,
                }}
              >
                <AppText style={{ color: '#EDEDED', fontSize: 17, fontWeight: '600' }}>
                  Create event or trip folder
                </AppText>
                <TouchableOpacity
                  onPress={() => setShowNewFolderModal(false)}
                  style={{
                    width: 30,
                    height: 30,
                    borderRadius: 15,
                    backgroundColor: '#20232C',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <X size={16} color="#8E919D" />
                </TouchableOpacity>
              </View>

              <View style={{ flexDirection: 'row', gap: 10, marginBottom: 16 }}>
                <View style={{ width: 68, gap: 6 }}>
                  <AppText style={styles.inlineSheetFieldLabel}>
                    Icon
                  </AppText>
                  <TextInput
                    style={{
                      backgroundColor: '#20232C',
                      borderRadius: 12,
                      paddingHorizontal: 10,
                      height: 44,
                      color: '#EDEDED',
                      fontSize: 18,
                      textAlign: 'center',
                      borderWidth: 1,
                      borderColor: 'rgba(255, 255, 255, 0.07)',
                    }}
                    value={newFolderEmoji}
                    onChangeText={setNewFolderEmoji}
                  />
                </View>
                <View style={{ flex: 1, gap: 6 }}>
                  <AppText style={styles.inlineSheetFieldLabel}>
                    Folder or trip name
                  </AppText>
                  <TextInput
                    style={styles.inlineSheetInput}
                    placeholder="e.g. Goa Trip, Birthday, Hackathon"
                    placeholderTextColor="#555866"
                    value={newFolderName}
                    onChangeText={setNewFolderName}
                  />
                </View>
              </View>

              <TouchableOpacity
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  backgroundColor: expenseColors.accentPeach,
                  paddingVertical: 14,
                  borderRadius: 14,
                }}
                onPress={() => {
                  if (!newFolderName.trim()) {
                    Alert.alert('Invalid Folder', 'Please enter a folder name.');
                    return;
                  }
                  const folder = addEventFolder({ name: newFolderName.trim(), emoji: newFolderEmoji.trim() || '📁' });
                  setSelectedFolderId(folder.id);
                  Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
                  setShowNewFolderModal(false);
                  setNewFolderName('');
                  setNewFolderEmoji('🌴');
                }}
                activeOpacity={0.85}
              >
                <Folder size={15} color="#101114" strokeWidth={1.75} />
                <AppText style={{ color: '#101114', fontSize: 15, fontWeight: '600' }}>
                  Create folder
                </AppText>
              </TouchableOpacity>
            </View>
          </KeyboardAvoidingView>
        </Modal>

        {/* ── SPLIT MODE EXPLANATION MODAL (Apple HIG Frosted Sheet) ── */}
        <Modal
          visible={Boolean(splitExplanationModal?.visible)}
          transparent
          statusBarTranslucent={true}
          animationType="fade"
          onRequestClose={() => setSplitExplanationModal(null)}
        >
          <View style={styles.explanationOverlay}>
            <TouchableOpacity
              style={StyleSheet.absoluteFill}
              activeOpacity={1}
              onPress={() => setSplitExplanationModal(null)}
            />
            <View style={styles.explanationSheet}>
              <View style={styles.explanationHeader}>
                <View
                  style={[
                    styles.explanationIconWrap,
                    splitExplanationModal?.mode === 'all_equal'
                      ? { backgroundColor: 'rgba(248, 177, 149, 0.14)' }
                      : splitExplanationModal?.mode === 'they_owe'
                      ? { backgroundColor: 'rgba(169, 223, 191, 0.14)' }
                      : { backgroundColor: 'rgba(157, 198, 235, 0.14)' },
                  ]}
                >
                  {splitExplanationModal?.mode === 'all_equal' ? (
                    <Zap size={18} color={expenseColors.accentPeach} strokeWidth={1.75} />
                  ) : splitExplanationModal?.mode === 'they_owe' ? (
                    <Users size={18} color="#A9DFBF" strokeWidth={1.75} />
                  ) : (
                    <RefreshCw size={18} color="#9DC6EB" strokeWidth={1.75} />
                  )}
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={styles.explanationTitle}>
                    {splitExplanationModal?.mode === 'all_equal'
                      ? 'All equal split'
                      : splitExplanationModal?.mode === 'they_owe'
                      ? 'They owe all'
                      : 'Auto-balance'}
                  </AppText>
                  <AppText style={styles.explanationTagline}>
                    {splitExplanationModal?.mode === 'all_equal'
                      ? 'Lossless integer remainder division'
                      : splitExplanationModal?.mode === 'they_owe'
                      ? 'You paid full · 100% friend share'
                      : 'Live itemized remainder calculation'}
                  </AppText>
                </View>
                <TouchableOpacity
                  style={styles.explanationCloseBtn}
                  onPress={() => setSplitExplanationModal(null)}
                >
                  <X size={16} color="#8E919D" />
                </TouchableOpacity>
              </View>

              {/* Explanation Body */}
              <View style={styles.explanationCard}>
                <AppText style={styles.explanationText}>
                  {splitExplanationModal?.mode === 'all_equal'
                    ? 'Divides the total bill equally among everyone including you. Odd remainder units are distributed losslessly so no amount is lost in fractions.'
                    : splitExplanationModal?.mode === 'they_owe'
                    ? 'Sets your personal share to zero and divides 100% of the bill equally among your friends.'
                    : 'Calculates your share automatically as Total minus Friends\' Shares as you enter individual items.'}
                </AppText>

                <View style={styles.explanationExampleBox}>
                  <AppText style={styles.explanationExampleTitle}>Example formula</AppText>
                  <AppText style={styles.explanationExampleMath}>
                    {splitExplanationModal?.mode === 'all_equal'
                      ? `${sym}3,000 ÷ 3 people = ${sym}1,000 each`
                      : splitExplanationModal?.mode === 'they_owe'
                      ? `You: ${sym}0 · Friends: 100% of bill`
                      : `Your share = Total − Friends' shares`}
                  </AppText>
                </View>
              </View>

              <TouchableOpacity
                style={styles.explanationDismissBtn}
                onPress={() => {
                  Haptics.selectionAsync().catch(() => {});
                  setSplitExplanationModal(null);
                }}
              >
                <AppText style={styles.explanationDismissText}>Got it</AppText>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#101114',
  },
  dragHandleContainer: {
    alignItems: 'center',
    paddingTop: 8,
    paddingBottom: 4,
  },
  dragHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingTop: 8,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.06)',
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  headerDoneBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
  },
  headerDoneText: {
    fontSize: 13,
    fontWeight: '700',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    gap: 16,
  },

  // ── Mode Switcher Segment ──
  typeSegment: {
    flexDirection: 'row',
    backgroundColor: '#171920',
    borderRadius: 14,
    padding: 4,
    gap: 4,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
  },
  typeBtn: {
    flex: 1,
    paddingVertical: 9,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
  },
  typeBtnActive: {
    backgroundColor: expenseColors.accentPeach,
  },
  typeBtnText: {
    color: '#8E919D',
    fontSize: 13,
    fontWeight: '500',
  },
  typeBtnTextActive: {
    color: '#101114',
    fontWeight: '600',
  },

  // ── Debt Subsegment (50-50) ──
  debtSegment: {
    flexDirection: 'row',
    backgroundColor: '#171920',
    borderRadius: 14,
    padding: 4,
    gap: 4,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
  },
  debtSubBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 10,
  },
  debtSubBtnActive: {
    backgroundColor: expenseColors.accentPeach,
  },
  debtSubBtnText: {
    color: '#8E919D',
    fontSize: 12,
    fontWeight: '500',
  },
  debtSubBtnTextActive: {
    color: '#101114',
    fontWeight: '600',
  },

  // ── Quick Log Presets Bar ──
  presetSection: {
    backgroundColor: '#171920',
    borderRadius: 16,
    padding: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
  },
  presetScroll: {
    flexDirection: 'row',
    gap: 8,
  },
  presetChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#20232C',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
  },
  presetEmoji: {
    fontSize: 16,
  },
  presetLabel: {
    color: '#EDEDED',
    fontSize: 12,
    fontWeight: '500',
  },
  presetAmt: {
    color: expenseColors.accentPeach,
    fontSize: 12,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },

  // ── Hero Amount Card ──
  heroAmountCard: {
    backgroundColor: '#171920',
    borderRadius: 16,
    paddingVertical: 20,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
    alignItems: 'center',
  },
  heroAmountLabel: {
    color: '#8E919D',
    fontSize: 12,
    fontWeight: '500',
    marginBottom: 8,
  },
  heroAmountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    paddingVertical: 4,
    minHeight: 52,
  },
  heroCurrency: {
    color: expenseColors.accentPeach,
    fontSize: 32,
    lineHeight: 40,
    fontWeight: '600',
    marginRight: 6,
    includeFontPadding: false,
    textAlignVertical: 'center',
    paddingTop: 2,
  },
  heroAmountInput: {
    color: '#EDEDED',
    fontSize: 38,
    lineHeight: 46,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    minWidth: 80,
    textAlign: 'left',
    paddingVertical: 0,
    paddingTop: 0,
    paddingBottom: 0,
    includeFontPadding: false,
    textAlignVertical: 'center',
  },
  frequentAmountsWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 6,
    width: '100%',
  },
  frequentAmountsLabel: {
    color: '#7E8394',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginRight: 6,
  },
  frequentAmountsScroll: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  frequentAmountChip: {
    backgroundColor: '#20232C',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
  },
  frequentAmountChipSelected: {
    backgroundColor: 'rgba(248, 177, 149, 0.14)',
    borderColor: expenseColors.accentPeach,
  },
  frequentAmountChipText: {
    color: '#A2A5B0',
    fontSize: 12,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  frequentAmountChipTextSelected: {
    color: expenseColors.accentPeach,
    fontWeight: '600',
  },

  // ── Transfer Hero Card ──
  transferHeroCard: {
    backgroundColor: '#171920',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
    gap: 12,
  },
  transferHeroHeader: {
    gap: 2,
  },
  transferHeroTitle: {
    color: '#EDEDED',
    fontSize: 14,
    fontWeight: '600',
  },
  transferHeroSubtitle: {
    color: '#8E919D',
    fontSize: 12,
  },
  transferDropdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    alignSelf: 'stretch',
    width: '100%',
  },
  transferColumn: {
    flex: 1,
    minWidth: 0,
  },
  transferSelectBox: {
    width: '100%',
    alignSelf: 'stretch',
    height: 62,
    minHeight: 62,
    backgroundColor: '#20232C',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  creditCardSelectBox: {
    borderColor: 'rgba(244, 139, 139, 0.35)',
  },
  transferBoxLabel: {
    color: '#8E919D',
    fontSize: 11,
    fontWeight: '500',
    marginBottom: 4,
  },
  transferBoxContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minWidth: 0,
    width: '100%',
  },
  transferBoxIconWrap: {
    width: 22,
    height: 22,
    borderRadius: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 6,
    flexShrink: 0,
  },
  transferBoxAccountName: {
    color: '#EDEDED',
    fontSize: 13,
    fontWeight: '600',
    flex: 1,
    minWidth: 0,
    flexShrink: 1,
  },
  transferBoxPlaceholder: {
    color: '#8E919D',
    fontWeight: '500',
  },
  transferArrowWrap: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(157, 198, 235, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  transferHeroFooter: {
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.06)',
    paddingTop: 10,
  },
  transferExplainText: {
    color: '#8E919D',
    fontSize: 12,
    lineHeight: 17,
  },

  // ── Sections & Inputs ──
  section: {
    gap: 8,
    alignSelf: 'stretch',
  },
  label: {
    color: '#A2A5B0',
    fontSize: 12,
    fontWeight: '500',
  },
  labelRowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  aiTagPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255, 157, 102, 0.12)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
  },
  aiTagPillText: {
    color: '#FF9D66',
    fontSize: 10,
    fontWeight: '700',
  },
  textInput: {
    backgroundColor: '#171920',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: '#EDEDED',
    fontSize: 14,
    fontWeight: '500',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
    textAlignVertical: 'center',
    includeFontPadding: false,
  },

  // ── Native Side-by-Side Dropdown Controls (50/50) ──
  sideBySideRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    alignSelf: 'stretch',
  },
  dropdownColumn: {
    flex: 1,
    minWidth: 0,
    gap: 6,
  },
  dropdownTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#171920',
    borderRadius: 12,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
    height: 54,
    minHeight: 54,
    width: '100%',
    alignSelf: 'stretch',
  },
  dropdownTriggerActive: {
    borderColor: expenseColors.accentPeach,
    backgroundColor: '#1B1E27',
  },
  dropdownTriggerLocked: {
    opacity: 0.9,
    backgroundColor: '#15171D',
    borderColor: 'rgba(255, 255, 255, 0.05)',
  },
  dropdownTriggerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    minWidth: 0,
  },
  dropdownIconCircle: {
    width: 28,
    height: 28,
    borderRadius: 10,
    backgroundColor: '#20232C',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dropdownTriggerValue: {
    color: '#EDEDED',
    fontSize: 13,
    fontWeight: '600',
    flexShrink: 1,
  },
  dropdownTriggerSub: {
    color: '#8E919D',
    fontSize: 11,
    fontWeight: '400',
    fontVariant: ['tabular-nums'],
    marginTop: 1,
  },

  // ── Transaction Date Selector Styles ──
  dateSelectorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  dateQuickChip: {
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: '#171920',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateQuickChipActive: {
    backgroundColor: 'rgba(248, 177, 149, 0.14)',
    borderColor: expenseColors.accentPeach,
  },
  dateQuickChipText: {
    color: '#8E919D',
    fontSize: 13,
    fontWeight: '500',
  },
  dateQuickChipTextActive: {
    color: expenseColors.accentPeach,
    fontWeight: '600',
  },
  datePickerTriggerBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 12,
    backgroundColor: '#171920',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
    gap: 6,
  },
  datePickerTriggerBtnActive: {
    backgroundColor: 'rgba(248, 177, 149, 0.14)',
    borderColor: expenseColors.accentPeach,
  },
  datePickerTriggerText: {
    color: '#EDEDED',
    fontSize: 13,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
    flex: 1,
  },
  datePickerTriggerTextActive: {
    color: expenseColors.accentPeach,
    fontWeight: '600',
  },
  noAccountWarningCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#171920',
    borderRadius: 14,
    padding: 12,
    gap: 10,
    borderWidth: 1,
    borderColor: 'rgba(248, 177, 149, 0.25)',
  },
  noAccountWarningTitle: {
    color: expenseColors.accentPeach,
    fontSize: 13,
    fontWeight: '600',
  },
  noAccountWarningSub: {
    color: '#8E919D',
    fontSize: 12,
    lineHeight: 16,
  },
  addAccountWarningBtn: {
    backgroundColor: expenseColors.accentPeach,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  addAccountWarningBtnText: {
    color: '#101114',
    fontSize: 12,
    fontWeight: '600',
  },

  // ── Prominent Date Card ──
  dateCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#171920',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
  },
  dateCardLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  dateIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#20232C',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateCardSub: {
    color: '#8E919D',
    fontSize: 11,
    fontWeight: '500',
  },
  dateCardMain: {
    color: '#EDEDED',
    fontSize: 14,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    marginTop: 2,
  },
  dateChangeBadge: {
    backgroundColor: '#20232C',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
  },
  dateChangeBadgeText: {
    color: expenseColors.accentPeach,
    fontSize: 12,
    fontWeight: '500',
  },

  // ── Goal Funding Card ──
  goalFundContainer: {
    backgroundColor: '#171920',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
    marginBottom: 16,
  },
  goalFundToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  goalFundToggleTitle: {
    color: '#EDEDED',
    fontSize: 14,
    fontWeight: '600',
  },
  goalFundToggleSubtitle: {
    color: '#8E919D',
    fontSize: 11,
    marginTop: 2,
    lineHeight: 15,
  },
  goalFundBody: {
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.06)',
  },
  goalFundCard: {
    backgroundColor: '#13151B',
    borderRadius: 14,
    padding: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.05)',
    marginBottom: 8,
  },
  goalFundCardActive: {
    borderColor: 'rgba(140, 217, 200, 0.3)',
    backgroundColor: 'rgba(140, 217, 200, 0.04)',
  },
  goalFundCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  goalFundLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  goalFundName: {
    color: '#FFFFFF',
    fontSize: 13,
    fontFamily: 'PlusJakartaSans-SemiBold',
  },
  goalFundBalance: {
    color: '#7E8394',
    fontSize: 11,
    marginTop: 1,
  },
  goalFundStatus: {
    fontSize: 12,
    color: '#656A7A',
    fontFamily: 'PlusJakartaSans-SemiBold',
    marginLeft: 8,
  },
  goalFundInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.05)',
  },
  goalFundInputWrapper: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1E212A',
    borderRadius: 10,
    paddingHorizontal: 10,
    height: 38,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  goalFundCurrency: {
    color: '#8E919D',
    fontSize: 13,
    fontFamily: 'PlusJakartaSans-Bold',
    marginRight: 4,
  },
  goalFundTextInput: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 14,
    fontFamily: 'PlusJakartaSans-SemiBold',
    paddingVertical: 0,
  },
  goalFundMaxChip: {
    backgroundColor: 'rgba(140, 217, 200, 0.12)',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(140, 217, 200, 0.25)',
  },
  goalFundMaxText: {
    color: '#8CD9C8',
    fontSize: 11,
    fontFamily: 'PlusJakartaSans-SemiBold',
  },
  goalFundSummaryBar: {
    backgroundColor: '#12141A',
    borderRadius: 10,
    padding: 10,
    marginTop: 6,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.04)',
  },

  // ── Split Bill Card ──
  splitBillContainer: {
    backgroundColor: '#171920',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
  },
  splitToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  splitToggleCard: {
    backgroundColor: '#171920',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
  },
  splitToggleHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  splitToggleInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  splitIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(248, 177, 149, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  splitToggleTitle: {
    color: '#EDEDED',
    fontSize: 14,
    fontWeight: '600',
  },
  splitToggleSubtitle: {
    color: '#8E919D',
    fontSize: 12,
    marginTop: 1,
  },
  splitBody: {
    marginTop: 14,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.06)',
    paddingTop: 12,
    gap: 12,
  },
  smartSplitPresetsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  smartSplitPresetChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: '#20232C',
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
  },
  smartSplitPresetText: {
    color: '#D1D5DB',
    fontSize: 11,
    fontWeight: '600',
  },
  splitHalfRow: {
    flexDirection: 'row',
    gap: 10,
  },
  splitHalfCard: {
    flex: 1,
    backgroundColor: '#20232C',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
    gap: 4,
  },
  splitHalfCardMuted: {
    flex: 1,
    backgroundColor: '#13151B',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
    justifyContent: 'space-between',
    gap: 4,
  },
  splitShareRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#20232C',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
  },
  splitShareLabel: {
    color: expenseColors.accentPeach,
    fontSize: 11,
    fontWeight: '600',
  },
  splitShareInput: {
    color: '#EDEDED',
    fontSize: 16,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    paddingVertical: 0,
  },
  splitFriendsOweLabel: {
    color: '#8E919D',
    fontSize: 11,
    fontWeight: '500',
  },
  splitFriendsOweValue: {
    color: expenseColors.accentGreen,
    fontSize: 16,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  splitFriendsHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  splitFriendsLabel: {
    color: '#8E919D',
    fontSize: 12,
    fontWeight: '500',
  },
  splitEquallyBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255, 157, 102, 0.12)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  splitEquallyText: {
    color: '#FF9D66',
    fontSize: 10,
    fontWeight: '700',
  },
  splitFriendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  splitFriendNameInput: {
    flex: 1,
    backgroundColor: '#20232C',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: '#EDEDED',
    fontSize: 13,
    fontWeight: '500',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
  },
  splitFriendAmtWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#20232C',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
    width: 100,
  },
  splitFriendAmtSym: {
    color: expenseColors.accentGreen,
    fontSize: 12,
    fontWeight: '600',
    marginRight: 4,
  },
  splitFriendAmtInput: {
    flex: 1,
    color: '#EDEDED',
    fontSize: 13,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    paddingVertical: 0,
    textAlign: 'right',
  },
  splitFriendRemoveBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(244, 139, 139, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  addFriendRowBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    backgroundColor: '#20232C',
  },
  addFriendRowBtnText: {
    color: expenseColors.accentPeach,
    fontSize: 12,
    fontWeight: '600',
  },
  splitSummaryBox: {
    flexDirection: 'row',
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
  },
  splitSummaryBalanced: {
    backgroundColor: 'rgba(169, 223, 191, 0.08)',
    borderColor: 'rgba(169, 223, 191, 0.25)',
  },
  splitSummaryUnder: {
    backgroundColor: 'rgba(244, 205, 137, 0.08)',
    borderColor: 'rgba(244, 205, 137, 0.25)',
  },
  splitSummaryOver: {
    backgroundColor: 'rgba(244, 139, 139, 0.08)',
    borderColor: 'rgba(244, 139, 139, 0.25)',
  },
  splitSummaryText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
  splitSummaryTextBalanced: {
    color: '#A9DFBF',
  },
  splitSummaryTextUnder: {
    color: '#F4CD89',
  },
  splitSummaryTextOver: {
    color: '#F48B8B',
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
  vaultBannerCard: {
    backgroundColor: '#171920',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
  },
  vaultBannerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  vaultBannerIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(140, 217, 200, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  vaultBannerEyebrow: {
    color: '#8CD9C8',
    fontSize: 11,
    fontWeight: '600',
  },
  vaultBannerTitle: {
    color: '#EDEDED',
    fontSize: 15,
    fontWeight: '600',
    marginTop: 1,
  },
  vaultBannerSubtitle: {
    color: '#8E919D',
    fontSize: 12,
    fontWeight: '400',
    marginTop: 2,
    lineHeight: 16,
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

  // ── Split Explanation Bottom Modal (Frosted Sheet) ──
  explanationOverlay: {
    flex: 1,
    backgroundColor: 'rgba(10, 11, 15, 0.85)',
    justifyContent: 'flex-end',
  },
  explanationSheet: {
    backgroundColor: '#171920',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    padding: 20,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    gap: 16,
  },
  explanationHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  explanationIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  explanationTitle: {
    color: '#EDEDED',
    fontSize: 16,
    fontWeight: '600',
  },
  explanationTagline: {
    color: '#8E919D',
    fontSize: 12,
    marginTop: 2,
  },
  explanationCloseBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#20232C',
    alignItems: 'center',
    justifyContent: 'center',
  },
  explanationCard: {
    backgroundColor: '#20232C',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
    gap: 12,
  },
  explanationText: {
    color: '#D1D5DB',
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '400',
  },
  explanationExampleBox: {
    backgroundColor: '#171920',
    borderRadius: 10,
    padding: 12,
    gap: 4,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.05)',
  },
  explanationExampleTitle: {
    color: expenseColors.accentPeach,
    fontSize: 11,
    fontWeight: '600',
  },
  explanationExampleMath: {
    color: '#EDEDED',
    fontSize: 12,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  explanationDismissBtn: {
    backgroundColor: expenseColors.accentPeach,
    paddingVertical: 13,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  explanationDismissText: {
    color: '#101114',
    fontSize: 14,
    fontWeight: '600',
  },

  // ── Date & Tags ──
  dateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#1A1D23',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  dateBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  tagScrollRow: {
    flexDirection: 'row',
    gap: 8,
  },
  tagChip: {
    backgroundColor: '#1A1D23',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
  },
  tagChipActive: {
    backgroundColor: 'rgba(255, 157, 102, 0.15)',
    borderColor: '#FF9D66',
  },
  tagChipText: {
    color: '#8E919D',
    fontSize: 11,
    fontWeight: '600',
  },
  tagChipTextActive: {
    color: '#FF9D66',
    fontWeight: '800',
  },

  // ── Subscription ──
  subscriptionCard: {
    backgroundColor: '#171920',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
  },
  subHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  subTitle: {
    color: '#EDEDED',
    fontSize: 14,
    fontWeight: '600',
  },
  subSubtitle: {
    color: '#8E919D',
    fontSize: 12,
    marginTop: 1,
  },
  subFieldsHalfRow: {
    marginTop: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.06)',
    paddingTop: 12,
    flexDirection: 'row',
    gap: 10,
  },
  subFieldCol: {
    flex: 1,
    gap: 6,
  },
  subFieldLabel: {
    color: '#8E919D',
    fontSize: 11,
    fontWeight: '500',
  },
  cycleSegment: {
    flexDirection: 'row',
    backgroundColor: '#20232C',
    borderRadius: 10,
    padding: 3,
    height: 38,
    alignItems: 'center',
  },
  cycleBtn: {
    flex: 1,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
  },
  cycleBtnActive: {
    backgroundColor: expenseColors.accentPeach,
  },
  cycleBtnText: {
    color: '#8E919D',
    fontSize: 12,
    fontWeight: '500',
  },
  cycleBtnTextActive: {
    color: '#101114',
    fontWeight: '600',
  },
  nextDateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#20232C',
    height: 38,
    paddingHorizontal: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
  },
  nextDateBtnText: {
    color: '#EDEDED',
    fontSize: 12,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },

  // ── Save Button ──
  saveBtn: {
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  saveBtnText: {
    color: '#101114',
    fontSize: 15,
    fontWeight: '600',
  },

  // ── Modals & Sheets ──
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 18,
  },
  presetModalCard: {
    width: '100%',
    backgroundColor: '#171920',
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  presetModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  presetModalTitle: {
    color: '#EDEDED',
    fontSize: 16,
    fontWeight: '600',
  },
  modalFieldLabel: {
    color: '#8E919D',
    fontSize: 12,
    fontWeight: '500',
    marginBottom: 4,
  },
  modalCatChip: {
    backgroundColor: '#20232C',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
  },
  presetModalSaveBtn: {
    backgroundColor: expenseColors.accentPeach,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 14,
  },
  presetModalSaveBtnText: {
    color: '#101114',
    fontSize: 14,
    fontWeight: '600',
  },

  pickerModalContent: {
    width: '100%',
    backgroundColor: '#171920',
    borderRadius: 20,
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  pickerModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  pickerModalTitle: {
    color: '#EDEDED',
    fontSize: 15,
    fontWeight: '600',
  },
  pickerAccountList: {
    gap: 8,
  },
  pickerAccountItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#20232C',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
  },
  pickerAccountItemCurrent: {
    borderColor: expenseColors.accentPeach,
  },
  pickerAccountItemDisabled: {
    opacity: 0.4,
  },
  pickerAccountLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  pickerIconCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pickerAccountName: {
    color: '#EDEDED',
    fontSize: 13,
    fontWeight: '600',
  },
  pickerAccountType: {
    color: '#8E919D',
    fontSize: 11,
  },
  pickerOppositeNotice: {
    color: '#8E919D',
    fontSize: 11,
  },

  // ── Multi-Goal Split Allocation Styles ──
  inlineAddGoalBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#20232C',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
  },
  inlineAddGoalBtnText: {
    color: expenseColors.accentPeach,
    fontSize: 11,
    fontWeight: '600',
  },
  emptyGoalPromptCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#171920',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
  },
  emptyGoalTitle: {
    color: '#EDEDED',
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 2,
  },
  emptyGoalSub: {
    color: '#8E919D',
    fontSize: 12,
  },
  goalAllocationsContainer: {
    gap: 8,
  },
  goalAllocCard: {
    backgroundColor: '#171920',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
  },
  goalAllocCardActive: {
    borderColor: 'rgba(169, 223, 191, 0.4)',
    backgroundColor: '#1B1F27',
  },
  goalAllocHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  goalAllocLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  goalCheckbox: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  goalCheckboxActive: {
    backgroundColor: '#A9DFBF',
    borderColor: '#A9DFBF',
  },
  goalAllocEmoji: {
    fontSize: 18,
  },
  goalAllocName: {
    color: '#EDEDED',
    fontSize: 13,
    fontWeight: '600',
  },
  goalAllocMeta: {
    color: '#8E919D',
    fontSize: 11,
    fontVariant: ['tabular-nums'],
    marginTop: 1,
  },
  goalAllocStatus: {
    color: '#656A7B',
    fontSize: 11,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
  },
  goalAllocInputSection: {
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.05)',
  },
  goalInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#20232C',
    borderRadius: 10,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
  },
  goalInputPrefix: {
    color: '#A9DFBF',
    fontSize: 14,
    fontWeight: '600',
    marginRight: 6,
  },
  goalAmountInput: {
    flex: 1,
    color: '#EDEDED',
    fontSize: 14,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    paddingVertical: 8,
  },
  goalQuickPercentRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 8,
  },
  goalQuickPercentChip: {
    flex: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderRadius: 8,
    paddingVertical: 5,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
  },
  goalQuickPercentText: {
    color: '#9CA3AF',
    fontSize: 10,
    fontWeight: '700',
  },
  inlineSheetFieldLabel: {
    color: '#8E919D',
    fontSize: 12,
    fontWeight: '500',
  },
  inlineSheetInput: {
    backgroundColor: '#20232C',
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 44,
    color: '#EDEDED',
    fontSize: 14,
    fontWeight: '500',
    fontVariant: ['tabular-nums'],
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.07)',
  },
  goalSplitSummaryRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  goalSplitSummaryTile: {
    flex: 1,
    backgroundColor: '#171920',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
    gap: 4,
  },
  goalSummaryLabel: {
    color: '#8E919D',
    fontSize: 11,
    fontWeight: '500',
  },
  goalSummaryValGreen: {
    color: '#A9DFBF',
    fontSize: 15,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  goalSummaryValWhite: {
    color: '#EDEDED',
    fontSize: 15,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
});
