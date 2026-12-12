# BudgetPal Complete QA Test Plan

## 1. Authentication & Session Security
| ID | Test Case | Steps | Expected Result | Edge Cases |
| :--- | :--- | :--- | :--- | :--- |
| AUTH-01 | Email Sign-Up & Validation | 1. Open `/` and select **Sign up** tab.<br>2. Enter name, unique email, and passphrase (`>= 10` chars, not breached).<br>3. Click **Create Account**. | Account created; dashboard loads with empty transaction ledger and Onboarding Wizard; no raw password stored in `localStorage`. | Short password (`< 10`), common breached password (`password123`), weak `zxcvbn` warning (non-blocking if `>= 10`), duplicate email (`auth/email-already-in-use`). |
| AUTH-02 | Email Sign-In & Wrong Password | 1. Select **Log in** tab.<br>2. Enter registered email and wrong password.<br>3. Retry with valid password. | Wrong password displays accessible inline error (`#auth-error-banner`); valid password verifies Firebase ID token via `/api/auth/verify-session` and restores user vault. | Network error / offline mode, malformed email, `Remember session` unchecked (`sessionStorage`) vs checked (`localStorage`). |
| AUTH-03 | Google OAuth Sign-In | 1. Click **Continue with Google**.<br>2. Complete Google consent popup.<br>3. Open Profile modal. | User authenticates via Google provider, email is read-only, and password-change inputs are hidden for Google accounts. | Popup closed by user, duplicate account link, missing avatar claim. |
| AUTH-04 | Password Reset Flow | 1. Click **Forgot password?** on Log in tab.<br>2. Enter email and submit reset request. | Confirmation banner displays without revealing account existence on unknown emails. | Empty/invalid email, rate-limited requests. |
| AUTH-05 | Try Demo & Migration on Sign-Up | 1. Click **Try demo**.<br>2. Inspect dashboard and banner.<br>3. Click **Create account to save** and complete Sign-Up. | Realistic Indian demo dataset loads with `"Demo data is stored only on this device."` banner; signing up migrates demo transactions/goals into the new isolated vault and clears demo state. | Ending demo without signing up, browser reload in demo mode. |
| AUTH-06 | Sign-Out & Multi-User Isolation | 1. Sign in as User A and create transactions.<br>2. Sign out and press Browser Back.<br>3. Sign in as User B in same browser. | Sign-out ends session without deleting User A's vault; Back button keeps Login screen; User B sees empty clean slate with zero User A leakage. | Attempting direct navigation to `/monthly`, `/yearly`, `/life` while signed out. |

---

## 2. Add, Edit & Delete Transactions
| ID | Test Case | Steps | Expected Result | Edge Cases |
| :--- | :--- | :--- | :--- | :--- |
| TX-01 | Create Expense / Income / Transfer | 1. Click **Add Transaction** (or category **Add Expense** shortcut).<br>2. Pick Type, enter description, amount, category, payment method, date, optional notes & receipt.<br>3. Save. | Modal closes, entry renders in table with formatted currency and payment method, summary cards update; transfers are excluded from Income/Expense totals. | Zero or negative amount rejected; description `< 2` chars rejected; notes capped at 200 chars; auto-suggested category triggers only until manually overridden; receipt `> 1.5 MB` rejected. |
| TX-02 | Edit Transaction & Floating Undo | 1. Click Edit icon (`#btn-edit-tx-*`) on an existing row.<br>2. Modify amount or category and click **Update Transaction**.<br>3. Click **Undo** in floating toast. | Row and totals update immediately; clicking **Undo** restores exact pre-edit transaction array. | Switching transaction currency display before editing preserves converted value accurately. |
| TX-03 | Single Delete & Bulk Multi-Select Delete | 1. Delete single row OR check multiple visible rows and click **Delete Selected**.<br>2. Verify **Undo** toast restores deleted items. | Rows removed from ledger and summary totals recalculate immediately; Undo restores full snapshot. | Selecting all rows on Page 2 of paginated list, bulk delete on filtered view. |
| TX-04 | Search, Type/Category/Date Filters, Sort & Pagination | 1. Add `> 10` transactions.<br>2. Filter by Type, Category, Start/End Date, Search query.<br>3. Change Sort (`Highest Amount`, `Oldest First`) and Page Size (`10/25/50`). | Results filter, sort, and paginate accurately; **Clear Filters** resets criteria. | Empty filter match state vs Empty month state vs Cleared/Reset Undo state. |
| TX-05 | Recurring Transactions & Auto-Generation | 1. Enable **Repeat automatically** (`Monthly`/`Weekly`/`Yearly`) when adding a transaction or via **Manage Recurring**.<br>2. Trigger generation check for due period. | Due recurring transactions auto-create once per period (`source: 'recurring_auto'`), never duplicating on repeat runs. | Month-end clamping (day 31 in Feb), inactive recurring toggle, duplicate match against manual entry. |

