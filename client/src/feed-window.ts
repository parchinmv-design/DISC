export async function fetchWindow<T>(
  size: number,
  fetchPage: (limit: number, offset: number) => Promise<T[]>,
  isCurrent: () => boolean = () => true,
): Promise<{ items: T[]; hasMore: boolean } | null> {
  const items: T[] = [];
  for (let offset = 0; offset < size;) {
    if (!isCurrent()) return null;
    const limit = Math.min(100, size - offset);
    const page = await fetchPage(limit, offset);
    if (!isCurrent()) return null;
    items.push(...page);
    if (page.length < limit) return { items, hasMore: false };
    offset += page.length;
  }
  return { items, hasMore: true };
}
