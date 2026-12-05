import sharp from 'sharp';

export async function adoptPicture(input) {
  const { format, pages } = await sharp(input).metadata();
  const animated = pages > 1 && ['gif', 'webp'].includes(format);
  return sharp(input, { animated }).resize({ width: 1600, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
}

// The full picture and thumbnail are stills for cards, previews, reduced motion and print.
// Keep movement as a separate, opt-in asset. Detect it from the bytes, not the filename.
export async function pictureVersions(input) {
  const meta = await sharp(input).metadata();
  const full = await sharp(input).resize({ width: 1600, withoutEnlargement: true }).webp({ quality: 78 }).toBuffer({ resolveWithObject: true });
  const thumb = await sharp(input).resize({ width: 640, withoutEnlargement: true }).webp({ quality: 72 }).toBuffer();
  const motion = meta.pages > 1 && ['gif', 'webp'].includes(meta.format)
    ? await sharp(input, { animated: true }).resize({ width: 1600, withoutEnlargement: true }).webp({ quality: 78 }).toBuffer()
    : null;
  // Browsers can display frames with tiny delays for 100 ms; don't advance the slide prematurely.
  const motionMs = motion ? meta.delay.reduce((ms, delay) => ms + (delay <= 10 ? 100 : delay), 0) : 0;
  return { full: full.data, width: full.info.width, height: full.info.height, thumb, motion, motionMs };
}

export async function mirrorPicture(projectId, imageId, input) {
  const base = `media/${projectId}/${imageId}`;
  const { full, thumb, width, height, motion, motionMs } = await pictureVersions(input);
  const media = { full: `${base}.webp`, thumb: `${base}-640.webp`, width, height };
  const files = [[media.full, full], [media.thumb, thumb]];
  if (motion) {
    media.motion = `${base}.motion.webp`;
    media.motionMs = motionMs;
    files.push([media.motion, motion]);
  }
  return { media, files };
}
