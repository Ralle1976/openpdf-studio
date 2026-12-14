(() => {
  const search = document.getElementById('hilfe-search');
  const cards = Array.from(document.querySelectorAll('[data-search-item]'));
  const catButtons = Array.from(document.querySelectorAll('[data-video-cat]'));
  const videoCards = Array.from(document.querySelectorAll('[data-video-category]'));
  let activeCat = 'alle';

  function applyFilter() {
    const q = (search ? search.value : '').trim().toLowerCase();
    for (const el of cards) {
      const text = (el.getAttribute('data-search-text') || el.textContent || '').toLowerCase();
      const cat = el.getAttribute('data-video-category');
      const matchesCat = !cat || activeCat === 'alle' || cat === activeCat;
      const matchesQ = !q || text.includes(q);
      el.classList.toggle('is-hidden', !(matchesCat && matchesQ));
    }
  }

  if (search) {
    search.addEventListener('input', applyFilter);
  }
  for (const btn of catButtons) {
    btn.addEventListener('click', () => {
      activeCat = btn.getAttribute('data-video-cat') || 'alle';
      for (const b of catButtons) b.classList.toggle('is-active', b === btn);
      applyFilter();
    });
  }
  for (const v of document.querySelectorAll('video')) {
    v.addEventListener('error', () => {
      const note = v.parentElement && v.parentElement.querySelector('[data-video-fallback]');
      if (note) note.classList.remove('is-hidden');
    });
  }
})();
