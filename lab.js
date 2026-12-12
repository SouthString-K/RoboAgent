(() => {
  'use strict';
  // Hotspots use normalized coordinates on the untrimmed 3:2 orthographic plate.
  const views = [
    { id:'overview', title:['全场总览','Overview'],
      note:['选择标记，切换到对应机位。','Select a marker to enter a view.'] },
    { id:'office', xy:[.57,.75], title:['西侧办公区','West office'],
      note:['取水的起点。桌边的空隙决定了 G1 能从哪一侧靠近。','The pickup desk. The gaps between chairs limit how G1 can approach it.'] },
    { id:'hall', xy:[.405,.55], title:['中央通道','Central aisle'],
      note:['G1 持瓶穿过这条通道，在白柱附近转向交接区。','G1 carries the bottle down the aisle and turns near the pillar.'] },
    { id:'furniture', xy:[.307,.39], title:['家具区','Lounge'],
      note:['交接的终点。沙发和茶几之间要留出接近接收者的空间。','At the destination, G1 needs room to approach the seated recipient.'] },
    { id:'fence', xy:[.606,.425], title:['机器人训练区','Training area'],
      note:['黄色围栏隔开训练区域与公共通道。','A yellow fence separates the training floor from the main aisle.'] },
    { id:'ramp', xy:[.57,.23], title:['坡道','Ramps'],
      note:['坡道与起伏路面位于训练区外侧。','Ramps and uneven surfaces line the edge of the training area.'] },
    { id:'steps', xy:[.672,.153], title:['砂石与台阶','Steps'],
      note:['砂石床、台阶和平地相邻，可以对照不同的地形。','The gravel bed sits alongside steps and level flooring.'] },
    { id:'workshop', xy:[.193,.829], title:['工坊','Workshop'],
      note:['从工坊看向实验室，蓝色地面标出工作区边界。','The blue floor marks the workshop boundary.'] }
  ];
  const root = document.querySelector('#lab-viewer');
  const $ = selector => root.querySelector(selector);
  const tr = pair => pair[window.roboLang()==='en' ? 1 : 0];
  const strip = $('.lab-strip');
  const stage = $('.lab-stage');
  const pins = $('.lab-pins');
  const home = $('.lab-home');
  const full = $('.lab-full');
  const image = $('.lab-photo');
  let index = 0;
  const select = (target, scroll = true) => {
    index = (target+views.length)%views.length;
    const view = views[index];
    const src = './assets/lab/'+view.id+'.webp';
    if (image.getAttribute('src') !== src) {
      image.src = src;
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
        image.animate([{opacity:.55},{opacity:1}], {duration:420,easing:'ease-out'});
      }
    }
    root.dataset.view = view.id;
    home.hidden = index === 0;
    pins.hidden = index !== 0;
    image.alt = tr(view.title);
    $('.lab-number').textContent = '0'+(index+1)+' / 0'+views.length;
    $('.lab-caption strong').textContent = tr(view.title);
    $('.lab-caption p').textContent = tr(view.note);
    views.forEach(({button,pin,title},i) => {
      button.setAttribute('aria-pressed',String(i===index));
      button.querySelector('span').textContent = tr(title);
      if (pin) pin.querySelector('span').textContent = tr(title);
    });
    if (scroll) {
      const rect = view.button.getBoundingClientRect();
      const start = strip.getBoundingClientRect().left;
      strip.scrollLeft += rect.left - start - (strip.clientWidth - rect.width)/2;
    }
  };
  views.forEach((view,i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.innerHTML = '<img alt="" loading="lazy" src="./assets/lab/'+view.id+'-thumb.webp"><span></span>';
    button.onclick = () => {
      select(i);
      if (root.classList.contains('expanded')) return;
      const bounds = stage.getBoundingClientRect();
      const navBottom = document.querySelector('#nav').getBoundingClientRect().bottom;
      if (bounds.top < navBottom - 24) stage.scrollIntoView({block: 'start'});
    };
    strip.appendChild(button);
    view.button = button;
    if (!view.xy) return;
    const pin = document.createElement('button');
    pin.type = 'button';
    pin.innerHTML = '<i></i><span></span>';
    pin.style.left = view.xy[0]*100+'%';
    pin.style.top = view.xy[1]*100+'%';
    pin.onclick = () => { select(i); home.focus({preventScroll:true}); };
    pins.appendChild(pin);
    view.pin = pin;
  });
  home.onclick = () => { select(0); stage.focus({preventScroll:true}); };
  function expand(active) {
    root.classList.toggle('expanded',active);
    full.querySelector('use').setAttribute('href',active?'#close':'#expand');
    full.dataset.ariaZh = active ? '退出全屏' : '全屏查看';
    full.dataset.ariaEn = active ? 'Exit full screen' : 'Full screen';
    full.setAttribute('aria-label',tr([full.dataset.ariaZh,full.dataset.ariaEn]));
    for (const el of document.querySelectorAll('nav,footer,main > :not(#lab),#lab > .wrap > :not(.lab-viewer)')) el.inert=active;
    full.focus({preventScroll:true});
  }
  full.onclick = () => expand(!root.classList.contains('expanded'));
  root.addEventListener('keydown',e => {
    if (e.key==='Escape' && root.classList.contains('expanded')) expand(false);
    if (['ArrowRight','ArrowLeft','Home','End'].includes(e.key)) {
      e.preventDefault();
      select(e.key === 'Home' ? 0 : e.key === 'End' ? views.length-1 : index+(e.key==='ArrowRight'?1:-1));
      views[index].button.focus({preventScroll:true});
    }
  });
  let touch;
  stage.addEventListener('pointerdown',e => {
    if (!e.target.closest('button') && e.isPrimary) touch = [e.clientX,e.clientY];
  });
  stage.addEventListener('pointercancel',() => { touch = null; });
  stage.addEventListener('pointerup',e => {
    if (!touch) return;
    const dx=e.clientX-touch[0];
    if (Math.abs(dx)>48 && Math.abs(dx)>1.4*Math.abs(e.clientY-touch[1])) select(index+(dx<0?1:-1));
    touch=null;
  });
  addEventListener('languagechange',()=>select(index,false));
  select(0,false);
})();
