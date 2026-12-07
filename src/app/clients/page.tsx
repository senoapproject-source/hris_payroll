import { prisma } from "@/lib/db";
import { hasAnyRole, requireSession } from "@/lib/auth";
import { INTERNAL_HO_CLIENT_CODE } from "@/lib/ho-placement";
import { AppShell } from "@/components/AppShell";
import {
  ClientsManager,
  type ClientListItem,
} from "@/components/clients/ClientsManager";

export const dynamic = "force-dynamic";

export default async function ClientsPage() {
  const session = await requireSession(["admin", "owner", "hr", "finance", "marketing", "manajer"]);
  const canEdit = hasAnyRole(session, ["admin", "hr", "marketing"]);

  const clients = await prisma.client.findMany({
    where: { deletedAt: null, code: { not: INTERNAL_HO_CLIENT_CODE } },
    orderBy: { name: "asc" },
    include: {
      _count: {
        select: {
          contracts: true,
          placements: { where: { status: "aktif" } },
        },
      },
      contracts: {
        orderBy: { endDate: "desc" },
        take: 1,
      },
    },
  });

  const serialized: ClientListItem[] = clients.map((c) => ({
    id: c.id.toString(),
    code: c.code,
    name: c.name,
    npwp: c.npwp,
    address: c.address,
    picName: c.picName,
    picPhone: c.picPhone,
    picEmail: c.picEmail,
    status: c.status,
    activePlacements: c._count.placements,
    totalContracts: c._count.contracts,
    latestContract: c.contracts[0]
      ? {
          id: c.contracts[0].id.toString(),
          contractNo: c.contracts[0].contractNo,
          startDate: c.contracts[0].startDate.toISOString(),
          endDate: c.contracts[0].endDate.toISOString(),
          feeType: c.contracts[0].feeType,
          feeValue: c.contracts[0].feeValue.toString(),
        }
      : null,
  }));

  return (
    <AppShell session={session} breadcrumb="Beranda / Client">
      <ClientsManager initialClients={serialized} canEdit={canEdit} />
    </AppShell>
  );
}
