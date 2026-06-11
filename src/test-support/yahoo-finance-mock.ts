import { mock } from 'bun:test';

// Shared Yahoo Finance mock, registered via bunfig.toml `[test].preload`.
//
// yahoo.ts constructs a `new YahooFinance(...)` client at module-eval time, and
// other test files (e.g. agent-runner.test.ts) transitively import yahoo.ts
// before yahoo.test.ts runs. Registering the module mock here — in a preload
// that executes before ANY test file is imported — guarantees the stub is in
// place no matter which file loads yahoo.ts first.
//
// yahoo.test.ts imports these handles to configure per-test behavior and reset
// them between tests.
export const mockQuote = mock(async () => ({}));
export const mockOptions = mock(async () => ({ calls: [], puts: [] }));
export const mockQuoteSummary = mock(async () => ({}));
export const mockHistorical = mock(async () => []);

mock.module('yahoo-finance2', () => ({
  default: class {
    quote = mockQuote;
    options = mockOptions;
    quoteSummary = mockQuoteSummary;
    historical = mockHistorical;
  },
}));
