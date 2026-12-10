const timeZone = "Asia/Kathmandu";
export function formatMoney(amountMinor: string | number = "0") {
  try {
    const minor = BigInt(amountMinor);
    const whole = minor / 100n;
    const fraction = (minor < 0n ? -minor : minor) % 100n;
    return `Rs ${new Intl.NumberFormat("en-NP").format(whole)}${fraction ? `.${fraction.toString().padStart(2, "0")}` : ""}`;
  } catch {
    return "Rs —";
  }
}
export const formatNpr = formatMoney;
export function formatDate(
  value: string | number,
  options: Intl.DateTimeFormatOptions = {},
) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone,
    ...options,
  }).format(new Date(value));
}
export function formatTime(value: string | number) {
  return new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  }).format(new Date(value));
}
export function formatDateTime(value: string | number) {
  return `${formatDate(value)} · ${formatTime(value)} NPT`;
}
export function relativeTime(value: string | number, now = Date.now()) {
  const s = Math.max(0, Math.floor((now - new Date(value).getTime()) / 1000));
  return s < 60
    ? `${s}s ago`
    : s < 3600
      ? `${Math.floor(s / 60)}m ago`
      : s < 86400
        ? `${Math.floor(s / 3600)}h ago`
        : `${Math.floor(s / 86400)}d ago`;
}
export function countdown(value: string | number, now = Date.now()) {
  const s = Math.max(0, Math.ceil((new Date(value).getTime() - now) / 1000));
  return `${Math.floor(s / 60)
    .toString()
    .padStart(2, "0")}:${(s % 60).toString().padStart(2, "0")}`;
}
export function humanize(value?: string) {
  return (value ?? "Unavailable")
    .toLowerCase()
    .replaceAll("_", " ")
    .replace(/^\w/, (v) => v.toUpperCase());
}
export function initials(name?: string) {
  return (name ?? "RESQ")
    .split(" ")
    .slice(0, 2)
    .map((v) => v[0])
    .join("")
    .toUpperCase();
}
export function downloadCsv(filename: string, rows: Record<string, unknown>[]) {
  const first = rows[0];
  if (!first) return;
  const headers = Object.keys(first);
  const escapeCell = (v: unknown) =>
    `"${String(v ?? "").replaceAll('"', '""')}"`;
  const text = [
    headers.map(escapeCell).join(","),
    ...rows.map((row) => headers.map((key) => escapeCell(row[key])).join(",")),
  ].join("\r\n");
  const url = URL.createObjectURL(
    new Blob([`\uFEFF${text}`], { type: "text/csv;charset=utf-8;" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
