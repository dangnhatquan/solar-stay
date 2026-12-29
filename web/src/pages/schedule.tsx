import { LeftOutlined, PlusOutlined, RightOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Descriptions, Flex, FloatButton, Modal, Space, Statistic, theme } from 'antd';
import { PointerEvent as RPE, useEffect, useRef, useState } from 'react';
import { useBookingSheet } from '../booking-sheet';
import { addDays, api, at, Booking, dayName, dm, HOUR, MIN, money, plus, refresh, short, span, Status, today, useOffers, useRooms, vnDate, vnTime } from '../lib';
import { DateInput, Loading, PageTitle, StatusTag, useAction, useIsPhone } from '../ui';

const PX = 48; // per hour
const SPAN = 36; // hours shown: the day plus the next morning, so an overnight stay is whole
const STEP = 30 * MIN;

type Drag = { roomId: number; start: number; end: number; booking?: Booking };

export function Schedule() {
  const { token: t } = theme.useToken();
  const phone = useIsPhone();
  const [date, setDate] = useState(today);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [pending, setPending] = useState<Drag | null>(null);
  const [now, setNow] = useState(Date.now());
  const open = useBookingSheet();
  const rooms = useRooms();
  const from = +new Date(at(date, '00:00')), to = from + SPAN * HOUR;
  const list = useQuery({
    queryKey: ['calendar', date], refetchInterval: 20_000,
    queryFn: () => api<Booking[]>('GET', `/bookings?from=${new Date(from).toISOString()}&to=${new Date(to).toISOString()}`),
  });
  const scroller = useRef<HTMLDivElement>(null);
  const ready = !!rooms.data;

  useEffect(() => { const t = setInterval(() => setNow(Date.now()), MIN); return () => clearInterval(t); }, []);
  useEffect(() => {
    const h = date === today() ? (Date.now() - from) / HOUR - 1.5 : 7;
    scroller.current?.scrollTo({ top: Math.max(0, h * PX) });
  }, [date, ready]);

  const y = (t: number) => ((Math.min(Math.max(t, from), to) - from) / HOUR) * PX;
  /** Time under the pointer, snapped down to the half hour. */
  const timeAt = (clientY: number, col: Element) => from + Math.floor(((clientY - col.getBoundingClientRect().top) / PX) * 2) * STEP;

  /** Follows one pointer until release. */
  const track = (e: RPE, move: (t: number) => Drag, done: (d: Drag | null) => void) => {
    const col = (e.currentTarget as Element).closest('[data-col]')!, id = e.pointerId;
    let last: Drag | null = null;
    const onMove = (ev: PointerEvent) => { if (ev.pointerId === id) setDrag((last = move(timeAt(ev.clientY, col)))); };
    const end = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return;
      removeEventListener('pointermove', onMove); removeEventListener('pointerup', end); removeEventListener('pointercancel', end);
      setDrag(null);
      done(ev.type === 'pointerup' ? last : null);
    };
    addEventListener('pointermove', onMove); addEventListener('pointerup', end); addEventListener('pointercancel', end);
  };

  const pointer = useRef('mouse');
  const quick = (roomId: number, t: number) => open({ draft: { roomId, start: new Date(t).toISOString(), end: plus(t, 3 * HOUR) } });
  const drawNew = (e: RPE, roomId: number) => {
    pointer.current = e.pointerType;
    if (e.pointerType === 'touch' || e.button) return; // touch scrolls; a tap is handled by onClick
    e.preventDefault();
    const a = timeAt(e.clientY, e.currentTarget), y0 = e.clientY;
    let dragged = false;
    const lastY = (ev: PointerEvent) => { dragged ||= Math.abs(ev.clientY - y0) > 6; };
    addEventListener('pointermove', lastY);
    track(e, t => ({ roomId, start: Math.min(a, t), end: Math.max(a, t) + STEP }), d => {
      removeEventListener('pointermove', lastY);
      if (d && dragged) open({ draft: { roomId, start: new Date(d.start).toISOString(), end: new Date(d.end).toISOString() } });
      else quick(roomId, a);
    });
  };
  const resize = (e: RPE, b: Booking, side: 'start' | 'end') => {
    e.stopPropagation();
    e.preventDefault();
    const s = +new Date(b.start), n = +new Date(b.end);
    track(e, t => side === 'end' ? { roomId: b.roomId, booking: b, start: s, end: Math.max(t + STEP, s + STEP) } : { roomId: b.roomId, booking: b, start: Math.min(t, n - STEP), end: n },
      d => d && (d.start !== s || d.end !== n) && setPending(d));
  };

  const TONE: Record<Status, { background: string; borderColor: string; color: string }> = {
    new: { background: t.colorInfoBg, borderColor: t.colorInfoBorder, color: t.colorText },
    deposited: { background: t.colorWarningBg, borderColor: t.colorWarningBorder, color: t.colorText },
    checked_in: { background: t.colorSuccessBg, borderColor: t.colorSuccessBorder, color: t.colorText },
    completed: { background: '#f5f5f5', borderColor: t.colorBorder, color: t.colorTextSecondary },
    cancelled: { background: '#fff', borderColor: t.colorBorder, color: t.colorTextSecondary },
  };
  const line = `1px solid ${t.colorBorderSecondary}`;
  const hatch = `repeating-linear-gradient(135deg, ${t.colorBorderSecondary} 0 2px, #fff 2px 7px)`;

  return (
    <>
      <PageTitle actions={<>
        {date !== today() && <Button onClick={() => setDate(today())}>Hôm nay</Button>}
        <Space.Compact>
          <Button aria-label="Ngày trước" icon={<LeftOutlined />} onClick={() => setDate(addDays(date, -1))} />
          <DateInput aria-label="Chọn ngày" style={{ width: 150 }} value={date} onChange={setDate} />
          <Button aria-label="Ngày sau" icon={<RightOutlined />} onClick={() => setDate(addDays(date, 1))} />
        </Space.Compact>
        {!phone && <Button type="primary" icon={<PlusOutlined />} onClick={() => open({ draft: {} })}>Tạo booking</Button>}
      </>}>{dayName(date)}, {dm(date)}</PageTitle>

      {!rooms.data || !list.data ? <Loading error={rooms.error ?? list.error} /> : (
        <div ref={scroller} data-testid="calendar" style={{ background: '#fff', border: line, borderRadius: t.borderRadiusLG, overflow: 'auto', overscrollBehavior: 'contain', height: phone ? 'calc(100dvh - 285px)' : 'calc(100dvh - 140px)' }}>
          <div className="cal" style={{ gridTemplateColumns: `40px repeat(${rooms.data.length}, minmax(76px, 1fr))` }}>
            <div className="cal-head" style={{ left: 0, zIndex: 4, background: t.colorFillAlter, backgroundColor: '#fafafa', borderBottom: line }} />
            {rooms.data.map(r => <div key={r.id} className="cal-head" style={{ background: '#fafafa', borderBottom: line, borderLeft: line }}><strong>{r.name}</strong> {r.code}</div>)}
            <div className="cal-hours" style={{ height: SPAN * PX, background: '#fff', color: t.colorTextSecondary }}>
              {Array.from({ length: SPAN - 1 }, (_, i) => i + 1).map(h => <span key={h} style={{ top: h * PX }}>{h === 24 ? <strong>{dm(addDays(date, 1))}</strong> : `${h % 24}h`}</span>)}
            </div>
            {rooms.data.map(r => (
              <div key={r.id} data-col={r.code} className="cal-col" style={{ height: SPAN * PX, borderLeft: line, backgroundImage: `linear-gradient(${t.colorBorderSecondary} 1px, transparent 1px)`, backgroundSize: `100% ${PX}px` }}
                onPointerDown={e => drawNew(e, r.id)} onClick={e => pointer.current === 'touch' && quick(r.id, timeAt(e.clientY, e.currentTarget))}>
                {now > from && now < to && <div style={{ position: 'absolute', insetInline: 0, top: y(now), borderTop: `2px solid ${t.colorError}`, pointerEvents: 'none' }} />}
                {list.data.filter(b => b.roomId === r.id && b.status !== 'cancelled').map(b => {
                  const d = drag?.booking?.id === b.id ? drag : null;
                  const s = d?.start ?? +new Date(b.start), e = d?.end ?? +new Date(b.end), blocked = d ? e + (+new Date(b.blockedUntil) - +new Date(b.end)) : +new Date(b.blockedUntil);
                  const h = y(e) - y(s), editable = b.status !== 'completed';
                  return (
                    <div key={b.id}>
                      {blocked > e && <div className="cal-clean" style={{ top: y(e), height: y(blocked) - y(e), background: hatch, color: t.colorTextSecondary }}>{blocked - e >= HOUR && 'Dọn'}</div>}
                      {h > 0 && (
                        <div className="cal-item" style={{ ...TONE[b.status], top: y(s) + 1, height: h - 1, ...(d && { zIndex: 1, boxShadow: t.boxShadow }) }} onPointerDown={ev => ev.stopPropagation()} onClick={ev => ev.stopPropagation()}>
                          <button type="button" onClick={() => open({ id: b.id })}>
                            <strong>{b.customerName || 'Chưa có tên'}</strong>
                            <span>{vnTime(s)}–{vnTime(e)}</span>
                            {h > 60 && <span>{short(b.total)}</span>}
                          </button>
                          {editable && s >= from && <div className="cal-handle" data-handle="start" onPointerDown={ev => resize(ev, b, 'start')} />}
                          {editable && e <= to && <div className="cal-handle" data-handle="end" onPointerDown={ev => resize(ev, b, 'end')} />}
                        </div>
                      )}
                    </div>
                  );
                })}
                {drag && !drag.booking && drag.roomId === r.id && <div className="cal-item" style={{ top: y(drag.start), height: y(drag.end) - y(drag.start), background: t.colorPrimaryBg, borderColor: t.colorPrimary, padding: '4px 6px', pointerEvents: 'none' }}>{vnTime(drag.start)}–{vnTime(drag.end)}</div>}
              </div>
            ))}
          </div>
        </div>
      )}
      <Flex wrap gap={4} style={{ marginTop: 8 }} aria-label="Chú thích">{(['new', 'deposited', 'checked_in', 'completed'] as const).map(s => <StatusTag key={s} status={s} />)}</Flex>
      {phone && <FloatButton type="primary" icon={<PlusOutlined />} aria-label="Tạo booking" style={{ insetInlineEnd: 20, insetBlockEnd: 'calc(env(safe-area-inset-bottom) + 92px)', width: 56, height: 56 }} onClick={() => open({ draft: date === today() ? {} : { start: at(date, '14:00') } })} />}
      {pending && <ConfirmMove d={pending} onClose={() => setPending(null)} />}
    </>
  );
}

