import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth, fetchJson } from './api.jsx';
import { Map, Marker, NavigationControl, setWorkerUrl } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';
import 'material-symbols/outlined.css';
import './App.css';

// Explicit URL ensures Vite emits the separate MapLibre v6 worker in production.
setWorkerUrl(workerUrl);

const CATEGORIES = [
  { id: 'dtp', label: 'ДТП', icon: 'car_crash', color: '#b42335', surface: '#fff0f1' },
  { id: 'repair', label: 'Ремонт', icon: 'construction', color: '#925500', surface: '#fff3de' },
  { id: 'party', label: 'Мероприятия', icon: 'celebration', color: '#6350b5', surface: '#f1edff' },
];

const START_CENTER = [37.7318, 55.7088];
const categoryFor = (id) => CATEGORIES.find((item) => item.id === id);

function prettyDate(date) {
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
  }).format(new Date(date));
}

function Icon({ children, className = '' }) {
  return <span aria-hidden="true" className={'material-symbols-outlined ' + className}>{children}</span>;
}

function CategoryIcon({ category }) {
  return <span className="cm-category-icon" style={{ color: category.color, background: category.surface }}>
    <Icon>{category.icon}</Icon>
  </span>;
}

export default function MapPage() {
  const { user, loading: authLoading, api, error: authError } = useAuth();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const resultMarkerRef = useRef(null);
  const searchAbortRef = useRef(null);
  const dialogRef = useRef(null);

  // Публичная карта показывает только события, одобренные сервером.
  const [events, setEvents] = useState([]);
  const [eventsLoading, setEventsLoading] = useState(true);
  const [eventsError, setEventsError] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  const [complaint, setComplaint] = useState('');
  const [favoriteIds, setFavoriteIds] = useState([]);
  const [refreshKey, setRefreshKey] = useState(0);
  const [category, setCategory] = useState('all');
  const [view, setView] = useState(null); // list | report | detail | null
  const [activeId, setActiveId] = useState(null);
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState({ loading: false, message: '' });
  const [mapNotice, setMapNotice] = useState('');
  const [saveNotice, setSaveNotice] = useState('');
  const [location, setLocation] = useState(null);
  const [pickingLocation, setPickingLocation] = useState(false);
  const [draft, setDraft] = useState({ category: 'dtp', title: '', description: '' });

  const filteredEvents = useMemo(() =>
    category === 'all' ? events : events.filter((item) => item.category === category),
    [category, events]
  );
  const activeEvent = events.find((item) => item.id === activeId);
  const activeCategory = activeEvent && categoryFor(activeEvent.category);

  useEffect(() => {
    if (!containerRef.current) return;
    let map;
    try {
      map = new Map({
        container: containerRef.current,
        style: {
          version: 8,
          sources: {
            osm: {
              type: 'raster',
              tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
              tileSize: 256,
              maxzoom: 19,
              attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
            },
          },
          layers: [{ id: 'osm', type: 'raster', source: 'osm' }],
        },
        center: START_CENTER,
        zoom: 13,
        maxZoom: 19,
      });
    } catch {
      setMapNotice('Не удалось запустить карту. Проверьте поддержку WebGL.');
      return;
    }
    mapRef.current = map;
    map.addControl(new NavigationControl({ showCompass: false }), 'bottom-right');
    const onError = () => setMapNotice('Не удалось загрузить часть карты. Проверьте подключение.');
    const onIdle = () => setMapNotice('');
    map.on('error', onError);
    map.on('idle', onIdle);

    return () => {
      searchAbortRef.current?.abort();
      resultMarkerRef.current?.remove();
      resultMarkerRef.current = null;
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setEventsLoading(true); setEventsError('');
      try {
        const data = await fetchJson('/events', { signal: controller.signal });
        if (!controller.signal.aborted) setEvents(data.events);
      } catch (err) {
        if (!controller.signal.aborted) setEventsError(err.message);
      } finally {
        if (!controller.signal.aborted) setEventsLoading(false);
      }
    }
    load();
    return () => controller.abort();
  }, [refreshKey]);

  useEffect(() => {
    const controller = new AbortController();
    if (!user) { setFavoriteIds([]); return; }
    api('/me/favorites', 'GET', {}, controller.signal).then(data => {
      if (!controller.signal.aborted) setFavoriteIds(data.favorites.map(f => f.event.id));
    }).catch(() => {});
    return () => controller.abort();
  }, [user, api, refreshKey]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (params.get('report') === '1' && user) {
      const center = map.getCenter().wrap();
      setLocation({ lng: center.lng, lat: center.lat });
      setFormError('');
      setView('report');
      setParams(prev => { const next = new URLSearchParams(prev); next.delete('report'); return next; }, { replace: true });
    } else if (params.has('lng') && params.has('lat')) {
      const lng = Number(params.get('lng')), lat = Number(params.get('lat'));
      if (Number.isFinite(lng) && Number.isFinite(lat) && Math.abs(lng) <= 180 && Math.abs(lat) <= 85) {
        map.flyTo({ center: [lng, lat], zoom: 16 });
      }
    }
  }, [params, setParams, user]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const markers = filteredEvents.map((event) => {
      const cat = categoryFor(event.category);
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'cm-marker';
      button.style.setProperty('--marker-color', cat.color);
      button.setAttribute('aria-label', cat.label + ': ' + event.title);
      const icon = document.createElement('span');
      icon.className = 'material-symbols-outlined';
      icon.textContent = cat.icon;
      icon.setAttribute('aria-hidden', 'true');
      button.appendChild(icon);
      button.addEventListener('click', (e) => {
        e.stopPropagation();
        setFormError('');
        setActiveId(event.id);
        setView('detail');
        map.flyTo({ center: [event.lng, event.lat], zoom: 15 });
      });
      return new Marker({ element: button }).setLngLat([event.lng, event.lat]).addTo(map);
    });
    return () => markers.forEach((marker) => marker.remove());
  }, [filteredEvents]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (view && !dialog.open) dialog.showModal();
    else if (!view && dialog.open) dialog.close();
  }, [view]);

  async function handleSearch(e) {
    e.preventDefault();
    const text = query.trim();
    if (!text || !mapRef.current) return;
    searchAbortRef.current?.abort();
    const controller = new AbortController();
    searchAbortRef.current = controller;
    setSearch({ loading: true, message: '' });
    try {
      const params = new URLSearchParams({
        format: 'jsonv2', q: text, limit: '1', 'accept-language': 'ru',
      });
      const response = await fetch('https://nominatim.openstreetmap.org/search?' + params, {
        signal: controller.signal,
      });
      if (!response.ok) throw new Error('Search failed');
      const results = await response.json();
      if (controller.signal.aborted) return;
      if (!Array.isArray(results) || !results.length) {
        setSearch({ loading: false, message: 'Адрес не найден. Уточните запрос.' });
        return;
      }
      const target = [Number(results[0].lon), Number(results[0].lat)];
      if (!target.every(Number.isFinite)) throw new Error('Invalid coordinates');
      const map = mapRef.current;
      if (!map) return;
      resultMarkerRef.current?.remove();
      resultMarkerRef.current = new Marker({ color: '#4446e1' }).setLngLat(target).addTo(map);
      map.flyTo({ center: target, zoom: 16 });
      setSearch({ loading: false, message: '' });
    } catch (error) {
      if (error.name !== 'AbortError') setSearch({ loading: false, message: 'Поиск недоступен. Попробуйте позже.' });
    }
  }

  function clearSearch() {
    searchAbortRef.current?.abort();
    resultMarkerRef.current?.remove();
    resultMarkerRef.current = null;
    setQuery('');
    setSearch({ loading: false, message: '' });
  }

  function startReport() {
    setFormError('');
    if (authLoading) return;
    if (authError) { setSaveNotice(authError); return; }
    if (!user) { navigate('/login', { state: { next: '/?report=1' } }); return; }
    if (!mapRef.current) { setSaveNotice('Карта недоступна.'); return; }
    const center = mapRef.current.getCenter().wrap();
    setLocation({ lng: center.lng, lat: center.lat });
    setView('report');
  }

  function chooseLocation() {
    if (!mapRef.current) return;
    setView(null);
    setPickingLocation(true);
  }

  function confirmLocation() {
    const center = mapRef.current?.getCenter().wrap();
    if (!center) return;
    setLocation({ lng: center.lng, lat: center.lat });
    setPickingLocation(false);
    setView('report');
  }

  async function addEvent(e) {
    e.preventDefault();
    if (!location || !draft.title.trim() || busy) return;
    setBusy(true); setFormError('');
    try {
      await api('/events', 'POST', { ...draft, title: draft.title.trim(), description: draft.description.trim(), ...location });
      setDraft({ category: 'dtp', title: '', description: '' });
      setLocation(null);
      setView('sent');
    } catch (err) { setFormError(err.message); }
    finally { setBusy(false); }
  }

  async function addFavorite() {
    if (!user) { navigate('/login', { state: { next: '/' } }); return; }
    if (!activeEvent || busy) return;
    setBusy(true); setFormError('');
    try {
      await api('/me/favorites', 'POST', { reportId: activeEvent.id });
      setFavoriteIds(prev => [...new Set([...prev, activeEvent.id])]);
    } catch (err) { setFormError(err.message); }
    finally { setBusy(false); }
  }

  async function submitComplaint(e) {
    e.preventDefault();
    if (!activeEvent || busy) return;
    setBusy(true); setFormError('');
    try {
      await api('/events/' + activeEvent.id + '/complaints', 'POST', { reason: complaint });
      setComplaint(''); setView('detail'); setSaveNotice('Жалоба отправлена модератору.');
    } catch (err) { setFormError(err.message); }
    finally { setBusy(false); }
  }

  function showEvent(item) {
    setFormError('');
    setActiveId(item.id);
    setView('detail');
    mapRef.current?.flyTo({ center: [item.lng, item.lat], zoom: 15 });
  }

  const title = view === 'list' ? 'События на карте' : view === 'report' ? 'Новое событие' : view === 'sent' ? 'Сообщение отправлено' : view === 'complaint' ? 'Пожаловаться' : 'Информация о событии';

  return (
    <main className={pickingLocation ? "city-map cm-picking" : "city-map"}>
      <div ref={containerRef} className="cm-map" aria-label="Карта города" />
      {mapNotice && <div className="cm-map-notice" role="status">{mapNotice}</div>}
      <Link to={user ? "/account" : "/login"} className="cm-account-link" aria-label={user ? "Личный кабинет" : "Войти"}><Icon>account_circle</Icon><span>{user ? user.name : "Войти"}</span></Link>

      <header className="cm-toolbar">
        <form className="cm-search" onSubmit={handleSearch}>
          <Icon>search</Icon>
          <input aria-label="Поиск адреса" placeholder="Улица, место или адрес" value={query} onChange={(e) => setQuery(e.target.value)} />
          {query && <button className="cm-icon-button" type="button" onClick={clearSearch} aria-label="Очистить поиск"><Icon>close</Icon></button>}
          <button type="submit" className="cm-search-submit" disabled={!query.trim() || search.loading}>
            {search.loading ? 'Поиск…' : 'Найти'}
          </button>
        </form>
        {search.message && <div className="cm-search-status" role="status">{search.message}</div>}
        {!pickingLocation && <nav className="cm-filters" aria-label="Категории событий">
          <button type="button" className="cm-chip" aria-pressed={category === 'all'} onClick={() => setCategory('all')}>Все</button>
          {CATEGORIES.map((cat) => <button key={cat.id} type="button" className="cm-chip" aria-pressed={category === cat.id} onClick={() => setCategory(cat.id)}>
            <Icon>{cat.icon}</Icon>{cat.label}
          </button>)}
        </nav>}
      </header>

      {saveNotice && <div className="cm-save-notice" role="status">{saveNotice} <button type="button" className="cm-icon-button" onClick={() => setSaveNotice('')} aria-label="Закрыть уведомление"><Icon>close</Icon></button></div>}
      {pickingLocation ? <>
        <div className="cm-crosshair" aria-hidden="true"><Icon>location_on</Icon></div>
        <div className="cm-pick-panel">
          <strong>Укажите место события</strong>
          <span>Переместите карту под метку.</span>
          <div className="cm-actions">
            <button type="button" className="cm-button cm-secondary" onClick={() => { setPickingLocation(false); setView('report'); }}>Отмена</button>
            <button type="button" className="cm-button cm-primary" onClick={confirmLocation}>Выбрать</button>
          </div>
        </div>
      </> : <div className="cm-bottom">
        <button type="button" className="cm-button cm-list-trigger" onClick={() => setView('list')}>
          <Icon>list_alt</Icon>События <span className="cm-count">{eventsLoading ? "…" : eventsError ? "—" : filteredEvents.length}</span>
        </button>
        <button type="button" className="cm-button cm-primary" onClick={startReport}><Icon>add_location_alt</Icon>Сообщить</button>
      </div>}

      <dialog ref={dialogRef} className="cm-dialog" aria-labelledby="cm-dialog-title"
        onCancel={(e) => { e.preventDefault(); setView(null); }}
        onClick={(e) => { if (e.target === e.currentTarget) setView(null); }}>
        <section className="cm-sheet">
          <div className="cm-sheet-header">
            <h2 id="cm-dialog-title">{title}</h2>
            <button type="button" className="cm-icon-button" onClick={() => setView(null)} aria-label="Закрыть"><Icon>close</Icon></button>
          </div>

          {view === 'list' && (eventsLoading ? <p role="status">Загрузка событий…</p> : eventsError ? <div className="cm-empty"><p role="alert">{eventsError}</p><button className="cm-button cm-primary" onClick={() => setRefreshKey(key => key + 1)}>Повторить</button></div> : filteredEvents.length ? <ul className="cm-event-list">
            {filteredEvents.map((item) => <li key={item.id}>
              <button type="button" className="cm-event-row" onClick={() => showEvent(item)}>
                <CategoryIcon category={categoryFor(item.category)} />
                <span className="cm-event-copy">
                  <strong>{item.title}</strong>
                  {item.description && <span>{item.description}</span>}
                  <small>{prettyDate(item.createdAt)}</small>
                </span>
                <Icon>chevron_right</Icon>
              </button>
            </li>)}
          </ul> : <div className="cm-empty">
            <span className="cm-empty-icon"><Icon>location_off</Icon></span>
            <h3>{events.length ? 'Нет событий в этой категории' : 'Пока нет событий'}</h3>
            <p>{events.length ? 'Выберите другой фильтр.' : 'Добавьте событие, если заметили что-то на карте.'}</p>
            <button type="button" className="cm-button cm-primary" onClick={events.length ? () => setCategory('all') : startReport}>{events.length ? 'Все события' : 'Сообщить о событии'}</button>
          </div>)}

          {view === 'sent' && <div className="cm-empty">
            <span className="cm-empty-icon"><Icon>check_circle</Icon></span><h3>На модерации</h3>
            <p>Событие появится на общей карте после проверки. Статус можно посмотреть в личном кабинете.</p>
            <Link className="cm-button cm-primary" to="/account/reports">Мои сообщения</Link>
          </div>}
          {view === 'report' && <form className="cm-report" onSubmit={addEvent}>
            <fieldset>
              <legend>Категория</legend>
              <div className="cm-report-categories">
                {CATEGORIES.map((cat) => <button key={cat.id} type="button" className="cm-chip" aria-pressed={draft.category === cat.id} onClick={() => setDraft((prev) => ({ ...prev, category: cat.id }))}><Icon>{cat.icon}</Icon>{cat.label}</button>)}
              </div>
            </fieldset>
            <label className="cm-field">Название<input value={draft.title} onChange={(e) => setDraft((prev) => ({ ...prev, title: e.target.value }))} placeholder="Что произошло?" maxLength={100} required /></label>
            <label className="cm-field">Описание <textarea value={draft.description} onChange={(e) => setDraft((prev) => ({ ...prev, description: e.target.value }))} placeholder="Дополнительные детали (необязательно)" maxLength={500} rows={3} /></label>
            <button type="button" className="cm-location" onClick={chooseLocation}>
              <Icon>location_on</Icon>
              <span><strong>Место на карте</strong><small>{location ? location.lat.toFixed(5) + ', ' + location.lng.toFixed(5) : 'Не выбрано'}</small></span>
              <Icon>edit</Icon>
            </button>
            <p className="cm-note">После проверки модератором событие появится на общей карте. Не указывайте личные данные других людей.</p>
            <div className="cm-actions">
              <button type="button" className="cm-button cm-secondary" onClick={() => setView(null)}>Отмена</button>
              <button type="submit" className="cm-button cm-primary" disabled={busy || !draft.title.trim() || !location}>{busy ? "Отправляем…" : "Отправить"}</button>
            </div>
          </form>}

          {formError && (view === 'report' || view === 'detail' || view === 'complaint') && <p className="cm-form-error" role="alert">{formError}</p>}
          {view === 'complaint' && activeEvent && <form className="cm-report" onSubmit={submitComplaint}>
            <label className="cm-field">Причина жалобы<textarea value={complaint} onChange={e => setComplaint(e.target.value)} minLength={5} maxLength={500} required rows={3} /></label>
            <div className="cm-actions"><button type="button" className="cm-button cm-secondary" onClick={() => {setFormError(''); setView('detail');}}>Назад</button><button className="cm-button cm-primary" disabled={busy || complaint.trim().length < 5}>Отправить</button></div>
          </form>}
          {view === 'detail' && activeEvent && <div className="cm-detail">
            <div className="cm-detail-title">
              <CategoryIcon category={activeCategory} />
              <div><small style={{ color: activeCategory.color }}>{activeCategory.label}</small><h3>{activeEvent.title}</h3></div>
            </div>
            {activeEvent.description && <p className="cm-description">{activeEvent.description}</p>}
            <div className="cm-meta"><Icon>schedule</Icon><span>{prettyDate(activeEvent.createdAt)}</span></div>
            <div className="cm-meta"><Icon>location_on</Icon><span>{activeEvent.lat.toFixed(5)}, {activeEvent.lng.toFixed(5)}</span></div>
            <div className="cm-detail-tools">
              <button type="button" className="cm-button cm-secondary" disabled={busy || favoriteIds.includes(activeEvent.id)} onClick={addFavorite}><Icon>{favoriteIds.includes(activeEvent.id) ? 'bookmark_added' : 'bookmark_add'}</Icon>{favoriteIds.includes(activeEvent.id) ? 'Сохранено' : 'В избранное'}</button>
              <button type="button" className="cm-button cm-secondary" onClick={() => { if (!user) navigate('/login', { state: { next: '/' } }); else { setComplaint(''); setFormError(''); setView('complaint'); } }}><Icon>flag</Icon>Пожаловаться</button>
            </div>
            <div className="cm-actions">
              <button type="button" className="cm-button cm-secondary" onClick={() => setView('list')}>К списку</button>
              <button type="button" className="cm-button cm-primary" onClick={() => {
                mapRef.current?.flyTo({ center: [activeEvent.lng, activeEvent.lat], zoom: 16 });
                setView(null);
              }}><Icon>map</Icon>На карте</button>
            </div>
          </div>}
        </section>
      </dialog>
    </main>
  );
}
