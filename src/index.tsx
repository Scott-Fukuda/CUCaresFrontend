import React from 'react';
import ReactDOM from 'react-dom/client';
// Compiled at build time. This used to be a <script src="cdn.tailwindcss.com">
// in index.html, which blocked the first paint to download a compiler and then
// generate the stylesheet in the browser on every single load.
import './tailwind.css';
import App from './App';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { captureEntryPath } from './utils/authRedirect';

// Before React mounts and the router starts redirecting: a visitor who opened
// /opportunity/583 while signed out is sent to sign in, and comes back here.
captureEntryPath();

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Could not find root element to mount to');
}

// Launch-day tuning: if the backend is struggling, the default 3 retries per
// query from every client multiplies load exactly when it is weakest. One retry
// still rides out a blip; staleTime keeps a tab switch from refetching the world.
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 5000),
      staleTime: 60_000,
      refetchOnWindowFocus: false,
    },
    mutations: {
      retry: 0,
    },
  },
});

const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <App />
    </QueryClientProvider>
  </React.StrictMode>
);
