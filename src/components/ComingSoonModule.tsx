import { Clock } from "lucide-react";
import { requireSession } from "@/lib/auth";
import { AppShell } from "@/components/AppShell";

export async function ComingSoonModule({
  title,
  breadcrumb,
  phase,
  description,
}: {
  title: string;
  breadcrumb: string;
  phase: string;
  description: string;
}) {
  const session = await requireSession();

  return (
    <AppShell session={session} breadcrumb={breadcrumb}>
      <div className="mx-auto max-w-3xl py-12">
        <div className="rounded-2xl border border-zinc-200 bg-white p-8 text-center shadow-xs">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-zinc-100 text-zinc-700">
            <Clock className="h-6 w-6" />
          </div>
          <span className="mt-4 inline-flex rounded-full bg-zinc-100 px-3 py-1 text-xs font-semibold text-zinc-700">
            Jadwal Roadmap: {phase}
          </span>
          <h1 className="mt-3 text-xl font-semibold text-zinc-900">{title}</h1>
          <p className="mx-auto mt-2 max-w-md text-sm text-zinc-500">
            {description}
          </p>
        </div>
      </div>
    </AppShell>
  );
}
