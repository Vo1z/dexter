import { describe, test, expect, beforeEach } from 'bun:test';

// The yahoo-finance2 module mock is registered globally via bunfig.toml
// `[test].preload` (src/test-support/yahoo-finance-mock.ts) so it is in place
// regardless of which test file loads yahoo.ts first. We import the mock
// handles here to configure and reset them per-test.
import {
  mockQuote,
  mockOptions,
  mockQuoteSummary,
  mockHistorical,
} from '../../test-support/yahoo-finance-mock.js';

import {
  getPriceYahoo,
  getOptionsChainYahoo,
  getAnalystRecommendationsYahoo,
  getDividendHistoryYahoo,
  getCompanyProfileYahoo,
  getIncomeStatementYahoo,
  getBalanceSheetYahoo,
  getCashFlowYahoo,
} from './yahoo.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function parseOutput(raw: string): { data: unknown; sourceUrls?: string[] } {
  return JSON.parse(raw);
}

beforeEach(() => {
  mockQuote.mockReset();
  mockOptions.mockReset();
  mockQuoteSummary.mockReset();
  mockHistorical.mockReset();
});

// ---------------------------------------------------------------------------
// get_price_yahoo
// ---------------------------------------------------------------------------

describe('get_price_yahoo', () => {
  test('happy path — returns curated snapshot for a European ticker', async () => {
    mockQuote.mockResolvedValueOnce({
      symbol: 'VOW.DE',
      longName: 'Volkswagen AG',
      currency: 'EUR',
      fullExchangeName: 'XETRA',
      marketState: 'REGULAR',
      regularMarketPrice: 95.5,
      regularMarketOpen: 94.2,
      regularMarketDayHigh: 96.1,
      regularMarketDayLow: 93.8,
      regularMarketPreviousClose: 94.0,
      regularMarketChange: 1.5,
      regularMarketChangePercent: 1.6,
      regularMarketVolume: 1234567,
      marketCap: 56000000000,
      fiftyTwoWeekHigh: 130.0,
      fiftyTwoWeekLow: 84.0,
    } as never);

    const raw = await getPriceYahoo.invoke({ ticker: 'vow.de' });
    const out = parseOutput(raw);
    const data = out.data as Record<string, unknown>;

    expect(data.symbol).toBe('VOW.DE');
    expect(data.currency).toBe('EUR');
    expect(data.exchange).toBe('XETRA');
    expect(data.regularMarketPrice).toBe(95.5);
    expect((out.sourceUrls as string[])[0]).toContain('VOW.DE');
  });

  test('uppercases the ticker before querying', async () => {
    mockQuote.mockResolvedValueOnce({ symbol: 'BP.L' } as never);
    await getPriceYahoo.invoke({ ticker: 'bp.l' });

    const callArgs = mockQuote.mock.calls[0] as unknown[];
    expect(callArgs[0]).toBe('BP.L');
  });

  test('falls back to shortName and exchange when long fields are missing', async () => {
    mockQuote.mockResolvedValueOnce({
      symbol: 'AAPL',
      shortName: 'Apple Inc.',
      exchange: 'NMS',
      regularMarketPrice: 200,
    } as never);

    const raw = await getPriceYahoo.invoke({ ticker: 'AAPL' });
    const data = parseOutput(raw).data as Record<string, unknown>;

    expect(data.name).toBe('Apple Inc.');
    expect(data.exchange).toBe('NMS');
  });

  test('error path — returns error in data', async () => {
    mockQuote.mockRejectedValueOnce(new Error('quote failed') as never);

    const raw = await getPriceYahoo.invoke({ ticker: 'AAPL' });
    const out = parseOutput(raw);

    expect((out.data as { error: string }).error).toBe('quote failed');
  });
});

// ---------------------------------------------------------------------------
// get_options_chain_yahoo
// ---------------------------------------------------------------------------

