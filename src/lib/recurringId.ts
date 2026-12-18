/**
 * The id of one occurrence of a recurring payment: the same on every device.
 *
 * A random id per device meant two phones open on the due day each logged the
 * rent. With a fixed id the second device's copy is an update of the first,
 * not a new row. A name-based UUID (version 5 layout) from SHA-256.
 */
export async function occurrenceId(workspaceId: string, recurringId: string, year: number, month: number, day: number): Promise<string> {
  const h = new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`es-rec:${workspaceId}:${recurringId}:${year}-${month}-${day}`)),
  ).slice(0, 16);
  h[6] = (h[6] & 0x0f) | 0x50;
  h[8] = (h[8] & 0x3f) | 0x80;
  const x = [...h].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}
