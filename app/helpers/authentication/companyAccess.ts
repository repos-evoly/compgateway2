export type CompanyAccessDecision = {
  status: string;
  message?: string | null;
  companyCode?: string | null;
  completion?: "documents" | "information" | null;
  profile?: {
    accounts: string[];
    isCompanyAdmin: boolean;
    permissions: string[];
    servicePackageId: number;
    enabledTransactionCategories: string[];
  } | null;
};

export const companyProfileCookies = [
  "statementAccounts", "isCompanyAdmin", "companyCode", "permissions",
  "servicePackageId", "enabledTransactionCategories", "userId",
] as const;

export type CompanyAccessNotice =
  | "missingDocuments" | "missingInformation" | "missingKyc" | "underReview"
  | "rejected" | "inactiveUser" | "companyUnavailable";

export function companyAccessTarget(access: CompanyAccessDecision, locale: "en" | "ar"):
  { path: string } | { notice: CompanyAccessNotice } {
  const status = access.status.trim().toLowerCase();
  const code = access.companyCode ? encodeURIComponent(access.companyCode) : null;
  if (status === "approved" && access.profile) return { path: `/${locale}/dashboard` };
  if (status === "missingsdocuments" || status === "missingdocuments") {
    if (code && access.completion === "documents") return { path: `/auth/register/uploadDocuments/${code}` };
    return { notice: "missingDocuments" };
  }
  if (status === "missinginformation") {
    if (code && access.completion === "information") return { path: `/auth/register/${code}` };
    return { notice: "missingInformation" };
  }
  if (status === "missingkyc") return { notice: "missingKyc" };
  if (status === "underreview") return { notice: "underReview" };
  if (status === "rejected") return { notice: "rejected" };
  if (status === "inactiveuser") return { notice: "inactiveUser" };
  return { notice: "companyUnavailable" };
}
