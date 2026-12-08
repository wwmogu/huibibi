import assert from 'node:assert/strict';
import test from 'node:test';
import { parseBocHtml } from '../banks/boc.ts';
import { parseCcbXml } from '../banks/ccb.ts';
import { parseCmbJson } from '../banks/cmb.ts';
import { parseAlertLocally } from '../services/aiService.ts';
import { checkRuleCondition } from '../services/alertService.ts';
import { computeStats } from '../services/historyService.ts';
import { computeAnnualQuotaUsd, computeHoldings } from '../../src/utils/ledger.ts';
import type { AlertRule, ExchangeRate } from '../types.ts';

test('parseBocHtml parses 7-column BOC exchange rate table correctly', () => {
  const sampleHtml = `
    <html>
      <body>
        <table>
          <tr>
            <th>货币名称</th><th>现汇买入价</th><th>现钞买入价</th>
            <th>现汇卖出价</th><th>现钞卖出价</th><th>中行折算价</th><th>发布时间</th>
          </tr>
          <tr>
            <td>美元</td><td>722.45</td><td>716.52</td><td>725.51</td><td>725.51</td><td>719.34</td><td>2026-12-08 17:10:00</td>
          </tr>
          <tr>
            <td>新台币</td><td></td><td>21.65</td><td>--</td><td>23.18</td><td>22.35</td><td>2026-12-08 17:10:00</td>
          </tr>
        </table>
      </body>
    </html>
  `;

  const rates = parseBocHtml(sampleHtml);
  assert.equal(rates.length, 2);
  assert.equal(rates[0].currencyCode, 'USD');
  assert.equal(rates[0].spotSell, 725.51);
  assert.equal(rates[1].currencyCode, 'TWD');
  assert.equal(rates[1].spotBuy, null);
});

test('parseCcbXml parses CCB XML and normalizes per-1 quotes to per-100', () => {
  const sampleXml = `<?xml version="1.0" encoding="UTF-8"?>
    <ReferencePriceSettlements>
      <ReferencePriceSettlement name="1">
        <Ofrd_Ccy_CcyCd>840</Ofrd_Ccy_CcyCd>
        <BidRateOfCash>6.6549</BidRateOfCash>
        <OfrRateOfCash>6.6896</OfrRateOfCash>
        <BidRateOfCcy>6.6549</BidRateOfCcy>
        <OfrRateOfCcy>6.6896</OfrRateOfCcy>
        <Mdl_ExRt_Prc>6.6736</Mdl_ExRt_Prc>
        <LstPr_Dt>20261208</LstPr_Dt>
        <LstPr_Tm>152402</LstPr_Tm>
      </ReferencePriceSettlement>
    </ReferencePriceSettlements>
  `;

  const rates = parseCcbXml(sampleXml);
  assert.equal(rates.length, 1);
  assert.equal(rates[0].currencyCode, 'USD');
  assert.equal(rates[0].spotBuy, 665.49);
  assert.equal(rates[0].spotSell, 668.96);
  assert.equal(rates[0].middleRate, 667.36);
  assert.equal(rates[0].publishedAt, '2026-12-08 15:24:02');
});

test('parseCmbJson parses CMB JSON API payload correctly', () => {
  const payload = {
    returnCode: 'SUC0000',
    body: [
      {
        ccyNbr: '港币',
        ccyNbrEng: '港币 HKD',
        rtbBid: '85.208',
        rthOfr: '85.378',
        rtcOfr: '85.378',
        rthBid: '85.038',
        rtcBid: '85.038',
        ratDat: '2026年12月08日',
        ratTim: '15:28:46',
      },
    ],
  };

  const rates = parseCmbJson(payload);
  assert.equal(rates.length, 1);
  assert.equal(rates[0].currencyCode, 'HKD');
  assert.equal(rates[0].spotBuy, 85.038);
  assert.equal(rates[0].spotSell, 85.378);
  assert.equal(rates[0].publishedAt, '2026-12-08 15:28:46');
});

test('checkRuleCondition evaluates threshold, extreme, and volatility rules', () => {
  const rate: ExchangeRate = {
    currencyName: '美元',
    currencyCode: 'USD',
    unit: 100,
    spotBuy: 720,
    cashBuy: 715,
    spotSell: 722,
    cashSell: 722,
    middleRate: 719,
    publishedAt: '2026-12-08 17:20:00',
  };

  const now = Date.parse('2026-12-08T10:00:00.000Z');

  // 1. Threshold rule
  const thresholdRule: AlertRule = {
    id: 'r1',
    bankCode: 'boc',
    currencyCode: 'USD',
    currencyName: '美元',
    rateField: 'spotSell',
    ruleType: 'threshold',
    condition: 'lte',
    threshold: 723,
    enabled: true,
    cooldownMinutes: 15,
    createdAt: '2026-12-08T00:00:00.000Z',
  };
  assert.equal(checkRuleCondition(thresholdRule, rate, now).matched, true);

  // 2. Smart extreme low rule
  const extremeRule: AlertRule = {
    ...thresholdRule,
    id: 'r2',
    ruleType: 'extreme',
    windowHours: 24,
    extremeDirection: 'low',
  };
  const extremeHit = checkRuleCondition(extremeRule, rate, now, {
    windowMin: 723.5,
    windowMax: 728,
    historyCount: 10,
  });
  assert.equal(extremeHit.matched, true);
  assert.ok(extremeHit.summary.includes('新低'));

  // 3. Volatility rule
  const volRule: AlertRule = {
    ...thresholdRule,
    id: 'r3',
    ruleType: 'volatility',
    volatilityPercent: 0.5,
    volatilityDirection: 'down',
  };
  const volHit = checkRuleCondition(volRule, rate, now, {
    previousValue: 727,
  });
  assert.equal(volHit.matched, true);
  assert.ok(volHit.summary.includes('异动'));
});

