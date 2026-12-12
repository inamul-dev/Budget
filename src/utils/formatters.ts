import {
  Category,
  Currency,
  PaymentMethod,
  Transaction,
  TransactionType,
} from '../types';
import {
  buildTransactionAmounts,
  DEFAULT_USD_TO_INR_RATE,
  getTransactionDisplayAmount,
} from './currency';
import { sanitizeCsvCell, sanitizePlainText } from './sanitize';

export function formatCurrency(amount: number, currency: Currency): string {
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  if (currency === 'INR') {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    }).format(safeAmount);
  }
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safeAmount);
}

/**
 * Guards against division by zero, NaN, and Infinity whenever computing percentages.
 */
export function safePercentage(
  numerator: number,
  denominator: number,
  maxPercent?: number
): number {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator <= 0) {
    return 0;
  }
  const raw = (numerator / denominator) * 100;
  if (!Number.isFinite(raw)) return 0;
  if (typeof maxPercent === 'number') {
    return Math.min(Math.max(raw, 0), maxPercent);
  }
  return Math.max(raw, 0);
}

export function getConvertedAmount(
  transaction: Transaction,
  currency: Currency,
  usdToInrRate: number = DEFAULT_USD_TO_INR_RATE
): number {
  return getTransactionDisplayAmount(transaction, currency, usdToInrRate);
}

export function filterTransactionsByDateRange(
  transactions: Transaction[],
  startDate?: string,
  endDate?: string
): Transaction[] {
  const start = startDate && /^\d{4}-\d{2}-\d{2}$/.test(startDate) ? startDate : '';
  const end = endDate && /^\d{4}-\d{2}-\d{2}$/.test(endDate) ? endDate : '';
  return transactions.filter((t) => {
    if (start && t.date < start) return false;
    if (end && t.date > end) return false;
    return true;
  });
}

export function getTransactionSourceLabel(source: Transaction['source']): string {
  if (source === 'csv_import') return 'CSV Import';
  if (source === 'statement_import') return 'Statement Import';
  if (source === 'aa_sync') return 'Account Aggregator';
  if (source === 'recurring_auto') return 'Recurring Auto';
  return 'Manual';
}

