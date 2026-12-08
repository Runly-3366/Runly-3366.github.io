/*
  SITE SCRIPT, shared by every page. Loaded in <head> so photos and the effects
  setting are ready before anything shows.

  - Effects switch: remembers the choice in this browser. With no choice saved,
    effects are on unless the system asks for reduced motion.
  - Photos: a photo appears once its file loads; a missing file is skipped quietly.
    Clicking a photo opens the full-size file in a new tab.
  - Effects (only while <html> has the class "fx"): scroll reveals, the sliding
    project row on the home page, the hiding header, hero parallax, number count-up.
*/
(function () {
  var root = document.documentElement;
  var KEY = 'rt-effects';
  var saved = null;
  try { saved = localStorage.getItem(KEY); } catch (e) {}
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var fx = saved ? saved === 'on' : !reduce;
  var watch = null; // set once the page is ready; re-watches photos that load late
  root.classList.add('js');
  root.classList.toggle('fx', fx);

  // Skip the page-to-page transition when effects are off.
  window.addEventListener('pageswap', function (e) { if (!fx && e.viewTransition) e.viewTransition.skipTransition(); });
  window.addEventListener('pagereveal', function (e) { if (!fx && e.viewTransition) e.viewTransition.skipTransition(); });

  // ---------- Photos ----------
  function isPhoto(el) { return el && el.tagName === 'IMG' && el.parentNode && el.parentNode.classList && el.parentNode.classList.contains('photos'); }
  function countPhotos(fig) { fig.setAttribute('data-n', fig.querySelectorAll('img').length); }
  document.addEventListener('load', function (e) {
    var img = e.target;
    if (!isPhoto(img)) return;
    var fig = img.parentNode, link = document.createElement('a');
    link.href = img.currentSrc || img.src; link.target = '_blank'; link.rel = 'noopener';
    link.setAttribute('aria-label', 'Open full-size photo: ' + (img.alt || ''));
    var cap = img.getAttribute("data-cap");
    if (cap) {
      var box = document.createElement("div"); box.className = "pic";
      fig.insertBefore(box, img); box.appendChild(link); link.appendChild(img);
      var p = document.createElement("p"); p.className = "pic-cap"; p.textContent = cap; box.appendChild(p);
    } else { fig.insertBefore(link, img); link.appendChild(img); }
    img.classList.add('ok'); fig.classList.add('has-photo'); countPhotos(fig);
    if (watch) watch(img); // moving the photo into its link drops the scroll watcher, so add it back
  }, true);
  document.addEventListener('error', function (e) {
    var img = e.target;
    if (!isPhoto(img)) return;
    var fig = img.parentNode; img.remove(); countPhotos(fig);
  }, true);

  // ---------- Old links (everything used to be on one page) ----------
  var moved = { experience: 'experience.html', hcl: 'experience.html#hcl', research: 'experience.html#research', rsx: 'experience.html#rsx',
    projects: 'projects.html', 'end-effector': 'projects.html#end-effector', lamp: 'projects.html#lamp', gearbox: 'projects.html#gearbox',
    'cinematography-arm': 'projects.html#cinematography-arm', 'arm-simulation': 'projects.html#arm-simulation',
    'pneumatic-engine': 'projects.html#pneumatic-engine', 'client-design': 'projects.html#client-design',
    certifications: 'certifications.html', tools: 'certifications.html#tools' };
  var h = location.hash.slice(1);
  if (h && moved[h] && document.currentScript && document.currentScript.getAttribute('data-page') === 'home') location.replace(moved[h]);

  document.addEventListener('DOMContentLoaded', init);

  function init() {
    var head = document.querySelector('.site-head');
    var bar = document.querySelector('.progress');
    var heroPhoto = document.querySelector('.hero-photo');
    var showcase = document.querySelector('.showcase');

    // ---------- Effects switch ----------
    var btn = document.querySelector('.fx-toggle');
    function paintButton() {
      if (!btn) return;
      btn.setAttribute('aria-pressed', fx ? 'true' : 'false');
      var s = btn.querySelector('.state'); if (s) s.textContent = fx ? 'on' : 'off';
    }
    paintButton();
    if (btn) btn.addEventListener('click', function () {
      fx = !fx;
      try { localStorage.setItem(KEY, fx ? 'on' : 'off'); } catch (e) {}
      root.classList.toggle('fx', fx);
      paintButton();
      if (fx) { revealVisible(); }
      else { resetMotion(); }
      layout(); frame();
    });

    // ---------- Split big titles into words ----------
    document.querySelectorAll('.split').forEach(function (el) {
      var words = el.textContent.trim().split(/\s+/);
      el.setAttribute('aria-label', el.textContent.trim());
      el.innerHTML = words.map(function (w, i) {
        return '<span class="w" aria-hidden="true" style="--i:' + i + '"><span>' + w + '</span></span>';
      }).join(' ');
    });

    // ---------- Scroll reveals ----------
    var revealSel = [
      '.band', '.label', '.band-body > p', '.facts', '.entry-head', '.entry > p', '.entry > ul', '.entry > .specs',
      '.photos img', '.photos figcaption', '.stats li', '.rows li', '.cta', '.more', '.showcase-top', '.foot-top > *'
    ].join(',');
    var targets = Array.prototype.slice.call(document.querySelectorAll(revealSel));
    targets.forEach(function (el) {
      if (!el.classList.contains('band')) el.classList.add('rv');
    });
    // Stagger siblings that appear together.
    ['.stats li', '.rows li', '.foot-top > *'].forEach(function (s) {
      document.querySelectorAll(s).forEach(function (el, i) { el.style.setProperty('--d', (i * 0.08) + 's'); });
    });
    document.querySelectorAll('.photos').forEach(function (fig) {
      fig.querySelectorAll('img').forEach(function (img, i) { img.style.setProperty('--d', (i * 0.1) + 's'); });
    });
    var splits = Array.prototype.slice.call(document.querySelectorAll('.split, .hero .intro, .page-head .wrap'));

    var io = 'IntersectionObserver' in window ? new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0 }) : null;
    watch = function (el) { if (fx && io) io.observe(el); else el.classList.add('in'); };
    function watchAll() {
      targets.concat(splits).forEach(function (el) { if (io) io.observe(el); else el.classList.add('in'); });
    }
    function revealVisible() {
      var vh = innerHeight;
      targets.concat(splits).forEach(function (el) {
        if (el.getBoundingClientRect().top < vh) el.classList.add('in');
      });
    }
    function resetMotion() {
      targets.concat(splits).forEach(function (el) { el.classList.add('in'); });
      if (heroPhoto) heroPhoto.style.transform = '';
      if (head) head.classList.remove('away');
      document.querySelectorAll('[data-count]').forEach(function (n) { n.textContent = n.getAttribute('data-count'); });
    }
    if (fx) watchAll(); else resetMotion();
    // When effects get turned on later, anything still below the fold waits for its reveal.
    if (!fx && io) { targets.concat(splits).forEach(function (el) { el.classList.add('in'); }); }

    // ---------- Number count-up ----------
    var counters = Array.prototype.slice.call(document.querySelectorAll('[data-count]'));
    if (counters.length && fx && io) {
      var cio = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (!en.isIntersecting) return;
          cio.unobserve(en.target); countUp(en.target);
        });
      }, { threshold: 0.6 });
      counters.forEach(function (n) { n.textContent = '0'; cio.observe(n); });
    }
    function countUp(n) {
      var end = parseFloat(n.getAttribute('data-count')), dec = (n.getAttribute('data-count').split('.')[1] || '').length;
      if (!fx) { n.textContent = n.getAttribute('data-count'); return; }
      var t0 = null, dur = 1400;
      function step(t) {
        if (t0 === null) t0 = t;
        var p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 3);
        n.textContent = (end * e).toFixed(dec);
        if (p < 1) requestAnimationFrame(step);
      }
      requestAnimationFrame(step);
    }

    // ---------- Sticky index: highlight the entry being read ----------
    var indexLinks = Array.prototype.slice.call(document.querySelectorAll('.index a'));
    if (indexLinks.length && 'IntersectionObserver' in window) {
      var byId = {};
      indexLinks.forEach(function (a) { byId[a.getAttribute('href').slice(1)] = a; });
      var spy = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          if (!en.isIntersecting) return;
          indexLinks.forEach(function (a) { a.classList.remove('active'); });
          var a = byId[en.target.id]; if (a) a.classList.add('active');
        });
      }, { rootMargin: '-35% 0px -60% 0px' });
      Object.keys(byId).forEach(function (id) { var el = document.getElementById(id); if (el) spy.observe(el); });
    }

    // ---------- Sideways project row (home) ----------
    var pin, track, rail, countNow, dist = 0, wide = window.matchMedia('(min-width: 48rem)');
    if (showcase) {
      pin = showcase.querySelector('.showcase-pin');
      track = showcase.querySelector('.track');
      rail = showcase.querySelector('.rail i');
      countNow = showcase.querySelector('.now');
      // Keyboard: when a card off to the side gets focus, scroll to where it is in view.
      track.addEventListener('focusin', function (e) {
        if (!showcase.classList.contains('pinned')) return;
        var card = e.target.closest('.card'); if (!card) return;
        pin.scrollLeft = 0; track.scrollLeft = 0;
        var p = Math.min(1, Math.max(0, (card.offsetLeft - track.firstElementChild.offsetLeft) / Math.max(1, track.scrollWidth - track.clientWidth)));
        var top = showcase.getBoundingClientRect().top + scrollY;
        window.scrollTo({ top: top + p * dist, behavior: 'instant' });
      });
    }
    function layout() {
      if (!showcase) return;
      var on = fx && wide.matches;
      showcase.classList.toggle('pinned', on);
      track.style.transform = '';
      if (!on) { showcase.style.height = ''; dist = 0; return; }
      dist = Math.max(0, track.scrollWidth - track.clientWidth);
      showcase.style.height = (innerHeight + dist) + 'px';
    }

    // ---------- One loop for everything tied to scrolling ----------
    var lastY = scrollY, ticking = false;
    function frame() {
      ticking = false;
      var y = scrollY, vh = innerHeight;
      if (head) {
        head.classList.toggle('solid', y > 30);
        if (fx && y > 300 && y > lastY + 4) head.classList.add('away');
        else if (y < lastY - 4 || y <= 300) head.classList.remove('away');
      }
      lastY = y;
      if (!fx) return;
      if (bar) { var max = document.documentElement.scrollHeight - vh; bar.style.transform = 'scaleX(' + (max > 0 ? y / max : 0) + ')'; }
      if (heroPhoto && y < vh * 1.2) heroPhoto.style.transform = 'translate3d(0,' + (y * 0.28) + 'px,0) scale(' + (1 + y / vh * 0.06) + ')';
      if (showcase && showcase.classList.contains('pinned') && dist > 0) {
        var r = showcase.getBoundingClientRect();
        var p = Math.min(1, Math.max(0, -r.top / dist));
        track.style.transform = 'translate3d(' + (-p * dist) + 'px,0,0)';
        if (rail) rail.style.transform = 'scaleX(' + p + ')';
        if (countNow) {
          var n = track.querySelectorAll('.card').length;
          countNow.textContent = String(Math.min(n, 1 + Math.round(p * (n - 1)))).padStart(2, '0');
        }
      }
    }
    function onScroll() { if (!ticking) { ticking = true; requestAnimationFrame(frame); } }
    addEventListener('scroll', onScroll, { passive: true });
    addEventListener('resize', function () { layout(); frame(); });
    if (wide.addEventListener) wide.addEventListener('change', function () { layout(); frame(); });
    addEventListener('load', function () { layout(); frame(); });
    layout(); frame();
  }
})();
