import { PlusOutlined } from '@ant-design/icons';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Button, Card, Flex, Form, Input, Select, Space, Table, TableProps, Typography } from 'antd';
import { useDeferredValue, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { DeleteBooking, useBookingSheet } from '../booking-sheet';
import { api, Booking, money, span, Status, STATUS } from '../lib';
import { Loading, PageTitle, StatusTag, useIsPhone } from '../ui';

export function Bookings() {
  const [text, setText] = useState(''), [status, setStatus] = useState<Status>();
  const q = useDeferredValue(text);
  const open = useBookingSheet();
  const phone = useIsPhone();
  const list = useInfiniteQuery({
    queryKey: ['bookings', q, status], initialPageParam: 0, refetchInterval: 30_000,
    queryFn: ({ pageParam }) => api<Booking[]>('GET', `/bookings?offset=${pageParam}&q=${encodeURIComponent(q)}${status ? `&status=${status}` : ''}`),
    getNextPageParam: (last, all) => (last.length === 50 ? all.length * 50 : undefined),
  });
  const go = useNavigate();
  const name = (b: Booking) => b.customerName || 'Chưa có tên';
  // the row itself opens the detail page, so these must not bubble
  const actions = (b: Booking) => (
    <Space size={phone ? 'large' : 'small'} onClick={e => e.stopPropagation()}>
      <Link to={`/bookings/${b.id}`}>Xem</Link>
      <Typography.Link onClick={() => open({ id: b.id })}>Sửa</Typography.Link>
      <DeleteBooking id={b.id}><Typography.Link type="danger">Xóa</Typography.Link></DeleteBooking>
    </Space>
  );
  const columns: TableProps<Booking>['columns'] = phone
    ? [
        { title: 'Booking', render: (_, b) => <><strong>{name(b)}</strong><div>{b.roomName} {b.roomCode}</div><Typography.Text type="secondary">{span(b.start, b.end)}</Typography.Text><div>{actions(b)}</div></> },
        { title: 'Tiền', align: 'right', render: (_, b) => <>{money(b.total)}<div style={{ marginTop: 4 }}><StatusTag status={b.status} /></div></> },
      ]
    : [
        { title: '#', dataIndex: 'id', width: 72 },
        { title: 'Khách', render: (_, b) => name(b) },
        { title: 'Điện thoại', dataIndex: 'phone' },
        { title: 'Phòng', render: (_, b) => `${b.roomName} ${b.roomCode}` },
        { title: 'Thời gian', render: (_, b) => span(b.start, b.end) },
        { title: 'Thành tiền', align: 'right', render: (_, b) => money(b.total) },
        { title: 'Cọc', align: 'right', render: (_, b) => (b.deposit ? money(b.deposit) : '') },
        { title: 'Trạng thái', render: (_, b) => <StatusTag status={b.status} /> },
        { title: 'Thao tác', render: (_, b) => actions(b) },
      ];
  return (
    <>
      <PageTitle actions={<Button type="primary" icon={<PlusOutlined />} onClick={() => open({ draft: {} })}>Tạo booking</Button>}>Booking</PageTitle>
      <Card size="small" style={{ marginBottom: 16 }}><Form layout={phone ? 'vertical' : 'inline'}>
        <Form.Item label="Tìm kiếm" htmlFor="f-q" style={{ marginBottom: phone ? 12 : 0 }}><Input id="f-q" allowClear placeholder="Tên, số điện thoại, CCCD, phòng" style={{ width: phone ? '100%' : 300 }} value={text} onChange={e => setText(e.target.value)} /></Form.Item>
        <Form.Item label="Trạng thái" htmlFor="f-status" style={{ marginBottom: 0 }}><Select id="f-status" allowClear placeholder="Tất cả" style={{ width: phone ? '100%' : 150 }} value={status} onChange={setStatus} options={Object.entries(STATUS).map(([value, label]) => ({ value: value as Status, label }))} /></Form.Item>
      </Form></Card>
      {list.error && !list.data ? <Loading error={list.error} /> : (
        <Table rowKey="id" size={phone ? 'small' : 'middle'} columns={columns} dataSource={list.data?.pages.flat()} loading={list.isLoading} pagination={false}
          onRow={b => ({ onClick: () => go(`/bookings/${b.id}`), style: { cursor: 'pointer' } })} />
      )}
      {list.hasNextPage && <Flex justify="center" style={{ marginTop: 16 }}><Button loading={list.isFetchingNextPage} onClick={() => list.fetchNextPage()}>Xem thêm</Button></Flex>}
    </>
  );
}
