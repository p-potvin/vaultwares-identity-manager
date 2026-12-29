import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import '../theme/revisited.css';
import '../theme/global.css';
import { applyRememberedTheme } from '../ui/bridge';

applyRememberedTheme();

const container = document.getElementById('root');
if (container) {
    const root = createRoot(container);
    root.render(<React.StrictMode><App /></React.StrictMode>);
}
