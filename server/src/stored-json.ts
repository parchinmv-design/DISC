/** Legacy SQLite JSON fields can contain null or malformed data. */
export function parseArray(value: string | null): unknown[] {
  try {
    const parsed: unknown = JSON.parse(value ?? '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}
