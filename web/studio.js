'use strict';
// Training history, profile and photo metadata never enter the share format.
let candidate = null;
const weekdays = '一二三四五六日';
const clonePlan = () => JSON.parse(JSON.stringify(data.program));
function applyTheme() {
  const t = config.themes.find((t) => t.id === data.settings.theme) || config.themes[0];
  const style = document.documentElement.style;
  style.setProperty('--accent', t.accent);
  style.setProperty('--hue', t.hue + 'deg');
}
function weekList(p, previewOnly = false) {
  return p.days
    .map((d, i) => {
      const active = Plan.dayFor(local()) === i + 1;
      const date = Plan.shiftDate(mon(local()), i);
      const live = previewOnly ? Plan.forDay(date, { start: local() }, p) : planOf(date);
      const row = `<span>周${weekdays[i]}</span><span class="grow"><strong>${esc(live.title)}</strong><small>${esc(live.focus)}${live.workSets ? ' · ' + live.workSets + ' 组' : ''}</small></span><em>${live.minutes} 分钟</em>`;
      if (previewOnly) return `<div class="sessionRow">${row}</div>`;
      return btn('day', row + ico('ChevronRight', 16), 'sessionRow' + (active ? ' active' : ''), date);
    })
    .join('');
}
function settingsView() {
  const p = data.program,
    s = data.settings,
    w = Plan.weekFor(local(), s.start),
    n = p.weeks,
    g = p.progression;
  const details = [
    data.profile.height && data.profile.height + ' cm',
    data.profile.weight && data.profile.weight + ' kg',
  ].filter(Boolean);
  const schedule = data.days[local()]?.plan;
  const frozen =
    schedule &&
    JSON.stringify(schedule.sections) !== JSON.stringify(Plan.forDay(local(), s, p).sections);
  return (
    title('我的计划', '', ib('profile', 'UserRound', '个人资料')) +
    `<div class="group insight current">
    <div class="spread"><h2>${esc(p.title)}</h2><strong class="accent">${w > n ? '保持期' : w + ' / ' + n + ' 周'}</strong></div>
    <div class="ruler">${series(n, (i) => '<i class="' + (i < w ? 'lit' : '') + '"></i>')}</div>
    <p>${esc(p.description)}</p>
    <div class="duo">${btn('editPlan', ico('SquarePen', 17) + '编辑计划', 'primary') + btn('templates', ico('ArrowLeftRight', 17) + '更换模板', 'soft')}</div>
  </div>
  <div class="duo transfer">${btn('importPlan', ico('ArrowDown', 17) + '导入计划', 'soft') + btn('exportPlan', ico('Share2', 17) + '分享计划', 'soft')}</div>
  <h2 class="caption">本周安排</h2>
  ${frozen ? '<p>今天沿用打卡时的安排。改动将应用到未记录的日期。</p>' : ''}
  <div class="group sessionlist">${weekList(p)}</div>
  <h2 class="caption">训练设置</h2>
  <div class="group choices">
    ${btn('schedule', '<span>开始日期</span><b>' + s.start + '</b>' + ico('ChevronRight', 16), 'statrow')}
    ${g ? btn('extra', `<div class="grow"><strong>增加一组</strong><p>第 ${g.fromWeek} 周起，力量日的前 ${g.firstItems} 个正式动作各加一组。仅在恢复良好时开启。</p></div><i class="toggle ${s.extraSet ? 'lit' : ''}" role="switch" aria-checked="${!!s.extraSet}"></i>`, 'choice') : ''}
    ${btn('profile', '<span>个人资料</span><b>' + (details.join(' · ') || '选填') + '</b>' + ico('ChevronRight', 16), 'statrow')}
    <div class="statrow">主题色<div class="push"></div>${config.themes.map((t) => btn('theme', s.theme === t.id ? ico('Check', 16) : '', 'swatch', t.id, t.name).replace('<button ', '<button style="--color:' + t.accent + '" ')).join('')}</div>
    ${btn('about', '<img class="miniLogo" alt="" src="brand.svg"><span>' + esc(config.name) + '</span><b>关于与授权</b>' + ico('ChevronRight', 16), 'statrow')}
  </div>
  <p class="hint">所有记录保存在这台设备上。导出计划不会携带个人资料、照片和打卡记录。</p>`
  );
}
function installPlan(p, switching = false) {
  let v;
  try {
    v = Plan.validate(p);
  } catch (e) {
    toast(e.message);
    return false;
  }
  data.program = v;
  if (switching) {
    data.settings.start = local();
    data.settings.extraSet = false;
  }
  if (!v.progression) data.settings.extraSet = false;
  if (!save()) return false;
  if ((switching || !data.days[local()]?.plan) && pulse.mode !== 'idle') command('cancel');
  const snap = data.days[local()]?.plan;
  const frozen =
    snap &&
    JSON.stringify(snap.sections) !== JSON.stringify(Plan.forDay(local(), data.settings, v).sections);
  candidate = null;
  lastSearch = '';
  libraryFilter = 'all';
  tab = 'plan';
  date = local();
  detail = -1;
  draw();
  toast(frozen ? '已保存，今天沿用打卡时的安排' : '计划已保存');
  return true;
}
function review(p) {
  candidate = Plan.validate(p);
  openSheet(
    'review',
    '预览计划',
    `<h3>${esc(candidate.title)} · ${candidate.weeks} 周</h3>
   <p>${esc(candidate.description)}</p>
   <div class="sessionlist">${weekList(candidate, true)}</div>
   <p>应用后从今天开始计算周期，当前模板的编辑会被替换。需要保留时请先分享并存储原计划。已有打卡和照片不受影响。</p>` +
      btn('applyPlan', '应用这份计划', 'wide primary') +
      btn('dismiss', '取消', 'soft wide')
  );
}
function importPlan() {
  if (native?.importPlan) {
    native.importPlan();
    return;
  }
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json,application/json';
  input.onchange = async () => {
    const f = input.files?.[0];
    if (!f) return;
    if (f.size > Plan.LIMIT) return toast('文件超过 512 KiB');
    try {
      window.onPlanFile(new TextDecoder('utf-8', { fatal: true }).decode(await f.arrayBuffer()), '');
    } catch {
      toast('请选择 UTF-8 JSON 文件');
    }
  };
  input.click();
}
window.onPlanFile = (text, error) => {
  if (error) {
    if (error !== 'cancel') toast(error);
    return;
  }
  try {
    review(text);
  } catch (e) {
    candidate = null;
    openSheet(
      'badPlan',
      '无法导入',
      `<p>${esc(e.message)}</p><p>当前计划保持不变。</p>` + btn('dismiss', '知道了', 'wide soft')
    );
  }
};
function exportPlan() {
  const p = Plan.validate(data.program);
  const text = JSON.stringify(p, null, 2),
    filename = 'OpenFitness-' + p.id + '.json';
  if (native?.exportPlan) {
    native.exportPlan(text, filename);
    return;
  }
  const file = new Blob([text], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  dismiss();
}
window.onPlanExport = (error) => {
  if (error === 'cancel') return;
  if (!error) dismiss();
  toast(error || '计划已导出');
};
const studioActions = {
  ...libraryActions,
  ...editorActions,
  theme: (k) => {
    data.settings.theme = k;
    if (save()) {
      applyTheme();
      reload();
    }
  },
  extra: () => {
    const g = data.program.progression,
      s = data.settings;
    if (!s.extraSet && Plan.weekFor(local(), s.start) < g.fromWeek)
      return toast('第 ' + g.fromWeek + ' 周起可开启');
    s.extraSet = !s.extraSet;
    if (save()) reload();
  },
  importPlan,
  exportPlan: () =>
    openSheet(
      'export',
      '分享训练计划',
      `<h3>${esc(data.program.title)}</h3><p>仅导出计划、动作说明和自建动作。请确认这些文字中没有私人信息。体态照片、个人资料和实际训练记录不会导出。</p>` +
        btn('saveFile', ico('Share2', 18) + '导出 JSON 文件', 'wide primary')
    ),
  saveFile: exportPlan,
  templates: () =>
    openSheet(
      'templates',
      '选择计划',
      config.templates
        .map((id) => {
          const p = templates[id];
          return btn(
            'review',
            `<div class="grow"><strong>${esc(p.title)}</strong><p>${esc(p.description)}</p></div><span>${p.weeks} 周</span>${ico('ChevronRight', 18)}`,
            'choice template',
            id
          );
        })
        .join('')
    ),
  review: (id) => review(templates[id]),
  applyPlan: () => candidate && installPlan(candidate, true),
};
