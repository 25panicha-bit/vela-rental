export function bookingSummaryPath(product: string, start: string, end: string, delivery: string, note?: string) {
  const query = new URLSearchParams({ product, start, end, delivery });
  if (note) query.set("checkout", note);
  return `/booking?${query.toString()}`;
}
