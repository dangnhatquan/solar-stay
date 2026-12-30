import { ArrowLeftOutlined, DeleteOutlined, DownloadOutlined, PlusOutlined, SendOutlined } from '@ant-design/icons';
import { Alert, App, Button, Card, Checkbox, Col, Empty, Flex, Form, Input, Modal, Popconfirm, Row, Select, Space, Table, Tag, Typography, Upload } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { Board, drawBoard, ICONS, saveBoard } from '../board';
import { api, Rates, refresh, Room, sendText, short, shrink, useRooms } from '../lib';
import { Item, Loading, MoneyInput, PageTitle, useAction } from '../ui';

export function Rooms() {
  const rooms = useRooms();
  const [adding, setAdding] = useState(false);
  return (
    <>
      <PageTitle actions={<Button icon={<PlusOutlined />} onClick={() => setAdding(true)}>Thêm phòng</Button>}>Phòng</PageTitle>
      {!rooms.data ? <Loading error={rooms.error} /> : (
        <Row gutter={[16, 16]}>
          {rooms.data.map(r => (
            <Col key={r.id} xs={24} sm={12} xl={6}>
              <Link to={`/rooms/${r.id}`}>
                <Card hoverable size="small" cover={r.photos[0] ? <img src={`/api/files/rooms/${r.photos[0]}`} alt="" style={{ height: 160, objectFit: 'cover' }} /> : undefined}>
                  <Card.Meta title={`${r.name} ${r.code}`} description={<>3 giờ {short(r.rates.h3)}, qua đêm {short(r.rates.overnight)}{!r.checkinGuide && <div style={{ marginTop: 8 }}><Tag color="warning">Chưa có hướng dẫn nhận phòng</Tag></div>}</>} />
                </Card>
              </Link>
            </Col>
          ))}
        </Row>
      )}
      {adding && <AddRoom onClose={() => setAdding(false)} />}
    </>
  );
}

function AddRoom({ onClose }: { onClose: () => void }) {
  const [form] = Form.useForm();
  const { busy, run } = useAction();
  const go = useNavigate();
  const submit = async (v: { code: string; name: string }) => {
    const r = await run(() => api<Room>('POST', '/rooms', v), 'Đã thêm phòng');
    if (r) { await refresh(); go(`/rooms/${r.id}`); }
  };
  return (
    <Modal open title="Thêm phòng" okText="Thêm phòng" cancelText="Thôi" confirmLoading={busy} onOk={form.submit} onCancel={onClose}>
      <Form form={form} layout="vertical" requiredMark={false} onFinish={submit}>
        <Form.Item name="code" label="Số phòng" rules={[{ required: true, whitespace: true, message: 'Nhập số phòng' }]}><Input maxLength={10} /></Form.Item>
        <Form.Item name="name" label="Tên phòng" rules={[{ required: true, whitespace: true, message: 'Nhập tên phòng' }]}><Input maxLength={40} /></Form.Item>
      </Form>
    </Modal>
  );
}

export function RoomPage() {
  const id = Number(useParams().id);
  const rooms = useRooms();
  const room = rooms.data?.find(r => r.id === id);
  if (!rooms.data) return <Loading error={rooms.error} />;
  if (!room) return <Empty description="Không có phòng này"><Link to="/rooms">Về danh sách phòng</Link></Empty>;
  return <RoomEditor key={id} room={room} />;
}

const PRICE: [keyof Rates, string][] = [['h3', 'Combo 3 giờ'], ['h5', 'Combo 5 giờ'], ['overnight', 'Qua đêm'], ['day', 'Cả ngày'], ['extra', 'Thêm 1 giờ']];
const SLOT = ['Ảnh lớn', 'Góc 1', 'Góc 2', 'Góc 3', 'Góc 4'];

