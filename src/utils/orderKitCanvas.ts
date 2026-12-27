import QRCode from 'qrcode';
import { ShopItem } from '../types';
import { drawRoundedRect, loadImageSafe, wrapTextLines } from './canvasDraw';
import { formatINR, sanitizePhoneDigits } from './whatsapp';

export type OrderKitThemeId = 'naga-heritage' | 'forest-fresh' | 'ink-saver';

export interface OrderKitTheme {
  id: OrderKitThemeId;
  label: string;
  subtitle: string;
  bg: string;
  surface: string;
  accent: string;
  accentSoft: string;
  accentText: string;
  text: string;
  muted: string;
  border: string;
  swatchBg: string;
  swatchAccent: string;
}

export const ORDER_KIT_THEMES: OrderKitTheme[] = [
  {
    id: 'naga-heritage',
    label: 'Naga Heritage',
    subtitle: 'Warm cream & terracotta',
    bg: '#FAF6F0',
    surface: '#FFFFFF',
    accent: '#B84A27',
    accentSoft: '#F5E6DF',
    accentText: '#FFFFFF',
    text: '#1F1D1A',
    muted: '#5C544B',
    border: '#DECFC1',
    swatchBg: '#FAF6F0',
    swatchAccent: '#B84A27',
  },
  {
    id: 'forest-fresh',
    label: 'Forest Fresh',
    subtitle: 'Crisp white & deep green',
    bg: '#FFFFFF',
    surface: '#F4F9F5',
    accent: '#2E6F40',
    accentSoft: '#E6F2E9',
    accentText: '#FFFFFF',
    text: '#1A241D',
    muted: '#4B5D51',
    border: '#CFE0D4',
    swatchBg: '#FFFFFF',
    swatchAccent: '#2E6F40',
  },
  {
    id: 'ink-saver',
    label: 'Ink-Saver B&W',
    subtitle: 'High-contrast for cheap printing',
    bg: '#FFFFFF',
    surface: '#FFFFFF',
    accent: '#000000',
    accentSoft: '#FFFFFF',
    accentText: '#FFFFFF',
    text: '#000000',
    muted: '#222222',
    border: '#000000',
    swatchBg: '#FFFFFF',
    swatchAccent: '#000000',
  },
];

export function getOrderKitTheme(id: OrderKitThemeId): OrderKitTheme {
  return ORDER_KIT_THEMES.find((t) => t.id === id) || ORDER_KIT_THEMES[0];
}

export function buildLiveShopUrl(slug: string): string {
  const clean = slug.trim().toLowerCase();
  return clean
    ? `https://myshop.hornbillaistudio.in/shop/${clean}`
    : 'https://myshop.hornbillaistudio.in';
}

export function buildShortShopUrl(slug: string): string {
  const clean = slug.trim().toLowerCase();
  return clean
    ? `myshop.hornbillaistudio.in/shop/${clean}`
    : 'myshop.hornbillaistudio.in';
}

export function formatDisplayWhatsApp(raw: string): string {
  const digits = sanitizePhoneDigits(raw);
  if (!digits) return '';
  if (digits.length === 12 && digits.startsWith('91')) {
    return `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`;
  }
  if (digits.length === 10) {
    return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
  }
  return `+${digits}`;
}

function drawImageCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  const imgRatio = img.width / img.height;
  const boxRatio = w / h;
  let sx = 0;
  let sy = 0;
  let sw = img.width;
  let sh = img.height;

  if (imgRatio > boxRatio) {
    sw = img.height * boxRatio;
    sx = (img.width - sw) / 2;
  } else {
    sh = img.width / boxRatio;
    sy = (img.height - sh) / 2;
  }

  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

