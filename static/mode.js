// Applique le mode clair ou sombre avant l'affichage, pour éviter un éclair blanc.
(function () {
  var choix = null;
  try { choix = localStorage.getItem('monfil-mode'); } catch (e) {}
  var sombre = choix ? choix === 'sombre' : matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.classList.toggle('sombre', sombre);
  document.querySelector('meta[name=theme-color]').content = sombre ? '#10181F' : '#E9EEF1';
})();
