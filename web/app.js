'use strict';
const $ = (id) => document.getElementById(id);
const native = window.HomeDevice;
const pad = (n) => String(n).padStart(2, '0');
const local = () => {
  const t = new Date();
  return [t.getFullYear(), pad(t.getMonth() + 1), pad(t.getDate())].join('-');
};
const esc = (v) =>
  String(v ?? '').replace(
    /[<>&"']/g,
    (k) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' })[k]
  );
const md = (date) => +date.slice(5, 7) + '月' + +date.slice(-2) + '日';
const shortDate = (date) => date.slice(5).replace('-', '/');
const weekday = '一二三四五六日';
const mon = (date) => Plan.shiftDate(date, 1 - Plan.dayFor(date));
const clock = (seconds) => pad(Math.floor(seconds / 60)) + ':' + pad(seconds % 60);
const ico = (name, n = 21) =>
  `<svg width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] || ''}</svg>`;
const btn = (action, body, cls = '', key = '', label = '') =>
  `<button type="button" data-act="${action}" data-key="${esc(key)}" class="${cls}"${label ? ' aria-label="' + esc(label) + '"' : ''}>${body}</button>`;
const ib = (action, name, label, key = '', cls = 'circle', n = 21) =>
  btn(action, ico(name, n), cls, key, label);
const series = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('');
let Plan, config, templates;
const poster = (id) => window.OFMotion?.poster(id) || 'brand.svg';
const guideFor = (it) => it.custom || Plan.guide[it.move] || { target: '', action: it.tip };
const thumb = (it) =>
  it.motionId
    ? `<img alt="" src="${esc(poster(it.motionId))}">`
    : `<span class="letter">${ico('NotebookPen')}</span>`;
const steps = (plan) => plan.sections.reduce((a, s) => a.concat(s.items), []);
const parts = (it) => (it.seconds && it.side ? 2 : 1);
const total = (it) => parts(it) * it.sets;
const empty = () => ({
  version: 1,
  settings: { start: local(), theme: config.defaultTheme, extraSet: false },
  program: templates[config.defaultPlan],
  profile: {},
  days: {},
  body: {},
  photos: {},
});
const storageKey = 'openfitness-v1';
let data,
  backup,
  broken = false;
function loadState() {
  try {
    const raw = native ? native.read() : localStorage.getItem(storageKey);
    const parsed = raw ? JSON.parse(raw) : empty();
    if (
      parsed.version !== 1 ||
      !parsed.days ||
      !parsed.settings ||
      !parsed.profile ||
      !parsed.body ||
      !parsed.photos
    )
      throw Error();
    parsed.program = Plan.validate(parsed.program);
    Plan.forDay(local(), parsed.settings, parsed.program);
    data = parsed;
    backup = raw || JSON.stringify(data);
    if (!raw) save();
    if (!config.themes.some((t) => t.id === data.settings.theme))
      data.settings.theme = config.defaultTheme;
  } catch (e) {
    broken = true;
  }
}
function save() {
  try {
    const s = JSON.stringify(data);
    if (native) {
      if (!native.persist(s)) throw Error();
    } else localStorage.setItem(storageKey, s);
    backup = s;
    return true;
  } catch (e) {
    data = JSON.parse(backup);
    toast('保存失败，请检查剩余空间后重试');
    return false;
  }
}
let toastHandle;
function toast(message) {
  $('toast').textContent = message;
  $('toast').classList.add('show');
  clearTimeout(toastHandle);
  toastHandle = setTimeout(() => $('toast').classList.remove('show'), 2800);
}
let seenDay = local(),
  date = seenDay,
  tab = 'training',
  detail = -1,
  sheet = '',
  todayScroll = 0,
  viewer,
  playing = true,
  angle = 'front',
  visible = true;
let pulse = { beat: false, mode: 'idle', key: '', label: '', total: 0, remaining: 0 };
const planOf = (d) => data.days[d]?.plan || Plan.forDay(d, data.settings, data.program);
const current = () => planOf(date);
const preview = () => date > local() || (date < data.settings.start && !data.days[date]?.plan);
const logged = (it, d = date) => data.days[d]?.items?.[it.id] || {};
const count = (it, d = date) => logged(it, d).done || 0;
const checked = (it, d = date) => count(it, d) >= total(it);
const dose = (it) => (it.sets > 1 || it.rest ? it.sets + ' 组 × ' : '') + it.dose;
const perHand = (it) => it.loadUnit === 'pair';
const liftKey = (it) =>
  it.custom ? JSON.stringify([it.source, it.move, it.name, it.loadUnit, it.custom.action]) : it.move;
const loadName = (it) =>
  perHand(it) ? '单手重量' : it.loadUnit === 'single' ? '一只哑铃的重量' : '负重';
const loadText = (it, kg) =>
  kg == null ? '' : (perHand(it) ? '单手 ' : it.loadUnit === 'single' ? '单只 ' : '') + kg + ' kg';
// Compare completed standard sets only. Never apply an automatic load change.
function intensityCue(it) {
  if (!it.maxReps) return '';
  if (logged(it).simple) return '按简化做法练习，不必追求次数或重量。';
  if (it.custom) return '请按自建动作的实际要求调整练习。';
  if (!it.load) return '每组结束时留 2–3 次余力。先控制好回程，再增加次数。';
  const comparable = (x) =>
    liftKey(x) === liftKey(it) &&
    x.loadUnit === it.loadUnit &&
    x.maxReps === it.maxReps &&
    x.reps === it.reps &&
    x.side === it.side;
  const repeated = steps(current()).filter(comparable).length > 1;
  const previous = [];
  for (const d of Object.keys(data.days).sort().reverse()) {
    const snapshot = data.days[d]?.plan;
    if (d >= date || !snapshot) continue;
    const candidates = steps(snapshot).filter(comparable);
    // Never borrow a heavier first round's load for a later round.
    const entry = candidates.find(x => x.id === it.id) ||
      (!repeated && candidates.length === 1 ? candidates[0] : null);
    if (!entry || !checked(entry, d)) continue;
    const rec = logged(entry, d);
    if (rec.simple || rec.load == null || rec.reps == null) break;
    previous.push({ entry, rec, d });
    if (previous.length === 2) break;
  }
  const last = previous[0];
  if (!last) return '先用轻重量试做。末组还能做 2–3 次就合适，做不到下限先减重。';
  const ref = `上次（${shortDate(last.d)}）${loadText(it, last.rec.load)}，每组至少 ${last.rec.reps} 次。`;
  if (last.rec.reps < it.reps || last.rec.spare === 0 || last.rec.spare === 1)
    return ref + '这次先降低重量或次数，保证动作稳定。';
  if (it.sets > last.entry.sets) return ref + '这次增加了组数，先维持原重量。';
  const ready =
    previous.length === 2 &&
    previous.every(
      ({ rec, entry }) =>
        rec.spare >= 2 && rec.reps >= it.maxReps && rec.load === last.rec.load && entry.sets === it.sets
    );
  if (ready)
    return (
      ref +
      '已连续两次达到上限。如果动作稳定、次晨没有更痛，可加最小一档重量，回到每组 ' +
      it.reps +
      ' 次。'
    );
  return (
    ref +
    (last.rec.reps < it.maxReps
      ? '先在原重量下做稳，有余力再每组多做 1 次。'
      : '先维持重量，记录每组最少次数和末组余力。')
  );
}
const sideName = (it, n) => (parts(it) === 2 ? (n % 2 ? '右侧' : '左侧') : '');
function info(d = date) {
  const p = planOf(d),
    list = steps(p),
    done = list.filter((i) => checked(i, d)).length;
  return { p, list, done, complete: done === list.length, started: list.some((it) => count(it, d) > 0) };
}
function dayRecord() {
  if (!data.days[date]) data.days[date] = { items: {} };
  return data.days[date];
}
function itemRecord(it) {
  const rec = dayRecord();
  if (!rec.plan) rec.plan = current();
  return (rec.items[it.id] ||= {});
}
const isHome = () => tab === 'training' && detail < 0;
const beatBtn = () =>
  ib('beat', 'AudioLines', '每秒滴答声', '', 'circle beat' + (pulse.beat ? ' on' : ''));
function title(text, sub = '', right = '') {
  return `<header class="bar"><h1>${text}</h1>${sub}<div class="push"></div>${beatBtn()}${right}</header>`;
}
function dayPill(d, cal = false) {
  const rec = data.days[d];
  const has =
    rec && info(d).complete ? 'full' : rec && info(d).started ? 'some' : rec?.feel ? 'noted' : '';
  return btn(
    'day',
    (cal ? '' : '<small>' + weekday[Plan.dayFor(d) - 1] + '</small>') + `<b>${+d.slice(8)}</b><i></i>`,
    'd ' + has + (date === d ? ' chosen' : '') + (local() === d ? ' now' : ''),
    d,
    md(d) + ' 周' + weekday[Plan.dayFor(d) - 1]
  );
}
function training() {
  const { p, list, done, complete, started } = info(),
    isToday = date === local();
  const phase =
    p.week < 1
      ? '计划预览'
      : p.week > p.weeks
        ? '保持期'
        : '第 ' + pad(p.week) + ' / ' + p.weeks + ' 周';
  const cta = preview() ? '预览动作' : complete ? '查看打卡' : started ? '继续训练' : '开始训练';
  const frozen = !!data.days[date]?.plan;
  const changed =
    frozen &&
    date === local() &&
    JSON.stringify(p.sections) !==
      JSON.stringify(Plan.forDay(date, data.settings, data.program).sections);
  let ix = 0;
  const sections = p.sections
    .map((s, i) => {
      const [section, note] = s.title.split(' · ');
      return `<section><div class="sectionhead"><h2>${esc(section)}</h2>${note ? '<small>' + esc(note) + '</small>' : ''}<em>${s.minutes} 分钟</em></div>
      <div class="group">${s.items.map((it) => row(it, ix++)).join('')}</div></section>`;
    })
    .join('');
  return (
    title(
      isToday ? '今日训练' : '周' + weekday[p.day - 1] + '训练',
      isToday ? `<span class="date">${md(date)}</span>` : btn('today', md(date) + ' · 回今天', 'quick'),
      ib('calendar', 'CalendarDays', '日历')
    ) +
    `<div class="week">${series(7, (i) => dayPill(Plan.shiftDate(mon(date), i)))}</div>
   <div class="hero h-${p.kind}">
    <div class="art"><div class="disc"></div><img alt="" src="runner.svg"></div>
    <div class="heroText"><div class="overline"><i class="mark"></i>${phase} <span>·</span> ${esc(p.phase)}</div>
    <h2>${esc(p.title)}</h2>
    ${p.focus ? `<div class="focus">${esc(p.focus)}${p.workSets ? ' · ' + p.workSets + ' 组' : ''}</div>` : ''}
    <div class="meta">${ico('Clock3', 16)} ${p.minutes} 分钟 <i></i> ${done ? done + ' / ' : ''}${list.length} 项</div>
    ${btn('begin', cta + ico(complete ? 'Check' : 'ArrowRight', 18), 'primary start')}</div>
    ${started ? `<div class="line"><b style="width:${(done / list.length) * 100}%"></b></div>` : ''}
   </div>
   ${preview() ? `<p class="hint">${date > local() ? '未来计划' : '开始日前的预览'} · 可查看动作，暂不计入打卡。</p>` : ''}
   ${changed ? '<p class="hint">今天已有记录，保留打卡时的安排。新计划将用于还没有打卡的日期。</p>' : ''}
   ${sections}
   <section class="group note">
    <h3>${ico('Info', 17)} 训练提醒</h3><p>${esc(p.subtitle)}</p><p>${esc(p.notice)}</p>
   </section>
   ${preview() ? '' : btn('feel', ico('HeartPulse') + (data.days[date]?.feel ? '查看训练感受' : '记录腰部和肩颈感受') + ico('ChevronRight', 16), 'wide soft')}`
  );
}
function row(it, n) {
  const done = checked(it),
    record = logged(it);
  return `<div class="exercise ${done ? 'finished' : ''}">
    ${btn(
      'detail',
      `${thumb(it)}<span><strong>${esc(it.name)}</strong>
    <small>${record.simple ? '简化 · ' : ''}${dose(it)}${count(it) && !done ? ' · ' + count(it) + '/' + total(it) : ''}</small></span>`,
      'body',
      n
    )}
    ${it.seconds && !preview() ? ib('time', 'Timer', it.name + '倒计时', n, 'alarm') : ''}
    ${preview() ? ib('detail', 'ChevronRight', '查看' + it.name, n, 'check') : btn('check', `<span>${done ? ico('Check', 16) : ''}</span>`, 'check', n, (done ? '撤销' : '完成') + it.name)}
    </div>`;
}
function calendar(month) {
  const first = month + '-01',
    n = Plan.dayFor(first) - 1;
  const last = new Date(Date.UTC(+first.slice(0, 4), +first.slice(5, 7), 0)).getUTCDate();
  openSheet(
    'calendar',
    '训练日历',
    `<div class="spread month">${ib('changeMonth', 'ChevronLeft', '上个月', Plan.shiftDate(first, -1).slice(0, 7))}
     <strong>${first.slice(0, 4)} 年 ${+first.slice(5, 7)} 月</strong>
     ${ib('changeMonth', 'ChevronRight', '下个月', Plan.shiftDate(first, 32).slice(0, 7))}</div>
     <div class="cal">${series(7, (i) => '<small>' + weekday[i] + '</small>')}${series(n, () => '<div></div>')}${series(last, (i) => dayPill(Plan.shiftDate(first, i), true))}</div>
     <p class="legend"><i></i> 已完成 <i></i> 有记录</p>${btn('today', '回到今天', 'soft wide')}`
  );
}
function details() {
  const { list, p } = info(),
    it = list[detail],
    rec = logged(it);
  const guide = guideFor(it),
    n = count(it),
    done = checked(it);
  const index = Math.min(n, total(it) - 1);
  const unit =
    (it.sets > 1 ? '第 ' + (1 + Math.floor(index / parts(it))) + ' 组 ' : '') + sideName(it, index);
  const timerLabel = it.seconds ? clock(it.seconds) : clock(it.rest);
  const switchSimple = !guide.easier
    ? ''
    : btn('simple', ico('SlidersHorizontal', 16) + (rec.simple ? '查看标准版' : '简化做法'), 'compact');
  return `<div class="bar detailbar">${ib('back', 'ArrowLeft', '返回', '', 'bare')}<span>${esc(p.title)}　${pad(detail + 1)} / ${pad(list.length)}</span><div class="push"></div>${beatBtn()}</div>
  ${playerView(it.motionId)}
  <div class="spread"><h1 class="name">${esc(it.name)}</h1>${switchSimple}</div>
  <p class="target">${esc(guide.target)}${guide.equipment ? ' · ' + esc(guide.equipment) : ''}</p>
  <div class="group workout">
   <div class="spread"><strong>${dose(it)}</strong>${preview() ? '' : btn('log', ico('SquarePen', 16) + ' 记录', 'compact')}</div>
   ${it.sets > 1 || (it.seconds && it.side) ? `<div class="units">${series(total(it), (j) => btn('unit', (j < n ? ico('Check', 14) : '') + (it.sets > 1 ? 1 + Math.floor(j / parts(it)) + ' 组 ' : '') + sideName(it, j), j < n ? 'hit' : j === n ? 'next' : '', j))}</div>` : ''}
   ${rec.reps != null || rec.load != null || rec.spare != null || rec.note ? `<p>已记录　${[rec.reps != null ? rec.reps + ' 次 / 组' : '', loadText(it, rec.load), rec.spare != null ? '余 ' + rec.spare + ' 次' : '', esc(rec.note)].filter(Boolean).join(' · ')}</p>` : ''}
   ${it.maxReps && !preview() && !rec.simple ? `<p class="liftcue">${intensityCue(it)}</p>` : ''}
   ${rec.simple ? `<p class="easy"><b>简化做法</b>　${esc(guide.easier)}</p>` : ''}
   <p>${esc(it.tip)}</p>
   ${(it.seconds || it.rest) && !preview() ? btn('time', ico('Timer', 18) + (it.seconds ? (unit ? unit + ' · ' : '') + '倒计时 ' : '休息 ') + timerLabel, 'wide timed', detail) : ''}
  </div>
  <h2 class="caption">动作要点</h2>
  <div class="group tips">${[
    ['准备', guide.setup],
    ['发力', guide.action],
    ['控制', guide.control],
    ['避免', guide.avoid],
  ]
    .filter(([, v]) => v)
    .map(([k, v]) => `<div><b>${k}</b><p>${esc(v)}</p></div>`)
    .join('')}</div>
  <div class="switcher">${detail ? btn('step', ico('ChevronLeft', 17) + ' 上一个', 'compact', -1) : '<span></span>'}${detail < list.length - 1 ? btn('step', '下一个 ' + ico('ChevronRight', 17), 'compact', 1) : ''}</div>`;
}
function detailControls() {
  const { list } = info(),
    it = list[detail],
    n = count(it),
    done = checked(it);
  const main =
    preview() || done
      ? btn(
          'step',
          (detail === list.length - 1 ? '回到计划' : '下一个动作') + ico('ArrowRight', 18),
          'primary grow',
          1
        )
      : btn(
          'unit',
          ico('Check', 19) +
            (parts(it) === 2
              ? '完成' + sideName(it, n)
              : it.sets > 1
                ? '完成第 ' + (n + 1) + ' 组'
                : '完成动作'),
          'primary grow',
          n
        );
  return (
    (n && !preview()
      ? ib('unit', 'RotateCcw', '撤销上次完成', n - 1, 'soft square')
      : ib('back', 'ListChecks', '全部动作', '', 'soft square')) + main
  );
}
function openSheet(id, text, html) {
  stopPreview();
  sheet = id;
  $('sheet').innerHTML =
    `<div class="spread sheethead"><h2>${esc(text)}</h2>${ib('dismiss', 'X', '关闭', '', 'bare', 20)}</div>` +
    html;
  $('veil').hidden = false;
  $('sheet').scrollTop = 0;
  $('screen').inert = true;
  $('dock').inert = true;
  viewer?.pause();
}
function dismiss() {
  stopPreview();
  sheet = '';
  $('veil').hidden = true;
  $('sheet').innerHTML = '';
  $('screen').inert = false;
  $('dock').inert = false;
  if (playing && visible) viewer?.play();
}
function draw(scroll = 0) {
  const showing = detail >= 0;
  // Keep the same WebGL context, angle and play state while logging a set or a side.
  const previous =
    showing && viewer && viewer.state.id === steps(current())[detail].motionId
      ? document.querySelector('.model')
      : null;
  if (!previous) {
    if (viewer) {
      viewer.destroy();
      viewer = null;
    }
    playing = true;
    angle = 'front';
  }
  if (sheet) dismiss();
  $('screen').innerHTML = showing
    ? details()
    : tab === 'training'
      ? training()
      : tab === 'progress'
        ? progress()
        : tab === 'library'
          ? libraryView()
          : settingsView();
  $('dock').className = showing ? 'actions' : 'tabs';
  $('dock').innerHTML = showing
    ? detailControls()
    : [
        ['training', 'Dumbbell', '训练'],
        ['library', 'Layers3', '动作'],
        ['progress', 'ChartNoAxesCombined', '进步'],
        ['plan', 'CalendarRange', '计划'],
      ]
        .map(([k, i, t]) => btn('nav', ico(i, 23) + t, k === tab ? 'active' : '', k))
        .join('');
  $('screen').scrollTop = scroll;
  if (previous) document.querySelector('.model').replaceWith(previous);
  else if (showing) {
    const id = steps(current())[detail].motionId;
    if (id) viewer = attachPlayer($('viewport'), id);
    if (!visible) viewer?.pause();
  }
  native?.awake(showing);
  renderTimer();
}
function reload() {
  draw($('screen').scrollTop);
}
function go(d = local()) {
  date = d;
  tab = 'training';
  detail = -1;
  todayScroll = 0;
  draw();
}
function showStep(n) {
  if (isHome()) todayScroll = $('screen').scrollTop;
  if (n >= steps(current()).length || n < 0) {
    detail = -1;
    draw(todayScroll);
    return;
  }
  detail = n;
  draw();
}
function finish(n, units, advance = false) {
  if (preview()) return;
  const { list, complete } = info(),
    it = list[n],
    r = itemRecord(it);
  r.done = Math.max(0, Math.min(units, total(it)));
  if (!save()) return;
  native?.haptic();
  if (pulse.key.startsWith(date + ':' + it.id + ':') && pulse.mode !== 'idle' && it.seconds)
    command('cancel');
  if (!complete && info().complete) {
    detail = -1;
    draw(0);
    feeling(true);
    return;
  }
  if (advance && checked(it)) {
    let next = list.findIndex((x, i) => i > n && !checked(x));
    if (next < 0) next = list.findIndex((x) => !checked(x));
    if (next >= 0) showStep(next);
    else reload();
  } else reload();
}
function toggleSimple() {
  const it = steps(current())[detail];
  if (preview()) {
    openSheet('easier', '简化做法', '<p>' + esc(guideFor(it).easier) + '</p>');
    return;
  }
  const r = itemRecord(it);
  r.simple = !r.simple;
  save();
  reload();
}
function noteForm() {
  const it = steps(current())[detail],
    record = logged(it);
  openSheet(
    'setlog',
    it.name,
    `<p>${md(date)} · ${dose(it)}${it.side ? '，次数按每侧填写' : ''}</p>
    ${it.reps ? field('reps', it.maxReps ? '每组最少次数' : '实际次数 / 组', record.reps, '次', 1, 999, 1, '选填') : ''}
    ${it.load ? field('load', loadName(it), record.load, 'kg', 0, 500, 0.1, '选填') : ''}
    ${it.maxReps ? field('spare', '末组还能做几次', record.spare, '次', 0, 20, 1, '选填') + '<p>例如两组分别做了 12 和 10 次，就填 10 次。余力按还能规范完成的次数估计。</p>' : ''}
    ${memo(record.note, '用什么器材，动作是否轻松…')}<p>完成后，次数和重量会出现在「进步」里。</p>${btn('saveLog', '保存记录', 'primary wide')}`
  );
}
function saveNote() {
  const it = steps(current())[detail];
  if (!valid()) return;
  Object.assign(itemRecord(it), {
    reps: value('reps'),
    load: value('load'),
    spare: value('spare'),
    note: $('memo').value.trim(),
  });
  if (save()) {
    reload();
    toast('动作记录已保存');
  }
}
function feeling(finished = false) {
  const r = data.days[date]?.feel || {};
  openSheet(
    'feel',
    finished ? '训练完成' : '训练感受',
    `<p>${md(date)} · 给不适程度打分，0 为没有，10 为最强。不确定时可以留空。</p>` +
      ['back', 'neck']
        .map(
          (id, i) =>
            `<div class="scale" id="${id}"><strong>${['腰部', '肩颈'][i]}</strong><div>${series(11, (j) => btn('score', j, r[id] === j ? 'hit' : '', j))}</div></div>`
        )
        .join('') +
      memo(r.note, '例如，今天起立更稳，肩膀轻松了些…') +
      `<p>感觉疼痛加重就先停下来，持续不适请及时就医。</p>` +
      btn('saveFeel', '保存感受', 'primary wide')
  );
}
function saveFeel() {
  const score = (id) => {
    const el = $(id).querySelector('.hit');
    return el ? +el.dataset.key : null;
  };
  const r = { back: score('back'), neck: score('neck'), note: $('memo').value.trim() };
  if (!dayRecord().plan) dayRecord().plan = current();
  dayRecord().feel = r.back != null || r.neck != null || r.note ? r : null;
  if (save()) {
    reload();
    toast('已保存');
  }
}
