import { useQuery } from '@tanstack/react-query';
import { BarChartOutlined } from '@ant-design/icons';
import { Badge, BadgeProps, Button, Card, Col, Collapse, DatePicker, Empty, Form, Row, Statistic, Table, TableProps, Typography } from 'antd';
import dayjs from 'dayjs';
import { lazy, Suspense, useState } from 'react';
import { useNavigate } from 'react-router';
import { useBookingSheet } from '../booking-sheet';
import { addDays, api, Booking, dm, MIN, money, span, today, vnDate, vnTime } from '../lib';
import { Loading, PageTitle, useIsPhone } from '../ui';

const RevenueChart = lazy(() => import('./revenue-chart'));

type State = 'free' | 'occupied' | 'overdue' | 'waiting' | 'cleaning';
type Live = { id: number; code: string; name: string; state: State; current: Booking | null; next: Booking | null };
type Sum = { earned: number; expected: number; bookings: number };
export type Revenue = Sum & { occupancy: number; days: (Sum & { day: string })[]; rooms: (Sum & { code: string; name: string })[] };

const LOOK: Record<State, [BadgeProps['status'], string]> = {
  free: ['default', 'Trống'], occupied: ['success', 'Đang có khách'], overdue: ['error', 'Quá giờ trả phòng'], waiting: ['warning', 'Chờ khách nhận phòng'], cleaning: ['processing', 'Đang dọn'],
};
const left = (to: string) => {
  const m = Math.max(0, Math.round((+new Date(to) - Date.now()) / MIN));
  return m < 60 ? `${m} phút` : `${Math.floor(m / 60)} giờ${m % 60 ? ` ${m % 60} phút` : ''}`;
};
const detail = ({ state, current: c, next }: Live) =>
  state === 'free' ? (next ? `Khách kế: ${vnTime(next.start)} ${dm(vnDate(next.start))}` : 'Chưa có khách kế')
    : state === 'cleaning' ? `Xong lúc ${vnTime(c!.blockedUntil)}`
    : state === 'overdue' ? `Hẹn trả lúc ${vnTime(c!.end)}`
    : state === 'waiting' ? `Hẹn ${span(c!.start, c!.end)}`
    : `Trả lúc ${vnTime(c!.end)}, còn ${left(c!.end)}`;

export function Dashboard() {
  const go = useNavigate();
  // the phone's bottom bar has no room for a sixth page
  const link = useIsPhone() && <Button icon={<BarChartOutlined />} onClick={() => go('/revenue')}>Doanh thu, KPI</Button>;
  return <><PageTitle actions={link}>Tổng quan</PageTitle><LiveRooms /><RevenueCard /></>;
}

function LiveRooms() {
  const open = useBookingSheet();
  const q = useQuery({ queryKey: ['live'], queryFn: () => api<Live[]>('GET', '/dashboard/live'), refetchInterval: 20_000 });
  if (!q.data) return <Loading error={q.error} />;
  return (
    <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
      {q.data.map(r => {
        const show = () => open(r.current && r.state !== 'cleaning' ? { id: r.current.id } : { draft: { roomId: r.id } });
        return (
          <Col key={r.id} xs={12} xl={6}>
            <Card hoverable size="small" title={`${r.name} ${r.code}`} role="button" tabIndex={0} onClick={show} onKeyDown={e => e.key === 'Enter' && show()} style={{ height: '100%' }}>
              <Badge status={LOOK[r.state][0]} text={LOOK[r.state][1]} />
              <div><Typography.Text type="secondary">{detail(r)}</Typography.Text></div>
            </Card>
          </Col>
        );
      })}
    </Row>
  );
}

const day = (d: string) => dayjs(d);
function RevenueCard() {
  const [[from, to], setRange] = useState<[string, string]>(() => [addDays(today(), -6), today()]);
  const phone = useIsPhone();
  const q = useQuery({ queryKey: ['revenue', from, to], refetchInterval: 60_000, placeholderData: p => p, queryFn: () => api<Revenue>('GET', `/dashboard/revenue?from=${from}&to=${to}`) });
  const d = q.data, now = day(today());
  const sums: TableProps<any>['columns'] = [
    { title: 'Đã có', align: 'right', dataIndex: 'earned', render: money }, { title: 'Sắp có', align: 'right', dataIndex: 'expected', render: money }, { title: 'Booking', align: 'right', dataIndex: 'bookings' },
  ];
  const picker = (
    <DatePicker.RangePicker id="f-range" format="DD/MM/YYYY" allowClear={false} inputReadOnly={phone} style={phone ? { width: '100%' } : undefined} value={[day(from), day(to)]}
      onChange={v => v?.[0] && v[1] && setRange([v[0].format('YYYY-MM-DD'), v[1].format('YYYY-MM-DD')])}
      disabledDate={(x, { from: a }) => !!a && Math.abs(x.diff(a, 'day')) > 366}
      presets={[
        { label: 'Hôm nay', value: [now, now] }, { label: '7 ngày qua', value: [now.subtract(6, 'day'), now] }, { label: '30 ngày qua', value: [now.subtract(29, 'day'), now] },
        { label: 'Tháng này', value: [now.startOf('month'), now.endOf('month')] }, { label: 'Tháng trước', value: [now.subtract(1, 'month').startOf('month'), now.subtract(1, 'month').endOf('month')] },
      ]} />
  );
  return (
    <Card title="Doanh thu">
      <Form layout={phone ? 'vertical' : 'inline'} style={{ marginBottom: 16 }}><Form.Item label="Khoảng ngày" htmlFor="f-range" style={{ marginBottom: 0 }}>{picker}</Form.Item></Form>
      {!d ? <Loading error={q.error} /> : (
        <>
          <Row gutter={[16, 16]} style={{ marginBottom: 24 }}>
            <Col xs={12} lg={6}><Statistic title="Đã có (đang ở, đã trả)" value={money(d.earned)} /></Col>
            <Col xs={12} lg={6}><Statistic title="Sắp có (mới, đã cọc)" value={money(d.expected)} /></Col>
            <Col xs={12} lg={6}><Statistic title="Số booking" value={d.bookings} /></Col>
            <Col xs={12} lg={6}><Statistic title="Công suất phòng" value={(d.occupancy * 100).toLocaleString('vi-VN', { maximumFractionDigits: 1 })} suffix="%" /></Col>
          </Row>
          {d.earned + d.expected ? <Suspense fallback={<Loading />}><RevenueChart days={d.days} /></Suspense> : <Empty description="Chưa có doanh thu trong khoảng ngày này" />}
          <Table rowKey="code" size="small" pagination={false} style={{ margin: '24px 0 16px' }} dataSource={d.rooms} columns={[{ title: 'Phòng', render: (_, r) => `${r.name} ${r.code}` }, ...sums]} />
          <Collapse items={[{ key: 1, label: 'Chi tiết từng ngày', children: <Table rowKey="day" size="small" pagination={{ pageSize: 31, hideOnSinglePage: true }} dataSource={d.days} columns={[{ title: 'Ngày', dataIndex: 'day', render: dm }, ...sums]} /> }]} />
        </>
      )}
    </Card>
  );
}
