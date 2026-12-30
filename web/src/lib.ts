import { QueryClient, useQuery } from '@tanstack/react-query';

export type Rates = { h3: number; h5: number; overnight: number; day: number; extra: number };
export type Room = { id: number; code: string; name: string; checkinGuide: string; boardTitle: string; rates: Rates; laterRates: Rates | null; amenities: string[]; photos: (string | null)[] };
export type Status = 'new' | 'deposited' | 'checked_in' | 'completed' | 'cancelled';
export type Booking = { id: number; roomId: number; roomCode: string; roomName: string; customerName: string; phone: string; note: string; start: string; end: string; blockedUntil: string; status: Status; total: number; deposit: number; createdAt: string; createdBy: string; guestCount?: number };
export type Guest = { id: number; fullName: string; idNumber: string; dateOfBirth: string | null; gender: string; address: string; photos: string[] };
export type Line = { label: string; amount: number };
export type BookingDetail = Booking & { guests: Guest[]; lines: Line[] };
export type Offer = { roomId: number; code: string; name: string; available: boolean; total: number; lines: Line[]; conflicts: { id: number; start: string; end: string; blockedUntil: string }[] };
export type User = { id: number; username: string; displayName: string };

/** Phone photos are often over 3 MB; the server keeps 2400px anyway, and Netlify refuses bodies near 8 MB. */
export async function shrink(file: File): Promise<Blob> {
  if (file.size < 3e6) return file;
  try {
    const img = await createImageBitmap(file), k = Math.min(1, 2600 / Math.max(img.width, img.height));
    const c = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * k), height: Math.round(img.height * k) });
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    return (await new Promise<Blob | null>(ok => c.toBlob(ok, 'image/jpeg', 0.9))) ?? file;
  } catch {
    return file; // let the server judge it
  }
}

export const STATUS: Record<Status, string> = { new: 'Mới', deposited: 'Đã cọc', checked_in: 'Đang ở', completed: 'Hoàn thành', cancelled: 'Đã hủy' };

export class ApiError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}
export async function api<T = any>(method: string, path: string, body?: unknown): Promise<T> {
  const form = body instanceof FormData;
  let r: Response;
  try {
    r = await fetch(`/api${path}`, { method, headers: body && !form ? { 'content-type': 'application/json' } : {}, body: form ? body : body ? JSON.stringify(body) : undefined });
  } catch {
    throw new ApiError('Mất kết nối. Kiểm tra mạng rồi thử lại.', 0);
  }
  if (r.status === 204) return undefined as T;
  const data = await r.json().catch(() => null);
  if (r.ok) return data;
  if (r.status === 401 && path !== '/auth/login') queryClient.setQueryData(['me'], null);
  throw new ApiError(r.status === 413 ? 'Ảnh quá nặng, tối đa 20 MB.' : (data?.message ?? 'Máy chủ không phản hồi. Thử lại sau ít phút.'), r.status);
}

export const queryClient = new QueryClient({ defaultOptions: { queries: { retry: (n, e) => n < 2 && !(e instanceof ApiError && e.status >= 400 && e.status < 500), staleTime: 5_000 } } });
/** After any write, refresh whatever is on screen. */
export const refresh = () => queryClient.invalidateQueries({ predicate: q => q.queryKey[0] !== 'me' });

export const useRooms = () => useQuery({ queryKey: ['rooms'], queryFn: () => api<Room[]>('GET', '/rooms') });
export const useOffers = (start: string, end: string, bookingId?: number) =>
  useQuery({
    queryKey: ['offers', start, end, bookingId],
    queryFn: () => api<Offer[]>('GET', `/availability?start=${start}&end=${end}${bookingId ? `&bookingId=${bookingId}` : ''}`),
    enabled: +new Date(end) - +new Date(start) >= 30 * MIN,
    placeholderData: p => p,
  });

// ---- time: the business runs on Việt Nam time, whatever the phone is set to ----
export const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const VN = 7 * HOUR;
const shifted = (t: string | number | Date) => new Date(+new Date(t) + VN).toISOString();
export const vnDate = (t: string | number | Date) => shifted(t).slice(0, 10);
export const vnTime = (t: string | number | Date) => shifted(t).slice(11, 16);
export const at = (date: string, time: string) => new Date(`${date}T${time}:00+07:00`).toISOString();
export const plus = (t: string | number, ms: number) => new Date(+new Date(t) + ms).toISOString();
export const addDays = (date: string, n: number) => vnDate(+new Date(at(date, '12:00')) + n * DAY);
export const today = () => vnDate(Date.now());
export const dm = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;
const WEEKDAY = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'];
export const dayName = (date: string) => {
  const n = Math.round((+new Date(date) - +new Date(today())) / DAY);
  return n === 0 ? 'Hôm nay' : n === 1 ? 'Ngày mai' : n === -1 ? 'Hôm qua' : WEEKDAY[new Date(date).getUTCDay()];
};
export const span = (start: string, end: string) =>
  vnDate(start) === vnDate(end) ? `${vnTime(start)}–${vnTime(end)}, ${dm(vnDate(start))}` : `${vnTime(start)} ${dm(vnDate(start))} – ${vnTime(end)} ${dm(vnDate(end))}`;
export const nextHalfHour = () => new Date(Math.ceil(Date.now() / (30 * MIN)) * 30 * MIN).toISOString();

export const money = (n: number) => `${n.toLocaleString('vi-VN')}đ`;
export const short = (n: number) => (n % 1000 || !n ? n.toLocaleString('vi-VN') : `${(n / 1000).toLocaleString('vi-VN')}k`);

/** Phone: share sheet (Zalo, Messenger…). Computer: clipboard. */
export async function sendText(text: string): Promise<'shared' | 'copied' | 'cancelled'> {
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try {
      await navigator.share({ text });
      return 'shared';
    } catch (e: any) {
      if (e.name === 'AbortError') return 'cancelled';
    }
  }
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // clipboard needs https; on plain http fall back to the old way
    const t = Object.assign(document.createElement('textarea'), { value: text });
    (document.activeElement?.parentElement ?? document.body).append(t); // inside any open drawer, which traps focus
    t.select();
    document.execCommand('copy');
    t.remove();
  }
  return 'copied';
}
