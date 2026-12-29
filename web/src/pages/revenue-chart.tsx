import { Column } from '@ant-design/plots';
import { dm, money, short } from '../lib';

/** Loaded on demand: the chart library is far bigger than the rest of the app. */
export default function RevenueChart({ days }: { days: { day: string; earned: number; expected: number }[] }) {
  const data = days.flatMap(d => [{ day: dm(d.day), kind: 'Đã có', value: d.earned }, { day: dm(d.day), kind: 'Sắp có', value: d.expected }]);
  const every = Math.ceil(days.length / 10); // a month of labels does not fit side by side
  return (
    <Column data={data} xField="day" yField="value" colorField="kind" stack height={260} animate={false}
      scale={{ color: { domain: ['Đã có', 'Sắp có'], range: ['#1677ff', '#91caff'] } }}
      axis={{ x: { title: false, labelAutoRotate: false, labelFilter: (_: unknown, i: number) => i % every === 0 }, y: { title: false, labelFormatter: short } }}
      legend={{ color: { position: 'top' } }} style={{ maxWidth: 40 }}
      tooltip={{ title: 'day', items: [(d: (typeof data)[number]) => ({ name: d.kind, value: money(d.value) })] }} />
  );
}
