/** Natural-language quick add: dates, priority (!high), tags (#tag), recurrence. */

const WEEKDAY_MAP = {
  日: 0,
  天: 0,
  sun: 0,
  sunday: 0,
  一: 1,
  mon: 1,
  monday: 1,
  二: 2,
  tue: 2,
  tuesday: 2,
  三: 3,
  wed: 3,
  wednesday: 3,
  四: 4,
  thu: 4,
  thursday: 4,
  五: 5,
  fri: 5,
  friday: 5,
  六: 6,
  sat: 6,
  saturday: 6,
};

function fmt(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDays(base, n) {
  const d = new Date(base);
  d.setDate(d.getDate() + n);
  return d;
}

function nextWeekday(base, weekday) {
  const d = new Date(base);
  const diff = (weekday - d.getDay() + 7) % 7 || 7;
  d.setDate(d.getDate() + diff);
  return d;
}

export function parseTaskInput(title, now = new Date()) {
  let text = String(title ?? '');
  let dueDate = '';
  let priority = '';
  const tags = [];
  let recurrence = '';

  // priority: !high / !medium / !low / !高 / !中 / !低
  text = text.replace(/!(high|medium|low|高|中|低|急|紧急)(?=\s|$)/gi, (_m, p) => {
    const key = p.toLowerCase();
    priority = key === '高' || key === '急' || key === '紧急' ? 'high' : key === '中' ? 'medium' : key === '低' ? 'low' : key;
    return '';
  });

  // tags: #tag
  text = text.replace(/(^|\s)#([\w\u4e00-\u9fff\-/]+)/g, (_m, sp, tag) => {
    tags.push(tag);
    return sp;
  });

  // recurrence
  const recMatch = /(?:每天|每日|every\s*day|daily)\s*$|(?:每周|every\s*week|weekly)\s*$|(?:每月|every\s*month|monthly)\s*$|(?:每个工作日|工作日|weekdays?)\s*$/i.exec(
    text.trim(),
  );
  if (recMatch) {
    const w = recMatch[0].toLowerCase();
    recurrence = w.includes('天') || w.includes('day') ? 'daily' : w.includes('周') || w.includes('week') ? 'weekly' : w.includes('月') || w.includes('month') ? 'monthly' : 'weekdays';
    text = text.trim().slice(0, recMatch.index).trim();
  }

  // explicit ISO date
  const iso = /(\d{4}-\d{2}-\d{2})/.exec(text);
  if (iso) {
    dueDate = iso[1];
    text = text.replace(iso[0], '').trim();
  }

  if (!dueDate) {
    const rel = /今天|today|明天|tomorrow|后天|大后天|下周一|下周二|下周三|下周四|下周五|下周六|下周日|(?:下)?(?:周|星期|礼拜)([一二三四五六日天])(?!\d*[:：])/i.exec(text);
    if (rel) {
      const token = rel[0].toLowerCase();
      let target = null;
      if (token === '今天' || token === 'today') target = new Date(now);
      else if (token === '明天' || token === 'tomorrow') target = addDays(now, 1);
      else if (token === '后天') target = addDays(now, 2);
      else if (token === '大后天') target = addDays(now, 3);
      else {
        const char = rel[1] || token.replace(/^(下周|周|星期|礼拜)/, '');
        const wd = WEEKDAY_MAP[char];
        if (wd != null) {
          target = nextWeekday(now, wd);
          if (token.startsWith('下')) target = addDays(target, 7);
        }
      }
      if (target) {
        dueDate = fmt(target);
        text = text.replace(rel[0], '').trim();
      }
    }
  }

  // "3天后", "2天内"
  if (!dueDate) {
    const days = /(\d+)\s*(?:天|days?)\s*(?:后|内|之后)/i.exec(text);
    if (days) {
      dueDate = fmt(addDays(now, Number(days[1])));
      text = text.replace(days[0], '').trim();
    }
  }

  text = text.replace(/\s{2,}/g, ' ').trim();
  return {
    title: text || String(title ?? '').trim() || '未命名任务',
    dueDate,
    priority,
    tags: [...new Set(tags)],
    recurrence,
  };
}

export function nextRecurrenceDate(dueDate, recurrence) {
  const base = dueDate ? new Date(`${dueDate}T00:00:00`) : new Date();
  if (recurrence === 'daily') return fmt(addDays(base, 1));
  if (recurrence === 'weekly') return fmt(addDays(base, 7));
  if (recurrence === 'monthly') {
    const d = new Date(base);
    d.setMonth(d.getMonth() + 1);
    return fmt(d);
  }
  if (recurrence === 'weekdays') {
    let d = addDays(base, 1);
    while (d.getDay() === 0 || d.getDay() === 6) d = addDays(d, 1);
    return fmt(d);
  }
  return dueDate;
}
