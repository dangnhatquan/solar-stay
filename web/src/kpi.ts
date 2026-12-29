export type Kpi = { phase1: number; phase2: number };
type Day = { day: string; earned: number; expected: number };

/** One line of the KPI board. Dates are 'YYYY-MM-DD', so plain string order is date order. */
function progress(label: string, days: Day[], target: number, today: string) {
  const sum = (k: 'earned' | 'expected') => days.reduce((s, d) => s + d[k], 0);
  const earned = sum('earned'), missing = Math.max(0, target - earned);
  const daysLeft = days.filter(d => d.day >= today).length; // today still counts
  return { label, target, earned, expected: sum('expected'), missing, daysLeft, perDay: daysLeft ? Math.ceil(missing / daysLeft / 1000) * 1000 : 0 };
}

/** days: every day of one month. Phase 1 is the 1st to the 15th, phase 2 is the rest. */
export function kpiBoard(days: Day[], kpi: Kpi, today: string) {
  const first = days.slice(0, 15), rest = days.slice(15);
  return [
    progress('Phase 1 (ngày 1–15)', first, kpi.phase1, today),
    progress(`Phase 2 (ngày 16–${days.length})`, rest, kpi.phase2, today),
    progress('Cả tháng', days, kpi.phase1 + kpi.phase2, today),
  ];
}
