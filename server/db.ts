import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export interface StoredUserRecord {
  id: string;
  email: string;
  displayName: string;
  provider: 'email' | 'google';
  createdAt: string;
  updatedAt: string;
}

export interface StoredAAConsent {
  id: string;
  userId: string;
  provider: string;
  vua: string;
  status: string;
  fiTypes: string[];
  consentUrl?: string;
  dataRangeFrom: string;
  dataRangeTo: string;
  durationValue: number;
  durationUnit: 'DAY' | 'MONTH' | 'YEAR';
  purposeCode: string;
  purposeText: string;
  fetchType: 'PERIODIC' | 'ONETIME';
  frequencyUnit: string;
  frequencyValue: number;
  statusReason?: string;
  lastWebhookAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface StoredAASession {
  id: string;
  consentId: string;
  userId: string;
  provider: string;
  status: string;
  dataRangeFrom: string;
  dataRangeTo: string;
  transactionsCount: number;
  errorMessage?: string;
  createdAt: string;
  updatedAt: string;
}

export interface StoredAATransaction {
  id: string;
  userId: string;
  consentId: string;
  sessionId: string;
  externalTxnId: string;
  date: string;
  title: string;
  amountINR: number;
  type: 'expense' | 'income' | 'transfer';
  category: string;
  paymentMethod: string;
  fipName?: string;
  maskedAccount?: string;
  createdAt: string;
}

export class BudgetPalDatabase {
  private readonly db: DatabaseSync;

  constructor(dbPath?: string) {
    const resolvedPath =
      dbPath ||
      process.env.BUDGETPAL_DB_PATH?.trim() ||
      path.join(process.cwd(), 'data', 'budgetpal.sqlite');

    if (resolvedPath !== ':memory:') {
      fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
    }

    this.db = new DatabaseSync(resolvedPath);
    if (resolvedPath !== ':memory:') {
      this.db.exec('PRAGMA journal_mode = WAL;');
    }
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.migrate();
  }

