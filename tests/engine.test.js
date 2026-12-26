'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../engine.js');

const near = (a, b, tol = 1e-6, msg = '') => assert.ok(Math.abs(a - b) <= tol, `${msg} expected ${b}, got ${a}`);
const sum = a => a.reduce((s, x) => s + x, 0);

function checkIntegrity(r, label) {
  near(r.balanceError, 0, 1e-6, label + ' balance sheet');
  near(r.sourcesUsesError, 0, 1e-6, label + ' sources = uses');
  near(sum(r.bridge.map(b => b[1])), r.bridgeTotal, 1e-6, label + ' value bridge');
  for (const y of r.years) {
    near(y.endCash, y.begCash + y.fcf - y.mandatory - y.sweep + y.revDraw - y.revRepay, 1e-6, label + ' cash roll');
    for (const t of y.tranches) {
      near(t.end, t.beg - t.mandatory - t.sweep + t.pik + t.recap, 1e-6, label + ' debt roll ' + t.id);
      assert.ok(t.end >= -1e-9, label + ' negative debt');
    }
  }
}

test('every preset and scenario balances', () => {
  for (const [key, p] of Object.entries(L.presets()))
    for (const s of ['base', 'upside', 'downside']) checkIntegrity(L.run(p.inputs, s), key + '/' + s);
});

test('IRR solver', () => {
  near(L.irr([-100, 0, 0, 0, 0, 200]), Math.pow(2, 0.2) - 1, 1e-9);
  near(L.irr([-100, 10, 110]), 0.10, 1e-9);
  near(L.irr([-100, 0, 50]), Math.sqrt(0.5) - 1, 1e-9);
  assert.equal(L.irr([-100, 0, 0]), -1);
});

test('hand-checked all-equity deal', () => {
  const i = L.baseDeal();
  Object.assign(i.company, { revenue: 100, ltmMargin: 0.2, daPct: 0, capexPct: 0, nwcPct: 0, taxRate: 0 });
  Object.assign(i.deal, { entryMultiple: 10, exitMultiple: 10, holdYears: 5, txnFeePct: 0, finFeePct: 0, exitFeePct: 0, minCash: 0 });
  for (const t of L.TRANCHES) i.debt[t.id].x = 0;
  Object.assign(i.debt, { cashYield: 0 });
  i.debt.revolver = { commitment: 0, spread: 0, undrawnFee: 0 };
  i.scenarios.base.growth = Array(7).fill(0);
  i.scenarios.base.margin = Array(7).fill(0.2);
  i.scenarios.base.exitMultiple = 10;
  i.returns.mip = 0;
  const r = L.run(i);
  near(r.sponsorEquity, 200);
  near(r.exit.equity, 300);            // 200 EV + 5 years x 20 cash
  near(r.returns.moic, 1.5);
  near(r.returns.irr, Math.pow(1.5, 0.2) - 1, 1e-9);
});

test('hand-checked one year with a full sweep, tax and interest', () => {
  const i = L.baseDeal();
  Object.assign(i.company, { revenue: 100, ltmMargin: 0.2, daPct: 0, capexPct: 0, nwcPct: 0, taxRate: 0.25, interestCap: 1 });
  Object.assign(i.deal, { holdYears: 1, txnFeePct: 0, finFeePct: 0, exitFeePct: 0, minCash: 0 });
  for (const t of L.TRANCHES) i.debt[t.id].x = 0;
  i.debt.tlb = { x: 5, floating: false, rate: 0.10, amort: 0, sweep: true, callPremium: 0 };
  i.debt.avgInterest = false;
  i.debt.cashYield = 0;
  i.debt.revolver = { commitment: 0, spread: 0, undrawnFee: 0 };
  i.scenarios.base.growth = Array(7).fill(0);
  i.scenarios.base.margin = Array(7).fill(0.2);
  const y = L.run(i).years[0];
  near(y.cashInterest, 10);
  near(y.tax, 2.5);                    // (20 - 10) x 25%
  near(y.netIncome, 7.5);
  near(y.tranches[1].end, 92.5);
});

test('max entry multiple returns the target IRR', () => {
  const i = L.baseDeal();
  const m = L.maxEntryMultiple(i, 0.2);
  i.deal.entryMultiple = m;
  near(L.run(i).returns.irr, 0.2, 1e-6);
});

