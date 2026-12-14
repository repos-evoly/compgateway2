"use client";

export const dynamic = "force-dynamic";

import React, { useEffect, useState } from "react";
import { useRouter, useParams } from "next/navigation";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Formik, Form } from "formik";
import { FaUpload, FaCloudUploadAlt } from "react-icons/fa";

import AuthHeader from "../../../components/AuthHeader";
import UploadCategory from "../../components/UploadCategory";
import SubmitButton from "@/app/components/FormUI/SubmitButton";
import ErrorOrSuccessModal from "@/app/auth/components/ErrorOrSuccessModal";
import StatusMessage from "../../components/StatusMessage"; // <-- Import your reusable component

import {
  uploadDocuments,
  getCompletionDocuments,
  deleteAttachment,
} from "../../services";
import ExistingAttachmentsList from "../../components/ExistingAttachmentsList";

import type { TAttachment } from "../../types";

export default function IDUploadPage() {
  const router = useRouter();
  const { id: companyCode } = useParams<{ id: string }>();
  const t = useTranslations("companySignIn");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  type FormValues = {
    passportFiles: File[];
    birthCertificateFiles: File[];
  };

  // State for existing attachments
  const [attachments, setAttachments] = useState<TAttachment[]>([]);
  const [loadingAttachments, setLoadingAttachments] = useState<boolean>(true);
  const [attachmentsError, setAttachmentsError] = useState(false);

  // Modal state
  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const [modalSuccess, setModalSuccess] = useState<boolean>(false);
  const [modalTitle, setModalTitle] = useState<string>("");
  const [modalMessage, setModalMessage] = useState<string>("");

  const handleCloseModal = () => {
    setModalOpen(false);
  };

  const handleConfirmModal = () => {
    setModalOpen(false);
    router.push("/auth/login");
  };

  // Fetch existing attachments on mount
  useEffect(() => {
    let cancelled = false;
    setLoadingAttachments(true);
    setAttachmentsError(false);
    setStatusMessage(null);
    async function fetchAttachments() {
      try {
        const data = await getCompletionDocuments(companyCode);
        if (!cancelled) {
          setAttachments(data.attachments);
          setStatusMessage(data.registrationStatusMessage ?? null);
        }
      } catch {
        if (!cancelled) setAttachmentsError(true);
      } finally {
        if (!cancelled) setLoadingAttachments(false);
      }
    }

    fetchAttachments();
    return () => { cancelled = true; };
  }, [companyCode]);

  // Delete attachment
  const handleDeleteAttachment = async (attachmentId: string) => {
    try {
      await deleteAttachment(companyCode, attachmentId, true);
      setAttachments((prev) => prev.filter((att) => att.id !== attachmentId));
      alert("تم حذف المرفق بنجاح");
    } catch (err) {
      console.error("Failed to delete attachment:", err);
      alert("حدث خطأ أثناء حذف المرفق. يرجى المحاولة مرة أخرى.");
    }
  };

  if (loadingAttachments) return <div className="m-auto">{t("loading")}</div>;
  if (attachmentsError) return (
    <div className="m-auto rounded-lg bg-white p-6">
      <p>{t("completionUnavailable")}</p>
      <Link className="underline" href="/auth/login">{t("backToLogin")}</Link>
    </div>
  );

  return (
    <div className="w-full">
      <AuthHeader
        title="تحميل المستندات"
        subtitle="سيتم إرسال هذه المستندات إلى البنك للمراجعة"
        icon={<FaUpload />}
      />

      {statusMessage && <StatusMessage message={statusMessage} />}
      <ExistingAttachmentsList attachments={attachments} onDelete={handleDeleteAttachment} />

      <Formik<FormValues>
        initialValues={{
          passportFiles: [],
          birthCertificateFiles: [],
        }}
        onSubmit={async (values) => {
          try {
            await uploadDocuments(
              companyCode,
              "",
              values.passportFiles,
              values.birthCertificateFiles,
              true
            );
            setModalTitle("تم رفع المستندات");
            setModalMessage(
              "تم رفع المستندات بنجاح. هل تود الذهاب لصفحة تسجيل الدخول؟"
            );
            setModalSuccess(true);
            setModalOpen(true);
          } catch (error) {
            console.error("Error uploading documents:", error);
            setModalTitle("خطأ أثناء الرفع");
            setModalMessage("فشل في رفع المستندات. الرجاء المحاولة مرة أخرى.");
            setModalSuccess(false);
            setModalOpen(true);
          }
        }}
      >
        {({ values, setFieldValue }) => {
          const noFilesSelected =
            values.passportFiles.length === 0 &&
            values.birthCertificateFiles.length === 0;

          return (
            <Form className="w-full p-6 space-y-2" dir="rtl">
              <div className="mb-4 flex justify-end bg-info-dark p-3 rounded-xl">
                <SubmitButton
                  title="رفع المستندات والمتابعة"
                  Icon={FaCloudUploadAlt}
                  color="info-dark"
                  fullWidth={false}
                  disabled={noFilesSelected}
                />
              </div>

              <div className="flex flex-col lg:flex-row gap-8">
                {/* Passport Section */}
                <div className="flex-1">
                  <UploadCategory
                    title="جواز السفر"
                    subtitle="Passport Documentation"
                    description="يرجى رفع صور واضحة لجميع صفحات جواز السفر. تأكد من وضوح النص والصور."
                    files={values.passportFiles}
                    onChangeFiles={(newFiles) =>
                      setFieldValue("passportFiles", newFiles)
                    }
                  />
                </div>

                {/* Birth Certificate Section */}
                <div className="flex-1">
                  <UploadCategory
                    title="شهادة الميلاد المصدقة"
                    subtitle="Certified Birth Certificate"
                    description="يرجى رفع صور واضحة لشهادة الميلاد المصدقة من الجهات الرسمية."
                    files={values.birthCertificateFiles}
                    onChangeFiles={(newFiles) =>
                      setFieldValue("birthCertificateFiles", newFiles)
                    }
                  />
                </div>
              </div>
            </Form>
          );
        }}
      </Formik>

      <Link className="underline" href="/auth/login">{t("backToLogin")}</Link>
      <ErrorOrSuccessModal
        isOpen={modalOpen}
        isSuccess={modalSuccess}
        title={modalTitle}
        message={modalMessage}
        onClose={handleCloseModal}
        onConfirm={handleConfirmModal}
      />
    </div>
  );
}
