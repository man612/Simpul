import { useEffect, useState } from 'react';
import { imageRevision, isImageRevision, planReferenceState } from '../../domain/plan-reference.js';

// Never display a result from a previous image while the new digest is pending.
export function usePlanReference(floor, legacy = false) {
  const background = floor?.background;
  const expected = floor?.planScale?.referenceSource?.revision;
  const [result, setResult] = useState(null);
  useEffect(() => {
    let active = true;
    if (isImageRevision(expected) && background) {
      imageRevision(background).then((revision) => {
        if (active) setResult({ background, revision });
      });
    } else {
      setResult(null);
    }
    return () => {
      active = false;
    };
  }, [background, expected]);
  const revision = result && result.background === background ? result.revision : 'pending';
  return planReferenceState(floor, revision, legacy);
}
