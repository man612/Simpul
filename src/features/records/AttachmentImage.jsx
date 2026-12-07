import React, { createContext } from 'react';

function OriginalAttachment({ url, name }) {
  return <img className="attachment" src={url} alt={name || "Lampiran"} loading="lazy" />;
}

export const AttachmentImageContext = createContext(OriginalAttachment);
