import { redirect } from "next/navigation";
import { getSession, hasAnyRole } from "@/lib/auth";
import {
  getAllNumberingConfigs,
  isInitialSetupCompleted,
} from "@/lib/numbering";
import { getCompanyProfile } from "@/lib/company";
import { InitialSetupForm } from "@/components/setup/InitialSetupForm";

export const dynamic = "force-dynamic";

export default async function SetupPage() {
  const session = await getSession();
  if (!session) {
    redirect("/login");
  }

  const alreadyDone = await isInitialSetupCompleted();
  if (alreadyDone) {
    redirect("/");
  }

  const [configs, companyProfile] = await Promise.all([
    getAllNumberingConfigs(),
    getCompanyProfile(),
  ]);
  const canConfigure = hasAnyRole(session, ["admin", "hr"]);

  return (
    <InitialSetupForm
      initialCompany={companyProfile}
      initialConfigs={configs}
      userName={session.name}
      canConfigure={canConfigure}
    />
  );
}
