import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';

export type IdCard = { idNumber: string; fullName: string; dateOfBirth: string | null; gender: string; address: string };

// The library fetches its wasm from a CDN by default; load the local copy instead
const wasm = readFile(fileURLToPath(import.meta.resolve('zxing-wasm/reader/zxing_reader.wasm')));
const ready = wasm.then(b => prepareZXingModule({ overrides: { wasmBinary: b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer }, fireImmediately: true }));

const isoDate = (d: string, m: string, y: string) => {
  const s = `${y}-${m}-${d}`, t = new Date(s);
  return !isNaN(+t) && t.toISOString().startsWith(s) && +y > 1900 ? s : null;
};
const validId = (s: string) => /^0\d{11}$/.test(s) && +s.slice(0, 3) >= 1 && +s.slice(0, 3) <= 96;

/** QR on the card: số CCCD|số CMND cũ|họ tên|ddmmyyyy|giới tính|địa chỉ|ngày cấp */
export function parseQr(text: string): IdCard | null {
  const f = text.split('|').map(x => x.trim());
  if (f.length < 6 || !validId(f[0])) return null;
  const d = /^(\d\d)(\d\d)(\d{4})$/.exec(f[3]);
  return { idNumber: f[0], fullName: f[2], dateOfBirth: d && isoDate(d[1], d[2], d[3]), gender: f[4], address: f[5] };
}

/** Printed text (front) or the machine-readable lines (back). Fields it cannot read stay empty. */
export function parseText(text: string): IdCard | null {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  const joined = lines.join('\n');

  const mrz = /VNM\d{10}(\d{12})/.exec(joined.replace(/[ <]/g, ''));
  if (mrz && validId(mrz[1])) {
    const l2 = /\b(\d\d)(\d\d)(\d\d)\d([MF])\d{7}/.exec(joined.replace(/ /g, ''));
    const l3 = lines.map(l => l.replace(/ /g, '')).find(l => /^[A-Z]+<<[A-Z<]+$/.test(l));
    const century = +mrz[1][3] >= 2 ? '20' : '19'; // 4th digit: 0-1 born 19xx, 2-3 born 20xx
    return {
      idNumber: mrz[1],
      fullName: l3 ? l3.replace(/<+/g, ' ').trim() : '',
      dateOfBirth: l2 && isoDate(l2[3], l2[2], century + l2[1]),
      gender: l2 ? (l2[4] === 'M' ? 'Nam' : 'Nữ') : '',
      address: '',
    };
  }

  const idNumber = (joined.match(/\d[\d ]{10,16}\d/g) ?? []).map(x => x.replace(/ /g, '')).find(validId);
  if (!idNumber) return null;
  const after = (re: RegExp) => {
    const i = lines.findIndex(l => re.test(l));
    return i < 0 ? [] : [lines[i].replace(/^.*[:;]/, '').trim(), ...lines.slice(i + 1, i + 3)];
  };
  const isName = (l: string) => /^\p{Lu}+( \p{Lu}+)+$/u.test(l);
  const dob = /(\d\d)\/(\d\d)\/(\d{4})/.exec(joined);
  const sex = /(?:Sex|tính)\W{0,4}(?:Sex)?\W{0,4}(Nam|Nữ)/i.exec(joined);
  const home = after(/residence|thường trú/i).slice(0, 2).filter(l => l && !/expiry|giá trị|\d\d\/\d\d\/\d{4}/i.test(l));
  return {
    idNumber,
    fullName: after(/full name|họ và tên|họ, chữ/i).find(isName) ?? '',
    dateOfBirth: dob && isoDate(dob[1], dob[2], dob[3]),
    gender: sex?.[1] ?? '',
    address: home.join(', '),
  };
}

const tesseract = (png: Buffer) =>
  new Promise<string>((ok, fail) => {
    const p = execFile('tesseract', ['stdin', 'stdout', '-l', 'vie+eng'], { timeout: 30_000, maxBuffer: 4e6 }, (e, out) => (e ? fail(e) : ok(out)));
    p.stdin!.on('error', () => {});
    p.stdin!.end(png);
  });

export async function readIdCard(image: Buffer): Promise<{ card: IdCard; source: 'qr' | 'ocr' } | null> {
  await ready;
  for (const size of [2400, 1200]) {
    const jpg = await sharp(image).rotate().resize(size, size, { fit: 'inside', withoutEnlargement: size > 2000 }).jpeg({ quality: 95 }).toBuffer();
    for (const r of await readBarcodes(new Uint8Array(jpg), { formats: ['QRCode'], tryHarder: true })) {
      const card = parseQr(r.text);
      if (card) return { card, source: 'qr' };
    }
  }
  const png = await sharp(image).rotate().resize(1800, 1800, { fit: 'inside' }).grayscale().normalize().png().toBuffer();
  const card = parseText(await tesseract(png));
  return card && { card, source: 'ocr' };
}
