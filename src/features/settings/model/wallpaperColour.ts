import { hsvToHex } from "../../../shared/lib/colorUtils";

const HUE_BUCKETS = 24;
/** Below this share of colourful pixels the image counts as grey: no accent. */
const MIN_COLOURFUL_WEIGHT = 0.02;

/**
 * Fork (L-443, Accent from wallpaper): the wallpaper's main colour, made
 * usable as an accent. Pixels vote for a hue bucket, weighted by how
 * colourful and how bright they are, so a large dark or grey area does not
 * win. The winning hue is returned at a fixed, readable saturation and
 * brightness. Returns `null` for a near-grey image.
 *
 * @param pixels RGBA bytes, as `ImageData.data` gives them.
 */
export function dominantAccent(pixels: ArrayLike<number>): string | null {
  const weights = new Float64Array(HUE_BUCKETS);
  const hueX = new Float64Array(HUE_BUCKETS);
  const hueY = new Float64Array(HUE_BUCKETS);
  let total = 0;
  let count = 0;
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    const alpha = pixels[i + 3] / 255;
    if (alpha < 0.5) continue;
    count += 1;
    const r = pixels[i] / 255;
    const g = pixels[i + 1] / 255;
    const b = pixels[i + 2] / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const delta = max - min;
    if (delta === 0 || max === 0) continue;
    const saturation = delta / max;
    let hue: number;
    if (max === r) hue = ((g - b) / delta) % 6;
    else if (max === g) hue = (b - r) / delta + 2;
    else hue = (r - g) / delta + 4;
    hue = ((hue * 60) % 360 + 360) % 360;
    const weight = saturation * saturation * max;
    const bucket = Math.min(HUE_BUCKETS - 1, Math.floor((hue / 360) * HUE_BUCKETS));
    weights[bucket] += weight;
    const radians = (hue * Math.PI) / 180;
    hueX[bucket] += Math.cos(radians) * weight;
    hueY[bucket] += Math.sin(radians) * weight;
    total += weight;
  }
  if (count === 0 || total / count < MIN_COLOURFUL_WEIGHT) return null;
  let best = 0;
  for (let bucket = 1; bucket < HUE_BUCKETS; bucket += 1) {
    // Neighbouring buckets count too, so a hue split across a border still wins.
    const score = (index: number) =>
      weights[index] +
      0.5 * weights[(index + 1) % HUE_BUCKETS] +
      0.5 * weights[(index + HUE_BUCKETS - 1) % HUE_BUCKETS];
    if (score(bucket) > score(best)) best = bucket;
  }
  const hue =
    ((Math.atan2(hueY[best], hueX[best]) * 180) / Math.PI + 360) % 360;
  return hsvToHex(hue, 62, 92);
}
