'use strict';
const measurements = {
  weight: ['体重', 'kg', 20, 300],
  waist: ['腰围', 'cm', 30, 250],
  hip: ['臀围', 'cm', 30, 250],
  thigh: ['大腿围', 'cm', 10, 160],
  fat: ['体脂率', '%', 1, 85],
  muscle: ['肌肉量', 'kg', 1, 200],
};
const viewpoints = { front: '正面', side: '侧面', back: '背面' };
let track = 'strength',
  moveKey = '',
  metric = 'waist',
  view = 'front',
  photoDate,
  from = '',
  to = '',
  bodyDate;
const keys = (obj) => Object.keys(obj).sort();
const field = (id, name, v, unit, min, max, step = 0.1, hint = '选填', required = false) =>
  `<label class="field">${name}<input type="number" id="${id}" step="${step}" min="${min}" max="${max}" placeholder="${hint}" inputmode="${step === 1 ? 'numeric' : 'decimal'}" value="${esc(v)}" ${required ? 'required' : ''}><small>${unit}</small></label>`;
const dateField = (id, value, min = '2000-01-01') =>
  `<label class="field">日期<input type="date" id="${id}" value="${value}" min="${min}" max="${local()}" required></label>`;
const value = (id) => (!$(id) || $(id).value === '' ? null : Number($(id).value));
const memo = (v, hint) =>
  `<textarea rows="3" id="memo" maxlength="350" placeholder="${hint}">${esc(v)}</textarea>`;
