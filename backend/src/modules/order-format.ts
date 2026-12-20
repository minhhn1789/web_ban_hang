export function orderCodeForId(id: number) {
  return `DH${String(id).padStart(6, "0")}`;
}
