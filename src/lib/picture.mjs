import sharp from 'sharp';

function chunk(tag, payload) {
  const bytes = Buffer.alloc(8 + payload.length + (payload.length & 1));
  bytes.write(tag, 0, 4, 'ascii'); bytes.writeUInt32LE(payload.length, 4);
  payload.copy(bytes, 8);
  return bytes;
}

export async function animatedWebp(image, options, { delay, loop = 1 } = options) {
  const encoded = await image.webp(options).toBuffer();
  const meta = await sharp(encoded).metadata();
  if (meta.pages > 1) return encoded;

  // libwebp collapses identical frames into a still. Wrap its already-encoded pixels in
  // timed WebP animation frames: a genuine hold, with no invented motion or re-encoding.
  const pixels = [];
  for (let pos = 12; pos < encoded.length;) {
    const length = encoded.readUInt32LE(pos + 4), end = pos + 8 + length + (length & 1);
    if (['ALPH', 'VP8 ', 'VP8L'].includes(encoded.toString('ascii', pos, pos + 4))) pixels.push(encoded.subarray(pos, end));
    pos = end;
  }
  if (!pixels.length) throw new Error('WebP encoder returned a still with no image payload.');
  const canvas = Buffer.alloc(10), animation = Buffer.alloc(6), frame = Buffer.alloc(16);
  canvas[0] = 2 | (meta.hasAlpha ? 16 : 0);
  canvas.writeUIntLE(meta.width - 1, 4, 3); canvas.writeUIntLE(meta.height - 1, 7, 3);
  animation.writeUInt16LE(loop, 4);
  frame.writeUIntLE(meta.width - 1, 6, 3); frame.writeUIntLE(meta.height - 1, 9, 3); frame[15] = 2; // no blending
  const parts = [Buffer.from('WEBP'), chunk('VP8X', canvas), chunk('ANIM', animation)];
  const total = delay.reduce((a, b) => a + b, 0);
  const count = Math.max(2, Math.ceil(total / 0xffffff)); // WebP frame delays are 24-bit milliseconds.
  for (let i = 0; i < count; i++) {
    frame.writeUIntLE(Math.floor(total * (i + 1) / count) - Math.floor(total * i / count), 12, 3);
    parts.push(chunk('ANMF', Buffer.concat([frame, ...pixels])));
  }
  return chunk('RIFF', Buffer.concat(parts));
}

export async function adoptPicture(input) {
  const meta = await sharp(input).metadata();
  const animated = meta.pages > 1 && ['gif', 'webp'].includes(meta.format);
  const image = sharp(input, { animated }).resize({ width: 1600, withoutEnlargement: true });
  // Inherit timing on import: an existing WebP can hold a frame longer than Sharp's explicit delay option allows.
  return animated ? animatedWebp(image, { quality: 80 }, meta) : image.webp({ quality: 80 }).toBuffer();
}

async function stillPage(input, meta) {
  if (!(meta.pages > 1)) return 0;
  const contrast = async page => {
    const sample = await sharp(input, { page }).resize({ width: 96, height: 96, fit: 'inside', withoutEnlargement: true }).png().toBuffer();
    const { channels } = await sharp(sample).stats();
    return Math.max(...channels.map(c => c.stdev));
  };
  if (await contrast(0) > 1) return 0;
  // Some real screen captures open on a solid navigation frame. Use actual later
  // pixels for the card/print still only; never trim or rearrange the animation.
  let page = 0, best = 1;
  for (const n of new Set([Math.floor(meta.pages / 2), meta.pages - 1])) {
    const value = await contrast(n);
    if (value > best) { best = value; page = n; }
  }
  return page;
}

// The full picture and thumbnail are stills for cards, previews, reduced motion and print.
// Keep movement as a separate, opt-in asset. Detect it from the bytes, not the filename.
export async function pictureVersions(input) {
  const meta = await sharp(input).metadata();
  const page = await stillPage(input, meta);
  const full = await sharp(input, { page }).resize({ width: 1600, withoutEnlargement: true }).webp({ quality: 78 }).toBuffer({ resolveWithObject: true });
  const thumb = await sharp(input, { page }).resize({ width: 640, withoutEnlargement: true }).webp({ quality: 72 }).toBuffer();
  const motion = meta.pages > 1 && ['gif', 'webp'].includes(meta.format)
    ? await animatedWebp(sharp(input, { animated: true }).resize({ width: 1600, withoutEnlargement: true }), { quality: 78 }, meta)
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
