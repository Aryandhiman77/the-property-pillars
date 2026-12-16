import type {
  ServicePoint,
  ServiceRoute,
} from "@the-property-pillar/contracts";
export function deviatedFromRoute(
  point: Pick<ServicePoint, "latitude" | "longitude" | "accuracy">,
  geometry: ServiceRoute["geometry"],
) {
  if (geometry?.type !== "LineString" || geometry.coordinates.length < 2)
    return false;
  const scale = 111320 * Math.cos((point.latitude * Math.PI) / 180),
    threshold = Math.max(150, point.accuracy * 3),
    local = ([longitude, latitude]: [number, number]) => ({
      x: (longitude - point.longitude) * scale,
      y: (latitude - point.latitude) * 111320,
    });
  for (let i = 1; i < geometry.coordinates.length; i++) {
    const a = local(geometry.coordinates[i - 1]!),
      b = local(geometry.coordinates[i]!),
      dx = b.x - a.x,
      dy = b.y - a.y,
      d = dx * dx + dy * dy,
      t = d ? Math.max(0, Math.min(1, -(a.x * dx + a.y * dy) / d)) : 0;
    if (Math.hypot(a.x + t * dx, a.y + t * dy) <= threshold) return false;
  }
  return true;
}
