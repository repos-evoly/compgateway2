"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { useTranslations } from "next-intl";
import RegisterForm from "../components/RegisterForm";
import StatusMessage from "../components/StatusMessage";
import { editCompanyInfo, getCompanyRegistrationInfoByCode } from "../services";
import type { TCompanyRegistrationInfo, TEditCompanyInfoPayload, TKycResponse } from "../types";

export default function CompanyInformationCompletionPage() {
  const { id: companyCode } = useParams<{ id: string }>();
  const t = useTranslations("companySignIn");
  const [company, setCompany] = useState<TCompanyRegistrationInfo | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setCompany(null);
    setLoadFailed(false);
    setSaved(false);
    setSaveFailed(false);
    getCompanyRegistrationInfoByCode(companyCode).then((data) => {
      if (!cancelled) setCompany(data);
    }, () => {
      if (!cancelled) setLoadFailed(true);
    });
    return () => { cancelled = true; };
  }, [companyCode]);

  const backToLogin = <Link className="underline" href="/auth/login">{t("backToLogin")}</Link>;
  if (loadFailed || saved) return (
    <div className="m-auto rounded-lg bg-white p-6">
      <p>{t(saved ? "informationSaved" : "completionUnavailable")}</p>
      {backToLogin}
    </div>
  );
  if (!company) return <div className="m-auto">{t("loading")}</div>;

  const kycData: TKycResponse["data"] = {
    companyId: company.code,
    branchId: company.kycBranchId ?? "",
    legalCompanyName: company.kycLegalCompanyName ?? "",
    legalCompanyNameLT: company.kycLegalCompanyNameLt ?? "",
    mobile: company.kycMobile ?? "",
    nationality: company.kycNationality ?? "",
    nationalityEN: "",
    nationalityCode: "",
    street: null,
    district: null,
    buildingNumber: null,
    city: company.kycCity ?? "",
    branchName: company.kycBranchId ?? "",
  };

  const submit = async ({ firstName, lastName, phone }: TEditCompanyInfoPayload) => {
    setSaveFailed(false);
    try {
      await editCompanyInfo(companyCode, { firstName, lastName, phone });
      setSaved(true);
    } catch {
      setSaveFailed(true);
    }
  };

  return (
    <div className="m-auto">
      {company.registrationStatusMessage && <StatusMessage message={company.registrationStatusMessage} />}
      {saveFailed && <p role="alert">{t("saveFailed")}</p>}
      <RegisterForm kycData={kycData} onSubmit={submit} showLimitedFields
        initialValues={company.adminContact} submitButtonLabel={t("saveInformation")} />
      {backToLogin}
    </div>
  );
}
