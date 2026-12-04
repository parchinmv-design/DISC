import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { AppProvider } from './context';
import { ErrorBoundary } from './components/ui';
import App from './App';
import './styles.css';
import './editorial.css';
import './settings.css';
import './community.css';
import './chronicles.css';
import './philosophers.css';
import './admin.css';
import './edition.css';
import './appearance-controls.css';
import { AppearanceProvider } from './appearance-context';
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <BrowserRouter>
        <AppProvider>
          <AppearanceProvider>
            <App />
          </AppearanceProvider>
        </AppProvider>
      </BrowserRouter>
    </ErrorBoundary>
  </StrictMode>,
);
