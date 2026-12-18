// Run on a fork. Never touches training data, signing material or device settings.
'use strict';
const fs = require('node:fs'),
  path = require('node:path');
const { parseArgs } = require('node:util');
const { config, checkConfig, web, root } = require('./check.cjs');
const { values: v } = parseArgs({
  options: {
    name: { type: 'string' },
    id: { type: 'string' },
    theme: { type: 'string' },
    plan: { type: 'string' },
    'dry-run': { type: 'boolean' },
    help: { type: 'boolean' },
  },
});
if (v.help || Object.keys(v).length === 0) {
  console.log(
    'node tools/customize.cjs --name 周末训练 --id org.example.weekend --theme tide --plan beginner [--dry-run]'
  );
  process.exit(0);
}
const xc = path.join(root, 'ios', 'OpenFitness.xcconfig');
const current = fs.readFileSync(xc, 'utf8');
const next = {
  ...config,
  name: v.name?.trim() ?? config.name,
  androidId: v.id ? v.id + '.android' : config.androidId,
  defaultTheme: v.theme ?? config.defaultTheme,
  defaultPlan: v.plan ?? config.defaultPlan,
};
if (v.id !== undefined && !/^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+$/.test(v.id))
  throw Error('应用前缀请用两段以上小写字母或数字，每段由字母开头，如 org.example.fit');
checkConfig(next);
const bundle = v.id ? v.id + '.ios' : current.match(/^PRODUCT_BUNDLE_IDENTIFIER = (.+)$/m)?.[1];
if (!bundle || !current.includes('DISPLAY_NAME = ')) throw Error('Check ios/OpenFitness.xcconfig');
const ios = current
  .replace(/^PRODUCT_BUNDLE_IDENTIFIER = .+$/m, 'PRODUCT_BUNDLE_IDENTIFIER = ' + bundle)
  .replace(/^DISPLAY_NAME = .+$/m, 'DISPLAY_NAME = ' + next.name);
console.table({
  name: next.name,
  iOS: bundle,
  Android: next.androidId,
  theme: next.defaultTheme,
  plan: next.defaultPlan,
});
if (!v['dry-run']) {
  const json = web('config.json'),
    prev = fs.readFileSync(json, 'utf8');
  fs.writeFileSync(json, JSON.stringify(next, null, 2) + '\n');
  try {
    fs.writeFileSync(xc, ios);
  } catch (error) {
    fs.writeFileSync(json, prev);
    throw error;
  }
  console.log('配置已更新。重新构建后生效。更改应用标识会建立独立安装。');
}
