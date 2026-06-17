(() => {
  const search = document.querySelector('#search');
  const cards = [...document.querySelectorAll('[data-search]')];
  if (!search) return;
  search.addEventListener('input', () => {
    const query = search.value.trim().toLowerCase();
    cards.forEach((card) => {
      card.classList.toggle('hidden', query && !card.dataset.search.toLowerCase().includes(query));
    });
  });
})();
