import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import '@fontsource-variable/ibm-plex-sans';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import './styles/theme.css';
import './styles/workbench/shell.css';
import './styles/workbench/status.css';
import './styles/workbench/toolbar.css';
import './styles/workbench/rail.css';
import './styles/workbench/canvas.css';
import './styles/workbench/inspector.css';
import './styles/workbench/keepswitch.css';
import './styles/workbench/dialog.css';
import './styles/workbench/narrow.css';
import './styles/workbench/signature-pad.css';
import './styles/workbench/stage.css';
import './styles/workbench/textdiff.css';
import './styles/workbench/print.css';
import './styles/panels/form.css';
import './styles/panels/formcheck.css';
import './styles/panels/bates.css';
import './styles/panels/outline.css';
import './styles/panels/watermark.css';
import './styles/panels/metadata.css';
import './styles/panels/signatures.css';
import './styles/panels/helpCenter.css';

import { App } from './App';
import { BUILD_LABEL } from './core/buildInfo';
import { ErrorBoundary } from './ui/ErrorBoundary';

console.info(`[OpenPDF Studio] ver=${BUILD_LABEL}`);

const container = document.getElementById('root');
if (!container) throw new Error('The root container is missing from the page.');

// The last net stands under everything, for a throw above the workbench.
createRoot(container).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