  private migrate(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL,
        display_name TEXT NOT NULL,
        provider TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS aa_consents (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        provider TEXT NOT NULL,
        vua TEXT NOT NULL,
        status TEXT NOT NULL,
        fi_types_json TEXT NOT NULL,
        consent_url TEXT,
        data_range_from TEXT NOT NULL,
        data_range_to TEXT NOT NULL,
        duration_value INTEGER NOT NULL,
        duration_unit TEXT NOT NULL,
        purpose_code TEXT NOT NULL DEFAULT '102',
        purpose_text TEXT NOT NULL DEFAULT 'Customer spending patterns, budget or other reportings',
        fetch_type TEXT NOT NULL DEFAULT 'PERIODIC',
        frequency_unit TEXT NOT NULL DEFAULT 'MONTH',
        frequency_value INTEGER NOT NULL DEFAULT 1,
        status_reason TEXT,
        last_webhook_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_aa_consents_user_id ON aa_consents(user_id, updated_at DESC);

      CREATE TABLE IF NOT EXISTS aa_sessions (
        id TEXT PRIMARY KEY,
        consent_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        provider TEXT NOT NULL,
        status TEXT NOT NULL,
        data_range_from TEXT NOT NULL,
        data_range_to TEXT NOT NULL,
        transactions_count INTEGER NOT NULL DEFAULT 0,
        error_message TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (consent_id) REFERENCES aa_consents(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_aa_sessions_consent_id ON aa_sessions(consent_id, created_at DESC);

      CREATE TABLE IF NOT EXISTS aa_transactions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        consent_id TEXT NOT NULL,
        session_id TEXT NOT NULL,
        external_txn_id TEXT NOT NULL,
        tx_date TEXT NOT NULL,
        title TEXT NOT NULL,
        amount_inr REAL NOT NULL,
        tx_type TEXT NOT NULL,
        category TEXT NOT NULL,
        payment_method TEXT NOT NULL,
        fip_name TEXT,
        masked_account TEXT,
        created_at TEXT NOT NULL,
        UNIQUE (user_id, external_txn_id),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_aa_transactions_user_date ON aa_transactions(user_id, tx_date DESC);
    `);

    const existingCols = new Set(
      (this.db.prepare('PRAGMA table_info(aa_consents)').all() as Array<Record<string, any>>).map(
        (c) => String(c.name)
      )
    );
    const alterStatements: Array<[string, string]> = [
      ['purpose_code', "ALTER TABLE aa_consents ADD COLUMN purpose_code TEXT NOT NULL DEFAULT '102'"],
      [
        'purpose_text',
        "ALTER TABLE aa_consents ADD COLUMN purpose_text TEXT NOT NULL DEFAULT 'Customer spending patterns, budget or other reportings'",
      ],
      ['fetch_type', "ALTER TABLE aa_consents ADD COLUMN fetch_type TEXT NOT NULL DEFAULT 'PERIODIC'"],
      ['frequency_unit', "ALTER TABLE aa_consents ADD COLUMN frequency_unit TEXT NOT NULL DEFAULT 'MONTH'"],
      ['frequency_value', 'ALTER TABLE aa_consents ADD COLUMN frequency_value INTEGER NOT NULL DEFAULT 1'],
      ['status_reason', 'ALTER TABLE aa_consents ADD COLUMN status_reason TEXT'],
      ['last_webhook_at', 'ALTER TABLE aa_consents ADD COLUMN last_webhook_at TEXT'],
    ];
    for (const [col, sql] of alterStatements) {
      if (!existingCols.has(col)) {
        this.db.exec(sql);
      }
    }
  }

  upsertUser(user: {
    id: string;
    email: string;
    displayName: string;
    provider: 'email' | 'google';
  }): StoredUserRecord {
    const now = new Date().toISOString();
    const existing = this.db
      .prepare('SELECT id, created_at FROM users WHERE id = ?')
      .get(user.id) as { id: string; created_at: string } | undefined;

    if (existing) {
      this.db
        .prepare('UPDATE users SET email = ?, display_name = ?, provider = ?, updated_at = ? WHERE id = ?')
        .run(user.email, user.displayName, user.provider, now, user.id);
      return {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        provider: user.provider,
        createdAt: existing.created_at,
        updatedAt: now,
      };
    }

    this.db
      .prepare(
        'INSERT INTO users (id, email, display_name, provider, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)'
      )
      .run(user.id, user.email, user.displayName, user.provider, now, now);

    return {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      provider: user.provider,
      createdAt: now,
      updatedAt: now,
    };
  }

  saveConsent(consent: StoredAAConsent): StoredAAConsent {
    this.db
      .prepare(
        `INSERT INTO aa_consents (
          id, user_id, provider, vua, status, fi_types_json, consent_url,
          data_range_from, data_range_to, duration_value, duration_unit,
          purpose_code, purpose_text, fetch_type, frequency_unit, frequency_value,
          status_reason, last_webhook_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          status = excluded.status,
          consent_url = COALESCE(excluded.consent_url, aa_consents.consent_url),
          status_reason = COALESCE(excluded.status_reason, aa_consents.status_reason),
          last_webhook_at = COALESCE(excluded.last_webhook_at, aa_consents.last_webhook_at),
          updated_at = excluded.updated_at`
      )
      .run(
        consent.id,
        consent.userId,
        consent.provider,
        consent.vua,
        consent.status,
        JSON.stringify(consent.fiTypes),
        consent.consentUrl || null,
        consent.dataRangeFrom,
        consent.dataRangeTo,
        consent.durationValue,
        consent.durationUnit,
        consent.purposeCode,
        consent.purposeText,
        consent.fetchType,
        consent.frequencyUnit,
        consent.frequencyValue,
        consent.statusReason || null,
        consent.lastWebhookAt || null,
        consent.createdAt,
        consent.updatedAt
      );
    return consent;
  }

  getConsentByIdForUser(consentId: string, userId: string): StoredAAConsent | null {
    const row = this.db
      .prepare('SELECT * FROM aa_consents WHERE id = ? AND user_id = ?')
      .get(consentId, userId) as Record<string, any> | undefined;
    return row ? this.mapConsentRow(row) : null;
  }

  getConsentById(consentId: string): StoredAAConsent | null {
    const row = this.db
      .prepare('SELECT * FROM aa_consents WHERE id = ?')
      .get(consentId) as Record<string, any> | undefined;
    return row ? this.mapConsentRow(row) : null;
  }

  listConsentsForUser(userId: string): StoredAAConsent[] {
    const rows = this.db
      .prepare('SELECT * FROM aa_consents WHERE user_id = ? ORDER BY updated_at DESC LIMIT 50')
      .all(userId) as Array<Record<string, any>>;
    return rows.map((r) => this.mapConsentRow(r));
  }

  updateConsentStatusForUser(
    consentId: string,
    userId: string,
    status: string,
    options?: { statusReason?: string }
  ): void {
    const now = new Date().toISOString();
    this.db
      .prepare(
        'UPDATE aa_consents SET status = ?, status_reason = COALESCE(?, status_reason), updated_at = ? WHERE id = ? AND user_id = ?'
      )
      .run(status, options?.statusReason || null, now, consentId, userId);
  }

  updateConsentStatusById(
    consentId: string,
    status: string,
    options?: { statusReason?: string; lastWebhookAt?: string }
  ): boolean {
    const now = new Date().toISOString();
    const res = this.db
      .prepare(
        'UPDATE aa_consents SET status = ?, status_reason = COALESCE(?, status_reason), last_webhook_at = COALESCE(?, last_webhook_at), updated_at = ? WHERE id = ?'
      )
      .run(status, options?.statusReason || null, options?.lastWebhookAt || now, now, consentId);
    return Number(res.changes) > 0;
  }

  saveSession(session: StoredAASession): StoredAASession {
    this.db
      .prepare(
        `INSERT INTO aa_sessions (
          id, consent_id, user_id, provider, status, data_range_from, data_range_to,
          transactions_count, error_message, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          status = excluded.status,
          transactions_count = excluded.transactions_count,
          error_message = excluded.error_message,
          updated_at = excluded.updated_at`
      )
      .run(
        session.id,
        session.consentId,
        session.userId,
        session.provider,
        session.status,
        session.dataRangeFrom,
        session.dataRangeTo,
        session.transactionsCount,
        session.errorMessage || null,
        session.createdAt,
        session.updatedAt
      );
    return session;
  }

  listSessionsForUser(userId: string): StoredAASession[] {
    const rows = this.db
      .prepare('SELECT * FROM aa_sessions WHERE user_id = ? ORDER BY updated_at DESC LIMIT 50')
      .all(userId) as Array<Record<string, any>>;
    return rows.map((r) => ({
      id: String(r.id),
      consentId: String(r.consent_id),
      userId: String(r.user_id),
      provider: String(r.provider),
      status: String(r.status),
      dataRangeFrom: String(r.data_range_from),
      dataRangeTo: String(r.data_range_to),
      transactionsCount: Number(r.transactions_count || 0),
      errorMessage: r.error_message ? String(r.error_message) : undefined,
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    }));
  }

  saveFetchedTransactions(
    txs: Array<Omit<StoredAATransaction, 'createdAt'>>
  ): { newlyInserted: StoredAATransaction[]; totalAttempted: number } {
    const now = new Date().toISOString();
    const stmt = this.db.prepare(
      `INSERT OR IGNORE INTO aa_transactions (
        id, user_id, consent_id, session_id, external_txn_id, tx_date, title,
        amount_inr, tx_type, category, payment_method, fip_name, masked_account, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );

    const newlyInserted: StoredAATransaction[] = [];
    for (const tx of txs) {
      const result = stmt.run(
        tx.id,
        tx.userId,
        tx.consentId,
        tx.sessionId,
        tx.externalTxnId,
        tx.date,
        tx.title,
        tx.amountINR,
        tx.type,
        tx.category,
        tx.paymentMethod,
        tx.fipName || null,
        tx.maskedAccount || null,
        now
      );
      if (Number(result.changes) > 0) {
        newlyInserted.push({ ...tx, createdAt: now });
      }
    }

    return { newlyInserted, totalAttempted: txs.length };
  }

  listTransactionsForUser(userId: string): StoredAATransaction[] {
    const rows = this.db
      .prepare('SELECT * FROM aa_transactions WHERE user_id = ? ORDER BY tx_date DESC, created_at DESC LIMIT 500')
      .all(userId) as Array<Record<string, any>>;
    return rows.map((r) => ({
      id: String(r.id),
      userId: String(r.user_id),
      consentId: String(r.consent_id),
      sessionId: String(r.session_id),
      externalTxnId: String(r.external_txn_id),
      date: String(r.tx_date),
      title: String(r.title),
      amountINR: Number(r.amount_inr),
      type: (r.tx_type as StoredAATransaction['type']) || 'expense',
      category: String(r.category),
      paymentMethod: String(r.payment_method),
      fipName: r.fip_name ? String(r.fip_name) : undefined,
      maskedAccount: r.masked_account ? String(r.masked_account) : undefined,
      createdAt: String(r.created_at),
    }));
  }

  close(): void {
    this.db.close();
  }

  private mapConsentRow(row: Record<string, any>): StoredAAConsent {
    let fiTypes: string[] = ['DEPOSIT'];
    try {
      const parsed = JSON.parse(String(row.fi_types_json || '["DEPOSIT"]'));
      if (Array.isArray(parsed) && parsed.length > 0) {
        fiTypes = parsed.map(String);
      }
    } catch {
      fiTypes = ['DEPOSIT'];
    }
    return {
      id: String(row.id),
      userId: String(row.user_id),
      provider: String(row.provider),
      vua: String(row.vua),
      status: String(row.status),
      fiTypes,
      consentUrl: row.consent_url ? String(row.consent_url) : undefined,
      dataRangeFrom: String(row.data_range_from),
      dataRangeTo: String(row.data_range_to),
      durationValue: Number(row.duration_value || 12),
      durationUnit: (row.duration_unit as StoredAAConsent['durationUnit']) || 'MONTH',
      purposeCode: row.purpose_code ? String(row.purpose_code) : '102',
      purposeText: row.purpose_text
        ? String(row.purpose_text)
        : 'Customer spending patterns, budget or other reportings',
      fetchType: String(row.fetch_type || '').toUpperCase() === 'ONETIME' ? 'ONETIME' : 'PERIODIC',
      frequencyUnit: row.frequency_unit ? String(row.frequency_unit) : 'MONTH',
      frequencyValue: Number(row.frequency_value || 1),
      statusReason: row.status_reason ? String(row.status_reason) : undefined,
      lastWebhookAt: row.last_webhook_at ? String(row.last_webhook_at) : undefined,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    };
  }
}

let sharedDb: BudgetPalDatabase | null = null;
export function getSharedDatabase(): BudgetPalDatabase {
  if (!sharedDb) {
    sharedDb = new BudgetPalDatabase();
  }
  return sharedDb;
}
