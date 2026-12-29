import { AppstoreOutlined, BarChartOutlined, CalendarOutlined, HomeOutlined, SearchOutlined, UnorderedListOutlined, UserOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { Button, Card, Empty, Flex, Form, Input, Layout, Menu, Segmented } from 'antd';
import { Link, Route, Routes, useLocation, useNavigate } from 'react-router';
import { BookingSheets } from './booking-sheet';
import { api, ApiError, queryClient, User } from './lib';
import { Admins } from './pages/admins';
import { BookingPage } from './pages/booking';
import { Bookings } from './pages/bookings';
import { Dashboard } from './pages/dashboard';
import { RevenuePage } from './pages/revenue';
import { RoomPage, Rooms } from './pages/rooms';
import { Schedule } from './pages/schedule';
import { Support } from './pages/support';
import { Loading, useAction, useIsPhone } from './ui';

const NAV = [
  { key: '/', label: 'Tổng quan', icon: <AppstoreOutlined /> },
  { key: '/schedule', label: 'Lịch', icon: <CalendarOutlined /> },
  { key: '/support', label: 'Tìm phòng', icon: <SearchOutlined /> },
  { key: '/bookings', label: 'Booking', icon: <UnorderedListOutlined /> },
  { key: '/rooms', label: 'Phòng', icon: <HomeOutlined /> },
];

export function App() {
  const me = useQuery({
    queryKey: ['me'], staleTime: Infinity,
    queryFn: () => api<User>('GET', '/auth/me').catch(e => { if (e instanceof ApiError && e.status === 401) return null; throw e; }),
  });
  if (me.data === undefined) return <Loading error={me.error} />;
  if (!me.data) return <Login />;
  return <BookingSheets><Shell me={me.data} /></BookingSheets>;
}

function Shell({ me }: { me: User }) {
  const phone = useIsPhone();
  const here = `/${useLocation().pathname.split('/')[1]}`;
  const go = useNavigate();
  const pages = (
    <Routes>
      <Route path="/" element={<Dashboard />} />
      <Route path="/schedule" element={<Schedule />} />
      <Route path="/support" element={<Support />} />
      <Route path="/bookings" element={<Bookings />} />
      <Route path="/bookings/:id" element={<BookingPage />} />
      <Route path="/revenue" element={<RevenuePage />} />
      <Route path="/rooms" element={<Rooms />} />
      <Route path="/rooms/:id" element={<RoomPage />} />
      <Route path="/admins" element={<Admins me={me} />} />
      <Route path="*" element={<Empty description="Không có trang này" />} />
    </Routes>
  );
  if (phone)
    return (
      <Layout style={{ minHeight: '100dvh' }}>
        <Flex align="center" justify="space-between" style={{ background: '#fff', padding: 'calc(env(safe-area-inset-top) + 8px) 16px 8px' }}>
          <img src="/logo.svg" alt="Solar Stay" height={22} />
          <Button type="text" icon={<UserOutlined />} onClick={() => go('/admins')}>{me.displayName}</Button>
        </Flex>
        <Layout.Content style={{ padding: '16px 16px calc(env(safe-area-inset-bottom) + 88px)' }}>{pages}</Layout.Content>
        <nav aria-label="Trang" style={{ position: 'fixed', insetInline: 0, bottom: 0, zIndex: 20, background: '#fff', borderTop: '1px solid #f0f0f0', padding: '4px 4px calc(env(safe-area-inset-bottom) + 4px)' }}>
          <Segmented block size="small" value={here === '/revenue' ? '/' : here} onChange={(k: string) => go(k)} style={{ background: 'none' }} options={NAV.map(n => ({ value: n.key, label: <div style={{ padding: '6px 0 4px', lineHeight: 1.4, fontSize: 12 }}><div style={{ fontSize: 20 }}>{n.icon}</div>{n.label}</div> }))} />
        </nav>
      </Layout>
    );
  return (
    <Layout style={{ minHeight: '100dvh' }}>
      <Layout.Sider theme="light" width={208} style={{ position: 'sticky', top: 0, height: '100dvh', borderRight: '1px solid #f0f0f0' }}>
        <img src="/logo.svg" alt="Solar Stay" width={136} style={{ margin: '20px 24px' }} />
        <Menu mode="inline" selectedKeys={[here]} style={{ borderInlineEnd: 0 }} items={[...NAV, { key: '/revenue', label: 'Doanh thu', icon: <BarChartOutlined /> }, { key: '/admins', label: 'Tài khoản', icon: <UserOutlined /> }].map(n => ({ ...n, label: <Link to={n.key}>{n.label}</Link> }))} />
      </Layout.Sider>
      <Layout.Content style={{ padding: 24, minWidth: 0 }}>{pages}</Layout.Content>
    </Layout>
  );
}

function Login() {
  const { busy, run } = useAction();
  const submit = async (v: { username: string; password: string }) => {
    const u = await run(() => api<User>('POST', '/auth/login', v));
    if (u) queryClient.setQueryData(['me'], u);
  };
  return (
    <Layout style={{ minHeight: '100dvh', padding: 16 }}>
      <Card style={{ width: '100%', maxWidth: 360, margin: 'auto' }}>
        <Flex justify="center" style={{ marginBottom: 24 }}><img src="/logo.svg" alt="Solar Stay" width={180} /></Flex>
        <Form layout="vertical" onFinish={submit} requiredMark={false}>
          <Form.Item name="username" label="Tên đăng nhập" rules={[{ required: true, message: 'Nhập tên đăng nhập' }]}><Input autoComplete="username" autoCapitalize="none" autoCorrect="off" /></Form.Item>
          <Form.Item name="password" label="Mật khẩu" rules={[{ required: true, message: 'Nhập mật khẩu' }]}><Input.Password autoComplete="current-password" /></Form.Item>
          <Button type="primary" htmlType="submit" block loading={busy}>Đăng nhập</Button>
        </Form>
      </Card>
    </Layout>
  );
}
