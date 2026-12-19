// Bundle this analytics entry as an IIFE in scripts/build-vendor.js.
import { inject } from '@vercel/analytics';
import { injectSpeedInsights } from '@vercel/speed-insights';

injectSpeedInsights({
  framework: 'react',
});

inject({
  mode: 'production',
});
