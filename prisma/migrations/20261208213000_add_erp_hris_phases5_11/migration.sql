-- Fase 5–11 Unified ERP & HRIS Hardening Migration

-- 1. User Sessions & Login Rate Limiting (Fase 7)
CREATE TABLE "user_sessions" (
    "id" BIGSERIAL NOT NULL,
    "user_id" BIGINT NOT NULL,
    "token_hash" VARCHAR(64) NOT NULL,
    "ip_address" VARCHAR(64),
    "user_agent" VARCHAR(255),
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "revoked_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "user_sessions_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "user_sessions_token_hash_key" ON "user_sessions"("token_hash");
CREATE INDEX "user_sessions_user_id_revoked_at_idx" ON "user_sessions"("user_id", "revoked_at");
CREATE INDEX "user_sessions_expires_at_idx" ON "user_sessions"("expires_at");
ALTER TABLE "user_sessions" ADD CONSTRAINT "user_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "login_attempts" (
    "id" BIGSERIAL NOT NULL,
    "email" VARCHAR(160) NOT NULL,
    "ip_address" VARCHAR(64),
    "succeeded" BOOLEAN NOT NULL DEFAULT false,
    "attempted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "login_attempts_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "login_attempts_email_attempted_at_idx" ON "login_attempts"("email", "attempted_at");
CREATE INDEX "login_attempts_ip_address_attempted_at_idx" ON "login_attempts"("ip_address", "attempted_at");

-- 2. Audit Logs Append-Only Trigger (Fase 6.3)
CREATE OR REPLACE FUNCTION prevent_audit_log_mutation()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION 'Tabel audit_logs bersifat append-only dan tidak dapat diubah atau dihapus.';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_audit_logs_immutable ON "audit_logs";
CREATE TRIGGER trg_audit_logs_immutable
BEFORE UPDATE OR DELETE ON "audit_logs"
FOR EACH ROW EXECUTE FUNCTION prevent_audit_log_mutation();

-- 3. Employee Hierarchy, Offboarding & Documents (Fase 7.2 & 9)
ALTER TABLE "employees"
    ADD COLUMN "manager_id" BIGINT,
    ADD COLUMN "department" VARCHAR(80),
    ADD COLUMN "emergency_contact_name" VARCHAR(120),
    ADD COLUMN "emergency_contact_phone" VARCHAR(30),
    ADD COLUMN "resign_date" DATE,
    ADD COLUMN "resign_reason" TEXT;
CREATE INDEX "employees_manager_id_idx" ON "employees"("manager_id");
ALTER TABLE "employees" ADD CONSTRAINT "employees_manager_id_fkey" FOREIGN KEY ("manager_id") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "employee_documents"
    ADD COLUMN "title" VARCHAR(160),
    ADD COLUMN "file_data_url" TEXT;

-- 4. Compensation History & Leave Balances (Fase 5.1 & 5.2)
CREATE TABLE "employee_compensations" (
    "id" BIGSERIAL NOT NULL,
    "employee_id" BIGINT NOT NULL,
    "effective_from" DATE NOT NULL,
    "base_salary" BIGINT NOT NULL,
    "allowance_position" BIGINT NOT NULL DEFAULT 0,
    "allowance_transport" BIGINT NOT NULL DEFAULT 0,
    "allowance_meal" BIGINT NOT NULL DEFAULT 0,
    "allowance_other" BIGINT NOT NULL DEFAULT 0,
    "reason" VARCHAR(255) NOT NULL,
    "sk_number" VARCHAR(80),
    "status" VARCHAR(20) NOT NULL DEFAULT 'pending',
    "created_by" BIGINT NOT NULL,
    "approved_by" BIGINT,
    "approved_at" TIMESTAMPTZ(6),
    "rejection_note" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "employee_compensations_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "employee_compensations_employee_id_status_effective_from_idx" ON "employee_compensations"("employee_id", "status", "effective_from");
ALTER TABLE "employee_compensations" ADD CONSTRAINT "employee_compensations_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "employee_compensations" ADD CONSTRAINT "employee_compensations_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "employee_compensations" ADD CONSTRAINT "employee_compensations_approved_by_fkey" FOREIGN KEY ("approved_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "leave_balances" (
    "id" BIGSERIAL NOT NULL,
    "employee_id" BIGINT NOT NULL,
    "year" SMALLINT NOT NULL,
    "quota_days" SMALLINT NOT NULL DEFAULT 12,
    "carried_over_days" SMALLINT NOT NULL DEFAULT 0,
    "used_days" SMALLINT NOT NULL DEFAULT 0,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "leave_balances_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "leave_balances_employee_id_year_key" ON "leave_balances"("employee_id", "year");
ALTER TABLE "leave_balances" ADD CONSTRAINT "leave_balances_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 5. Overtime Holiday Type, Full Loan Lifecycle & Payroll Period Types (Fase 5.2, 5.3, 5.4, 5.5)
ALTER TABLE "overtime_records" ADD COLUMN "day_type" VARCHAR(20) NOT NULL DEFAULT 'workday';

ALTER TABLE "loans"
    ADD COLUMN "approval_status" VARCHAR(20) NOT NULL DEFAULT 'approved',
    ADD COLUMN "approved_by" BIGINT,
    ADD COLUMN "approved_at" TIMESTAMPTZ(6),
    ADD COLUMN "disbursed_cash_tx_id" BIGINT;
ALTER TABLE "loans" ADD CONSTRAINT "loans_approved_by_fkey" FOREIGN KEY ("approved_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "payroll_periods"
    ADD COLUMN "period_type" VARCHAR(20) NOT NULL DEFAULT 'regular',
    ADD COLUMN "disbursed_at" TIMESTAMPTZ(6);
DROP INDEX IF EXISTS "payroll_periods_client_id_year_month_key";
CREATE UNIQUE INDEX "payroll_periods_client_id_year_month_period_type_key" ON "payroll_periods"("client_id", "year", "month", "period_type");

CREATE TABLE "loan_payments" (
    "id" BIGSERIAL NOT NULL,
    "loan_id" BIGINT NOT NULL,
    "period_id" BIGINT NOT NULL,
    "amount" BIGINT NOT NULL,
    "paid_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "loan_payments_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "loan_payments_loan_id_period_id_key" ON "loan_payments"("loan_id", "period_id");
CREATE INDEX "loan_payments_period_id_idx" ON "loan_payments"("period_id");
ALTER TABLE "loan_payments" ADD CONSTRAINT "loan_payments_loan_id_fkey" FOREIGN KEY ("loan_id") REFERENCES "loans"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "loan_payments" ADD CONSTRAINT "loan_payments_period_id_fkey" FOREIGN KEY ("period_id") REFERENCES "payroll_periods"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 6. Invoice Tax Fields & Cash Reversal (Fase 6 & 8)
ALTER TABLE "client_invoices"
    ADD COLUMN "ppn_base_mode" VARCHAR(20) NOT NULL DEFAULT 'full',
    ADD COLUMN "pph23_rate_bps" SMALLINT NOT NULL DEFAULT 0,
    ADD COLUMN "pph23_amount" BIGINT NOT NULL DEFAULT 0,
    ADD COLUMN "faktur_pajak_no" VARCHAR(40);

ALTER TABLE "cash_transactions"
    ADD COLUMN "reversal_of_id" BIGINT,
    ADD COLUMN "is_reversed" BOOLEAN NOT NULL DEFAULT false;
CREATE UNIQUE INDEX "cash_transactions_reversal_of_id_key" ON "cash_transactions"("reversal_of_id");
ALTER TABLE "cash_transactions" ADD CONSTRAINT "cash_transactions_reversal_of_id_fkey" FOREIGN KEY ("reversal_of_id") REFERENCES "cash_transactions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 7. Statutory Tax/BPJS Remittances & General Ledger Double-Entry Accounting (Fase 8 & 10)
CREATE TABLE "statutory_remittances" (
    "id" BIGSERIAL NOT NULL,
    "payroll_period_id" BIGINT NOT NULL,
    "remittance_type" VARCHAR(30) NOT NULL,
    "due_date" DATE NOT NULL,
    "amount" BIGINT NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'unpaid',
    "billing_code" VARCHAR(60),
    "ntpn_or_ref" VARCHAR(80),
    "paid_date" DATE,
    "cash_account_id" BIGINT,
    "recorded_by" BIGINT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "statutory_remittances_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "statutory_remittances_payroll_period_id_remittance_type_key" ON "statutory_remittances"("payroll_period_id", "remittance_type");
CREATE INDEX "statutory_remittances_status_due_date_idx" ON "statutory_remittances"("status", "due_date");
ALTER TABLE "statutory_remittances" ADD CONSTRAINT "statutory_remittances_payroll_period_id_fkey" FOREIGN KEY ("payroll_period_id") REFERENCES "payroll_periods"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "statutory_remittances" ADD CONSTRAINT "statutory_remittances_cash_account_id_fkey" FOREIGN KEY ("cash_account_id") REFERENCES "cash_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "statutory_remittances" ADD CONSTRAINT "statutory_remittances_recorded_by_fkey" FOREIGN KEY ("recorded_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "chart_of_accounts" (
    "id" BIGSERIAL NOT NULL,
    "code" VARCHAR(20) NOT NULL,
    "name" VARCHAR(140) NOT NULL,
    "account_type" VARCHAR(20) NOT NULL,
    "normal_balance" VARCHAR(10) NOT NULL,
    "accurate_code" VARCHAR(30),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "chart_of_accounts_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "chart_of_accounts_code_key" ON "chart_of_accounts"("code");
CREATE INDEX "chart_of_accounts_account_type_is_active_idx" ON "chart_of_accounts"("account_type", "is_active");

CREATE TABLE "journal_entries" (
    "id" BIGSERIAL NOT NULL,
    "entry_no" VARCHAR(60) NOT NULL,
    "entry_date" DATE NOT NULL,
    "description" VARCHAR(255) NOT NULL,
    "source_type" VARCHAR(30) NOT NULL,
    "source_id" VARCHAR(64),
    "status" VARCHAR(20) NOT NULL DEFAULT 'posted',
    "reversed_by_id" BIGINT,
    "created_by" BIGINT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "journal_entries_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "journal_entries_entry_no_key" ON "journal_entries"("entry_no");
CREATE INDEX "journal_entries_entry_date_status_idx" ON "journal_entries"("entry_date", "status");
CREATE INDEX "journal_entries_source_type_source_id_idx" ON "journal_entries"("source_type", "source_id");
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "journal_lines" (
    "id" BIGSERIAL NOT NULL,
    "journal_id" BIGINT NOT NULL,
    "account_id" BIGINT NOT NULL,
    "debit" BIGINT NOT NULL DEFAULT 0,
    "credit" BIGINT NOT NULL DEFAULT 0,
    "memo" VARCHAR(255),
    CONSTRAINT "journal_lines_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "journal_lines_journal_id_idx" ON "journal_lines"("journal_id");
CREATE INDEX "journal_lines_account_id_idx" ON "journal_lines"("account_id");
ALTER TABLE "journal_lines" ADD CONSTRAINT "journal_lines_journal_id_fkey" FOREIGN KEY ("journal_id") REFERENCES "journal_entries"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "journal_lines" ADD CONSTRAINT "journal_lines_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "chart_of_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
