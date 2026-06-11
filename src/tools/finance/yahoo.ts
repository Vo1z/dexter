import { DynamicStructuredTool } from '@langchain/core/tools';
import { z } from 'zod';
import YahooFinance from 'yahoo-finance2';
// suppressNotices: silence the library's one-time survey notice so it never leaks into CLI output.
const yahooFinance = new YahooFinance({ suppressNotices: ['yahooSurvey'] });
import type { QuoteSummaryResult } from 'yahoo-finance2/modules/quoteSummary-iface';
import { formatToolResult } from '../types.js';

// yahoo-finance2's quoteSummary overload with validateResult:false returns Promise<unknown>.
// We cast the result to QuoteSummaryResult — the shape is guaranteed by the module names passed.
function asQSR(raw: unknown): QuoteSummaryResult {
  return raw as QuoteSummaryResult;
}

// ---------------------------------------------------------------------------
// get_price_yahoo
// ---------------------------------------------------------------------------

const PriceInputSchema = z.object({
  ticker: z
    .string()
    .describe(
      "The stock ticker symbol. Use Yahoo Finance suffixes for non-US listings, e.g. 'AAPL' (US), 'BP.L' (London), 'VOW.DE' (Frankfurt/XETRA), 'AIR.PA' (Euronext Paris), 'ASML.AS' (Amsterdam), 'NESN.SW' (Switzerland).",
    ),
});

export const getPriceYahoo = new DynamicStructuredTool({
  name: 'get_price_yahoo',
  description:
    "Fetches a current price snapshot for a stock via Yahoo Finance, including price, day open/high/low, previous close, change, volume, market cap, 52-week high/low, currency, and exchange. Works for global listings (US, European, and other exchanges) using Yahoo ticker suffixes (e.g. 'BP.L', 'VOW.DE', 'AIR.PA'). Prefer this over get_stock_price for non-US (e.g. European) equities. Quotes may be delayed ~15 minutes.",
  schema: PriceInputSchema,
  func: async (input) => {
    const ticker = input.ticker.trim().toUpperCase();
    const url = `https://finance.yahoo.com/quote/${ticker}/`;
    try {
      const q = (await yahooFinance.quote(ticker)) as unknown as Record<string, unknown>;
      const data = {
        symbol: q.symbol,
        name: q.longName ?? q.shortName,
        currency: q.currency,
        exchange: q.fullExchangeName ?? q.exchange,
        marketState: q.marketState,
        regularMarketPrice: q.regularMarketPrice,
        regularMarketOpen: q.regularMarketOpen,
        regularMarketDayHigh: q.regularMarketDayHigh,
        regularMarketDayLow: q.regularMarketDayLow,
        regularMarketPreviousClose: q.regularMarketPreviousClose,
        regularMarketChange: q.regularMarketChange,
        regularMarketChangePercent: q.regularMarketChangePercent,
        regularMarketVolume: q.regularMarketVolume,
        marketCap: q.marketCap,
        fiftyTwoWeekHigh: q.fiftyTwoWeekHigh,
        fiftyTwoWeekLow: q.fiftyTwoWeekLow,
      };
      return formatToolResult(data, [url]);
    } catch (err) {
      return formatToolResult({ error: (err as Error).message });
    }
  },
});

// ---------------------------------------------------------------------------
// get_options_chain_yahoo
// ---------------------------------------------------------------------------

const OptionsChainInputSchema = z.object({
  ticker: z.string().describe("The stock ticker symbol, e.g. 'AAPL'."),
  expirationDate: z
    .string()
    .optional()
    .describe('Expiration date filter (YYYY-MM-DD). Omit to use the nearest available expiry.'),
});

export const getOptionsChainYahoo = new DynamicStructuredTool({
  name: 'get_options_chain_yahoo',
  description:
    'Fetches options contracts (calls and puts) for a ticker via Yahoo Finance, including strikes, bid/ask, implied volatility, open interest, and volume. Optionally filter by expiration date (YYYY-MM-DD); defaults to the nearest expiry.',
  schema: OptionsChainInputSchema,
  func: async (input) => {
    const ticker = input.ticker.trim().toUpperCase();
    const url = `https://finance.yahoo.com/quote/${ticker}/options/`;
    try {
      const queryOptions = input.expirationDate ? { date: new Date(input.expirationDate) } : {};
      const result = await yahooFinance.options(ticker, queryOptions);
      return formatToolResult(result, [url]);
    } catch (err) {
      return formatToolResult({ error: (err as Error).message });
    }
  },
});

