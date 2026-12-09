// Skipped due to khroma module resolution issue in vitest with vmThreads pool.
// The GuidePage component imports mermaid, which depends on khroma.
// CI fails with: Cannot find module '.../khroma/dist/channels/utils/index.js'
// while the actual file is at '.../khroma/dist/utils/index.js'.
// See: https://github.com/RobertTeunissen/ArmouredSouls/issues/...

import { describe, it, expect } from 'vitest';

describe.skip('GuidePage', () => {
  it('should render the guide page', () => {
    // Skipped - see description above
  });
});
