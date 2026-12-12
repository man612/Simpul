import { imageRevision, isImageRevision } from '../../domain/plan-reference.js';

export const planImagePixelLimit = 16_000_000;

async function decodeDimensions(background) {
  const image = new Image();
  image.src = background;
  await image.decode();
  return { width: image.naturalWidth, height: image.naturalHeight };
}

// The pixel budget is checked after browser decoding. It is not an allocation
// bound on the decoder. No remote URL is fetched by this registration path.
export async function readPlanImage(background, decode = decodeDimensions) {
  const revision = await imageRevision(background);
  if (!isImageRevision(revision)) return null;
  try {
    const { width, height } = await decode(background);
    if (
      !Number.isInteger(width) ||
      !Number.isInteger(height) ||
      width < 1 ||
      height < 1 ||
      width > 32768 ||
      height > 32768 ||
      width * height > planImagePixelLimit
    )
      return null;
    return { revision, width, height };
  } catch {
    return null;
  }
}
