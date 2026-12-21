/* OpenFitness v1. Shared by both apps, the browser preview and tools/check.cjs. */
(function (root) {
  'use strict';
  const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const DAY = 86400000,
    LIMIT = 512 * 1024;
  function ordinal(s) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw Error('日期格式应为 YYYY-MM-DD');
    const n = Date.parse(s + 'T00:00:00Z');
    if (!Number.isFinite(n) || new Date(n).toISOString().slice(0, 10) !== s) throw Error('日期不存在');
    return n / DAY;
  }
  const dayFor = (d) => ((((ordinal(d) + 3) % 7) + 7) % 7) + 1;
  const shiftDate = (d, n) => new Date((ordinal(d) + n) * DAY).toISOString().slice(0, 10);
  const monday = (d) => ordinal(d) - dayFor(d) + 1;
  const weekFor = (d, start) => Math.floor((monday(d) - monday(start)) / 7) + 1;
  const sizeOf = (text) => new TextEncoder().encode(text).length;
  const error = (path, message) => {
    throw new Error(path + ' · ' + message);
  };

  // Only the schema shipped with the app is consulted. Never resolve imported URLs.
  function check(schema, rule, v, path) {
    if (rule.$ref) return check(schema, schema.$defs[rule.$ref.split('/').pop()], v, path);
    if (rule.enum && !rule.enum.includes(v)) error(path, '请选择 ' + rule.enum.join(' / '));
    if (own(rule, 'const') && v !== rule.const) error(path, '仅支持 ' + rule.const);
    if (rule.type === 'object') {
      if (!v || typeof v !== 'object' || Array.isArray(v)) error(path, '需要对象');
      for (const k of rule.required) if (!own(v, k)) error(path, '缺少 ' + k);
      if (rule.oneOf && rule.oneOf.filter((r) => r.required.every((k) => own(v, k))).length !== 1)
        error(path, '次数、秒数和距离只能填写一种');
      for (const k of Object.keys(v)) {
        if (!own(rule.properties, k)) error(path, '不支持的字段 ' + k.slice(0, 32));
        check(schema, rule.properties[k], v[k], path + '.' + k);
      }
    } else if (rule.type === 'array') {
      if (!Array.isArray(v) || v.length < rule.minItems || v.length > rule.maxItems)
        error(
          path,
          rule.minItems === rule.maxItems
            ? '应有 ' + rule.minItems + ' 项'
            : '应有 ' + rule.minItems + '–' + rule.maxItems + ' 项'
        );
      v.forEach((x, i) => check(schema, rule.items, x, path + '[' + (i + 1) + ']'));
    } else if (rule.type === 'string') {
      if (
        typeof v !== 'string' ||
        !v.trim() ||
        [...v].length > rule.maxLength ||
        !new RegExp(rule.pattern, 'u').test(v) ||
        /[\uD800-\uDFFF]/u.test(v)
      )
        error(path, '请检查字符和长度，最多 ' + rule.maxLength + ' 字');
      if (
        rule.pattern === schema.properties.id.pattern &&
        (own(Object.prototype, v) || v === 'prototype')
      )
        error(path, '保留标识');
    } else if (rule.type === 'integer') {
      if (!Number.isInteger(v) || v < rule.minimum || v > rule.maximum)
        error(path, '请填 ' + rule.minimum + '–' + rule.maximum + ' 的整数');
    } else if (rule.type === 'boolean' && typeof v !== 'boolean') error(path, '需要布尔值');
  }

  function create(schema, library) {
    const guide = Object.create(null);
    for (const x of library) {
      check(schema, schema.properties.id, x.id, '动作编号');
      if (!x.id || own(guide, x.id) || !x.action || !x.name || !x.target)
        throw Error('检查动作库 ' + x.id);
      guide[x.id] = x;
    }
    function validate(input) {
      if (typeof input === 'string' && sizeOf(input) > LIMIT) throw Error('文件超过 512 KiB');
      let p;
      try {
        p = typeof input === 'string' ? JSON.parse(input.replace(/^\uFEFF/, '')) : clone(input);
      } catch {
        throw Error('无法解析计划，请选择 UTF-8 JSON 文件');
      }
      check(schema, schema, p, '计划');
      if (sizeOf(JSON.stringify(p, null, 2)) > LIMIT) throw Error('计划过大，请减少内容');
      const known = new Set(Object.keys(guide));
      for (const ex of p.customExercises || []) {
        if (known.has(ex.id)) error('动作编号重复', ex.id);
        known.add(ex.id);
      }
      if (p.progression && p.progression.fromWeek > p.weeks) error('加组周', '超过计划周数');
      p.days.forEach((day, i) => {
        const slots = new Set(),
          label = '周' + '一二三四五六日'[i];
        for (const s of day.sections)
          for (const item of s.items) {
            if (slots.has(item.slotId)) error(label, '位置重复 ' + item.slotId);
            slots.add(item.slotId);
            if (!known.has(item.exerciseId)) error(label, '未找到动作 ' + item.exerciseId);
            if (item.reps && item.reps[0] > item.reps[1]) error(label, '次数下限高于上限');
          }
        if (slots.size > 64) error(label, '单日超过 64 项');
      });
      return p;
    }
    const lookup = (p, id) => guide[id] || (p.customExercises || []).find((x) => x.id === id);
    const clockDose = (s) => (s % 60 === 0 ? s / 60 + ' 分钟' : s + ' 秒');
    function forDay(date, s, p) {
      const day = dayFor(date),
        week = weekFor(date, s.start),
        d = p.days[day - 1];
      const plus =
        p.progression && s.extraSet && week >= p.progression.fromWeek && d.kind === 'strength';
      let workSets = 0,
        boosted = 0;
      const sections = d.sections.map((sec) => {
        let extra = 0;
        const items = sec.items.map((i) => {
          const ex = lookup(p, i.exerciseId),
            builtin = own(guide, i.exerciseId);
          const [reps = 0, hi = 0] = i.reps || [];
          const strength = !!(reps && own(i, 'rest'));
          let sets = i.sets;
          if (strength) {
            if (plus && boosted < p.progression.firstItems && sets < 12) {
              sets++;
              boosted++;
              extra += Math.ceil((i.rest + hi * 4 * (i.perSide ? 2 : 1)) / 60);
            }
            workSets += sets;
          }
          const dose = i.seconds
            ? clockDose(i.seconds)
            : i.distanceM
              ? i.distanceM + ' 米'
              : (reps === hi ? reps : reps + '–' + hi) + ' 次';
          return {
            id: i.slotId,
            move: i.exerciseId,
            motionId: ex.motionId || '',
            name: ex.name,
            custom: builtin ? null : ex,
            source: builtin ? null : p.id,
            sets,
            reps,
            maxReps: strength ? hi : 0,
            rest: i.rest || 0,
            seconds: i.seconds || 0,
            side: !!i.perSide,
            load: !!ex.loadUnit && strength,
            loadUnit: ex.loadUnit || '',
            dose: dose + (i.perSide ? ' / 侧' : ''),
            tip: i.tip || (i.perSide && !i.seconds ? '两侧完成计为一组。' : ''),
          };
        });
        return { title: sec.title, minutes: sec.minutes + extra, items };
      });
      return {
        program: p.id,
        programTitle: p.title,
        weeks: p.weeks,
        day,
        week,
        title: d.title,
        kind: d.kind,
        focus: d.focus,
        workSets,
        phase: week > p.weeks ? '保持训练' : p.title,
        sections,
        minutes: sections.reduce((n, x) => n + x.minutes, 0),
        subtitle: boosted ? '今天额外增加 ' + boosted + ' 组，暂时维持原重量。' : p.description,
        notice: '时长为估计值，按实际状态调整。动作引起疼痛请停下。',
      };
    }
    return { guide, lookup, validate, forDay, weekFor, dayFor, shiftDate, LIMIT };
  }
  if (typeof module !== 'undefined') module.exports = { create };
  else root.OpenFitnessPlans = { create };
})(globalThis);
