import type { Reflexion } from '../../shared/types';

export function threadRows(items: Reflexion[], collapsed: Set<number>) {
  const byId = new Map(items.map((item) => [item.id, item]));
  const children = new Map<number, Reflexion[]>();
  const roots: Reflexion[] = [];
  for (const item of [...byId.values()].sort((a, b) => a.id - b.id)) {
    if (item.parent_id && byId.has(item.parent_id) && item.parent_id !== item.id) {
      const group = children.get(item.parent_id) ?? [];
      group.push(item);
      children.set(item.parent_id, group);
    } else roots.push(item);
  }
  const result: {
    item: Reflexion;
    depth: number;
    descendants: number;
    rails: number[];
    hasNextSibling: boolean;
    closingRoot?: { id: number; descendants: number; author: string };
  }[] = [];
  const visited = new Set<number>();
  // Iterative traversal keeps a very long discussion off the JavaScript call stack.
  const traverse = (root: Reflexion) => {
    type Frame =
      | {
          kind: 'enter';
          item: Reflexion;
          depth: number;
          hidden: boolean;
          rails: number[];
          hasNextSibling: boolean;
        }
      | { kind: 'exit'; row: number; start: number };
    const stack: Frame[] = [
      { kind: 'enter', item: root, depth: 0, hidden: false, rails: [], hasNextSibling: false },
    ];
    let processed = 0;
    while (stack.length) {
      const current = stack.pop()!;
      if (current.kind === 'exit') {
        const row = result[current.row];
        row.descendants = processed - current.start;
        if (row.depth === 0 && row.descendants > 0 && !collapsed.has(row.item.id))
          result[result.length - 1].closingRoot = {
            id: row.item.id,
            descendants: row.descendants,
            author: row.item.author_name,
          };
        continue;
      }
      if (visited.has(current.item.id)) continue;
      visited.add(current.item.id);
      processed++;
      if (!current.hidden) {
        const index =
          result.push({
            item: current.item,
            depth: current.depth,
            descendants: 0,
            rails: current.rails,
            hasNextSibling: current.hasNextSibling,
          }) - 1;
        stack.push({ kind: 'exit', row: index, start: processed });
      }
      const group = children.get(current.item.id) ?? [];
      for (let i = group.length - 1; i >= 0; i--)
        stack.push({
          kind: 'enter',
          item: group[i],
          depth: current.depth + 1,
          hidden: current.hidden || collapsed.has(current.item.id),
          rails:
            current.depth > 0 && current.depth <= 3 && current.hasNextSibling
              ? [...current.rails, current.depth - 1]
              : current.rails,
          hasNextSibling: i < group.length - 1,
        });
    }
  };
  roots.forEach(traverse);
  for (const item of byId.values()) if (!visited.has(item.id)) traverse(item);
  return result;
}
