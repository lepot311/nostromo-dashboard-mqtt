import * as React from 'react';
import * as ReactDOM from 'react-dom';
import * as ReactDOMClient from 'react-dom/client';
import * as jsxRuntime from 'react/jsx-runtime';
import { App } from './App';
import './theme/retro.css';

// Component libraries are compiled separately and loaded at runtime. They import React from these
// shared instances instead of bundling their own copy (see server/src/libraries.ts).
(globalThis as Record<string, unknown>).__DASH_REACT__ = { React, ReactDOM, ReactDOMClient, jsxRuntime };

ReactDOMClient.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
