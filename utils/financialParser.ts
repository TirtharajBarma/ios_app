import { TransactionType, PendingTransaction } from '@/types/expense';
import { identifyCanonicalMerchant } from '@/services/nlp/merchantCatalog';

export interface ParsedFinancialMessage {
  isFinancial: boolean;
  type?: TransactionType;
  amount?: number;
  currency?: string;
  merchant?: string;
  accountHint?: string;
  referenceId?: string;
  date?: string;
  categorySuggestion?: string;
  confidence: number; // 0 to 1
  reason?: string;
}

// Strong OTP / 2FA patterns that always disqualify a message
const STRONG_OTP_PATTERNS = [
  /\b(one[- ]time[- ]password|verification[- ]code|secret[- ]code|auth[- ]code|security[- ]code|login code)\b/i,
  /\b(is your otp|otp (?:is|for)|enter (?:this )?otp|use otp)\b/i,
  /\bvalid for \d+\s*(mins?|minutes?|secs?|seconds?)\b/i,
];

const SOFT_OTP_PATTERNS = [
  /\botp\b/i,
  /\bdo not share\b/i,
];

const PROMOTIONAL_OR_SPAM_PATTERNS = [
  /\b(pre[- ]approved|apply now|congratulations|claim your|win up to|special offer|personal loan)\b/i,
  /\b(zero interest|flat \d+% off|limited time offer|discount code)\b/i,
  /\bcredit limit (increased|enhanced|upgraded)\b/i,
  /\b(bill generated|payment is due on|minimum amount due|total amount due)\b/i,
  // "payment of Rs X due on 15th": a reminder, not a transaction
  /\bpayment\b[^.]*\bdue\b/i,
  /\bdue (?:on|by) \d/i,
  // The card issuer acknowledging a bill payment; the bank-side debit is the real transaction
  /\b(?:credit\s*card|card)\b[^.]*\bpayment\b[^.]*\b(?:received|successful|posted)\b/i,
];

// Currency regex symbols & codes
const CURRENCY_REGEX_PART = '(?:INR|Rs\\.?|₹|USD|\\$|EUR|€|GBP|£|AED|CAD|AUD|SGD)';

// Known merchant to category mappings (aligned with ExpenseCategory IDs)
const MERCHANT_CATEGORY_KEYWORDS: Record<string, string[]> = {
  cat_food: [
    'swiggy', 'zomato', 'starbucks', 'mcdonald', 'mcdonalds', 'kfc', 'burger king', 'domino', 'dominos',
    'pizza', 'cafe', 'coffee', 'restaurant', 'bakery', 'eats', 'diner', 'subway', 'barbeque',
    'blinkit', 'zepto', 'instamart', 'bigbasket', 'dmart', 'spencer', 'grocery', 'supermarket',
    'nature basket', 'reliance retail', 'freshmart', 'chaayos', 'chai point', 'blue tokai',
  ],
  cat_trans: [
    'uber', 'ola', 'rapido', 'blusmart', 'metro', 'irctc', 'fastag', 'petrol', 'fuel', 'shell', 'hpcl',
    'bpcl', 'iocl', 'indian oil', 'flight', 'indigo', 'air india', 'makemytrip', 'parking', 'railway',
  ],
  cat_shop: [
    'amazon', 'flipkart', 'myntra', 'zara', 'h&m', 'ajio', 'meesho', 'nykaa', 'apple', 'croma',
    'uniqlo', 'ikea', 'tata cliq', 'decathlon',
  ],
  cat_ent: [
    'netflix', 'spotify', 'hotstar', 'prime video', 'youtube', 'bookmyshow', 'cinema', 'pvr',
    'inox', 'playstation', 'steam',
  ],
  cat_util: [
    'electricity', 'bescom', 'water bill', 'gas bill', 'airtel', 'jio', 'vi prepaid', 'vi postpaid',
    'broadband', 'recharge', 'wifi', 'tata play',
  ],
  cat_health: [
    'pharmacy', 'hospital', 'doctor', 'medicine', 'apollo', 'pharmeasy', '1mg', 'cult.fit', 'cultfit',
  ],
  cat_fin: [
    'zerodha', 'groww', 'indmoney', 'cred', 'mutual fund', 'sip', 'insurance',
  ],
};

