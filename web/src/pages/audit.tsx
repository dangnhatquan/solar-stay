import { useInfiniteQuery } from '@tanstack/react-query';
import { Button, Empty, Timeline, Typography } from 'antd';
import { api, dm, money, span, STATUS, Status, useRooms, vnDate, vnTime } from '../lib';
import { Loading } from '../ui';

type Row = { id: number; at: string; actor: string; action: 'insert' | 'update' | 'delete'; entity: string; entityId: number; before: any; after: any };
const WHAT: Record<string, string> = { users: 'tài khoản', rooms: 'phòng', bookings: 'booking', guests: 'khách', revenue_targets: 'KPI' };
const DO = { insert: 'thêm', update: 'sửa', delete: 'xóa' };
const FIELD: Record<string, string> = {
  room_id: 'Phòng', customer_name: 'Tên khách', phone: 'Điện thoại', note: 'Ghi chú', start_at: 'Nhận phòng', end_at: 'Trả phòng', status: 'Trạng thái', total: 'Thành tiền', deposit: 'Tiền cọc',
  code: 'Số phòng', name: 'Tên phòng', checkin_guide: 'Hướng dẫn nhận phòng', board_title: 'Tiêu đề bảng giá', rates: 'Giá', later_rates: 'Giá sau đó', amenities: 'Tiện ích', photos: 'Ảnh',
  full_name: 'Họ tên', id_number: 'Số CCCD', date_of_birth: 'Ngày sinh', gender: 'Giới tính', address: 'Địa chỉ', display_name: 'Tên hiển thị', active: 'Được đăng nhập', session_version: 'Mật khẩu', phase1: 'Phase 1', phase2: 'Phase 2',
};

export function AuditList({ entity, entityId }: { entity?: string; entityId?: number }) {
  const rooms = useRooms();
  const q = useInfiniteQuery({
    queryKey: ['audit', entity, entityId], initialPageParam: 0,
    queryFn: ({ pageParam }) => api<Row[]>('GET', `/audit?${new URLSearchParams({ ...(entity && { entity }), ...(entityId && { entityId: String(entityId) }), ...(pageParam && { beforeId: String(pageParam) }) })}`),
    getNextPageParam: last => (last.length === 50 ? last.at(-1)!.id : undefined),
  });
  const show = (k: string, v: any): string => {
    if (v === null || v === undefined || v === '') return 'trống';
    if (k === 'status') return STATUS[v as Status];
    if (['total', 'deposit', 'phase1', 'phase2'].includes(k)) return money(v);
    if (k === 'start_at' || k === 'end_at') return `${vnTime(v)} ${dm(vnDate(v))}`;
    if (k === 'room_id') { const r = rooms.data?.find(r => r.id === v); return r ? `${r.name} ${r.code}` : `#${v}`; }
    if (k === 'photos') return `${v.filter(Boolean).length} ảnh`;
    if (k === 'rates' || k === 'later_rates') return `3h ${money(v.h3)}, 5h ${money(v.h5)}, đêm ${money(v.overnight)}, ngày ${money(v.day)}, thêm giờ ${money(v.extra)}`;
    if (typeof v === 'boolean') return v ? 'có' : 'không';
    return Array.isArray(v) ? v.join(', ') : String(v);
  };
  const changes = (r: Row) => Object.keys(FIELD)
    .filter(k => r.before && r.after && JSON.stringify(r.before[k]) !== JSON.stringify(r.after[k]))
    .map(k => (k === 'session_version' ? 'Đổi mật khẩu' : `${FIELD[k]}: ${show(k, r.before[k])} → ${show(k, r.after[k])}`));
  const name = (r: Row) => {
    const x = r.after ?? r.before;
    if (r.entity === 'rooms') return `${x.name} ${x.code}`;
    if (r.entity === 'users') return x.username;
    if (r.entity === 'guests') return `${x.full_name || 'chưa có tên'} (booking #${x.booking_id})`;
    if (r.entity === 'revenue_targets') return `tháng ${x.month.slice(5)}/${x.month.slice(0, 4)}`;
    return `#${r.entityId}`;
  };
  const rows = q.data?.pages.flat();
  if (!rows) return <Loading error={q.error} />;
  if (!rows.length) return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có thay đổi nào" />;
  return (
    <>
      <Timeline items={rows.map(r => {
        const removed = r.action === 'update' && r.after.deleted_at && !r.before.deleted_at;
        return {
          key: r.id,
          content: <><div><strong>{r.actor}</strong> {removed ? 'xóa' : DO[r.action]} {WHAT[r.entity]} {name(r)} <Typography.Text type="secondary">{vnTime(r.at)} {dm(vnDate(r.at))}</Typography.Text></div><Typography.Text type="secondary">
            {r.entity === 'bookings' && r.action === 'insert' && <div>{show('room_id', r.after.room_id)}, {span(r.after.start_at, r.after.end_at)}, {money(r.after.total)}</div>}
            {r.entity === 'revenue_targets' && r.action === 'insert' && <div>Phase 1: {money(r.after.phase1)}, Phase 2: {money(r.after.phase2)}</div>}
            {changes(r).map(c => <div key={c}>{c}</div>)}
          </Typography.Text></>,
        };
      })} />
      {q.hasNextPage && <Button loading={q.isFetchingNextPage} onClick={() => q.fetchNextPage()}>Xem cũ hơn</Button>}
    </>
  );
}
