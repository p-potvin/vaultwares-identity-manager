import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import '../theme/revisited.css';
import '../theme/global.css';

// This shell is always the warm one; the panels it borrows must match.
document.documentElement.dataset.theme = 'light';

const container = document.getElementById('root');
if (container) {
    const root = createRoot(container);
    root.render(<React.StrictMode><App /></React.StrictMode>);
}
