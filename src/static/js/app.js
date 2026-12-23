/* ==========================================================================
   阅读模式脚本：背景轮播 / 首页搜索筛选 / 阅读进度 / 代码块复制
   纯前端，无依赖
   ========================================================================== */
(function () {
  'use strict';

  var site = window.__SITE__ || {};
  var base = window.__BASE__ || '';
  var doc = document;

  /* ----------------------------- 背景图轮播 ----------------------------- */

  function initBackground() {
    var cfg = site.background || {};
    var root = doc.getElementById('bg-root');
    var images = (cfg.images || []).filter(function (s) {
      return typeof s === 'string' && s.trim();
    });

    if (typeof cfg.overlay === 'number') {
      doc.documentElement.style.setProperty('--bg-overlay', String(cfg.overlay));
    }
    if (typeof cfg.blur === 'number' && cfg.blur > 0) {
      doc.documentElement.style.setProperty('--bg-blur', cfg.blur + 'px');
    }
    if (!root || !images.length) {
      doc.body.classList.add('no-bg');
      return;
    }

    var layers = images.map(function (src, i) {
      var el = doc.createElement('div');
      el.className = 'bg-layer' + (i === 0 ? ' is-active' : '');
      el.style.backgroundImage = 'url("' + base + src + '")';
      root.appendChild(el);
      return el;
    });

    // 预加载后续图片，避免切换时闪白
    images.forEach(function (src) {
      var img = new Image();
      img.src = base + src;
    });

    var carousel = cfg.mode === 'carousel' && layers.length > 1;
    if (!carousel) return;

    var interval = Math.max(3, Number(cfg.interval) || 10) * 1000;
    var current = 0;
    var paused = false;

    doc.addEventListener('visibilitychange', function () {
      paused = doc.hidden;
    });

    setInterval(function () {
      if (paused) return;
      layers[current].classList.remove('is-active');
      current = (current + 1) % layers.length;
      layers[current].classList.add('is-active');
    }, interval);
  }

  /* --------------------------- 首页：搜索 + 标签筛选 --------------------------- */

  function initIndexFilters() {
    var list = doc.getElementById('post-list');
    if (!list) return;

    var cards = Array.prototype.slice.call(list.querySelectorAll('.post-card'));
    var search = doc.getElementById('search');
    var tagFilter = doc.getElementById('tag-filter');
    var emptyHint = doc.getElementById('empty-hint');
    var activeTag = '';

    function apply() {
      var q = search ? search.value.trim().toLowerCase() : '';
      var shown = 0;

      cards.forEach(function (card) {
        var tags = (card.getAttribute('data-tags') || '').split(',').filter(Boolean);
        var haystack = card.getAttribute('data-search') || '';
        var matchTag = !activeTag || tags.indexOf(activeTag) !== -1;
        var matchQuery = !q || haystack.indexOf(q) !== -1;
        var visible = matchTag && matchQuery;
        card.style.display = visible ? '' : 'none';
        if (visible) shown++;
      });

      if (emptyHint) emptyHint.hidden = shown !== 0;
    }

    if (search) {
      search.addEventListener('input', apply);
    }

    if (tagFilter) {
      tagFilter.addEventListener('click', function (e) {
        var btn = e.target.closest ? e.target.closest('.chip') : null;
        if (!btn) return;
        activeTag = btn.getAttribute('data-tag') || '';
        Array.prototype.forEach.call(tagFilter.querySelectorAll('.chip'), function (c) {
          c.classList.toggle('is-active', c === btn);
        });
        apply();
      });
    }

    // 支持 ?tag=xxx 直达
    try {
      var params = new URLSearchParams(location.search);
      var initial = params.get('tag');
      if (initial && tagFilter) {
        var target = tagFilter.querySelector('.chip[data-tag="' + initial.replace(/"/g, '\\"') + '"]');
        if (target) target.click();
      }
    } catch (err) {
      /* ignore */
    }
  }

  /* ------------------------------ 阅读进度条 ------------------------------ */

  function initProgressBar() {
    var bar = doc.getElementById('progress-bar');
    if (!bar) return;

    function update() {
      var scrollTop = window.scrollY || doc.documentElement.scrollTop;
      var height = doc.documentElement.scrollHeight - window.innerHeight;
      var ratio = height > 0 ? Math.min(1, Math.max(0, scrollTop / height)) : 0;
      bar.style.width = (ratio * 100).toFixed(2) + '%';
    }

    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    update();
  }

  /* ------------------------------ 代码块复制 ------------------------------ */

  function initCodeCopy() {
    var blocks = doc.querySelectorAll('pre.code-block');
    if (!blocks.length) return;

    Array.prototype.forEach.call(blocks, function (pre) {
      var btn = doc.createElement('button');
      btn.className = 'copy-btn';
      btn.type = 'button';
      btn.textContent = '复制';
      btn.addEventListener('click', function () {
        var code = pre.querySelector('code');
        var text = code ? code.textContent : '';
        var done = function () {
          btn.textContent = '已复制';
          btn.classList.add('is-done');
          setTimeout(function () {
            btn.textContent = '复制';
            btn.classList.remove('is-done');
          }, 1600);
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(done, fallback);
        } else {
          fallback();
        }
        function fallback() {
          var ta = doc.createElement('textarea');
          ta.value = text;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          doc.body.appendChild(ta);
          ta.select();
          try {
            doc.execCommand('copy');
            done();
          } catch (e) {
            /* ignore */
          }
          doc.body.removeChild(ta);
        }
      });
      pre.appendChild(btn);
    });
  }

  function boot() {
    initBackground();
    initIndexFilters();
    initProgressBar();
    initCodeCopy();
  }

  if (doc.readyState === 'loading') {
    doc.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
