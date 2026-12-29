import { Alert, App, DatePicker, DatePickerProps, Flex, Form, Grid, InputNumber, InputNumberProps, Select, Space, Spin, Tag, Typography } from 'antd';
import dayjs, { Dayjs } from 'dayjs';
import { ReactNode, useState } from 'react';
import { at, Status, STATUS, vnDate, vnTime } from './lib';

export const useIsPhone = () => Grid.useBreakpoint().lg === false;

/** Runs a write with a busy flag and a message; returns undefined when it failed. */
export function useAction() {
  const { message } = App.useApp();
  const [busy, setBusy] = useState(false);
  const run = async <T,>(fn: () => Promise<T>, done?: string): Promise<T | undefined> => {
    setBusy(true);
    try {
      const r = await fn();
      if (done) message.success(done);
      return r;
    } catch (e: any) {
      message.error(e.message, 6);
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}

export const Item = ({ id, label, extra, children }: { id: string; label: string; extra?: string; children: ReactNode }) => (
  <Form.Item label={label} htmlFor={id} extra={extra} layout="vertical" style={{ marginBottom: 12 }}>{children}</Form.Item>
);

export const MoneyInput = ({ value, onChange, ...p }: Omit<InputNumberProps<number>, 'onChange'> & { onChange: (n: number) => void }) => (
  <InputNumber<number> max={1e8} {...p} style={{ width: '100%' }} controls={false} min={0} precision={0} inputMode="numeric" suffix="đ" value={value} onChange={n => onChange(n ?? 0)}
    formatter={v => (v === undefined || (v as unknown) === '' ? '' : Number(v).toLocaleString('vi-VN'))} parser={s => Number((s ?? '').replace(/\D/g, ''))} />
);

/** Pickers work on wall-clock dates; the business date is always Việt Nam's, whatever the device is set to. */
export function DateInput({ value, onChange, ...p }: Omit<DatePickerProps, 'value' | 'onChange'> & { value: string | null; onChange: (date: string) => void }) {
  return <DatePicker {...(p as object)} format="DD/MM/YYYY" allowClear={false} inputReadOnly={useIsPhone()} value={value ? dayjs(value) : null} onChange={(d: Dayjs | null) => d && onChange(d.format('YYYY-MM-DD'))} />;
}

const SLOTS = Array.from({ length: 48 }, (_, i) => `${String(i >> 1).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);
export function TimeSelect({ value, ...p }: { id?: string; value: string; onChange: (v: string) => void; disabled?: boolean; 'aria-label'?: string }) {
  const options = SLOTS.includes(value) ? SLOTS : [...SLOTS, value].sort();
  return <Select {...p} style={{ width: 100 }} value={value} options={options.map(t => ({ value: t, label: t }))} />;
}
export const DateTime = ({ id, label, value, onChange, disabled }: { id: string; label: string; value: string; onChange: (iso: string) => void; disabled?: boolean }) => (
  <Item id={id} label={label}>
    <Space.Compact block>
      <TimeSelect id={id} disabled={disabled} value={vnTime(value)} onChange={t => onChange(at(vnDate(value), t))} />
      <DateInput aria-label={`${label}: ngày`} disabled={disabled} style={{ flex: 1 }} value={vnDate(value)} onChange={d => onChange(at(d, vnTime(value)))} />
    </Space.Compact>
  </Item>
);

export const COLOR: Record<Status, string> = { new: 'processing', deposited: 'warning', checked_in: 'success', completed: 'default', cancelled: 'error' };
export const StatusTag = ({ status }: { status: Status }) => <Tag color={COLOR[status]}>{STATUS[status]}</Tag>;

export const Loading = ({ error }: { error?: Error | null }) => (error ? <Alert type="error" showIcon title={error.message} /> : <Flex justify="center" style={{ padding: 32 }}><Spin aria-label="Đang tải" /></Flex>);
export const PageTitle = ({ children, actions }: { children: ReactNode; actions?: ReactNode }) => (
  <Flex wrap align="center" gap="small" style={{ marginBottom: 16 }}><Typography.Title level={3} style={{ margin: '0 auto 0 0' }}>{children}</Typography.Title>{actions}</Flex>
);