export function exportTransactionsToCSV(
  transactions: Transaction[],
  currency: Currency,
  usdToInrRate: number = DEFAULT_USD_TO_INR_RATE,
  filePrefix = 'BudgetPal_Transactions'
) {
  const headers = [
    'Date',
    'Title',
    'Category',
    'Type',
    'Payment Method',
    `Formatted Amount (${currency})`,
    `Display Amount (${currency})`,
    'Original Amount',
    'Original Currency',
    'Source',
    'Notes',
  ];

  const rows = transactions.map((t) => {
    const displayAmt = getConvertedAmount(t, currency, usdToInrRate);
    const origAmt = t.originalAmount ?? displayAmt;
    const origCurr = t.originalCurrency ?? currency;
    return [
      sanitizeCsvCell(t.date),
      `"${sanitizeCsvCell(t.title || '').replace(/"/g, '""')}"`,
      `"${sanitizeCsvCell(t.category)}"`,
      t.type.toUpperCase(),
      `"${sanitizeCsvCell(t.paymentMethod || 'UPI')}"`,
      `"${sanitizeCsvCell(formatCurrency(displayAmt, currency)).replace(/"/g, '""')}"`,
      displayAmt.toFixed(currency === 'INR' ? 0 : 2),
      origAmt.toFixed(origCurr === 'INR' ? 0 : 2),
      origCurr,
      sanitizeCsvCell(getTransactionSourceLabel(t.source)),
      `"${sanitizeCsvCell(t.notes || '').replace(/"/g, '""')}"`,
    ];
  });

  const csvContent = [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `${filePrefix}_${new Date().toISOString().split('T')[0]}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export async function exportTransactionsToExcel(
  transactions: Transaction[],
  currency: Currency,
  usdToInrRate: number = DEFAULT_USD_TO_INR_RATE,
  filePrefix = 'BudgetPal_Report'
): Promise<void> {
  const XLSX = await import('xlsx');
  const rows = transactions.map((t) => {
    const displayAmt = getConvertedAmount(t, currency, usdToInrRate);
    const origAmt = t.originalAmount ?? displayAmt;
    const origCurr = t.originalCurrency ?? currency;
    return {
      Date: t.date,
      Title: sanitizeCsvCell(t.title || ''),
      Category: t.category,
      Type: t.type.toUpperCase(),
      'Payment Method': t.paymentMethod || 'UPI',
      [`Formatted (${currency})`]: formatCurrency(displayAmt, currency),
      [`Amount (${currency})`]: Number(displayAmt.toFixed(currency === 'INR' ? 0 : 2)),
      'Original Amount': Number(origAmt.toFixed(origCurr === 'INR' ? 0 : 2)),
      'Original Currency': origCurr,
      Source: getTransactionSourceLabel(t.source),
      Notes: sanitizeCsvCell(t.notes || ''),
    };
  });

  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Transactions');
  XLSX.writeFile(workbook, `${filePrefix}_${new Date().toISOString().split('T')[0]}.xlsx`);
}

function splitDelimitedLine(line: string, delimiter = ','): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export function normalizeDate(rawDate: string): string | null {
  const cleaned = rawDate.trim();
  if (!cleaned) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(cleaned)) {
    return cleaned;
  }
  // Support DD/MM/YYYY or DD-MM-YYYY
  const dmy = cleaned.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (dmy) {
    const first = parseInt(dmy[1], 10);
    const second = parseInt(dmy[2], 10);
    let year = parseInt(dmy[3], 10);
    if (year < 100) year += 2000;
    const day = first > 12 ? first : second > 12 ? second : first;
    const month = first > 12 ? second : second > 12 ? first : second;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }
  const parsed = new Date(cleaned);
  if (!isNaN(parsed.getTime())) {
    return parsed.toISOString().split('T')[0];
  }
  return null;
}

export function inferPaymentMethodFromText(text: string): PaymentMethod {
  const lowered = (text || '').toLowerCase();
  if (/(auto-debit|autodebit|nach|mandate|ecs|standing instruction)/.test(lowered)) {
    return 'Auto-Debit';
  }
  if (/(credit card|cc\b|visa|mastercard|amex|rupay credit)/.test(lowered)) {
    return 'Credit Card';
  }
  if (/(debit card|atm|pos\b)/.test(lowered)) {
    return 'Debit Card';
  }
  if (/(net banking|netbanking|imps|neft|rtgs)/.test(lowered)) {
    return 'Net Banking';
  }
  if (/(bank transfer|wire|payroll|salary credit|direct deposit)/.test(lowered)) {
    return 'Bank Transfer';
  }
  if (/(cash|petty cash)/.test(lowered)) {
    return 'Cash';
  }
  if (/(upi|gpay|google pay|phonepe|paytm|bhim|vpa|@ok|@ybl|@ibl)/.test(lowered)) {
    return 'UPI';
  }
  return 'UPI';
}

export function inferCategoryFromText(
  text: string,
  type: TransactionType,
  availableCategories?: Category[]
): Category {
  const lowered = text.toLowerCase().trim();

  if (type === 'income') {
    if (availableCategories) {
      const exactInc = availableCategories.find((c) => c.toLowerCase() === lowered);
      if (exactInc) return exactInc;
    }
    if (/(freelance|consult|contract|client|retainer|invoice|gig)/.test(lowered)) {
      return 'Freelance';
    }
    if (/(interest|dividend|fd\b|fixed deposit|savings interest|coupon|yield)/.test(lowered)) {
      return 'Interest';
    }
    if (/(salary|payroll|paycheck|stipend|wages|bonus)/.test(lowered)) {
      return 'Salary';
    }
    if (/(refund|cashback|gift|reimbursement|other income)/.test(lowered)) {
      return 'Other Income';
    }
    return 'Salary';
  }

  if (type === 'transfer') {
    return 'Other';
  }

  if (availableCategories) {
    const exact = availableCategories.find((c) => c.toLowerCase() === lowered);
    if (exact) return exact;
  }

  if (/(grocery|groceries|bigbasket|blinkit|zepto|instamart|dmart|supermarket|kirana|milk|vegetables|fruits|bakery)/.test(lowered)) {
    return 'Groceries';
  }
  if (/(emi\b|loan|mortgage|bajaj|car loan|home loan|personal loan|installment|credit repayment)/.test(lowered)) {
    return 'EMI & Loans';
  }
  if (/(insurance|lic\b|policy|term plan|health cover|mediclaim|premium)/.test(lowered)) {
    return 'Insurance';
  }
  if (/(sip\b|mutual fund|zerodha|groww|upstox|kuvera|ppf|nps|elss|nifty|index fund|invest)/.test(lowered)) {
    return 'SIP & Investments';
  }
  if (/(subscription|subscriptions|netflix|spotify|prime|hotstar|youtube|icloud|chatgpt|membership|saas)/.test(lowered)) {
    return 'Subscriptions';
  }
  if (/(rent\b|landlord|society|maintenance|lease|apartment|pg\b|hostel)/.test(lowered)) {
    return 'Rent';
  }
  if (/(upi transfer|gpay|phonepe|paytm|bhim|p2p|sent to|friend)/.test(lowered)) {
    return 'UPI Transfers';
  }
  if (/(food|dining|swiggy|zomato|starbucks|cafe|coffee|restaurant|lunch|dinner|breakfast|pizza|burger)/.test(lowered)) {
    return 'Food & Dining';
  }
  if (/(amazon|flipkart|myntra|ajio|nykaa|shopping|store|mart|mall|clothes|apparel|electronics|shoes)/.test(lowered)) {
    return 'Shopping';
  }
  if (/(uber|ola|rapido|metro|petrol|fuel|diesel|flight|train|irctc|cab|taxi|parking|toll|transport)/.test(lowered)) {
    return 'Transportation';
  }
  if (/(pharmacy|apollo|1mg|pharmeasy|clinic|hospital|doctor|med|health|gym|fitness|dental)/.test(lowered)) {
    return 'Health & Medical';
  }
  if (/(coursera|udemy|tuition|school|college|book|exam|course|edu)/.test(lowered)) {
    return 'Education';
  }
  if (/(electricity|water|gas|airtel|jio|wifi|broadband|mobile|recharge|bill|utility|internet|bescom|tata power)/.test(lowered)) {
    return 'Bills & Utilities';
  }
  return 'Other';
}

export interface CsvColumnMapping {
  dateCol: number; // -1 if none
  titleCol: number;
  amountCol: number;
  debitCol: number;
  creditCol: number;
  typeCol: number;
  categoryCol: number;
  paymentMethodCol: number;
  notesCol: number;
  currencyCol: number;
}

export interface CsvInspectionResult {
  delimiter: string;
  headers: string[];
  rawRows: string[][];
  suggestedMapping: CsvColumnMapping;
}

export function inspectCSVColumns(csvText: string): CsvInspectionResult {
  const stripped = csvText.replace(/^\uFEFF/, '');
  const lines = stripped
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    return {
      delimiter: ',',
      headers: [],
      rawRows: [],
      suggestedMapping: {
        dateCol: -1,
        titleCol: -1,
        amountCol: -1,
        debitCol: -1,
        creditCol: -1,
        typeCol: -1,
        categoryCol: -1,
        paymentMethodCol: -1,
        notesCol: -1,
        currencyCol: -1,
      },
    };
  }

  const delimiter = lines[0].includes('\t') && !lines[0].includes(',') ? '\t' : ',';
  const headers = splitDelimitedLine(lines[0], delimiter);
  const lowerHeaders = headers.map((h) => h.toLowerCase());
  const rawRows = lines.slice(1).map((line) => splitDelimitedLine(line, delimiter));

  const findCol = (predicate: (h: string) => boolean) => lowerHeaders.findIndex(predicate);

  const suggestedMapping: CsvColumnMapping = {
    dateCol: findCol((h) => h.includes('date') || h === 'dt'),
    titleCol: findCol(
      (h) =>
        h.includes('title') ||
        h.includes('description') ||
        h.includes('merchant') ||
        h.includes('narration') ||
        h.includes('particular') ||
        h.includes('name') ||
        h.includes('payee')
    ),
    amountCol: findCol(
      (h) =>
        h.includes('original amount') ||
        h.includes('display amount') ||
        h.startsWith('amount') ||
        h === 'amt' ||
        h === 'inr' ||
        h === 'usd'
    ),
    debitCol: findCol((h) => h.includes('debit') || h.includes('withdrawal') || h === 'dr'),
    creditCol: findCol((h) => h.includes('credit') || h.includes('deposit') || h === 'cr'),
    typeCol: findCol((h) => h.includes('type') || h === 'dr/cr'),
    categoryCol: findCol((h) => h.includes('category') || h === 'cat'),
    paymentMethodCol: findCol(
      (h) => h.includes('payment') || h.includes('method') || h.includes('mode') || h.includes('channel')
    ),
    notesCol: findCol((h) => h.includes('note') || h.includes('remark') || h.includes('memo')),
    currencyCol: findCol((h) => h.includes('currency') || h === 'curr'),
  };

  // Fallback heuristics if headers aren't named explicitly
  if (suggestedMapping.dateCol === -1 && headers.length >= 1) suggestedMapping.dateCol = 0;
  if (suggestedMapping.titleCol === -1 && headers.length >= 2) suggestedMapping.titleCol = 1;
  if (
    suggestedMapping.amountCol === -1 &&
    suggestedMapping.debitCol === -1 &&
    suggestedMapping.creditCol === -1 &&
    headers.length >= 3
  ) {
    suggestedMapping.amountCol = 2;
  }

  return { delimiter, headers, rawRows, suggestedMapping };
}

export function parseCSVWithMapping(params: {
  rawRows: string[][];
  mapping: CsvColumnMapping;
  defaultCurrency: Currency;
  usdToInrRate?: number;
  availableCategories?: Category[];
}): Array<Omit<Transaction, 'id'>> {
  const {
    rawRows,
    mapping,
    defaultCurrency,
    usdToInrRate = DEFAULT_USD_TO_INR_RATE,
    availableCategories,
  } = params;

  const parseNum = (val?: string) => {
    if (!val) return NaN;
    const cleaned = val.replace(/[^0-9.-]/g, '');
    return parseFloat(cleaned);
  };

  const imported: Array<Omit<Transaction, 'id'>> = [];

  for (const cols of rawRows) {
    const rawDate = mapping.dateCol >= 0 ? cols[mapping.dateCol] : '';
    const date = normalizeDate(rawDate || '') || new Date().toISOString().split('T')[0];

    const rawTitle = mapping.titleCol >= 0 ? cols[mapping.titleCol] : '';
    const title = sanitizePlainText(rawTitle || '', 120);
    if (!title) continue;

    const debitVal = mapping.debitCol >= 0 ? parseNum(cols[mapping.debitCol]) : NaN;
    const creditVal = mapping.creditCol >= 0 ? parseNum(cols[mapping.creditCol]) : NaN;
    const rawType = (mapping.typeCol >= 0 ? cols[mapping.typeCol] : '').toLowerCase();

    let type: TransactionType = 'expense';
    if (rawType.includes('trans')) {
      type = 'transfer';
    } else if (
      rawType.includes('inc') ||
      rawType.includes('credit') ||
      rawType === 'cr' ||
      (Number.isFinite(creditVal) && creditVal > 0 && !(Number.isFinite(debitVal) && debitVal > 0))
    ) {
      type = 'income';
    }

    const rawCurrCell =
      mapping.currencyCol >= 0 ? (cols[mapping.currencyCol] || '').trim().toUpperCase() : '';
    const rawAmtCell = mapping.amountCol >= 0 ? cols[mapping.amountCol] || '' : '';

    const inferredCurr: Currency =
      rawCurrCell === 'USD'
        ? 'USD'
        : rawCurrCell === 'INR'
        ? 'INR'
        : rawAmtCell.includes('$')
        ? 'USD'
        : rawAmtCell.includes('₹')
        ? 'INR'
        : defaultCurrency;

    const genericVal =
      Number.isFinite(debitVal) && debitVal > 0
        ? debitVal
        : Number.isFinite(creditVal) && creditVal > 0
        ? creditVal
        : mapping.amountCol >= 0
        ? parseNum(rawAmtCell)
        : NaN;

    const absVal = Number.isFinite(genericVal) ? Math.abs(genericVal) : 0;
    if (absVal <= 0) continue;

    // Also infer income if amount was negative/positive convention isn't needed (positive amounts parsed cleanly)
    const currencyFields = buildTransactionAmounts(absVal, inferredCurr, usdToInrRate);

    const rawCat = mapping.categoryCol >= 0 ? cols[mapping.categoryCol] : '';
    const category = inferCategoryFromText(
      rawCat && rawCat.trim().length > 0 ? rawCat : title,
      type,
      availableCategories
    );

    const rawPm =
      mapping.paymentMethodCol >= 0 ? cols[mapping.paymentMethodCol] : '';
    const paymentMethod = inferPaymentMethodFromText(rawPm || title);

    const safeNotes =
      mapping.notesCol >= 0 && cols[mapping.notesCol]
        ? sanitizePlainText(cols[mapping.notesCol], 200) || undefined
        : undefined;

    imported.push({
      title,
      ...currencyFields,
      category,
      type,
      date,
      source: 'csv_import',
      paymentMethod,
      notes: safeNotes,
    });
  }

  return imported;
}

export function parseTransactionsCSV(
  csvText: string,
  defaultCurrency: Currency,
  usdToInrRate: number = DEFAULT_USD_TO_INR_RATE,
  availableCategories?: Category[]
): Array<Omit<Transaction, 'id'>> {
  const inspection = inspectCSVColumns(csvText);
  if (inspection.rawRows.length === 0) return [];
  return parseCSVWithMapping({
    rawRows: inspection.rawRows,
    mapping: inspection.suggestedMapping,
    defaultCurrency,
    usdToInrRate,
    availableCategories,
  });
}

/**
 * Checks whether an incoming imported transaction matches an existing transaction
 * on date, type, normalized title, and amount (preserving multi-currency accuracy).
 */
export function isDuplicateTransaction(
  candidate: Omit<Transaction, 'id'>,
  existingTransactions: Transaction[]
): boolean {
  const candTitle = candidate.title.trim().toLowerCase();
  const candOrigAmt = candidate.originalAmount ?? candidate.amount;
  const candOrigCurr = candidate.originalCurrency || 'INR';

  return existingTransactions.some((existing) => {
    if (existing.date !== candidate.date) return false;
    if (existing.type !== candidate.type) return false;

    const exTitle = existing.title.trim().toLowerCase();
    const titlesMatch =
      exTitle === candTitle ||
      (candTitle.length >= 5 && exTitle.includes(candTitle)) ||
      (exTitle.length >= 5 && candTitle.includes(exTitle));
    if (!titlesMatch) return false;

    const exAmt =
      candOrigCurr === 'USD' ? existing.amountUSD : existing.amountINR;
    return Math.abs(exAmt - candOrigAmt) < 0.5;
  });
}

/**
 * Deterministically parses pasted bank/credit-card/UPI statement text or TSV/CSV rows
 * into real transactions without relying on any simulated bank feeds.
 */
export function parseBankStatementText(
  rawText: string,
  defaultCurrency: Currency,
  usdToInrRate: number = DEFAULT_USD_TO_INR_RATE,
  availableCategories?: Category[]
): Array<Omit<Transaction, 'id'>> {
  const cleaned = rawText.trim();
  if (!cleaned) return [];

  const lines = cleaned
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (
    lines.length >= 2 &&
    /date/i.test(lines[0]) &&
    /(amount|debit|credit|title|description|narration)/i.test(lines[0])
  ) {
    return parseTransactionsCSV(
      cleaned,
      defaultCurrency,
      usdToInrRate,
      availableCategories
    ).map((tx) => ({
      ...tx,
      source: 'statement_import' as const,
    }));
  }

  const today = new Date().toISOString().split('T')[0];
  const parsed: Array<Omit<Transaction, 'id'>> = [];

  for (const line of lines.slice(0, 200)) {
    const lower = line.toLowerCase();

    const isoMatch = line.match(/\b(\d{4}-\d{2}-\d{2})\b/);
    const dmyMatch = line.match(/\b(\d{1,2}[/-]\d{1,2}[/-]\d{2,4})\b/);
    const date =
      (isoMatch && normalizeDate(isoMatch[1])) ||
      (dmyMatch && normalizeDate(dmyMatch[1])) ||
      today;

    let rowCurrency: Currency = defaultCurrency;
    let amountNum = NaN;

    const prefixedAmt = line.match(/(₹|rs\.?|inr|\$|usd)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i);
    if (prefixedAmt) {
      const sym = prefixedAmt[1].toLowerCase();
      rowCurrency = sym === '$' || sym === 'usd' ? 'USD' : 'INR';
      amountNum = parseFloat(prefixedAmt[2].replace(/,/g, ''));
    } else {
      const bareMatches = [
        ...line.matchAll(/(?:^|\s)([0-9][0-9,]*(?:\.[0-9]{1,2})?)(?=\s*(?:cr|dr|$|\s))/gi),
      ];
      if (bareMatches.length > 0) {
        const last = bareMatches[bareMatches.length - 1][1];
        amountNum = parseFloat(last.replace(/,/g, ''));
      }
    }

    if (!Number.isFinite(amountNum) || amountNum <= 0) continue;

    let type: TransactionType = 'expense';
    if (/\b(transfer|self transfer|neft to self|wallet topup|moved to)\b/i.test(lower)) {
      type = 'transfer';
    } else if (
      /\b(credited|received|salary|payroll|dividend|refund|deposit|income|cr)\b/i.test(lower)
    ) {
      type = 'income';
    }

    let rawTitle = line
      .replace(/\b\d{4}-\d{2}-\d{2}\b/g, ' ')
      .replace(/\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b/g, ' ')
      .replace(/(₹|rs\.?|inr|\$|usd)\s*[0-9][0-9,]*(?:\.[0-9]{1,2})?/gi, ' ')
      .replace(/\b(cr|dr|debited|credited|spent|paid|via|from|to|a\/c|acct|xx\d+)\b/gi, ' ')
      .replace(/[|,;\t]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    if (!rawTitle || rawTitle.length < 2) {
      rawTitle =
        type === 'income'
          ? 'Statement Credit'
          : type === 'transfer'
          ? 'Account Transfer'
          : 'Statement Entry';
    }

    const title = sanitizePlainText(rawTitle, 120);
    const category = inferCategoryFromText(line, type, availableCategories);
    const paymentMethod = inferPaymentMethodFromText(line);
    const amounts = buildTransactionAmounts(amountNum, rowCurrency, usdToInrRate);

    parsed.push({
      title,
      ...amounts,
      category,
      type,
      date,
      source: 'statement_import',
      paymentMethod,
      notes: sanitizePlainText(line, 200),
    });
  }

  return parsed;
}
