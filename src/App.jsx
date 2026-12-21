import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Map, Marker, NavigationControl } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import 'material-symbols/outlined.css';
import './App.css';

const CATEGORIES = [
  { id: 'dtp', label: 'ДТП', icon: 'car_crash', color: '#b42335', surface: '#fff0f1' },
  { id: 'repair', label: 'Ремонт', icon: 'construction', color: '#925500', surface: '#fff3de' },
  { id: 'party', label: 'Мероприятия', icon: 'celebration', color: '#6350b5', surface: '#f1edff' },
];

const START_CENTER = [37.7318, 55.7088];
const STORAGE_KEY = 'city-map:user-events:v1';
const categoryFor = (id) => CATEGORIES.find((item) => item.id === id);

function readEvents() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(saved) ? saved.filter((item) =>
      item && typeof item.id === 'string' && categoryFor(item.category) &&
      typeof item.title === 'string' && typeof item.description === 'string' &&
      Number.isFinite(item.lng) && Math.abs(item.lng) <= 180 &&
      Number.isFinite(item.lat) && Math.abs(item.lat) <= 85 &&
      Number.isFinite(Date.parse(item.createdAt))
    ) : [];
  } catch {
    return [];
  }
}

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

export default function App() {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const resultMarkerRef = useRef(null);
  const searchAbortRef = useRef(null);
  const dialogRef = useRef(null);

  // Никаких тестовых событий. Только записи, созданные самим пользователем.
  const [events, setEvents] = useState(readEvents);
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
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(events));
      setSaveNotice('');
    } catch {
      setSaveNotice('Хранилище недоступно: события сохраняются только до перезагрузки.');
    }
  }, [events]);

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
    if (!mapRef.current) return;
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

  function addEvent(e) {
    e.preventDefault();
    if (!location || !draft.title.trim()) return;
    const item = {
      id: globalThis.crypto?.randomUUID?.() || String(Date.now()) + '-' + Math.random().toString(36).slice(2),
      category: draft.category,
      title: draft.title.trim(),
      description: draft.description.trim(),
      ...location,
      createdAt: new Date().toISOString(),
    };
    setEvents((prev) => [item, ...prev]);
    setCategory('all');
    setDraft({ category: 'dtp', title: '', description: '' });
    setLocation(null);
    setActiveId(item.id);
    setView('detail');
  }

  function showEvent(item) {
    setActiveId(item.id);
    setView('detail');
    mapRef.current?.flyTo({ center: [item.lng, item.lat], zoom: 15 });
  }

  const title = view === 'list' ? 'События на карте' : view === 'report' ? 'Новое событие' : 'Информация о событии';

  return (
    <main className={pickingLocation ? "city-map cm-picking" : "city-map"}>
      <div ref={containerRef} className="cm-map" aria-label="Карта города" />
      {mapNotice && <div className="cm-map-notice" role="status">{mapNotice}</div>}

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

      {saveNotice && <div className="cm-save-notice" role="status">{saveNotice}</div>}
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
          <Icon>list_alt</Icon>События <span className="cm-count">{filteredEvents.length}</span>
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

          {view === 'list' && (filteredEvents.length ? <ul className="cm-event-list">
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
            <p className="cm-note">Событие сохранится в этом браузере. Общая публикация пока не подключена.</p>
            <div className="cm-actions">
              <button type="button" className="cm-button cm-secondary" onClick={() => setView(null)}>Отмена</button>
              <button type="submit" className="cm-button cm-primary" disabled={!draft.title.trim() || !location}>Сохранить</button>
            </div>
          </form>}

          {view === 'detail' && activeEvent && <div className="cm-detail">
            <div className="cm-detail-title">
              <CategoryIcon category={activeCategory} />
              <div><small style={{ color: activeCategory.color }}>{activeCategory.label}</small><h3>{activeEvent.title}</h3></div>
            </div>
            {activeEvent.description && <p className="cm-description">{activeEvent.description}</p>}
            <div className="cm-meta"><Icon>schedule</Icon><span>{prettyDate(activeEvent.createdAt)}</span></div>
            <div className="cm-meta"><Icon>location_on</Icon><span>{activeEvent.lat.toFixed(5)}, {activeEvent.lng.toFixed(5)}</span></div>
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

