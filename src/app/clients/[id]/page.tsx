import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Building2, Mail, Phone, User } from "lucide-react";
import { prisma } from "@/lib/db";
import { hasAnyRole, requireSession } from "@/lib/auth";
import { INTERNAL_HO_CLIENT_CODE } from "@/lib/ho-placement";
import { AppShell } from "@/components/AppShell";
import { PageHeader } from "@/components/PageHeader";
import {
  ClientContractsManager,
  type ClientContractItem,
} from "@/components/clients/ClientContractsManager";
import { ClientPayStructuresManager } from "@/components/clients/ClientPayStructuresManager";

export const dynamic = "force-dynamic";

export default async function ClientDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireSession(["admin", "owner", "hr", "finance", "marketing"]);
  const canEdit = hasAnyRole(session, ["admin", "hr", "marketing"]);

  const { id: rawId } = await params;
  let clientId: bigint;
  try {
    clientId = BigInt(rawId);
  } catch {
    notFound();
  }

  const [client, payComponents] = await Promise.all([
    prisma.client.findFirst({
      where: {
        id: clientId,
        deletedAt: null,
        code: { not: INTERNAL_HO_CLIENT_CODE },
      },
      include: {
        contracts: {
          orderBy: { endDate: "desc" },
          include: {
            parentContract: { select: { id: true, contractNo: true } },
            rateCards: { orderBy: { id: "asc" } },
            _count: { select: { placements: true } },
          },
        },
        payStructures: {
          where: { placementId: null },
          orderBy: [{ componentId: "asc" }, { effectiveFrom: "desc" }],
          include: { component: true },
        },
        _count: {
          select: { placements: { where: { status: "aktif" } } },
        },
      },
    }),
    prisma.payComponent.findMany({
      orderBy: { id: "asc" },
      select: { id: true, code: true, name: true, kind: true },
    }),
  ]);

  if (!client) {
    notFound();
  }

  const contracts: ClientContractItem[] = client.contracts.map((ct) => ({
    id: ct.id.toString(),
    contractNo: ct.contractNo,
    docType: ct.docType,
    parentContractId: ct.parentContractId ? ct.parentContractId.toString() : null,
    parentContractNo: ct.parentContract?.contractNo ?? null,
    startDate: ct.startDate.toISOString(),
    endDate: ct.endDate.toISOString(),
    contractValue: ct.contractValue !== null ? ct.contractValue.toString() : null,
    headcountQuota: ct.headcountQuota,
    paymentTermsDays: ct.paymentTermsDays,
    feeType: ct.feeType as ClientContractItem["feeType"],
    feeValue: ct.feeValue.toString(),
    notes: ct.notes,
    rateCards: ct.rateCards.map((rc) => ({
      id: rc.id.toString(),
      position: rc.position,
      monthlyRate: rc.monthlyRate.toString(),
      quota: rc.quota,
    })),
    placementsCount: ct._count.placements,
  }));

  return (
    <AppShell
      session={session}
      breadcrumb={`Beranda / Client / ${client.name}`}
    >
      <div className="mx-auto max-w-6xl space-y-6">
        <PageHeader>
          <Link
            href="/clients"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-900"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Kembali ke Database Client</span>
          </Link>

          <div className="mt-3 flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
            <div className="flex items-start gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-white">
                <Building2 className="h-5 w-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-2xl font-semibold text-zinc-900">
                    {client.name}
                  </h1>
                  <span className="rounded bg-zinc-100 px-2 py-0.5 font-mono text-xs font-semibold text-zinc-700">
                    {client.code}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                      client.status === "aktif"
                        ? "bg-emerald-50 text-emerald-700"
                        : "bg-zinc-100 text-zinc-600"
                    }`}
                  >
                    {client.status === "aktif" ? "Aktif" : "Nonaktif"}
                  </span>
                </div>
                <p className="mt-1 text-sm text-zinc-500">
                  {client.address || "Alamat belum diisi"}
                  {client.npwp ? ` • NPWP: ${client.npwp}` : ""}
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-zinc-200 bg-white px-4 py-3 text-right">
              <div className="text-xs text-zinc-500">Penempatan Aktif</div>
              <div className="text-xl font-semibold text-zinc-900">
                {client._count.placements} karyawan
              </div>
            </div>
          </div>
        </PageHeader>

        <div className="grid grid-cols-1 gap-4 rounded-xl border border-zinc-200 bg-white p-5 sm:grid-cols-3">
          <div className="flex items-center gap-3">
            <User className="h-4 w-4 text-zinc-400" />
            <div>
              <div className="text-xs text-zinc-500">PIC Client</div>
              <div className="text-sm font-medium text-zinc-900">
                {client.picName || "-"}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Phone className="h-4 w-4 text-zinc-400" />
            <div>
              <div className="text-xs text-zinc-500">Telepon PIC</div>
              <div className="text-sm font-medium text-zinc-900">
                {client.picPhone || "-"}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <Mail className="h-4 w-4 text-zinc-400" />
            <div>
              <div className="text-xs text-zinc-500">Email PIC</div>
              <div className="text-sm font-medium text-zinc-900">
                {client.picEmail || "-"}
              </div>
            </div>
          </div>
        </div>

        <ClientContractsManager
          clientId={client.id.toString()}
          contracts={contracts}
          canEdit={canEdit}
        />

        <ClientPayStructuresManager
          clientId={client.id.toString()}
          structures={client.payStructures.map((ps) => ({
            id: ps.id.toString(),
            componentCode: ps.component.code,
            componentName: ps.component.name,
            kind: ps.component.kind,
            amount: ps.amount.toString(),
            effectiveFrom: ps.effectiveFrom.toISOString(),
          }))}
          components={payComponents}
          canEdit={hasAnyRole(session, ["admin", "hr", "finance"])}
        />
      </div>
    </AppShell>
  );
}
