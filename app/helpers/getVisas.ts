import { appPath } from "@/app/utils/appPath";
import { VisaItemList } from "@/types";

const API_BASE = appPath("/api/visas/company");

export async function getVisas(): Promise<VisaItemList> {
  const res = await fetch(API_BASE, {
    method: "GET",
    credentials: "include",
    cache: "no-store",
  });

  if (!res.ok) {
    throw new Error(`Failed to fetch visas. Status: ${res.status}`);
  }

  return (await res.json()) as VisaItemList;
}
