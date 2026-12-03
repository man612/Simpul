import React, { useEffect, useState } from 'react';
import { attachmentHash, filePath } from './file-transport.js';

export function Thumbnail({ url, name }) {
  const [preview, setPreview] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    let objectUrl;
    void (async () => {
      try {
        const hash = await attachmentHash(url);
        if (!hash || controller.signal.aborted) return;
        const response = await fetch(filePath(hash) + '/thumbnail', { signal: controller.signal, cache: 'no-store' });
        if (!response.ok) return;
        const thumbnail = await response.blob();
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(thumbnail);
        setPreview({ original: url, thumbnail: objectUrl });
      } catch {
        // The cached original remains available while offline or for unsupported formats.
      }
    })();
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [url]);
  return <img className="attachment" src={preview?.original === url ? preview.thumbnail : url}
    alt={name || "Lampiran"} loading="lazy" />;
}