describe('get_options_chain_yahoo', () => {
  test('happy path — returns calls and puts', async () => {
    const fakeResult = {
      calls: [{ strike: 150, bid: 1.5, ask: 1.6, impliedVolatility: 0.25, openInterest: 1000, volume: 500 }],
      puts: [{ strike: 140, bid: 0.8, ask: 0.9, impliedVolatility: 0.3, openInterest: 800, volume: 300 }],
    };
    mockOptions.mockResolvedValueOnce(fakeResult as never);

    const raw = await getOptionsChainYahoo.invoke({ ticker: 'aapl' });
    const out = parseOutput(raw);

    expect(out.data).toEqual(fakeResult);
    expect((out.sourceUrls as string[])[0]).toContain('AAPL');
  });

  test('passes expiration date when provided', async () => {
    mockOptions.mockResolvedValueOnce({ calls: [], puts: [] } as never);
    await getOptionsChainYahoo.invoke({ ticker: 'AAPL', expirationDate: '2025-01-17' });

    const callArgs = mockOptions.mock.calls[0] as unknown[];
    expect(callArgs[1]).toEqual({ date: new Date('2025-01-17') });
  });

  test('omits date option when expirationDate is not provided', async () => {
    mockOptions.mockResolvedValueOnce({ calls: [], puts: [] } as never);
    await getOptionsChainYahoo.invoke({ ticker: 'AAPL' });

    const callArgs = mockOptions.mock.calls[0] as unknown[];
    expect(callArgs[1]).toEqual({});
  });

  test('error path — returns error in data', async () => {
    mockOptions.mockRejectedValueOnce(new Error('network error') as never);

    const raw = await getOptionsChainYahoo.invoke({ ticker: 'AAPL' });
    const out = parseOutput(raw);

    expect((out.data as { error: string }).error).toBe('network error');
  });
});

// ---------------------------------------------------------------------------
// get_analyst_recommendations_yahoo
// ---------------------------------------------------------------------------

describe('get_analyst_recommendations_yahoo', () => {
  test('happy path — returns trend and price targets', async () => {
    mockQuoteSummary.mockResolvedValueOnce({
      recommendationTrend: { trend: [{ period: '0m', strongBuy: 10, buy: 15, hold: 8, sell: 2, strongSell: 0 }] },
      financialData: { targetMeanPrice: 220, targetLowPrice: 180, targetHighPrice: 260, numberOfAnalystOpinions: 35, recommendationKey: 'buy' },
    } as never);

    const raw = await getAnalystRecommendationsYahoo.invoke({ ticker: 'AAPL' });
    const out = parseOutput(raw);
    const data = out.data as Record<string, unknown>;

    expect(data.targetMeanPrice).toBe(220);
    expect(data.recommendationKey).toBe('buy');
    expect((out.sourceUrls as string[])[0]).toContain('analysis');
  });

  test('error path — returns error in data', async () => {
    mockQuoteSummary.mockRejectedValueOnce(new Error('quota exceeded') as never);

    const raw = await getAnalystRecommendationsYahoo.invoke({ ticker: 'AAPL' });
    const out = parseOutput(raw);

    expect((out.data as { error: string }).error).toBe('quota exceeded');
  });
});

// ---------------------------------------------------------------------------
// get_dividend_history_yahoo
// ---------------------------------------------------------------------------

