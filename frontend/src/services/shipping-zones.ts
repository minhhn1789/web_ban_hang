export type ShippingZone = {
  id: number;
  code: "FL" | "LC" | "TL";
  fee: number;
};

export async function getShippingZones(signal: AbortSignal): Promise<ShippingZone[]> {
  const response = await fetch("/api/v1/shipping-zones", { signal, cache: "no-store" });
  if (!response.ok) throw new Error("Không thể tải phí giao.");

  const body: unknown = await response.json();
  if (
    typeof body !== "object" || body === null || !("success" in body) || body.success !== true ||
    !("data" in body) || !Array.isArray(body.data) || !body.data.every(isShippingZone)
  ) {
    throw new Error("Không thể tải phí giao.");
  }
  return body.data;
}

function isShippingZone(value: unknown): value is ShippingZone {
  if (typeof value !== "object" || value === null) return false;
  if (!("id" in value) || !("code" in value) || !("fee" in value)) return false;
  return typeof value.id === "number" && Number.isInteger(value.id) && value.id > 0 &&
    (value.code === "FL" || value.code === "LC" || value.code === "TL") &&
    typeof value.fee === "number" && Number.isInteger(value.fee) && value.fee >= 0;
}