---

## 3. Currency Conversion (INR / USD)
| ID | Test Case | Steps | Expected Result | Edge Cases |
| :--- | :--- | :--- | :--- | :--- |
| FX-01 | Daily Exchange Rate Fetch & Cache | 1. Load app and inspect header/footer rate label. | Displays `1 USD = ₹XX.XX · Updated YYYY-MM-DD`, cached for 24h in `localStorage` and server `/api/exchange-rate`. | Upstream FX API timeout/offline falls back to cached rate or `85` baseline without crashing. |
| FX-02 | Non-Destructive Round-Trip Toggle | 1. Log ₹1,234 expense in INR.<br>2. Toggle header switcher to `USD`.<br>3. Toggle back to `INR`. | USD shows `$14.52` (using stored `originalAmount`/`originalCurrency`), and toggling back returns **exactly** `₹1,234` with zero rounding drift. | Legacy entries without `originalAmount`, mixing INR-origin and USD-origin entries in one ledger. |
| FX-03 | Locale Formatting (`en-IN` & `en-US`) | 1. Enter ₹1,00,000 and ₹1,25,00,000 in INR; switch to USD. | INR uses lakh/crore grouping (`₹1,00,000`, `₹1,25,00,000`); USD uses US grouping with 2 decimals (`$1,250.50`) across cards, charts, tables, onboarding, goals, and exports. | Negative net savings (`-₹4,000`), `NaN`/`Infinity` inputs safely coerce to `₹0` / `$0.00`. |

---

## 4. Budget Alerts & Monthly Notifications
| ID | Test Case | Steps | Expected Result | Edge Cases |
| :--- | :--- | :--- | :--- | :--- |
| ALT-01 | Global & Per-Category Thresholds | 1. Set Groceries limit to ₹2,000.<br>2. Set custom Groceries threshold (e.g., `60%`) in Profile -> Preferences & Alerts.<br>3. Log ₹1,300 expense. | Category card and top `#over-budget-notification-banner` show near-limit warning at `65%`; Budget Health reads **Near limit**. | Zero category limit (`limit === 0`) never triggers false 100% alert (`safePercentage` returns `0`). |
| ALT-02 | Over-Budget State & Strict Once-Per-Month Bell Alert | 1. Add expense pushing Groceries to ₹2,400 (`120%`).<br>2. Add another ₹300 Groceries expense in the same month.<br>3. Open Header Bell (`#btn-header-notifications`). | Budget Health shows **Over budget**; Bell unread badge increments to `1` once per `YYYY-MM::category` and does NOT duplicate on second expense. | Turning off `categoryAlertsEnabled` suppresses alerts; changing calendar month creates fresh alert key; clearing/marking read persists. |

---

