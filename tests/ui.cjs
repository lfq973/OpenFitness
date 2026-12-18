// Real browser with an isolated profile. No device or native bridges needed.
'use strict';
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const serve = require('../tools/preview.cjs');
const fs = require('node:fs');
const path = require('node:path');
(async () => {
  const { server, url } = await serve();
  let browser;
  try {
    const cfg = process.env.BROWSER ? { executablePath: process.env.BROWSER } : {};
    browser = await chromium.launch({
      ...cfg,
      headless: true,
      args:
        process.platform === 'darwin'
          ? ['--use-angle=metal', '--ignore-gpu-blocklist']
          : ['--enable-unsafe-swiftshader'],
    });
    const page = await browser.newPage({
      viewport: { width: 398, height: 852 },
      locale: 'zh-CN',
      timezoneId: 'Asia/Shanghai',
      deviceScaleFactor: 1,
      hasTouch: true,
      isMobile: true,
    });
    const errors = [];
    page.on('pageerror', (e) => {
      errors.push(e.message);
      console.error(e);
    });
    page.on('requestfailed', (r) => {
      if (!r.failure().errorText.includes('ABORTED')) console.error(r.url());
    });
    await page.route('**/*', async (route) => {
      if (!route.request().url().startsWith(url)) {
        errors.push('external request');
        return route.abort();
      }
      return route.continue();
    });
    page.setDefaultTimeout(8000);
    const val = (expr) => page.evaluate(expr);
    const el = (act, key) =>
      page.locator('[data-act="' + act + '"]' + (key == null ? '' : '[data-key="' + key + '"]')).first();
    const tap = (a, k) => el(a, k).click();
    const goto = async () => {
      await page.goto(url);
      await el('nav', 'training').waitFor();
    };
    const shot = async (name) => {
      if (!process.env.SHOTS) return;
      fs.mkdirSync(process.env.SHOTS, { recursive: true });
      await page.waitForTimeout(350);
      await page.screenshot({ path: path.join(process.env.SHOTS, name + '.png') });
    };
    await page.clock.setFixedTime(new Date('2027-03-01T10:15:00+08:00'));
    await goto();
    assert.deepEqual(await val('data.profile'), {});
    assert.equal(await val('data.program.id'), await val('config.defaultPlan'));
    // The remaining interaction checks use the supplied home / custom / strength examples.
    if ((await val('data.program.id')) !== 'home') {
      await tap('nav', 'plan');
      await tap('templates');
      await tap('review', 'home');
      await tap('applyPlan');
      await goto();
    }
    await shot('01-home');
    await tap('nav', 'plan');
    await shot('02-plan');
    await tap('templates');
    await shot('03-templates');
    await tap('dismiss');
    await tap('nav', 'library');
    await shot('04-library');
    assert.equal(await page.locator('.librow').count(), await val('Object.keys(Plan.guide).length'));
    for (const [id, term] of [
      ['gym_inclinePress', '上斜哑铃'],
      ['rdl', '硬拉'],
    ]) {
      await page.fill('#search', term);
      await tap('libInfo', id);
      await page.waitForFunction(() => previewPlayer?.state.ready);
      console.log(id, await val('previewPlayer.state.mode'));
      await page.waitForTimeout(850);
      await shot('05-' + id);
      await tap('libPlay');
      await tap('libReplay');
      await tap('dismiss');
    }
    await tap('nav', 'training');
    await tap('detail', 3);
    await page.waitForFunction(() => viewer?.state.ready);
    await shot('06-player');
    await tap('log');
    for (const [k, v] of [
      ['load', '3'],
      ['reps', '10'],
      ['spare', '2'],
      ['memo', 'Private note'],
    ])
      await page.fill('#' + k, v);
    await tap('saveLog');
    await tap('unit', 0);
    await tap('unit', 1);
    await tap('back');
    await tap('nav', 'progress');
    assert.match(await page.locator('main').innerText(), /3 kg/);
    await tap('nav', 'plan');
    await tap('editPlan');
    await tap('editDay', 0);
    await shot('07-edit');
    await tap('editItem', '1,0');
    await page.fill('#sets', '3');
    await tap('saveExercise');
    assert.equal(await val('data.program.days[0].sections[1].items[0].sets'), 3);
    assert.equal(await val('current().sections[1].items[0].sets'), 2);
    await tap('dismiss');
    await tap('exportPlan');
    const dl = page.waitForEvent('download');
    await tap('saveFile');
    const text = fs.readFileSync(await (await dl).path(), 'utf8');
    assert(!text.includes('Private note'));
    assert.deepEqual(JSON.parse(text), await val('data.program'));
    const send = async (buffer) => {
      const chooser = page.waitForEvent('filechooser');
      await tap('importPlan');
      await (
        await chooser
      ).setFiles({ name: 'fitness.json', mimeType: 'application/json', buffer: Buffer.from(buffer) });
    };
    await send('{"format":"bad"}');
    await page.waitForFunction(() => sheet === 'badPlan');
    await tap('dismiss');
    assert.equal(await val('data.program.id'), 'home');
    await send(JSON.stringify(require('../web/plans/custom.json')));
    await tap('applyPlan');
    await goto();
    assert.equal(await val('current().program'), 'home');
    await page.clock.setFixedTime(new Date('2027-03-02T10:15:00+08:00'));
    await goto();
    assert.equal(await val('current().program'), 'custom');
    await tap('check', 0);
    assert.deepEqual(await val('steps(current()).filter(t=>t.move==="walk").map(t=>count(t))'), [1, 0]);
    await tap('detail', 2);
    assert.equal(await page.locator('.model').count(), 0);
    await tap('back');
    await tap('nav', 'library');
    await tap('newMove');
    await page.fill('#name', '创作与练习');
    await page.fill('#focus', '核心');
    await page.fill('#guidance', '使用自己的说明');
    await tap('saveMove');
    await tap('addToDay');
    await tap('addToSection');
    await tap('place');
    await tap('saveExercise');
    await tap('dismiss');
    await tap('editPlan');
    await tap('editDay', 1);
    await tap('appendItem', 0);
    await page.fill('#search', '上斜哑铃卧推');
    await tap('libInfo', 'gym_inclinePress');
    await tap('useMove');
    await tap('saveExercise');
    assert.equal(
      await val('data.program.days[1].sections[0].items.at(-1).exerciseId'),
      'gym_inclinePress'
    );
    await tap('dismiss');
    await tap('theme', 'tide');
    await goto();
    assert.equal(await val('data.settings.theme'), 'tide');
    await tap('nav', 'plan');
    await tap('templates');
    await tap('review', 'strength');
    await tap('applyPlan');
    await goto();
    assert.equal(await val('data.program.id'), 'strength');
    for (const width of [320, 360, 412, 620]) {
      await page.setViewportSize({ width, height: 780 });
      for (const tab of ['training', 'plan', 'library', 'progress']) {
        await tap('nav', tab);
        assert(
          await val("$('screen').scrollWidth===$('screen').clientWidth"),
          'overflow ' + tab + ' ' + width
        );
      }
    }
    assert.deepEqual(errors, []);
    console.log(
      'PASS UI, private fields, JSON round-trip, snapshots, repetition, editor, custom action, 3D and small viewports'
    );
  } finally {
    await browser?.close();
    server.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
