/* Interface only. All maths lives in engine.js. */
(function () {
  'use strict';
  const L = window.LBO;
  const $ = s => document.querySelector(s);
  const KEY = 'lbo-model-v1';
  const PRESETS = L.presets();
  const SCEN = ['downside', 'base', 'upside'];
  const cap = s => s[0].toUpperCase() + s.slice(1);

  // ---------- formatting ----------
  const num = (x, d = 1) => {
    if (!isFinite(x)) return 'n/a';
    if (Math.abs(x) < 0.5 / Math.pow(10, d)) x = 0;
    const s = Math.abs(x).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
    return x < 0 ? '(' + s + ')' : s;
  };
  const money = x => isFinite(x) ? '$' + num(x, 0) + 'm' : 'n/a';
  const pct = (x, d = 1) => isFinite(x) ? (x * 100).toFixed(d) + '%' : 'n/a';
  const mult = x => isFinite(x) ? x.toFixed(2) + 'x' : 'n/a';

  // ---------- state ----------
  let presetKey = 'industrial';
  let inp = L.clone(PRESETS[presetKey].inputs);
  let tab = 'overview';

  /* Copy saved values onto a clean template so bad or old data cannot break the model. */
  function merge(target, src) {
    if (!src || typeof src !== 'object') return target;
    for (const k of Object.keys(target)) {
      const t = target[k], s = src[k];
      if (t && typeof t === 'object') merge(t, s);
      else if (typeof t === 'number' && Number.isFinite(s)) target[k] = s;
      else if (typeof t === 'boolean' && typeof s === 'boolean') target[k] = s;
      else if (typeof t === 'string' && typeof s === 'string') target[k] = s;
    }
    return target;
  }
  function restore(saved) {
    if (!saved || !PRESETS[saved.p]) return false;
    presetKey = saved.p;
    inp = merge(L.clone(PRESETS[presetKey].inputs), saved.i);
    if (!SCEN.includes(inp.scenario)) inp.scenario = 'base';
    if (!['simple', 'saas'].includes(inp.mode)) inp.mode = 'simple';
    if (!L.TRANCHES.some(t => t.id === inp.addon.tranche)) inp.addon.tranche = 'tlb';
    return true;
  }
  const encode = () => btoa(JSON.stringify({ p: presetKey, i: inp }));
  function load() {
    try { if (location.hash.length > 1 && restore(JSON.parse(atob(location.hash.slice(1))))) return; } catch (e) { /* bad link */ }
    try { restore(JSON.parse(localStorage.getItem(KEY))); } catch (e) { /* storage unavailable */ }
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify({ p: presetKey, i: inp })); } catch (e) { /* ignore */ } }

  // ---------- input panel ----------
  // [path, label, type, min, max]  type: n number, p percent, x multiple, b checkbox
  const GROUPS = [
    ['Transaction', true, [
      ['company.ltmMargin', 'LTM EBITDA margin', 'p', -50, 90],
      ['deal.entryMultiple', 'Entry multiple (x)', 'n', 1, 60],
      ['scenarios.$.exitMultiple', 'Exit multiple (x)', 'n', 0, 60],
      ['deal.holdYears', 'Exit year (1-7)', 'n', 1, 7],
      ['deal.txnFeePct', 'Deal fees, % of EV', 'p', 0, 10],
      ['deal.finFeePct', 'Financing fees, % of debt', 'p', 0, 10],
      ['deal.finFeeYears', 'Fee amortisation, years', 'n', 1, 10],
      ['deal.exitFeePct', 'Exit fees, % of EV', 'p', 0, 10],
      ['deal.minCash', 'Minimum cash ($m)', 'n', 0, 100000],
      ['deal.rollover', 'Management rollover ($m)', 'n', 0, 1000000]
    ]],
    ['Company', false, [
      ['mode', 'Revenue build', 'mode'],
      ['company.revenue', 'LTM revenue, sets price ($m)', 'n', 1, 1000000],
      ['saas.arr', 'Opening ARR ($m, SaaS)', 'n', 1, 1000000],
      ['saas.servicesPct', 'Services, % of ARR (SaaS)', 'p', 0, 100],
      ['company.daPct', 'D&A, % revenue', 'p', 0, 50],
      ['company.capexPct', 'Capex, % revenue', 'p', 0, 50],
      ['company.nwcPct', 'Working capital, % revenue', 'p', -100, 100],
      ['company.taxRate', 'Tax rate', 'p', 0, 60],
      ['company.interestCap', 'Interest deduction cap, % EBITDA', 'p', 0, 100]
    ]],
    ['Debt', false, [
      ...L.TRANCHES.flatMap(t => [
        ['#', t.name],
        ['debt.' + t.id + '.x', 'Size (x LTM EBITDA)', 'n', 0, 15],
        ['debt.' + t.id + '.floating', 'Floating rate', 'b'],
        ['debt.' + t.id + '.rate', 'Spread or fixed rate', 'p', 0, 40],
        ['debt.' + t.id + '.amort', 'Amortisation per year', 'p', 0, 100],
        ['debt.' + t.id + '.sweep', 'Takes cash sweep', 'b'],
        ['debt.' + t.id + '.callPremium', 'Prepayment premium at exit', 'p', 0, 20]
      ]),
      ['#', 'Revolver'],
      ['debt.revolver.commitment', 'Commitment ($m)', 'n', 0, 100000],
      ['debt.revolver.spread', 'Spread over base rate', 'p', 0, 20],
      ['debt.revolver.undrawnFee', 'Undrawn fee', 'p', 0, 5],
      ['#', 'Cash'],
      ['debt.sweepPct', 'Excess cash swept', 'p', 0, 100],
      ['debt.cashYield', 'Interest earned on cash', 'p', 0, 20],
      ['debt.avgInterest', 'Interest on average balance', 'b']
    ]],
    ['Value creation levers', false, [
      ['#', 'Add-on acquisitions'],
      ['addon.multiple', 'Purchase multiple (x)', 'n', 0, 40],
      ['addon.debtPct', 'Debt funded', 'p', 0, 100],
      ['addon.feePct', 'Fees, % of price', 'p', 0, 15],
      ['addon.tranche', 'Borrowed under', 'tranche'],
      ['#', 'Cost savings'],
      ['savings.runRate', 'Run-rate savings ($m)', 'n', 0, 100000],
      ['savings.costToAchieve', 'One-time cost per $1 saved', 'n', 0, 5],
      ['#', 'Dividend recap'],
      ['recap.year', 'Year (0 = none)', 'n', 0, 6],
      ['recap.leverage', 'Re-lever to (x EBITDA)', 'n', 0, 12]
    ]],
    ['Fund economics', false, [
      ['returns.mip', 'Management pool, % of gain', 'p', 0, 30],
      ['returns.mipHurdle', 'Pool hurdle (x invested)', 'n', 0, 5],
      ['returns.mgmtFee', 'Fund management fee', 'p', 0, 5],
      ['returns.carry', 'Carried interest', 'p', 0, 40],
      ['returns.hurdle', 'Carry hurdle IRR', 'p', 0, 30]
    ]]
  ];

  const resolve = path => path.replace('$', inp.scenario).split('.');
  const get = path => resolve(path).reduce((o, k) => o[k], inp);
  function set(path, v) {
    const keys = resolve(path), last = keys.pop();
    keys.reduce((o, k) => o[k], inp)[last] = v;
  }
  const shown = (v, type) => type === 'p' ? +(v * 100).toFixed(4) : +(+v).toFixed(4);

  function control([path, label, type, min, max]) {
    if (path === '#') return '<div class="sub">' + label + '</div>';
    const v = get(path), id = 'f-' + path;
    let el;
    if (type === 'b') el = `<input type="checkbox" id="${id}" data-path="${path}" data-type="b" ${v ? 'checked' : ''}>`;
    else if (type === 'mode' || type === 'tranche') {
      const opts = type === 'mode' ? [['simple', 'Growth %'], ['saas', 'SaaS ARR']] : L.TRANCHES.map(t => [t.id, t.name]);
      el = `<select id="${id}" data-path="${path}" data-type="s">` + opts.map(o => `<option value="${o[0]}" ${o[0] === v ? 'selected' : ''}>${o[1]}</option>`).join('') + '</select>';
    } else el = `<input type="number" step="any" id="${id}" data-path="${path}" data-type="${type}" data-min="${min}" data-max="${max}" value="${shown(v, type)}">`;
    return `<div class="field"><label for="${id}">${label}${type === 'p' && !label.includes('%') ? ' (%)' : ''}</label>${el}</div>`;
  }
  function renderInputs() {
    const open = [...document.querySelectorAll('#inputs details')].map(d => d.open);
    $('#inputs').innerHTML = GROUPS.map(([title, def, fields], i) =>
      `<details ${(open.length ? open[i] : def) ? 'open' : ''}><summary>${title}</summary>` +
      (title === 'Debt' ? '<p class="hint">Floating tranches and the revolver pay the base rate (Debt tab) plus spread.</p>' : '') +
      fields.map(control).join('') + '</details>').join('');
  }

  /* Read a typed value; null while the field is blank or half typed. */
  function read(el) {
    const type = el.dataset.type;
    if (type === 'b') return el.checked;
    if (type === 's') return el.value;
    const raw = parseFloat(el.value);
    if (!Number.isFinite(raw)) return null;
    let v = Math.min(+el.dataset.max, Math.max(+el.dataset.min, raw));
    return type === 'p' ? v / 100 : v;
  }

  // ---------- building blocks ----------
  const card = (title, body) => `<div class="card">${title ? '<h2>' + title + '</h2>' : ''}${body}</div>`;
  /* rows: [label, values[], formatter, class] or ['Heading'] */
  function table(head, rows) {
    return '<div class="scroll"><table><thead><tr>' + head.map(h => '<th>' + h + '</th>').join('') + '</tr></thead><tbody>' +
      rows.map(r => r.length === 1 ? `<tr class="head"><td colspan="${head.length}">${r[0]}</td></tr>`
        : `<tr class="${r[3] || ''}"><td>${r[0]}</td>` + r[1].map(v => '<td>' + (r[2] || num)(v) + '</td>').join('') + '</tr>').join('') +
      '</tbody></table></div>';
  }
  const yearHead = r => ['$m'].concat(r.years.map(y => 'Year ' + y.year));
  const col = (r, f) => r.years.map(f);

  function gridInput(label, path, type, min, max, years) {
    return `<tr><td>${label}</td>` + Array.from({ length: years }, (_, t) =>
      `<td><input type="number" step="any" data-path="${path}.${t}" data-type="${type}" data-min="${min}" data-max="${max}" value="${shown(get(path + '.' + t), type)}" aria-label="${label}, year ${t + 1}"></td>`).join('') + '</tr>';
  }

  function barChart(labels, series) {
    const W = 600, H = 220, pad = 24;
    const all = series.flatMap(s => s.values).concat(0);
    const max = Math.max(...all), min = Math.min(...all), span = max - min || 1;
    const y = v => pad + (max - v) / span * (H - 2 * pad);
    const group = W / labels.length, bw = group * 0.7 / series.length;
    let out = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${series.map(s => s.name).join(' and ')} by year">`;
    labels.forEach((l, i) => {
      series.forEach((s, j) => {
        const v = s.values[i], x = i * group + group * 0.15 + j * bw;
        out += `<rect x="${x}" y="${Math.min(y(v), y(0))}" width="${bw - 3}" height="${Math.max(1, Math.abs(y(v) - y(0)))}" style="fill:var(${s.color})"><title>${s.name} ${l}: ${num(v)}</title></rect>`;
        out += `<text x="${x + (bw - 3) / 2}" y="${v >= 0 ? y(v) - 4 : y(v) + 12}" text-anchor="middle">${num(v, 0)}</text>`;
      });
      out += `<text x="${i * group + group / 2}" y="${H - 4}" text-anchor="middle">${l}</text>`;
    });
    out += `<line x1="0" x2="${W}" y1="${y(0)}" y2="${y(0)}" style="stroke:var(--line)"/></svg>`;
    return out + '<p class="hint">' + series.map(s => `<span style="color:var(${s.color})">■</span> ${s.name}`).join(' &nbsp; ') + '</p>';
  }

  function bridgeChart(r) {
    const items = r.bridge.filter(b => Math.abs(b[1]) > 0.05).concat([['Total value created', r.bridgeTotal]]);
    const W = 460, row = 24, label = 210, max = Math.max(...items.map(b => Math.abs(b[1])), 1);
    const room = (W - label - 70) / 2, mid = label + room;
    return `<svg viewBox="0 0 ${W} ${items.length * row}" role="img" aria-label="Value creation bridge">` + items.map((b, i) => {
      const w = Math.abs(b[1]) / max * room, up = b[1] >= 0, y = i * row;
      return `<text x="0" y="${y + 15}">${b[0]}</text><rect x="${up ? mid : mid - w}" y="${y + 4}" width="${w}" height="15" style="fill:var(${up ? '--good' : '--bad'})"/>` +
        `<text x="${up ? mid + w + 5 : mid + 5}" y="${y + 15}">${num(b[1], 0)}</text>`;
    }).join('') + '</svg>';
  }

  function sensitivity(title, note, xs, ys, setX, setY, fx, fy, metric, fmt, here) {
    const g = L.grid(inp, xs, ys, setX, setY, metric);
    return card(title, '<div class="scroll"><table><thead><tr><th>' + note + '</th>' + xs.map(x => '<th>' + fx(x) + '</th>').join('') + '</tr></thead><tbody>' +
      ys.map((y, j) => `<tr><td>${fy(y)}</td>` + g[j].map((v, i) =>
        `<td class="${here && here(xs[i], ys[j]) ? 'mark' : ''}">${fmt(v)}</td>`).join('') + '</tr>').join('') + '</tbody></table></div>');
  }
  const around = (c, step, n = 2, min = 0) => Array.from({ length: 2 * n + 1 }, (_, i) => +(c + (i - n) * step).toFixed(4)).filter(v => v >= min);

  // ---------- tabs ----------
  const VIEWS = {
    overview(r) {
      const two = list => '<div class="scroll"><table><thead><tr><th></th><th>$m</th><th>% of total</th></tr></thead><tbody>' +
        list.map(x => `<tr><td>${x[0]}</td><td>${num(x[1])}</td><td>${pct(x[1] / r.totalUses)}</td></tr>`).join('') +
        `<tr class="total"><td>Total</td><td>${num(r.totalUses)}</td><td>100.0%</td></tr></tbody></table></div>`;
      const all = SCEN.map(s => L.run(inp, s));
      const compare = table(['Scenario'].concat(SCEN.map(cap)), [
        ['Exit year EBITDA', all.map(a => a.exit.ebitda)],
        ['Exit multiple', all.map(a => a.exit.multiple), mult],
        ['Exit equity', all.map(a => a.exit.equity)],
        ['Gross IRR', all.map(a => a.returns.irr), pct],
        ['Gross MOIC', all.map(a => a.returns.moic), mult],
        ['Net IRR (illustrative)', all.map(a => a.returns.netIrr), pct],
        ['Peak leverage', all.map(a => Math.max(a.totalDebt / a.ltm.ebitda, ...a.years.map(y => y.stats.leverage))), mult]
      ]);
      return '<div class="cols">' + card('Sources', two(r.sources)) + card('Uses', two(r.uses)) + '</div>' +
        card('Scenarios side by side', compare) +
        '<div class="cols">' + card('EBITDA and debt', barChart(r.years.map(y => 'Y' + y.year), [
          { name: 'Adj. EBITDA', color: '--accent', values: col(r, y => y.adjEbitda) },
          { name: 'Total debt', color: '--muted', values: col(r, y => y.bs.debt) }
        ])) + card('Where the value comes from ($m)', bridgeChart(r)) + '</div>';
    },

    learn(r) {
      const t = L.insights(inp, r, L.run(inp, 'downside'));
      const badge = v => `<span class="badge ${v}">${{ good: '✓ Good', ok: '! Borderline', bad: '✗ Bad' }[v]}</span>`;
      const block = (rating, title, text, rule) => `<div class="lesson ${rating}">${badge(rating)} <b>${title}</b><p>${text}</p>${rule ? '<p class="hint">' + rule + '</p>' : ''}</div>`;
      const count = v => t.items.filter(i => i.rating === v).length;
      return card('What the combination tells you', t.lessons.map(l => block(l.rating, l.title, l.text)).join('') || '<p>No special pattern in this case.</p>') +
        card('Metric by metric: ' + count('good') + ' good, ' + count('ok') + ' borderline, ' + count('bad') + ' bad',
          t.items.map(i => block(i.rating, i.name + ': ' + i.value, i.why, i.rule)).join('')) +
        card('', '<p class="hint">These are common rules of thumb for learning, not fixed standards. What counts as good varies by industry, interest rates and fund. Change an assumption and watch the ratings move.</p>');
    },

    operating(r) {
      const H = 7, head = ['Assumption (' + cap(inp.scenario) + ')'].concat(Array.from({ length: H }, (_, i) => 'Year ' + (i + 1)));
      const sc = 'scenarios.$.';
      const drivers = inp.mode === 'saas'
        ? gridInput('Gross retention (%)', sc + 'grossRet', 'p', 0, 100, H) + gridInput('Expansion (%)', sc + 'expansion', 'p', 0, 100, H) +
          gridInput('New logo ARR ($m)', sc + 'newArr', 'n', 0, 100000, H)
        : gridInput('Revenue growth (%)', sc + 'growth', 'p', -90, 200, H);
      const form = '<div class="scroll"><table><thead><tr>' + head.map(h => '<th>' + h + '</th>').join('') + '</tr></thead><tbody>' +
        drivers + gridInput('EBITDA margin (%)', sc + 'margin', 'p', -90, 90, H) +
        gridInput('Add-on EBITDA acquired ($m)', 'addon.ebitda', 'n', 0, 100000, H) +
        gridInput('Cost savings phase-in (%)', 'savings.phase', 'p', 0, 100, H) + '</tbody></table></div>';
      let arr = '';
      if (inp.mode === 'saas') arr = card('ARR build', table(yearHead(r), [
        ['Opening ARR', col(r, y => y.arr.beg)], ['New logos', col(r, y => y.arr.newLogo)],
        ['Expansion', col(r, y => y.arr.expansion)], ['Churn', col(r, y => -y.arr.churn)],
        ['Closing ARR', col(r, y => y.arr.end), num, 'total'],
        ['Net revenue retention', col(r, y => y.arr.nrr), pct]
      ]));
      return card('Operating drivers (blue values are editable)', form) + arr + card('Revenue to EBITDA', table(yearHead(r), [
        ['Organic revenue', col(r, y => y.organicRevenue)], ['Add-on revenue', col(r, y => y.addonRevenue)],
        ['Total revenue', col(r, y => y.revenue), num, 'total'], ['Growth', col(r, y => y.growth), pct],
        ['Organic EBITDA', col(r, y => y.organicEbitda)], ['Add-on EBITDA', col(r, y => y.addonEbitda)], ['Cost savings', col(r, y => y.savings)],
        ['Adjusted EBITDA', col(r, y => y.adjEbitda), num, 'total'], ['One-time costs', col(r, y => -y.oneTime)],
        ['Reported EBITDA', col(r, y => y.ebitda), num, 'total'], ['Margin', col(r, y => y.margin), pct]
      ]));
    },

    statements(r) {
      const bsHead = ['$m', 'Close'].concat(r.years.map(y => 'Year ' + y.year));
      const bs = f => [f(r.openingBS)].concat(col(r, y => f(y.bs)));
      const ok = r.balanceError < 1e-6;
      return card('Income statement', table(yearHead(r), [
        ['Revenue', col(r, y => y.revenue)], ['EBITDA', col(r, y => y.ebitda)], ['D&A', col(r, y => -y.da)],
        ['EBIT', col(r, y => y.ebit), num, 'total'], ['Cash interest', col(r, y => -y.cashInterest)], ['PIK interest', col(r, y => -y.pikInterest)],
        ['Financing fee amortisation', col(r, y => -y.feeAmort)], ['Prepayment premiums', col(r, y => -y.premium)], ['Interest income', col(r, y => y.interestIncome)],
        ['Pre-tax income', col(r, y => y.ebt), num, 'total'], ['Tax', col(r, y => -y.tax)], ['Net income', col(r, y => y.netIncome), num, 'total']
      ])) + card('Cash flow', table(yearHead(r), [
        ['Net income', col(r, y => y.netIncome)], ['D&A', col(r, y => y.da)], ['Non-cash interest and fees', col(r, y => y.pikInterest + y.feeAmort)],
        ['Change in working capital', col(r, y => -y.dNwc)], ['Cash from operations', col(r, y => y.cfo), num, 'total'],
        ['Capex', col(r, y => -y.capex)], ['Free cash flow', col(r, y => y.fcf), num, 'total'],
        ['Mandatory repayment', col(r, y => -y.mandatory)], ['Cash sweep', col(r, y => -y.sweep)],
        ['Revolver drawn (repaid)', col(r, y => y.revDraw - y.revRepay)],
        ['Opening cash', col(r, y => y.begCash)], ['Closing cash', col(r, y => y.endCash), num, 'total'],
        ['Acquisitions and recaps (funded at source)'],
        ['Add-on price and fees', col(r, y => -(y.addPrice + y.addFees))], ['New add-on debt', col(r, y => y.addDebt)], ['New sponsor and rollover equity', col(r, y => y.addEquity)],
        ['Recap debt', col(r, y => y.recapDebt)], ['Recap fees', col(r, y => -y.recapFee)], ['Dividend', col(r, y => -y.dividend)]
      ])) + card('Balance sheet', table(bsHead, [
        ['Cash', bs(b => b.cash)], ['Net working capital', bs(b => b.nwc)], ['PP&E, goodwill and other', bs(b => b.fixed)], ['Capitalised financing fees', bs(b => b.fees)],
        ['Total assets', bs(b => b.assets), num, 'total'], ['Debt', bs(b => b.debt)], ['Shareholders equity', bs(b => b.equity)],
        ['Liabilities and equity', bs(b => b.liabEquity), num, 'total'], ['Difference', bs(b => b.assets - b.liabEquity)]
      ]) + `<p class="check ${ok ? '' : 'bad'}">${ok ? '✓ Balance sheet balances in every period' : '✗ Balance sheet does not balance'}</p>`);
    },

    debt(r) {
      const H = 7;
      const rates = '<div class="scroll"><table><thead><tr><th></th>' + Array.from({ length: H }, (_, i) => '<th>Year ' + (i + 1) + '</th>').join('') +
        '</tr></thead><tbody>' + gridInput('Base rate, e.g. SOFR (%)', 'debt.baseRate', 'p', 0, 25, H) + '</tbody></table></div>';
      const stats = table(yearHead(r), [
        ['Total debt / EBITDA', col(r, y => y.stats.leverage), mult], ['Net debt / EBITDA', col(r, y => y.stats.netLeverage), mult],
        ['EBITDA / cash interest', col(r, y => y.stats.coverage), mult], ['Fixed charge cover', col(r, y => y.stats.fccr), mult],
        ['Debt paid down since close', col(r, y => y.stats.paydown), pct]
      ]);
      const sched = r.years[0].tranches.map((t, k) => {
        if (r.years.every(y => y.tranches[k].beg + y.tranches[k].end < 0.001)) return '';
        const c = f => col(r, y => f(y.tranches[k]));
        return card(t.name, table(yearHead(r), [
          ['Opening', c(x => x.beg)], ['Mandatory', c(x => -x.mandatory)], ['Sweep', c(x => -x.sweep)], ['PIK accrued', c(x => x.pik)],
          ['Recap borrowing', c(x => x.recap)], ['Closing', c(x => x.end), num, 'total'], ['Interest', c(x => x.interest)], ['Rate', c(x => x.rate), pct]
        ]));
      }).join('');
      return card('Base rate curve', rates) + card('Credit statistics', stats) + sched + card('Revolver', table(yearHead(r), [
        ['Opening', col(r, y => y.revolver.beg)], ['Drawn', col(r, y => y.revolver.draw)], ['Repaid', col(r, y => -y.revolver.repay)],
        ['Closing', col(r, y => y.revolver.end), num, 'total'], ['Interest and undrawn fee', col(r, y => y.revolver.interest + y.revolver.undrawnFee)]
      ]));
    },

    returns(r) {
      const x = r.exit;
      const waterfall = table(['Exit in year ' + x.year, '$m'], [
        ['Exit EBITDA', [x.ebitda]], ['Enterprise value', [x.ev], num, 'total'], ['Exit fees', [-x.fees]], ['Debt repaid', [-x.debt]],
        ['Prepayment premiums', [-x.callCost]], ['Cash', [x.cash]], ['Equity value (floor of zero)', [x.equity], num, 'total'],
        ['Management incentive', [-x.mip]], ['Sponsor share at exit', [x.sponsor], num, 'total']
      ]);
      const flows = table([''].concat(r.flows.map((_, i) => i ? 'Year ' + i : 'Close')), [['Sponsor cash flow', r.flows]]);
      const summary = table(['', 'Gross', 'Net (illustrative)'], [
        ['IRR', [r.returns.irr, r.returns.netIrr], pct], ['MOIC', [r.returns.moic, r.returns.netMoic], mult]
      ]);
      const maxes = table(['Target gross IRR', 'Highest entry multiple', 'Implied price'], [0.15, 0.2, 0.25, 0.3].map(t => {
        const m = L.maxEntryMultiple(inp, t);
        return [pct(t, 0), [m, m * r.ltm.ebitda], v => v === m ? mult(v) : money(v)];
      }));
      // Exit in each year, holding everything else constant.
      const byYear = [1, 2, 3, 4, 5, 6, 7].map(h => { const i = L.clone(inp); i.deal.holdYears = h; return L.run(i); });
      const timing = table(['Exit year'].concat(byYear.map((_, i) => 'Year ' + (i + 1))), [
        ['Gross IRR', byYear.map(a => a.returns.irr), pct], ['Gross MOIC', byYear.map(a => a.returns.moic), mult]
      ]);
      const sc = inp.scenario, d = inp.deal, exit = inp.scenarios[sc].exitMultiple;
      const entryAxis = around(d.entryMultiple, 1, 2, 1), exitAxis = around(exit, 1, 2, 1);
      const setEntry = (i, v) => { i.deal.entryMultiple = v; }, setExit = (i, v) => { i.scenarios[sc].exitMultiple = v; };
      const x1 = v => v.toFixed(1) + 'x', delta = v => (v >= 0 ? '+' : '') + (v * 100).toFixed(1) + ' pts';
      const at = (a, b) => (cx, cy) => Math.abs(cx - a) < 1e-9 && Math.abs(cy - b) < 1e-9;
      const grids =
        sensitivity('IRR: entry vs exit multiple', 'Entry ↓ Exit →', exitAxis, entryAxis, setExit, setEntry, x1, x1, a => a.returns.irr, pct, at(exit, d.entryMultiple)) +
        sensitivity('MOIC: entry vs exit multiple', 'Entry ↓ Exit →', exitAxis, entryAxis, setExit, setEntry, x1, x1, a => a.returns.moic, mult, at(exit, d.entryMultiple)) +
        sensitivity('IRR: Term Loan B size vs entry multiple', 'Entry ↓ TLB →', around(inp.debt.tlb.x, 0.5), entryAxis,
          (i, v) => { i.debt.tlb.x = v; }, setEntry, x1, x1, a => a.returns.irr, pct, at(inp.debt.tlb.x, d.entryMultiple)) +
        sensitivity(inp.mode === 'saas' ? 'IRR: expansion vs margin (all years)' : 'IRR: growth vs margin (all years)', inp.mode === 'saas' ? 'Margin ↓ Expansion →' : 'Margin ↓ Growth →',
          around(0, 0.02, 2, -1), around(0, 0.02, 2, -1),
          (i, v) => { const s = i.scenarios[sc], k = i.mode === 'saas' ? 'expansion' : 'growth'; s[k] = s[k].map(g => g + v); },
          (i, v) => { const s = i.scenarios[sc]; s.margin = s.margin.map(m => m + v); },
          delta, delta, a => a.returns.irr, pct, at(0, 0));
      return '<div class="cols">' + card('Returns', summary) + card('Exit waterfall', waterfall) + '</div>' +
        card('Sponsor cash flows', flows) + card('Returns by exit year', timing) +
        card('Maximum price you can pay', maxes + '<p class="hint">Debt stays at the same multiple of EBITDA; extra price is funded with equity.</p>') +
        '<div class="cols">' + grids + '</div>';
    },

    practice() { return practiceView(); },

    guide() {
      return card('How to use this model', `<div class="guide">
        <ol>
          <li>Pick a deal type at the top, then a scenario.</li>
          <li>Edit assumptions on the left and year-by-year drivers on the Operating model tab.</li>
          <li>Open <b>Good or bad?</b> to see each result rated and explained.</li>
          <li>Read IRR and MOIC at the top. Use Returns to see what drives them and how much you could pay.</li>
          <li>Copy link saves your exact case into the address. Your last case is also remembered in this browser.</li>
        </ol>
        <h2>Method</h2>
        <ul>
          <li>Cash-free, debt-free purchase. Enterprise value = LTM EBITDA × entry multiple. Sponsor equity is the plug in sources and uses.</li>
          <li>Each year: revenue → EBITDA → interest and tax → free cash flow → mandatory repayment → revolver → cash sweep in order TLA, TLB, Notes, PIK (only tranches marked for sweep).</li>
          <li>Interest and the cash sweep depend on each other, so the model iterates until they agree.</li>
          <li>Interest deductions are capped at a share of EBITDA, with the excess and any tax losses carried forward.</li>
          <li>Add-ons close at the start of a year and their EBITDA is then held flat. Recaps happen at year end.</li>
          <li>IRR uses annual cash flows. Management incentive is paid on gains above the hurdle.</li>
        </ul>
        <h2>Simplifications to know about</h2>
        <ul>
          <li>Annual periods, no stub periods or mid-year dating.</li>
          <li>No purchase price allocation, deferred taxes, covenants, debt maturities or original issue discount.</li>
          <li>Net returns are a rough fee and carry estimate, not a fund waterfall.</li>
        </ul></div>`);
    }
  };

  // ---------- practice drill (paper LBO) ----------
  let drill = null, verdict = '';
  const pick = a => a[Math.floor(Math.random() * a.length)];
  function newDrill() {
    const e0 = pick([50, 80, 100, 120, 150, 200]), entry = pick([7, 8, 9, 10, 11, 12]), lev = pick([4, 4.5, 5, 6]);
    const e1 = Math.round(e0 * pick([1.2, 1.3, 1.5, 1.6, 1.8])), exit = entry + pick([-1, 0, 0, 1]);
    const fcf = Math.round(e0 * pick([1.5, 2, 2.5, 3]));
    const eq0 = e0 * (entry - lev), debt1 = e0 * lev - fcf, eq1 = e1 * exit - debt1;
    drill = { e0, entry, lev, e1, exit, fcf, eq0, debt1, eq1, moic: eq1 / eq0, irr: Math.pow(eq1 / eq0, 0.2) - 1 };
    verdict = '';
  }
  function practiceView() {
    if (!drill) newDrill();
    const q = drill;
    return card('Paper LBO drill', `<p>You buy a business with <b>$${q.e0}m</b> of EBITDA at <b>${q.entry}x</b>, funded with <b>${q.lev}x</b> debt and the rest equity.
      After <b>5 years</b> EBITDA is <b>$${q.e1}m</b>. Cumulative free cash flow of <b>$${q.fcf}m</b> all goes to the debt (any excess stays as cash).
      You sell at <b>${q.exit}x</b>. Ignore fees.</p>
      <p><label>MOIC (x) <input id="g-moic" type="number" step="any" style="width:90px"></label>
         <label>IRR (%) <input id="g-irr" type="number" step="any" style="width:90px"></label>
         <button id="g-check">Check</button> <button id="g-new">New question</button></p>
      <div id="g-out">${verdict}</div>
      <p class="hint">Within 0.1x and 2 points counts as right. Rule of thumb over 5 years: 2.0x ≈ 15%, 2.5x ≈ 20%, 3.0x ≈ 25%.</p>`);
  }
  function checkDrill() {
    const m = parseFloat($('#g-moic').value), i = parseFloat($('#g-irr').value), q = drill;
    if (!Number.isFinite(m) || !Number.isFinite(i)) { $('#g-out').textContent = 'Enter both answers first.'; return; }
    const mark = good => good ? '<span class="pos">✓ right</span>' : '<span class="neg">✗ not quite</span>';
    verdict = `<p>MOIC ${mark(Math.abs(m - q.moic) <= 0.1)}: ${mult(q.moic)} &nbsp; IRR ${mark(Math.abs(i / 100 - q.irr) <= 0.02)}: ${pct(q.irr)}</p>
      <ol><li>Entry: EV ${money(q.e0 * q.entry)}, debt ${money(q.e0 * q.lev)}, equity ${money(q.eq0)}</li>
      <li>Exit: EV ${money(q.e1 * q.exit)}, net debt ${money(q.debt1)}, equity ${money(q.eq1)}</li>
      <li>MOIC = ${num(q.eq1, 0)} / ${num(q.eq0, 0)}; IRR = MOIC^(1/5) − 1</li></ol>`;
    $('#g-out').innerHTML = verdict;
  }

  // ---------- render ----------
  let result = null;
  function renderResults() {
    const active = document.activeElement, keep = active && active.closest('#view') && active.dataset.path;
    const r = result = L.run(inp);
    const lev = r.totalDebt / r.ltm.ebitda;
    const kpis = [
      ['Gross IRR', pct(r.returns.irr), 'Net ' + pct(r.returns.netIrr)],
      ['Gross MOIC', mult(r.returns.moic), 'Exit in year ' + r.exit.year],
      ['Enterprise value', money(r.ev), mult(inp.deal.entryMultiple) + ' of ' + money(r.ltm.ebitda) + ' EBITDA'],
      ['Sponsor equity', money(r.sponsorEquity), pct(r.sponsorEquity / r.totalUses) + ' of total uses'],
      ['Sponsor proceeds', money(r.returns.proceeds), 'Exit and dividends'],
      ['Entry leverage', mult(lev), 'Exit ' + mult(r.years[r.years.length - 1].stats.leverage)]
    ];
    $('#kpis').innerHTML = kpis.map(k => `<div class="kpi"><span>${k[0]}</span><b>${k[1]}</b><small>${k[2]}</small></div>`).join('');
    $('#alerts').innerHTML = [...new Set(r.warnings)].map(w => `<div class="alert">${w}</div>`).join('');
    const scroll = window.scrollY;
    $('#view').innerHTML = VIEWS[tab](r);
    if (keep) { const el = document.querySelector(`#view [data-path="${keep}"]`); if (el) el.focus({ preventScroll: true }); }
    window.scrollTo(0, scroll);
    save();
  }
  function renderAll() {
    $('#preset').value = presetKey;
    document.querySelectorAll('#scenarios button').forEach(b => b.classList.toggle('on', b.dataset.s === inp.scenario));
    document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
    renderInputs();
    renderResults();
  }

  // ---------- export ----------
  function csv() {
    const r = result, rows = [['LBO model', PRESETS[presetKey].name, cap(r.scenario)], []];
    const line = (l, f) => rows.push([l].concat(r.years.map(f).map(v => +(+v).toFixed(4))));
    rows.push(['Sources']); r.sources.forEach(s => rows.push(s));
    rows.push(['Uses']); r.uses.forEach(s => rows.push(s));
    rows.push([], ['$m'].concat(r.years.map(y => 'Year ' + y.year)));
    ['revenue', 'adjEbitda', 'ebitda', 'da', 'ebit', 'cashInterest', 'pikInterest', 'feeAmort', 'interestIncome', 'ebt', 'tax', 'netIncome', 'dNwc', 'capex', 'fcf', 'mandatory', 'sweep', 'revDraw', 'revRepay', 'endCash', 'dividend']
      .forEach(k => line(k, y => y[k]));
    r.years[0].tranches.forEach((t, k) => line(t.name + ' closing', y => y.tranches[k].end));
    line('Revolver closing', y => y.revolver.end);
    line('Leverage', y => y.stats.leverage);
    rows.push([], ['Gross IRR', r.returns.irr], ['Gross MOIC', r.returns.moic], ['Net IRR', r.returns.netIrr], ['Net MOIC', r.returns.netMoic]);
    const q = v => /[",\n]/.test(v) ? '"' + String(v).replace(/"/g, '""') + '"' : v;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([rows.map(x => x.map(q).join(',')).join('\n')], { type: 'text/csv' }));
    a.download = 'lbo-' + presetKey + '-' + r.scenario + '.csv';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // ---------- events ----------
  function init() {
    load();
    $('#preset').innerHTML = Object.entries(PRESETS).map(([k, p]) => `<option value="${k}">${p.name}</option>`).join('');
    $('#preset').addEventListener('change', e => { presetKey = e.target.value; inp = L.clone(PRESETS[presetKey].inputs); history.replaceState(null, '', location.pathname + location.search); renderAll(); });
    $('#scenarios').addEventListener('click', e => { if (e.target.dataset.s) { inp.scenario = e.target.dataset.s; renderAll(); } });
    $('#tabs').addEventListener('click', e => { if (e.target.dataset.tab) { tab = e.target.dataset.tab; renderAll(); } });
    $('#reset').addEventListener('click', () => { inp = L.clone(PRESETS[presetKey].inputs); history.replaceState(null, '', location.pathname + location.search); renderAll(); });
    $('#export').addEventListener('click', csv);
    $('#share').addEventListener('click', e => {
      history.replaceState(null, '', '#' + encode());
      const done = text => { e.target.textContent = text; setTimeout(() => { e.target.textContent = 'Copy link'; }, 2000); };
      if (navigator.clipboard) navigator.clipboard.writeText(location.href).then(() => done('Copied'), () => done('Copy from address bar'));
      else done('Copy from address bar');
    });
    // "change" fires on Enter or leaving a field, so typing is never interrupted.
    document.addEventListener('change', e => {
      const el = e.target;
      if (!el.dataset.path) return;
      let v = read(el);
      if (v === null) { el.value = shown(get(el.dataset.path), el.dataset.type); return; }
      if (['deal.holdYears', 'deal.finFeeYears', 'recap.year'].includes(el.dataset.path)) v = Math.round(v);
      set(el.dataset.path, v);
      if (el.type === 'number') el.value = shown(v, el.dataset.type);
      // Wait a tick so a Tab key press lands on the next field before redrawing.
      setTimeout(renderResults, 0);
    });
    $('#view').addEventListener('click', e => {
      if (e.target.id === 'g-check') checkDrill();
      if (e.target.id === 'g-new') { newDrill(); renderResults(); }
    });
    // A link pasted into an open tab should load too.
    window.addEventListener('hashchange', () => { load(); renderAll(); });
    renderAll();
  }
  init();
})();