describe('get_dividend_history_yahoo', () => {
  test('happy path — returns dividend array', async () => {
    const fakeDividends = [
      { date: new Date('2024-02-09'), amount: 0.24 },
      { date: new Date('2023-11-10'), amount: 0.24 },
    ];
    mockHistorical.mockResolvedValueOnce(fakeDividends as never);

    const raw = await getDividendHistoryYahoo.invoke({ ticker: 'AAPL' });
    const out = parseOutput(raw);

    expect(Array.isArray(out.data)).toBe(true);
    expect((out.sourceUrls as string[])[0]).toContain('history');
  });

  test('defaults startDate to 1970-01-01 when omitted', async () => {
    mockHistorical.mockResolvedValueOnce([] as never);
    await getDividendHistoryYahoo.invoke({ ticker: 'AAPL' });

    const callArgs = mockHistorical.mock.calls[0] as unknown[];
    expect((callArgs[1] as { period1: string }).period1).toBe('1970-01-01');
  });

  test('uses provided startDate and endDate', async () => {
    mockHistorical.mockResolvedValueOnce([] as never);
    await getDividendHistoryYahoo.invoke({ ticker: 'AAPL', startDate: '2020-01-01', endDate: '2024-12-31' });

    const callArgs = mockHistorical.mock.calls[0] as unknown[];
    const opts = callArgs[1] as { period1: string; period2: string };
    expect(opts.period1).toBe('2020-01-01');
    expect(opts.period2).toBe('2024-12-31');
  });

  test('error path — returns error in data', async () => {
    mockHistorical.mockRejectedValueOnce(new Error('not found') as never);

    const raw = await getDividendHistoryYahoo.invoke({ ticker: 'AAPL' });
    const out = parseOutput(raw);

    expect((out.data as { error: string }).error).toBe('not found');
  });
});

// ---------------------------------------------------------------------------
// get_company_profile_yahoo
// ---------------------------------------------------------------------------

describe('get_company_profile_yahoo', () => {
  test('happy path — returns assetProfile fields', async () => {
    mockQuoteSummary.mockResolvedValueOnce({
      assetProfile: {
        longBusinessSummary: 'Apple Inc. designs and sells electronics.',
        fullTimeEmployees: 161000,
        website: 'https://www.apple.com',
        companyOfficers: [{ name: 'Tim Cook', title: 'CEO' }],
      },
    } as never);

    const raw = await getCompanyProfileYahoo.invoke({ ticker: 'AAPL' });
    const out = parseOutput(raw);
    const data = out.data as Record<string, unknown>;

    expect(data.fullTimeEmployees).toBe(161000);
    expect(data.website).toBe('https://www.apple.com');
    expect((out.sourceUrls as string[])[0]).toContain('profile');
  });

  test('returns empty object when assetProfile is missing', async () => {
    mockQuoteSummary.mockResolvedValueOnce({} as never);

    const raw = await getCompanyProfileYahoo.invoke({ ticker: 'AAPL' });
    const out = parseOutput(raw);

    expect(out.data).toEqual({});
  });

  test('error path — returns error in data', async () => {
    mockQuoteSummary.mockRejectedValueOnce(new Error('unavailable') as never);

    const raw = await getCompanyProfileYahoo.invoke({ ticker: 'AAPL' });
    const out = parseOutput(raw);

    expect((out.data as { error: string }).error).toBe('unavailable');
  });
});

// ---------------------------------------------------------------------------
// get_income_statement_yahoo
// ---------------------------------------------------------------------------

describe('get_income_statement_yahoo', () => {
  test('requests annual module by default', async () => {
    mockQuoteSummary.mockResolvedValueOnce({
      incomeStatementHistory: { incomeStatementHistory: [{ totalRevenue: 394000000000 }] },
    } as never);

    const raw = await getIncomeStatementYahoo.invoke({ ticker: 'AAPL' });
    const callArgs = mockQuoteSummary.mock.calls[0] as unknown[];
    const modules = (callArgs[1] as { modules: string[] }).modules;

    expect(modules).toContain('incomeStatementHistory');
    expect(modules).not.toContain('incomeStatementHistoryQuarterly');

    const out = parseOutput(raw);
    expect(Array.isArray(out.data)).toBe(true);
  });

  test('requests quarterly module when period is quarterly', async () => {
    mockQuoteSummary.mockResolvedValueOnce({
      incomeStatementHistoryQuarterly: { incomeStatementHistory: [{ totalRevenue: 100000000000 }] },
    } as never);

    await getIncomeStatementYahoo.invoke({ ticker: 'AAPL', period: 'quarterly' });
    const callArgs = mockQuoteSummary.mock.calls[0] as unknown[];
    const modules = (callArgs[1] as { modules: string[] }).modules;

    expect(modules).toContain('incomeStatementHistoryQuarterly');
  });

  test('error path — returns error in data', async () => {
    mockQuoteSummary.mockRejectedValueOnce(new Error('rate limited') as never);

    const raw = await getIncomeStatementYahoo.invoke({ ticker: 'AAPL' });
    const out = parseOutput(raw);

    expect((out.data as { error: string }).error).toBe('rate limited');
  });
});

