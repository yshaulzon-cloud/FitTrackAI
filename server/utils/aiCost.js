// What the photo scans cost, worked out from the token counts every Anthropic response reports.
//
// Prices are USD per million tokens (Anthropic's price list, checked 2026-12-12). They are kept as
// nano-dollars per token (1 USD per MTok = 1000 nano-dollars per token) so adding thousands of scans
// together never drifts. The real bill is the Anthropic Console's: this number is the same arithmetic done
// by us, so the two should agree to the cent. If Anthropic changes a price, change it here and say so in
// the report's `prices` field.
//
// Haiku 5.5 costs more above 100K prompt tokens; a photo scan is ~2K, so that tier is never reached.
const MODEL_PRICES = {
  'claude-haiku-5-5': { inputPerMTok: 0.10, outputPerMTok: 0.50 },
};

const NANO = 1e9;
const nano = (usdPerMTok) => Math.round(usdPerMTok * 1000);

// usage = the `usage` object of a Messages response. Cache fields are 0/absent today (no caching is used)
// but are priced anyway (reads 0.1x, writes 1.25x of the input price) so turning caching on later stays exact.
// → whole nano-dollars.
function costNano(model, usage) {
  const price = MODEL_PRICES[model];
  if (!price) throw new Error(`No price for model ${model}`);
  const input = nano(price.inputPerMTok);
  const output = nano(price.outputPerMTok);
  const u = usage || {};
  return Math.round(
    (u.input_tokens || 0) * input
    + (u.output_tokens || 0) * output
    + (u.cache_read_input_tokens || 0) * input * 0.1
    + (u.cache_creation_input_tokens || 0) * input * 1.25
  );
}

const nanoToUsd = (n) => n / NANO;

module.exports = { MODEL_PRICES, costNano, nanoToUsd };
