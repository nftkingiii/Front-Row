import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import '@fontsource/bodoni-moda/400.css';
import '@fontsource/bodoni-moda/400-italic.css';
import '@fontsource/pinyon-script/400.css';
import '@fontsource/geist/400.css';
import '@fontsource/geist/500.css';
import './styles.css';
import { Home } from './pages/Home';
import { OpenShow } from './pages/OpenShow';
import { Studio } from './pages/Studio';
import { Board } from './pages/Board';
import { ShowPage } from './pages/ShowPage';
import { Fitting } from './pages/Fitting';
import { NotFound } from './pages/NotFound';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/open" element={<OpenShow />} />
        <Route path="/d/:slug" element={<Studio />} />
        <Route path="/d/:slug/board" element={<Board />} />
        <Route path="/s/:slug" element={<ShowPage />} />
        <Route path="/s/:slug/look/:lookId?" element={<Fitting />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </BrowserRouter>
  </StrictMode>,
);
