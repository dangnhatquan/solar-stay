import { CameraOutlined, DeleteOutlined, SendOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { Alert, App, Button, Card, Col, Collapse, Descriptions, Drawer, Empty, Flex, Image, Input, Popconfirm, Radio, Row, Space, Typography, Upload } from 'antd';
import { createContext, ReactNode, useContext, useEffect, useState } from 'react';
import { addDays, api, at, Booking, BookingDetail, dm, Guest, HOUR, MIN, money, nextHalfHour, plus, refresh, sendText, shrink, span, Status, STATUS, useOffers, useRooms, vnDate, vnTime } from './lib';
import { AuditList } from './pages/audit';
import { DateInput, DateTime, Item, Loading, MoneyInput, StatusTag, useAction, useIsPhone } from './ui';

type Draft = { roomId?: number; start?: string; end?: string };
type Open = { id: number } | { draft: Draft };
const Ctx = createContext<(o: Open) => void>(() => {});
export const useBookingSheet = () => useContext(Ctx);

export function BookingSheets({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState<Open | null>(null);
  const close = () => setOpen(null);
  return (
    <Ctx.Provider value={setOpen}>
      {children}
      {open && ('id' in open ? <Existing key={open.id} id={open.id} onClose={close} /> : <New draft={open.draft} onClose={close} onCreated={id => setOpen({ id })} />)}
    </Ctx.Provider>
  );
}

function Sheet({ title, footer, onClose, children }: { title: ReactNode; footer?: ReactNode; onClose: () => void; children: ReactNode }) {
  const phone = useIsPhone();
  return (
    <Drawer open title={title} onClose={onClose} placement={phone ? 'bottom' : 'right'} size={phone ? '94%' : 500}
      footer={footer && <Flex gap="small" wrap style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}>{footer}</Flex>}>
      {children}
    </Drawer>
  );
}

type Form = { roomId?: number; start: string; end: string; customerName: string; phone: string; note: string; deposit: number };

const PRESETS: [string, (start: string) => [string, string]][] = [
  ['3 giờ', s => [s, plus(s, 3 * HOUR)]],
  ['5 giờ', s => [s, plus(s, 5 * HOUR)]],
  ['Qua đêm', s => [at(vnDate(s), '21:00'), at(addDays(vnDate(s), 1), '09:00')]],
  ['Cả ngày', s => [at(vnDate(s), '14:00'), at(addDays(vnDate(s), 1), '12:00')]],
];

function StayFields({ form, set, bookingId, locked, total }: { form: Form; set: (f: Partial<Form>) => void; bookingId?: number; locked?: boolean; total?: number }) {
  const offers = useOffers(form.start, form.end, bookingId);
  const chosen = offers.data?.find(o => o.roomId === form.roomId);
  const wrong = +new Date(form.end) - +new Date(form.start) < 30 * MIN;
  const preset = PRESETS.find(([, f]) => { const [s, e] = f(form.start); return s === form.start && e === form.end; })?.[0];
  return (
    <>
      {!locked && (
        <Radio.Group block optionType="button" buttonStyle="solid" aria-label="Chọn nhanh gói" style={{ marginBottom: 16 }} value={preset ?? null} options={PRESETS.map(([label]) => label)}
          onChange={e => { const [start, end] = PRESETS.find(([label]) => label === e.target.value)![1](form.start); set({ start, end }); }} />
      )}
      <Row gutter={12}>
        <Col xs={24} sm={12}><DateTime id="b-start" label="Nhận phòng" value={form.start} disabled={locked} onChange={start => set({ start, end: plus(start, Math.max(HOUR / 2, +new Date(form.end) - +new Date(form.start))) })} /></Col>
        <Col xs={24} sm={12}><DateTime id="b-end" label="Trả phòng" value={form.end} disabled={locked} onChange={end => set({ end })} /></Col>
      </Row>
      <Item id="b-room" label="Phòng">
        <Radio.Group id="b-room" vertical disabled={locked} value={form.roomId} onChange={e => set({ roomId: e.target.value })}
          options={offers.data?.map(o => ({
            value: o.roomId, disabled: locked || (!o.available && o.roomId !== form.roomId),
            label: <>{o.name} {o.code} <Typography.Text type="secondary">{o.available ? 'trống' : `bận ${vnTime(o.conflicts[0].start)}–${vnTime(o.conflicts[0].blockedUntil)}`}</Typography.Text></>,
          }))} />
      </Item>
      {wrong ? <Alert type="error" showIcon title="Giờ trả phòng phải sau giờ nhận." /> : chosen && (
        <>
          <Descriptions bordered size="small" column={1} styles={{ content: { textAlign: 'right' } }} items={[
            ...(locked ? [] : chosen.lines.map(l => ({ key: l.label, label: l.label, children: money(l.amount) }))),
            { key: 'total', label: <strong>Thành tiền</strong>, children: <strong>{money(locked ? total! : chosen.total)}</strong> },
          ]} />
          {!chosen.available && !locked && <Alert style={{ marginTop: 8 }} type="error" showIcon title={`Phòng này đã có khách ${span(chosen.conflicts[0].start, chosen.conflicts[0].end)}. Chọn giờ hoặc phòng khác.`} />}
        </>
      )}
    </>
  );
}

const ContactFields = ({ form, set }: { form: Form; set: (f: Partial<Form>) => void }) => (
  <Row gutter={12} style={{ marginTop: 16 }}>
    <Col xs={24} sm={12}><Item id="b-name" label="Tên khách"><Input id="b-name" maxLength={100} autoComplete="off" placeholder="Có thể điền sau" value={form.customerName} onChange={e => set({ customerName: e.target.value })} /></Item></Col>
    <Col xs={24} sm={12}><Item id="b-phone" label="Số điện thoại"><Input id="b-phone" type="tel" maxLength={20} autoComplete="off" value={form.phone} onChange={e => set({ phone: e.target.value })} /></Item></Col>
    <Col xs={24} sm={12}><Item id="b-deposit" label="Tiền cọc"><MoneyInput id="b-deposit" value={form.deposit} onChange={deposit => set({ deposit })} /></Item></Col>
    <Col xs={24} sm={12}><Item id="b-note" label="Ghi chú"><Input id="b-note" maxLength={1000} value={form.note} onChange={e => set({ note: e.target.value })} /></Item></Col>
  </Row>
);

function New({ draft, onClose, onCreated }: { draft: Draft; onClose: () => void; onCreated: (id: number) => void }) {
  const [form, setForm] = useState<Form>(() => {
    const start = draft.start ?? nextHalfHour();
    return { roomId: draft.roomId, start, end: draft.end ?? plus(start, 3 * HOUR), customerName: '', phone: '', note: '', deposit: 0 };
  });
  const { busy, run } = useAction();
  const offers = useOffers(form.start, form.end);
  // no room picked yet: take the first free one so a quick booking is one tap
  useEffect(() => {
    const free = offers.data?.find(o => o.available);
    if (!form.roomId && free && !offers.isPlaceholderData) setForm(f => ({ ...f, roomId: free.roomId }));
  }, [offers.data]);
  const ok = !!offers.data?.find(o => o.roomId === form.roomId)?.available && +new Date(form.end) > +new Date(form.start);
  const save = async () => {
    const b = await run(() => api<Booking>('POST', '/bookings', { ...form, status: form.deposit ? 'deposited' : 'new' }), 'Đã tạo booking');
    if (b) { refresh(); onCreated(b.id); }
  };
  const set = (p: Partial<Form>) => setForm(f => ({ ...f, ...p }));
  return (
    <Sheet title="Tạo booking" onClose={onClose} footer={<Button type="primary" block loading={busy} disabled={!ok} onClick={save}>{form.deposit ? 'Tạo booking, đã nhận cọc' : 'Tạo booking'}</Button>}>
      <StayFields form={form} set={set} />
      <ContactFields form={form} set={set} />
      <Typography.Text type="secondary">Ảnh CCCD thêm được ngay sau khi tạo.</Typography.Text>
    </Sheet>
  );
}

const STEP: Partial<Record<Status, { to: Status; label: (b: Form & { total: number }) => string }>> = {
  new: { to: 'deposited', label: () => 'Đã nhận cọc' },
  deposited: { to: 'checked_in', label: () => 'Khách nhận phòng' },
  checked_in: { to: 'completed', label: b => (b.total > b.deposit ? `Trả phòng, thu ${money(b.total - b.deposit)}` : 'Trả phòng') },
};
const BACK: Partial<Record<Status, Status>> = { deposited: 'new', checked_in: 'deposited', completed: 'checked_in', cancelled: 'new' };

const formOf = (b: Booking): Form => ({ roomId: b.roomId, start: new Date(b.start).toISOString(), end: new Date(b.end).toISOString(), customerName: b.customerName, phone: b.phone, note: b.note, deposit: b.deposit });

function Existing({ id, onClose }: { id: number; onClose: () => void }) {
  const q = useQuery({ queryKey: ['booking', id], queryFn: () => api<BookingDetail>('GET', `/bookings/${id}`) });
  if (!q.data) return <Sheet title="Booking" onClose={onClose}><Loading error={q.error} /></Sheet>;
  return <Editor b={q.data} onClose={onClose} />;
}

function Editor({ b, onClose }: { b: BookingDetail; onClose: () => void }) {
  const [edits, setEdits] = useState<Partial<Form>>({});
  const { busy, run } = useAction();
  const { message } = App.useApp();
  const rooms = useRooms();
  const saved = formOf(b);
  const form = { ...saved, ...edits };
  const changes = Object.fromEntries(Object.entries(edits).filter(([k, v]) => v !== saved[k as keyof Form]));
  const dirty = Object.keys(changes).length > 0;
  const locked = b.status === 'completed' || b.status === 'cancelled';
  const offer = useOffers(form.start, form.end, b.id).data?.find(o => o.roomId === form.roomId);
  const total = locked ? b.total : (offer?.total ?? b.total);
  const step = STEP[b.status], back = BACK[b.status];
  const set = (p: Partial<Form>) => setEdits(e => ({ ...e, ...p }));

  const save = async (status?: Status) => {
    const done = status ? `Đã chuyển sang: ${STATUS[status]}` : 'Đã lưu';
    if (await run(() => api('PATCH', `/bookings/${b.id}`, { ...changes, ...(status ? { status } : {}) }), done)) {
      setEdits({});
      await refresh();
    }
  };
  const guide = rooms.data?.find(r => r.id === b.roomId)?.checkinGuide;
  const sendGuide = async () => {
    if (!guide) return message.warning(`Phòng ${b.roomName} chưa có hướng dẫn. Thêm ở trang Phòng.`);
    if ((await sendText(guide)) === 'copied') message.success('Đã chép hướng dẫn, dán vào khung chat với khách');
  };

  return (
    <Sheet onClose={onClose} title={<Space><span>#{b.id} {b.roomName} {b.roomCode}</span><StatusTag status={b.status} /></Space>}
      footer={(dirty || step) && <>
        {dirty && <Button style={{ flex: 1 }} loading={busy} onClick={() => save()}>Lưu thay đổi</Button>}
        {b.status === 'new' && <Button style={{ flex: 1 }} loading={busy} onClick={() => save('checked_in')}>Nhận phòng luôn</Button>}
        {step && <Button type="primary" style={{ flex: 1 }} loading={busy} disabled={step.to === 'deposited' && !form.deposit} onClick={() => save(step.to)}>{step.label({ ...form, total })}</Button>}
      </>}>
      <StayFields form={form} set={set} bookingId={b.id} locked={locked} total={b.total} />
      <ContactFields form={form} set={set} />
      {b.status === 'new' && !form.deposit && <Typography.Text type="secondary">Nhập tiền cọc để chuyển sang Đã cọc.</Typography.Text>}
      <Guests b={b} />
      <Button block icon={<SendOutlined />} onClick={sendGuide}>Gửi hướng dẫn nhận phòng</Button>
      <Collapse style={{ margin: '16px 0' }} items={[{ key: 1, label: 'Lịch sử thay đổi', children: <AuditList entity="bookings" entityId={b.id} /> }]} />
      <Flex wrap gap="small">
        {back && <Button loading={busy} onClick={() => save(back)}>Chuyển lại: {STATUS[back]}</Button>}
        {!locked && (
          <Popconfirm title="Hủy booking này?" description={`Phòng sẽ trống lại.${b.deposit ? ` Khách đã cọc ${money(b.deposit)}.` : ''}`} okText="Hủy booking" cancelText="Giữ lại" okButtonProps={{ danger: true }} onConfirm={() => save('cancelled')}>
            <Button danger>Hủy booking</Button>
          </Popconfirm>
        )}
        <DeleteBooking id={b.id} onDone={onClose}><Button danger type="text">Xóa</Button></DeleteBooking>
      </Flex>
      <Typography.Paragraph type="secondary" style={{ marginTop: 16 }}>{b.createdBy} tạo lúc {vnTime(b.createdAt)}, {dm(vnDate(b.createdAt))}</Typography.Paragraph>
    </Sheet>
  );
}

export function DeleteBooking({ id, onDone, children }: { id: number; onDone?: () => void; children: ReactNode }) {
  const { run } = useAction();
  const remove = async () => {
    if (await run(async () => { await api('DELETE', `/bookings/${id}`); return true; }, 'Đã xóa booking')) { onDone?.(); refresh(); }
  };
  return <Popconfirm title={`Xóa booking #${id}?`} description="Booking sẽ biến mất khỏi lịch và doanh thu." okText="Xóa booking" cancelText="Giữ lại" okButtonProps={{ danger: true }} onConfirm={remove}>{children}</Popconfirm>;
}

function Guests({ b }: { b: BookingDetail }) {
  const { busy, run } = useAction();
  const { message } = App.useApp();
  const upload = async (files: File[]) => {
    // one photo per request: reading several cards can outlast Netlify's 26-second limit
    const read: ('qr' | 'ocr' | null)[] = [];
    const ok = await run(async () => {
      for (const x of files.slice(0, 6)) {
        const f = new FormData();
        f.append('files', await shrink(x), 'cccd.jpg');
        read.push((await api<{ results: { source: 'qr' | 'ocr' | null }[] }>('POST', `/bookings/${b.id}/id-photos`, f)).results[0].source);
      }
      return true;
    });
    refresh();
    if (!ok) return;
    const missed = read.filter(s => !s).length, ocr = read.includes('ocr');
    if (missed) message.warning(`Đã lưu ảnh nhưng ${missed} ảnh không đọc được chữ. Chụp rõ mã QR trên thẻ hoặc nhập tay.`, 6);
    else message.success(ocr ? 'Đã điền từ chữ trên thẻ. Kiểm tra lại giúp nhé.' : 'Đã điền thông tin từ mã QR');
  };
  return (
    <Card size="small" title="Khách và CCCD" style={{ margin: '16px 0' }}>
      {b.guests.length ? b.guests.map(g => <GuestCard key={g.id} g={g} />) : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chụp mặt có mã QR, tên và số CCCD sẽ tự điền. Chọn được nhiều ảnh một lần." />}
      {/* jpeg/png only: iPhone then converts HEIC by itself. antd calls beforeUpload once per file; send them together */}
      <Upload multiple accept="image/jpeg,image/png" showUploadList={false} disabled={busy} beforeUpload={(file, all) => { if (file === all[0]) upload(all); return false; }}>
        <Button icon={<CameraOutlined />} loading={busy}>Thêm ảnh CCCD</Button>
      </Upload>
    </Card>
  );
}

function GuestCard({ g }: { g: Guest }) {
  const [edits, setEdits] = useState<Partial<Guest>>({});
  const { busy, run } = useAction();
  const v = { ...g, ...edits };
  const text = (k: 'fullName' | 'idNumber' | 'gender' | 'address', label: string, sm = 12) => (
    <Col xs={24} sm={sm}><Item id={`g${g.id}-${k}`} label={label}><Input id={`g${g.id}-${k}`} value={v[k]} inputMode={k === 'idNumber' ? 'numeric' : undefined} onChange={e => setEdits({ ...edits, [k]: e.target.value })} /></Item></Col>
  );
  const save = async () => {
    if (await run(() => api('PATCH', `/guests/${g.id}`, edits), 'Đã lưu khách')) { await refresh(); setEdits({}); }
  };
  const remove = async () => { await run(() => api('DELETE', `/guests/${g.id}`), 'Đã xóa khách'); refresh(); };
  return (
    <Card size="small" style={{ marginBottom: 12 }}>
      <Image.PreviewGroup><Space wrap style={{ marginBottom: 12 }}>{g.photos.map((p, i) => <Image key={p} height={80} src={`/api/files/id-cards/${p}`} alt={`Ảnh CCCD ${i + 1}`} />)}</Space></Image.PreviewGroup>
      <Row gutter={12}>
        {text('fullName', 'Họ tên')}
        {text('idNumber', 'Số CCCD')}
        <Col xs={24} sm={12}><Item id={`g${g.id}-dob`} label="Ngày sinh"><DateInput id={`g${g.id}-dob`} style={{ width: '100%' }} value={v.dateOfBirth} onChange={dateOfBirth => setEdits({ ...edits, dateOfBirth })} /></Item></Col>
        {text('gender', 'Giới tính')}
        {text('address', 'Nơi thường trú', 24)}
      </Row>
      <Flex justify="end" gap="small">
        <Popconfirm title="Xóa khách này và ảnh CCCD?" okText="Xóa khách" cancelText="Giữ lại" okButtonProps={{ danger: true }} onConfirm={remove}><Button danger type="text" icon={<DeleteOutlined />}>Xóa khách</Button></Popconfirm>
        {Object.keys(edits).length > 0 && <Button type="primary" loading={busy} onClick={save}>Lưu khách</Button>}
      </Flex>
    </Card>
  );
}