function formatTodayDate(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = `${now.getMonth() + 1}`.padStart(2, '0');
  const day = `${now.getDate()}`.padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hasWholeKeyword(haystack: string, keyword: string): boolean {
  if (!haystack || !keyword) return false;
  const pattern = new RegExp(`(^|[^a-z0-9])${escapeRegExp(keyword.toLowerCase())}([^a-z0-9]|$)`, 'i');
  return pattern.test(haystack);
}

/**
 * Strips common email disclaimers, security tips, and unsubscribe footers
 * so marketing/security boilerplate doesn't hijack parsing or reject real alerts.
 */
function stripEmailFooters(cleanText: string): string {
  const footerMarkers = [
    /\bplease do not reply to this (?:auto[- ]?generated )?e-?mail\b/i,
    /\bthis is an? (?:system|auto)[- ]?generated (?:e-?mail|message|alert)\b/i,
    /\bif you did not (?:authorize|initiate|make|perform) this\b/i,
    /\b(?:never|do not) share your (?:otp|pin|cvv|password|card details)\b/i,
    /\bfor any (?:queries|assistance|clarification|dispute),?\s*(?:please\s+)?(?:call|contact|write|visit)\b/i,
    /\bto unsubscribe\b/i,
    /\bterms\s*(?:and|&)\s*conditions apply\b/i,
    /\b(?:warm regards|thanks\s*(?:and|&)\s*regards)\b/i,
  ];

  let cutIdx = cleanText.length;
  for (const marker of footerMarkers) {
    const idx = cleanText.search(marker);
    if (idx >= 40 && idx < cutIdx) {
      cutIdx = idx;
    }
  }
  return cleanText.slice(0, cutIdx).trim();
}

const MONTH_MAP: Record<string, number> = {
  jan: 0, january: 0,
  feb: 1, february: 1,
  mar: 2, march: 2,
  apr: 3, april: 3,
  may: 4,
  jun: 5, june: 5,
  jul: 6, july: 6,
  aug: 7, august: 7,
  sep: 8, sept: 8, september: 8,
  oct: 9, october: 9,
  nov: 10, november: 10,
  dec: 11, december: 11,
};

function extractTransactionDate(text: string, fallbackTimestamp: number): string {
  const fallbackStr = formatTodayDate(new Date(fallbackTimestamp));
  const checkWindow = (candidate: Date): string | null => {
    if (isNaN(candidate.getTime())) return null;
    const diffDays = (candidate.getTime() - fallbackTimestamp) / (1000 * 60 * 60 * 24);
    if (diffDays <= 2 && diffDays >= -45) {
      return formatTodayDate(candidate);
    }
    return null;
  };

  // YYYY-MM-DD
  const isoMatch = text.match(/\b(20\d{2})[-/](0?[1-9]|1[0-2])[-/](0?[1-9]|[12]\d|3[01])\b/);
  if (isoMatch) {
    const res = checkWindow(new Date(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3]), 12));
    if (res) return res;
  }

  // DD-MMM-YYYY or DD MMM YY (e.g. 08-OCT-26, 26 Nov 2026)
  const dmyAlpha = text.match(/\b(0?[1-9]|[12]\d|3[01])[-\s/]([A-Za-z]{3,9})[-\s,/]+(\d{2,4})\b/);
  if (dmyAlpha) {
    const mIdx = MONTH_MAP[dmyAlpha[2].toLowerCase()];
    if (mIdx !== undefined) {
      let yr = Number(dmyAlpha[3]);
      if (yr < 100) yr += 2000;
      const res = checkWindow(new Date(yr, mIdx, Number(dmyAlpha[1]), 12));
      if (res) return res;
    }
  }

  // DD-MM-YYYY or DD/MM/YY
  const dmyNum = text.match(/\b(0?[1-9]|[12]\d|3[01])[-/](0?[1-9]|1[0-2])[-/](\d{2,4})\b/);
  if (dmyNum) {
    let yr = Number(dmyNum[3]);
    if (yr < 100) yr += 2000;
    const res = checkWindow(new Date(yr, Number(dmyNum[2]) - 1, Number(dmyNum[1]), 12));
    if (res) return res;
  }

  return fallbackStr;
}

