import { useEffect, useState } from 'react';
import { readPlanImage } from './plan-image.js';

export function usePlanImage(background, enabled) {
  const [result, setResult] = useState(null);
  useEffect(() => {
    let active = true;
    if (enabled && background) {
      readPlanImage(background).then((image) => {
        if (active) setResult({ background, image });
      });
    } else {
      setResult(null);
    }
    return () => {
      active = false;
    };
  }, [background, enabled]);
  if (!enabled || !background) return { status: 'unavailable', image: null };
  if (!result || result.background !== background) return { status: 'pending', image: null };
  return { status: result.image ? 'ready' : 'unavailable', image: result.image };
}
