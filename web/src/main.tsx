import 'antd/dist/reset.css';
import './index.css';
import { QueryClientProvider } from '@tanstack/react-query';
import { App as AntApp, ConfigProvider, Grid } from 'antd';
import vi from 'antd/locale/vi_VN';
import dayjs from 'dayjs';
import 'dayjs/locale/vi';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { App } from './App';
import { queryClient } from './lib';

dayjs.locale('vi');

function Root() {
  // large controls on phones: easier to tap, and 16px text stops iPhone zooming into fields
  const phone = Grid.useBreakpoint().lg === false;
  return (
    <ConfigProvider locale={vi} componentSize={phone ? 'large' : 'medium'}>
      <AntApp><BrowserRouter><App /></BrowserRouter></AntApp>
    </ConfigProvider>
  );
}

createRoot(document.getElementById('root')!).render(<QueryClientProvider client={queryClient}><Root /></QueryClientProvider>);
