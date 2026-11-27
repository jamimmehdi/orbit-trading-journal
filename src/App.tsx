import { Route, Routes } from 'react-router-dom';
import { AuthGate } from './components/AuthGate';
import { Shell } from './components/Shell';
import { StoreProvider } from './data/store';
import Overview from './pages/Overview';
import Accounts from './pages/Accounts';
import Trades from './pages/Trades';
import TradeDetail from './pages/TradeDetail';
import Analytics from './pages/Analytics';
import Journal from './pages/Journal';
import Settings from './pages/Settings';

export default function App() {
  return (
    <AuthGate>
      <StoreProvider>
        <Routes>
          <Route element={<Shell />}>
            <Route index element={<Overview />} />
            <Route path="accounts" element={<Accounts />} />
            <Route path="trades" element={<Trades />} />
            <Route path="trades/:accountId/:tradeId" element={<TradeDetail />} />
            <Route path="analytics" element={<Analytics />} />
            <Route path="journal" element={<Journal />} />
            <Route path="settings" element={<Settings />} />
            <Route path="*" element={<Overview />} />
          </Route>
        </Routes>
      </StoreProvider>
    </AuthGate>
  );
}
