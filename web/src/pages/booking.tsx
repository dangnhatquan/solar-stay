import { ArrowLeftOutlined, DeleteOutlined, EditOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, Col, Descriptions, Empty, Flex, Image, Row, Space } from 'antd';
import { useNavigate, useParams } from 'react-router';
import { DeleteBooking, useBookingSheet } from '../booking-sheet';
import { api, ApiError, BookingDetail, dm, money, span, vnDate, vnTime } from '../lib';
import { Loading, PageTitle, StatusTag, useIsPhone } from '../ui';
import { AuditList } from './audit';

export function BookingPage() {
  const id = Number(useParams().id);
  const q = useQuery({ queryKey: ['booking', id], queryFn: () => api<BookingDetail>('GET', `/bookings/${id}`) });
  const open = useBookingSheet();
  const go = useNavigate();
  const column = useIsPhone() ? 1 : 2;
  const b = q.data;
  // also covers a booking deleted while this page is open
  if (q.error instanceof ApiError && [400, 404].includes(q.error.status)) return <Empty description="Không có booking này"><Button onClick={() => go('/bookings')}>Về danh sách booking</Button></Empty>;
  if (!b) return <Loading error={q.error} />;
  const locked = b.status === 'completed' || b.status === 'cancelled';
  return (
    <>
      <PageTitle actions={<Space>
        <Button type="primary" icon={<EditOutlined />} onClick={() => open({ id })}>Sửa</Button>
        <DeleteBooking id={id} onDone={() => go('/bookings')}><Button danger icon={<DeleteOutlined />}>Xóa</Button></DeleteBooking>
      </Space>}><Button type="text" aria-label="Về danh sách booking" icon={<ArrowLeftOutlined />} onClick={() => go('/bookings')} /> Booking #{b.id}</PageTitle>
      <Row gutter={[16, 16]}>
        <Col xs={24} xl={15}>
          <Flex vertical gap="middle">
            <Card size="small" title="Thông tin booking">
              <Descriptions column={column} items={[
                { key: 'status', label: 'Trạng thái', children: <StatusTag status={b.status} /> },
                { key: 'room', label: 'Phòng', children: `${b.roomName} ${b.roomCode}` },
                { key: 'time', label: 'Thời gian', children: span(b.start, b.end), span: column },
                { key: 'name', label: 'Khách', children: b.customerName || 'Chưa có tên' },
                { key: 'phone', label: 'Điện thoại', children: b.phone ? <a href={`tel:${b.phone}`}>{b.phone}</a> : 'Chưa có' },
                { key: 'note', label: 'Ghi chú', children: b.note || 'Không có', span: column },
                { key: 'by', label: 'Người tạo', children: `${b.createdBy}, ${vnTime(b.createdAt)} ${dm(vnDate(b.createdAt))}`, span: column },
              ]} />
            </Card>
            <Card size="small" title="Khách và CCCD">
              {b.guests.length ? b.guests.map(g => (
                <Card key={g.id} size="small" type="inner" title={g.fullName || 'Chưa có tên'} style={{ marginBottom: 12 }}>
                  <Descriptions column={column} items={[
                    { key: 'id', label: 'Số CCCD', children: g.idNumber || 'Chưa có' },
                    { key: 'dob', label: 'Ngày sinh', children: g.dateOfBirth ? g.dateOfBirth.split('-').reverse().join('/') : 'Chưa có' },
                    { key: 'sex', label: 'Giới tính', children: g.gender || 'Chưa có' },
                    { key: 'address', label: 'Nơi thường trú', children: g.address || 'Chưa có' },
                  ]} />
                  <Image.PreviewGroup><Space wrap>{g.photos.map((p, i) => <Image key={p} height={120} src={`/api/files/id-cards/${p}`} alt={`Ảnh CCCD ${i + 1}`} />)}</Space></Image.PreviewGroup>
                </Card>
              )) : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có CCCD. Bấm Sửa để thêm ảnh." />}
            </Card>
          </Flex>
        </Col>
        <Col xs={24} xl={9}>
          <Flex vertical gap="middle">
            <Card size="small" title="Thanh toán">
              <Descriptions bordered size="small" column={1} styles={{ content: { textAlign: 'right' } }} items={[
                ...b.lines.map(l => ({ key: l.label, label: l.label, children: money(l.amount) })),
                { key: 'total', label: <strong>Thành tiền</strong>, children: <strong>{money(b.total)}</strong> },
                { key: 'deposit', label: 'Đã cọc', children: money(b.deposit) },
                ...(locked ? [] : [{ key: 'due', label: 'Còn phải thu', children: money(Math.max(0, b.total - b.deposit)) }]),
              ]} />
            </Card>
            <Card size="small" title="Lịch sử thay đổi"><AuditList entity="bookings" entityId={b.id} /></Card>
          </Flex>
        </Col>
      </Row>
    </>
  );
}
