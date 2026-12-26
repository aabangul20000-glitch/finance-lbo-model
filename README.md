# LBO Model

A leveraged buyout model that runs in the browser. No install, no build step, no server, no data leaves your device.

## Use it

Open `index.html`, or host it free with GitHub Pages:

1. Repository **Settings → Pages**
2. Source: **Deploy from a branch**, branch `main`, folder `/ (root)`, then **Save**
3. After a minute or two it is live at `https://aabangul20000-glitch.github.io/finance-lbo-model/`

Pages on a free GitHub plan needs a public repository.

## What it does

- Sources and uses, income statement, cash flow and a balance sheet that is checked every year
- Term Loan A, Term Loan B, senior notes, PIK notes and a revolver, with floating rates, amortisation and a cash sweep
- Simple growth build or SaaS ARR build (retention, expansion, new logos)
- Downside, base and upside cases side by side
- Add-on acquisitions, cost savings, dividend recap, management rollover and incentive pool
- Gross and illustrative net IRR and MOIC, value creation bridge, exit timing, maximum purchase price, sensitivity tables
- A "Good or bad?" tab that rates each result and explains why
- A paper LBO drill for practice
- Saves your case in the browser, shares it as a link, exports CSV

## Files

| File | Contents |
|---|---|
| `engine.js` | All the maths, no interface code |
| `app.js` | The interface |
| `insights.js` | Rating rules and explanations (edit thresholds here) |
| `index.html`, `styles.css` | Page and styling |
| `tests/engine.test.js` | Checks, run with `node --test tests/engine.test.js` |

## Method and limits

Annual periods. Cash-free, debt-free purchase. Interest is solved iteratively with the cash sweep.
Transaction fees are not tax deducted, add-on EBITDA is held flat, and unamortised fees are not written off at exit.
Not modelled: stub periods, purchase price allocation, deferred taxes, covenants, debt maturities, original issue discount.
Net returns are a simple fee and carry estimate, not a fund waterfall.

All preset companies and assumptions are invented for practice. This is not investment advice.
