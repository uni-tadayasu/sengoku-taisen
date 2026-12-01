/* A facility's completed levels and its current construction are separate progress values. */
(function (global) {
  'use strict';
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const clamp = value => Math.max(0, Math.min(100, Number(value) || 0));
  const percentage = value => Math.round(clamp(value) * 10) / 10;
  const layouts = new Set(['card', 'compact', 'ledger', 'detail']);

  function describe({level = 0, maximum = Infinity, job = null, progress = 0} = {}) {
    const current = Number.isFinite(Number(level)) ? Math.max(0, Math.floor(Number(level))) : 0;
    const bounded = Number.isFinite(maximum) && maximum >= 1;
    const maximumLevel = bounded ? Math.floor(maximum) : null;
    const growth = bounded ? percentage(current / maximumLevel * 100) : null;
    const complete = bounded && current >= maximumLevel;
    return {
      level: current, maximum: maximumLevel, growth, complete, bounded,
      levelText: bounded ? `Lv.${current} / ${maximumLevel}` : `Lv.${current} · 上限なし`,
      stateText: complete ? '最高段階に到達' : current ? '完成した段階を表示' : '未建設',
      jobProgress: job ? (job.queued ? 0 : percentage(progress)) : null,
      jobCaption: job?.queued ? '予約待ち' : '普請',
      jobTarget: job ? Math.max(1, Math.floor(Number(job.targetLevel) || current + 1)) : null
    };
  }

  function fromGame(game, building, {level, maximum, job, jobKey, layout} = {}) {
    return markup({name: building.name,
      level: level ?? game.buildingLevel?.(building.id) ?? game.state?.buildings?.[building.id] ?? 0,
      maximum: maximum ?? game.buildingMax(building.id), job,
      jobKey: job && typeof jobKey === 'function' ? jobKey(job) : '',
      progress: job && !job.queued ? game.constructionProgress(job) : 0, layout});
  }

  function markup({name = '施設', level = 0, maximum = Infinity, job = null, jobKey = '', progress = 0, layout = 'card'} = {}) {
    const model = describe({level, maximum, job, progress});
    const mode = layouts.has(layout) ? layout : 'card';
    const growthLabel = model.bounded ? `${name}の育成率` : `${name}は上限なし、現在レベル${model.level}`;
    const growthRole = model.bounded ? `role="progressbar" aria-label="${escape(growthLabel)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${model.growth}" aria-valuetext="${escape(model.levelText + '、育成率' + model.growth + '%')}"` : `role="img" aria-label="${escape(growthLabel)}"`;
    const jobMarkup = job && jobKey ? `<span class="facility-radar-job" data-job-progress="${escape(jobKey)}" data-facility-radar-job role="progressbar" aria-label="${escape(name)}のLv.${model.jobTarget}への普請" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${model.jobProgress}" aria-valuetext="${model.jobCaption} ${model.jobProgress}%"><span data-radar-job-caption>${model.jobCaption}</span><b data-radar-job-value>${model.jobProgress}%</b></span>` : '';
    return `<span class="facility-radar facility-radar--${mode}${model.complete?' is-complete':''}${model.bounded?'':' is-unbounded'}${job?' has-construction':''}" data-facility-radar>
      <span class="facility-radar-screen" ${growthRole}>
        <span class="facility-radar-sweep" aria-hidden="true"></span>
        <svg class="facility-radar-grid" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
          <circle class="facility-radar-orbit" cx="50" cy="50" r="45"/>
          <circle class="facility-radar-orbit" cx="50" cy="50" r="31"/>
          <circle class="facility-radar-orbit" cx="50" cy="50" r="17"/>
          <path class="facility-radar-crosshair" d="M50 5V95M5 50H95M18 18L82 82M18 82L82 18"/>
          ${model.bounded?`<circle class="facility-radar-growth" cx="50" cy="50" r="45" pathLength="100" stroke-dasharray="${model.growth} 100" transform="rotate(-90 50 50)"/>`:''}
          ${job?`<circle class="facility-radar-job-arc" data-radar-job-arc cx="50" cy="50" r="36" pathLength="100" stroke-dasharray="${model.jobProgress} 100" transform="rotate(-90 50 50)"/>`:''}
          <circle class="facility-radar-origin" cx="50" cy="50" r="2"/>
        </svg>
        <span class="facility-radar-value" aria-hidden="true">${model.bounded?`${model.growth}<small>%</small>`:'∞'}</span>
      </span>
      <span class="facility-radar-copy"><span class="facility-radar-caption">${model.bounded?'育成率':'成長記録'}</span><strong>${model.levelText}</strong><small>${model.stateText}</small>${jobMarkup}</span>
    </span>`;
  }

  // Called by the existing construction clock, using its indexed visible nodes.
  // This component creates no timers, listeners, document scans or observers.
  function updateJob(node, job, progress) {
    if (!node) return;
    const value = job ? (job.queued ? 0 : percentage(progress)) : 100;
    const caption = job ? (job.queued ? '予約待ち' : '普請') : '普請完了';
    const setAttribute = (element, key, next) => { if (element?.getAttribute(key) !== next) element?.setAttribute(key, next); };
    setAttribute(node, 'aria-valuenow', String(value));
    setAttribute(node, 'aria-valuetext', `${caption} ${value}%`);
    const captionNode = node.querySelector('[data-radar-job-caption]');
    const valueNode = node.querySelector('[data-radar-job-value]');
    if (captionNode && captionNode.textContent !== caption) captionNode.textContent = caption;
    if (valueNode && valueNode.textContent !== `${value}%`) valueNode.textContent = `${value}%`;
    const arc = node.closest('[data-facility-radar]')?.querySelector('[data-radar-job-arc]');
    setAttribute(arc, 'stroke-dasharray', `${value} 100`);
  }

  const api = {describe, markup, fromGame, updateJob};
  global.SengokuFacilityRadar = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
