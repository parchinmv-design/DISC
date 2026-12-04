export interface PhilosophyNews {
  items: { title: string; url: string }[];
  source: string;
  sourceUrl: string;
  fetchedAt: string | null;
  stale: boolean;
}
