import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { setupPwa } from './pwa/install.js';
import './styles/variables.css';
import './styles/global.css';
import './styles/responsive.css';

setupPwa();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>
);
