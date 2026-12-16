type Pixel = { x: number; y: number };
type Offset = [number, number];
/** Display offsets only: neither participant's geographic pin is moved. */
export function participantMarkerOffsets(
  worker?: Pixel,
  customer?: Pixel,
): { worker: Offset; customer: Offset; separated: boolean } {
  if (
    !worker ||
    !customer ||
    ![worker.x, worker.y, customer.x, customer.y].every(Number.isFinite) ||
    Math.hypot(worker.x - customer.x, worker.y - customer.y) >= 95
  )
    return { worker: [0, 0], customer: [0, 0], separated: false };
  const direction = worker.x <= customer.x ? -1 : 1;
  return {
    worker: [direction * 42, 0],
    customer: [-direction * 42, 0],
    separated: true,
  };
}
