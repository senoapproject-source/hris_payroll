-- Upgrade client_contracts untuk PKS Payung / PPJP / Addendum / LoI / Performance Bond + Nilai Kontrak & Kuota
ALTER TABLE "client_contracts"
  ADD COLUMN IF NOT EXISTS "doc_type" VARCHAR(30) NOT NULL DEFAULT 'PKS_PAYUNG',
  ADD COLUMN IF NOT EXISTS "parent_contract_id" BIGINT,
  ADD COLUMN IF NOT EXISTS "contract_value" BIGINT,
  ADD COLUMN IF NOT EXISTS "headcount_quota" INTEGER,
  ADD COLUMN IF NOT EXISTS "payment_terms_days" SMALLINT NOT NULL DEFAULT 30,
  ADD COLUMN IF NOT EXISTS "notes" TEXT;

CREATE INDEX IF NOT EXISTS "client_contracts_parent_contract_id_idx" ON "client_contracts"("parent_contract_id");
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'client_contracts_parent_contract_id_fkey'
  ) THEN
    ALTER TABLE "client_contracts"
      ADD CONSTRAINT "client_contracts_parent_contract_id_fkey"
      FOREIGN KEY ("parent_contract_id") REFERENCES "client_contracts"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- Rate Card per Jabatan pada Kontrak Client
