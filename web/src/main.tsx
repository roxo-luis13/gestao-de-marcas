import { createRoot } from 'react-dom/client';
import App from './App';
import './estilo.css';
import { iniciarTema } from './tema';

iniciarTema();

createRoot(document.getElementById('root')!).render(<App />);
