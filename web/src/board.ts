import '@fontsource-variable/quicksand';
import '@fontsource/be-vietnam-pro/400.css';
import '@fontsource/be-vietnam-pro/500.css';
import { Rates, Room, short } from './lib';

/** Price board, 1080×1350. Every number here comes from the approved Solar Stay template. */
const W = 1080, H = 1350, SAND = '#F0E3D0', INK = '#3B241A', CLAY = '#B4532F', AMBER = '#D9925F', EMPTY = '#DCC7A8';
const HOUSE = new Path2D('M72.0 675.3L72.0 356.8Q72.0 348.0 86.7 336.2L267.3 191.8Q282.0 180.0 296.7 191.8L477.3 336.2Q492.0 348.0 492.0 356.8L492.0 675.3Q492.0 690.0 477.3 690.0L86.7 690.0Q72.0 690.0 72.0 675.3Z');
const SMALL = [[72, 710], [292, 710], [72, 932], [292, 932]];
const ROWS: [keyof Rates, string, string][] = [
  ['h3', 'Combo 3 giờ', ''], ['h5', 'Combo 5 giờ', ''], ['overnight', 'Qua đêm', '21h – 9h hôm sau'], ['day', 'Cả ngày', '14h – 12h hôm sau'], ['extra', 'Thêm 1 giờ', ''],
];
export const ICONS: Record<string, string> = {
  'Máy chiếu': '<rect x="6" y="20" width="52" height="26" rx="6"/><circle cx="24" cy="33" r="7"/><path d="M42 29h8M42 37h8M14 46v6M50 46v6"/>',
  'Máy lạnh': '<rect x="6" y="12" width="52" height="22" rx="6"/><path d="M14 26h36M18 42c0 5-4 5-4 10M32 42v10M46 42c0 5 4 5 4 10"/>',
  'Đèn cam': '<path d="M12 30a20 20 0 0 1 40 0zM32 30v24M22 54h20"/>',
  'Tranh cam': '<rect x="10" y="8" width="44" height="48" rx="3"/><path d="M10 42c10-12 18 4 26-6s12-6 18-2"/><circle cx="24" cy="22" r="5"/>',
  'Đèn hắt trần': '<path d="M6 12h52M14 12c0 10 8 16 18 16s18-6 18-16M32 36v8M18 34l-5 7M46 34l5 7"/>',
  'Tủ quần áo': '<rect x="12" y="6" width="40" height="48" rx="4"/><path d="M32 6v48M26 28v6M38 28v6"/>',
  'Bàn trang điểm': '<circle cx="32" cy="20" r="14"/><path d="M8 40h48M14 40v16M50 40v16M32 34v6"/>',
};
const ANY = '<circle cx="32" cy="32" r="24"/><path d="M21 33l8 8 15-17"/>';

const cache = new Map<string, Promise<HTMLImageElement>>();
const load = (src: string) => {
  if (!cache.has(src)) cache.set(src, new Promise((ok, no) => {
    const i = new Image();
    i.onload = () => ok(i);
    i.onerror = () => { cache.delete(src); no(new Error('Không tải được ảnh cho bảng giá.')); };
    i.src = src;
  }));
  return cache.get(src)!;
};
const icon = (name: string) => load(`data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="68" height="68" viewBox="0 0 64 64" fill="none" stroke="${CLAY}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] ?? ANY}</svg>`)}`);

export type Board = Pick<Room, 'name' | 'code' | 'boardTitle' | 'rates' | 'laterRates' | 'amenities' | 'photos'>;

export async function drawBoard(canvas: HTMLCanvasElement, b: Board, current: () => boolean) {
  const HEAD = '"Quicksand Variable", sans-serif', BODY = '"Be Vietnam Pro", sans-serif', text = 'Giá khai trương ộ';
  const [logo, icons, photos] = await Promise.all([
    load('/logo.svg'), Promise.all(b.amenities.map(icon)), Promise.all(b.photos.map(p => (p ? load(`/api/files/rooms/${p}`) : null))),
    document.fonts.load(`700 38px ${HEAD}`, text), document.fonts.load(`500 36px ${BODY}`, text), document.fonts.load(`400 25px ${BODY}`, text),
  ]);
  if (!current()) return; // a newer edit is already drawing
  canvas.width = W; canvas.height = H;
  const c = canvas.getContext('2d')!;
  c.fillStyle = SAND; c.fillRect(0, 0, W, H);

  const write = (s: string, x: number, y: number, font: string, color = INK, align: CanvasTextAlign = 'left', max?: number) => {
    c.font = font; c.fillStyle = color; c.textAlign = align; c.textBaseline = 'alphabetic'; c.fillText(s, x, y, max);
  };
  const photo = (img: HTMLImageElement | null, path: Path2D, x: number, y: number, w: number, h: number) => {
    c.save(); c.clip(path); c.fillStyle = EMPTY; c.fillRect(x, y, w, h);
    if (img) {
      const k = Math.max(w / img.width, h / img.height), sw = w / k, sh = h / k;
      c.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h);
    }
    c.restore();
  };
  photo(photos[0], HOUSE, 72, 180, 420, 510);
  SMALL.forEach(([x, y], i) => { const p = new Path2D(); p.roundRect(x, y, 200, 202, 24); photo(photos[i + 1], p, x, y, 200, 202); });

  c.drawImage(logo, 370, 64, 340, (340 * logo.height) / logo.width);
  write(b.boardTitle, 1008, 216, `700 38px ${HEAD}`, CLAY, 'right', 468);

  const rh = 725 / ROWS.length;
  c.fillStyle = AMBER;
  for (let i = 0; i <= ROWS.length; i++) c.fillRect(540, 252 + i * rh, 468, 3);
  ROWS.forEach(([k, label, hours], i) => {
    const mid = 252 + i * rh + rh / 2 + 2, later = b.laterRates?.[k], two = later !== undefined && later !== b.rates[k];
    write(label, 540, mid + (hours ? -4 : 12), `500 36px ${BODY}`);
    if (hours) write(hours, 540, mid + 33, `400 25px ${BODY}`);
    write(short(b.rates[k]), 1008, mid + (two ? 5 : 20), `700 58px ${HEAD}`, INK, 'right');
    if (two) write(`sau đó ${short(later)}`, 1008, mid + 40, `400 24px ${BODY}`, INK, 'right');
  });
  b.amenities.forEach((a, i) => {
    const x = 540 + (i % 2) * 234, y = 1020 + (i >> 1) * 60;
    c.drawImage(icons[i], x, y, 34, 34);
    write(a, x + 44, y + 26, `400 25px ${BODY}`, INK, 'left', 186);
  });
  c.letterSpacing = '-2px';
  write(b.name, 72, 1258, `700 92px ${HEAD}`, INK, 'left', 300);
  c.letterSpacing = '0px';
  write(b.code, 492, 1258, `700 54px ${HEAD}`, CLAY, 'right');
  write('Nhắn Solar Stay để đặt phòng', 540, 1258, `500 30px ${BODY}`, INK, 'left', 468);
}

/** Phone: share sheet, where "Save Image" puts it in Photos. Computer: download. */
export async function saveBoard(canvas: HTMLCanvasElement, name: string) {
  const blob = await new Promise<Blob | null>(ok => canvas.toBlob(ok, 'image/png'));
  if (!blob) throw new Error('Không tạo được ảnh. Thử lại.');
  const file = new File([blob], `${name}.png`, { type: 'image/png' });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try { return await navigator.share({ files: [file] }); } catch (e: any) { if (e.name === 'AbortError') return; }
  }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: file.name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
