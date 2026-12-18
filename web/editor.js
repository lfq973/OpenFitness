'use strict';
// Work on copies. Only a completely valid week can replace the current schedule.
let editIndex = 0,
  editSection = 0,
  editItem = -1,
  replacement = false,
  draftItem;
const textField = (id, label, v, max, required = true) =>
  `<label class="field">${label}<input type="text" id="${id}" maxlength="${max}" value="${esc(v)}" ${required ? 'required' : ''}></label>`;
const selectField = (id, label, v, opts) =>
  `<label class="field">${label}<span class="push"></span><select id="${id}">${Object.entries(opts)
    .map(([k, t]) => `<option value="${esc(k)}" ${v === k ? 'selected' : ''}>${esc(t)}</option>`)
    .join('')}</select></label>`;
const raw = (id) =>
  $(id)
    .value.trim()
    .replace(/[\r\n\t]+/g, ' ');
const newId = (prefix) =>
  prefix + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
const targetDay = () => data.program.days[editIndex];
function editPlan() {
  const p = data.program;
  openSheet(
    'editPlan',
    '编辑计划',
    btn(
      'meta',
      `<span>计划名称与周期</span><b>${esc(p.title)}</b>${ico('ChevronRight', 16)}`,
      'statrow'
    ) +
      '<p>选择一天，调整动作和组次。已有打卡的日期保留当时的安排。</p>' +
      p.days
        .map((d, i) =>
          btn(
            'editDay',
            `<span>周${weekdays[i]}</span><span class="grow">${esc(d.title)}</span><em>${steps(d).length} 项</em>${ico('Pencil', 15)}`,
            'sessionRow',
            i
          )
        )
        .join('')
  );
}
function editDay(i = editIndex) {
  editIndex = Number(i);
  const d = targetDay(),
    live = Plan.forDay(Plan.shiftDate(mon(local()), editIndex), { start: local() }, data.program);
  openSheet(
    'editDay',
    '周' + weekdays[editIndex] + ' · ' + d.title,
    '<div class="spread">' +
      btn('editPlan', ico('ChevronLeft', 16) + '选择日期', 'compact') +
      btn('dayInfo', '修改标题与类型', 'compact') +
      '</div>' +
      live.sections
        .map(
          (
            s,
            j
          ) => `<div class="spread"><h3>${esc(s.title)}</h3>${btn('editSection', s.minutes + ' 分钟 ' + ico('Pencil', 14), 'compact', j)}</div>
      <div class="editblock">${s.items.map((it, k) => btn('editItem', thumb(it) + `<span class="grow"><strong>${esc(it.name)}</strong><small>${dose(it)}</small></span>${ico('ChevronRight', 16)}`, 'body librow', j + ',' + k)).join('')}
      ${btn('appendItem', ico('Plus', 17) + '添加动作', 'compact wide', j)}</div>`
        )
        .join('') +
      btn('editSection', '添加训练环节', 'soft wide', -1) +
      '<p>每个环节可编辑预估分钟数。请把休息和换边时间计算在内。</p>'
  );
}
function commitDay(callback) {
  const p = clonePlan();
  callback(p.days[editIndex]);
  if (installPlan(p)) editDay();
}
function chooseExercise() {
  browseMode = 'select';
  libraryFilter = 'all';
  lastSearch = '';
  openSheet('pickMove', '选择动作', searchBox() + '<div id="pickResults">' + searchContent() + '</div>');
}
function editExercise(exId) {
  const d = targetDay();
  const old = editItem < 0 ? null : d.sections[editSection].items[editItem];
  const ex = Plan.lookup(data.program, exId || old.exerciseId);
  const cardio = /有氧|步行|步机|跑步|走路|泳|轻松跑|放松|拉伸|呼吸|悬挂|休息/.test(ex.name + ex.target);
  const item = (draftItem = old
    ? { ...old, exerciseId: ex.id, tip: ex.id === old.exerciseId ? old.tip : '' }
    : {
        slotId: newId('slot'),
        exerciseId: ex.id,
        sets: 1,
        ...(cardio ? { seconds: 30 } : { reps: [8, 12], rest: 60 }),
      });
  const mode = item.seconds
    ? 'seconds'
    : item.distanceM
      ? 'distanceM'
      : item.rest != null
        ? 'strength'
        : 'reps';
  openSheet(
    'editItem',
    ex.name,
    selectField('unitType', '训练方式', mode, {
      strength: '按组训练',
      reps: '按次练习',
      seconds: '按秒计时',
      distanceM: '按距离记录',
    }) +
      field('sets', '组数', item.sets, '组', 1, 12, 1, '必填', true) +
      '<div id="doses"></div>' +
      selectField('perSide', '单侧练习', item.perSide ? 'yes' : 'no', {
        no: '双侧一起',
        yes: '左右分开',
      }) +
      textField('tip', '提示', item.tip || '', 200, false) +
      '<p>按组训练可记录次数和余力。单侧计时分别打卡，按次练习做完两侧后打卡。</p>' +
      btn('saveExercise', editItem < 0 ? '加入计划' : '保存动作', 'wide primary') +
      (editItem < 0
        ? ''
        : `<div class="duo">${btn('swap', '替换动作', 'soft') + btn('duplicate', '再做一轮', 'soft')}</div>
    <div class="duo">${btn('reorder', ico('ArrowUp', 15) + '上移', 'soft', -1) + btn('reorder', ico('ArrowDown', 15) + '下移', 'soft', 1)}</div>` +
          btn('deleteItem', '移除动作', 'wide danger'))
  );
  setDoses(mode);
}
function setDoses(mode) {
  const it = draftItem;
  const numeric = (id, label, v, unit, min, max) => field(id, label, v, unit, min, max, 1, '必填', true);
  $('doses').innerHTML =
    mode === 'seconds'
      ? numeric('seconds', '每组时长', it.seconds || 30, '秒', 1, 7200)
      : mode === 'distanceM'
        ? numeric('distanceM', '每组距离', it.distanceM || 100, '米', 1, 100000)
        : numeric('minReps', '最少次数', it.reps?.[0] || 8, '次', 1, 999) +
          numeric('maxReps', '最多次数', it.reps?.[1] || 12, '次', 1, 999) +
          (mode === 'strength' ? numeric('rest', '组间休息', it.rest ?? 60, '秒', 0, 900) : '');
}
document.addEventListener('change', (e) => {
  if (e.target.id === 'unitType') setDoses(e.target.value);
});
function updateList(fn) {
  commitDay((d) => fn(d.sections[editSection].items));
}
function addToDay(id) {
  openSheet(
    'dayPicker',
    '添加到哪一天',
    data.program.days
      .map((d, i) =>
        btn(
          'addToSection',
          `<span>周${weekdays[i]}</span><span class="grow">${esc(d.title)}</span>${ico('ChevronRight', 16)}`,
          'sessionRow',
          i + ',' + id
        )
      )
      .join('')
  );
}
const editorActions = {
  editPlan,
  editDay,
  addToDay,
  pickBack: chooseExercise,
  meta: () => {
    const p = data.program;
    openSheet(
      'meta',
      '名称与周期',
      textField('programTitle', '名称', p.title, 30) +
        field('weeks', '训练周期', p.weeks, '周', 1, 52, 1, '必填', true) +
        '<textarea rows="4" id="description" maxlength="240">' +
        esc(p.description) +
        '</textarea>' +
        (p.progression ? '<p>缩短周期至加组周之前，将同步取消自动显示的加组选项。</p>' : '') +
        btn('saveMeta', '保存计划', 'primary wide')
    );
  },
  saveMeta: () => {
    if (!valid()) return;
    const p = clonePlan();
    Object.assign(p, {
      weeks: value('weeks'),
      title: raw('programTitle'),
      description: raw('description'),
    });
    if (p.progression?.fromWeek > p.weeks) delete p.progression;
    if (installPlan(p)) editPlan();
  },
  dayInfo: () => {
    const d = targetDay();
    openSheet(
      'dayInfo',
      '周' + weekdays[editIndex],
      textField('name', '标题', d.title, 18) +
        textField('focus', '重点', d.focus, 36) +
        selectField('kind', '类型', d.kind, { strength: '力量', walk: '有氧', recovery: '恢复' }) +
        btn('saveDay', '保存', 'primary wide')
    );
  },
  saveDay: () =>
    commitDay((d) => Object.assign(d, { title: raw('name'), focus: raw('focus'), kind: raw('kind') })),
  editSection: (j) => {
    editSection = +j;
    const section = targetDay().sections[editSection];
    openSheet(
      'section',
      section ? '修改环节' : '新建环节',
      textField('name', '名称', section?.title || '自由训练', 24) +
        field('duration', '预计时长', section?.minutes || 10, '分钟', 1, 240, 1, '必填', true) +
        (section ? '' : '<p>新环节先放入一分钟的轻松走，可再添加动作或替换它。</p>') +
        btn('saveSection', '保存', 'primary wide') +
        (section && targetDay().sections.length > 1
          ? btn('deleteSection', '删除整个环节', 'danger wide')
          : '')
    );
  },
  saveSection: () => {
    if (!valid()) return;
    commitDay((d) => {
      const fields = { title: raw('name'), minutes: value('duration') };
      if (editSection < 0)
        d.sections.push({
          ...fields,
          items: [{ slotId: newId('walk'), exerciseId: 'walk', seconds: 60, sets: 1 }],
        });
      else Object.assign(d.sections[editSection], fields);
    });
  },
  deleteSection: () =>
    openSheet(
      'confirm',
      '删除整个环节',
      '<p>将移除该环节里的所有动作。之前的打卡记录仍会保留。</p>' +
        btn('confirmSection', '确定删除', 'wide danger') +
        btn('editDay', '取消', 'soft wide', editIndex)
    ),
  confirmSection: () => commitDay((d) => d.sections.splice(editSection, 1)),
  addToSection: (k) => {
    const [i, id] = k.split(',');
    editIndex = +i;
    openSheet(
      'sectionPicker',
      '选择环节',
      targetDay()
        .sections.map((s, j) =>
          btn(
            'place',
            `<span>${esc(s.title)}</span><b>${s.minutes} 分钟</b>${ico('ChevronRight', 16)}`,
            'statrow',
            j + ',' + id
          )
        )
        .join('')
    );
  },
  place: (k) => {
    const [j, id] = k.split(',');
    editSection = +j;
    editItem = -1;
    editExercise(id);
  },
  editItem: (k) => {
    [editSection, editItem] = k.split(',').map(Number);
    editExercise();
  },
  appendItem: (j) => {
    editSection = +j;
    editItem = -1;
    replacement = false;
    chooseExercise();
  },
  swap: () => {
    replacement = true;
    chooseExercise();
  },
  useMove: editExercise,
  saveExercise: () => {
    if (!valid()) return;
    const { slotId, exerciseId } = draftItem,
      mode = raw('unitType');
    const x = { slotId, exerciseId, sets: value('sets') };
    if (raw('tip')) x.tip = raw('tip');
    if (raw('perSide') === 'yes') x.perSide = true;
    if (mode === 'seconds' || mode === 'distanceM') x[mode] = value(mode);
    else {
      x.reps = [value('minReps'), value('maxReps')];
      if (mode === 'strength') x.rest = value('rest');
    }
    updateList((items) => {
      if (editItem < 0) items.push(x);
      else items[editItem] = x;
    });
  },
  duplicate: () =>
    updateList((items) => items.splice(editItem + 1, 0, { ...items[editItem], slotId: newId('slot') })),
  reorder: (k) =>
    updateList((items) => {
      const to = editItem + Number(k);
      if (to >= 0 && to < items.length) items.splice(to, 0, ...items.splice(editItem, 1));
    }),
  deleteItem: () => {
    if (targetDay().sections[editSection].items.length === 1)
      return toast('每个环节至少留一项，也可删除整个环节');
    openSheet(
      'confirm',
      '移除动作',
      '<p>已完成的训练记录不会被删除。</p>' +
        btn('confirmItem', '确定移除', 'danger wide') +
        btn('editDay', '取消', 'wide soft', editIndex)
    );
  },
  confirmItem: () => updateList((items) => items.splice(editItem, 1)),
  deleteCustom: (id) => {
    if (data.program.days.some((d) => steps(d).some((it) => it.exerciseId === id)))
      return toast('请先从每周安排中移除此动作');
    openSheet(
      'confirm',
      '移除自建动作',
      '<p>历史记录不受影响。</p>' + btn('confirmCustom', '确定移除', 'wide danger', id)
    );
  },
  confirmCustom: (id) => {
    const p = clonePlan();
    p.customExercises = p.customExercises.filter((x) => x.id !== id);
    if (installPlan(p)) {
      tab = 'library';
      libraryFilter = 'own';
      draw();
    }
  },
  newMove: () =>
    openSheet(
      'newMove',
      '自建文字动作',
      textField('name', '名称', '', 36) +
        textField('focus', '训练部位', '', 60) +
        textField('equipment', '器械', '', 36, false) +
        selectField('loadUnit', '负重', '', {
          '': '不记录重量',
          pair: '单手重量',
          single: '单只重量',
          total: '总重量',
        }) +
        '<textarea id="guidance" rows="3" placeholder="动作说明与要点" maxlength="320"></textarea>' +
        '<p>自建动作保存在当前计划里，分享计划时会一起导出。请勿填写个人资料。</p>' +
        btn('saveMove', '保存到动作库', 'primary wide')
    ),
  saveMove: () => {
    const p = clonePlan(),
      ex = { id: newId('own'), name: raw('name'), target: raw('focus'), action: raw('guidance') };
    if (raw('equipment')) ex.equipment = raw('equipment');
    if (raw('loadUnit')) ex.loadUnit = raw('loadUnit');
    (p.customExercises ||= []).push(ex);
    if (installPlan(p)) {
      tab = 'library';
      libraryFilter = 'own';
      draw();
      libInfo(ex.id);
    }
  },
};
