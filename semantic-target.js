(() => {
  'use strict';

  const dialog = document.getElementById('semantic-target-dialog');
  const objects = window.humanoidSemanticTargets;
  if (!dialog || !Array.isArray(objects) || objects.length === 0) return;

  const base = new URL('./assets/semantic-target/', document.currentScript?.src || document.baseURI);
  const asset = (file) => new URL(file, base).href;
  const modes = [...dialog.querySelectorAll('[data-semantic-mode]')];
  const options = [...dialog.querySelectorAll('[data-semantic-object]')];
  const image = dialog.querySelector('.semantic-target-image');
  const visual = dialog.querySelector('.semantic-target-visual');
  const marker = dialog.querySelector('.semantic-target-marker');
  const label = marker.querySelector('b');
  const measurement = dialog.querySelector('.semantic-target-measurement');
  const details = dialog.querySelector('.semantic-target-details');
  const video = dialog.querySelector('video');
  const mapNote = dialog.querySelector('[data-semantic-map-note]');
  const videoNote = dialog.querySelector('[data-semantic-video-note]');

  let mode = 'instances';
  let selected = objects[0];
  let trigger;

  function alternateText() {
    const english = document.documentElement.lang === 'en';
    if (mode === 'observed') {
      return english
        ? 'Captured RGB-D points in the handover area'
        : '家具交接区的实测彩色点云';
    }
    return english
      ? 'Measured sofa, coffee table and tray separated by their map instance labels'
      : '用地图实例区分的实测沙发、茶几与托盘点云';
  }

  function showSelection() {
    const english = document.documentElement.lang === 'en';
    const name = selected[english ? 'en' : 'zh'];
    const [x, y] = selected.marker;
    marker.style.setProperty('--target-x', x * 100 + '%');
    marker.style.setProperty('--target-y', y * 100 + '%');
    marker.style.setProperty('--target-color', selected.color);
    label.textContent = name;
    measurement.textContent = 'XY · ' + selected.position.slice(0, 2).map(value => value.toFixed(2)).join(', ') + ' m';
    measurement.setAttribute('aria-label', english ? name + ' center XY' : name + '中心 XY');
    for (const option of options) {
      const object = objects.find(item => item.id === option.dataset.semanticObject);
      if (object) {
        option.style.setProperty('--target-color', object.color);
        option.setAttribute('aria-pressed', object === selected);
      }
    }
    image.alt = alternateText();
  }

  function showMode(value) {
    mode = value;
    const recording = mode === 'recording';
    for (const button of modes) {
      button.setAttribute('aria-pressed', button.dataset.semanticMode === mode);
    }
    image.hidden = marker.hidden = details.hidden = mapNote.hidden = recording;
    video.hidden = videoNote.hidden = !recording;
    if (recording) {
      if (!video.hasAttribute('src')) {
        video.poster = asset('tour-poster.webp');
        video.src = asset('scene-tour.mp4');
      }
    } else {
      video.pause();
      const url = asset(mode + '.webp');
      if (image.src !== url) image.src = url;
      showSelection();
    }
    visual.classList.toggle('is-recording', recording);
  }

  for (const opener of document.querySelectorAll('[data-semantic-target-open]')) {
    opener.addEventListener('click', () => {
      trigger = opener;
      showMode('instances');
      dialog.showModal();
    });
  }
  for (const button of modes) {
    button.addEventListener('click', () => showMode(button.dataset.semanticMode));
  }
  for (const button of options) {
    button.addEventListener('click', () => {
      selected = objects.find(object => object.id === button.dataset.semanticObject) ?? selected;
      showSelection();
    });
  }
  dialog.addEventListener('close', () => {
    video.pause();
    trigger?.focus({ preventScroll: true });
  });
  dialog.addEventListener('click', (event) => {
    if (event.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right ||
        event.clientY < box.top || event.clientY > box.bottom) dialog.close();
  });
  window.addEventListener('languagechange', showSelection);
  showSelection();
})();
