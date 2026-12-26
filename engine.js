/* LBO engine. Pure functions, no DOM. Units: $ millions; rates are decimals.
   Works in the browser (window.LBO) and in Node (require). */
(function (root) {
  'use strict';

  const YEARS = 7;
  const fill = v => Array.from({ length: YEARS }, () => v);
  const ramp = a => Array.from({ length: YEARS }, (_, i) => a[Math.min(i, a.length - 1)]);
  const sum = a => a.reduce((s, x) => s + x, 0);
  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  const clone = o => JSON.parse(JSON.stringify(o));

  const TRANCHES = [
    { id: 'tla', name: 'Term Loan A' },
    { id: 'tlb', name: 'Term Loan B' },
    { id: 'notes', name: 'Senior Notes' },
    { id: 'pik', name: 'PIK Notes' }
  ];

  function scenario(growth, margin, exitMultiple, nrr, grr, newArr) {
    return { growth: ramp(growth), margin: ramp(margin), exitMultiple, expansion: fill(nrr), grossRet: fill(grr), newArr: ramp(newArr) };
  }

  function baseDeal() {
    return {
      mode: 'simple',            // 'simple' (growth %) or 'saas' (ARR build)
      scenario: 'base',
      company: { revenue: 500, ltmMargin: 0.20, daPct: 0.03, capexPct: 0.04, nwcPct: 0.10, taxRate: 0.25, interestCap: 0.30 },
      saas: { arr: 450, servicesPct: 0.08 },
      deal: { entryMultiple: 10, holdYears: 5, txnFeePct: 0.02, finFeePct: 0.025, finFeeYears: 7, exitFeePct: 0.015, minCash: 20, rollover: 0 },
      debt: {
        baseRate: fill(0.0375),
        revolver: { commitment: 75, spread: 0.0325, undrawnFee: 0.00375 },
        tla: { x: 0, floating: true, rate: 0.0300, amort: 0.05, sweep: true, callPremium: 0 },
        tlb: { x: 4.0, floating: true, rate: 0.0400, amort: 0.01, sweep: true, callPremium: 0 },
        notes: { x: 1.5, floating: false, rate: 0.0900, amort: 0, sweep: false, callPremium: 0.02 },
        pik: { x: 0, floating: false, rate: 0.1200, amort: 0, sweep: false, callPremium: 0 },
        sweepPct: 1, cashYield: 0.03, avgInterest: true
      },
      addon: { ebitda: fill(0), multiple: 8, debtPct: 0.5, feePct: 0.03, tranche: 'tlb' },
      savings: { runRate: 0, phase: ramp([0.33, 0.66, 1]), costToAchieve: 1.0 },
      recap: { year: 0, leverage: 5.0 },
      returns: { mip: 0.08, mipHurdle: 1.0, mgmtFee: 0.015, carry: 0.20, hurdle: 0.08 },
      scenarios: {
        base: scenario([0.08, 0.08, 0.07, 0.06, 0.05], [0.21, 0.215, 0.22, 0.225, 0.23], 10, 0.14, 0.92, [55, 62, 68, 72, 76]),
        upside: scenario([0.11, 0.11, 0.10, 0.09, 0.08], [0.215, 0.23, 0.24, 0.25, 0.255], 11, 0.17, 0.94, [70, 85, 98, 108, 118]),
        downside: scenario([0.01, 0.02, 0.03, 0.03, 0.03], [0.19, 0.185, 0.19, 0.19, 0.19], 8.5, 0.09, 0.88, [35, 35, 38, 40, 42])
      }
    };
  }

  function presets() {
    const industrial = baseDeal();
    const software = baseDeal();
    software.mode = 'saas';
    Object.assign(software.company, { revenue: 460, ltmMargin: 0.30, daPct: 0.015, capexPct: 0.02, nwcPct: -0.08 });
    Object.assign(software.deal, { entryMultiple: 18, minCash: 30 });
    software.debt.tlb = { x: 6.0, floating: true, rate: 0.0475, amort: 0.01, sweep: true, callPremium: 0 };
    software.debt.notes.x = 0;
    software.savings.runRate = 20;
    software.scenarios.base.margin = ramp([0.33, 0.36, 0.38, 0.39, 0.40]);
    software.scenarios.upside.margin = ramp([0.35, 0.39, 0.42, 0.44, 0.45]);
    software.scenarios.downside.margin = ramp([0.30, 0.31, 0.32, 0.32, 0.32]);
    const arrCase = (sc, nrr, grr, arr) => { sc.expansion = fill(nrr); sc.grossRet = fill(grr); sc.newArr = ramp(arr); };
    arrCase(software.scenarios.base, 0.10, 0.92, [40, 44, 48, 52, 56]);
    arrCase(software.scenarios.upside, 0.13, 0.94, [50, 60, 68, 76, 84]);
    arrCase(software.scenarios.downside, 0.07, 0.89, [28, 28, 30, 30, 32]);
    software.scenarios.base.exitMultiple = 17;
    software.scenarios.upside.exitMultiple = 19;
    software.scenarios.downside.exitMultiple = 13;
    const buyBuild = baseDeal();
    buyBuild.company.revenue = 250;
    buyBuild.addon.ebitda = ramp([8, 10, 12, 10, 0]);
    buyBuild.addon.ebitda[5] = buyBuild.addon.ebitda[6] = 0;
    buyBuild.addon.multiple = 6.5;
    buyBuild.deal.entryMultiple = 11;
    buyBuild.scenarios.base.exitMultiple = 11;
    buyBuild.scenarios.upside.exitMultiple = 12;
    buyBuild.scenarios.downside.exitMultiple = 9;
    return {
      industrial: { name: 'Industrial buyout', inputs: industrial },
      software: { name: 'Software take-private (ARR)', inputs: software },
      buybuild: { name: 'Buy-and-build platform', inputs: buyBuild }
    };
  }

  /* IRR of annual cash flows (index = year). Bisection: robust, no divergence. */
  function irr(flows) {
    if (!flows.some(f => f < 0)) return NaN;
    if (!flows.some(f => f > 0)) return -1;
    const npv = r => flows.reduce((s, f, t) => s + f / Math.pow(1 + r, t), 0);
    let lo = -0.9999, hi = 1;
    while (npv(hi) > 0 && hi < 1e6) hi *= 2;
    for (let i = 0; i < 200; i++) {
      const mid = (lo + hi) / 2;
      if (npv(mid) > 0) lo = mid; else hi = mid;
    }
    return (lo + hi) / 2;
  }

  /* Revenue and EBITDA of the business before add-ons and cost savings. */
  function operatingBuild(inp, sc) {
    const c = inp.company, years = [];
    if (inp.mode === 'saas') {
      let arr = inp.saas.arr;
      for (let t = 0; t < YEARS; t++) {
        const beg = arr;
        const churn = beg * (1 - sc.grossRet[t]);
        const expansion = beg * sc.expansion[t];
        const newLogo = sc.newArr[t];
        arr = beg - churn + expansion + newLogo;
        const recurring = (beg + arr) / 2;
        const services = recurring * inp.saas.servicesPct;
        const revenue = recurring + services;
        years.push({ revenue, ebitda: revenue * sc.margin[t], arr: { beg, newLogo, expansion, churn, end: arr, recurring, services, nrr: sc.grossRet[t] + sc.expansion[t] } });
      }
    } else {
      let rev = c.revenue;
      for (let t = 0; t < YEARS; t++) {
        rev *= 1 + sc.growth[t];
        years.push({ revenue: rev, ebitda: rev * sc.margin[t] });
      }
    }
    return years;
  }

  function ltm(inp) {
    const revenue = inp.company.revenue;
    return { revenue, ebitda: revenue * inp.company.ltmMargin };
  }

  function run(inp, scenarioName) {
    const name = scenarioName || inp.scenario;
    const sc = inp.scenarios[name];
    const c = inp.company, d = inp.deal, debt = inp.debt;
    const H = clamp(Math.round(d.holdYears), 1, YEARS);
    const warnings = [];
    const base = ltm(inp);
    const ev = base.ebitda * d.entryMultiple;

    // ---- Sources and uses ----
    const opening = {};
    TRANCHES.forEach(t => { opening[t.id] = Math.max(0, debt[t.id].x * base.ebitda); });
    const totalDebt = sum(Object.values(opening));
    const txnFees = ev * d.txnFeePct;
    const finFees = (totalDebt + debt.revolver.commitment) * d.finFeePct;
    const uses = [
      ['Purchase enterprise value', ev],
      ['Transaction fees', txnFees],
      ['Financing fees', finFees],
      ['Cash to balance sheet', d.minCash]
    ];
    const totalUses = sum(uses.map(u => u[1]));
    const equity = totalUses - totalDebt;
    const rollover = clamp(d.rollover, 0, Math.max(0, equity));
    const sponsorEquity = equity - rollover;
    const sources = TRANCHES.filter(t => opening[t.id] > 0).map(t => [t.name, opening[t.id]]);
    sources.push(['Sponsor equity', sponsorEquity]);
    if (rollover > 0) sources.push(['Management rollover', rollover]);
    if (equity <= 0) warnings.push('Debt exceeds total uses: there is no equity cheque. Reduce leverage.');
    if (base.ebitda <= 0) warnings.push('LTM EBITDA is zero or negative: multiples are not meaningful.');

    // ---- Annual projection ----
    const op = operatingBuild(inp, sc);
    const nwcPct = c.nwcPct;
    let cash = d.minCash, nwc = base.revenue * nwcPct;
    let fixed = ev - nwc;                       // PP&E, goodwill and other (opening plug)
    let fees = finFees;
    let annualFee = finFees / Math.max(1, d.finFeeYears);
    let bvEquity = equity - txnFees;
    let bal = Object.assign({}, opening), revolver = 0;
    const principal = Object.assign({}, opening);
    let addonRun = 0, addonRevRun = 0, nol = 0, disallowed = 0;
    const flows = [-sponsorEquity];
    const openingBS = balanceSheet(cash, nwc, fixed, fees, bal, revolver, bvEquity);
    const years = [];

    for (let t = 0; t < H; t++) {
      const y = t + 1;
      // Add-ons close on day one of the year, funded with incremental debt and sponsor equity.
      const addEbitda = Math.max(0, inp.addon.ebitda[t] || 0);
      const addPrice = addEbitda * inp.addon.multiple;
      const addFees = addPrice * inp.addon.feePct;
      const addDebt = (addPrice + addFees) * inp.addon.debtPct;
      const addEquity = addPrice + addFees - addDebt;
      addonRun += addEbitda;
      const margin = sc.margin[t];
      addonRevRun += margin > 0 ? addEbitda / margin : 0;
      const organic = op[t];
      const addRev = addonRevRun;       // add-on revenue held flat (conservative)
      const phase = inp.savings.phase[t] || 0;
      const prevPhase = t ? inp.savings.phase[t - 1] : 0;
      const savings = inp.savings.runRate * phase;
      const oneTime = inp.savings.runRate * Math.max(0, phase - prevPhase) * inp.savings.costToAchieve;

      const revenue = organic.revenue + addRev;
      const adjEbitda = organic.ebitda + addonRun + savings;
      const ebitda = adjEbitda - oneTime;
      const da = revenue * c.daPct;
      const capex = revenue * c.capexPct;
      const newNwc = revenue * nwcPct;
      // Acquired working capital is part of the add-on price, so it is not a cash outflow.
      const acquiredNwc = margin > 0 ? (addEbitda / margin) * nwcPct : 0;
      const dNwc = newNwc - nwc - acquiredNwc;

      const beg = Object.assign({}, bal);
      beg[inp.addon.tranche] += addDebt;
      principal[inp.addon.tranche] += addDebt;
      const begRev = revolver, begCash = cash;
      const rate = {};
      TRANCHES.forEach(tr => {
        const s = debt[tr.id];
        rate[tr.id] = s.floating ? debt.baseRate[t] + s.rate : s.rate;
      });
      const revRate = debt.baseRate[t] + debt.revolver.spread;
      const feeAmort = Math.min(fees, annualFee);
      const bsFees = fees - feeAmort;

      let end = Object.assign({}, beg), endRev = begRev, endCash = begCash, premium = 0, r = {};
      for (let iter = 0; iter < 200; iter++) {
        const avg = (a, b) => debt.avgInterest ? (a + b) / 2 : a;
        const interest = {};
        TRANCHES.forEach(tr => {
          // PIK compounds annually on the opening balance.
          interest[tr.id] = (tr.id === 'pik' ? beg.pik : avg(beg[tr.id], end[tr.id])) * rate[tr.id];
        });
        const revInt = avg(begRev, endRev) * revRate;
        const undrawn = Math.max(0, debt.revolver.commitment - avg(begRev, endRev)) * debt.revolver.undrawnFee;
        const pikInt = interest.pik;
        const cashInterest = interest.tla + interest.tlb + interest.notes + revInt + undrawn;
        const income = Math.max(0, avg(begCash, endCash)) * debt.cashYield;
        const ebit = ebitda - da;
        const interestExpense = cashInterest + pikInt + feeAmort;
        const ebt = ebit - interestExpense + income - premium;

        // Tax: interest deduction cap with carryforward, then loss carryforward.
        const netInt = interestExpense - income;
        let deductible = netInt, cfOut = disallowed;
        const cap = Math.max(0, c.interestCap * ebitda);
        if (netInt > 0) {
          deductible = Math.min(netInt + disallowed, cap);
          cfOut = netInt + disallowed - deductible;
        } else {
          const used = Math.min(disallowed, cap);
          deductible = netInt + used;
          cfOut = disallowed - used;
        }
        let taxable = ebit - deductible - premium, nolOut = nol;
        if (taxable < 0) { nolOut = nol - taxable; taxable = 0; }
        else { const use = Math.min(nol, taxable); taxable -= use; nolOut = nol - use; }
        const tax = taxable * c.taxRate;
        const netIncome = ebt - tax;

        const cfo = netIncome + da + feeAmort + pikInt - dNwc;
        const fcf = cfo - capex;

        const mandatory = {}, sweep = {};
        TRANCHES.forEach(tr => {
          mandatory[tr.id] = tr.id === 'pik' ? 0 : Math.min(beg[tr.id], principal[tr.id] * debt[tr.id].amort);
          sweep[tr.id] = 0;
        });
        let avail = begCash + fcf - sum(Object.values(mandatory)) - d.minCash;
        let draw = 0, repay = 0;
        if (avail < 0) {
          draw = Math.min(-avail, Math.max(0, debt.revolver.commitment - begRev));
          avail = 0;
        } else {
          repay = Math.min(avail, begRev);
          avail -= repay;
          // Only this year's excess cash is swept; cash kept in earlier years stays on balance sheet.
          let pool = Math.min(avail, Math.max(0, fcf - sum(Object.values(mandatory)) - repay)) * debt.sweepPct;
          TRANCHES.forEach(tr => {
            if (!debt[tr.id].sweep) return;
            const pay = Math.min(pool, beg[tr.id] - mandatory[tr.id]);
            sweep[tr.id] = Math.max(0, pay);
            pool -= sweep[tr.id];
          });
        }
        const next = {};
        TRANCHES.forEach(tr => {
          next[tr.id] = beg[tr.id] - mandatory[tr.id] - sweep[tr.id] + (tr.id === 'pik' ? pikInt : 0);
        });
        const nextRev = begRev + draw - repay;
        const nextPremium = sum(TRANCHES.map(tr => sweep[tr.id] * debt[tr.id].callPremium));
        const nextCash = begCash + fcf - sum(Object.values(mandatory)) - sum(Object.values(sweep)) + draw - repay;
        const delta = Math.abs(nextPremium - premium) + Math.abs(nextCash - endCash) + Math.abs(nextRev - endRev) + sum(TRANCHES.map(tr => Math.abs(next[tr.id] - end[tr.id])));
        end = next; endRev = nextRev; endCash = nextCash; premium = nextPremium;
        r = { premium, interest, revInt, undrawn, pikInt, cashInterest, income, ebit, interestExpense, ebt, tax, netIncome, cfo, fcf, mandatory, sweep, draw, repay, nolOut, cfOut };
        if (delta < 1e-10) break;
      }

      nol = r.nolOut; disallowed = r.cfOut;
      // Recap proceeds pass straight through to shareholders at year end.
      // Recap: at year end, re-lever the Term Loan B up to a target multiple and pay a dividend.
      const recapDebt = inp.recap.year === y && y < H
        ? Math.max(0, inp.recap.leverage * adjEbitda - sum(Object.values(end)) - endRev) : 0;
      end.tlb += recapDebt;
      principal.tlb += recapDebt;
      const recapFee = recapDebt * d.finFeePct;
      const dividend = recapDebt - recapFee;
      const sponsorShare = equity > 0 ? sponsorEquity / equity : 0;

      bal = end; revolver = endRev; cash = endCash; nwc = newNwc;
      fixed += capex - da + addPrice - acquiredNwc;
      fees = bsFees + recapFee;
      annualFee += recapFee / Math.max(1, d.finFeeYears);
      bvEquity += r.netIncome + addEquity - addFees - dividend;
      const bs = balanceSheet(cash, nwc, fixed, fees, bal, revolver, bvEquity);

      flows[t] -= addEquity * sponsorShare;       // paid on day one of the year
      flows.push(dividend * sponsorShare);

      const debtEnd = bs.debt;
      const mandTotal = sum(Object.values(r.mandatory));
      if (cash < -1e-6) warnings.push('Year ' + y + ': liquidity shortfall of $' + (-cash).toFixed(1) + 'm after the revolver is fully drawn.');
      else if (r.draw > 1e-6) warnings.push('Year ' + y + ': revolver drawn to cover a cash shortfall.');

      years.push({
        year: y, revenue, organicRevenue: organic.revenue, addonRevenue: addRev, growth: revenue / (t ? years[t - 1].revenue : base.revenue) - 1,
        organicEbitda: organic.ebitda, addonEbitda: addonRun, savings, oneTime, adjEbitda, ebitda, margin: ebitda / revenue,
        da, ebit: r.ebit, cashInterest: r.cashInterest, pikInterest: r.pikInt, feeAmort, interestIncome: r.income,
        premium: r.premium, ebt: r.ebt, tax: r.tax, netIncome: r.netIncome, dNwc, cfo: r.cfo, capex, fcf: r.fcf,
        mandatory: mandTotal, sweep: sum(Object.values(r.sweep)), revDraw: r.draw, revRepay: r.repay,
        begCash, endCash: cash, addPrice, addFees, addDebt, addEquity, recapDebt, recapFee, dividend,
        tranches: TRANCHES.map(tr => ({ id: tr.id, name: tr.name, rate: rate[tr.id], beg: beg[tr.id], mandatory: r.mandatory[tr.id], sweep: r.sweep[tr.id], pik: tr.id === 'pik' ? r.pikInt : 0, recap: tr.id === 'tlb' ? recapDebt : 0, end: bal[tr.id], interest: r.interest[tr.id] })),
        revolver: { beg: begRev, draw: r.draw, repay: r.repay, end: revolver, interest: r.revInt, undrawnFee: r.undrawn },
        arr: organic.arr, bs,
        stats: {
          leverage: debtEnd / adjEbitda,
          netLeverage: (debtEnd - cash) / adjEbitda,
          coverage: r.cashInterest > 0 ? adjEbitda / r.cashInterest : Infinity,
          fccr: (r.cashInterest + mandTotal) > 0 ? (ebitda - capex - r.tax) / (r.cashInterest + mandTotal) : Infinity,
          paydown: totalDebt > 0 ? 1 - debtEnd / totalDebt : 0
        }
      });
    }

    // ---- Exit and returns ----
    const last = years[H - 1];
    const exitEbitda = last.adjEbitda;          // one-time costs are added back
    const exitEv = Math.max(0, exitEbitda * sc.exitMultiple);
    const exitFees = exitEv * d.exitFeePct;
    const debtAtExit = last.bs.debt;
    const callCost = sum(last.tranches.map(tr => tr.end * debt[tr.id].callPremium));
    const rawEquity = exitEv - exitFees - debtAtExit - callCost + last.endCash;
    const exitEquity = Math.max(0, rawEquity);
    const addEquityTotal = sum(years.map(y => y.addEquity));
    const dividends = sum(years.map(y => y.dividend));
    const invested = equity + addEquityTotal;
    const mipValue = Math.max(0, exitEquity + dividends - invested * inp.returns.mipHurdle) * inp.returns.mip;
    const mip = Math.min(mipValue, exitEquity);
    const share = equity > 0 ? sponsorEquity / equity : 0;
    const sponsorExit = (exitEquity - mip) * share;
    flows[H] += sponsorExit;

    const sponsorIn = -sum(flows.map(f => Math.min(0, f)));
    const sponsorOut = sum(flows.map(f => Math.max(0, f)));
    const grossMoic = sponsorEquity > 0 ? sponsorOut / sponsorIn : NaN;
    const grossIrr = sponsorEquity > 0 ? irr(flows) : NaN;
    const net = netReturns(flows, inp.returns);

    // Value creation, all equity holders. The lines sum to proceeds + dividends - invested.
    // Debt paydown is net debt reduction after removing what add-on and recap borrowing added to it.
    const addPriceTotal = sum(years.map(y => y.addPrice));
    const addFeesTotal = sum(years.map(y => y.addFees));
    const recapFees = sum(years.map(y => y.recapFee));
    const addDebtTotal = sum(years.map(y => y.addDebt));
    const recapDebtTotal = sum(years.map(y => y.recapDebt));
    const entryNetDebt = totalDebt - d.minCash;
    const exitNetDebt = debtAtExit - last.endCash;
    const bridge = [
      ['Organic EBITDA growth', (last.organicEbitda - base.ebitda) * d.entryMultiple],
      ['Cost savings', last.savings * d.entryMultiple],
      ['Add-on EBITDA less price paid', last.addonEbitda * d.entryMultiple - addPriceTotal],
      ['Multiple change', exitEbitda * (sc.exitMultiple - d.entryMultiple)],
      ['Cash generation and debt paydown', entryNetDebt - exitNetDebt + addDebtTotal + recapDebtTotal],
      ['Transaction, financing and exit fees', -(txnFees + finFees + exitFees + callCost + addFeesTotal + recapFees)],
      ['Management incentive', -mip]
    ];
    const total = exitEquity - mip + dividends - invested;
    if (rawEquity < 0) bridge.push(['Loss borne by lenders', -rawEquity]);
    if (exitEbitda < 0) bridge.push(['Exit value floored at zero', exitEv - exitEbitda * sc.exitMultiple]);
    if (inp.recap.year >= H) warnings.push('Dividend recap is set in or after the exit year, so it is ignored.');

    const balanceError = Math.max(...[openingBS, ...years.map(y => y.bs)].map(b => Math.abs(b.assets - b.liabEquity)));
    const sourcesUsesError = Math.abs(sum(sources.map(s => s[1])) - totalUses);
    if (rawEquity < 0) warnings.push('Exit value does not cover debt: equity is wiped out.');

    return {
      scenario: name, ltm: base, ev, sources, uses, totalUses, totalDebt, equity, sponsorEquity, rollover,
      txnFees, finFees, openingBS, years, flows,
      exit: { year: H, ebitda: exitEbitda, multiple: sc.exitMultiple, ev: exitEv, fees: exitFees, debt: debtAtExit, callCost, cash: last.endCash, equity: exitEquity, mip, sponsor: sponsorExit },
      returns: { irr: grossIrr, moic: grossMoic, netIrr: net.irr, netMoic: net.moic, invested: sponsorIn, proceeds: sponsorOut },
      bridge, bridgeTotal: total, balanceError, sourcesUsesError, warnings
    };
  }

  /* Illustrative net-to-LP: annual management fee on invested capital,
     carry on the gain once the hurdle is cleared (full catch-up). */
  function netReturns(flows, r) {
    const out = flows.slice();
    let invested = 0;
    const fees = out.map((f, t) => {
      if (t === 0) { invested = Math.max(0, -f); return 0; }
      const fee = invested * r.mgmtFee;
      invested += Math.max(0, -f);
      return fee;
    });
    for (let t = 0; t < out.length; t++) out[t] -= fees[t];
    const paidIn = -sum(out.map(f => Math.min(0, f)));
    const dist = sum(out.map(f => Math.max(0, f)));
    const profit = dist - paidIn;
    const gross = irr(out);
    if (profit > 0 && gross > r.hurdle) {
      const less = amount => {
        const f = out.slice();
        for (let t = f.length - 1; t >= 0 && amount > 0; t--) {
          const take = Math.min(amount, Math.max(0, f[t]));
          f[t] -= take; amount -= take;
        }
        return f;
      };
      // Full carry, unless that would push investors below the hurdle (catch-up zone).
      let carry = profit * r.carry;
      if (irr(less(carry)) < r.hurdle) {
        let lo = 0, hi = carry;
        for (let i = 0; i < 80; i++) { const mid = (lo + hi) / 2; if (irr(less(mid)) >= r.hurdle) lo = mid; else hi = mid; }
        carry = lo;
      }
      less(carry).forEach((v, t) => { out[t] = v; });
    }
    const inAll = -sum(out.map(f => Math.min(0, f)));
    const outAll = sum(out.map(f => Math.max(0, f)));
    return { irr: irr(out), moic: inAll > 0 ? outAll / inAll : NaN };
  }

  function balanceSheet(cash, nwc, fixed, fees, bal, revolver, equity) {
    const debt = sum(Object.values(bal)) + revolver;
    return { cash, nwc, fixed, fees, debt, revolver, equity, assets: cash + nwc + fixed + fees, liabEquity: debt + equity };
  }

  /* Sensitivity: apply setX/setY to a copy of the inputs and read one output. */
  function grid(inp, xs, ys, setX, setY, metric) {
    return ys.map(y => xs.map(x => {
      const i = clone(inp);
      setX(i, x); setY(i, y);
      const r = run(i);
      return r.sponsorEquity > 0 ? metric(r) : NaN;
    }));
  }

  /* Highest entry multiple that still earns the target gross IRR. */
  function maxEntryMultiple(inp, target) {
    const at = m => { const i = clone(inp); i.deal.entryMultiple = m; return run(i); };
    const ok = m => { const r = at(m); return r.sponsorEquity <= 0 || r.returns.irr >= target; };
    let lo = 0.5, hi = 60;
    if (!ok(lo)) return NaN;
    if (ok(hi)) return Infinity;
    for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (ok(mid)) lo = mid; else hi = mid; }
    return at(lo).sponsorEquity > 0 ? lo : NaN;
  }

  const api = { YEARS, TRANCHES, baseDeal, presets, run, irr, grid, maxEntryMultiple, netReturns, clone };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.LBO = api;
})(typeof window !== 'undefined' ? window : globalThis);