/** Same regex, but the leading optional currency group becomes mandatory. */
function withRequiredCurrency(re: RegExp): RegExp {
  return new RegExp(re.source.replace(`(${CURRENCY_REGEX_PART})?`, `(${CURRENCY_REGEX_PART})`), re.flags);
}

function detectTransactionDirection(text: string): TransactionType | undefined {
  const isDebit = /\b(debited|spent|paid|withdrawn|purchase|deducted|charged|sent|transfer(?:red)?|txn|tranx|transaction|swiped|used|payment|auto[- ]?debit)\b/i.test(text);
  const isCredit = /\b(credited|received|deposited|refund(?:ed)?|cashback|salary|added to account|reversal|reversed)\b/i.test(text);

  if (isDebit && !isCredit) return 'expense';
  if (isCredit && !isDebit) return 'income';
  if (!isDebit && !isCredit) return undefined;

  if (/\b(?:debited\s+from|spent\s+on|spent\s+at|paid\s+to|charged\s+(?:to|on)|withdrawn\s+from)\b/i.test(text)) {
    return 'expense';
  }
  if (/\b(refund(?:ed)?|cashback|reversal|reversed|salary|credited\s+to)\b/i.test(text)) {
    return 'income';
  }
  const debitIdx = text.search(/\b(debited|spent|paid|withdrawn|transferred|swiped|charged|deducted)\b/i);
  const creditIdx = text.search(/\b(credited|received|deposited)\b/i);
  return debitIdx < 0 ? 'income' : creditIdx < 0 ? 'expense' : debitIdx < creditIdx ? 'expense' : 'income';
}

/**
 * Parses a bank email body (or a controlled test string) to identify a financial transaction.
 */