function drawPreviewWatermark(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.rotate((-32 * Math.PI) / 180);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Repeated subtle diagonal pattern
  const fontSize = Math.round(Math.min(width, height) * 0.13);
  ctx.font = `900 ${fontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
  ctx.fillStyle = 'rgba(20, 20, 20, 0.13)';
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.lineWidth = 4;

  const stepY = Math.round(height * 0.24);
  for (let y = -stepY * 2; y <= stepY * 2; y += stepY) {
    for (let x = -width * 0.55; x <= width * 0.55; x += width * 0.9) {
      ctx.strokeText('PREVIEW', x, y);
      ctx.fillText('PREVIEW', x, y);
    }
  }
  ctx.restore();
}

async function generateQrCanvas(url: string, size: number, color: string): Promise<HTMLCanvasElement> {
  const qrCanvas = document.createElement('canvas');
  await QRCode.toCanvas(qrCanvas, url, {
    width: size,
    margin: 2,
    errorCorrectionLevel: 'H',
    color: {
      dark: color,
      light: '#FFFFFF',
    },
  });
  return qrCanvas;
}

export interface A4PosterInput {
  shopName: string;
  tagline: string;
  town: string;
  whatsappNumber: string;
  shopUrl: string;
  shortUrl: string;
  upiId: string;
  upiQrDataUrl: string;
  themeId: OrderKitThemeId;
  showWatermark: boolean;
}

export async function generateOrderKitA4Poster(input: A4PosterInput): Promise<string> {
  const W = 1240;
  const H = 1754;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas not available');

  const theme = getOrderKitTheme(input.themeId);
  const isBw = theme.id === 'ink-saver';
  const fontStack = '"Plus Jakarta Sans", system-ui, -apple-system, sans-serif';

  // Background
  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, W, H);

  // Decorative outer print-safe border frame
  drawRoundedRect(ctx, 44, 44, W - 88, H - 88, 36);
  ctx.lineWidth = isBw ? 5 : 4;
  ctx.strokeStyle = isBw ? '#000000' : theme.border;
  ctx.stroke();

  if (!isBw) {
    // Subtle corner geometric bands (top & bottom)
    ctx.fillStyle = theme.accent;
    ctx.fillRect(44, 44, W - 88, 22);
  } else {
    // Crisp high-contrast black bar at top
    ctx.fillStyle = '#000000';
    ctx.fillRect(44, 44, W - 88, 18);
  }

  // Subtle heritage diamond stripe for Naga Heritage theme
  if (theme.id === 'naga-heritage') {
    ctx.save();
    ctx.fillStyle = '#1F1D1A';
    const stripeY = 66;
    ctx.fillRect(44, stripeY, W - 88, 14);
    ctx.fillStyle = '#FAF6F0';
    for (let dx = 68; dx < W - 76; dx += 36) {
      ctx.beginPath();
      ctx.moveTo(dx, stripeY + 2);
      ctx.lineTo(dx + 8, stripeY + 7);
      ctx.lineTo(dx, stripeY + 12);
      ctx.lineTo(dx - 8, stripeY + 7);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // Header: Shop Name + Town / Location + optional Tagline
  let curY = 148;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';

  // Location pill
  if (input.town.trim()) {
    ctx.font = `700 28px ${fontStack}`;
    const locLabel = input.town.trim().toUpperCase();
    const pillW = Math.min(W - 220, ctx.measureText(locLabel).width + 64);
    drawRoundedRect(ctx, (W - pillW) / 2, curY - 34, pillW, 50, 25);
    ctx.fillStyle = isBw ? '#FFFFFF' : theme.accentSoft;
    ctx.fill();
    if (isBw) {
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#000000';
      ctx.stroke();
    }
    ctx.fillStyle = isBw ? '#000000' : theme.accent;
    ctx.fillText(locLabel, W / 2, curY);
    curY += 86;
  } else {
    curY += 20;
  }

  // Shop Name
  ctx.fillStyle = theme.text;
  ctx.font = `800 76px ${fontStack}`;
  const nameLines = wrapTextLines(ctx, input.shopName.trim() || 'My Shop', W - 200, 2);
  nameLines.forEach((line) => {
    ctx.fillText(line, W / 2, curY);
    curY += 84;
  });

  // Tagline (if available)
  if (input.tagline.trim()) {
    ctx.fillStyle = theme.muted;
    ctx.font = `600 30px ${fontStack}`;
    const tagLines = wrapTextLines(ctx, input.tagline.trim(), W - 240, 2);
    tagLines.forEach((line) => {
      ctx.fillText(line, W / 2, curY - 12);
      curY += 38;
    });
  }

  // Divider line
  curY = Math.max(curY + 12, 340);
  ctx.strokeStyle = isBw ? '#000000' : theme.border;
  ctx.lineWidth = isBw ? 3 : 2;
  ctx.beginPath();
  ctx.moveTo(140, curY);
  ctx.lineTo(W - 140, curY);
  ctx.stroke();

  // Headline: "Scan to View Menu & Order on WhatsApp"
  curY += 74;
  ctx.fillStyle = isBw ? '#000000' : theme.accent;
  ctx.font = `800 50px ${fontStack}`;
  const headlineLines = wrapTextLines(
    ctx,
    'Scan to View Menu & Order on WhatsApp',
    W - 220,
    2
  );
  headlineLines.forEach((line) => {
    ctx.fillText(line, W / 2, curY);
    curY += 60;
  });

  // Center QR Card
  const qrSize = 540;
  const qrCardPad = 36;
  const qrCardSize = qrSize + qrCardPad * 2;
  const qrCardX = (W - qrCardSize) / 2;
  const qrCardY = curY + 16;

  drawRoundedRect(ctx, qrCardX, qrCardY, qrCardSize, qrCardSize, 36);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = isBw ? 5 : 4;
  ctx.strokeStyle = isBw ? '#000000' : theme.accent;
  ctx.stroke();

  const qrCanvas = await generateQrCanvas(input.shopUrl, qrSize, isBw ? '#000000' : theme.text);
  ctx.drawImage(qrCanvas, qrCardX + qrCardPad, qrCardY + qrCardPad, qrSize, qrSize);

  // Printed short URL underneath
  let afterQrY = qrCardY + qrCardSize + 56;
  ctx.fillStyle = theme.text;
  ctx.font = `700 32px ${fontStack}`;
  ctx.fillText(input.shortUrl, W / 2, afterQrY);

  ctx.fillStyle = theme.muted;
  ctx.font = `600 24px ${fontStack}`;
  ctx.fillText('Open your phone camera or WhatsApp scanner to browse prices', W / 2, afterQrY + 38);

  // Lower Section: UPI box + WhatsApp number
  const lowerY = afterQrY + 74;
  const lowerX = 110;
  const lowerW = W - 220;
  const lowerH = Math.min(340, H - lowerY - 126);

  drawRoundedRect(ctx, lowerX, lowerY, lowerW, lowerH, 28);
  ctx.fillStyle = theme.surface;
  ctx.fill();
  ctx.lineWidth = isBw ? 4 : 3;
  ctx.strokeStyle = isBw ? '#000000' : theme.border;
  ctx.stroke();

  const upiImg = input.upiQrDataUrl ? await loadImageSafe(input.upiQrDataUrl) : null;
  const displayPhone = formatDisplayWhatsApp(input.whatsappNumber);
  const cleanUpi = input.upiId.trim();

  if (upiImg) {
    // Two-column layout: UPI QR on left, UPI ID + WhatsApp details on right
    const upiBoxSize = Math.min(240, lowerH - 56);
    const upiBoxX = lowerX + 36;
    const upiBoxY = lowerY + (lowerH - upiBoxSize) / 2;

    drawRoundedRect(ctx, upiBoxX, upiBoxY, upiBoxSize, upiBoxSize, 18);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.lineWidth = isBw ? 3 : 2;
    ctx.strokeStyle = isBw ? '#000000' : theme.border;
    ctx.stroke();

    ctx.save();
    drawRoundedRect(ctx, upiBoxX + 8, upiBoxY + 8, upiBoxSize - 16, upiBoxSize - 16, 12);
    ctx.clip();
    drawImageCover(ctx, upiImg, upiBoxX + 8, upiBoxY + 8, upiBoxSize - 16, upiBoxSize - 16);
    ctx.restore();

    const textX = upiBoxX + upiBoxSize + 44;
    ctx.textAlign = 'left';

    ctx.fillStyle = isBw ? '#000000' : theme.accent;
    ctx.font = `800 32px ${fontStack}`;
    ctx.fillText('Pay via UPI', textX, lowerY + 86);

    if (cleanUpi) {
      ctx.fillStyle = theme.text;
      ctx.font = `700 30px ${fontStack}`;
      const upiLines = wrapTextLines(ctx, cleanUpi, lowerX + lowerW - textX - 36, 1);
      ctx.fillText(upiLines[0] || cleanUpi, textX, lowerY + 132);
    } else {
      ctx.fillStyle = theme.muted;
      ctx.font = `600 26px ${fontStack}`;
      ctx.fillText('Scan UPI QR with GPay, PhonePe or Paytm', textX, lowerY + 132);
    }

    if (displayPhone) {
      ctx.strokeStyle = isBw ? '#000000' : theme.border;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(textX, lowerY + 168);
      ctx.lineTo(lowerX + lowerW - 40, lowerY + 168);
      ctx.stroke();

      ctx.fillStyle = theme.muted;
      ctx.font = `700 24px ${fontStack}`;
      ctx.fillText('WHATSAPP ORDERS', textX, lowerY + 210);

      ctx.fillStyle = theme.text;
      ctx.font = `800 38px ${fontStack}`;
      ctx.fillText(displayPhone, textX, lowerY + 258);
    }
  } else {
    // Clean centered box: "Pay via UPI on WhatsApp" + optional UPI ID + WhatsApp number
    ctx.textAlign = 'center';
    const centerBoxY = lowerY + 76;

    // Pill badge
    ctx.fillStyle = isBw ? '#000000' : theme.accent;
    drawRoundedRect(ctx, W / 2 - 220, centerBoxY - 38, 440, 58, 29);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 28px ${fontStack}`;
    ctx.fillText('Pay via UPI on WhatsApp', W / 2, centerBoxY);

    let infoY = centerBoxY + 62;
    if (cleanUpi) {
      ctx.fillStyle = theme.text;
      ctx.font = `700 34px ${fontStack}`;
      ctx.fillText(`UPI ID: ${cleanUpi}`, W / 2, infoY);
      infoY += 54;
    } else {
      ctx.fillStyle = theme.muted;
      ctx.font = `600 28px ${fontStack}`;
      ctx.fillText('Send your order on WhatsApp & we will share payment details', W / 2, infoY);
      infoY += 54;
    }

    if (displayPhone) {
      ctx.fillStyle = theme.muted;
      ctx.font = `700 24px ${fontStack}`;
      ctx.fillText('WHATSAPP NUMBER', W / 2, infoY + 8);

      ctx.fillStyle = theme.text;
      ctx.font = `800 44px ${fontStack}`;
      ctx.fillText(displayPhone, W / 2, infoY + 58);
    }
  }

  // Footer: "Order Kit by Hornbill AI Studio"
  ctx.textAlign = 'center';
  ctx.fillStyle = theme.muted;
  ctx.font = `600 24px ${fontStack}`;
  ctx.fillText('Order Kit by Hornbill AI Studio', W / 2, H - 72);

  // Diagonal PREVIEW watermark (when toggle ON)
  if (input.showWatermark) {
    drawPreviewWatermark(ctx, W, H);
  }

  return canvas.toDataURL('image/png');
}

