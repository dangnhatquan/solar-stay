import { LogoutOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, Col, Form, Input, Popconfirm, Row, Select, Table, Tag, Typography } from 'antd';
import { useState } from 'react';
import { api, queryClient, refresh, User } from '../lib';
import { Loading, PageTitle, useAction } from '../ui';
import { AuditList } from './audit';

type Admin = User & { active: boolean };

export function Admins({ me }: { me: User }) {
  const list = useQuery({ queryKey: ['admins'], queryFn: () => api<Admin[]>('GET', '/admins') });
  const { busy, run } = useAction();
  const [filter, setFilter] = useState<string>();
  const logout = async () => {
    if (await run(async () => { await api('POST', '/auth/logout'); return true; })) { queryClient.clear(); queryClient.setQueryData(['me'], null); }
  };
  const save = async (a: Admin, body: object, done: string) => {
    if (await run(() => api('PATCH', `/admins/${a.id}`, body), done)) { refresh(); queryClient.invalidateQueries({ queryKey: ['me'] }); }
  };
  return (
    <>
      <PageTitle actions={<Button icon={<LogoutOutlined />} loading={busy} onClick={logout}>Đăng xuất</Button>}>Tài khoản</PageTitle>
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={14}>
          <Card title="Quản trị viên" size="small">
            {list.error && !list.data ? <Loading error={list.error} /> : (
              <Table<Admin> rowKey="id" size="small" pagination={false} loading={list.isLoading} dataSource={list.data} columns={[
                { title: 'Tài khoản', render: (_, a) => <>{a.username} {a.id === me.id ? <Tag color="processing">Bạn</Tag> : !a.active && <Tag color="error">Đang khóa</Tag>}</> },
                { title: 'Tên hiển thị', render: (_, a) => <Typography.Text editable={{ maxLength: 60, tooltip: 'Đổi tên', onChange: v => v.trim() && v !== a.displayName && save(a, { displayName: v }, 'Đã đổi tên') }}>{a.displayName}</Typography.Text> },
                { title: '', align: 'right', render: (_, a) => a.id !== me.id && (
                  <Popconfirm title={a.active ? `Khóa tài khoản ${a.username}?` : `Mở khóa ${a.username}?`} okText={a.active ? 'Khóa' : 'Mở khóa'} cancelText="Thôi" onConfirm={() => save(a, { active: !a.active }, a.active ? 'Đã khóa tài khoản' : 'Đã mở khóa')}>
                    <Button size="small" danger={a.active}>{a.active ? 'Khóa' : 'Mở khóa'}</Button>
                  </Popconfirm>) },
              ]} />
            )}
          </Card>
        </Col>
        <Col xs={24} lg={10}><Password /></Col>
        <Col span={24}>
          <Card title="Nhật ký thao tác" size="small">
            <Form layout="inline" style={{ marginBottom: 16 }}>
              <Form.Item label="Loại dữ liệu" htmlFor="f-entity"><Select id="f-entity" allowClear placeholder="Tất cả" style={{ width: 150 }} value={filter} onChange={setFilter} options={[{ value: 'bookings', label: 'Booking' }, { value: 'guests', label: 'Khách' }, { value: 'rooms', label: 'Phòng' }, { value: 'users', label: 'Tài khoản' }, { value: 'revenue_targets', label: 'KPI' }]} /></Form.Item>
            </Form>
            <AuditList entity={filter} />
          </Card>
        </Col>
      </Row>
    </>
  );
}

function Password() {
  const [form] = Form.useForm();
  const { busy, run } = useAction();
  const submit = async (f: { current: string; next: string }) => {
    if (await run(async () => { await api('POST', '/auth/password', { current: f.current, next: f.next }); return true; }, 'Đã đổi mật khẩu. Các máy khác cần đăng nhập lại.')) form.resetFields();
  };
  return (
    <Card title="Đổi mật khẩu của bạn" size="small">
      <Form form={form} layout="vertical" requiredMark={false} onFinish={submit}>
        <Form.Item name="current" label="Mật khẩu hiện tại" rules={[{ required: true, message: 'Nhập mật khẩu hiện tại' }]}><Input.Password autoComplete="current-password" /></Form.Item>
        <Form.Item name="next" label="Mật khẩu mới" rules={[{ required: true, min: 8, message: 'Ít nhất 8 ký tự' }]}><Input.Password autoComplete="new-password" /></Form.Item>
        <Form.Item name="again" label="Nhập lại mật khẩu mới" dependencies={['next']} rules={[{ required: true, message: 'Nhập lại mật khẩu mới' }, ({ getFieldValue }) => ({ validator: (_, v) => (!v || v === getFieldValue('next') ? Promise.resolve() : Promise.reject(new Error('Hai mật khẩu mới chưa giống nhau'))) })]}><Input.Password autoComplete="new-password" /></Form.Item>
        <Button type="primary" htmlType="submit" loading={busy}>Đổi mật khẩu</Button>
      </Form>
    </Card>
  );
}
