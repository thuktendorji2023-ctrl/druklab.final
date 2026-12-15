import { useEffect, useState } from 'react';
import { supabase, supabaseReady } from '@/lib/supabase';
import { LOCAL_IMG_PREFIX, resolveLocalImage } from '@/lib/localStore';

const STORAGE_PREFIX = 'sb-storage:';

export function StorageImage({
  src,
  alt = '',
  className,
  style,
  loading,
}: {
  src: string;
  alt?: string;
  className?: string;
  style?: React.CSSProperties;
  loading?: 'lazy' | 'eager';
}) {
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(() => {
    if (src.startsWith(STORAGE_PREFIX)) return null;
    if (src.startsWith(LOCAL_IMG_PREFIX)) return resolveLocalImage(src);
    return src;
  });

  useEffect(() => {
    if (src.startsWith(LOCAL_IMG_PREFIX)) {
      setResolvedUrl(resolveLocalImage(src));
      return;
    }
    if (!src.startsWith(STORAGE_PREFIX)) {
      setResolvedUrl(src);
      return;
    }
    if (!supabaseReady) {
      setResolvedUrl(null);
      return;
    }
    let cancelled = false;
    const objectPath = src.slice(STORAGE_PREFIX.length);
    supabase.storage
      .from('doc-images')
      .createSignedUrl(objectPath, 3600)
      .then(({ data }) => {
        if (!cancelled) {
          setResolvedUrl(data?.signedUrl ?? null);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [src]);

  if (!resolvedUrl) return null;
  return <img src={resolvedUrl} alt={alt} className={className} style={style} loading={loading} />;
}