CREATE TABLE IF NOT EXISTS "client_contract_rate_cards" (
  "id" BIGSERIAL PRIMARY KEY,
  "contract_id" BIGINT NOT NULL,
  "position" VARCHAR(100) NOT NULL,
  "monthly_rate" BIGINT NOT NULL,
  "quota" INTEGER,
  CONSTRAINT "client_contract_rate_cards_contract_id_fkey"
    FOREIGN KEY ("contract_id") REFERENCES "client_contracts"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "client_contract_rate_cards_contract_id_position_key" ON "client_contract_rate_cards"("contract_id", "position");
CREATE INDEX IF NOT EXISTS "client_contract_rate_cards_contract_id_idx" ON "client_contract_rate_cards"("contract_id");

-- Perjanjian Vendor & Pendukung (Pengadaan, Sewa, Subkontrak, Pelatihan, Asuransi)
CREATE TABLE IF NOT EXISTS "vendor_agreements" (
  "id" BIGSERIAL PRIMARY KEY,
  "agreement_no" VARCHAR(60) NOT NULL UNIQUE,
  "category" VARCHAR(30) NOT NULL,
  "vendor_name" VARCHAR(160) NOT NULL,
  "title" VARCHAR(200) NOT NULL,
  "start_date" DATE NOT NULL,
  "end_date" DATE,
  "contract_value" BIGINT,
  "status" VARCHAR(20) NOT NULL DEFAULT 'aktif',
  "notes" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "vendor_agreements_category_status_idx" ON "vendor_agreements"("category", "status");
CREATE INDEX IF NOT EXISTS "vendor_agreements_end_date_idx" ON "vendor_agreements"("end_date");

-- Akun Kas & Bank Perusahaan
CREATE TABLE IF NOT EXISTS "cash_accounts" (
  "id" BIGSERIAL PRIMARY KEY,
  "code" VARCHAR(30) NOT NULL UNIQUE,
  "name" VARCHAR(120) NOT NULL,
  "account_type" VARCHAR(20) NOT NULL DEFAULT 'bank',
  "bank_name" VARCHAR(80),
  "account_no" VARCHAR(60),
  "opening_balance" BIGINT NOT NULL DEFAULT 0,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Invoice & Piutang Client
CREATE TABLE IF NOT EXISTS "client_invoices" (
  "id" BIGSERIAL PRIMARY KEY,
  "invoice_no" VARCHAR(60) NOT NULL UNIQUE,
  "client_id" BIGINT NOT NULL,
  "contract_id" BIGINT,
  "payroll_period_id" BIGINT,
  "po_number" VARCHAR(80),
  "bast_ref" VARCHAR(120),
  "issue_date" DATE NOT NULL,
  "due_date" DATE NOT NULL,
  "subtotal" BIGINT NOT NULL,
  "management_fee" BIGINT NOT NULL DEFAULT 0,
  "ppn_rate_bps" SMALLINT NOT NULL DEFAULT 1100,
  "ppn_amount" BIGINT NOT NULL DEFAULT 0,
  "total_amount" BIGINT NOT NULL,
  "paid_amount" BIGINT NOT NULL DEFAULT 0,
  "status" VARCHAR(20) NOT NULL DEFAULT 'draft',
  "notes" TEXT,
  "created_by" BIGINT NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "client_invoices_client_id_fkey"
    FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "client_invoices_contract_id_fkey"
    FOREIGN KEY ("contract_id") REFERENCES "client_contracts"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "client_invoices_payroll_period_id_fkey"
    FOREIGN KEY ("payroll_period_id") REFERENCES "payroll_periods"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "client_invoices_created_by_fkey"
    FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "client_invoices_client_id_status_idx" ON "client_invoices"("client_id", "status");
CREATE INDEX IF NOT EXISTS "client_invoices_due_date_idx" ON "client_invoices"("due_date");

CREATE TABLE IF NOT EXISTS "client_invoice_lines" (
  "id" BIGSERIAL PRIMARY KEY,
  "invoice_id" BIGINT NOT NULL,
  "description" VARCHAR(255) NOT NULL,
  "quantity" DECIMAL(10, 2) NOT NULL DEFAULT 1,
  "unit_price" BIGINT NOT NULL,
  "line_total" BIGINT NOT NULL,
  "category" VARCHAR(30) NOT NULL DEFAULT 'other',
  CONSTRAINT "client_invoice_lines_invoice_id_fkey"
    FOREIGN KEY ("invoice_id") REFERENCES "client_invoices"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "client_invoice_lines_invoice_id_idx" ON "client_invoice_lines"("invoice_id");

CREATE TABLE IF NOT EXISTS "client_payments" (
  "id" BIGSERIAL PRIMARY KEY,
  "invoice_id" BIGINT NOT NULL,
  "cash_account_id" BIGINT,
  "payment_date" DATE NOT NULL,
  "amount" BIGINT NOT NULL,
  "method" VARCHAR(20) NOT NULL DEFAULT 'transfer',
  "reference_no" VARCHAR(100),
  "notes" TEXT,
  "recorded_by" BIGINT NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "client_payments_invoice_id_fkey"
    FOREIGN KEY ("invoice_id") REFERENCES "client_invoices"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "client_payments_cash_account_id_fkey"
    FOREIGN KEY ("cash_account_id") REFERENCES "cash_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "client_payments_recorded_by_fkey"
    FOREIGN KEY ("recorded_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "client_payments_invoice_id_idx" ON "client_payments"("invoice_id");

-- Transaksi Kas & Bank
CREATE TABLE IF NOT EXISTS "cash_transactions" (
  "id" BIGSERIAL PRIMARY KEY,
  "cash_account_id" BIGINT NOT NULL,
  "tx_date" DATE NOT NULL,
  "tx_type" VARCHAR(10) NOT NULL,
  "category" VARCHAR(30) NOT NULL,
  "amount" BIGINT NOT NULL,
  "description" VARCHAR(255) NOT NULL,
  "reference_no" VARCHAR(100),
  "invoice_id" BIGINT,
  "payroll_period_id" BIGINT,
  "recorded_by" BIGINT NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "cash_transactions_cash_account_id_fkey"
    FOREIGN KEY ("cash_account_id") REFERENCES "cash_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "cash_transactions_invoice_id_fkey"
    FOREIGN KEY ("invoice_id") REFERENCES "client_invoices"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "cash_transactions_payroll_period_id_fkey"
    FOREIGN KEY ("payroll_period_id") REFERENCES "payroll_periods"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "cash_transactions_recorded_by_fkey"
    FOREIGN KEY ("recorded_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "cash_transactions_cash_account_id_tx_date_idx" ON "cash_transactions"("cash_account_id", "tx_date");
CREATE INDEX IF NOT EXISTS "cash_transactions_tx_type_category_idx" ON "cash_transactions"("tx_type", "category");