// ---------------------------------------------------------------------------
// get_balance_sheet_yahoo
// ---------------------------------------------------------------------------

describe('get_balance_sheet_yahoo', () => {
  test('requests annual module by default', async () => {
    mockQuoteSummary.mockResolvedValueOnce({
      balanceSheetHistory: { balanceSheetStatements: [{ totalAssets: 350000000000 }] },
    } as never);

    await getBalanceSheetYahoo.invoke({ ticker: 'AAPL' });
    const callArgs = mockQuoteSummary.mock.calls[0] as unknown[];
    const modules = (callArgs[1] as { modules: string[] }).modules;

    expect(modules).toContain('balanceSheetHistory');
    expect(modules).not.toContain('balanceSheetHistoryQuarterly');
  });

  test('requests quarterly module when period is quarterly', async () => {
    mockQuoteSummary.mockResolvedValueOnce({
      balanceSheetHistoryQuarterly: { balanceSheetStatements: [] },
    } as never);

    await getBalanceSheetYahoo.invoke({ ticker: 'AAPL', period: 'quarterly' });
    const callArgs = mockQuoteSummary.mock.calls[0] as unknown[];
    const modules = (callArgs[1] as { modules: string[] }).modules;

    expect(modules).toContain('balanceSheetHistoryQuarterly');
  });

  test('error path — returns error in data', async () => {
    mockQuoteSummary.mockRejectedValueOnce(new Error('timeout') as never);

    const raw = await getBalanceSheetYahoo.invoke({ ticker: 'AAPL' });
    const out = parseOutput(raw);

    expect((out.data as { error: string }).error).toBe('timeout');
  });
});

// ---------------------------------------------------------------------------
// get_cash_flow_yahoo
// ---------------------------------------------------------------------------

describe('get_cash_flow_yahoo', () => {
  test('requests annual module by default', async () => {
    mockQuoteSummary.mockResolvedValueOnce({
      cashflowStatementHistory: { cashflowStatements: [{ totalCashFromOperatingActivities: 110000000000 }] },
    } as never);

    await getCashFlowYahoo.invoke({ ticker: 'AAPL' });
    const callArgs = mockQuoteSummary.mock.calls[0] as unknown[];
    const modules = (callArgs[1] as { modules: string[] }).modules;

    expect(modules).toContain('cashflowStatementHistory');
    expect(modules).not.toContain('cashflowStatementHistoryQuarterly');
  });

  test('requests quarterly module when period is quarterly', async () => {
    mockQuoteSummary.mockResolvedValueOnce({
      cashflowStatementHistoryQuarterly: { cashflowStatements: [] },
    } as never);

    await getCashFlowYahoo.invoke({ ticker: 'AAPL', period: 'quarterly' });
    const callArgs = mockQuoteSummary.mock.calls[0] as unknown[];
    const modules = (callArgs[1] as { modules: string[] }).modules;

    expect(modules).toContain('cashflowStatementHistoryQuarterly');
  });

  test('error path — returns error in data', async () => {
    mockQuoteSummary.mockRejectedValueOnce(new Error('connection refused') as never);

    const raw = await getCashFlowYahoo.invoke({ ticker: 'AAPL' });
    const out = parseOutput(raw);

    expect((out.data as { error: string }).error).toBe('connection refused');
  });
});
