import React from 'react';
import {
  ShieldCheck,
  Lock,
  CheckCircle2,
  Scale,
  AlertTriangle,
  ArrowLeft,
  History,
  List,
} from 'lucide-react';

interface LegalPageProps {
  onBack: () => void;
  onNavigate?: (path: '/privacy' | '/terms' | '/') => void;
}

export const PrivacyNoteCard: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  return (
    <div
      id="privacy-storage-notice"
      className={`rounded-xl border border-slate-200 bg-slate-50 text-slate-700 flex items-start gap-2.5 ${
        compact ? 'p-3 text-[11px]' : 'p-3.5 text-xs'
      }`}
    >
      <Lock className="w-4 h-4 text-emerald-800 shrink-0 mt-0.5" />
      <div className="leading-relaxed">
        <strong className="text-slate-900">Privacy &amp; Storage Notice:</strong>{' '}
        Your budgets, transactions, and settings are saved locally in this browser per account. Signing out ends your active session without deleting your saved data, and other accounts on this browser cannot access your records. You can export, import, or permanently clear your local data anytime from Profile &amp; Settings. When you use AI insights, only a summarized dataset (category totals and trends, never raw transactions) is sent to our server endpoint.
      </div>
    </div>
  );
};

const PRIVACY_SECTIONS = [
  { id: 'privacy-storage', label: '1. Where Your Data Is Stored & Who Can Access It' },
  { id: 'privacy-processed', label: '2. Information We Process' },
  { id: 'privacy-signout', label: '3. Sign-Out vs. Clearing Your Data' },
  { id: 'privacy-ai', label: '4. AI Insights & Data Minimization' },
  { id: 'privacy-cookies', label: '5. Cookies & Essential Browser Storage' },
  { id: 'privacy-controls', label: '6. Your Controls, Backups & Export' },
  { id: 'privacy-versions', label: '7. Version History' },
];

const TERMS_SECTIONS = [
  { id: 'terms-acceptance', label: '1. Acceptance of Terms' },
  { id: 'terms-disclaimer', label: '2. Financial & AI Disclaimer' },
  { id: 'terms-accounts', label: '3. Account Access & Verification' },
  { id: 'terms-storage', label: '4. Local Storage, Sign-Out & Backups' },
  { id: 'terms-acceptable-use', label: '5. Acceptable Use' },
  { id: 'terms-ownership', label: '6. Ownership of Your Records' },
  { id: 'terms-versions', label: '7. Changes & Version History' },
];

