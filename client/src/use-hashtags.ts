import { useEffect, useState } from 'react';
import type { HashtagSummary } from '../../shared/types';
import { api } from './api';

export function useHashtags(query: string, revision = 0) {
  const [tags, setTags] = useState<HashtagSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    const timer = setTimeout(
      () => {
        api
          .getHashtags(query)
          .then((data) => {
            if (active) setTags(data);
          })
          .catch((reason) => {
            if (active) setError(reason instanceof Error ? reason.message : 'Не удалось загрузить хештеги.');
          })
          .finally(() => {
            if (active) setLoading(false);
          });
      },
      query ? 200 : 0,
    );
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, revision, retry]);
  return { tags, loading, error, retry: () => setRetry((value) => value + 1) };
}
