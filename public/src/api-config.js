const meta = document.querySelector('meta[name="intranet-api-base-url"]');
export const API_BASE_URL = (
  window.INTRANET_API_BASE_URL
  || meta?.content
  || ""
).replace(/\/+$/, "");

export let csrfToken = "";

export function setCsrfToken(value) {
  csrfToken = typeof value === "string" ? value : "";
}

export function apiUrl(path) {
  if (!path.startsWith("/")) return `${API_BASE_URL}/${path}`;
  return `${API_BASE_URL}${path}`;
}
