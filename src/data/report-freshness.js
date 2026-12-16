export function isReportStale(meta, now = Date.now()) {
  const deadline = Date.parse(meta?.freshUntil);
  return meta?.stale === true || (Number.isFinite(deadline) && now >= deadline);
}
