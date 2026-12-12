(() => {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const $$ = selector => [...document.querySelectorAll(selector)];
  const root = document.documentElement;
  const language = $('#lang');
  let locale = 'zh';
  try {
    if ((localStorage.getItem('humanoid-nav-lang') || localStorage.getItem('robo-lang')) === 'en') locale = 'en';
  } catch {}
  window.roboLang = () => locale;
  const english = () => locale === 'en';
  const text = (zh, en) => english() ? en : zh;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const photos = $$('.hero-photo');
  const names = [
    ['实验室近景', 'Lab portrait'],
    ['机器人训练区', 'Training zone'],
    ['家具区', 'Lounge']
  ];
  let slide = 0;
  let transition = 0;
  function frameLabel() {
    $('#frame-label').textContent = text(...names[slide]);
    photos[slide].alt = 'Unitree G1 · ' + text(...names[slide]);
  }
  async function changeSlide(step) {
    slide = (slide + step + photos.length) % photos.length;
    const ticket = ++transition;
    const next = photos[slide];
    if (!next.hasAttribute('src')) next.src = next.dataset.src;
    try { await next.decode(); } catch { /* the browser can still draw on load */ }
    if (ticket !== transition) return;
    for (const photo of photos) {
      photo.classList.toggle('enter', photo === next);
      photo.style.zIndex = photo === next ? 1 : 0;
      if (photo !== next) photo.alt = '';
    }
    next.hidden = false;
    const retire = () => {
      if (ticket === transition) photos.forEach(photo => { photo.hidden = photo !== next; });
    };
    if (reduced.matches) retire();
    else setTimeout(retire, 660);
    $('#frame-index').textContent = '0' + (slide + 1);
    $('.frame-progress i').style.transform = 'translateX(' + (slide * 100) + '%)';
    frameLabel();
  }
  $$('.film-strip button').forEach(btn => btn.onclick = () => changeSlide(Number(btn.dataset.step)));
  $('.film-strip').onkeydown = event => {
    if (['ArrowLeft','ArrowRight'].includes(event.key)) {
      event.preventDefault();
      changeSlide(event.key === 'ArrowLeft' ? -1 : 1);
    }
  };
  const field = $('#field-video');
  const film = $('#film');
  const video = film.querySelector('video');
  const onDisk = location.protocol === 'file:';
  const presenting = location.pathname.includes('/present/show/');
  $('#present-link').hidden = onDisk || presenting;
  // Warm the actual player so a click reuses the same byte ranges.
  // On metered devices, wait for the visitor to choose a film.
  const canWarm = onDisk || presenting || !navigator.connection?.saveData;
  function warm(player) {
    if (canWarm && player.preload !== 'auto') player.preload = 'auto';
  }
  if (canWarm && 'IntersectionObserver' in window) {
    const nearby = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting || document.hidden) continue;
        if (entry.target === field) {
          if (!film.open) warm(field);
        } else if (onDisk || presenting || matchMedia('(pointer:fine)').matches) {
          warm(video);
        }
      }
    }, { rootMargin: '420px 0px' });
    nearby.observe($('.hero-stage'));
    nearby.observe(field);
  }
  for (const button of $$('[data-film]')) {
    for (const event of ['pointerenter', 'focus', 'touchstart']) {
      button.addEventListener(event, () => warm(video), { passive: true });
    }
  }
  $$('[data-film]').forEach(btn => btn.onclick = () => {
    field.pause();
    film.showModal();
    if (video.error) video.load();
    video.play().catch(() => {});
  });
  film.querySelector('button').onclick = () => film.close();
  film.addEventListener('click', e => { if (e.target === film) film.close(); });
  film.addEventListener('close', () => video.pause());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      video.pause();
      field.pause();
    }
  });
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting && !document.fullscreenElement && !document.pictureInPictureElement) field.pause();
    }).observe(field);
  }

  const stage = $('.hero-stage');
  const hero = $('#top');
  const frame = $('#hero-frame');
  const overlay = $('.hero-overlay');
  const dock = $('.dock');
  const nav = $('#nav');
  const menu = $('[data-nav-menu]');
  const navLinks = $$('[data-nav-link]');
  const sections = $$('.section');
  const toggleMenu = open => {
    nav.classList.toggle('open',open);
    menu.setAttribute('aria-expanded',String(open));
  };
  menu.onclick = () => toggleMenu(!nav.classList.contains('open'));
  document.addEventListener('click', e => { if (!e.target.closest('#nav') || e.target.closest('#nav a')) toggleMenu(false); });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && nav.classList.contains('open')) { toggleMenu(false); menu.focus(); }
  });

  // Morph the full-bleed cover into a 16:9 film frame before the first chapter.
  const clamp = v => Math.min(1,Math.max(v,0));
  let metrics;
  function measure() {
    const w = stage.clientWidth, h = stage.clientHeight;
    const target = Math.min(1240,w*.87,h*1.37);
    metrics = {
      y: (h - target*9/16)/2, x: (w - target)/2,
      duration: Math.max(0,hero.offsetHeight-h),
      nav: nav.offsetHeight,
      sections: sections.map(s => [s.offsetTop, s.id, s.dataset.theme])
    };
    requestPaint();
  }
  let pending = false;
  let themeID;
  function paint() {
    pending = false;
    const y = window.scrollY;
    const pos = metrics.duration && !reduced.matches ? clamp(y/metrics.duration) : 0;
    const t = pos*pos*(3-2*pos);
    frame.style.clipPath = 'inset(' + metrics.y*t + 'px ' + metrics.x*t + 'px round ' + 26*t + 'px)';
    dock.style.inset = metrics.y*t + 'px ' + metrics.x*t + 'px';
    dock.style.opacity = clamp((t-.28)/.63);
    dock.inert = t < .76;
    overlay.inert = t > .56;
    overlay.style.opacity = clamp(1-t*1.85);
    overlay.style.transform = 'translate3d(0,' + (-32*t) + 'px,0)';
    nav.classList.toggle('pinned', y > 16);
    let current = metrics.sections[0];
    for (const section of metrics.sections) if (section[0] <= y + metrics.nav + 18) current = section;
    if (themeID === current[1]) return;
    themeID = current[1];
    nav.classList.toggle('nav--light',current[2] === 'light');
    for (const a of navLinks) {
      if (a.dataset.navLink === (themeID === 'perception' ? 'gallery' : themeID)) a.setAttribute('aria-current','location');
      else a.removeAttribute('aria-current');
    }
  }
  function requestPaint() {
    if (!pending) { pending = true; requestAnimationFrame(paint); }
  }
  addEventListener('scroll',requestPaint,{passive:true});
  addEventListener('resize',measure);
  addEventListener('load',measure);
  const observer = new ResizeObserver(measure);
  sections.forEach(section => observer.observe(section));
  reduced.addEventListener('change',measure);

  window.roboTranslate = (lang = locale) => {
    locale = lang === 'en' ? 'en' : 'zh';
    root.lang = english() ? 'en' : 'zh-CN';
    root.dataset.lang = locale;
    try { localStorage.setItem('humanoid-nav-lang',root.lang); } catch {}
    language.lang = english() ? 'zh-CN' : 'en';
    language.setAttribute('aria-label',text('Switch to English','切换至中文'));
    language.querySelector('span').textContent = text('EN','中文');
    $$('[data-zh][data-en]').forEach(el => {
      if (!el.firstElementChild) el.textContent = el.dataset[locale];
    });
    $$('[data-aria-zh][data-aria-en]').forEach(el => el.setAttribute('aria-label',text(el.dataset.ariaZh,el.dataset.ariaEn)));
    $('a[href^="./environment/"]').href = './environment/index.html?project=1' + text('','&lang=en');
    frameLabel();
    window.dispatchEvent(new CustomEvent('languagechange',{detail:{lang:locale}}));
    measure();
    return locale;
  };
  language.onclick = () => window.roboTranslate(text('en','zh'));
  window.roboTranslate();

  // Preserve existing links from presentations and the archived hardware viewer.
  if (new URLSearchParams(location.search).get('inspect') === 'hand') {
    addEventListener('load',() => {
      $('#hardware').scrollIntoView();
      window.dispatchEvent(new CustomEvent('robo-focus-hand'));
    },{once:true});
  }
  if (location.hash === '#simulation') location.replace('#real-world');
  const legacy = ['#tasks','#how','#method','#explore','#room','#site-model','#architecture','#code'];
  if (legacy.includes(location.hash)) location.replace('./project-demo.html'+location.hash);
})();
