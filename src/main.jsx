import React from 'react';
import { createRoot } from 'react-dom/client';
import CrochetPatternDesigner from './CrochetPatternDesigner.jsx';
import './index.css';

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <CrochetPatternDesigner />
  </React.StrictMode>
);
