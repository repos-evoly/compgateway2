"use client";

import { useCallback, useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";

import ErrorOrSuccessModal from "@/app/auth/components/ErrorOrSuccessModal";
import CrudDataGrid from "@/app/components/CrudDataGrid/CrudDataGrid";
import type { DataGridColumn } from "@/types";

import ApproveExecutionModal from "./components/ApproveExecutionModal";
import LyPayRowActions, {
  type LyPayActionName,
} from "./components/LyPayRowActions";
import LyPayStatusBadge from "./components/LyPayStatusBadge";
import { formatLyPayAmount, formatLyPayDateTime } from "./formatters";
import {
  canApproveLyPayTransfer,
  canCreateLyPayTransfer,
} from "./permissions";
import {
  approveLyPayTransfer,
  getLyPayTransfers,
  refreshLyPayTransferStatus,
} from "./services";
import type { LyPayTransfer } from "./types";
import { useTransferFeedback } from "../external/useTransferFeedback";

const PAGE_SIZE = 10;

type ActiveAction = {
  transferId: number;
  name: Exclude<LyPayActionName, null>;
} | null;

export default function LyPayTransfersPage() {
  const t = useTranslations("lyPayTransfer");
  const locale = useLocale();
  const router = useRouter();

  const [transfers, setTransfers] = useState<LyPayTransfer[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [searchTerm, setSearchTerm] = useState("");
  const [loading, setLoading] = useState(true);
  const [canCreate, setCanCreate] = useState(false);
  const [canApprove, setCanApprove] = useState(false);
  const [activeAction, setActiveAction] = useState<ActiveAction>(null);
  const [approvalTarget, setApprovalTarget] =
    useState<LyPayTransfer | null>(null);
  const { notice, setNotice, closeNotice, downloadingIds, downloadReceipt, showActionResult } =
    useTransferFeedback("lypay");

  useEffect(() => {
    setCanCreate(canCreateLyPayTransfer());
    setCanApprove(canApproveLyPayTransfer());
  }, []);

  const fetchTransfers = useCallback(async () => {
    setLoading(true);
    try {
      const result = await getLyPayTransfers(
        currentPage,
        PAGE_SIZE,
        searchTerm
      );
      setTransfers(result.data);
      setTotalPages(result.totalPages);
    } catch (error) {
      setNotice({
        isOpen: true,
        isSuccess: false,
        title: t("errors.fetchTitle"),
        message: error instanceof Error ? error.message : t("errors.unknown"),
      });
    } finally {
      setLoading(false);
    }
  }, [currentPage, searchTerm, setNotice, t]);

  useEffect(() => {
    void fetchTransfers();
  }, [fetchTransfers]);

  const updateTransfer = (updated: LyPayTransfer) => {
    setTransfers((current) =>
      current.map((transfer) =>
        transfer.id === updated.id ? updated : transfer
      )
    );
  };

  const approveTransfer = async () => {
    if (!approvalTarget || activeAction) return;
    const transferId = approvalTarget.id;
    setActiveAction({ transferId, name: "approve" });
    try {
      const updated = await approveLyPayTransfer(transferId);
      updateTransfer(updated);
      setApprovalTarget(null);
      showActionResult(updated);
    } catch (error) {
      setApprovalTarget(null);
      setNotice({
        isOpen: true,
        isSuccess: false,
        title: t("errors.approveTitle"),
        message: error instanceof Error ? error.message : t("errors.unknown"),
      });
    } finally {
      setActiveAction(null);
    }
  };

  const refreshTransfer = async (transfer: LyPayTransfer) => {
    if (activeAction) return;
    setActiveAction({ transferId: transfer.id, name: "refresh" });
    try {
      const updated = await refreshLyPayTransferStatus(transfer.id);
      updateTransfer(updated);
      showActionResult(updated);
    } catch (error) {
      setNotice({
        isOpen: true,
        isSuccess: false,
        title: t("errors.refreshTitle"),
        message: error instanceof Error ? error.message : t("errors.unknown"),
      });
    } finally {
      setActiveAction(null);
    }
  };

  const columns: DataGridColumn[] = [
      { key: "referenceNo", label: t("columns.reference") },
      {
        key: "createdAt",
        label: t("columns.requestedAt"),
        renderCell: (row: LyPayTransfer) =>
          formatLyPayDateTime(row.createdAt, locale),
      },
      { key: "fromAccount", label: t("fields.fromAccount") },
      { key: "toInstitutionName", label: t("fields.toBank") },
      { key: "toAccount", label: t("fields.toAccount") },
      { key: "toAccountName", label: t("columns.recipientName") },
      {
        key: "amount",
        label: t("fields.amount"),
        renderCell: (row: LyPayTransfer) =>
          `${formatLyPayAmount(row.amount, locale)} ${row.currency}`,
      },
      { key: "createdByName", label: t("columns.createdBy") },
      {
        key: "status",
        label: t("columns.status"),
        renderCell: (row: LyPayTransfer) => (
          <LyPayStatusBadge status={row.status} />
        ),
      },
      {
        key: "actions",
        label: t("columns.actions"),
        renderCell: (row: LyPayTransfer) => (
          <LyPayRowActions
            transfer={row}
            canApprove={canApprove && row.canApprove}
            loadingAction={
              activeAction?.transferId === row.id ? activeAction.name : null
            }
            isDownloadingReceipt={downloadingIds.has(row.id)}
            onView={() =>
              router.push(`/${locale}/transfers/lypay/${row.id}`)
            }
            onApprove={() => setApprovalTarget(row)}
            onRefresh={() => void refreshTransfer(row)}
            onDownloadReceipt={() => void downloadReceipt(row)}
          />
        ),
      },
    ];

  return (
    <div className="p-2 sm:p-4">
      <CrudDataGrid
        data={transfers}
        columns={columns}
        currentPage={currentPage}
        totalPages={totalPages}
        onPageChange={setCurrentPage}
        showSearchBar
        showSearchInput
        showDropdown={false}
        onSearch={(value) => {
          setSearchTerm(value.trim());
          setCurrentPage(1);
        }}
        showAddButton={canCreate}
        onAddClick={() => router.push(`/${locale}/transfers/lypay/add`)}
        showActions={false}
        loading={loading}
        canEdit
      />

      <ApproveExecutionModal
        isOpen={approvalTarget !== null}
        transfer={approvalTarget}
        isSubmitting={
          approvalTarget !== null &&
          activeAction?.transferId === approvalTarget.id &&
          activeAction.name === "approve"
        }
        onClose={() => {
          if (!activeAction) setApprovalTarget(null);
        }}
        onConfirm={() => void approveTransfer()}
      />

      <ErrorOrSuccessModal
        isOpen={notice.isOpen}
        isSuccess={notice.isSuccess}
        title={notice.title}
        message={notice.message}
        onClose={closeNotice}
        onConfirm={closeNotice}
        okLabel={t("common.ok")}
        confirmLabel={t("common.confirm")}
        closeAriaLabel={t("common.close")}
      />
    </div>
  );
}
