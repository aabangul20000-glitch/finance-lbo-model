/* Teaching layer: turns model results into "good or bad, and why".
   The thresholds are common rules of thumb, not market data. Edit them here. */
(function (root) {
  'use strict';
  const pct = x => (x * 100).toFixed(1) + '%';
  const x1 = x => x.toFixed(1) + 'x';
  const x2 = x => x.toFixed(2) + 'x';

  /* Higher is better unless lowerIsBetter. Returns 'good', 'ok' or 'bad'. */
  function rate(v, good, ok, lowerIsBetter) {
    if (lowerIsBetter) return v <= good ? 'good' : v <= ok ? 'ok' : 'bad';
    return v >= good ? 'good' : v >= ok ? 'ok' : 'bad';
  }

  function insights(inp, r, downside) {
    if (!(r.sponsorEquity > 0) || !(r.ltm.ebitda > 0)) {
      return { items: [], lessons: [{ rating: 'bad', title: 'This deal cannot be scored', text: 'It needs positive EBITDA and a positive equity cheque. Lower the debt or raise the margin.' }] };
    }
    const saas = inp.mode === 'saas';
    const items = [], lessons = [];
    const add = (name, value, rating, rule, why) => items.push({ name, value, rating, rule, why: why[rating] });
    const irr = r.returns.irr, moic = r.returns.moic, H = r.exit.year;
    const lev = r.totalDebt / r.ltm.ebitda;
    const eqPct = r.sponsorEquity / r.totalUses;
    const coverage = Math.min(...r.years.map(y => y.stats.coverage));
    const growth = Math.pow(Math.max(0, r.exit.ebitda) / r.ltm.ebitda, 1 / H) - 1;
    const step = r.exit.multiple - inp.deal.entryMultiple;
    const conversion = r.years.reduce((s, y) => s + y.fcf, 0) / r.years.reduce((s, y) => s + y.adjEbitda, 0);
    const paid = r.years[H - 1].stats.paydown;

    add('Gross IRR', pct(irr), rate(irr, 0.20, 0.15), 'Good 20%+, borderline 15 to 20%, weak under 15%', {
      good: 'Clears the 20% that buyout funds often aim for. The annual return pays for the risk of using debt and locking money up.',
      ok: 'Positive but thin. After fees and carry, investors may not earn much more than in public markets.',
      bad: 'Too low for the risk. An investor could likely do as well with something safer and easier to sell.'
    });
    add('Money multiple (MOIC)', x2(moic), rate(moic, 2.5, 2.0), 'Good 2.5x+, borderline 2.0 to 2.5x, weak under 2.0x', {
      good: 'Each $1 invested comes back as $2.50 or more.',
      ok: 'At least double the money, short of two and a half times. Strong over three years, ordinary over five or more.',
      bad: 'Less than double. Little room for anything to go wrong.'
    });
    if (lev > 0) {
      add('Entry leverage (debt / EBITDA)', x1(lev), saas ? rate(lev, 6, 7, true) : rate(lev, 5, 6, true),
        saas ? 'Recurring software: comfortable up to 6x, stretched 6 to 7x, aggressive above' : 'Comfortable up to 5x, stretched 5 to 6x, aggressive above', {
          good: 'A level most cash-generating businesses can carry. Debt lifts returns without taking over.',
          ok: 'Stretched. It helps returns if the plan works, but a bad year leaves little headroom.',
          bad: 'Aggressive. A modest fall in EBITDA could leave the company unable to service or refinance its debt.'
        });
      add('Interest cover (lowest year)', isFinite(coverage) ? x1(coverage) : 'no interest', rate(coverage, saas ? 2.0 : 2.5, 1.5), 'EBITDA / cash interest. Weak under 1.5x', {
        good: 'Earnings cover the interest bill comfortably.',
        ok: 'Interest takes a large share of earnings. Watch rates and margins.',
        bad: 'Interest is eating the business. There is little left for investment or repayment.'
      });
      add('Debt repaid by exit', pct(paid), rate(paid, 0.35, 0.15), 'Good 35%+, borderline 15 to 35%', {
        good: 'Cash flow is paying down lenders, so more of the sale price goes to equity.',
        ok: 'Some repayment. Returns lean more on growth or the exit price.',
        bad: 'Debt has barely moved or has grown. The company is not generating spare cash, or it borrowed more.'
      });
    }
    add('Equity share of purchase', pct(eqPct), eqPct >= 0.40 && eqPct <= 0.65 ? 'good' : eqPct >= 0.30 ? 'ok' : 'bad', 'Typical 40 to 65%, thin under 30%', {
      good: 'A normal cushion: enough equity to protect lenders, enough debt to lift returns.',
      ok: eqPct > 0.65 ? 'Very equity heavy. Safer, but each dollar works less hard, which pulls IRR down.' : 'A thinner cushion than usual. Returns are more sensitive in both directions.',
      bad: 'Very thin. A small drop in company value could wipe out most of the equity.'
    });
    add('EBITDA growth per year', pct(growth), rate(growth, 0.08, 0.04), 'Good 8%+, borderline 4 to 8%', {
      good: 'The business is getting meaningfully bigger or more profitable. This is the most dependable source of return.',
      ok: 'Modest growth. The deal needs debt paydown or a good exit price to work well.',
      bad: 'Little or no growth. Returns depend almost entirely on financial engineering and the exit price.'
    });
    add('Exit multiple vs entry', (step >= 0 ? '+' : '') + x1(step), step < -0.001 ? 'good' : step <= 0.001 ? 'ok' : 'bad', 'Prudent: assume you sell for less than you paid, or the same', {
      good: 'Conservative. You assume a lower selling multiple, so any upside is a bonus.',
      ok: 'Neutral. You assume the market values the company the same way at exit. Check what one turn lower does.',
      bad: 'Optimistic. You are counting on buyers paying more per dollar of EBITDA than you did, which you do not control.'
    });
    add('Cash conversion (FCF / EBITDA)', pct(conversion), rate(conversion, 0.40, 0.25), 'After interest and tax: good 40%+, borderline 25 to 40%', {
      good: 'A large part of earnings turns into cash that can repay debt or fund acquisitions.',
      ok: 'An average amount of earnings reaches the bank after interest, tax, capex and working capital.',
      bad: 'Earnings are not turning into cash. Check interest, capex and working capital.'
    });
    if (saas) {
      const nrr = r.years.reduce((s, y) => s + y.arr.nrr, 0) / H;
      add('Net revenue retention', pct(nrr), rate(nrr, 1.10, 1.0), 'Good 110%+, borderline 100 to 110%', {
        good: 'Existing customers spend more each year, so growth does not rest only on new sales.',
        ok: 'Existing customers roughly hold their spend. Growth has to come from new logos.',
        bad: 'The customer base is shrinking. New sales are refilling a leaking bucket.'
      });
    }

    // ---- Lessons from combinations of numbers ----
    const lesson = (rating, title, text) => lessons.push({ rating, title, text });
    const share = r.bridgeTotal > 0 ? (r.bridge.find(b => b[0] === 'Multiple change') || [0, 0])[1] / r.bridgeTotal : 0;
    const strong = irr >= 0.20;
    if (irr < 0) lesson('bad', 'You lose money', 'Less comes back than went in. Find which assumption breaks it: growth, margin, price paid or exit multiple.');
    if (strong && share > 0.30) lesson('bad', 'High IRR, but borrowed from the market', pct(share) + ' of the value created comes from selling at a higher multiple. If multiples stay flat, much of the return disappears.');
    if (strong && lev > (saas ? 7 : 6)) lesson('bad', 'High IRR with high leverage', 'The return looks good partly because of debt. Debt magnifies losses just as much, so read the downside case before believing it.');
    if (strong && share <= 0.30 && lev <= (saas ? 6 : 5.5)) lesson('good', 'High IRR for the right reasons', 'The return comes mainly from running the business and repaying debt, without extreme leverage or a richer exit price.');
    if (irr >= 0.20 && moic < 2) lesson('ok', 'High IRR, low multiple', 'A quick exit flatters IRR. The actual dollars earned are modest, and the fund has to find a new place for the money.');
    if (moic >= 2.5 && irr < 0.20) lesson('ok', 'High multiple, lower IRR', 'You make a lot of money, but slowly. Time is what drags IRR down, so compare exit years on the Returns tab.');
    if (lev >= 5 && coverage < 2) lesson('bad', 'Heavy debt and weak cover', 'This is the classic way buyouts fail: a small miss on EBITDA or a rise in rates can cause a default.');
    if (growth < 0.04 && irr >= 0.15) lesson('ok', 'Returns without much growth', 'Debt paydown is doing the work. That can be fine for a very steady business and dangerous for a cyclical one.');
    if (r.years.some(y => y.dividend > 0)) lesson('ok', 'Dividend recap', 'Taking cash out early raises IRR and returns money sooner, but leaves the company with more debt and more risk.');
    if (r.years.some(y => y.addPrice > 0)) {
      const cheap = inp.addon.multiple < r.exit.multiple;
      lesson(cheap ? 'good' : 'bad', cheap ? 'Add-ons bought cheaper than you sell' : 'Add-ons bought at or above your exit multiple',
        cheap ? 'Buying small companies at a lower multiple and selling them as part of a bigger one creates value. It assumes integration goes well.'
          : 'Each acquisition needs real growth or savings to pay off, because the multiple alone adds nothing.');
    }
    if (r.years.some(y => y.endCash < -1e-6)) lesson('bad', 'The company runs out of cash', 'Even with the revolver fully drawn it cannot pay its bills. This structure does not work, whatever IRR it shows.');
    if (downside) {
      const m = downside.returns.moic;
      if (m >= 1) lesson('good', 'Downside protects your money', 'In the downside case you still get back ' + x2(m) + '. Good deals are judged on what happens when the plan fails.');
      else lesson('bad', 'Downside loses money', 'The downside case returns ' + x2(m) + '. Ask how likely it is, and whether a lower price or less debt fixes it.');
    }
    return { items, lessons };
  }

  root.LBO.insights = insights;
  if (typeof module !== 'undefined' && module.exports) module.exports = insights;
})(typeof window !== 'undefined' ? window : globalThis);