test('computeStats calculates high, low, avg, and percentile', () => {
  const stats = computeStats([
    { ts: '2026-12-08T01:00:00Z', spotBuy: 718, spotSell: 720, middleRate: 719 },
    { ts: '2026-12-08T02:00:00Z', spotBuy: 728, spotSell: 730, middleRate: 729 },
    { ts: '2026-12-08T03:00:00Z', spotBuy: 723, spotSell: 725, middleRate: 724 },
  ]);
  assert.equal(stats.high, 730);
  assert.equal(stats.low, 720);
  assert.equal(stats.avg, 725);
  assert.equal(stats.percentile, 50);
});

test('computeHoldings calculates weighted average cost and unrealized P&L', () => {
  const holdings = computeHoldings(
    [
      {
        id: '1',
        action: 'buy',
        bankName: '中国银行',
        currencyCode: 'USD',
        currencyName: '美元',
        fxAmount: 1000,
        ratePer100: 700,
        cnyAmount: 7000,
        date: '2026-12-01',
        createdAt: '2026-12-01T00:00:00Z',
      },
      {
        id: '2',
        action: 'buy',
        bankName: '招商银行',
        currencyCode: 'USD',
        currencyName: '美元',
        fxAmount: 1000,
        ratePer100: 720,
        cnyAmount: 7200,
        date: '2026-12-02',
        createdAt: '2026-12-02T00:00:00Z',
      },
    ],
    new Map([['USD', 715]])
  );

  assert.equal(holdings.length, 1);
  assert.equal(holdings[0].fxBalance, 2000);
  assert.equal(holdings[0].avgCostPer100, 710);
  assert.equal(holdings[0].costBasisCny, 14200);
  assert.equal(holdings[0].marketValueCny, 14300);
  assert.equal(holdings[0].unrealizedPnlCny, 100);
});

test('parseAlertLocally parses threshold, extreme, and volatility Chinese prompts', () => {
  const t = parseAlertLocally('中行美元跌破6.65 备注交学费');
  assert.equal(t.bankCode, 'boc');
  assert.equal(t.currencyCode, 'USD');
  assert.equal(t.ruleType, 'threshold');
  assert.equal(t.condition, 'lte');
  assert.equal(t.threshold, 665);
  assert.equal(t.note, '交学费');

  const e = parseAlertLocally('招行澳元近7天新低');
  assert.equal(e.bankCode, 'cmb');
  assert.equal(e.currencyCode, 'AUD');
  assert.equal(e.ruleType, 'extreme');
  assert.equal(e.windowHours, 168);
  assert.equal(e.extremeDirection, 'low');

  const v = parseAlertLocally('建行日元短线波动超过0.5%提醒');
  assert.equal(v.bankCode, 'ccb');
  assert.equal(v.currencyCode, 'JPY');
  assert.equal(v.ruleType, 'volatility');
  assert.equal(v.volatilityPercent, 0.5);
});

test('computeAnnualQuotaUsd computes current-year buy/sell USD equivalent quota', () => {
  const quota = computeAnnualQuotaUsd(
    [
      {
        id: '1',
        action: 'buy',
        bankName: '中国银行',
        currencyCode: 'USD',
        currencyName: '美元',
        fxAmount: 10000,
        ratePer100: 700,
        cnyAmount: 70000,
        date: '2026-05-01',
        createdAt: '2026-05-01T00:00:00Z',
      },
      {
        id: '2',
        action: 'buy',
        bankName: '招商银行',
        currencyCode: 'EUR',
        currencyName: '欧元',
        fxAmount: 1000,
        ratePer100: 700,
        cnyAmount: 7000,
        date: '2026-06-01',
        createdAt: '2026-06-01T00:00:00Z',
      },
      {
        id: '3',
        action: 'buy',
        bankName: '中国银行',
        currencyCode: 'USD',
        currencyName: '美元',
        fxAmount: 5000,
        ratePer100: 700,
        cnyAmount: 35000,
        date: '2025-12-30',
        createdAt: '2025-12-30T00:00:00Z',
      },
    ],
    700,
    2026
  );

  // 10000 USD + (7000 / 700 * 100 = 1000 USD) = 11000 USD; 2025 record ignored
  assert.equal(quota.buyUsedUsd, 11000);
  assert.equal(quota.buyRemainingUsd, 39000);
  assert.equal(quota.buyPct, 22);
  assert.equal(quota.sellUsedUsd, 0);
});
