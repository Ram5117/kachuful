import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { initPwaAndServiceWorker } from './lib/pwa';
import { App } from './App';

initPwaAndServiceWorker();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
