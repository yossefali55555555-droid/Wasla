import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { setupPwa } from './pwa/install.js';
import { installTableLabels } from './utils/tableLabels.js';
import { installAutoUpdate } from './utils/autoUpdate.js';
import './styles/variables.css';
import './styles/global.css';
import './styles/responsive.css';

// eslint-disable-next-line no-undef
document.documentElement.dataset.build = __BUILD_ID__;
setupPwa();
installTableLabels();
installAutoUpdate();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>
);
