import { useCallback, useEffect, useId, useState } from 'react';
import { Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from './api.jsx';

export const Icon = ({ children }) => <span className="material-symbols-outlined" aria-hidden="true">{children}</span>;
const statusNames = { pending: 'На модерации', approved: 'Опубликовано', rejected: 'Отклонено', withdrawn: 'Отозвано' };
const categories = { dtp: 'ДТП', repair: 'Ремонт', party: 'Мероприятия' };
const date = (value) => value ? new Date(value).toLocaleString('ru-RU', { dateStyle: 'medium', timeStyle: 'short' }) : '';
const mapLink = (item) => '/?lng=' + encodeURIComponent(item.lng) + '&lat=' + encodeURIComponent(item.lat);

function Status({ value }) { return <span className={'status-pill ' + value}>{statusNames[value] || value}</span>; }
function Empty({ title, children }) { return <div className="empty-panel"><Icon>inbox</Icon><h3>{title}</h3>{children}</div>; }
function Notice({ error, message }) { return error ? <p className="notice error" role="alert">{error}</p> : message ? <p className="notice success" role="status">{message}</p> : null; }

function useData(path, key) {
  const { api } = useAuth();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const load = useCallback(async (signal) => {
    setLoading(true); setError('');
    try {
      const result = await api(path, 'GET', {}, signal);
      if (!signal?.aborted) setItems(result[key]);
    } catch (err) { if (!signal?.aborted) setError(err.message); }
    finally { if (!signal?.aborted) setLoading(false); }
  }, [api, path, key]);
  useEffect(() => {
    const controller = new AbortController(); load(controller.signal);
    return () => controller.abort();
  }, [load]);
  return { items, loading, error, load };
}

function DataState({ data, empty, children }) {
  if (data.loading) return <p className="muted" role="status">Загрузка…</p>;
  if (data.error) return <div><Notice error={data.error} /><button className="button secondary" onClick={() => data.load()}>Повторить</button></div>;
  if (!data.items.length) return empty;
  return children;
}

export function Shell({ children, sidebar = null }) {
  const { user } = useAuth();
  return <div className={'account-shell' + (sidebar ? ' workspace-shell' : '')}>
    {!sidebar && <header className="account-top">
      <Link to="/" className="wordmark"><span className="brand-icon"><Icon>location_on</Icon></span>Тут такое</Link>
      <nav aria-label="Основное меню"><Link to="/" className="top-link"><Icon>map</Icon><span>Карта</span></Link>
        {user ? <Link to="/account" className="top-link"><Icon>account_circle</Icon><span>{user.name}</span></Link> : <Link to="/login" className="button primary">Войти</Link>}
      </nav>
    </header>}
    <div className={sidebar ? 'account-layout' : 'account-layout no-sidebar'}>
      {sidebar}<main className="account-content">{children}</main>
    </div>
  </div>;
}

export function AuthPage({ register = false }) {
  const { user, loading, error: serverError, refresh, api } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const next = typeof location.state?.next === 'string' && /^\/(?!\/)/.test(location.state.next) && !location.state.next.includes('\\') ? location.state.next : '/account';
  const [values, setValues] = useState({ username: '', name: '', password: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const change = (e) => setValues(prev => ({ ...prev, [e.target.name]: e.target.value }));
  async function submit(e) {
    e.preventDefault(); setBusy(true); setError('');
    try { await api(register ? '/register' : '/login', 'POST', values); navigate(next, { replace: true }); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  if (user) return <Navigate to={next} replace />;
  return <Shell><div className="auth-page">
    <section className="auth-card">
      <div className="auth-symbol"><Icon>{register ? 'person_add' : 'lock_open'}</Icon></div>
      <h1>{register ? 'Создать аккаунт' : 'Войти в аккаунт'}</h1>
      <p className="muted">{register ? 'Сообщайте о событиях и следите за их публикацией.' : 'Личный кабинет и ваши сообщения о городе.'}</p>
      <form className="form-stack" onSubmit={submit}>
        {register && <label>Имя<input name="name" value={values.name} onChange={change} autoComplete="name" required minLength={2} maxLength={80} /></label>}
        <label>Логин<input name="username" value={values.username} onChange={change} autoComplete="username" required minLength={3} maxLength={32} autoCapitalize="none" /></label>
        <label>Пароль<input name="password" type="password" value={values.password} onChange={change} autoComplete={register ? 'new-password' : 'current-password'} required minLength={register ? 12 : 1} maxLength={128} /></label>
        {register && <small className="muted">От 12 символов. Логин — латиница, цифры, точка, дефис или подчёркивание.</small>}
        <Notice error={error || serverError} />
        {serverError && <button className="button secondary" type="button" onClick={() => refresh()}>Повторить подключение</button>}
        <button className="button primary" disabled={busy || loading || !!serverError}>{busy ? 'Подождите…' : register ? 'Создать аккаунт' : 'Войти'}</button>
      </form>
      <p className="auth-switch">{register ? 'Уже есть аккаунт?' : 'Нет аккаунта?'} <Link to={register ? '/login' : '/register'} state={{ next }}>{register ? 'Войти' : 'Зарегистрироваться'}</Link></p>
    </section>
  </div></Shell>;
}

const accountLinks = [
  ['/account', 'person', 'Профиль'], ['/account/reports', 'map_pin_review', 'Мои сообщения'],
  ['/account/favorites', 'bookmark', 'Избранное'], ['/account/notifications', 'notifications', 'Уведомления'],
  ['/account/security', 'shield', 'Безопасность'],
];
const adminLinks = [
  ['/admin', 'fact_check', 'Модерация'], ['/admin/complaints', 'flag', 'Жалобы'],
  ['/admin/users', 'group', 'Пользователи'],
];

const initials = (name) => name.trim().split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]?.toUpperCase()).join('');
const roleName = (role) => role === 'admin' ? 'Администратор' : 'Пользователь';

function Sidebar({ admin = false }) {
  const { user, api } = useAuth();
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  async function logout() {
    setBusy(true); setError('');
    try { await api('/logout', 'POST'); navigate('/', { replace: true }); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  return <aside className={'account-sidebar' + (menuOpen ? ' menu-open' : '')}>
    <div className="workspace-brand-row">
      <Link to="/" className="workspace-brand" onClick={() => setMenuOpen(false)}>
        <span className="brand-icon"><Icon>location_on</Icon></span>
        <span><strong>Тут такое</strong><small>{admin ? 'Админ-панель' : 'Личный кабинет'}</small></span>
      </Link>
      <button className="workspace-menu-toggle" type="button" aria-expanded={menuOpen} aria-controls="workspace-menu" aria-label={menuOpen ? 'Закрыть меню' : 'Открыть меню'} onClick={() => setMenuOpen(open => !open)}><Icon>{menuOpen ? 'close' : 'menu'}</Icon></button>
    </div>
    <div className="workspace-menu" id="workspace-menu">
      <nav aria-label={admin ? 'Администрирование' : 'Личный кабинет'}>
        <Link to="/" onClick={() => setMenuOpen(false)}><Icon>map</Icon>Карта</Link>
        {(admin ? adminLinks : accountLinks).map(([to, icon, title], i) => <NavLink key={to} to={to} end={i === 0} onClick={() => setMenuOpen(false)}><Icon>{icon}</Icon>{title}</NavLink>)}
        {user.role === 'admin' && <NavLink to={admin ? '/account' : '/admin'} onClick={() => setMenuOpen(false)}><Icon>{admin ? 'person' : 'admin_panel_settings'}</Icon>{admin ? 'Личный кабинет' : 'Администрирование'}</NavLink>}
      </nav>
      <div className="workspace-account">
        <Link to="/account" className="sidebar-profile" onClick={() => setMenuOpen(false)}>
          <span className="avatar">{initials(user.name)}</span><div><strong>{user.name}</strong><small>{roleName(user.role)}</small></div>
        </Link>
        <button className="logout" type="button" onClick={logout} disabled={busy} title="Выйти из аккаунта" aria-label="Выйти из аккаунта"><Icon>logout</Icon></button>
      </div>
      <Notice error={error} />
    </div>
  </aside>;
}

function PersonalData() {
  const { user, api } = useAuth();
  const [name, setName] = useState(user.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  async function submit(e) {
    e.preventDefault(); setBusy(true); setError(''); setMessage('');
    try { const data = await api('/profile', 'PATCH', { name }); setName(data.user.name); setMessage('Профиль обновлён.'); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  return <section className="panel settings-card">
    <h2>Личные данные</h2>
    <form className="form-stack" onSubmit={submit}>
      <div className="settings-fields"><label>Имя<input value={name} onChange={e => setName(e.target.value)} minLength={2} maxLength={80} required autoComplete="name" /></label>
        <label>Логин<input value={user.username} readOnly autoComplete="username" /></label></div>
      <Notice error={error} message={message} />
      <div className="settings-actions"><button className="button primary" disabled={busy || name.trim() === user.name}><Icon>check</Icon>{busy ? 'Сохранение…' : 'Сохранить'}</button></div>
    </form>
  </section>;
}

function Profile() {
  return <AccountSettings profile />;
}

function ReportCard({ item, actions }) {
  return <article className="report-card">
    <div className="report-card-head"><span className="muted">{categories[item.category]} · {date(item.createdAt)}</span>{item.status && <Status value={item.status} />}</div>
    <h3>{item.title}</h3>{item.description && <p className="description">{item.description}</p>}
    {item.author && <p className="muted">Автор: @{item.author}</p>}
    {item.moderationNote && <div className="moderation-note"><strong>Комментарий модератора</strong><p>{item.moderationNote}</p></div>}
    <div className="report-actions"><Link className="button secondary" to={mapLink(item)}><Icon>map</Icon>На карте</Link>{actions}</div>
  </article>;
}

function Reports() {
  const { api } = useAuth(); const data = useData('/me/reports', 'reports');
  const [error, setError] = useState(''); const [busy, setBusy] = useState(null);
  async function withdraw(id) {
    if (!window.confirm('Отозвать это сообщение? Оно исчезнет с публичной карты.')) return;
    setBusy(id); setError('');
    try { await api('/me/reports/' + id + '/withdraw', 'POST'); await data.load(); }
    catch (err) { setError(err.message); } finally { setBusy(null); }
  }
  return <><div className="page-heading with-action"><div><h1>Мои сообщения</h1><p>История ваших публикаций и их статусы</p></div><Link className="button primary" to="/?report=1"><Icon>add</Icon>Сообщить</Link></div>
    <Notice error={error} /><DataState data={data} empty={<Empty title="Нет сообщений"><Link to="/?report=1" className="button primary">Сообщить о событии</Link></Empty>}>
      <div className="report-grid">{data.items.map(item => <ReportCard key={item.id} item={item} actions={['pending', 'approved'].includes(item.status) && <button className="button secondary" disabled={busy !== null} onClick={() => withdraw(item.id)}>Отозвать</button>} />)}</div>
    </DataState></>;
}

function Favorites() {
  const { api } = useAuth(); const data = useData('/me/favorites', 'favorites');
  const [error, setError] = useState(''); const [busy, setBusy] = useState(null);
  async function remove(id) {
    setBusy(id); setError('');
    try { await api('/me/favorites/' + id, 'DELETE'); await data.load(); }
    catch (err) { setError(err.message); } finally { setBusy(null); }
  }
  return <><div className="page-heading"><h1>Избранное</h1><p>События, которые вы сохранили на карте</p></div><Notice error={error} />
    <DataState data={data} empty={<Empty title="Избранное пока пусто"><Link to="/" className="button primary">Открыть карту</Link></Empty>}>
      <div className="report-grid">{data.items.map(item => <ReportCard key={item.id} item={item.event} actions={<button className="button secondary" disabled={busy !== null} onClick={() => remove(item.id)}><Icon>bookmark_remove</Icon>Убрать</button>} />)}</div>
    </DataState></>;
}

function Notifications() {
  const data = useData('/me/reports', 'reports');
  const updates = data.items.filter(item => item.reviewedAt && item.status !== 'withdrawn').sort((a, b) => Date.parse(b.reviewedAt) - Date.parse(a.reviewedAt));
  return <><div className="page-heading"><h1>Уведомления</h1><p>Результаты модерации ваших сообщений</p></div>
    <DataState data={data} empty={<Empty title="Пока нет обновлений" />}>
      {updates.length ? <div className="panel notification-list">{updates.map(item => <article key={item.id}><span className="notification-icon"><Icon>{item.status === 'approved' ? 'check_circle' : 'info'}</Icon></span><div><strong>{item.title}</strong><p>{statusNames[item.status]} {item.moderationNote && '· ' + item.moderationNote}</p><small>{date(item.reviewedAt)}</small></div></article>)}</div> : <Empty title="Пока нет обновлений" />}
    </DataState></>;
}

function PasswordField({ label, autoComplete, value, onChange, minLength = 1, placeholder }) {
  const [visible, setVisible] = useState(false);
  const id = useId();
  return <div className="password-group"><label htmlFor={id}>{label}</label><span className="password-field">
    <Icon>lock</Icon>
    <input id={id} type={visible ? 'text' : 'password'} autoComplete={autoComplete} value={value} onChange={e => onChange(e.target.value)} required minLength={minLength} maxLength={128} placeholder={placeholder} />
    <button type="button" className="password-toggle" aria-label={(visible ? 'Скрыть ' : 'Показать ') + label.toLowerCase()} onClick={() => setVisible(value => !value)}><Icon>{visible ? 'visibility_off' : 'visibility'}</Icon></button>
  </span></div>;
}

function deviceInfo(agent = '') {
  const browser = /Edg(?:A|iOS)?\//.test(agent) ? 'Edge' : /Firefox|FxiOS/.test(agent) ? 'Firefox' : /Chrome|CriOS|Chromium/.test(agent) ? 'Chrome' : /Safari/.test(agent) ? 'Safari' : 'Браузер';
  const platform = /iPhone|iPad/.test(agent) ? 'iOS' : /Android/.test(agent) ? 'Android' : /Macintosh|Mac OS/.test(agent) ? 'macOS' : /Windows/.test(agent) ? 'Windows' : /Linux/.test(agent) ? 'Linux' : '';
  return { title: [browser, platform].filter(Boolean).join(' / '), icon: /Android|iPhone|iPad|Mobile/.test(agent) ? 'smartphone' : 'computer' };
}

function AccountSettings({ profile = false }) {
  const { api } = useAuth(); const data = useData('/sessions', 'sessions');
  const [currentPassword, setCurrent] = useState(''); const [newPassword, setNew] = useState('');
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [message, setMessage] = useState('');
  const [sessionError, setSessionError] = useState('');
  async function change(e) {
    e.preventDefault(); setBusy(true); setError(''); setMessage('');
    try { await api('/password', 'POST', { currentPassword, newPassword }); setCurrent(''); setNew(''); setMessage('Пароль изменён, другие сеансы завершены.'); await data.load(); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  async function revoke(id) {
    setBusy(true); setSessionError('');
    try { await api('/sessions/' + id, 'DELETE'); await data.load(); }
    catch (err) { setSessionError(err.message); } finally { setBusy(false); }
  }
  return <><div className="page-heading settings-heading"><h1>{profile ? 'Профиль' : 'Безопасность'}</h1><p>{profile ? 'Личные данные, пароль и сеансы на устройствах' : 'Управление паролем и активными сеансами'}</p></div>
    <div className="settings-columns">
      <div className="settings-column">
        {profile && <PersonalData />}
        <section className="panel settings-card">
          <h2>Пароль</h2>
          <form className="form-stack" onSubmit={change}>
            <div className="settings-fields">
              <PasswordField label="Текущий пароль" autoComplete="current-password" value={currentPassword} onChange={setCurrent} placeholder="Введите пароль" />
              <PasswordField label="Новый пароль" autoComplete="new-password" value={newPassword} onChange={setNew} minLength={12} placeholder="От 12 символов" />
            </div>
            <div className="settings-warning"><Icon>info</Icon><span>После смены пароля все остальные сеансы завершатся. Текущий сеанс останется активным.</span></div>
            <Notice error={error} message={message} />
            <div className="settings-actions"><button className="button secondary" disabled={busy || !currentPassword || newPassword.length < 12}><Icon>lock</Icon>{busy ? 'Подождите…' : 'Сменить пароль'}</button></div>
          </form>
        </section>
      </div>
      <div className="settings-column">
        <section className="panel settings-card devices-card">
          <div className="settings-card-heading"><h2>Устройства</h2><p className="muted">Каждый вход — отдельный сеанс. Завершите те, которыми не пользуетесь.</p></div>
          <Notice error={sessionError} />
          <DataState data={data} empty={<Empty title="Нет активных сеансов" />}>
            <div className="session-list device-list">{data.items.map(item => {
              const device = deviceInfo(item.device || '');
              return <article key={item.id}>
                <span className={'device-icon' + (item.current ? ' current' : '')}><Icon>{device.icon}</Icon></span>
                <div className="device-info"><strong title={item.device || undefined}>{device.title}</strong><small>Вход: {date(item.createdAt)}</small></div>
                {item.current ? <span className="device-current">Это устройство</span> : <button className="button secondary danger" disabled={busy} onClick={() => revoke(item.id)}><Icon>logout</Icon>Завершить</button>}
              </article>;
            })}</div>
          </DataState>
        </section>
      </div>
    </div>
  </>;
}

function Security() {
  return <AccountSettings />;
}

function Moderation() {
  const { api } = useAuth();
  const [params, setParams] = useSearchParams();
  const status = ['pending', 'approved', 'rejected', 'all'].includes(params.get('status')) ? params.get('status') : 'pending';
  const data = useData('/admin/reports?status=' + status, 'reports');
  const [notes, setNotes] = useState({}); const [busy, setBusy] = useState(null); const [error, setError] = useState('');
  async function moderate(id, state) {
    setError(''); setBusy(id);
    try { await api('/admin/reports/' + id, 'PATCH', { status: state, note: notes[id] || '' }); await data.load(); }
    catch (err) { setError(err.message); } finally { setBusy(null); }
  }
  return <><div className="page-heading"><h1>Модерация событий</h1><p>Проверяйте сообщения перед публикацией на общей карте.</p></div>
    <div className="filter-tabs" aria-label="Статус">{Object.entries({ pending: 'На модерации', approved: 'Опубликованные', rejected: 'Отклонённые', all: 'Все' }).map(([id, title]) => <button key={id} aria-pressed={status === id} onClick={() => setParams({ status: id })}>{title}</button>)}</div>
    <Notice error={error} /><DataState data={data} empty={<Empty title="Нет событий в этом разделе" />}>
      <div className="report-grid">{data.items.map(item => <div key={item.id} className="moderation-card"><ReportCard item={item} />{item.status !== 'withdrawn' && <div className="moderation-form"><label>Комментарий<textarea value={notes[item.id] || ''} maxLength={500} rows={2} onChange={e => setNotes(prev => ({ ...prev, [item.id]: e.target.value }))} placeholder="Обязателен при отклонении" /></label><div className="report-actions"><button className="button primary" disabled={busy !== null || item.status === 'approved'} onClick={() => moderate(item.id, 'approved')}>Одобрить</button><button className="button secondary danger" disabled={busy !== null || !notes[item.id]?.trim() || item.status === 'rejected'} onClick={() => moderate(item.id, 'rejected')}>Отклонить</button></div></div>}</div>)}</div>
    </DataState></>;
}

function Complaints() {
  const { api } = useAuth(); const data = useData('/admin/complaints', 'complaints');
  const [error, setError] = useState(''); const [busy, setBusy] = useState(null);
  async function resolve(id) {
    setBusy(id); setError('');
    try { await api('/admin/complaints/' + id + '/resolve', 'POST'); await data.load(); }
    catch (err) { setError(err.message); } finally { setBusy(null); }
  }
  return <><div className="page-heading"><h1>Жалобы</h1><p>Проверка жалоб на опубликованные события</p></div><Notice error={error} />
    <DataState data={data} empty={<Empty title="Нет открытых жалоб" />}>
      <div className="report-grid">{data.items.map(item => <article className="report-card" key={item.id}><div className="report-card-head"><span>@{item.author} · {date(item.createdAt)}</span><Status value={item.event.status} /></div><h3>{item.event.title}</h3><div className="moderation-note"><strong>Причина жалобы</strong><p>{item.reason}</p></div><div className="report-actions"><Link className="button secondary" to={"/admin?status=" + (item.event.status === "withdrawn" ? "all" : item.event.status)}>К модерации</Link><button className="button primary" disabled={busy !== null} onClick={() => resolve(item.id)}>Закрыть жалобу</button></div></article>)}</div>
    </DataState></>;
}

function Users() {
  const data = useData('/admin/users', 'users');
  return <><div className="page-heading"><h1>Пользователи</h1><p>Зарегистрированные аккаунты</p></div>
    <DataState data={data} empty={<Empty title="Нет аккаунтов" />}><div className="panel session-list">{data.items.map(item => <article key={item.id}><span className="avatar">{item.name.slice(0,1).toUpperCase()}</span><div><strong>{item.name}</strong><small>@{item.username} · {date(item.createdAt)}</small></div><span className="status-pill">{item.role === 'admin' ? 'Администратор' : 'Пользователь'}</span></article>)}</div></DataState></>;
}

export function Account() {
  return <Shell sidebar={<Sidebar />}><Routes>
    <Route index element={<Profile />} /><Route path="reports" element={<Reports />} /><Route path="favorites" element={<Favorites />} /><Route path="notifications" element={<Notifications />} /><Route path="security" element={<Security />} /><Route path="*" element={<Navigate to="/account" replace />} />
  </Routes></Shell>;
}

export function Admin() {
  return <Shell sidebar={<Sidebar admin />}><Routes>
    <Route index element={<Moderation />} /><Route path="complaints" element={<Complaints />} /><Route path="users" element={<Users />} /><Route path="*" element={<Navigate to="/admin" replace />} />
  </Routes></Shell>;
}
