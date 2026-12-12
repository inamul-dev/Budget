import { Currency, Transaction } from '../types';
import { formatCurrency, getConvertedAmount, getTransactionSourceLabel } from './formatters';

function escapeHtml(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface PdfExportOptions {
  transactions: Transaction[];
  currency: Currency;
  usdToInrRate: number;
  summary: {
    income: number;
    expense: number;
    transfer: number;
    net: number;
    count: number;
  };
  startDate?: string;
  endDate?: string;
}

export async function exportTransactionsToPDF(options: PdfExportOptions): Promise<void> {
  const { transactions, currency, usdToInrRate, summary, startDate, endDate } = options;

  const periodLabel =
    startDate || endDate
      ? `${startDate || 'Start'} to ${endDate || 'Present'}`
      : 'All Time';

  const generatedDate = new Date().toLocaleDateString(currency === 'INR' ? 'en-IN' : 'en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

  const rowsHtml = transactions
    .slice(0, 500)
    .map((tx) => {
      const displayAmt = getConvertedAmount(tx, currency, usdToInrRate);
      const formattedAmt = formatCurrency(displayAmt, currency);
      const typeLabel =
        tx.type === 'income' ? 'Income' : tx.type === 'transfer' ? 'Transfer' : 'Expense';
      return `
        <tr>
          <td>${escapeHtml(tx.date)}</td>
          <td>${escapeHtml(tx.title || 'Transaction')}</td>
          <td>${escapeHtml(tx.category)}</td>
          <td>${escapeHtml(typeLabel)}</td>
          <td>${escapeHtml(tx.paymentMethod || 'UPI')}</td>
          <td>${escapeHtml(getTransactionSourceLabel(tx.source))}</td>
          <td style="text-align:right;font-weight:700;">${escapeHtml(formattedAmt)}</td>
        </tr>
      `;
    })
    .join('');

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>BudgetPal Statement (${escapeHtml(periodLabel)})</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; margin: 28px; font-size: 12px; }
    h1 { font-size: 20px; margin: 0 0 4px 0; }
    .meta { color: #475569; font-size: 11px; margin-bottom: 18px; }
    .summary { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 20px; }
    .card { border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px; background: #f8fafc; }
    .card-label { font-size: 10px; text-transform: uppercase; color: #475569; font-weight: 700; }
    .card-val { font-size: 15px; font-weight: 800; margin-top: 4px; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; }
    th, td { border-bottom: 1px solid #e2e8f0; padding: 7px 6px; text-align: left; }
    th { font-size: 10px; text-transform: uppercase; color: #334155; background: #f1f5f9; }
    @media print { body { margin: 12px; } }
  </style>
</head>
<body>
  <h1>BudgetPal Financial Statement</h1>
  <div class="meta">Period: ${escapeHtml(periodLabel)} &middot; Currency: ${escapeHtml(currency)} &middot; Generated: ${escapeHtml(generatedDate)}</div>
  <div class="summary">
    <div class="card"><div class="card-label">Transactions</div><div class="card-val">${summary.count}</div></div>
    <div class="card"><div class="card-label">Income</div><div class="card-val">${escapeHtml(formatCurrency(summary.income, currency))}</div></div>
    <div class="card"><div class="card-label">Expenses</div><div class="card-val">${escapeHtml(formatCurrency(summary.expense, currency))}</div></div>
    <div class="card"><div class="card-label">Net Balance</div><div class="card-val">${escapeHtml(formatCurrency(summary.net, currency))}</div></div>
  </div>
  ${
    transactions.length === 0
      ? '<p>No transactions match the selected date range.</p>'
      : `<table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Title</th>
              <th>Category</th>
              <th>Type</th>
              <th>Method</th>
              <th>Source</th>
              <th style="text-align:right;">Amount (${escapeHtml(currency)})</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>`
  }
</body>
</html>`;

  if (typeof document === 'undefined') return;

  await new Promise<void>((resolve, reject) => {
    try {
      const iframe = document.createElement('iframe');
      iframe.setAttribute('aria-hidden', 'true');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';

      const cleanup = () => {
        setTimeout(() => {
          if (iframe.parentNode) {
            iframe.parentNode.removeChild(iframe);
          }
        }, 1200);
      };

      iframe.onload = () => {
        try {
          iframe.contentWindow?.focus();
          iframe.contentWindow?.print();
          cleanup();
          resolve();
        } catch {
          cleanup();
          try {
            window.print();
            resolve();
          } catch (fallbackErr) {
            reject(fallbackErr);
          }
        }
      };

      iframe.srcdoc = html;
      document.body.appendChild(iframe);
    } catch (err) {
      reject(err);
    }
  });
}