function RoomEditor({ room }: { room: Room }) {
  const [edits, setEdits] = useState<Partial<Room>>({});
  const [all, setAll] = useState(true);
  const { busy, run } = useAction();
  const { message } = App.useApp();
  const go = useNavigate();
  const canvas = useRef<HTMLCanvasElement>(null);
  const r: Room = { ...room, ...edits, photos: room.photos };
  const dirty = Object.keys(edits).length > 0, priced = !!(edits.rates || edits.laterRates !== undefined || edits.boardTitle !== undefined);
  const set = (p: Partial<Room>) => setEdits(e => ({ ...e, ...p }));

  const save = async () => {
    if (await run(() => api('PATCH', `/rooms/${room.id}`, { ...edits, ...(priced && all ? { ratesForAll: true } : {}) }), 'Đã lưu phòng')) { await refresh(); setEdits({}); }
  };
  const setPhoto = async (slot: number, file: File | null) => {
    const f = new FormData();
    if (file) f.append('file', await shrink(file), 'photo.jpg');
    await run(() => (file ? api('POST', `/rooms/${room.id}/photos/${slot}`, f) : api('DELETE', `/rooms/${room.id}/photos/${slot}`)), file ? 'Đã đổi ảnh' : 'Đã gỡ ảnh');
    refresh();
  };
  const sendGuide = async () => { if ((await sendText(r.checkinGuide)) === 'copied') message.success('Đã chép hướng dẫn'); };
  const remove = async () => {
    if (await run(async () => { await api('DELETE', `/rooms/${room.id}`); return true; }, 'Đã xóa phòng')) { go('/rooms'); refresh(); }
  };

  return (
    <>
      <PageTitle actions={<>
        {dirty && <Button onClick={() => setEdits({})}>Bỏ thay đổi</Button>}
        <Button type="primary" disabled={!dirty} loading={busy} onClick={save}>{priced && all ? 'Lưu, áp dụng giá cho tất cả' : 'Lưu'}</Button>
      </>}><Button type="text" aria-label="Về danh sách phòng" icon={<ArrowLeftOutlined />} onClick={() => go('/rooms')} /> {room.name} {room.code}</PageTitle>
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={10} xl={8}>
          <Card size="small" title="Bảng giá">
            <BoardCanvas b={r} canvasRef={canvas} />
            <Button block style={{ marginTop: 12 }} icon={<DownloadOutlined />} onClick={() => run(() => saveBoard(canvas.current!, `Solar Stay - bang gia ${r.name} ${r.code}`))}>Tải ảnh bảng giá</Button>
          </Card>
        </Col>
        <Col xs={24} lg={14} xl={16}>
          <Flex vertical gap="middle">
            <Card size="small" title="Giá" >
              <Item id="r-title" label="Tiêu đề trên bảng" extra="Hết khai trương thì đổi thành Bảng giá, rồi bỏ giá sau đó."><Input id="r-title" maxLength={30} value={r.boardTitle} onChange={e => set({ boardTitle: e.target.value })} /></Item>
              <Table rowKey="0" size="small" pagination={false} dataSource={PRICE} columns={[
                { title: 'Gói', render: (_, [, label]) => label },
                { title: 'Đang bán', render: (_, [k, label]) => <MoneyInput aria-label={`${label}, đang bán`} value={r.rates[k]} onChange={n => set({ rates: { ...r.rates, [k]: n } })} /> },
                ...(r.laterRates ? [{ title: 'Sau đó', render: (_: unknown, [k, label]: (typeof PRICE)[number]) => <MoneyInput aria-label={`${label}, sau đó`} value={r.laterRates![k]} onChange={n => set({ laterRates: { ...r.laterRates!, [k]: n } })} /> }] : []),
              ]} />
              <Space orientation="vertical" style={{ marginTop: 12 }}>
                <Checkbox checked={!!r.laterRates} onChange={e => set({ laterRates: e.target.checked ? (room.laterRates ?? r.rates) : null })}>In thêm giá sau đó lên bảng</Checkbox>
                <Checkbox checked={all} onChange={e => setAll(e.target.checked)}>Áp dụng giá này cho tất cả phòng</Checkbox>
                <Typography.Text type="secondary">Booking đã tạo giữ nguyên giá cũ.</Typography.Text>
              </Space>
            </Card>

            <Card size="small" title="Ảnh trên bảng giá">
              <Flex wrap gap="small">
                {SLOT.map((label, i) => (
                  <Flex key={label} vertical align="center">
                    <Upload listType="picture-card" accept="image/jpeg,image/png" showUploadList={false} disabled={busy} aria-label={`Đổi ${label}`} beforeUpload={f => { setPhoto(i, f); return false; }}>
                      {room.photos[i] ? <img src={`/api/files/rooms/${room.photos[i]}`} alt={label} style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 6 }} /> : <div><PlusOutlined /><div>{label}</div></div>}
                    </Upload>
                    {room.photos[i] && <Popconfirm title={`Gỡ ${label.toLowerCase()}?`} okText="Gỡ ảnh" cancelText="Giữ lại" onConfirm={() => setPhoto(i, null)}><Button size="small" type="text" danger icon={<DeleteOutlined />}>Gỡ</Button></Popconfirm>}
                  </Flex>
                ))}
              </Flex>
              <Typography.Text type="secondary">Bấm vào ảnh để thay. Ảnh được lưu ngay.</Typography.Text>
            </Card>

            <Card size="small" title="Hướng dẫn nhận phòng">
              <Input.TextArea aria-label="Hướng dẫn nhận phòng" autoSize={{ minRows: 6 }} maxLength={5000} placeholder="Địa chỉ, chỗ gửi xe, cách lấy chìa khóa, Wi-Fi, số gọi khi cần…" value={r.checkinGuide} onChange={e => set({ checkinGuide: e.target.value })} />
              <Button style={{ marginTop: 12 }} icon={<SendOutlined />} disabled={!r.checkinGuide} onClick={sendGuide}>Gửi khách</Button>
            </Card>

            <Card size="small" title="Thông tin phòng">
              <Row gutter={12}>
                <Col span={12}><Item id="r-name" label="Tên phòng"><Input id="r-name" maxLength={40} value={r.name} onChange={e => set({ name: e.target.value })} /></Item></Col>
                <Col span={12}><Item id="r-code" label="Số phòng"><Input id="r-code" maxLength={10} value={r.code} onChange={e => set({ code: e.target.value })} /></Item></Col>
              </Row>
              <Item id="r-amenities" label="Tiện ích trên bảng (tối đa 4)" extra="Chọn có sẵn hoặc gõ mới, tối đa 18 ký tự."><Select id="r-amenities" mode="tags" maxCount={4} value={r.amenities} options={Object.keys(ICONS).map(k => ({ value: k, label: k }))} onChange={v => set({ amenities: v.map(a => a.trim().slice(0, 18)).filter(Boolean) })} /></Item>
              <Popconfirm title={`Xóa phòng ${room.name} ${room.code}?`} description="Booking cũ vẫn được giữ lại." okText="Xóa phòng" cancelText="Giữ lại" okButtonProps={{ danger: true }} onConfirm={remove}><Button danger>Xóa phòng này</Button></Popconfirm>
            </Card>
          </Flex>
        </Col>
      </Row>
    </>
  );
}

function BoardCanvas({ b, canvasRef }: { b: Board; canvasRef: React.RefObject<HTMLCanvasElement | null> }) {
  const run = useRef(0);
  const [error, setError] = useState('');
  const key = JSON.stringify([b.name, b.code, b.boardTitle, b.rates, b.laterRates, b.amenities, b.photos]);
  useEffect(() => {
    const n = ++run.current;
    drawBoard(canvasRef.current!, b, () => n === run.current).then(() => setError(''), e => setError(e.message));
  }, [key]);
  return <>
    <canvas ref={canvasRef} width={1080} height={1350} role="img" aria-label={`Bảng giá phòng ${b.name} ${b.code}`} style={{ width: '100%', display: 'block' }} />
    {error && <Alert type="error" showIcon title={error} />}
  </>;
}
