import { CopyOutlined } from '@ant-design/icons';
import { App, Button, Card, Col, Flex, Row, Space, Statistic, Typography } from 'antd';
import { useState } from 'react';
import { useBookingSheet } from '../booking-sheet';
import { addDays, at, dayName, dm, HOUR, money, nextHalfHour, plus, sendText, span, today, useOffers, vnDate, vnTime } from '../lib';
import { DateInput, Item, Loading, PageTitle, TimeSelect } from '../ui';

export function Support() {
  const [date, setDate] = useState(() => vnDate(nextHalfHour()));
  const [from, setFrom] = useState(() => vnTime(nextHalfHour()));
  const [to, setTo] = useState(() => vnTime(plus(nextHalfHour(), 3 * HOUR)));
  const start = at(date, from), overnight = to <= from, end = at(overnight ? addDays(date, 1) : date, to);
  const offers = useOffers(start, end);
  const open = useBookingSheet();
  const { message } = App.useApp();
  const free = offers.data?.filter(o => o.available) ?? [], busy = offers.data?.filter(o => !o.available) ?? [];

  const when = `${dayName(date).toLowerCase()} (${dm(date)}) từ ${from} đến ${to}${overnight ? ` ${dm(vnDate(end))}` : ''}`;
  const reply = free.length
    ? `Dạ ${when} bên em còn:\n${free.map(o => `- Phòng ${o.name} ${o.code}: ${money(o.total)}`).join('\n')}\nMình muốn giữ phòng nào ạ?`
    : `Dạ ${when} bên em kín phòng mất rồi ạ. Mình đổi giờ khác được không ạ?`;
  const copy = async () => { if ((await sendText(reply)) === 'copied') message.success('Đã chép câu trả lời'); };

  return (
    <>
      <PageTitle>Tìm phòng trống</PageTitle>
      <Card size="small" style={{ marginBottom: 16 }}>
        <Flex wrap gap="middle" align="end">
          <Item id="s-date" label="Ngày khách đến">
            <Space wrap><DateInput id="s-date" value={date} onChange={setDate} /><Button onClick={() => setDate(today())}>Hôm nay</Button><Button onClick={() => setDate(addDays(today(), 1))}>Ngày mai</Button></Space>
          </Item>
          <Item id="s-from" label="Từ giờ"><TimeSelect id="s-from" value={from} onChange={setFrom} /></Item>
          <Item id="s-to" label={overnight ? 'Đến giờ (hôm sau)' : 'Đến giờ'}><TimeSelect id="s-to" value={to} onChange={setTo} /></Item>
        </Flex>
      </Card>
      {!offers.data ? <Loading error={offers.error} /> : (
        <>
          <PageTitle actions={<Button icon={<CopyOutlined />} onClick={copy}>Gửi câu trả lời cho khách</Button>}>{free.length ? `Còn ${free.length} phòng` : 'Hết phòng khung giờ này'}</PageTitle>
          <Row gutter={[16, 16]}>
            {free.map(o => (
              <Col key={o.roomId} xs={24} sm={12} xl={6}>
                <Card title={`${o.name} ${o.code}`} size="small">
                  <Statistic value={money(o.total)} title={o.lines.map(l => l.label).join(' + ')} />
                  <Button type="primary" block style={{ marginTop: 12 }} onClick={() => open({ draft: { roomId: o.roomId, start, end } })}>Đặt phòng</Button>
                </Card>
              </Col>
            ))}
            {busy.map(o => (
              <Col key={o.roomId} xs={24} sm={12} xl={6}>
                <Card title={<Typography.Text type="secondary">{o.name} {o.code}, đang kín</Typography.Text>} size="small">
                  <Typography.Paragraph type="secondary">Có khách {o.conflicts.map(c => span(c.start, c.end)).join('; ')}</Typography.Paragraph>
                  <Typography.Text>Nhận khách lại từ {vnTime(o.conflicts.at(-1)!.blockedUntil)}, {dm(vnDate(o.conflicts.at(-1)!.blockedUntil))}</Typography.Text>
                </Card>
              </Col>
            ))}
          </Row>
        </>
      )}
    </>
  );
}
