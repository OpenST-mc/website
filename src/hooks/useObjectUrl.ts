import { useLayoutEffect, useState } from 'react';

/** Own a preview URL for the lifetime of its selected blob. */
export function useObjectUrl(blob: Blob | null): string {
  const [url, setUrl] = useState('');
  useLayoutEffect(() => {
    if (!blob) {
      setUrl('');
      return;
    }
    const objectUrl = URL.createObjectURL(blob);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [blob]);
  return url;
}
