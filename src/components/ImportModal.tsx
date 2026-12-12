import React, { useMemo, useRef, useState } from 'react';
import {
  X,
  Upload,
  FileSpreadsheet,
  FileText,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  ArrowLeftRight,
  Columns,
} from 'lucide-react';
import { CategoryLimit, Currency, Transaction } from '../types';
import {
  CsvColumnMapping,
  formatCurrency,
  getConvertedAmount,
  inspectCSVColumns,
  isDuplicateTransaction,
  parseBankStatementText,
  parseCSVWithMapping,
} from '../utils/formatters';

interface ImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  currency: Currency;
  usdToInrRate: number;
  existingTransactions?: Transaction[];
  categoryLimits?: CategoryLimit[];
  onImportTransactions: (transactions: Array<Omit<Transaction, 'id'>>) => void;
}

interface ParsedPreviewRow {
  tx: Omit<Transaction, 'id'>;
  isDuplicate: boolean;
}

const EMPTY_MAPPING: CsvColumnMapping = {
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
};

export const ImportModal: React.FC<ImportModalProps> = ({
  isOpen,
  onClose,
  currency,
  usdToInrRate,
  existingTransactions = [],
  categoryLimits = [],
  onImportTransactions,
}) => {
  const [mode, setMode] = useState<'csv' | 'statement'>('csv');
  const [statementText, setStatementText] = useState('');
  const [csvHeaders, setCsvHeaders] = useState<string[]>([]);
  const [csvRawRows, setCsvRawRows] = useState<string[][]>([]);
  const [columnMapping, setColumnMapping] = useState<CsvColumnMapping>(EMPTY_MAPPING);
  const [parsedRows, setParsedRows] = useState<ParsedPreviewRow[]>([]);
  const [selectedIndices, setSelectedIndices] = useState<Set<number>>(new Set());
  const [fileName, setFileName] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const availableCategories = useMemo(
    () => categoryLimits.map((c) => c.category),
    [categoryLimits]
  );

  const selectedCount = selectedIndices.size;
  const duplicateCount = useMemo(
    () => parsedRows.filter((r) => r.isDuplicate).length,
    [parsedRows]
  );

  const totalPreviewAmount = useMemo(() => {
    let sum = 0;
    parsedRows.forEach((row, idx) => {
      if (!selectedIndices.has(idx)) return;
      sum += getConvertedAmount(
        { ...row.tx, id: `preview-${idx}` },
        currency,
        usdToInrRate
      );
    });
    return sum;
  }, [parsedRows, selectedIndices, currency, usdToInrRate]);

  if (!isOpen) return null;

  const applyParsedRows = (rows: Array<Omit<Transaction, 'id'>>, sourceName?: string) => {
    setErrorMsg('');
    setSuccessMsg('');
    if (rows.length === 0) {
      setParsedRows([]);
      setSelectedIndices(new Set());
      setErrorMsg(
        mode === 'csv'
          ? 'No valid transaction rows matched that column mapping. Adjust Date, Title, or Amount columns above.'
          : 'Could not detect transactions in that text. Include a merchant name and amount (for example: "2026-11-12 Swiggy Dinner ₹680 debited").'
      );
      return;
    }

    const withDupStatus: ParsedPreviewRow[] = rows.map((tx) => ({
      tx,
      isDuplicate: isDuplicateTransaction(tx, existingTransactions),
    }));

    setParsedRows(withDupStatus);
    // Select non-duplicate entries by default so duplicates are safely skipped unless explicitly checked
    const nonDuplicateIndices = new Set<number>();
    withDupStatus.forEach((item, idx) => {
      if (!item.isDuplicate) nonDuplicateIndices.add(idx);
    });
    setSelectedIndices(nonDuplicateIndices);
    if (sourceName) setFileName(sourceName);
  };

  const reparseCsvWithMapping = (
    rawRows: string[][],
    nextMapping: CsvColumnMapping,
    sourceName?: string
  ) => {
    const parsed = parseCSVWithMapping({
      rawRows,
      mapping: nextMapping,
      defaultCurrency: currency,
      usdToInrRate,
      availableCategories,
    });
    applyParsedRows(parsed, sourceName);
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      if (file.name.toLowerCase().endsWith('.txt')) {
        setCsvHeaders([]);
        setCsvRawRows([]);
        const rows = parseBankStatementText(text, currency, usdToInrRate, availableCategories);
        applyParsedRows(rows, file.name);
      } else {
        const inspection = inspectCSVColumns(text);
        if (inspection.headers.length >= 2 && inspection.rawRows.length > 0) {
          setCsvHeaders(inspection.headers);
          setCsvRawRows(inspection.rawRows);
          setColumnMapping(inspection.suggestedMapping);
          const mappedRows = parseCSVWithMapping({
            rawRows: inspection.rawRows,
            mapping: inspection.suggestedMapping,
            defaultCurrency: currency,
            usdToInrRate,
            availableCategories,
          });
          if (mappedRows.length > 0) {
            applyParsedRows(mappedRows, file.name);
          } else {
            const fallbackRows = parseBankStatementText(
              text,
              currency,
              usdToInrRate,
              availableCategories
            );
            if (fallbackRows.length > 0) {
              setCsvHeaders([]);
              setCsvRawRows([]);
            }
            applyParsedRows(fallbackRows, file.name);
          }
        } else {
          setCsvHeaders([]);
          setCsvRawRows([]);
          const fallbackRows = parseBankStatementText(
            text,
            currency,
            usdToInrRate,
            availableCategories
          );
          applyParsedRows(fallbackRows, file.name);
        }
      }
    } catch {
      setErrorMsg('Unable to read the selected file.');
    }
  };

  const handleMappingChange = (field: keyof CsvColumnMapping, colIdx: number) => {
    const nextMapping: CsvColumnMapping = {
      ...columnMapping,
      [field]: colIdx,
    };
    setColumnMapping(nextMapping);
    if (csvRawRows.length > 0) {
      reparseCsvWithMapping(csvRawRows, nextMapping);
    }
  };

  const handleParseStatement = () => {
    setCsvHeaders([]);
    setCsvRawRows([]);
    const rows = parseBankStatementText(
      statementText,
      currency,
      usdToInrRate,
      availableCategories
    );
    applyParsedRows(rows, 'Pasted statement');
  };

  const toggleRow = (idx: number) => {
    setSelectedIndices((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const handleConfirmImport = () => {
    const chosen = parsedRows
      .filter((_, idx) => selectedIndices.has(idx))
      .map((r) => r.tx);
    if (chosen.length === 0) return;
    onImportTransactions(chosen);
    setSuccessMsg(
      `Imported ${chosen.length} transaction${chosen.length === 1 ? '' : 's'} into your ledger.`
    );
    setParsedRows([]);
    setSelectedIndices(new Set());
    setCsvHeaders([]);
    setCsvRawRows([]);
    setStatementText('');
    setFileName('');
  };

  const mappingFields: Array<{
    key: keyof CsvColumnMapping;
    id: string;
    label: string;
  }> = [
    { key: 'dateCol', id: 'map-col-date', label: 'Date' },
    { key: 'titleCol', id: 'map-col-title', label: 'Title / Description' },
    { key: 'amountCol', id: 'map-col-amount', label: 'Amount' },
    { key: 'typeCol', id: 'map-col-type', label: 'Type (Inc/Exp)' },
    { key: 'categoryCol', id: 'map-col-category', label: 'Category' },
    { key: 'paymentMethodCol', id: 'map-col-payment-method', label: 'Payment Method' },
    { key: 'debitCol', id: 'map-col-debit', label: 'Debit (Optional)' },
    { key: 'creditCol', id: 'map-col-credit', label: 'Credit (Optional)' },
    { key: 'currencyCol', id: 'map-col-currency', label: 'Currency (Optional)' },
    { key: 'notesCol', id: 'map-col-notes', label: 'Notes (Optional)' },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-modal-title"
    >
      <div
        id="import-modal-content"
        className="w-full max-w-3xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh] my-auto"
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 bg-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-700 text-white flex items-center justify-center shrink-0">
              <Upload className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 id="import-modal-title" className="font-bold text-base font-outfit">
                CSV &amp; Statement Import
              </h2>
              <p className="text-xs text-slate-200">
                Upload CSV files with interactive column mapping or paste UPI/bank lines locally.
              </p>
            </div>
          </div>
          <button
            id="btn-close-import-modal"
            type="button"
            onClick={onClose}
            aria-label="Close import modal"
            className="btn-soft p-2 rounded-xl hover:bg-white/10 text-slate-200 hover:text-white transition cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Mode Switcher */}
        <div className="px-4 sm:px-6 pt-4 pb-2 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center gap-2 shrink-0">
          <button
            id="tab-import-csv"
            type="button"
            onClick={() => {
              setMode('csv');
              setErrorMsg('');
              setSuccessMsg('');
            }}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
              mode === 'csv'
                ? 'bg-emerald-700 text-white shadow-xs'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
            <span>CSV File Upload</span>
          </button>

          <button
            id="tab-import-statement"
            type="button"
            onClick={() => {
              setMode('statement');
              setErrorMsg('');
              setSuccessMsg('');
            }}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
              mode === 'statement'
                ? 'bg-emerald-700 text-white shadow-xs'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <FileText className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Paste Statement Text</span>
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-4 flex-1">
          {successMsg && (
            <div
              id="import-success-banner"
              role="status"
              className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold flex items-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {errorMsg && (
            <div
              id="import-error-banner"
              role="alert"
              className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {mode === 'csv' ? (
            <div className="space-y-4">
              <div className="p-5 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 text-center space-y-3">
                <input
                  ref={fileInputRef}
                  id="input-import-csv-file"
                  type="file"
                  accept=".csv,.tsv,.txt,text/csv,text/plain"
                  className="sr-only"
                  onChange={handleFileSelected}
                />
                <div className="w-11 h-11 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
                  <FileSpreadsheet className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Choose a CSV or TSV statement file
                  </h3>
                  <p className="text-xs text-slate-600 mt-1">
                    Map any CSV columns to Date, Title, Amount, Type, Category, and Payment Method in {currency}.
                  </p>
                </div>
                <button
                  id="btn-choose-csv-file"
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="btn-cta px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Select CSV or Statement File</span>
                </button>
                {fileName && (
                  <p className="text-xs font-medium text-slate-700">
                    Loaded: <b>{fileName}</b> ({csvRawRows.length > 0 ? `${csvRawRows.length} rows` : `${parsedRows.length} rows`})
                  </p>
                )}
              </div>

              {/* Interactive CSV Column Mapping Panel */}
              {csvHeaders.length > 0 && csvRawRows.length > 0 && (
                <div
                  id="csv-column-mapping-panel"
                  className="p-4 rounded-2xl border border-slate-200 bg-slate-50 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                      <Columns className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                      <span>Map CSV Columns</span>
                    </div>
                    <span className="text-[11px] text-slate-600">
                      Adjust any column to update the preview below
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
                    {mappingFields.map((field) => (
                      <div key={field.key}>
                        <label
                          htmlFor={field.id}
                          className="block text-[10px] font-bold text-slate-700 uppercase tracking-wide mb-1 truncate"
                        >
                          {field.label}
                        </label>
                        <select
                          id={field.id}
                          value={columnMapping[field.key]}
                          onChange={(e) =>
                            handleMappingChange(field.key, Number(e.target.value))
                          }
                          className="w-full px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-800 font-medium focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                        >
                          <option value={-1}>— Not mapped —</option>
                          {csvHeaders.map((header, idx) => (
                            <option key={`${header}-${idx}`} value={idx}>
                              {header || `Column ${idx + 1}`}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              <label
                htmlFor="textarea-statement-paste"
                className="text-xs font-bold text-slate-800 block"
              >
                Paste bank statement rows, credit card lines, or UPI SMS entries
              </label>
              <textarea
                id="textarea-statement-paste"
                rows={5}
                value={statementText}
                onChange={(e) => setStatementText(e.target.value)}
                placeholder={`2026-11-12 | Supermarket Groceries | Debit | ₹1,250\n2026-11-14 | Freelance Deposit | Credit | ₹15,000`}
                className="w-full p-3 bg-slate-50 border border-slate-300 rounded-xl text-xs font-mono text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-600"
              />
              <div className="flex justify-end">
                <button
                  id="btn-parse-statement-text"
                  type="button"
                  onClick={handleParseStatement}
                  disabled={!statementText.trim()}
                  className="btn-cta px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-600 text-white text-xs font-bold cursor-pointer"
                >
                  Preview Parsed Transactions
                </button>
              </div>
            </div>
          )}

          {/* Duplicate Detection Notice */}
          {duplicateCount > 0 && (
            <div
              id="import-duplicate-banner"
              className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs font-medium flex items-center gap-2"
            >
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                <b>{duplicateCount}</b> duplicate transaction{duplicateCount === 1 ? '' : 's'} matched existing ledger entries and {duplicateCount === 1 ? 'was' : 'were'} unchecked by default.
              </span>
            </div>
          )}

          {/* Parsed Preview List */}
          {parsedRows.length > 0 && (
            <div className="space-y-2.5 pt-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-slate-900">
                  Preview ({selectedCount} of {parsedRows.length} selected)
                </span>
                <span className="font-semibold text-slate-600 font-mono-numbers">
                  Total volume: {formatCurrency(totalPreviewAmount, currency)}
                </span>
              </div>

              <div
                id="import-preview-list"
                className="border border-slate-200 rounded-2xl divide-y divide-slate-100 max-h-60 overflow-y-auto"
              >
                {parsedRows.map(({ tx, isDuplicate }, idx) => {
                  const checked = selectedIndices.has(idx);
                  const dispAmt = getConvertedAmount(
                    { ...tx, id: `row-${idx}` },
                    currency,
                    usdToInrRate
                  );
                  return (
                    <label
                      key={idx}
                      data-duplicate={isDuplicate ? 'true' : 'false'}
                      className={`flex items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-slate-50 cursor-pointer text-xs ${
                        isDuplicate ? 'bg-amber-50/40' : ''
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleRow(idx)}
                          className="rounded border-slate-300 text-emerald-700 focus:ring-emerald-600"
                        />
                        <div className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 bg-slate-100">
                          {tx.type === 'income' ? (
                            <ArrowUpRight className="w-3.5 h-3.5 text-emerald-600" />
                          ) : tx.type === 'transfer' ? (
                            <ArrowLeftRight className="w-3.5 h-3.5 text-blue-600" />
                          ) : (
                            <ArrowDownRight className="w-3.5 h-3.5 text-rose-600" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-slate-900 truncate">{tx.title}</span>
                            {isDuplicate && (
                              <span className="px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-300 text-[10px] font-bold shrink-0">
                                Duplicate
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-600">
                            {tx.date} · {tx.category} · {tx.paymentMethod || 'UPI'} · {tx.type.toUpperCase()}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`font-bold font-mono-numbers shrink-0 ${
                          tx.type === 'income'
                            ? 'text-emerald-800'
                            : tx.type === 'transfer'
                            ? 'text-blue-800'
                            : 'text-slate-900'
                        }`}
                      >
                        {tx.type === 'income' ? '+' : tx.type === 'transfer' ? '⇄ ' : '-'}
                        {formatCurrency(dispAmt, currency)}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-6 py-4 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
          <span className="text-[11px] text-slate-600">
            All parsing runs locally on your device. Original currency is preserved.
          </span>
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer"
            >
              Close
            </button>
            <button
              id="btn-confirm-import-transactions"
              type="button"
              disabled={selectedCount === 0}
              onClick={handleConfirmImport}
              className="btn-cta px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-600 disabled:cursor-not-allowed text-white text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              Import {selectedCount > 0 ? selectedCount : ''} Transaction{selectedCount === 1 ? '' : 's'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
