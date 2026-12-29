import QRCode from 'qrcode';
import sharp from 'sharp';

/** A made-up card with the layout of a CCCD front, slightly tilted like a phone photo. */
export async function card(qr: string | null) {
  const t = (x: number, y: number, s: string, size = 34) => `<text x="${x}" y="${y}" font-size="${size}">${s}</text>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="1000" font-family="DejaVu Sans, sans-serif"><rect width="1600" height="1000" fill="#e4eee6"/>
    ${t(500, 330, 'CĂN CƯỚC CÔNG DÂN', 48)}${t(500, 420, 'Số / No.: 079099001234', 44)}${t(500, 490, 'Họ và tên / Full name:', 28)}${t(500, 545, 'TRẦN THỊ BÍCH NGỌC', 42)}
    ${t(500, 610, 'Ngày sinh / Date of birth: 20/05/1999')}${t(500, 670, 'Giới tính / Sex: Nữ     Quốc tịch / Nationality: Việt Nam', 30)}
    ${t(500, 790, 'Nơi thường trú / Place of residence: 12 Lê Lợi', 30)}${t(500, 840, 'Bến Nghé, Quận 1, TP. Hồ Chí Minh', 30)}</svg>`;
  const over = qr ? [{ input: await QRCode.toBuffer(qr, { width: 260, margin: 2 }), left: 1300, top: 40 }] : [];
  const flat = await sharp(Buffer.from(svg)).composite(over).png().toBuffer();
  return sharp(flat).rotate(2, { background: '#777' }).jpeg({ quality: 85 }).toBuffer();
}
export const noise = () => sharp({ create: { width: 400, height: 300, channels: 3, background: '#a86' } }).jpeg().toBuffer();