test('recap, add-ons, savings, PIK and rollover together still balance', () => {
  const i = L.presets().buybuild.inputs;
  i.recap = { year: 3, leverage: 6 };
  i.savings.runRate = 12;
  i.debt.pik.x = 0.75;
  i.debt.tla.x = 1;
  i.deal.rollover = 100;
  const r = L.run(i);
  assert.ok(r.years[2].dividend > 0, 'recap paid');
  checkIntegrity(r, 'combined');
});

test('1,000 random deals stay consistent', () => {
  let seed = 7;
  const rnd = (a, b) => a + (b - a) * ((seed = (seed * 48271) % 2147483647) / 2147483647);
  const keys = Object.keys(L.presets());
  for (let n = 0; n < 1000; n++) {
    const i = L.presets()[keys[n % keys.length]].inputs;
    i.deal.entryMultiple = rnd(5, 22);
    i.deal.holdYears = Math.floor(rnd(1, 8));
    i.debt.tlb.x = rnd(0, 7);
    i.debt.tla.x = rnd(0, 2);
    i.debt.notes.x = rnd(0, 2);
    i.debt.pik.x = rnd(0, 1.5);
    i.debt.sweepPct = rnd(0, 1);
    i.debt.avgInterest = n % 2 === 0;
    i.company.nwcPct = rnd(-0.15, 0.3);
    i.recap = { year: Math.floor(rnd(0, 6)), leverage: rnd(3, 7) };
    i.savings.runRate = rnd(0, 30);
    const s = i.scenarios[i.scenario];
    s.margin = s.margin.map(() => rnd(-0.05, 0.4));
    s.growth = s.growth.map(() => rnd(-0.2, 0.25));
    const r = L.run(i);
    checkIntegrity(r, 'random ' + n);
  }
});

test('add-on equity is dated at the start of its year', () => {
  const i = L.presets().buybuild.inputs;
  const r = L.run(i);
  const share = r.sponsorEquity / r.equity;
  near(r.flows[0], -r.sponsorEquity - r.years[0].addEquity * share);
});

test('net return has no cliff at the carry hurdle', () => {
  const terms = { mgmtFee: 0, carry: 0.2, hurdle: 0.08 };
  const net = g => L.netReturns([-100, 0, 0, 0, 0, 100 * Math.pow(1 + g, 5)], terms).irr;
  near(net(0.0801), 0.08, 1e-6);
  assert.ok(net(0.09) >= 0.08 - 1e-9 && net(0.09) < 0.09);
  near(net(0.25), Math.pow(1 + 0.8 * (Math.pow(1.25, 5) - 1), 0.2) - 1, 1e-9);
});

test('a 50% sweep takes half of each year\'s excess cash', () => {
  const i = L.baseDeal();
  i.debt.sweepPct = 0.5;
  for (const y of L.run(i).years) near(y.sweep, 0.5 * (y.fcf - y.mandatory), 1e-6);
});

test('swept debt pays its prepayment premium', () => {
  const i = L.baseDeal();
  i.debt.tlb.x = 0.5; i.debt.notes.sweep = true;
  const r = L.run(i);
  assert.ok(sum(r.years.map(y => y.premium)) > 0);
  for (const y of r.years) near(y.premium, y.tranches[2].sweep * 0.02, 1e-6);
  checkIntegrity(r, 'premium');
});

test('scorecard rates strong, weak and broken deals', () => {
  const insights = require('../insights.js');
  const find = (t, name) => t.items.find(i => i.name === name);
  for (const p of Object.values(L.presets()))
    for (const s of ['base', 'upside', 'downside']) {
      const t = insights(p.inputs, L.run(p.inputs, s), L.run(p.inputs, 'downside'));
      for (const i of [...t.items, ...t.lessons]) {
        assert.ok(['good', 'ok', 'bad'].includes(i.rating));
        assert.ok(!/NaN|undefined|Infinity/.test(JSON.stringify(i)), JSON.stringify(i));
      }
    }
  const i = L.baseDeal();
  assert.equal(find(insights(i, L.run(i, 'upside')), 'Gross IRR').rating, 'good');
  assert.equal(find(insights(i, L.run(i, 'downside')), 'Gross IRR').rating, 'bad');
  i.debt.tlb.x = 20;
  assert.equal(insights(i, L.run(i)).lessons[0].rating, 'bad');
});