function valid() {
  const invalid = $('sheet').querySelector('input:invalid');
  if (!invalid) return true;
  if (invalid.type === 'text') {
    invalid.focus();
    toast('请填写' + invalid.parentNode.firstChild.textContent);
    return false;
  }
  invalid.focus();
  toast(
    invalid.type === 'date'
      ? '请填写有效日期，最晚选今天'
      : invalid.parentNode.firstChild.textContent +
          ' 请填 ' +
          invalid.min +
          '–' +
          invalid.max +
          (invalid.step === '1' ? ' 的整数' : '，最多一位小数')
  );
  return false;
}
function progress() {
  const dates = keys(data.days)
    .filter((d) => d <= local())
    .reverse();
  const loggedDates = dates.filter(
    (d) =>
      info(d).started ||
      data.days[d].feel ||
      Object.values(data.days[d].items).some((r) => r.note || r.reps != null || r.load != null)
  );
  const completed = dates.filter((d) => info(d).complete);
  const weekDone = completed.filter((d) => d >= mon(local())).length;
  const strength = completed.filter((d) => planOf(d).kind === 'strength').length;
  const content =
    track === 'strength'
      ? strengthChart(dates)
      : track === 'comfort'
        ? feelChart(dates)
        : track === 'body'
          ? bodyChart()
          : photoChart();
  const history = loggedDates
    .map((d) => {
      const { p, done, list, complete } = info(d),
        r = data.days[d].feel;
      return btn(
        'day',
        `<span class="bullet">${ico(complete ? 'Check' : p.kind === 'strength' ? 'Dumbbell' : 'Footprints', 19)}</span>
      <span class="grow"><strong>${md(d)}　${esc(p.title)}</strong>
      <small>${done} / ${list.length} 项${r?.back != null ? '　腰部 ' + r.back : ''}${r?.neck != null ? '　肩颈 ' + r.neck : ''}</small>
      ${r?.note ? '<p>' + esc(r.note) + '</p>' : ''}</span>${ico('ChevronRight', 18)}`,
        'history',
        d
      );
    })
    .join('');
  return (
    title('训练进步', '', ib('calendar', 'CalendarDays', '训练日历')) +
    `<section class="group stats">${[
      [weekDone, '本周完成'],
      [completed.length, '累计天数'],
      [strength, '力量训练'],
    ]
      .map(([n, t]) => `<div><b>${pad(n)}</b><small>${t}</small></div>`)
      .join('')}</section>
    <div class="segments">${[
      ['strength', '力量'],
      ['comfort', '感受'],
      ['body', '围度'],
      ['photos', '体态'],
    ]
      .map(([k, t]) => btn('track', t, k === track ? 'active' : '', k))
      .join('')}</div>
    ${content}
    <h2 class="caption">训练足迹</h2>
    <div class="group">${history || '<div class="empty">完成第一个动作后，在这里回顾训练。</div>'}</div>`
  );
}
function chart(points, unit, precision = 1) {
  if (!points.length) return '';
  const arr = points.slice(-8),
    numbers = arr.map((a) => a[1]),
    min = Math.min(...numbers),
    max = Math.max(...numbers);
  const path = arr.map(([, v], i) => [
    arr.length === 1 ? 150 : 15 + (270 * i) / (arr.length - 1),
    max === min ? 57 : 88 - ((v - min) / (max - min)) * 55,
  ]);
  const coords = path.map((c) => c.join(',')).join(' ');
  return `<svg class="plot" viewBox="0 0 300 120" role="img" aria-label="最近${arr.length}次记录">
    <defs><linearGradient id="tone" x1="0" y1="0" x2="0" y2="1"><stop stop-color="var(--accent)" stop-opacity=".24"/><stop offset="1" stop-color="var(--accent)" stop-opacity="0"/></linearGradient></defs>
    <path d="M0 32h300M0 62h300M0 92h300" stroke="#ffffff19" stroke-dasharray="4 3"/>
    <polygon points="15,100 ${coords} 285,100" fill="url(#tone)" opacity="${arr.length > 1 ? 1 : 0}"/>
    <polyline points="${coords}" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round"/>
    ${path.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="4" fill="var(--accent)"/><text x="${x}" y="${y - 12}" fill="white">${+numbers[i].toFixed(precision)}</text><text x="${x}" y="114" fill="#bcbcc1">${shortDate(arr[i][0])}</text>`).join('')}</svg>
    <p>最近 ${arr.length} 次 · 单位 ${unit}</p>`;
}
function strengthChart(dates) {
  const moves = Object.create(null);
  dates.forEach((d) =>
    steps(planOf(d)).forEach((it) => {
      if (it.maxReps && checked(it, d)) {
        (moves[liftKey(it)] ||= { name: it.name, values: [] }).values.push([d, logged(it, d), it]);
      }
    })
  );
  if (!moves[moveKey]) moveKey = Object.keys(moves)[0];
  const obj = moves[moveKey];
  if (!obj)
    return `<div class="group insight"><h3>从第一个动作开始</h3><p>完成力量动作后，这里会显示每次的组数、实际次数和重量。在动作详情点「记录」填写。</p>${btn('today', '看今天的训练 ' + ico('ArrowRight', 16), 'compact')}</div>`;
  const actual = obj.values.filter((a) => !a[1].simple);
  const k = actual.some((a) => a[1].load != null)
    ? 'load'
    : actual.some((a) => a[1].reps != null)
      ? 'reps'
      : 'sets';
  const points = actual
    .map(([d, rec, it]) => [d, k === 'sets' ? it.sets : rec[k]])
    .filter((a) => a[1] != null)
    .reverse();
  return `<div class="group insight"><select id="exerciseChoice" aria-label="力量动作">${Object.keys(
    moves
  )
    .map(
      (m) =>
        `<option value="${esc(m)}" ${m === moveKey ? 'selected' : ''}>${esc(moves[m].name)}</option>`
    )
    .join('')}</select>
    ${chart(points, { sets: '完成组数', reps: '次 / 组', load: perHand(obj.values[0][2]) ? 'kg / 单手' : 'kg' }[k])}
    <p>简化做法单独标记，不参与曲线比较。</p>
    ${obj.values.map(([d, r, it]) => btn('past', `<span>${shortDate(d)}</span><b>${r.simple ? '简化 · ' : ''}${it.sets} 组${r.reps != null ? ' × ' + r.reps + ' 次' + (it.side ? ' / 侧' : '') : ''}${r.load != null ? ' · ' + loadText(it, r.load) : ''}${r.spare != null ? '<small>末组余 ' + r.spare + ' 次</small>' : ''}</b>${ico('ChevronRight', 16)}`, 'statrow', d + '|' + it.id)).join('')}</div>`;
}
function feelChart(dates) {
  return `<div class="group insight"><h3>不适程度</h3><p>0 代表没有不适，10 代表不适最强。</p>
   ${['back', 'neck']
     .map((k, i) => {
       const pts = dates
         .filter((d) => data.days[d].feel?.[k] != null)
         .map((d) => [d, data.days[d].feel[k]])
         .reverse();
       return '<h4>' + ['腰部', '肩颈'][i] + '</h4>' + (chart(pts, '分') || '<p>还没有记录</p>');
     })
     .join('')}${btn('todayFeel', '记录今天的感受', 'primary wide')}</div>`;
}
function bodyChart() {
  const days = keys(data.body),
    pts = days.filter((d) => data.body[d][metric] != null).map((d) => [d, data.body[d][metric]]);
  return `<div class="group insight">
   <select id="measurement" aria-label="测量指标">${Object.keys(measurements)
     .map((k) => `<option value="${k}" ${k === metric ? 'selected' : ''}>${measurements[k][0]}</option>`)
     .join('')}</select>
   ${chart(pts, measurements[metric][1]) || '<p>在相近时间、相同位置测量，方便对比。初始资料不计入测量记录。</p>'}
   ${btn('measure', ico('Plus', 19) + ' 记录围度与体重', 'primary wide')}
   ${days
     .reverse()
     .map((d) =>
       btn(
         'measure',
         `<span>${d}</span><b>${data.body[d][metric] ?? '—'} ${measurements[metric][1]}</b>${ico('ChevronRight', 16)}`,
         'statrow',
         d
       )
     )
     .join('')}</div>`;
}
function measure(d = local()) {
  bodyDate = d;
  openSheet(
    'measure',
    '记录身体数据',
    dateField('measureDay', d) +
      Object.entries(measurements)
        .map(([k, [name, unit, min, max]]) => field(k, name, data.body[d]?.[k], unit, min, max))
        .join('') +
      '<p>可只填一项。体脂率和肌肉量是体脂秤估算值。</p>' +
      btn('saveMeasure', '保存', 'primary wide') +
      (data.body[d] ? btn('deleteMeasure', '删除当天测量', 'danger wide') : '')
  );
}
function saveMeasure() {
  if (!valid()) return;
  const values = {};
  for (const k of Object.keys(measurements)) if (value(k) != null) values[k] = value(k);
  if (!Object.keys(values).length) {
    toast('至少填写一项测量数据');
    return;
  }
  data.body[bodyDate] = values;
  if (save()) reload();
}
function photoChart() {
  const dates = keys(data.photos).filter((d) => data.photos[d][view]);
  if (!dates.includes(to)) to = dates[dates.length - 1];
  if (!dates.includes(from) || from === to) from = dates.find((d) => d !== to);
  const pair = [from, to]
    .map((d, i) => {
      if (!d) return btn('photoPick', ico('Camera', 24) + '添加照片', 'emptyPhoto');
      return `<div>${btn('bigPhoto', `<img src="private/${esc(data.photos[d][view])}" alt="${d}${viewpoints[view]}">`, 'photo', d)}
       <select aria-label="${i ? '右' : '左'}侧照片日期" id="${i ? 'to' : 'from'}">${dates.map((v) => `<option value="${v}" ${v === d ? 'selected' : ''}>${v}</option>`).join('')}</select></div>`;
    })
    .join('');
  return `<div class="group insight">
    <div class="angles">${Object.entries(viewpoints)
      .map(([k, v]) => btn('view', v, k === view ? 'hit' : '', k))
      .join('')}</div>
    <div class="pair">${pair}</div>
    <p>选择相同角度、不同日期的照片。点击照片可以放大或删除。</p>${btn('photoPick', ico('Images', 18) + ' 添加' + viewpoints[view] + '照片', 'primary wide')}
    <p>照片只保存在本机，卸载会清除应用内副本。原相册不受影响。</p></div>`;
}
function pick(d = local()) {
  photoDate = d;
  openSheet(
    'pick',
    '添加' + viewpoints[view] + '照片',
    dateField('photoDay', d) +
      '<p>' +
      (data.photos[d]?.[view]
        ? '该日期已有照片，选取新照片将替换应用内的原图。'
        : '尽量保持光线、距离和站姿一致。') +
      '</p>' +
      btn('selectPhoto', ico('Images', 18) + ' 从相册选择', 'primary wide')
  );
}
window.onPhoto = (token, file, error) => {
  if (error) {
    toast(error);
    return;
  }
  if (!file) return;
  const [d, v] = token.split('_'),
    previous = data.photos[d]?.[v];
  (data.photos[d] ||= {})[v] = file;
  if (save()) {
    if (previous) native?.discard(previous);
    view = v;
    from = '';
    to = '';
    tab = 'progress';
    track = 'photos';
    detail = -1;
    draw();
    toast('已保存到本机');
  } else native?.discard(file);
};
function bigPhoto(d) {
  openSheet(
    'photo',
    d + ' · ' + viewpoints[view],
    `<img class="fullPhoto" alt="体态记录" src="private/${esc(data.photos[d][view])}">` +
      btn('deletePhoto', '删除这张照片', 'danger wide', d)
  );
}
function confirmDeletion(kind, d) {
  const photo = kind === 'photo';
  openSheet(
    'confirm',
    '确认删除',
    `<p>将删除 ${d} 的${photo ? viewpoints[view] + '照片副本' : '全部测量数据'}，无法撤销。</p>` +
      btn(photo ? 'removePhoto' : 'removeMeasure', '确认删除', 'primary wide', d)
  );
}
function profile() {
  const r = data.profile;
  openSheet(
    'profile',
    '个人资料 · 选填',
    field('age', '年龄', r.age, '岁', 18, 99, 1) +
      field('height', '身高', r.height, 'cm', 100, 230, 0.1) +
      ['weight', 'fat', 'muscle']
        .map((k) => {
          const [name, u, min, max] = measurements[k];
          return field(k, name, r[k], u, min, max, 0.1);
        })
        .join('') +
      `<p id="bmi"></p><p>体脂率和肌肉量是估算值。这里的起始数据不自动写入每日测量，也不设置减重目标。</p>` +
      btn('saveProfile', '保存资料', 'primary wide')
  );
  bmi();
}
function bmi() {
  $('bmi').textContent =
    value('weight') && value('height')
      ? 'BMI　' + (value('weight') / (value('height') / 100) ** 2).toFixed(1)
      : '';
}
function schedule() {
  openSheet(
    'start',
    '计划开始日',
    dateField('startDate', data.settings.start) +
      '<p>开始日所在周为第 1 周，之后每周一进入下一周。修改后保留所有历史记录。</p>' +
      btn('saveStart', '保存日期', 'primary wide')
  );
}
