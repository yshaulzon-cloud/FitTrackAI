// Where the downloaded source files live (outside the repo; see docs/food-sources.md).
// Override with FOOD_SOURCES_DIR. Loader tests skip themselves when the folder is absent,
// so `npm test` on a machine without the downloads (or on Render) is unaffected.
const fs = require('fs');
const path = require('path');

const ROOT = process.env.FOOD_SOURCES_DIR || 'C:/areto-tools/food-sources';

function sourceDir(...parts) { return path.join(ROOT, ...parts); }
function haveSource(...parts) { return fs.existsSync(sourceDir(...parts)); }

module.exports = { ROOT, sourceDir, haveSource };
