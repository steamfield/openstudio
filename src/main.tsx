import { createRoot } from 'react-dom/client';
import '@opendata-ai/openchart-core/styles.css';
import './styles/app.css';
import { App } from './app/App';

const root = document.getElementById('root');
if (root) createRoot(root).render(<App />);
