import { useEffect } from 'react';

import { samplePdf } from '../pdf/startDocuments';
import {
  acceptanceFormTemplate,
  offerRevisionDiffPair,
  scannedInvoiceOcrTemplate,
} from '../pdf/templates';
import type { HelpCenterTab } from './HelpCenterModal';
import type { VideoTargetAction } from './VideoGuidesTab';

interface RunHelpDemoDeps {
  onOpenSingle: (name: string, bytes: Uint8Array) => Promise<void>;
  onOpenCompareDemo: (
    v1Name: string,
    v1Bytes: Uint8Array,
    v2Name: string,
    v2Bytes: Uint8Array,
  ) => Promise<void>;
  onOpenOcrDemo: (name: string, bytes: Uint8Array) => void;
  onOpenHelp: (tab: HelpCenterTab) => void;
  onError: (message: string) => void;
}

export async function runHelpDemoAction(action: VideoTargetAction, deps: RunHelpDemoDeps) {
  try {
    if (action === 'open-sample') {
      await deps.onOpenSingle('sample.pdf', await samplePdf());
    } else if (action === 'open-form-demo') {
      await deps.onOpenSingle('acceptance-form-2p.pdf', await acceptanceFormTemplate());
    } else if (action === 'open-compare-demo') {
      const pair = await offerRevisionDiffPair();
      await deps.onOpenCompareDemo(pair.v1Name, pair.v1Bytes, pair.v2Name, pair.v2Bytes);
    } else if (action === 'open-ocr-demo') {
      deps.onOpenOcrDemo('scanned-invoice-2p.pdf', await scannedInvoiceOcrTemplate());
    } else {
      deps.onOpenHelp('handbook');
    }
  } catch (err) {
    deps.onError(err instanceof Error ? err.message : String(err));
  }
}

interface HelpDeepLinkOptions {
  onOpenHelp: (tab: HelpCenterTab) => void;
  onRunAction: (action: VideoTargetAction) => void;
}

/**
 * Supports deep links such as `?help=1`, `#videos`, `#handbook`, or `?action=open-ocr-demo`
 * directly on initial mount with zero network activity.
 */
export function useHelpDeepLink({ onOpenHelp, onRunAction }: HelpDeepLinkOptions) {
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const hash = window.location.hash.replace(/^#/, '').toLowerCase();
    const action = params.get('action');
    const helpFlag = params.get('help');

    if (
      action === 'open-sample' ||
      action === 'open-form-demo' ||
      action === 'open-compare-demo' ||
      action === 'open-ocr-demo'
    ) {
      onRunAction(action);
      return;
    }

    if (hash === 'videos' || params.get('tab') === 'videos') {
      onOpenHelp('videos');
    } else if (hash === 'handbook' || hash === 'faq') {
      onOpenHelp('handbook');
    } else if (hash === 'shortcuts') {
      onOpenHelp('shortcuts');
    } else if (helpFlag === '1' || helpFlag === 'true' || hash === 'help' || action === 'open-help') {
      onOpenHelp('quickstart');
    }
    // Run once on initial mount only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
