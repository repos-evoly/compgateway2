export const APP_BASE_PATH = process.env.NEXT_PUBLIC_APP_BASE_PATH ?? "/Companygw";

export const appPath = (pathname: string): string => `${APP_BASE_PATH}${pathname}`;

export function stripAppBasePath(pathname: string): string {
  if (APP_BASE_PATH && (pathname === APP_BASE_PATH || pathname.startsWith(`${APP_BASE_PATH}/`))) {
    return pathname.slice(APP_BASE_PATH.length) || "/";
  }
  return pathname;
}