export const PrivacyPolicyPage: React.FC<LegalPageProps> = ({ onBack, onNavigate }) => {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30 shadow-2xs">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 text-xs sm:text-sm font-bold text-slate-800 hover:text-emerald-800 transition cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Back to BudgetPal</span>
          </button>
          <div className="flex items-center gap-3 text-xs">
            <span className="hidden sm:inline font-semibold text-slate-600">
              Privacy Policy (v2.1)
            </span>
            <a
              href="/terms"
              onClick={(e) => {
                if (onNavigate) {
                  e.preventDefault();
                  onNavigate('/terms');
                }
              }}
              className="font-semibold text-emerald-800 hover:text-emerald-950 underline underline-offset-2 whitespace-nowrap"
            >
              Terms &amp; Conditions
            </a>
          </div>
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-10 outline-none">
        <article className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-6 sm:p-8 border-b border-slate-200 bg-slate-50 flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-emerald-800 text-white flex items-center justify-center shrink-0">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-2xl font-black text-slate-900 font-outfit">Privacy Policy</h1>
              <p className="text-xs text-slate-600 mt-0.5">
                Version 2.1 • Last updated: November 2026 • Effective immediately
              </p>
            </div>
          </div>

          <div className="p-6 sm:p-8 space-y-7 text-sm text-slate-700 leading-relaxed">
            <PrivacyNoteCard />

            {/* Contents List */}
            <nav
              aria-label="Privacy Policy contents"
              className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2"
            >
              <h2 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                <List className="w-4 h-4 text-emerald-800" />
                <span>Contents</span>
              </h2>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
                {PRIVACY_SECTIONS.map((sec) => (
                  <li key={sec.id}>
                    <a
                      href={`#${sec.id}`}
                      className="text-emerald-800 hover:text-emerald-950 hover:underline underline-offset-2 font-medium"
                    >
                      {sec.label}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>

            <section id="privacy-storage" className="scroll-mt-20 space-y-2">
              <h2 className="text-base font-bold text-slate-900">
                1. Where Your Data Is Stored &amp; Who Can Access It
              </h2>
              <p className="text-xs sm:text-sm text-slate-700">
                BudgetPal stores your transaction entries, category limits, recurring schedules, life milestones, and profile preferences locally in your web browser, isolated under your account namespace. No third-party advertisers, data brokers, or other users signing in on this browser can view your saved records.
              </p>
            </section>

            <section id="privacy-processed" className="scroll-mt-20 space-y-2">
              <h2 className="text-base font-bold text-slate-900">
                2. Information We Process
              </h2>
              <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-slate-700">
                <li>
                  <strong>Authentication Details:</strong> Email address, display name, and verified Google identity token claims (user ID, name, email, avatar) used strictly to authenticate your session. Passwords are salted and hashed on the server and never stored in browser storage.
                </li>
                <li>
                  <strong>Transaction &amp; Schedule Records:</strong> Titles, amounts, dates, categories, and optional notes you enter or import via CSV/JSON.
                </li>
                <li>
                  <strong>Budget Configurations:</strong> Category caps, monthly income baseline, alert thresholds, and INR/USD currency preference.
                </li>
              </ul>
            </section>

            <section id="privacy-signout" className="scroll-mt-20 space-y-2">
              <h2 className="text-base font-bold text-slate-900">
                3. Sign-Out vs. Clearing Your Data
              </h2>
              <p className="text-xs sm:text-sm text-slate-700">
                Signing out ends your active session, revokes your session token, clears in-memory state, and returns you to the sign-in screen so pressing the browser Back button will not expose your dashboard. Signing out does <strong>not</strong> silently delete your saved per-account local budget data—your records remain safely stored for when you sign back in on this browser. If you are on a shared computer or want to erase everything, use <strong>Clear All Data</strong> inside Profile &amp; Settings.
              </p>
            </section>

            <section id="privacy-ai" className="scroll-mt-20 space-y-2">
              <h2 className="text-base font-bold text-slate-900">
                4. AI Insights &amp; Data Minimization
              </h2>
              <p className="text-xs sm:text-sm text-slate-700">
                When you request AI spending insights or affordability checks, BudgetPal sends only a summarized dataset containing category totals, monthly aggregates, and spending trends to our server endpoint. Raw transaction ledgers, account numbers, and personal transaction notes are never sent in AI summary requests. All AI responses are informational only: <strong>This is not financial advice.</strong>
              </p>
            </section>

            <section id="privacy-cookies" className="scroll-mt-20 space-y-2">
              <h2 className="text-base font-bold text-slate-900">
                5. Cookies &amp; Essential Browser Storage
              </h2>
              <p className="text-xs sm:text-sm text-slate-700">
                BudgetPal uses essential browser storage (`localStorage` and `sessionStorage`) solely to maintain your chosen session preference (Remember session), save your per-account financial workspace, and remember your cookie notice selection. We do not use advertising cookies or cross-site tracking pixels.
              </p>
            </section>

            <section id="privacy-controls" className="scroll-mt-20 space-y-2">
              <h2 className="text-base font-bold text-slate-900">
                6. Your Controls, Backups &amp; Export
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-1">
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  <span>
                    <strong>Export Backups:</strong> Download complete JSON backups or CSV/XLSX spreadsheets anytime from Profile &amp; Settings.
                  </span>
                </div>
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  <span>
                    <strong>Import Restore:</strong> Restore a previously exported JSON backup or CSV transaction ledger into your account.
                  </span>
                </div>
                <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  <span>
                    <strong>Clear Data:</strong> Permanently erase your saved local records for the current account inside Settings.
                  </span>
                </div>
              </div>
            </section>

            <section id="privacy-versions" className="scroll-mt-20 space-y-2 pt-3 border-t border-slate-200">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <History className="w-4 h-4 text-emerald-800" />
                <span>7. Version History</span>
              </h2>
              <div className="md:hidden space-y-2.5">
                {[
                  {
                    version: 'v2.1',
                    date: 'Nov 2026',
                    summary: 'Clarified per-account local storage, session-only sign-out preserving saved user data, and Export/Import/Clear controls in Settings.',
                  },
                  {
                    version: 'v2.0',
                    date: 'Nov 2026',
                    summary: 'Moved AI requests behind server endpoints receiving summarized category metrics only.',
                  },
                  {
                    version: 'v1.0',
                    date: 'Oct 2026',
                    summary: 'Initial Privacy Policy publication.',
                  },
                ].map((row) => (
                  <div key={row.version} className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900">{row.version}</span>
                      <span className="text-slate-600 font-medium">{row.date}</span>
                    </div>
                    <p className="text-slate-700 leading-relaxed">{row.summary}</p>
                  </div>
                ))}
              </div>
              <div className="hidden md:block overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-700 border-b border-slate-200">
                    <tr>
                      <th className="py-2 px-3 font-bold">Version</th>
                      <th className="py-2 px-3 font-bold">Date</th>
                      <th className="py-2 px-3 font-bold">Summary of Changes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700">
                    <tr>
                      <td className="py-2 px-3 font-bold">v2.1</td>
                      <td className="py-2 px-3">Nov 2026</td>
                      <td className="py-2 px-3">
                        Clarified per-account local storage, session-only sign-out preserving saved user data, and Export/Import/Clear controls in Settings.
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2 px-3 font-bold">v2.0</td>
                      <td className="py-2 px-3">Nov 2026</td>
                      <td className="py-2 px-3">
                        Moved AI requests behind server endpoints receiving summarized category metrics only.
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2 px-3 font-bold">v1.0</td>
                      <td className="py-2 px-3">Oct 2026</td>
                      <td className="py-2 px-3">Initial Privacy Policy publication.</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </article>
      </main>

      <footer className="bg-white border-t border-slate-200 py-5 text-center text-xs text-slate-600">
        <div className="max-w-4xl mx-auto px-4 flex flex-wrap items-center justify-between gap-3">
          <span>BudgetPal</span>
          <div className="flex items-center gap-4">
            <a
              href="/privacy"
              onClick={(e) => {
                if (onNavigate) {
                  e.preventDefault();
                  onNavigate('/privacy');
                }
              }}
              className="font-semibold text-emerald-800 underline underline-offset-2"
            >
              Privacy Policy
            </a>
            <a
              href="/terms"
              onClick={(e) => {
                if (onNavigate) {
                  e.preventDefault();
                  onNavigate('/terms');
                }
              }}
              className="hover:text-emerald-800 underline underline-offset-2"
            >
              Terms &amp; Conditions
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
};

export const TermsConditionsPage: React.FC<LegalPageProps> = ({ onBack, onNavigate }) => {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30 shadow-2xs">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 text-xs sm:text-sm font-bold text-slate-800 hover:text-emerald-800 transition cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Back to BudgetPal</span>
          </button>
          <div className="flex items-center gap-3 text-xs">
            <span className="hidden sm:inline font-semibold text-slate-600">
              Terms &amp; Conditions (v2.1)
            </span>
            <a
              href="/privacy"
              onClick={(e) => {
                if (onNavigate) {
                  e.preventDefault();
                  onNavigate('/privacy');
                }
              }}
              className="font-semibold text-emerald-800 hover:text-emerald-950 underline underline-offset-2 whitespace-nowrap"
            >
              Privacy Policy
            </a>
          </div>
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-10 outline-none">
        <article className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-6 sm:p-8 border-b border-slate-200 bg-slate-50 flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-slate-800 text-white flex items-center justify-center shrink-0">
              <Scale className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-2xl font-black text-slate-900 font-outfit">Terms and Conditions</h1>
              <p className="text-xs text-slate-600 mt-0.5">
                Version 2.1 • Last updated: November 2026 • Standard User Agreement
              </p>
            </div>
          </div>

          <div className="p-6 sm:p-8 space-y-7 text-sm text-slate-700 leading-relaxed">
            {/* Contents List */}
            <nav
              aria-label="Terms and Conditions contents"
              className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2"
            >
              <h2 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
                <List className="w-4 h-4 text-emerald-800" />
                <span>Contents</span>
              </h2>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
                {TERMS_SECTIONS.map((sec) => (
                  <li key={sec.id}>
                    <a
                      href={`#${sec.id}`}
                      className="text-emerald-800 hover:text-emerald-950 hover:underline underline-offset-2 font-medium"
                    >
                      {sec.label}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>

            <section id="terms-acceptance" className="scroll-mt-20 space-y-2">
              <h2 className="text-base font-bold text-slate-900">1. Acceptance of Terms</h2>
              <p className="text-xs sm:text-sm text-slate-700">
                By creating an account, signing in, or using BudgetPal (including the demo sandbox), you agree to these Terms and Conditions and our Privacy Policy. If you do not agree, please discontinue use of the application.
              </p>
            </section>

            <section id="terms-disclaimer" className="scroll-mt-20 space-y-2">
              <h2 className="text-base font-bold text-slate-900">2. Financial &amp; AI Disclaimer</h2>
              <div className="p-4 bg-amber-50 rounded-xl border border-amber-200 text-xs sm:text-sm text-amber-950 flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <strong>This is not financial advice.</strong> BudgetPal, its forecasts, and every AI-generated insight are provided strictly for personal budgeting organization and educational planning. Consult a licensed financial advisor, chartered accountant, or tax professional before making major financial decisions.
                </div>
              </div>
            </section>

            <section id="terms-accounts" className="scroll-mt-20 space-y-2">
              <h2 className="text-base font-bold text-slate-900">3. Account Access &amp; Verification</h2>
              <p className="text-xs sm:text-sm text-slate-700">
                You are responsible for keeping your password and Google sign-in credentials confidential. Email-and-password sign-ups require email verification prior to session activation, and authentication endpoints enforce rate limits to protect accounts against automated guessing.
              </p>
            </section>

            <section id="terms-storage" className="scroll-mt-20 space-y-2">
              <h2 className="text-base font-bold text-slate-900">
                4. Local Storage, Sign-Out &amp; Backups
              </h2>
              <p className="text-xs sm:text-sm text-slate-700">
                BudgetPal saves your financial records locally in your browser scoped per account. Signing out ends your active session without deleting your saved local data. Because local browser storage can be cleared by browser settings or device resets, you are responsible for exporting periodic JSON or CSV backups from Profile &amp; Settings. On shared computers, use Clear All Data before leaving the device if you do not want local records retained.
              </p>
            </section>

            <section id="terms-acceptable-use" className="scroll-mt-20 space-y-2">
              <h2 className="text-base font-bold text-slate-900">5. Acceptable Use</h2>
              <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-slate-700">
                <li>You agree not to submit automated abuse traffic, scripted probes, or malformed payloads to BudgetPal endpoints.</li>
                <li>You agree not to upload executable scripts or malicious content inside imported files or transaction notes.</li>
              </ul>
            </section>

            <section id="terms-ownership" className="scroll-mt-20 space-y-2">
              <h2 className="text-base font-bold text-slate-900">6. Ownership of Your Records</h2>
              <p className="text-xs sm:text-sm text-slate-700">
                You retain complete ownership over all transaction logs, category budgets, and milestones you create or import in BudgetPal.
              </p>
            </section>

            <section id="terms-versions" className="scroll-mt-20 space-y-2 pt-3 border-t border-slate-200">
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <History className="w-4 h-4 text-emerald-800" />
                <span>7. Changes &amp; Version History</span>
              </h2>
              <p className="text-xs sm:text-sm text-slate-700">
                We may update these Terms periodically. Continued use of BudgetPal after updates take effect constitutes acceptance of the revised Terms.
              </p>
              <div className="md:hidden space-y-2.5">
                {[
                  {
                    version: 'v2.1',
                    date: 'Nov 2026',
                    summary: 'Added session-only sign-out terms, backup responsibility guidance, and table of contents.',
                  },
                  {
                    version: 'v2.0',
                    date: 'Nov 2026',
                    summary: 'Added explicit non-financial-advice disclaimer for AI insights and forecast metrics.',
                  },
                  {
                    version: 'v1.0',
                    date: 'Oct 2026',
                    summary: 'Initial Terms and Conditions.',
                  },
                ].map((row) => (
                  <div key={row.version} className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900">{row.version}</span>
                      <span className="text-slate-600 font-medium">{row.date}</span>
                    </div>
                    <p className="text-slate-700 leading-relaxed">{row.summary}</p>
                  </div>
                ))}
              </div>
              <div className="hidden md:block overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-700 border-b border-slate-200">
                    <tr>
                      <th className="py-2 px-3 font-bold">Version</th>
                      <th className="py-2 px-3 font-bold">Date</th>
                      <th className="py-2 px-3 font-bold">Summary of Changes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-700">
                    <tr>
                      <td className="py-2 px-3 font-bold">v2.1</td>
                      <td className="py-2 px-3">Nov 2026</td>
                      <td className="py-2 px-3">
                        Added session-only sign-out terms, backup responsibility guidance, and table of contents.
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2 px-3 font-bold">v2.0</td>
                      <td className="py-2 px-3">Nov 2026</td>
                      <td className="py-2 px-3">
                        Added explicit non-financial-advice disclaimer for AI insights and forecast metrics.
                      </td>
                    </tr>
                    <tr>
                      <td className="py-2 px-3 font-bold">v1.0</td>
                      <td className="py-2 px-3">Oct 2026</td>
                      <td className="py-2 px-3">Initial Terms and Conditions.</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        </article>
      </main>

      <footer className="bg-white border-t border-slate-200 py-5 text-center text-xs text-slate-600">
        <div className="max-w-4xl mx-auto px-4 flex flex-wrap items-center justify-between gap-3">
          <span>BudgetPal</span>
          <div className="flex items-center gap-4">
            <a
              href="/privacy"
              onClick={(e) => {
                if (onNavigate) {
                  e.preventDefault();
                  onNavigate('/privacy');
                }
              }}
              className="hover:text-emerald-800 underline underline-offset-2"
            >
              Privacy Policy
            </a>
            <a
              href="/terms"
              onClick={(e) => {
                if (onNavigate) {
                  e.preventDefault();
                  onNavigate('/terms');
                }
              }}
              className="font-semibold text-emerald-800 underline underline-offset-2"
            >
              Terms &amp; Conditions
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
};
