import { useRef, useState } from "react";
import { useTranslations } from "next-intl";

import type { OnePayTransfer } from "./types";

const EMPTY_NOTICE = {
  isOpen: false,
  isSuccess: false,
  title: "",
  message: "",
};

export function useOnePayTransferFeedback() {
  const t = useTranslations("onePayTransfer");
  const statusT = useTranslations("onePayTransfer.statuses");
  const [notice, setNotice] = useState(EMPTY_NOTICE);
  const pendingDownloads = useRef(new Set<number>());
  const [downloadingIds, setDownloadingIds] = useState<ReadonlySet<number>>(new Set());

  const downloadReceipt = async (transfer: OnePayTransfer) => {
    if (transfer.status !== "completed" || pendingDownloads.current.has(transfer.id)) return;

    pendingDownloads.current.add(transfer.id);
    setDownloadingIds(new Set(pendingDownloads.current));
    try {
      const { saveOnePayReceiptPdf } = await import("./receiptPdf");
      await saveOnePayReceiptPdf(transfer);
    } catch {
      setNotice({
        isOpen: true,
        isSuccess: false,
        title: t("errors.receiptTitle"),
        message: t("errors.receiptMessage"),
      });
    } finally {
      pendingDownloads.current.delete(transfer.id);
      setDownloadingIds(new Set(pendingDownloads.current));
    }
  };

  const showActionResult = (updated: OnePayTransfer) => {
    const isSuccess = updated.status !== "failed" && updated.status !== "unknown";
    setNotice({
      isOpen: true,
      isSuccess,
      title: isSuccess ? t("messages.actionSuccessTitle") : t("messages.actionAttentionTitle"),
      message: t("messages.currentStatus", { status: statusT(updated.status) }),
    });
    if (updated.status === "completed") void downloadReceipt(updated);
  };

  return {
    notice,
    setNotice,
    closeNotice: () => setNotice(EMPTY_NOTICE),
    downloadingIds,
    downloadReceipt,
    showActionResult,
  };
}
