export async function getStatus(signal: AbortSignal) {
  const response = await fetch("/api/v1/health", { signal, cache: "no-store" });
  const body = await response.json();
  if (response.ok && body?.success === true && body.data?.database === "connected") {
    return "ready";
  }
  if (response.status === 503 && body?.error?.code === "DATABASE_UNAVAILABLE") {
    return "offline";
  }
  return "error";
}
