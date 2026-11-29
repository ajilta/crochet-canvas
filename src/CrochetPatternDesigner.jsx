import React from 'react';
import { AppErrorBoundary } from './components/AppErrorBoundary.jsx';
import { App } from './components/App.jsx';

/* The exported component: the app wrapped in its crash-recovery screen. */
export default function CrochetPatternDesigner() {
  return (
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  );
}
