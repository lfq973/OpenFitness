'use strict';
// Native playback keeps the metronome independent from each exercise countdown.
let timerPending = null,
  lastPulse = '',
  pulseError = '',
  beatBusy = false;
function command(action, seconds = 0, label = '', key = '') {
  if (!native) {
    toast('请在手机应用内使用声音和计时');
    return;
  }
  if (
    (action === 'start' || action === 'resume' || (action === 'beat' && !pulse.beat)) &&
    native.muted()
  )
    toast('媒体音量为零，请调高音量以听到提示');
  native.command(action, seconds, label, key);
  setTimeout(poll, 110);
}
function poll() {
  if (!native || !visible || broken || !data) return;
  const raw = native.timer();
  if (raw === lastPulse) return;
  lastPulse = raw;
  pulse = JSON.parse(raw);
  if (pulse.error && pulse.error !== pulseError) toast(pulse.error);
  pulseError = pulse.error;
  renderTimer();
}
function renderTimer() {
  const showing = pulse.mode !== 'idle',
    done = pulse.mode === 'done',
    paused = pulse.mode === 'paused';
  document.body.classList.toggle('countdown', showing);
  document.querySelectorAll('.beat').forEach((b) => {
    b.classList.toggle('on', pulse.beat);
    b.setAttribute('aria-pressed', String(pulse.beat));
  });
  if (tab === 'training') {
    const list = steps(current());
    document.querySelectorAll('[data-act="time"]').forEach((b) => {
      const it = list[+b.dataset.key];
      if (!it) return;
      const key = date + ':' + it.id + ':' + Math.min(count(it), total(it) - 1);
      const active = key === pulse.key && showing && !done;
      if (b.classList.contains('alarm')) {
        const name = active ? (paused ? 'Play' : 'Pause') : 'Timer';
        if (b.dataset.mode !== name) {
          b.dataset.mode = name;
          b.innerHTML = ico(name, 20);
        }
      } else {
        if (!b.dataset.original) b.dataset.original = b.innerHTML;
        const text = active
          ? ico(paused ? 'Play' : 'Pause', 18) + (paused ? '继续 ' : '暂停 ') + clock(pulse.remaining)
          : b.dataset.original;
        if (text !== b.innerHTML) b.innerHTML = text;
      }
    });
  }
  const el = $('timer');
  if (!showing) {
    el.innerHTML = '';
    el.dataset.state = '';
    return;
  }
  const state = [pulse.mode, pulse.key, pulse.total].join('|');
  if (el.dataset.state !== state) {
    el.dataset.state = state;
    el.innerHTML = `<div class="barfill"></div>
      <span class="grow"><strong>${esc(pulse.label)}</strong><small>${done ? '计时结束' : paused ? '已暂停' : '倒计时'}</small></span>
      <b id="clock"></b>${done ? ib('cancel', 'Check', '关闭提示', '', 'glass') : ib(paused ? 'resume' : 'pause', paused ? 'Play' : 'Pause', paused ? '继续' : '暂停', '', 'glass')}
      ${done ? ib('again', 'RotateCcw', '重新计时', '', 'glass') : ib('cancel', 'Square', '结束计时', '', 'glass', 17)}`;
  }
  $('clock').textContent = clock(pulse.remaining);
  el.querySelector('.barfill').style.width =
    100 - (100 * pulse.remaining) / Math.max(pulse.total, 1) + '%';
}
function timerFor(n) {
  const it = steps(current())[n],
    idx = Math.min(count(it), total(it) - 1);
  const label = it.seconds ? it.name + ' ' + sideName(it, idx) : '组间休息';
  const key = date + ':' + it.id + ':' + idx;
  if (['running', 'paused'].includes(pulse.mode)) {
    if (pulse.key === key) {
      command(pulse.mode === 'paused' ? 'resume' : 'pause');
      return;
    }
    timerPending = [it.seconds || it.rest, label, key];
    openSheet(
      'replace',
      '更换计时项目',
      `<p>「${esc(pulse.label)}」还有 ${clock(pulse.remaining)}，要结束它并开始「${esc(label.trim())}」吗？</p>` +
        btn('replace', '开始新的倒计时', 'primary wide') +
        btn('dismiss', '保留原计时', 'wide soft')
    );
    return;
  }
  if (it.seconds || it.rest) command('start', it.seconds || it.rest, label, key);
}
function stepUnit(i) {
  const it = steps(current())[detail],
    n = count(it);
  if (i > n) {
    toast('请按顺序完成');
    return;
  }
  finish(detail, i === n ? n + 1 : i, i === n);
}
async function about() {
  openSheet(
    'about',
    config.name,
    `<p>版本 ${esc(config.version)} · 离线训练</p><p>数据和照片副本只保存在本机。清除应用数据或卸载将同时清除这些记录。</p><p>右上角声波图标可开启每秒滴答声。倒计时按每侧、每组单独计时，到点后三声提示，完成动作需要自己确认。</p><p>动作示范和肌群着色用于辅助理解，不能代替专业评估。</p><h3>开源与素材说明</h3><pre id="licenses"></pre>`
  );
  const files = await Promise.all(
    [
      'LICENSE.txt',
      'ASSETS.txt',
      'anatomy/MuscleModel-NOTICE.txt',
      'anatomy/MuscleModel-LICENSE.txt',
      'motion/credits.txt',
      'motion/ThreeJS-LICENSE.txt',
      'motion/MakeHuman-CC0.txt',
      'lucide-license.txt',
    ].map((f) =>
      fetch(f)
        .then((r) => (r.ok ? r.text() : ''))
        .catch(() => '')
    )
  );
  if ($('licenses')) $('licenses').textContent = files.join('\n\n');
}
const actions = {
  nav: (k) => {
    detail = -1;
    tab = k;
    if (k === 'training') date = local();
    draw();
  },
  today: () => go(),
  back: () => window.onDeviceBack(),
  day: go,
  calendar: () => calendar((tab === 'training' ? date : local()).slice(0, 7)),
  changeMonth: calendar,
  dismiss,
  detail: (k) => showStep(+k),
  step: (k) => showStep(detail + Number(k)),
  simple: toggleSimple,
  begin: () => {
    const { complete, list } = info();
    if (complete && !preview()) feeling(true);
    else
      showStep(
        Math.max(
          0,
          list.findIndex((it) => !checked(it))
        )
      );
  },
  check: (k) => {
    const it = steps(current())[+k];
    if (checked(it)) finish(+k, 0);
    else if (total(it) > 1) showStep(+k);
    else finish(+k, 1);
  },
  unit: (k) => stepUnit(+k),
  log: noteForm,
  saveLog: saveNote,
  replay: () => {
    viewer?.replay();
    playing = true;
    playIcon();
  },
  play: () => {
    if (playing) viewer?.pause();
    else viewer?.play();
    playing = !playing;
    playIcon();
  },
  angle: (k, el) => {
    angle = angle === 'back' ? 'front' : 'back';
    viewer?.[angle]();
    el.textContent = angle === 'front' ? '背面' : '正面';
  },
  beat: () => {
    if (beatBusy) return;
    beatBusy = true;
    setTimeout(() => {
      beatBusy = false;
    }, 380);
    if (native && (pulse.beat || !native.muted()))
      toast(pulse.beat ? '已关闭每秒滴答' : '已开启每秒滴答 · 再点关闭');
    command('beat');
  },
  time: (k) => timerFor(+k),
  resume: () => command('resume'),
  pause: () => command('pause'),
  cancel: () => command('cancel'),
  again: () => command('start', pulse.total, pulse.label, pulse.key),
  replace: () => {
    dismiss();
    command('start', ...timerPending);
    timerPending = null;
  },
  feel: () => feeling(),
  todayFeel: () => {
    date = local();
    feeling();
  },
  saveFeel,
  score: (k, el) => {
    const prev = el.parentNode.querySelector('.hit');
    prev?.classList.remove('hit');
    if (prev !== el) el.classList.add('hit');
  },
  past: (k) => {
    const [d, id] = k.split('|');
    go(d);
    showStep(steps(current()).findIndex((it) => it.id === id));
  },
  track: (k) => {
    track = k;
    draw();
  },
  measure: (k) => measure(k || local()),
  saveMeasure,
  deleteMeasure: () => confirmDeletion('measure', bodyDate),
  removeMeasure: (d) => {
    delete data.body[d];
    if (save()) reload();
  },
  view: (k) => {
    view = k;
    from = to = '';
    reload();
  },
  photoPick: () => pick(),
  selectPhoto: () => {
    if (!valid()) return;
    if (!native) {
      toast('请在手机应用内选择相册');
      return;
    }
    native.pick(photoDate + '_' + view);
  },
  bigPhoto,
  deletePhoto: (d) => confirmDeletion('photo', d),
  removePhoto: (d) => {
    const file = data.photos[d][view];
    delete data.photos[d][view];
    if (save()) {
      native?.discard(file);
      reload();
    }
  },
  profile,
  saveProfile: () => {
    if (!valid()) return;
    for (const id of ['age', 'height', 'weight', 'fat', 'muscle']) data.profile[id] = value(id);
    if (save()) {
      reload();
      toast('初始资料已更新');
    }
  },
  schedule,
  saveStart: () => {
    if (!valid()) return;
    data.settings.start = $('startDate').value;
    if (save()) {
      reload();
      toast('计划开始日已更新');
    }
  },
  ...studioActions,
  about,
};
function playIcon() {
  const el = document.querySelector('[data-act="play"]');
  if (el) {
    el.innerHTML = ico(playing ? 'Pause' : 'Play', 18);
    el.setAttribute('aria-label', playing ? '暂停动画' : '播放动画');
  }
}
document.addEventListener('click', (e) => {
  if (broken || !data) return;
  if (e.target === $('veil')) {
    dismiss();
    return;
  }
  const el = e.target.closest('button[data-act]');
  if (el && actions[el.dataset.act]) actions[el.dataset.act](el.dataset.key, el);
});
document.addEventListener('change', (e) => {
  const id = e.target.id,
    v = e.target.value;
  if (!v) return;
  if (id === 'exerciseChoice') {
    moveKey = v;
    reload();
  }
  if (id === 'measurement') {
    metric = v;
    reload();
  }
  if (id === 'from') {
    if (to === v) to = from;
    from = v;
    reload();
  }
  if (id === 'to') {
    if (from === v) from = to;
    to = v;
    reload();
  }
  if (id === 'photoDay' && e.target.validity.valid) pick(v);
  if (id === 'measureDay' && e.target.validity.valid) measure(v);
});
document.addEventListener('input', (e) => {
  if (sheet === 'profile') bmi();
});
window.onDeviceBack = () => {
  if (!data || broken) return false;
  if (sheet) {
    if (sheet === 'libInfo' && browseMode === 'select') chooseExercise();
    else dismiss();
  } else if (detail >= 0) showStep(-1);
  else if (tab !== 'training' || date !== local()) go();
  else if (pulse.mode === 'done') command('cancel');
  else return false;
  return true;
};
window.setVisible = (active, resumed) => {
  visible = active;
  if (!active) {
    viewer?.pause();
    previewPlayer?.pause();
    return;
  }
  if (!sheet && playing) viewer?.play();
  if (sheet === 'libInfo' && libPlaying) previewPlayer?.play();
  if (data && !broken && isHome() && !sheet && ((resumed && date !== local()) || seenDay !== local())) {
    seenDay = local();
    go();
  }
  poll();
};
async function boot() {
  const read = async (path) => {
    const r = await fetch(path);
    if (!r.ok) throw Error(path);
    return r.json();
  };
  try {
    const [c, schema, library] = await Promise.all(
      ['config.json', 'plans/schema.json', 'exercises/library.json'].map(read)
    );
    config = c;
    document.title = config.name;
    Plan = OpenFitnessPlans.create(schema, library);
    templates = Object.create(null);
    await Promise.all(
      config.templates.map(async (id) => {
        const plan = Plan.validate(await read('plans/' + id + '.json'));
        if (plan.id !== id) throw Error('文件名与计划编号不符 ' + id);
        templates[id] = plan;
      })
    );
    if (!templates[config.defaultPlan]) throw Error('没有默认计划');
  } catch (e) {
    broken = true;
    $('screen').textContent = '无法读取应用内计划，请检查安装包或配置文件。 ' + e.message;
    return;
  }
  loadState();
  if (broken) {
    $('screen').textContent = '无法读取本地记录，已暂停写入。请保留应用数据并重新打开。';
    return;
  }
  applyTheme();
  draw();
  poll();
  setInterval(poll, 300);
  setInterval(() => {
    if (visible && local() !== seenDay && !sheet && isHome()) {
      seenDay = local();
      go();
    }
  }, 15000);
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
