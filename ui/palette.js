// Assignment 1's accounts/badge_palette.py: foil colours for a badge, taken from the badge itself.
export const tierColors = {Bronze: '#cd7f32', Silver: '#c4ccd8', Gold: '#ffc933', Platinum: '#d5e6ff', Diamond: '#7ff0ff'};
export const tierPalettes = {
  Bronze: ['#d9893f', '#f2b27a', '#a5551c'], Silver: ['#d7dde8', '#ffffff', '#9eaabd'], Gold: ['#ffd34d', '#fff2a6', '#e6a100'],
  Platinum: ['#cfe4ff', '#f1e4ff', '#9fd0ff'], Diamond: ['#4fe3ff', '#ff8fd8', '#8dffd0'],
};
const clamp = value => Math.min(Math.max(value, 0), 1);
function hex(h, s, v) {
  h = ((h % 1) + 1) % 1; s = clamp(s); v = clamp(v);
  const part = n => {const k = (n + h * 6) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));};
  return `#${[5, 3, 1].map(n => Math.round(part(n) * 255).toString(16).padStart(2, '0')).join('')}`;
}
function hsv(r, g, b) {
  const max = Math.max(r, g, b), span = max - Math.min(r, g, b);
  if (!span) return [0, 0, max];
  const h = max === r ? (g - b) / span : max === g ? 2 + (b - r) / span : 4 + (r - g) / span;
  return [((h / 6) % 1 + 1) % 1, span / max, max];
}
export function fromColor(color) {
  const [h, s, v] = hsv(...[1, 3, 5].map(i => Number.parseInt(color.slice(i, i + 2), 16) / 255));
  return [-0.08, 0.02, 0.1].map(turn => hex(h + turn, Math.max(s, 0.7), Math.max(v, 0.9)));
}
// The three most prominent hues of a bundled poster.
export function fromPoster(image, fallback) {
  const scale = Math.min(1, 64 / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext('2d');
  let pixels;
  try {context.drawImage(image, 0, 0, canvas.width, canvas.height); pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;}
  catch {return fromColor(fallback);}
  const bins = Array.from({length: 12}, (_, slot) => ({slot, weight: 0, h: 0, s: 0, v: 0}));
  for (let i = 0; i < pixels.length; i += 4) {
    const [h, s, v] = hsv(pixels[i] / 255, pixels[i + 1] / 255, pixels[i + 2] / 255);
    if (s < 0.28 || v < 0.22) continue;
    const w = s * v, bin = bins[Math.floor(h * 12) % 12];
    bin.weight += w; bin.h += h * w; bin.s += s * w; bin.v += v * w;
  }
  const chosen = [];
  for (const bin of bins.filter(item => item.weight).sort((a, b) => b.weight - a.weight)) {
    if (chosen.length < 3 && chosen.every(other => Math.min((bin.slot - other.slot + 12) % 12, (other.slot - bin.slot + 12) % 12) >= 2)) chosen.push(bin);
  }
  return [...chosen.map(bin => hex(bin.h / bin.weight, Math.min(1, bin.s / bin.weight * 1.1 + 0.1), Math.max(bin.v / bin.weight, 0.88))),
    ...fromColor(fallback)].slice(0, 3);
}