// ---------------------------------------------------------------------------
// get_analyst_recommendations_yahoo
// ---------------------------------------------------------------------------

const AnalystRecommendationsInputSchema = z.object({
  ticker: z.string().describe("The stock ticker symbol, e.g. 'AAPL'."),
});

export const getAnalystRecommendationsYahoo = new DynamicStructuredTool({
  name: 'get_analyst_recommendations_yahoo',
  description:
    "Returns analyst consensus rating, price targets (mean/low/high), number of analysts, and the buy/hold/sell breakdown (strongBuy, buy, hold, sell, strongSell counts) for a ticker via Yahoo Finance.",
  schema: AnalystRecommendationsInputSchema,
  func: async (input) => {
    const ticker = input.ticker.trim().toUpperCase();
    const url = `https://finance.yahoo.com/quote/${ticker}/analysis/`;
    try {
      const result = asQSR(await yahooFinance.quoteSummary(
        ticker,
        { modules: ['recommendationTrend', 'financialData'] as const },
        { validateResult: false },
      ));
      const data = {
        recommendationTrend: result.recommendationTrend,
        targetMeanPrice: result.financialData?.targetMeanPrice,
        targetLowPrice: result.financialData?.targetLowPrice,
        targetHighPrice: result.financialData?.targetHighPrice,
        numberOfAnalystOpinions: result.financialData?.numberOfAnalystOpinions,
        recommendationKey: result.financialData?.recommendationKey,
      };
      return formatToolResult(data, [url]);
    } catch (err) {
      return formatToolResult({ error: (err as Error).message });
    }
  },
});

// ---------------------------------------------------------------------------
// get_dividend_history_yahoo
// ---------------------------------------------------------------------------

const DividendHistoryInputSchema = z.object({
  ticker: z.string().describe("The stock ticker symbol, e.g. 'AAPL'."),
  startDate: z
    .string()
    .optional()
    .describe('Start date for dividend history (YYYY-MM-DD). Defaults to 1970-01-01.'),
  endDate: z
    .string()
    .optional()
    .describe('End date for dividend history (YYYY-MM-DD). Defaults to today.'),
});

export const getDividendHistoryYahoo = new DynamicStructuredTool({
  name: 'get_dividend_history_yahoo',
  description:
    'Returns historical dividend payments for a ticker via Yahoo Finance, with optional start/end date filtering (YYYY-MM-DD). Each record includes the ex-dividend date and payment amount.',
  schema: DividendHistoryInputSchema,
  func: async (input) => {
    const ticker = input.ticker.trim().toUpperCase();
    const url = `https://finance.yahoo.com/quote/${ticker}/history/`;
    try {
      const result = await yahooFinance.historical(ticker, {
        period1: input.startDate ?? '1970-01-01',
        period2: input.endDate ?? new Date().toISOString().slice(0, 10),
        events: 'dividends',
      });
      return formatToolResult(result, [url]);
    } catch (err) {
      return formatToolResult({ error: (err as Error).message });
    }
  },
});

// ---------------------------------------------------------------------------
// get_company_profile_yahoo
// ---------------------------------------------------------------------------

const CompanyProfileInputSchema = z.object({
  ticker: z.string().describe("The stock ticker symbol, e.g. 'AAPL'."),
});

export const getCompanyProfileYahoo = new DynamicStructuredTool({
  name: 'get_company_profile_yahoo',
  description:
    'Returns company metadata via Yahoo Finance: long business description, full-time employee count, website, and key executives (company officers).',
  schema: CompanyProfileInputSchema,
  func: async (input) => {
    const ticker = input.ticker.trim().toUpperCase();
    const url = `https://finance.yahoo.com/quote/${ticker}/profile/`;
    try {
      const result = asQSR(await yahooFinance.quoteSummary(
        ticker,
        { modules: ['assetProfile'] as const },
        { validateResult: false },
      ));
      return formatToolResult(result.assetProfile ?? {}, [url]);
    } catch (err) {
      return formatToolResult({ error: (err as Error).message });
    }
  },
});

// ---------------------------------------------------------------------------
// get_income_statement_yahoo
// ---------------------------------------------------------------------------

const IncomeStatementInputSchema = z.object({
  ticker: z.string().describe("The stock ticker symbol, e.g. 'AAPL'."),
  period: z
    .enum(['annual', 'quarterly'])
    .default('annual')
    .describe("Reporting period: 'annual' (default) or 'quarterly'."),
});

