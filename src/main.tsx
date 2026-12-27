import '@fontsource-variable/instrument-sans'; import '@fontsource-variable/jetbrains-mono'; import '@fontsource/pixelify-sans/500.css';
import './styles.css';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { readHash } from './core/store';
addEventListener('hashchange', readHash);
readHash();
createRoot(document.getElementById('root')!).render(<App />);
