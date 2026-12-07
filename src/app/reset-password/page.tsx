import { inspectResetToken } from "@/lib/tokens";
import { ResetPasswordClient } from "@/components/auth/ResetPasswordClient";

export const dynamic = "force-dynamic";

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token = "" } = await searchParams;
  const inspected = await inspectResetToken(token);

  return (
    <ResetPasswordClient
      token={token}
      tokenStatus={inspected.status}
      userName={inspected.userName}
    />
  );
}