## 5. Monthly, Yearly & Life Roadmap Views (Unified Store)
| ID | Test Case | Steps | Expected Result | Edge Cases |
| :--- | :--- | :--- | :--- | :--- |
| VIEW-01 | Unified Data Propagation | 1. Add transaction in Monthly view.<br>2. Switch to **Yearly** and **Life Roadmap** tabs. | Yearly 12-month buckets & totals update immediately from the same transaction store; Life Roadmap reflects Yearly averages when enabled. | Transactions in different years isolated cleanly per selected year in Yearly tab. |
| VIEW-02 | Monthly Forecast & Burn Rate | 1. Log expenses across `>= 7` distinct days and add upcoming scheduled bill.<br>2. Inspect Forecast chart. | Displays `dailyBurnRate`, `projectedTotalExpenses`, `projectedEndingBalance` (`Surplus` / `Break-even` / `Deficit Risk`), `safeDailySpend`, deduplicating logged bills. | `< 7` days history renders flat neutral placeholder (`[-1000, 1000]` INR domain); final day of month (`daysRemaining === 0`) yields `safeDailySpend = 0` without division by zero. |
| VIEW-03 | Yearly 12-Month Breakdown & Filters | 1. Switch years and filter by category or type (`All`/`Income`/`Expense`/`Transfer`). | Category bar/pie breakdowns and 12-month table reflect filtered transactions accurately. | Empty year displays onboarding/import empty state. |
| VIEW-04 | Life Roadmap (1–60 Yr Projections & Snapshots) | 1. Adjust Horizon (`1–60` yrs), Investment Return `%`, Inflation `%`, Starting Net Worth, and Milestones.<br>2. Inspect 5, 10, and 20-year snapshots. | Nominal vs inflation-adjusted real net worth curves update live; Year 5/10/20 cards and milestone statuses (`Achieved`/`On Track`/`Shortfall`) recalculate accurately. | Return `0%`, high inflation (`> return`), horizon clamped `[1..60]`, Profile & Recurring baseline fallback when transactions are empty. |

---

## 6. Export & Backup Controls
| ID | Test Case | Steps | Expected Result | Edge Cases |
| :--- | :--- | :--- | :--- | :--- |
| EXP-01 | Consolidated Reports (CSV, Excel, PDF) | 1. Open **More -> Reports**.<br>2. Set optional date range and export CSV, Excel (`.xlsx`), and PDF (print report). | Downloads properly formatted CSV/XLSX files in selected display currency (`en-IN` / `en-US`) while preserving original amount & currency columns. | Cells starting with `=`, `+`, `-`, `@` neutralized against CSV/Excel formula injection; empty date range disables or warns gracefully. |
| EXP-02 | JSON Full Vault Backup & Restore | 1. Open **Profile -> Data & Backup** and export JSON.<br>2. Clear transactions or sign into clean account and import JSON backup. | Exports complete vault (`transactions`, `categoryLimits`, `scheduledTransactions`, `savingsGoals`, `lifeAssumptions`, `lifeMilestones`); import validates schema, sanitizes strings, and restores data. | Corrupted JSON, oversized file, prototype-pollution keys (`__proto__`) stripped. |

---

## 7. AI Insights & Privacy Safeguards
| ID | Test Case | Steps | Expected Result | Edge Cases |
| :--- | :--- | :--- | :--- | :--- |
| AI-01 | Summarized-Only Payload & Advice Disclaimer | 1. Open **AI Insights** and run Monthly Review or Ask question.<br>2. Inspect network request to `/api/ai/advisor` or `/api/ai/chat`. | Request contains ONLY aggregated `categoryTotals`, `weeklyTrend`, `savingsRate`, and `milestoneTargets` (never raw transaction titles/notes); UI displays `"This is not financial advice."`. | Server rejects any payload containing `transactions` array with HTTP `400`. |
| AI-02 | AI Opt-Out Toggle & Error Handling | 1. Toggle **AI Insights** off in Profile -> Preferences & Alerts.<br>2. Test missing `GEMINI_API_KEY` or rate limit (`429`). | **AI Insights** button disappears from header & over-budget banner when opted out; missing key (`503`) or `429` shows friendly alert banner without crashing app. | Prompt `> 600` chars or request `> 16 KB` cleanly blocked (`400`/`413`). |
