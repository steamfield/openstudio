import { createRoot } from 'react-dom/client';
import '@opendata-ai/openchart-core/styles.css';
import './styles/app.css';
import './studio.css';
import { App } from './App';

const root = document.getElementById('root');
if (root) createRoot(root).render(<App />);
