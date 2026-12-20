import React, { useEffect, useState } from 'react';
import ReactDOM from 'react-dom';

const API_KEY = '668e6e44-82be-48b5-bf2b-11046826a9c1';

export default function App() {
  const [ymapsModules, setYmapsModules] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    async function initMap() {
      if (!window.ymaps3) {
        await new Promise((resolve, reject) => {
          const script = document.createElement('script');
          const subdomain = ['api-maps', 'yandex', 'ru'].join('.');
          script.src = 'https://' + subdomain + '/v3/?apikey=' + API_KEY + '&lang=ru_RU';
          script.onload = resolve;
          script.onerror = () => reject(new Error('Не удалось загрузить скрипт Яндекс Карт'));
          document.head.appendChild(script);
        });
      }

      await window.ymaps3.ready;
      const ymaps3Reactify = await window.ymaps3.import('@yandex/ymaps3-reactify');
      const reactify = ymaps3Reactify.reactify.bindTo(React, ReactDOM);
      const { YMap, YMapDefaultSchemeLayer, YMapDefaultFeaturesLayer, YMapMarker } = reactify.module(window.ymaps3);

      setYmapsModules({ YMap, YMapDefaultSchemeLayer, YMapDefaultFeaturesLayer, YMapMarker });
    }

    initMap().catch((err) => {
      console.error('Ошибка Яндекс Карт:', err);
      setError(err.message);
    });
  }, []);

  if (error) {
    return <div style={{ padding: '20px', color: 'red' }}>Ошибка: {error}</div>;
  }

  if (!ymapsModules) {
    return <div style={{ padding: '20px' }}>Загрузка карты Москвы...</div>;
  }

  const { YMap, YMapDefaultSchemeLayer, YMapDefaultFeaturesLayer, YMapMarker } = ymapsModules;
  const moscowCoords = [37.622093, 55.753994]; // [долгота, широта] — центр Москвы

  return (
    <div style={{ width: '100vw', height: '100vh', margin: 0, padding: 0 }}>
      <YMap location={{ center: moscowCoords, zoom: 11 }}>
        <YMapDefaultSchemeLayer />
        <YMapDefaultFeaturesLayer />
        <YMapMarker coordinates={moscowCoords}>
          <div
            style={{
              width: '18px',
              height: '18px',
              backgroundColor: '#ff3333',
              borderRadius: '50%',
              border: '3px solid white',
              boxShadow: '0 2px 6px rgba(0,0,0,0.4)',
              transform: 'translate(-50%, -50%)',
            }}
          />
        </YMapMarker>
      </YMap>
    </div>
  );
}
