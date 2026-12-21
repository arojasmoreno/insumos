/** Stable code for a cleaning zone. It is printed in the zone QR and checked when marking auditable tasks. */
export function hygieneZoneCode(centerId: number, zone: string): string {
  const clean = String(zone ?? "").trim().toUpperCase();
  let hash = 5381;
  for (let i = 0; i < clean.length; i++) {
    hash = ((hash << 5) + hash + clean.charCodeAt(i)) >>> 0;
  }
  return `LIM-${centerId}-${hash.toString(36).toUpperCase()}`;
}
