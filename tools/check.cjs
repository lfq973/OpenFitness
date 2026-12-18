// Validate JSON with exactly the same code that the two apps use.
'use strict';
const fs = require('node:fs'),
  path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const web = (...parts) => path.join(root, 'web', ...parts);
const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const config = read(web('config.json'));
const catalog = read(web('exercises/library.json'));
const Plan = require('../web/plan.js').create(read(web('plans/schema.json')), catalog);

function checkConfig(c) {
  assert(
    /^[\p{L}\p{N}][\p{L}\p{N} _-]{0,29}$/u.test(c.name),
    'Use up to 30 letters, digits, spaces, _ or - for the app name'
  );
  assert(/^\d+\.\d+\.\d+$/.test(c.version), 'Use a three-part version');
  assert(/^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+$/.test(c.androidId), 'Check androidId');
  assert(c.templates.includes(c.defaultPlan), 'Missing default plan');
  assert.equal(new Set(c.templates).size, c.templates.length, 'Duplicate template');
  assert(
    c.themes.some((t) => t.id === c.defaultTheme),
    'Missing default theme'
  );
  assert.equal(new Set(c.themes.map((t) => t.id)).size, c.themes.length, 'Duplicate theme');
  for (const t of c.themes) {
    assert(
      /^[a-z][a-z0-9_-]*$/.test(t.id) && /^#[0-9a-f]{6}$/i.test(t.accent) && Number.isFinite(t.hue),
      'Check theme ' + t.id
    );
  }
  for (const id of c.templates) {
    assert(/^[a-zA-Z][a-zA-Z0-9_-]{0,47}$/.test(id));
    const p = Plan.validate(fs.readFileSync(web('plans', id + '.json'), 'utf8'));
    assert.equal(id, p.id, 'Template filename must match the id');
  }
}
function show(p) {
  const start = '2028-02-28';
  const days = p.days.map((_, i) => Plan.forDay(Plan.shiftDate(start, i), { start }, p));
  console.log(
    p.title + ' (' + p.weeks + 'w)  ' + days.map((d) => d.title + ' ' + d.minutes + 'm').join(' | ')
  );
}
if (require.main === module) {
  try {
    checkConfig(config);
    const files = process.argv.slice(2);
    for (const file of files.length ? files : config.templates.map((id) => web('plans', id + '.json'))) {
      show(Plan.validate(fs.readFileSync(file, 'utf8')));
    }
    console.log('OK · ' + catalog.length + ' library entries');
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
module.exports = { config, checkConfig, Plan, catalog, web, root };
