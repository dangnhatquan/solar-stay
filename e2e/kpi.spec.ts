import { expect, test } from '@playwright/test';
import { kpiBoard } from '../web/src/kpi.ts';

const month = (n: number, earned: number) => Array.from({ length: n }, (_, i) => ({ day: `2027-02-${String(i + 1).padStart(2, '0')}`, earned, expected: 0 }));

test('chia phase, cộng KPI tháng, tính tiền cần mỗi ngày', () => {
  const [a, b, all] = kpiBoard(month(28, 100_000), { phase1: 1_500_000, phase2: 2_600_000 }, '2027-02-19');
  expect([a.earned, a.missing, a.daysLeft, a.perDay]).toEqual([1_500_000, 0, 0, 0]);
  expect(b.label).toBe('Phase 2 (ngày 16–28)');
  expect([b.earned, b.missing, b.daysLeft, b.perDay]).toEqual([1_300_000, 1_300_000, 10, 130_000]);
  expect([all.target, all.earned, all.missing]).toEqual([4_100_000, 2_800_000, 1_300_000]);
});
