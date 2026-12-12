import React, { useMemo, useState } from 'react';
import { X, Download, FileSpreadsheet, Printer, FileText, Calendar } from 'lucide-react';
import { Currency, Transaction } from '../types';
import {
  exportTransactionsToCSV,
  exportTransactionsToExcel,
  filterTransactionsByDateRange,
  formatCurrency,
  getConvertedAmount,
} from '../utils/formatters';

interface ReportsModalProps {
  isOpen: boolean;
  onClose: () => void;
  transactions: Transaction[];
  currency: Currency;
  usdToInrRate: number;
}

function getDefaultMonthRange(): { start: string; end: string } {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const lastDay = new Date(y, now.getMonth() + 1, 0).getDate();
  return {
    start: `${y}-${m}-01`,
    end: `${y}-${m}-${String(lastDay).padStart(2, '0')}`,
  };
}

export const ReportsModal: React.FC<ReportsModalProps> = ({
  isOpen,
  onClose,
  transactions,
  currency,
  usdToInrRate,
}) => {
  const [rangePreset, setRangePreset] = useState<'all' | 'month' | 'year' | 'custom'>('all');
  const defaultMonth = useMemo(() => getDefaultMonthRange(), []);
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [isExporting, setIsExporting] = useState<'excel' | 'pdf' | null>(null);
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string>('');

  const filteredTransactions = useMemo(() => {
    const sorted = [...transactions].sort((a, b) => b.date.localeCompare(a.date));
    if (rangePreset === 'all') return sorted;
    return filterTransactionsByDateRange(sorted, startDate, endDate);
  }, [transactions, rangePreset, startDate, endDate]);

  const summary = useMemo(() => {
    let income = 0;
    let expense = 0;
    let transfer = 0;
    for (const tx of filteredTransactions) {
      const amt = getConvertedAmount(tx, currency, usdToInrRate);
      if (tx.type === 'income') income += amt;
      else if (tx.type === 'transfer') transfer += amt;
      else expense += amt;
    }
    return {
      income,
      expense,
      transfer,
      net: income - expense,
      count: filteredTransactions.length,
    };
  }, [filteredTransactions, currency, usdToInrRate]);

  if (!isOpen) return null;

  const applyPreset = (preset: 'all' | 'month' | 'year') => {
    setRangePreset(preset);
    setStatusMessage('');
    setErrorMessage('');
    const now = new Date();
    const y = now.getFullYear();
    if (preset === 'all') {
      setStartDate('');
      setEndDate('');
    } else if (preset === 'month') {
      setStartDate(defaultMonth.start);
      setEndDate(defaultMonth.end);
    } else {
      setStartDate(`${y}-01-01`);
      setEndDate(`${y}-12-31`);
    }
  };

  const handleExportCSV = () => {
    setErrorMessage('');
    try {
      exportTransactionsToCSV(filteredTransactions, currency, usdToInrRate, 'BudgetPal_Transactions');
      setStatusMessage(
        `Downloaded CSV report (${filteredTransactions.length} transaction${
          filteredTransactions.length === 1 ? '' : 's'
        }).`
      );
    } catch {
      setErrorMessage('Could not generate the CSV export. Please try again.');
    }
  };

  const handleExportExcel = async () => {
    setErrorMessage('');
    setStatusMessage('');
    setIsExporting('excel');
    try {
      await exportTransactionsToExcel(filteredTransactions, currency, usdToInrRate, 'BudgetPal_Report');
      setStatusMessage(
        `Downloaded Excel (.xlsx) report (${filteredTransactions.length} transaction${
          filteredTransactions.length === 1 ? '' : 's'
        }).`
      );
    } catch {
      setErrorMessage('Could not load the Excel exporter. Please check your connection and try again.');
    } finally {
      setIsExporting(null);
    }
  };

  const handlePrintPDF = async () => {
    setErrorMessage('');
    setStatusMessage('');
    setIsExporting('pdf');
    try {
      const { exportTransactionsToPDF } = await import('../utils/pdfExport');
      await exportTransactionsToPDF({
        transactions: filteredTransactions,
        currency,
        usdToInrRate,
        summary,
        startDate: rangePreset === 'all' ? undefined : startDate,
        endDate: rangePreset === 'all' ? undefined : endDate,
      });
      setStatusMessage('Prepared PDF print statement.');
    } catch {
      setErrorMessage('Could not prepare the PDF statement. Please try again.');
    } finally {
      setIsExporting(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reports-modal-title"
    >
      <div
        id="export-modal-content"
        className="w-full max-w-lg max-h-[92vh] overflow-y-auto bg-white rounded-3xl shadow-2xl border border-slate-200"
      >
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 bg-slate-900 text-white flex items-center justify-between gap-3 sticky top-0 z-10">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-700 text-white flex items-center justify-center shrink-0">
              <Download className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2 id="reports-modal-title" className="font-bold text-base font-outfit truncate">
                Reports &amp; Exports
              </h2>
              <p className="text-xs text-slate-300">
                Download filtered CSV, Excel (.xlsx), or PDF statements
              </p>
            </div>
          </div>
          <button
            id="btn-close-export-modal"
            type="button"
            onClick={onClose}
            aria-label="Close reports modal"
            className="btn-soft p-2 rounded-xl hover:bg-white/10 text-slate-200 hover:text-white transition cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 space-y-5">
          {/* Date Range Presets + Inputs */}
          <div className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <label className="text-xs font-bold text-slate-800 uppercase tracking-wider flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                <span>Date Range</span>
              </label>
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: 'all' as const, label: 'All Time' },
                  { id: 'month' as const, label: 'This Month' },
                  { id: 'year' as const, label: 'This Year' },
                ].map((p) => (
                  <button
                    key={p.id}
                    id={`btn-report-preset-${p.id}`}
                    type="button"
                    onClick={() => applyPreset(p.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                      rangePreset === p.id
                        ? 'bg-emerald-700 text-white'
                        : 'bg-slate-100 text-slate-800 hover:bg-slate-200'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="input-report-start-date"
                  className="block text-[11px] font-bold text-slate-700 mb-1"
                >
                  From Date
                </label>
                <input
                  id="input-report-start-date"
                  type="date"
                  value={startDate}
                  onChange={(e) => {
                    setStartDate(e.target.value);
                    setRangePreset('custom');
                  }}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-medium text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                />
              </div>

              <div>
                <label
                  htmlFor="input-report-end-date"
                  className="block text-[11px] font-bold text-slate-700 mb-1"
                >
                  To Date
                </label>
                <input
                  id="input-report-end-date"
                  type="date"
                  value={endDate}
                  onChange={(e) => {
                    setEndDate(e.target.value);
                    setRangePreset('custom');
                  }}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-xl text-xs font-medium text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-600/20 focus:border-emerald-700"
                />
              </div>
            </div>
          </div>

          {/* Filtered Summary Preview */}
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div>
              <span className="text-[11px] text-slate-600 block">Transactions</span>
              <span id="report-preview-count" className="font-bold text-slate-900 font-mono-numbers">
                {summary.count}
              </span>
            </div>
            <div>
              <span className="text-[11px] text-slate-600 block">Income</span>
              <span className="font-bold text-emerald-700 font-mono-numbers">
                {formatCurrency(summary.income, currency)}
              </span>
            </div>
            <div>
              <span className="text-[11px] text-slate-600 block">Expenses</span>
              <span className="font-bold text-rose-700 font-mono-numbers">
                {formatCurrency(summary.expense, currency)}
              </span>
            </div>
            <div>
              <span className="text-[11px] text-slate-600 block">Transfers</span>
              <span className="font-bold text-blue-700 font-mono-numbers">
                {formatCurrency(summary.transfer, currency)}
              </span>
            </div>
          </div>

          {errorMessage && (
            <div
              id="report-export-error"
              role="alert"
              className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold"
            >
              {errorMessage}
            </div>
          )}

          {statusMessage && (
            <div
              id="report-export-status"
              role="status"
              className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold"
            >
              {statusMessage}
            </div>
          )}

          {/* Format Actions: CSV, Excel, PDF */}
          <div className="space-y-2.5">
            <span className="text-xs font-bold text-slate-700 uppercase tracking-wider block">
              Download Report Format
            </span>

            <button
              id="btn-report-download-csv"
              type="button"
              onClick={handleExportCSV}
              disabled={filteredTransactions.length === 0 || isExporting !== null}
              className="btn-lift group w-full flex items-center justify-between p-3.5 rounded-2xl bg-white hover:bg-emerald-50/70 disabled:opacity-50 disabled:cursor-not-allowed border border-slate-200 hover:border-emerald-300 transition cursor-pointer"
            >
              <div className="flex items-center gap-3 text-left min-w-0">
                <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
                  <FileText className="w-4 h-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h4 className="font-bold text-slate-900 text-xs">CSV Spreadsheet (.csv)</h4>
                  <p className="text-[11px] text-slate-600">
                    Universal format with display &amp; original currency columns
                  </p>
                </div>
              </div>
              <Download className="w-4 h-4 text-slate-500 group-hover:text-emerald-700 icon-nudge-down shrink-0" aria-hidden="true" />
            </button>

            <button
              id="btn-report-download-excel"
              type="button"
              onClick={handleExportExcel}
              disabled={filteredTransactions.length === 0 || isExporting !== null}
              className="btn-lift group w-full flex items-center justify-between p-3.5 rounded-2xl bg-white hover:bg-blue-50/60 disabled:opacity-50 disabled:cursor-not-allowed border border-slate-200 hover:border-blue-300 transition cursor-pointer"
            >
              <div className="flex items-center gap-3 text-left min-w-0">
                <div className="w-9 h-9 rounded-xl bg-blue-100 text-blue-800 flex items-center justify-center shrink-0">
                  <FileSpreadsheet className="w-4 h-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h4 className="font-bold text-slate-900 text-xs">
                    {isExporting === 'excel' ? 'Preparing Excel (.xlsx)...' : 'Microsoft Excel (.xlsx)'}
                  </h4>
                  <p className="text-[11px] text-slate-600">
                    Formatted workbook ready for pivot tables &amp; review
                  </p>
                </div>
              </div>
              <Download className="w-4 h-4 text-slate-500 group-hover:text-blue-700 icon-nudge-down shrink-0" aria-hidden="true" />
            </button>

            <button
              id="btn-report-download-pdf"
              type="button"
              onClick={handlePrintPDF}
              disabled={isExporting !== null}
              className="btn-lift group w-full flex items-center justify-between p-3.5 rounded-2xl bg-white hover:bg-slate-100 disabled:opacity-50 border border-slate-200 transition cursor-pointer"
            >
              <div className="flex items-center gap-3 text-left min-w-0">
                <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-800 flex items-center justify-center shrink-0">
                  <Printer className="w-4 h-4" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h4 className="font-bold text-slate-900 text-xs">
                    {isExporting === 'pdf' ? 'Preparing PDF Statement...' : 'PDF Statement / Print'}
                  </h4>
                  <p className="text-[11px] text-slate-600">
                    Save as PDF or print a clean formatted statement
                  </p>
                </div>
              </div>
              <Printer className="w-4 h-4 text-slate-500 group-hover:text-slate-800 shrink-0" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