export const getIncomeStatementYahoo = new DynamicStructuredTool({
  name: 'get_income_statement_yahoo',
  description:
    'Returns annual or quarterly income statement data for a ticker via Yahoo Finance (revenue, gross profit, net income, EBITDA, EPS, etc.). Supports annual and quarterly periods.',
  schema: IncomeStatementInputSchema,
  func: async (input) => {
    const ticker = input.ticker.trim().toUpperCase();
    const url = `https://finance.yahoo.com/quote/${ticker}/financials/`;
    try {
      if (input.period === 'quarterly') {
        const result = asQSR(await yahooFinance.quoteSummary(
          ticker,
          { modules: ['incomeStatementHistoryQuarterly'] as const },
          { validateResult: false },
        ));
        return formatToolResult(result.incomeStatementHistoryQuarterly?.incomeStatementHistory ?? [], [url]);
      } else {
        const result = asQSR(await yahooFinance.quoteSummary(
          ticker,
          { modules: ['incomeStatementHistory'] as const },
          { validateResult: false },
        ));
        return formatToolResult(result.incomeStatementHistory?.incomeStatementHistory ?? [], [url]);
      }
    } catch (err) {
      return formatToolResult({ error: (err as Error).message });
    }
  },
});

// ---------------------------------------------------------------------------
// get_balance_sheet_yahoo
// ---------------------------------------------------------------------------

const BalanceSheetInputSchema = z.object({
  ticker: z.string().describe("The stock ticker symbol, e.g. 'AAPL'."),
  period: z
    .enum(['annual', 'quarterly'])
    .default('annual')
    .describe("Reporting period: 'annual' (default) or 'quarterly'."),
});

export const getBalanceSheetYahoo = new DynamicStructuredTool({
  name: 'get_balance_sheet_yahoo',
  description:
    'Returns annual or quarterly balance sheet data for a ticker via Yahoo Finance (total assets, liabilities, equity, cash, debt, etc.). Supports annual and quarterly periods.',
  schema: BalanceSheetInputSchema,
  func: async (input) => {
    const ticker = input.ticker.trim().toUpperCase();
    const url = `https://finance.yahoo.com/quote/${ticker}/balance-sheet/`;
    try {
      if (input.period === 'quarterly') {
        const result = asQSR(await yahooFinance.quoteSummary(
          ticker,
          { modules: ['balanceSheetHistoryQuarterly'] as const },
          { validateResult: false },
        ));
        return formatToolResult(result.balanceSheetHistoryQuarterly?.balanceSheetStatements ?? [], [url]);
      } else {
        const result = asQSR(await yahooFinance.quoteSummary(
          ticker,
          { modules: ['balanceSheetHistory'] as const },
          { validateResult: false },
        ));
        return formatToolResult(result.balanceSheetHistory?.balanceSheetStatements ?? [], [url]);
      }
    } catch (err) {
      return formatToolResult({ error: (err as Error).message });
    }
  },
});

// ---------------------------------------------------------------------------
// get_cash_flow_yahoo
// ---------------------------------------------------------------------------

const CashFlowInputSchema = z.object({
  ticker: z.string().describe("The stock ticker symbol, e.g. 'AAPL'."),
  period: z
    .enum(['annual', 'quarterly'])
    .default('annual')
    .describe("Reporting period: 'annual' (default) or 'quarterly'."),
});

export const getCashFlowYahoo = new DynamicStructuredTool({
  name: 'get_cash_flow_yahoo',
  description:
    'Returns annual or quarterly cash flow statement data for a ticker via Yahoo Finance (operating cash flow, capex, free cash flow, dividends paid, etc.). Supports annual and quarterly periods.',
  schema: CashFlowInputSchema,
  func: async (input) => {
    const ticker = input.ticker.trim().toUpperCase();
    const url = `https://finance.yahoo.com/quote/${ticker}/cash-flow/`;
    try {
      if (input.period === 'quarterly') {
        const result = asQSR(await yahooFinance.quoteSummary(
          ticker,
          { modules: ['cashflowStatementHistoryQuarterly'] as const },
          { validateResult: false },
        ));
        return formatToolResult(result.cashflowStatementHistoryQuarterly?.cashflowStatements ?? [], [url]);
      } else {
        const result = asQSR(await yahooFinance.quoteSummary(
          ticker,
          { modules: ['cashflowStatementHistory'] as const },
          { validateResult: false },
        ));
        return formatToolResult(result.cashflowStatementHistory?.cashflowStatements ?? [], [url]);
      }
    } catch (err) {
      return formatToolResult({ error: (err as Error).message });
    }
  },
});