export interface StatusCardKitInput {
  shopName: string;
  town: string;
  whatsappNumber: string;
  shopUrl: string;
  shortUrl: string;
  items: ShopItem[];
  themeId: OrderKitThemeId;
  showWatermark: boolean;
}

export interface StatusCardResult {
  dataUrl: string;
  sizeBytes: number;
  mimeType: 'image/jpeg';
}

function dataUrlByteSize(dataUrl: string): number {
  const base64 = dataUrl.split(',')[1] || '';
  return Math.floor((base64.length * 3) / 4);
}

export async function generateOrderKitStatusCard(
  input: StatusCardKitInput
): Promise<StatusCardResult> {
  const W = 1080;
  const H = 1920;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas not available');

  const theme = getOrderKitTheme(input.themeId);
  const isBw = theme.id === 'ink-saver';
  const fontStack = '"Plus Jakarta Sans", system-ui, -apple-system, sans-serif';

  // Background
  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, W, H);

  // Top banner
  const bannerH = 278;
  ctx.fillStyle = isBw ? '#FFFFFF' : theme.accent;
  ctx.fillRect(0, 0, W, bannerH);
  if (isBw) {
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(0, bannerH);
    ctx.lineTo(W, bannerH);
    ctx.stroke();
  }

  // Subtle heritage diamond bar inside banner
  if (theme.id === 'naga-heritage') {
    ctx.fillStyle = '#1F1D1A';
    ctx.fillRect(0, bannerH - 18, W, 18);
    ctx.fillStyle = '#FAF6F0';
    for (let dx = 28; dx < W; dx += 40) {
      ctx.beginPath();
      ctx.moveTo(dx, bannerH - 15);
      ctx.lineTo(dx + 9, bannerH - 9);
      ctx.lineTo(dx, bannerH - 3);
      ctx.lineTo(dx - 9, bannerH - 9);
      ctx.closePath();
      ctx.fill();
    }
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = isBw ? '#000000' : theme.accentText;
  ctx.font = `800 64px ${fontStack}`;
  const shopNameLines = wrapTextLines(ctx, input.shopName.trim() || 'My Shop', W - 120, 2);
  let by = shopNameLines.length > 1 ? 104 : 132;
  shopNameLines.forEach((line) => {
    ctx.fillText(line, W / 2, by);
    by += 72;
  });

  if (input.town.trim()) {
    ctx.fillStyle = isBw ? '#222222' : 'rgba(255,255,255,0.92)';
    ctx.font = `700 32px ${fontStack}`;
    ctx.fillText(input.town.trim(), W / 2, Math.min(by + 6, bannerH - 42));
  }

  // 2x2 Product Grid
  const gridPadX = 64;
  const gridGap = 28;
  const gridTop = bannerH + 54;
  const gridBottom = 1430;
  const gridH = gridBottom - gridTop;
  const cellW = (W - gridPadX * 2 - gridGap) / 2;
  const cellH = (gridH - gridGap) / 2;

  const displayItems = input.items.slice(0, 4);

  if (displayItems.length === 0) {
    // Graceful empty state card
    drawRoundedRect(ctx, gridPadX, gridTop + 120, W - gridPadX * 2, gridH - 240, 36);
    ctx.fillStyle = theme.surface;
    ctx.fill();
    ctx.lineWidth = isBw ? 4 : 3;
    ctx.strokeStyle = isBw ? '#000000' : theme.border;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = theme.text;
    ctx.font = `800 48px ${fontStack}`;
    ctx.fillText('Fresh Menu Ready!', W / 2, gridTop + gridH / 2 - 20);
    ctx.fillStyle = theme.muted;
    ctx.font = `600 32px ${fontStack}`;
    ctx.fillText('Scan the QR code below to see today’s items', W / 2, gridTop + gridH / 2 + 40);
  } else {
    for (let i = 0; i < 4; i++) {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const x = gridPadX + col * (cellW + gridGap);
      const y = gridTop + row * (cellH + gridGap);
      const item = displayItems[i];

      if (!item) {
        // Clean placeholder slot when fewer than 4 products
        drawRoundedRect(ctx, x, y, cellW, cellH, 30);
        ctx.fillStyle = isBw ? '#FFFFFF' : theme.accentSoft;
        ctx.fill();
        ctx.lineWidth = isBw ? 3 : 2;
        ctx.setLineDash([12, 10]);
        ctx.strokeStyle = isBw ? '#000000' : theme.border;
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.textAlign = 'center';
        ctx.fillStyle = isBw ? '#000000' : theme.accent;
        ctx.font = `800 34px ${fontStack}`;
        ctx.fillText('More items', x + cellW / 2, y + cellH / 2 - 10);
        ctx.fillStyle = theme.muted;
        ctx.font = `600 26px ${fontStack}`;
        ctx.fillText('in full menu ↓', x + cellW / 2, y + cellH / 2 + 34);
        continue;
      }

      // Product Card
      drawRoundedRect(ctx, x, y, cellW, cellH, 30);
      ctx.fillStyle = theme.surface;
      ctx.fill();
      ctx.lineWidth = isBw ? 4 : 3;
      ctx.strokeStyle = isBw ? '#000000' : theme.border;
      ctx.stroke();

      // Photo area (top 68% of card)
      const imgPad = 14;
      const imgW = cellW - imgPad * 2;
      const imgH = Math.round(cellH * 0.66);
      const imgX = x + imgPad;
      const imgY = y + imgPad;

      const prodImg = await loadImageSafe(item.photo);
      ctx.save();
      drawRoundedRect(ctx, imgX, imgY, imgW, imgH, 22);
      ctx.clip();
      if (prodImg) {
        drawImageCover(ctx, prodImg, imgX, imgY, imgW, imgH);
      } else {
        ctx.fillStyle = isBw ? '#FFFFFF' : theme.accentSoft;
        ctx.fillRect(imgX, imgY, imgW, imgH);
        ctx.textAlign = 'center';
        ctx.fillStyle = isBw ? '#000000' : theme.accent;
        ctx.font = `800 72px ${fontStack}`;
        ctx.fillText((item.name || 'P').slice(0, 2).toUpperCase(), imgX + imgW / 2, imgY + imgH / 2 + 24);
      }
      ctx.restore();

      if (isBw && !prodImg) {
        drawRoundedRect(ctx, imgX, imgY, imgW, imgH, 22);
        ctx.lineWidth = 2;
        ctx.strokeStyle = '#000000';
        ctx.stroke();
      }

      // Price pill overlaid on bottom-right of image
      const priceText = formatINR(item.price);
      ctx.font = `800 32px ${fontStack}`;
      const pillW = ctx.measureText(priceText).width + 38;
      const pillH = 54;
      const pillX = imgX + imgW - pillW - 14;
      const pillY = imgY + imgH - pillH - 14;

      drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 27);
      ctx.fillStyle = isBw ? '#000000' : theme.accent;
      ctx.fill();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(priceText, pillX + pillW / 2, pillY + 38);

      // Product Name below image
      ctx.textAlign = 'left';
      ctx.fillStyle = theme.text;
      ctx.font = `800 32px ${fontStack}`;
      const pNameLines = wrapTextLines(ctx, item.name || 'Product', cellW - 44, 2);
      let py = imgY + imgH + 46;
      pNameLines.forEach((line) => {
        ctx.fillText(line, x + 22, py);
        py += 38;
      });
      if (item.size && pNameLines.length === 1) {
        ctx.fillStyle = theme.muted;
        ctx.font = `600 24px ${fontStack}`;
        ctx.fillText(item.size, x + 22, py);
      }
    }
  }

  // Bottom Card with QR code, CTA, WhatsApp number
  const botX = 64;
  const botY = 1474;
  const botW = W - 128;
  const botH = 380;

  drawRoundedRect(ctx, botX, botY, botW, botH, 38);
  ctx.fillStyle = theme.surface;
  ctx.fill();
  ctx.lineWidth = isBw ? 5 : 4;
  ctx.strokeStyle = isBw ? '#000000' : theme.accent;
  ctx.stroke();

  const qrSize = 264;
  const qrX = botX + 44;
  const qrY = botY + (botH - qrSize) / 2;

  drawRoundedRect(ctx, qrX - 12, qrY - 12, qrSize + 24, qrSize + 24, 24);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = isBw ? 3 : 2;
  ctx.strokeStyle = isBw ? '#000000' : theme.border;
  ctx.stroke();

  const qrCanvas = await generateQrCanvas(input.shopUrl, qrSize, isBw ? '#000000' : theme.text);
  ctx.drawImage(qrCanvas, qrX, qrY, qrSize, qrSize);

  const infoX = qrX + qrSize + 48;
  const infoMaxW = botX + botW - infoX - 36;
  ctx.textAlign = 'left';

  ctx.fillStyle = isBw ? '#000000' : theme.accent;
  ctx.font = `800 40px ${fontStack}`;
  const ctaLines = wrapTextLines(ctx, 'Tap Link or Scan to Order on WhatsApp', infoMaxW, 3);
  let cy = botY + 104;
  ctaLines.forEach((line) => {
    ctx.fillText(line, infoX, cy);
    cy += 48;
  });

  const displayPhone = formatDisplayWhatsApp(input.whatsappNumber);
  if (displayPhone) {
    ctx.fillStyle = theme.text;
    ctx.font = `800 42px ${fontStack}`;
    ctx.fillText(displayPhone, infoX, Math.min(cy + 28, botY + botH - 76));
  }

  ctx.fillStyle = theme.muted;
  ctx.font = `600 23px ${fontStack}`;
  ctx.fillText(input.shortUrl, infoX, botY + botH - 36);

  // Diagonal PREVIEW watermark (when toggle ON)
  if (input.showWatermark) {
    drawPreviewWatermark(ctx, W, H);
  }

  // Export as compressed JPEG strictly under 300 KB
  const MAX_BYTES = 300 * 1024;
  let quality = 0.85;
  let dataUrl = canvas.toDataURL('image/jpeg', quality);
  let sizeBytes = dataUrlByteSize(dataUrl);

  while (sizeBytes > MAX_BYTES && quality > 0.4) {
    quality = Math.max(0.4, quality - 0.08);
    dataUrl = canvas.toDataURL('image/jpeg', quality);
    sizeBytes = dataUrlByteSize(dataUrl);
  }

  return { dataUrl, sizeBytes, mimeType: 'image/jpeg' };
}

