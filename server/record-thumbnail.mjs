function raster(bytes) {
  return bytes.subarray(0, 3).toString('hex') === 'ffd8ff'
    || bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a'
    || /^GIF8[79]a$/.test(bytes.subarray(0, 6).toString('ascii'))
    || (bytes.subarray(0, 4).toString('ascii') === 'RIFF' && bytes.subarray(8, 12).toString('ascii') === 'WEBP');
}

export async function thumbnailFor(bytes) {
  if (!raster(bytes) || bytes.length > 8 * 1024 * 1024) return null;
  try {
    const { default: sharp } = await import('sharp');
    return await sharp(bytes, { limitInputPixels: 16_000_000, pages: 1 })
      .rotate()
      .resize(320, 320, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 78 })
      .timeout({ seconds: 3 })
      .toBuffer();
  } catch {
    return null;
  }
}