function ConfirmMove({ d, onClose }: { d: Drag; onClose: () => void }) {
  const b = d.booking!;
  const start = new Date(d.start).toISOString(), end = new Date(d.end).toISOString();
  const offers = useOffers(start, end, b.id);
  const o = offers.data?.find(x => x.roomId === b.roomId);
  const { busy, run } = useAction();
  const save = async () => {
    if (await run(() => api('PATCH', `/bookings/${b.id}`, { ...(d.start !== +new Date(b.start) ? { start } : {}), ...(d.end !== +new Date(b.end) ? { end } : {}) }), 'Đã đổi giờ')) { await refresh(); onClose(); }
  };
  const diff = o ? o.total - b.total : 0;
  return (
    <Modal open title="Đổi giờ booking" okText="Lưu giờ mới" cancelText="Giữ giờ cũ" confirmLoading={busy} okButtonProps={{ disabled: !o?.available }} onOk={save} onCancel={onClose}>
      <Descriptions size="small" column={1} items={[
        { key: 1, label: 'Khách', children: `${b.customerName || 'Chưa có tên'}, ${b.roomName} ${b.roomCode}` },
        { key: 2, label: 'Giờ cũ', children: `${span(b.start, b.end)}, ${money(b.total)}` },
        { key: 3, label: 'Giờ mới', children: <strong>{span(start, end)}{o && `, ${money(o.total)}`}</strong> },
      ]} />
      {!o ? <Loading error={offers.error} /> : o.available
        ? diff !== 0 && <Statistic title={diff > 0 ? 'Thu thêm' : 'Giảm'} value={money(Math.abs(diff))} />
        : <Alert type="error" showIcon title={`Đụng booking ${span(o.conflicts[0].start, o.conflicts[0].end)}, tính cả giờ dọn phòng. Chọn giờ khác hoặc chuyển phòng.`} />}
    </Modal>
  );
}
