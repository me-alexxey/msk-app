import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './api.jsx';
import { Account, Admin, AuthPage, Shell } from './Account.jsx';
import 'material-symbols/outlined.css';
import './App.css';
import './Account.css';

const MapPage = lazy(() => import('./MapPage.jsx'));

function RequireAccount({ children, admin = false }) {
  const { user, loading, error, refresh } = useAuth();
  const location = useLocation();
  if (loading) return <Shell><p role="status">Загрузка аккаунта…</p></Shell>;
  if (error) return <Shell><p role="alert">{error}</p><button className="button primary" onClick={() => refresh()}>Повторить</button></Shell>;
  if (!user) return <Navigate to="/login" state={{ next: location.pathname }} replace />;
  if (admin && user.role !== 'admin') return <Shell><h1>Нет доступа</h1><p>Этот раздел доступен администраторам.</p></Shell>;
  return children;
}

export default function App() {
  return <BrowserRouter><AuthProvider><Routes>
    <Route path="/" element={<Suspense fallback={<div className="page-loading" role="status">Загрузка карты…</div>}><MapPage /></Suspense>} />
    <Route path="/login" element={<AuthPage />} />
    <Route path="/register" element={<AuthPage register />} />
    <Route path="/account/*" element={<RequireAccount><Account /></RequireAccount>} />
    <Route path="/admin/*" element={<RequireAccount admin><Admin /></RequireAccount>} />
    <Route path="*" element={<Shell><h1>Страница не найдена</h1><p>Выберите нужный раздел в меню.</p></Shell>} />
  </Routes></AuthProvider></BrowserRouter>;
}
