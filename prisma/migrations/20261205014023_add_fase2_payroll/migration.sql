-- CreateTable
CREATE TABLE "rule_versions" (
    "id" BIGSERIAL NOT NULL,
    "rule_type" VARCHAR(30) NOT NULL,
    "rule_code" VARCHAR(60) NOT NULL,
    "value_numeric" DECIMAL(18,6),
    "value_json" JSONB,
    "effective_from" DATE NOT NULL,
    "effective_to" DATE,
    "source_ref" VARCHAR(255) NOT NULL,
    "verified_by" BIGINT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "rule_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pay_components" (
    "id" SMALLSERIAL NOT NULL,
    "code" VARCHAR(30) NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "kind" VARCHAR(10) NOT NULL,
    "is_taxable" BOOLEAN NOT NULL DEFAULT true,
    "is_bpjs_base" BOOLEAN NOT NULL DEFAULT false,
    "calc_method" VARCHAR(20) NOT NULL DEFAULT 'fixed',

    CONSTRAINT "pay_components_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "client_pay_structures" (
    "id" BIGSERIAL NOT NULL,
    "client_id" BIGINT NOT NULL,
    "placement_id" BIGINT,
    "component_id" SMALLINT NOT NULL,
    "amount" BIGINT NOT NULL,
    "effective_from" DATE NOT NULL,
    "effective_to" DATE,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "client_pay_structures_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "attendance_records" (
    "id" BIGSERIAL NOT NULL,
    "employee_id" BIGINT NOT NULL,
    "work_date" DATE NOT NULL,
    "status" VARCHAR(12) NOT NULL,
    "check_in" TIMESTAMPTZ(6),
    "check_out" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "attendance_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "leave_requests" (
    "id" BIGSERIAL NOT NULL,
    "employee_id" BIGINT NOT NULL,
    "leave_type" VARCHAR(20) NOT NULL,
    "start_date" DATE NOT NULL,
    "end_date" DATE NOT NULL,
    "total_days" SMALLINT NOT NULL,
    "reason" TEXT NOT NULL,
    "status" VARCHAR(12) NOT NULL DEFAULT 'pending',
    "decided_by" BIGINT,
    "decided_at" TIMESTAMPTZ(6),
    "decision_note" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "leave_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "overtime_records" (
    "id" BIGSERIAL NOT NULL,
    "employee_id" BIGINT NOT NULL,
    "work_date" DATE NOT NULL,
    "hours" DECIMAL(5,2) NOT NULL,
    "reason" TEXT,
    "status" VARCHAR(12) NOT NULL DEFAULT 'pending',
    "approved_by" BIGINT,
    "approved_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "overtime_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "loans" (
    "id" BIGSERIAL NOT NULL,
    "employee_id" BIGINT NOT NULL,
    "principal" BIGINT NOT NULL,
    "monthly_installment" BIGINT NOT NULL,
    "start_period" DATE NOT NULL,
    "remaining" BIGINT NOT NULL,
    "status" VARCHAR(12) NOT NULL DEFAULT 'aktif',
    "note" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "loans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_inputs" (
    "id" BIGSERIAL NOT NULL,
    "period_id" BIGINT NOT NULL,
    "employee_id" BIGINT NOT NULL,
    "component_id" SMALLINT NOT NULL,
    "amount" BIGINT NOT NULL,
    "source" VARCHAR(12) NOT NULL DEFAULT 'manual',
    "note" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payroll_inputs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_periods" (
    "id" BIGSERIAL NOT NULL,
    "client_id" BIGINT NOT NULL,
    "year" SMALLINT NOT NULL,
    "month" SMALLINT NOT NULL,
    "pay_date" DATE NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'draft',
    "locked_at" TIMESTAMPTZ(6),
    "locked_by" BIGINT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "payroll_periods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_runs" (
    "id" BIGSERIAL NOT NULL,
    "period_id" BIGINT NOT NULL,
    "revision_no" SMALLINT NOT NULL,
    "parent_run_id" BIGINT,
    "calculated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "calculated_by" BIGINT NOT NULL,
    "rule_snapshot" JSONB NOT NULL,

    CONSTRAINT "payroll_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_slips" (
    "id" BIGSERIAL NOT NULL,
    "run_id" BIGINT NOT NULL,
    "employee_id" BIGINT NOT NULL,
    "placement_id" BIGINT NOT NULL,
    "gross_total" BIGINT NOT NULL,
    "bpjs_employee_total" BIGINT NOT NULL,
    "bpjs_company_total" BIGINT NOT NULL,
    "pph21_total" BIGINT NOT NULL,
    "deduction_total" BIGINT NOT NULL,
    "take_home_pay" BIGINT NOT NULL,
    "slip_sent_at" TIMESTAMPTZ(6),

    CONSTRAINT "payroll_slips_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_slip_lines" (
    "id" BIGSERIAL NOT NULL,
    "slip_id" BIGINT NOT NULL,
    "component_id" SMALLINT NOT NULL,
    "amount" BIGINT NOT NULL,
    "calc_detail" JSONB,

    CONSTRAINT "payroll_slip_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payroll_approvals" (
    "id" BIGSERIAL NOT NULL,
    "run_id" BIGINT NOT NULL,
    "step" VARCHAR(20) NOT NULL,
    "decided_by" BIGINT NOT NULL,
    "decision" VARCHAR(10) NOT NULL,
    "note" TEXT,
    "decided_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payroll_approvals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bank_transfer_batches" (
    "id" BIGSERIAL NOT NULL,
    "period_id" BIGINT NOT NULL,
    "bank_format" VARCHAR(30) NOT NULL,
    "total_amount" BIGINT NOT NULL,
    "file_path" VARCHAR(255) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" BIGINT NOT NULL,

    CONSTRAINT "bank_transfer_batches_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "rule_versions_rule_type_rule_code_effective_from_idx" ON "rule_versions"("rule_type", "rule_code", "effective_from");

-- CreateIndex
CREATE UNIQUE INDEX "pay_components_code_key" ON "pay_components"("code");

-- CreateIndex
CREATE INDEX "client_pay_structures_client_id_effective_from_idx" ON "client_pay_structures"("client_id", "effective_from");

-- CreateIndex
CREATE INDEX "client_pay_structures_placement_id_idx" ON "client_pay_structures"("placement_id");

-- CreateIndex
CREATE INDEX "attendance_records_work_date_idx" ON "attendance_records"("work_date");

-- CreateIndex
CREATE UNIQUE INDEX "attendance_records_employee_id_work_date_key" ON "attendance_records"("employee_id", "work_date");

-- CreateIndex
CREATE INDEX "leave_requests_employee_id_status_idx" ON "leave_requests"("employee_id", "status");

-- CreateIndex
CREATE INDEX "leave_requests_start_date_end_date_idx" ON "leave_requests"("start_date", "end_date");

-- CreateIndex
CREATE INDEX "overtime_records_employee_id_work_date_idx" ON "overtime_records"("employee_id", "work_date");

-- CreateIndex
CREATE INDEX "overtime_records_status_idx" ON "overtime_records"("status");

-- CreateIndex
CREATE INDEX "loans_employee_id_status_idx" ON "loans"("employee_id", "status");

-- CreateIndex
CREATE INDEX "payroll_inputs_period_id_employee_id_idx" ON "payroll_inputs"("period_id", "employee_id");

-- CreateIndex
CREATE INDEX "payroll_periods_year_month_status_idx" ON "payroll_periods"("year", "month", "status");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_periods_client_id_year_month_key" ON "payroll_periods"("client_id", "year", "month");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_runs_period_id_revision_no_key" ON "payroll_runs"("period_id", "revision_no");

-- CreateIndex
CREATE INDEX "payroll_slips_run_id_idx" ON "payroll_slips"("run_id");

-- CreateIndex
CREATE INDEX "payroll_slips_employee_id_idx" ON "payroll_slips"("employee_id");

-- CreateIndex
CREATE UNIQUE INDEX "payroll_slips_run_id_employee_id_key" ON "payroll_slips"("run_id", "employee_id");

-- CreateIndex
CREATE INDEX "payroll_slip_lines_slip_id_idx" ON "payroll_slip_lines"("slip_id");

-- CreateIndex
CREATE INDEX "payroll_approvals_run_id_step_idx" ON "payroll_approvals"("run_id", "step");

-- CreateIndex
CREATE INDEX "bank_transfer_batches_period_id_idx" ON "bank_transfer_batches"("period_id");

-- AddForeignKey
ALTER TABLE "rule_versions" ADD CONSTRAINT "rule_versions_verified_by_fkey" FOREIGN KEY ("verified_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_pay_structures" ADD CONSTRAINT "client_pay_structures_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_pay_structures" ADD CONSTRAINT "client_pay_structures_placement_id_fkey" FOREIGN KEY ("placement_id") REFERENCES "placements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_pay_structures" ADD CONSTRAINT "client_pay_structures_component_id_fkey" FOREIGN KEY ("component_id") REFERENCES "pay_components"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attendance_records" ADD CONSTRAINT "attendance_records_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "leave_requests" ADD CONSTRAINT "leave_requests_decided_by_fkey" FOREIGN KEY ("decided_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "overtime_records" ADD CONSTRAINT "overtime_records_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "overtime_records" ADD CONSTRAINT "overtime_records_approved_by_fkey" FOREIGN KEY ("approved_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "loans" ADD CONSTRAINT "loans_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_inputs" ADD CONSTRAINT "payroll_inputs_period_id_fkey" FOREIGN KEY ("period_id") REFERENCES "payroll_periods"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_inputs" ADD CONSTRAINT "payroll_inputs_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_inputs" ADD CONSTRAINT "payroll_inputs_component_id_fkey" FOREIGN KEY ("component_id") REFERENCES "pay_components"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_periods" ADD CONSTRAINT "payroll_periods_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_periods" ADD CONSTRAINT "payroll_periods_locked_by_fkey" FOREIGN KEY ("locked_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_runs" ADD CONSTRAINT "payroll_runs_period_id_fkey" FOREIGN KEY ("period_id") REFERENCES "payroll_periods"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_runs" ADD CONSTRAINT "payroll_runs_parent_run_id_fkey" FOREIGN KEY ("parent_run_id") REFERENCES "payroll_runs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_runs" ADD CONSTRAINT "payroll_runs_calculated_by_fkey" FOREIGN KEY ("calculated_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_slips" ADD CONSTRAINT "payroll_slips_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "payroll_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_slips" ADD CONSTRAINT "payroll_slips_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_slips" ADD CONSTRAINT "payroll_slips_placement_id_fkey" FOREIGN KEY ("placement_id") REFERENCES "placements"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_slip_lines" ADD CONSTRAINT "payroll_slip_lines_slip_id_fkey" FOREIGN KEY ("slip_id") REFERENCES "payroll_slips"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_slip_lines" ADD CONSTRAINT "payroll_slip_lines_component_id_fkey" FOREIGN KEY ("component_id") REFERENCES "pay_components"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_approvals" ADD CONSTRAINT "payroll_approvals_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "payroll_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payroll_approvals" ADD CONSTRAINT "payroll_approvals_decided_by_fkey" FOREIGN KEY ("decided_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bank_transfer_batches" ADD CONSTRAINT "bank_transfer_batches_period_id_fkey" FOREIGN KEY ("period_id") REFERENCES "payroll_periods"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bank_transfer_batches" ADD CONSTRAINT "bank_transfer_batches_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
