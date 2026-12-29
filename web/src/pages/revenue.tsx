import { AimOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, Col, DatePicker, Empty, Flex, Form, Modal, Progress, Radio, Row, Statistic, Typography } from 'antd';
import dayjs from 'dayjs';
import { lazy, Suspense, useState } from 'react';
import { Kpi, kpiBoard } from '../kpi';
import { addDays, api, money, refresh, today } from '../lib';
import { Item, Loading, MoneyInput, PageTitle, useAction, useIsPhone } from '../ui';
import type { Revenue } from './dashboard';

const RevenueChart = lazy(() => import('./revenue-chart'));

export function RevenuePage() {
  const [mode, setMode] = useState<'month' | 'last30'>('month');
  const [month, setMonth] = useState(() => today().slice(0, 7));
  const [editing, setEditing] = useState(false);
  const phone = useIsPhone();
  const [from, to] = mode === 'month' ? [`${month}-01`, dayjs(`${month}-01`).endOf('month').format('YYYY-MM-DD')] : [addDays(today(), -29), today()];
  const q = useQuery({ queryKey: ['revenue', from, to], refetchInterval: 60_000, queryFn: () => api<Revenue>('GET', `/dashboard/revenue?from=${from}&to=${to}`) });
  const kpi = useQuery({ queryKey: ['kpi', month], queryFn: () => api<Kpi>('GET', `/dashboard/kpi/${month}`) });
  const d = q.data;
  return (
    <>
      <PageTitle actions={mode === 'month' && <Button type="primary" icon={<AimOutlined />} disabled={!kpi.data} onClick={() => setEditing(true)}>Đặt KPI</Button>}>Doanh thu</PageTitle>
      <Card size="small" style={{ marginBottom: 16 }}>
        <Form layout={phone ? 'vertical' : 'inline'}>
          <Form.Item label="Xem theo" style={{ marginBottom: phone && mode === 'month' ? 12 : 0 }}>
            <Radio.Group optionType="button" block={phone} value={mode} onChange={e => setMode(e.target.value)} options={[{ value: 'month', label: 'Theo tháng' }, { value: 'last30', label: '30 ngày qua' }]} />
          </Form.Item>
          {mode === 'month' && <Form.Item label="Tháng" htmlFor="k-month" style={{ marginBottom: 0 }}><DatePicker id="k-month" picker="month" format="MM/YYYY" allowClear={false} inputReadOnly={phone} style={{ width: phone ? '100%' : 140 }} value={dayjs(`${month}-01`)} onChange={v => v && setMonth(v.format('YYYY-MM'))} /></Form.Item>}
        </Form>
      </Card>
      {!d ? <Loading error={q.error} /> : (
        <>
          {mode === 'month' ? (kpi.data ? <Board d={d} kpi={kpi.data} /> : <Loading error={kpi.error} />) : (
            <Card size="small" style={{ marginBottom: 16 }}>
              <Row gutter={[16, 16]}>
                <Col xs={12} lg={8}><Statistic title="Đã có" value={money(d.earned)} /></Col>
                <Col xs={12} lg={8}><Statistic title="Sắp có" value={money(d.expected)} /></Col>
                <Col xs={12} lg={8}><Statistic title="Trung bình đã có mỗi ngày" value={money(Math.round(d.earned / 30))} /></Col>
              </Row>
            </Card>
          )}
          <Card size="small" title="Doanh thu theo ngày">
            {d.earned + d.expected ? <Suspense fallback={<Loading />}><RevenueChart days={d.days} /></Suspense> : <Empty description="Chưa có doanh thu trong khoảng này" />}
          </Card>
        </>
      )}
      {editing && kpi.data && <EditKpi month={month} kpi={kpi.data} onClose={() => setEditing(false)} />}
    </>
  );
}

function Board({ d, kpi }: { d: Revenue; kpi: Kpi }) {
  return (
    <Row gutter={[16, 16]} style={{ marginBottom: 16 }}>
      {kpiBoard(d.days, kpi, today()).map(p => {
        const done = p.target > 0 && !p.missing;
        return (
          <Col key={p.label} xs={24} lg={8}>
            <Card size="small" title={p.label} style={{ height: '100%' }}>
              <Statistic value={money(p.earned)} suffix={<Typography.Text type="secondary">/ {p.target ? money(p.target) : 'chưa đặt KPI'}</Typography.Text>} />
              {p.target > 0 && <Progress percent={Math.floor((p.earned / p.target) * 100)} status={done ? 'success' : p.daysLeft ? 'normal' : 'exception'} />}
              <Flex vertical>
                {p.target > 0 && <Typography.Text>{done ? 'Đã đạt KPI' : p.daysLeft ? `Còn thiếu ${money(p.missing)}, cần ${money(p.perDay)} mỗi ngày trong ${p.daysLeft} ngày` : `Đã hết hạn, hụt ${money(p.missing)}`}</Typography.Text>}
                {p.expected > 0 && <Typography.Text type="secondary">Booking sắp có: {money(p.expected)}</Typography.Text>}
              </Flex>
            </Card>
          </Col>
        );
      })}
    </Row>
  );
}

function EditKpi({ month, kpi, onClose }: { month: string; kpi: Kpi; onClose: () => void }) {
  const [f, set] = useState(kpi);
  const { busy, run } = useAction();
  const save = async () => { if (await run(() => api('PUT', `/dashboard/kpi/${month}`, f), 'Đã lưu KPI')) { await refresh(); onClose(); } };
  return (
    <Modal open title={`KPI tháng ${month.slice(5)}/${month.slice(0, 4)}`} okText="Lưu KPI" cancelText="Thôi" confirmLoading={busy} onOk={save} onCancel={onClose}>
      <Item id="k-1" label="Phase 1 (ngày 1–15)"><MoneyInput id="k-1" max={1e9} value={f.phase1} onChange={phase1 => set({ ...f, phase1 })} /></Item>
      <Item id="k-2" label="Phase 2 (ngày 16 đến cuối tháng)"><MoneyInput id="k-2" max={1e9} value={f.phase2} onChange={phase2 => set({ ...f, phase2 })} /></Item>
      <Statistic title="KPI cả tháng" value={money(f.phase1 + f.phase2)} />
    </Modal>
  );
}