export function parseFinancialText(
  text: string,
  sender: string = '',
  receivedTimestamp: number = Date.now()
): ParsedFinancialMessage {
  if (!text || typeof text !== 'string') {
    return { isFinancial: false, confidence: 0, reason: 'Empty text' };
  }

  const rawClean = text.replace(/\s+/g, ' ').trim();
  const cleanText = stripEmailFooters(rawClean);
  const primarySegment = cleanText.slice(0, 320);

  // 1. Filter out OTP / 2FA / Authentication messages
  for (const pattern of STRONG_OTP_PATTERNS) {
    if (pattern.test(cleanText)) {
      return { isFinancial: false, confidence: 0, reason: 'OTP or security code detected' };
    }
  }

  // 2. Filter out Spam / Promotional messages (on main content, after footer stripping)
  for (const pattern of PROMOTIONAL_OR_SPAM_PATTERNS) {
    if (pattern.test(cleanText)) {
      return { isFinancial: false, confidence: 0, reason: 'Promotional or marketing text detected' };
    }
  }

  // 3. Determine Transaction Type (check opening alert segment first so footer words don't flip direction)
  const type = detectTransactionDirection(primarySegment) ?? detectTransactionDirection(cleanText);
  if (!type) {
    return { isFinancial: false, confidence: 0, reason: 'No debit/credit transaction verb found' };
  }

  // 4. Extract Amount and Currency
  let extractedAmount: number | undefined;
  let extractedCurrency = 'INR';

  const contextualAmountRegex = new RegExp(
    `(?:(?:debited|spent|paid|credited|received|refund(?:ed)?|withdrawn|purchase(?: of)?|transferred|transfer of|txn of|tranx of|transaction of|payment of|swiped for|charged(?: for)?|sent)\\s*(?:by|with|for|of|to)?\\s*)` +
    `(${CURRENCY_REGEX_PART})?\\s*([0-9]+(?:,[0-9]+)*(?:\\.[0-9]{1,2})?)`,
    'i'
  );

  const reverseContextRegex = new RegExp(
    `(${CURRENCY_REGEX_PART})?\\s*([0-9]+(?:,[0-9]+)*(?:\\.[0-9]{1,2})?)\\s*` +
    `(?:(?:is|has been|was|done)?\\s*(?:debited|spent|paid|credited|received|withdrawn|transferred|deducted|charged|sent))`,
    'i'
  );

  const fallbackAmountRegex = new RegExp(
    `(${CURRENCY_REGEX_PART})\\s*([0-9]+(?:,[0-9]+)*(?:\\.[0-9]{1,2})?)`,
    'i'
  );

  // Strip balances, limits, and cashback/reward caps before matching amounts
  const stripNonTxAmounts = (s: string) =>
    s
      .replace(
        new RegExp(
          `\\b(?:(?:avl|avail(?:able)?|total|closing|current|ledger|credit)\\s+)*(?:bal(?:ance)?|limit)\\b\\s*(?:is|of|:|-)?\\s*(?:${CURRENCY_REGEX_PART})?\\s*[0-9][0-9,]*(?:\\.[0-9]+)?(?:\\s*(?:cr|dr)\\b)?`,
          'gi'
        ),
        ' '
      )
      .replace(
        new RegExp(
          `\\b(?:cashback|save|discount|win)\\s+(?:up\\s*to|of)\\s*(?:${CURRENCY_REGEX_PART})?\\s*[0-9][0-9,]*(?:\\.[0-9]+)?`,
          'gi'
        ),
        ' '
      );

  const matchAmountIn = (segment: string) =>
    segment.match(withRequiredCurrency(contextualAmountRegex)) ||
    segment.match(withRequiredCurrency(reverseContextRegex)) ||
    segment.match(fallbackAmountRegex) ||
    segment.match(contextualAmountRegex) ||
    segment.match(reverseContextRegex);

  const primaryForAmount = stripNonTxAmounts(primarySegment);
  const fullForAmount = stripNonTxAmounts(cleanText);
  const match = matchAmountIn(primaryForAmount) || matchAmountIn(fullForAmount);

  if (match) {
    const rawCurr = match[1];
    const rawVal = match[2];

    if (rawVal) {
      const parsedVal = parseFloat(rawVal.replace(/,/g, ''));
      if (!isNaN(parsedVal) && parsedVal > 0) {
        extractedAmount = parsedVal;
      }
    }

    if (rawCurr) {
      const c = rawCurr.toUpperCase().replace(/\./g, '').trim();
      if (c === '$' || c === 'USD') extractedCurrency = 'USD';
      else if (c === '€' || c === 'EUR') extractedCurrency = 'EUR';
      else if (c === '£' || c === 'GBP') extractedCurrency = 'GBP';
      else if (c === 'AED') extractedCurrency = 'AED';
      else if (c === '₹' || c === 'RS' || c === 'INR') extractedCurrency = 'INR';
      else extractedCurrency = c;
    }
  }

  if (!extractedAmount) {
    return { isFinancial: false, confidence: 0, reason: 'Could not extract valid transaction amount' };
  }

  // Reject soft OTPs when there wasn't an explicit currency-backed transaction sentence
  const hasExplicitCurrency = Boolean(match?.[1]);
  if (!hasExplicitCurrency && SOFT_OTP_PATTERNS.some((p) => p.test(cleanText))) {
    return { isFinancial: false, confidence: 0, reason: 'OTP or security code detected' };
  }

  // 5. Extract Account / Card identifier (e.g. "a/c ending 1234", "card **5678", "A/c *4321")
  let accountHint: string | undefined;
  const accountMatch = cleanText.match(/(?:a\/c|acct|account|card)\s*(?:no\.?)?\s*(?:ending\s+with\s+|ending\s+|xx+|\*+)?([0-9]{3,4})/i);
  if (accountMatch && accountMatch[1]) {
    accountHint = `ending ${accountMatch[1]}`;
  }

  // 6. Extract Merchant / Payee
  let merchant: string | undefined;

  if (/\b(?:atm|cash\s+withdrawal)\b/i.test(cleanText)) {
    merchant = 'ATM Cash Withdrawal';
  } else {
    const merchantRegexes = [
      // Standard bank/receipt tables: "To Akhil Mallik RRN...", "Merchant Name: Amazon", "Payee: John"
      /(?:^|\s)(?:To|Payee|Merchant(?:\s+Name)?)[:\s]+([A-Za-z0-9\s&'.-]{2,35}?)(?=[.,;]|\s+(?:on|via|ref|rrn|date|upi|bal|available|at|\band\b|using|from|info|successful)|$)/i,
      // "at STARBUCKS", "spent at STARBUCKS", "purchase at STORE", "shopping at STORE"
      /(?:at|spent\s+at|purchase\s+at|shopping\s+at)\s+([A-Za-z0-9\s&'.-]{2,35}?)(?=[.,;]|\s+(?:on|via|ref|rrn|date|upi|bal|available|at|\band\b|using|from|info|successful)|$)/i,
      // "paid Rs. 10 to STARBUCKS", "sent INR 500 to RAMESH", "debited towards AKHIL", "payment of Rs 14 to STORE"
      /(?:paid|sent|transferred|debited|payment(?:\s+of)?)\s+(?:(?:INR|Rs\.?|₹|USD|\$|EUR|€|GBP|£)\s*[0-9,.]+\s+)?(?:to|towards)\s+([A-Za-z0-9\s&'.-]{2,35}?)(?=[.,;]|\s+(?:on|via|ref|rrn|date|upi|bal|available|at|\band\b|using|from|info|successful)|$)/i,
      // "paid to STARBUCKS", "sent to RAMESH", "payment to JOHN"
      /(?:paid\s+to|transfer(?:red)?\s+to|sent\s+to|payment\s+to)\s+([A-Za-z0-9\s&'.-]{2,35}?)(?=[.,;]|\s+(?:on|via|ref|rrn|date|upi|bal|available|at|\band\b|using|from|info|successful)|$)/i,
      // "to VPA swiggy@icici", "to user@upi"
      /(?:vpa|upi\s+id)\s+([A-Za-z0-9._-]+@[A-Za-z0-9]+)/i,
      // "by UPI/Swiggy" or "towards UPI/swiggy@icici" or "UPI/P2M/123/Swiggy"
      /(?:towards|by|via)\s+upi\/(?:[A-Za-z0-9_]+\/)?([A-Za-z0-9\s&'.-]{2,30})/i,
      // "to STARBUCKS"
      /\bto\s+([A-Za-z0-9\s&'.-]{2,35}?)(?=[.,;]|\s+(?:on|via|ref|rrn|date|upi|bal|available|at|\band\b|using|from|info|successful)|$)/i,
      // "info: POS 1234 STARBUCKS"
      /(?:info[:\s]+)([A-Za-z0-9\s&'.-]{2,35})/i,
    ];

    for (const regex of merchantRegexes) {
      const mMatch = primarySegment.match(regex) || cleanText.match(regex);
      if (mMatch && mMatch[1]) {
        let candidate = mMatch[1].trim();
        candidate = candidate.split(/\.\s|\s(?:avl|avail(?:able)?|bal(?:ance)?)\b/i)[0].trim().replace(/[.,;:]+$/, '');
        const upiWrapped = candidate.match(/^UPI[-/]([A-Za-z][A-Za-z &]*?)(?:[-/]\d+)?$/i);
        if (upiWrapped) candidate = upiWrapped[1].trim();
        if (new RegExp(`^${CURRENCY_REGEX_PART}\\s*[0-9]+`, 'i').test(candidate) || /^[0-9,.]+$/.test(candidate)) {
          continue;
        }
        if (/ (?:transaction|alert|statement|notification|inr|rs|ending|card|payment|debited|credited) /i.test(` ${candidate} `)) {
          continue;
        }
        if (/^(your|account|bank|branch|a\/c|card|the|my|upi|ref|ref no|vpa|avail|bal|balance|limit|pos|txn|tranx|our|us|serve|you)$/i.test(candidate)) {
          continue;
        }
        if (candidate.length >= 2) {
          const canonical = identifyCanonicalMerchant(candidate);
          merchant = canonical ? canonical.name : candidate;
          break;
        }
      }
    }

    // Fallback: match a known merchant directly in the opening alert text
    if (!merchant) {
      const canonical = identifyCanonicalMerchant(primarySegment);
      if (canonical) {
        merchant = canonical.name;
      }
    }
  }

  // 7. Auto-suggest Category (merchant first, then opening alert text with whole-word boundaries)
  let categorySuggestion: string | undefined;
  const canonicalForCat = merchant ? identifyCanonicalMerchant(merchant) : null;
  if (canonicalForCat) {
    categorySuggestion = canonicalForCat.defaultCategoryId;
  }

  if (!categorySuggestion && merchant) {
    for (const [catKey, keywords] of Object.entries(MERCHANT_CATEGORY_KEYWORDS)) {
      if (keywords.some((kw) => hasWholeKeyword(merchant!, kw))) {
        categorySuggestion = catKey;
        break;
      }
    }
  }

  if (!categorySuggestion) {
    const canonicalInBody = identifyCanonicalMerchant(primarySegment);
    if (canonicalInBody) {
      categorySuggestion = canonicalInBody.defaultCategoryId;
    }
  }

  if (!categorySuggestion) {
    for (const [catKey, keywords] of Object.entries(MERCHANT_CATEGORY_KEYWORDS)) {
      if (keywords.some((kw) => hasWholeKeyword(primarySegment, kw))) {
        categorySuggestion = catKey;
        break;
      }
    }
  }

  // 8. Extract transaction date when present in text, falling back to receipt timestamp
  const date = extractTransactionDate(primarySegment, receivedTimestamp);

  return {
    isFinancial: true,
    type,
    amount: extractedAmount,
    currency: extractedCurrency,
    merchant,
    accountHint,
    date,
    categorySuggestion,
    confidence: merchant ? 0.95 : 0.85,
  };
}

/**
 * Creates a unique deterministic hash ID to prevent duplicate transactions.
 */
export function generateTransactionHash(
  amount: number,
  type: string,
  date: string,
  accountHint?: string,
  merchant?: string
): string {
  const parts = [
    Math.round(amount * 100),
    type.toLowerCase(),
    date,
    (accountHint || '').toLowerCase().replace(/\s+/g, ''),
    (merchant || '').toLowerCase().replace(/\s+/g, '').slice(0, 10),
  ];
  return `tx_${parts.join('_')}`;
}

/**
 * Transforms parsed result into a full PendingTransaction entity.
 */
export function createPendingTransactionFromText(
  rawText: string,
  sender: string = 'Bank Email',
  source: 'sms' | 'notification' | 'manual_test' | 'email' = 'email',
  receivedAt: number = Date.now()
): PendingTransaction | null {
  const parsed = parseFinancialText(rawText, sender, receivedAt);
  if (!parsed.isFinancial || !parsed.amount || !parsed.type) {
    return null;
  }

  const id = generateTransactionHash(
    parsed.amount,
    parsed.type,
    parsed.date || formatTodayDate(),
    parsed.accountHint,
    parsed.merchant
  );

  return {
    id,
    source,
    sender: sender || 'Bank',
    rawText,
    amount: parsed.amount,
    currency: parsed.currency || 'INR',
    type: parsed.type,
    merchant: parsed.merchant,
    accountHint: parsed.accountHint,
    suggestedCategoryId: parsed.categorySuggestion,
    date: parsed.date || formatTodayDate(),
    timestamp: receivedAt,
    status: 'pending',
  };
}

/**
 * Sorts pending transactions newest-first (by transaction date descending, then timestamp descending).
 */
export function comparePendingTransactionsDesc(
  a: PendingTransaction,
  b: PendingTransaction
): number {
  const dateA = (a.date || '').slice(0, 10);
  const dateB = (b.date || '').slice(0, 10);
  if (dateA !== dateB) {
    return dateB.localeCompare(dateA);
  }
  const tsDiff = (b.timestamp || 0) - (a.timestamp || 0);
  if (tsDiff !== 0) {
    return tsDiff;
  }
  return (b.id || '').localeCompare(a.id || '');
}
