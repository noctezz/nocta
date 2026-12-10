// Planche de film : 9 images en 3 × 3, au format 16:9 (fond d'écran), fine marge noire et
// « TITRE · ANNÉE · RÉALISATEUR » en petites capitales espacées en bas à gauche.

const WIDTH = 3840;
const HEIGHT = 2160;
const SIDE = 72;
const TOP = 72;
const BOTTOM = 172;
const GAP = 12;

export interface PlancheInfo { title: string; year?: string; director?: string }

const loadImage = (src: string) => new Promise<HTMLImageElement>((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error('image illisible'));
  img.src = src;
});

/** Image recadrée pour remplir sa case, sans déformation */
function drawCover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const sw = w / scale, sh = h / scale;
  const sx = (img.naturalWidth - sw) / 2, sy = (img.naturalHeight - sh) / 2;
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

export const captionOf = (p: PlancheInfo) => [p.title, p.year, p.director].filter(Boolean).join('  ·  ').toUpperCase();

/** Compose la planche et la renvoie en JPEG (data URL) */
export async function composePlanche(tiles: string[], info: PlancheInfo): Promise<string> {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#0a0a0a';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.imageSmoothingQuality = 'high';

  const imgs = await Promise.all(tiles.map(loadImage));
  const cw = (WIDTH - 2 * SIDE - 2 * GAP) / 3;
  const ch = (HEIGHT - TOP - BOTTOM - 2 * GAP) / 3;
  imgs.forEach((img, i) => {
    const x = SIDE + (i % 3) * (cw + GAP);
    const y = TOP + Math.floor(i / 3) * (ch + GAP);
    drawCover(ctx, img, Math.round(x), Math.round(y), Math.round(cw), Math.round(ch));
  });

  // Légende : titre, année, réalisateur
  await document.fonts.load('600 34px "Inter Variable"').catch(() => {});
  const base = HEIGHT - BOTTOM / 2 + 12;
  ctx.textBaseline = 'alphabetic';
  ctx.font = '600 34px "Inter Variable", Inter, system-ui, sans-serif';
  (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '9px';
  ctx.fillStyle = 'rgba(242, 239, 232, 0.9)';
  let caption = captionOf(info);
  // Titre très long : on raccourcit plutôt que de déborder
  while (ctx.measureText(caption).width > WIDTH - 2 * SIDE - 360 && caption.length > 10) caption = caption.slice(0, -2).trimEnd() + '…';
  ctx.fillText(caption, SIDE, base);
  ctx.font = '700 26px "Inter Variable", Inter, system-ui, sans-serif';
  (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '12px';
  ctx.fillStyle = 'rgba(229, 9, 20, 0.75)';
  ctx.textAlign = 'right';
  ctx.fillText('NOCTA', WIDTH - SIDE, base);
  return canvas.toDataURL('image/jpeg', 0.92);
}