export interface QuickReplyItem {
  id: string;
  shortcut: string;
  title: string;
  text: string;
}

export function buildQuickReplies(params: {
  shopName: string;
  shopUrl: string;
  upiId: string;
  whatsappNumber: string;
  deliveryAreas?: string;
  deliveryTime?: string;
  deliveryFee?: number;
  freeDeliveryAbove?: number;
}): QuickReplyItem[] {
  const name = params.shopName.trim() || 'our shop';
  const url = params.shopUrl;
  const upi = params.upiId.trim();
  const phone = formatDisplayWhatsApp(params.whatsappNumber);

  const deliveryParts: string[] = [];
  if (params.deliveryAreas?.trim()) {
    deliveryParts.push(`We deliver in: ${params.deliveryAreas.trim()}.`);
  }
  if (params.deliveryTime?.trim()) {
    deliveryParts.push(`Typical time: ${params.deliveryTime.trim()}.`);
  }
  if (typeof params.deliveryFee === 'number' && params.deliveryFee > 0) {
    const freeNote =
      typeof params.freeDeliveryAbove === 'number' && params.freeDeliveryAbove > 0
        ? ` (Free above ₹${params.freeDeliveryAbove})`
        : '';
    deliveryParts.push(`Delivery fee: ₹${params.deliveryFee}${freeNote}.`);
  } else {
    deliveryParts.push('Pickup & local delivery available.');
  }

  return [
    {
      id: 'menu',
      shortcut: '/menu',
      title: 'Send Menu Link',
      text: `Hi! Welcome to ${name}.\nBrowse our latest menu & prices here:\n${url}\n\nJust tap items and send your order on WhatsApp!`,
    },
    {
      id: 'upi',
      shortcut: '/upi',
      title: 'UPI Payment Details',
      text: upi
        ? `Payment details for ${name}:\nUPI ID: ${upi}\n(GPay / PhonePe / Paytm)\n\nPlease share a screenshot here after paying so we can confirm your order.`
        : `Payment for ${name}:\nYou can pay via UPI (GPay / PhonePe / Paytm) or Cash on Delivery.\nLet me know your order and I will share the payment QR!`,
    },
    {
      id: 'delivery',
      shortcut: '/delivery',
      title: 'Delivery Info',
      text: `Delivery info for ${name}:\n${deliveryParts.join('\n')}\nSend your location/landmark along with your order from ${url}.`,
    },
    {
      id: 'preorder',
      shortcut: '/preorder',
      title: 'Pre-Order While Closed',
      text: `Hi! ${name} is currently closed, but we are accepting pre-orders.\nReserve your items anytime at:\n${url}\nWe will confirm your order on WhatsApp as soon as we reopen!`,
    },
    {
      id: 'confirm',
      shortcut: '/confirm',
      title: 'Order Confirmed',
      text: `Your order with ${name} is CONFIRMED!\nWe are preparing it carefully. ${
        upi ? `If paying via UPI, use ${upi}. ` : ''
      }We will message you once it is ready for pickup/delivery.${
        phone ? `\nNeed help? WhatsApp: ${phone}` : ''
      }`,
    },
    {
      id: 'thanks',
      shortcut: '/thanks',
      title: 'Thank You',
      text: `Thank you for ordering from ${name}!\nWe truly appreciate your support for a local business.\nOrder again anytime at: ${url}`,
    },
  ];
}
