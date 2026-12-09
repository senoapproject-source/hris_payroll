import { redirect } from "next/navigation";
import { AppShell } from "@/components/AppShell";
import { hasAnyRole, requireSession } from "@/lib/auth";
import { PayrollVerificationQueue } from "@/components/employees/PayrollVerificationQueue";
import { PageHeader } from "@/components/PageHeader";

export const dynamic = "force-dynamic";

export default async function VerifikasiPayrollPage() {
  const session = await requireSession();
  if (!hasAnyRole(session, ["admin", "owner", "finance", "hr"])) {
    redirect("/portal");
  }

  const canVerify = hasAnyRole(session, ["admin", "finance", "owner"]);

  return (
    <AppShell session={session} breadcrumb="Keuangan / Verifikasi Payroll">
      <div className="mx-auto max-w-6xl space-y-6">
        <PageHeader>
          <h1 className="text-xl font-bold tracking-tight text-zinc-900">
            Verifikasi Data Payroll Karyawan
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            Pengecekan satu layar oleh Finance atas gaji awal, rekening bank,
            PTKP, NPWP, BPJS, dan kesesuaian rate card sebelum karyawan masuk
            persetujuan payroll.
          </p>
        </PageHeader>

        <PayrollVerificationQueue canVerify={canVerify} />
      </div>
    </AppShell>
  );
}
