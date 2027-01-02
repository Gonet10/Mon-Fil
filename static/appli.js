'use strict';
(() => {
  const appli = document.getElementById('appli');
  const jeton = appli.dataset.jeton;
  const NS = 'http://www.w3.org/2000/svg';
  const ICONES = {
    etoile: 'M12 3l2.8 5.9 6.2.8-4.5 4.4 1.1 6.4L12 17.4l-5.6 3.1 1.100-6.400L3 9.700l6.200-.8z',
    lune: 'M20 14.500A8.500 8.500 0 0 1 9.500 4a8.500 8.500 0 1 0 10.500 10.500z',
    retour: 'M15 5l-7 7 7 7',
    croix: 'M6 6l12 12M18 6L6 18',
    partage: 'M12 15V3M8 7l4-4 4 4M5 12v8h14v-8',
    plus: 'M12 5v14M5 12h14',
    photo: 'M4 7h3.500L9 4.500h6L16.500 7H20v12.500H4zM12 9.500a3.500 3.500 0 1 0 0 7 3.500 3.500 0 1 0 0-7',
    cadre: 'M7 3v14h14M3 7h14v14',
    lecture: 'M8 5.500v13l11-6.500z',
    crayon: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
    corbeille: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
    releve: 'M20 11a8 8 0 1 0-.6 4M20 4v7h-7',
    reglages: 'M10.1 5.2L10.4 2.5L13.6 2.5L13.9 5.2L15.5 5.8L17.5 4.2L19.8 6.5L18.2 8.5L18.8 10.1L21.5 10.4L21.5 13.6L18.8 13.9L18.2 15.5L19.8 17.5L17.5 19.8L15.5 18.2L13.9 18.8L13.6 21.5L10.4 21.5L10.1 18.8L8.5 18.2L6.5 19.8L4.2 17.5L5.8 15.5L5.2 13.9L2.5 13.6L2.5 10.4L5.2 10.1L5.8 8.5L4.2 6.5L6.5 4.2L8.5 5.8zM12 8.8a3.200 3.200 0 1 0 0 6.400a3.200 3.200 0 1 0 0-6.400',
    actus: 'M4 5h13v14H6a2 2 0 0 1-2-2zM17 9h3v8a2 2 0 0 1-2 2h-1M7.500 8.500h6v3.500h-6zM7.500 15.500h6',
    notes: 'M6 3.500h8.500L19 8v12.500H6zM14 3.500V8.500h5M9 12.500h7M9 16.500h5',
    videos: 'M5.500 5h13A2.500 2.500 0 0 1 21 7.500v9a2.500 2.500 0 0 1-2.500 2.500h-13A2.500 2.500 0 0 1 3 16.500v-9A2.500 2.500 0 0 1 5.500 5zM10 9v6l5-3z',
    sport: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M12 8.300l3.600 2.600-1.400 4.200H9.800l-1.400-4.200zM12 8.300V3.200M15.600 10.900l4.800-1.600M14.200 15.100l3 4.100M9.800 15.100l-3 4.100M8.400 10.900L3.600 9.300',
    meteo: 'M9 19.500h8.500a3.800 3.800 0 0 0 .4-7.600A5.500 5.500 0 0 0 7.600 13.100 3.300 3.300 0 0 0 9 19.500zM5.200 11.500a4 4 0 0 1 5.600-4.700M8.500 2.500v1.300M2.500 9l1.300.4M3.900 4.400l1 1M13.100 4.400l-1 1'
  };

  let etat = null;
  let filtre = 'tous';
  let recherche = '';
  let articles = [];
  let page = 0;
  let suite = false;
  let defilement = 0;
  let attente = 0;       // nouveaux articles pas encore affichés
  let demande = 0;       // évite qu'une réponse lente remplace une plus récente
  let releveEnCours = false;
  let mur = null;        // éléments du mur affiché, ou null sur les autres écrans

  // --- Outils ----------------------------------------------------------

  const memoire = {
    lire(cle) { try { return localStorage.getItem(cle); } catch { return null; } },
    ecrire(cle, v) { try { localStorage.setItem(cle, v); } catch { /* stockage indisponible */ } }
  };

  function el(nom, options = {}, ...enfants) {
    const n = document.createElement(nom);
    for (const [cle, v] of Object.entries(options)) {
      if (v === null || v === undefined || v === false) continue;
      if (cle === 'classe') n.className = v;
      else if (cle === 'teinte') n.style.setProperty('--teinte', v);
      else if (cle.startsWith('on')) n.addEventListener(cle.slice(2), v);
      else n.setAttribute(cle, v === true ? '' : v);
    }
    n.append(...enfants.flat().filter((x) => x !== null && x !== undefined && x !== false));
    return n;
  }

  function icone(nom, taille = 22) {
    const s = document.createElementNS(NS, 'svg');
    const attributs = { width: taille, height: taille, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' };
    for (const [c, v] of Object.entries(attributs)) s.setAttribute(c, v);
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', ICONES[nom]);
    s.append(p);
    return s;
  }

  let minuterieAvis;
  function avis(texte, action = null) {
    document.querySelector('.avis')?.remove();
    clearTimeout(minuterieAvis);
    const n = el('div', { classe: 'avis', role: 'status' }, el('span', {}, texte), action ? el('button', { type: 'button', onclick: () => { n.remove(); action.faire(); } }, action.nom) : null);
    document.body.append(n);
    minuterieAvis = setTimeout(() => n.remove(), action ? 8000 : 5000);
  }

  async function api(action, parametres = {}, envoi = null) {
    const url = 'api.php?' + new URLSearchParams({ a: action, ...parametres });
    let r, d;
    try {
      r = await fetch(url, envoi ? { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Jeton': jeton }, body: JSON.stringify(envoi) } : {});
      d = await r.json();
    } catch {
      throw new Error('Connexion impossible. Vérifiez votre accès à Internet.');
    }
    if (d.connexion) { location.reload(); return new Promise(() => {}); }
    if (!r.ok) throw new Error(d.erreur || 'Une erreur est survenue.');
    return d;
  }

  const jour = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Paris' });
  const dateCourte = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', timeZone: 'Europe/Paris' });
  const morceaux = new Intl.DateTimeFormat('fr-FR', { hour: 'numeric', minute: '2-digit', timeZone: 'Europe/Paris' });
  const majuscule = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  const heure = (s) => morceaux.format(new Date(s * 1000)).replace(/^0(?=\d)/, '').replace(':', ' h ');
  function moment(s) {
    const min = Math.floor((Date.now() / 1000 - s) / 60);
    if (min < 1) return "à l'instant";
    if (min < 60) return `il y a ${min} min`;
    const d = dateCourte.format(new Date(s * 1000));
    if (d === dateCourte.format(new Date())) return heure(s);
    if (d === dateCourte.format(new Date(Date.now() - 86400000))) return `hier, ${heure(s)}`;
    return d;
  }

  // --- Éléments communs ------------------------------------------------

  function vignette(a, urgent) {
    const boite = el('div', { classe: 'vignette', teinte: a.couleur || '#53636F' });
    const secours = () => boite.replaceChildren(el('span', { 'aria-hidden': 'true' }, a.source));
    if (!a.image) { secours(); return boite; }
    const img = el('img', { alt: '', loading: urgent ? 'eager' : 'lazy', decoding: 'async', referrerpolicy: 'no-referrer', onerror: secours });
    img.src = a.image;
    boite.append(img);
    return boite;
  }

  function boutonEtoile(a, classe) {
    const b = el('button', { classe, type: 'button' }, icone('etoile'));
    const peindre = () => {
      b.setAttribute('aria-pressed', a.favori ? 'true' : 'false');
      b.setAttribute('aria-label', a.favori ? 'Retirer des favoris' : 'Ajouter aux favoris');
    };
    peindre();
    b.addEventListener('click', async () => {
      a.favori = a.favori ? 0 : 1;
      peindre();
      const jumeau = articles.find((x) => x.id === a.id);
      if (jumeau) jumeau.favori = a.favori;
      try { await api('favori', {}, { id: a.id, valeur: a.favori }); } catch (x) { a.favori = a.favori ? 0 : 1; if (jumeau) jumeau.favori = a.favori; peindre(); avis(x.message); }
    });
    return b;
  }

  function basculerMode() {
    const sombre = document.documentElement.classList.toggle('sombre');
    memoire.ecrire('monfil-mode', sombre ? 'sombre' : 'clair');
    document.querySelector('meta[name=theme-color]').content = sombre ? '#10181F' : '#E9EEF1';
  }

  /** Accès aux réglages, au même endroit dans toutes les sections. */
  function boutonReglages() {
    return el('button', { classe: 'carre vers-reglages', type: 'button', 'aria-label': 'Réglages', title: 'Réglages', onclick: () => { location.hash = 'reglages'; } }, icone('reglages'));
  }

  /** Passage entre les sections du site. */
  function rubriques(active) {
    const lien = (id, nom, href) => el('a', { href, 'aria-current': active === id ? 'page' : null }, icone(id, 20), nom);
    return el('nav', { classe: 'rubriques', 'aria-label': 'Sections' }, lien('actus', 'Actualités', '#'), lien('notes', 'Notes', '#notes'), lien('videos', 'YouTube', '#youtube'), lien('sport', 'Sport', '#sport'), lien('meteo', 'Météo', '#meteo'));
  }

  // --- Mur -------------------------------------------------------------

  function tuile(a, une) {
    return el('article', { classe: 'tuile' + (une ? ' une' : '') + (a.lu ? ' lu' : ''), teinte: a.couleur || '#53636F' },
      el('a', { href: '#article/' + a.id },
        vignette(a, une),
        el('div', { classe: 'corps' },
          el('span', { classe: 'etiquette' }, a.theme || 'Archive'),
          el('h2', {}, a.titre),
          a.resume ? el('p', {}, a.resume) : null,
          el('p', { classe: 'pied' }, `${a.source}, ${moment(a.publie)}${a.lu ? ' · Déjà lu' : ''}`))),
      boutonEtoile(a, 'etoile'));
  }

  function peindreFiltres() {
    const bouton = (id, nom, teinte) => el('button', {
      type: 'button', teinte, 'aria-pressed': String(filtre === String(id)),
      onclick: () => { filtre = String(id); peindreFiltres(); charger(true); }
    }, nom);
    mur.filtres.replaceChildren(bouton('tous', 'Tout'), bouton('favoris', 'Favoris'), ...etat.themes.filter((t) => t.actif).map((t) => bouton(t.id, t.nom, t.couleur)));
  }

  function peindreGrille(ajout = null) {
    if (!mur) return;
    if (ajout) mur.grille.append(...ajout.map((a) => tuile(a, false)));
    else mur.grille.replaceChildren(...articles.map((a, i) => tuile(a, i === 0)));
    let message = '';
    if (!articles.length) {
      if (releveEnCours) message = 'Première relève de vos sources en cours. Les articles arrivent dans quelques secondes.';
      else if (recherche) message = 'Aucun article ne correspond à cette recherche.';
      else if (filtre === 'favoris') message = "Aucun favori pour le moment. Appuyez sur l'étoile d'une tuile pour garder un article.";
      else message = 'Aucun article pour le moment. Vérifiez vos sources dans les réglages, ou lancez une relève.';
    }
    mur.message.textContent = message;
    mur.message.hidden = !message;
    mur.plus.hidden = !suite;
  }

  function peindreEntete() {
    if (!mur) return;
    const d = majuscule(jour.format(new Date()));
    mur.date.textContent = releveEnCours ? `${d}, mise à jour en cours…` : etat.derniere ? `${d}, mis à jour à ${heure(etat.derniere)}` : d;
    mur.releve.disabled = releveEnCours;
    mur.nouveautes.hidden = !attente;
    mur.nouveautes.textContent = attente > 1 ? `Afficher ${attente} nouveaux articles` : 'Afficher 1 nouvel article';
  }

  async function charger(depuisLeDebut) {
    const numero = ++demande;
    if (depuisLeDebut) page = 0;
    try {
      const d = await api('liste', { filtre, q: recherche, page });
      if (numero !== demande) return;
      const connus = new Set(depuisLeDebut ? [] : articles.map((a) => a.id));
      const recus = d.articles.filter((a) => !connus.has(a.id));
      articles = depuisLeDebut ? recus : articles.concat(recus);
      suite = d.suite;
      peindreGrille(depuisLeDebut ? null : recus);
    } catch (x) { avis(x.message); }
  }

  async function relever(force) {
    if (releveEnCours) return;
    releveEnCours = true;
    peindreEntete();
    if (!articles.length) peindreGrille();
    try {
      const r = await api('actualiser', {}, { force });
      etat = await api('etat');
      releveEnCours = false;
      if (mur) peindreFiltres();
      // En haut du mur, on affiche tout de suite ; sinon on prévient sans déplacer la lecture.
      if (r.nouveaux && (!mur || scrollY < 200)) { attente = 0; if (mur) await charger(true); else articles = []; }
      else {
        attente += r.nouveaux;
        if (force && !r.nouveaux) avis('Aucun nouvel article.');
        if (!articles.length) peindreGrille();
      }
    } catch (x) { releveEnCours = false; avis(x.message); if (!articles.length) peindreGrille(); }
    peindreEntete();
  }

  function ecranMur() {
    document.title = 'Mon fil';
    let minuterie;
    const champ = el('input', { type: 'search', placeholder: 'Rechercher', enterkeyhint: 'search', oninput: () => {
      clearTimeout(minuterie);
      minuterie = setTimeout(() => { recherche = champ.value.trim(); charger(true); }, 300);
    } });
    champ.value = recherche;
    mur = {
      date: el('p', { classe: 'discret' }),
      releve: el('button', { classe: 'carre', type: 'button', 'aria-label': 'Relever les sources maintenant', title: 'Relever maintenant', onclick: () => relever(true) }, icone('releve')),
      filtres: el('nav', { classe: 'filtres', 'aria-label': 'Thèmes' }),
      nouveautes: el('button', { classe: 'principal nouveautes', type: 'button', hidden: true, onclick: () => { attente = 0; peindreEntete(); scrollTo(0, 0); charger(true); } }),
      grille: el('div', { classe: 'grille' }),
      message: el('p', { classe: 'message', hidden: true }),
      plus: el('button', { classe: 'secondaire plus', type: 'button', hidden: true, onclick: async () => { mur.plus.disabled = true; page++; await charger(false); if (mur) mur.plus.disabled = false; } }, "Afficher plus d'articles")
    };
    appli.replaceChildren(el('div', { classe: 'page' },
      el('header', { classe: 'entete' },
        el('div', {}, el('h1', {}, 'Mon fil'), mur.date),
        rubriques('actus'),
        el('div', { classe: 'outils' },
          el('label', {}, el('span', { classe: 'cache' }, 'Rechercher'), champ),
          mur.releve,
          el('button', { classe: 'carre', type: 'button', 'aria-label': 'Changer de mode clair ou sombre', title: 'Clair ou sombre', onclick: basculerMode }, icone('lune')),
          boutonReglages())),
      mur.filtres, mur.nouveautes, el('main', {}, mur.grille, mur.message), mur.plus));
    if (filtre !== 'tous' && filtre !== 'favoris' && !etat.themes.some((t) => t.actif && String(t.id) === filtre)) { filtre = 'tous'; articles = []; }
    peindreFiltres();
    peindreEntete();
    if (articles.length) { peindreGrille(); scrollTo(0, defilement); }
    else charger(true);
    if (etat.perime && !releveEnCours) relever(false);
  }

  // --- Partage ---------------------------------------------------------

  // On partage l'adresse d'origine de l'article : vos proches n'ont pas besoin de votre mot de passe.
  function adresseSimple(url) {
    try {
      const u = new URL(url);
      for (const cle of [...u.searchParams.keys()]) if (/^(utm_|xtor$|at_)/.test(cle)) u.searchParams.delete(cle);
      if (/^#?(xtor|utm_)/.test(u.hash)) u.hash = '';
      return u.href;
    } catch { return url; }
  }

  async function copier(texte) {
    try { await navigator.clipboard.writeText(texte); avis('Lien copié.'); } catch { prompt('Copiez ce lien :', texte); }
  }

  function partager(a) {
    const url = adresseSimple(a.url);
    const code = encodeURIComponent;
    const message = code(`${a.titre}\n${url}`);
    const fermer = () => fenetre.close();
    const choix = (nom, href, externe) => el('a', { classe: 'secondaire', href, target: externe ? '_blank' : null, rel: externe ? 'noopener noreferrer' : null, onclick: () => setTimeout(fermer, 100) }, nom);
    const bouton = (nom, action) => el('button', { classe: 'secondaire', type: 'button', onclick: () => { fermer(); action(); } }, nom);
    const mobile = matchMedia('(pointer: coarse)').matches;
    const fenetre = el('dialog', { classe: 'partage', 'aria-labelledby': 'titre-partage', onclose: () => fenetre.remove(), onclick: (e) => { if (e.target === fenetre) fermer(); } },
      el('div', {},
        el('div', { classe: 'partage-haut' }, el('h2', { id: 'titre-partage' }, a.video ? 'Partager la vidéo' : "Partager l'article"), el('button', { classe: 'croix', type: 'button', 'aria-label': 'Fermer', onclick: fermer }, icone('croix'))),
        el('p', { classe: 'discret' }, a.titre),
        choix('WhatsApp', `https://wa.me/?text=${message}`, true),
        // « ?& » est la forme comprise à la fois par iPhone et Android.
        mobile ? choix('SMS', `sms:?&body=${message}`) : null,
        choix('E-mail', `mailto:?subject=${code(a.titre)}&body=${code(`Bonjour,\r\n\r\n${a.video ? 'Cette vidéo' : 'Cet article'} peut vous intéresser :\r\n${a.titre}\r\n${url}`)}`),
        bouton('Copier le lien', () => copier(url)),
        mobile && navigator.share ? bouton('Autre application', () => navigator.share({ title: a.titre, url }).catch(() => {})) : null));
    document.body.append(fenetre);
    fenetre.showModal();
  }

  // --- Lecture ---------------------------------------------------------

  function changerTaille(delta) {
    const t = Math.min(34, Math.max(16, (Number(memoire.lire('monfil-taille')) || 20) + delta));
    if (delta) memoire.ecrire('monfil-taille', t);
    document.documentElement.style.setProperty('--taille', t + 'px');
  }

  function quitter() {
    if (history.state?.interne) history.back();
    else location.hash = location.hash.startsWith('#note/') ? 'notes' : location.hash.startsWith('#video/') ? 'youtube' : '';
  }

  async function ecranArticle(id) {
    let a;
    try { a = await api('article', { id }); } catch (x) { avis(x.message); location.replace('#'); return; }
    if (location.hash !== '#article/' + id) return;
    mur = null;
    document.title = a.titre;
    const contenu = el('div', { classe: 'contenu' });
    contenu.innerHTML = a.contenu; // déjà nettoyé par le serveur (inc/flux.php)
    contenu.querySelectorAll('img').forEach((i) => i.addEventListener('error', () => (i.closest('figure') || i).remove()));
    const plat = (t) => t.replace(/[\s…]+/g, ' ').trim();
    const debut = plat(a.resume).slice(0, 80);
    const texte = plat(contenu.textContent);
    // Résumé affiché seulement s'il n'ouvre pas déjà le texte.
    const chapo = a.resume && !(a.complet && texte.startsWith(debut));
    const montrerTexte = a.complet || texte.length > plat(a.resume).length + 60;
    appli.replaceChildren(
      el('div', { classe: 'barre' }, el('div', {},
        el('button', { classe: 'principal retour', type: 'button', onclick: quitter }, icone('retour'), el('span', {}, 'Retour')),
        el('button', { classe: 'carre petit', type: 'button', 'aria-label': 'Réduire le texte', onclick: () => changerTaille(-2) }, 'A'),
        el('button', { classe: 'carre grand', type: 'button', 'aria-label': 'Agrandir le texte', onclick: () => changerTaille(2) }, 'A'),
        el('button', { classe: 'carre accentue', type: 'button', 'aria-label': "Partager l'article", title: 'Partager', onclick: () => partager(a) }, icone('partage')),
        boutonEtoile(a, 'carre etoile'))),
      el('article', { classe: 'lecture', teinte: a.couleur || '#53636F' },
        a.image ? vignette(a, true) : null,
        el('div', { classe: 'texte' },
          el('span', { classe: 'etiquette' }, a.theme || 'Archive'),
          el('h1', {}, a.titre),
          el('p', { classe: 'discret' }, `${a.source}, ${moment(a.publie)}`),
          chapo && !(montrerTexte && texte.startsWith(debut)) ? el('p', { classe: 'chapo' }, a.resume) : null,
          montrerTexte ? contenu : null,
          a.complet ? null : el('p', { classe: 'discret' }, `${a.source} ne fournit qu'un extrait. L'article complet s'ouvre sur son site.`),
          el('div', { classe: 'suites' },
            el('a', { classe: 'site' + (a.complet ? '' : ' fort'), href: a.url, target: '_blank', rel: 'noopener noreferrer' }, `Lire sur ${a.source}`),
            el('button', { classe: 'site', type: 'button', onclick: () => partager(a) }, icone('partage'), 'Partager')))));
    scrollTo(0, 0);
    if (!a.lu) {
      const jumeau = articles.find((x) => x.id === a.id);
      if (jumeau) jumeau.lu = 1;
      api('lu', {}, { id: a.id }).catch(() => {});
    }
  }

  // --- Réglages --------------------------------------------------------

  // Après un changement de thèmes ou de sources, le mur est rechargé au retour.
  async function modifier(action, envoi) {
    const d = await api(action, {}, envoi);
    if (d.themes) etat = d;
    articles = [];
    defilement = 0;
    return d;
  }

  function formulaire(titre, champs, bouton, envoyer) {
    const b = el('button', { classe: 'principal' }, bouton);
    const erreur = el('p', { classe: 'alerte', role: 'alert', hidden: true });
    const f = el('form', { onsubmit: async (e) => {
      e.preventDefault();
      b.disabled = true;
      erreur.hidden = true;
      try { await envoyer(f); } catch (x) { erreur.textContent = x.message; erreur.hidden = false; }
      b.disabled = false;
    } }, champs, erreur, b);
    return el('section', { classe: 'panneau' }, el('h2', {}, titre), f);
  }

  function ecranReglages() {
    mur = null;
    document.title = 'Réglages, Mon fil';
    const y = appli.querySelector('.reglages') ? scrollY : 0;
    const agir = (action, envoi) => modifier(action, envoi).then(ecranReglages).catch((x) => { avis(x.message); ecranReglages(); });
    const champ = (nom, attributs) => el('label', {}, nom, el('input', attributs));
    const choix = (nom, cle, options) => {
      const s = el('select', { onchange: () => agir('reglages', { [cle]: Number(s.value) }) }, Object.entries(options).map(([v, t]) => el('option', { value: v, selected: Number(v) === etat[cle] }, t)));
      return el('label', {}, nom, s);
    };
    const rang = (t) => el('div', { classe: 'rang', teinte: t.couleur },
      el('label', {}, el('input', { type: 'checkbox', checked: !!t.actif, onchange: (e) => agir('theme_actif', { theme: t.id, valeur: e.target.checked ? 1 : 0 }) }), el('span', { classe: 'pastille' }), t.nom),
      el('div', { classe: 'sources' },
        t.sources.map((s) => el('span', { classe: 'source' + (s.erreur ? ' panne' : ''), title: s.url },
          el('span', {}, s.nom, s.erreur ? el('small', {}, s.erreur) : null),
          el('button', { classe: 'croix', type: 'button', 'aria-label': `Retirer ${s.nom}`, onclick: () => { if (confirm(`Retirer « ${s.nom} » du thème ${t.nom} ? Ses articles disparaîtront du mur, sauf vos favoris.`)) agir('source_supprimer', { id: s.id }); } }, icone('croix', 18)))),
        t.sources.length ? null : el('span', { classe: 'discret' }, 'Aucune source'),
        el('button', { classe: 'lien', type: 'button', 'aria-label': `Supprimer le thème ${t.nom}`, onclick: () => { if (confirm(`Supprimer le thème « ${t.nom} » et ses sources ? Vos favoris seront gardés.`)) agir('theme_supprimer', { theme: t.id }); } }, 'Supprimer le thème')));

    const cible = el('select', { name: 'theme' }, etat.themes.map((t) => el('option', { value: t.id }, t.nom)));
    appli.replaceChildren(el('div', { classe: 'page reglages' },
      el('header', { classe: 'entete' }, el('h1', {}, 'Réglages'), el('button', { classe: 'principal', type: 'button', onclick: quitter }, 'Retour')),
      el('section', {},
        el('h2', {}, 'Thèmes et sources'),
        el('p', {}, 'Décochez un thème pour le masquer du mur. Appuyez sur la croix pour retirer une source.'),
        el('div', { classe: 'liste' }, etat.themes.map(rang))),
      el('div', { classe: 'deux' },
        formulaire('Ajouter une source', [
          champ('Adresse du site ou de son flux RSS', { name: 'adresse', required: true, placeholder: 'www.exemple.fr', inputmode: 'url', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false' }),
          el('label', {}, 'Thème', cible)
        ], 'Ajouter la source', async (f) => {
          const d = await modifier('source_ajouter', { adresse: f.adresse.value, theme: Number(cible.value) });
          ecranReglages();
          avis(d.message);
        }),
        formulaire('Ajouter un thème', [champ('Nom du thème', { name: 'nom', required: true, maxlength: 60, placeholder: 'Cinéma' })], 'Ajouter le thème', async (f) => {
          const nom = f.nom.value;
          await modifier('theme_ajouter', { nom });
          ecranReglages();
          avis(`Le thème « ${nom} » est créé. Ajoutez-lui une source.`);
        }),
        el('section', { classe: 'panneau' },
          el('h2', {}, 'Mise à jour'),
          choix('Relever les sources', 'intervalle', { 30: 'Toutes les 30 minutes', 60: 'Toutes les heures', 180: 'Toutes les 3 heures', 480: 'Trois fois par jour' }),
          choix('Garder les articles', 'conservation', { 7: 'Une semaine', 30: 'Un mois', 90: 'Trois mois' }),
          etat.automatique
            ? el('p', { classe: 'discret' }, 'La relève automatique fonctionne.')
            : [el('p', { classe: 'discret' }, "La relève se fait à l'ouverture du site. Pour qu'elle ait lieu aussi en votre absence, créez une tâche Cron dans cPanel, toutes les 30 minutes, avec cette commande :"), el('p', { classe: 'commande' }, etat.commande)]),
        videos.reglages(),
        etat.webcams ? el('section', { classe: 'panneau' }, el('h2', {}, 'Webcams'), el('p', {}, 'Connecté à Windy.'), el('div', {}, el('button', { classe: 'secondaire', type: 'button', onclick: () => { if (confirm('Déconnecter les webcams Windy ? La carte et les prévisions restent.')) agir('webcams_deconnecter', {}); } }, 'Déconnecter'))) : null,
        etat.football ? el('section', { classe: 'panneau' }, el('h2', {}, 'Sport'), el('p', {}, 'Connecté à football-data.org.'), el('div', {}, el('button', { classe: 'secondaire', type: 'button', onclick: () => { if (confirm('Déconnecter football-data.org ? La section Sport sera vidée.')) agir('football_deconnecter', {}); } }, 'Déconnecter'))) : null,
        el('section', { classe: 'panneau' },
          el('h2', {}, 'Notes Notion'),
          etat.notion
            ? [el('p', {}, `Connecté à « ${etat.notion} ».`), notes.remplissage(), el('div', {}, el('button', { classe: 'secondaire', type: 'button', onclick: () => { if (confirm('Déconnecter Notion ? Vos pages restent dans Notion, seule la section Notes sera vidée ici.')) { notes.effacer(); agir('notion_deconnecter', {}); } } }, 'Déconnecter Notion'))]
            : [el('p', {}, 'Affichez et gérez ici vos pages Notion, classées par tag.'), el('div', {}, el('button', { classe: 'principal', type: 'button', onclick: () => { location.hash = 'notes'; } }, 'Connecter Notion'))]),
        formulaire('Mot de passe', [
          champ('Mot de passe actuel', { type: 'password', name: 'ancien', required: true, autocomplete: 'current-password' }),
          champ('Nouveau mot de passe (10 caractères ou plus)', { type: 'password', name: 'nouveau', required: true, minlength: 10, autocomplete: 'new-password' })
        ], 'Changer le mot de passe', async (f) => {
          const d = await api('mot_de_passe', {}, { ancien: f.ancien.value, nouveau: f.nouveau.value });
          f.reset();
          avis(d.message);
        })),
      el('div', {}, el('button', { classe: 'secondaire', type: 'button', onclick: async () => { try { await api('deconnexion', {}, {}); location.href = './'; } catch (x) { avis(x.message); } } }, 'Se déconnecter')),
      el('p', { classe: 'discret' }, `Mon fil, version ${etat.version}`)));
    scrollTo(0, y);
  }

  // --- Notes Notion ----------------------------------------------------

  const notes = (() => {
    let filtreNotes = 'tous';
    let q = '';
    let liste = [];
    let infos = null;
    const jetees = new Set(); // notes mises à la corbeille : elles ne doivent pas réapparaître pendant l'envoi
    let numero = 0;
    let hauteur = 0;
    let vue = null;          // éléments de la section affichée, ou null ailleurs
    let synchro = false;

    addEventListener('scroll', () => { if (vue && location.hash === '#notes') hauteur = scrollY; }, { passive: true });

    /** Dimensions de l'image, en parts de la vignette (16/9), quand elle la remplit juste. */
    function etendue(img) {
      const r = (img.naturalWidth / img.naturalHeight) / (16 / 9);
      return r >= 1 ? [r, 1] : [1, 1 / r];
    }

    /** Applique un cadrage, sans laisser de vide quand l'image est assez grande ; renvoie le cadrage retenu. */
    function placer(img, c) {
      const [l, h] = etendue(img).map((v) => v * c.zoom);
      const borner = (v, taille) => (taille <= 1 ? 0.5 : Math.min(1 - 0.5 / taille, Math.max(0.5 / taille, v)));
      const x = borner(c.x, l);
      const y = borner(c.y, h);
      Object.assign(img.style, { position: 'absolute', maxWidth: 'none', objectFit: 'fill', width: l * 100 + '%', height: h * 100 + '%', left: (0.5 - x * l) * 100 + '%', top: (0.5 - y * h) * 100 + '%' });
      return { x, y, zoom: c.zoom };
    }

    /** Couverture d'un autre site qui ne s'affiche plus : le serveur en garde une copie, ou la note redevient « sans image ». */
    const cassees = new Set();
    let verification = Promise.resolve();
    function signalerCassee(n) {
      if (cassees.has(n.id)) return;
      cassees.add(n.id);
      verification = verification.then(async () => {
        try {
          const r = await api('note_couverture', {}, { id: n.id });
          const t = [...document.querySelectorAll('.tuile')].find((x) => x.note?.id === n.id);
          if (t) { t.note.auto = r.auto; montrerImage(t, r.image, r.cadre); }
          n.image = r.image;
          n.auto = r.auto;
        } catch { /* la tuile garde son symbole */ }
      });
    }

    function illustration(n) {
      const boite = el('div', { classe: 'vignette symbole', teinte: n.couleur });
      const symbole = () => {
        const s = n.icone.startsWith('https://') ? el('img', { classe: 'pictogramme', src: n.icone, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer', onerror: (e) => e.target.remove() }) : el('span', { 'aria-hidden': 'true' }, n.icone);
        boite.replaceChildren(s);
      };
      if (n.image) boite.append(el('img', { src: n.image, alt: '', loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer', onerror: () => { symbole(); if (n.image.startsWith('https://')) signalerCassee(n); }, onload: (e) => { if (n.cadre) placer(e.target, n.cadre); } }));
      else symbole();
      return boite;
    }

    // Les images placées dans Notion sont demandées par petits groupes, quand leur tuile approche de l'écran.
    let attente = [];
    let demandes = 0;
    const guetteur = new IntersectionObserver((vues) => {
      for (const v of vues) {
        if (!v.isIntersecting) continue;
        guetteur.unobserve(v.target);
        attente.push(v.target);
      }
      demander();
    }, { rootMargin: '300px' });

    async function demander() {
      attente = attente.filter((t) => t.isConnected);
      if (demandes >= 2 || !attente.length) return;
      const lot = attente.splice(0, 4);
      demandes++;
      demander();
      try {
        const { images } = await api('notes_vignettes', {}, { ids: lot.map((t) => t.note.id) });
        for (const t of lot) {
          t.note.chercher = false;
          const v = images[t.note.id];
          if (v) { t.note.auto = v.auto; montrerImage(t, v.image, v.cadre); }
          else montrerImage(t, t.note.image);
        }
      } catch { /* les tuiles gardent leur symbole */ }
      demandes--;
      demander();
    }

    /** Met à jour l'image d'une tuile ; sans image, un bouton propose d'en ajouter une. */
    function montrerImage(t, image, cadre = t.note.cadre) {
      if (image !== t.note.image || cadre !== t.note.cadre) {
        t.note.image = image;
        t.note.cadre = cadre;
        t.querySelector('.vignette').replaceWith(illustration(t.note));
      }
      t.querySelector('.poser')?.remove();
      if (!t.querySelector('.jeter')) t.append(el('button', { classe: 'jeter', type: 'button', title: 'Mettre à la corbeille', 'aria-label': `Mettre « ${t.note.titre} » à la corbeille`, onclick: () => jeterVite(t) }, icone('corbeille')));
      if (!image && t.note.chercher) return;
      if (!image) {
        t.append(el('button', { classe: 'poser', type: 'button', 'aria-label': `Ajouter une image à « ${t.note.titre} »`, onclick: () => remplacer(t) }, icone('photo'), 'Ajouter une image'));
      } else if (image) {
        t.append(el('button', { classe: 'poser rond', type: 'button', title: 'Recadrer', 'aria-label': `Recadrer l'image de « ${t.note.titre} »`, onclick: () => recadrer(t) }, icone('cadre')));
      }
    }

    /** Ajoute une image à la note, puis propose aussitôt de la recadrer. */
    function remplacer(t) {
      choisirImage(t.note, (nouvelle, auto = false) => { t.note.auto = auto; montrerImage(t, nouvelle, null); if (nouvelle) recadrer(t); });
    }

    /** Fenêtre de recadrage : on déplace l'image dans le cadre, on zoome au curseur, à la molette ou à deux doigts. */
    function recadrer(t) {
      const n = t.note;
      const depart = n.cadre || { x: 0.5, y: 0.5, zoom: 1 };
      let c = { ...depart };
      let min = 1;
      const max = 4;
      const erreur = el('p', { classe: 'alerte', role: 'alert', hidden: true });
      const valider = el('button', { classe: 'principal', disabled: true }, 'Enregistrer');
      const zoom = el('input', { type: 'range', min: 0, max: 1000, step: 1, 'aria-label': 'Zoom', oninput: () => { c.zoom = min * (max / min) ** (zoom.value / 1000); peindreCadre(); } });
      const img = el('img', { src: n.image, alt: '', draggable: 'false', referrerpolicy: 'no-referrer', onload: () => {
        const [l, h] = etendue(img);
        min = 1 / Math.max(l, h);
        valider.disabled = false;
        peindreCadre();
      } });
      const cadre = el('div', { classe: 'cadre', teinte: n.couleur, tabindex: 0, role: 'group', 'aria-label': 'Image à recadrer. Flèches pour déplacer, plus et moins pour zoomer.' }, img);
      function peindreCadre() {
        c.zoom = Math.min(max, Math.max(min, c.zoom));
        c = placer(img, c);
        zoom.value = min >= max ? 0 : 1000 * Math.log(c.zoom / min) / Math.log(max / min);
      }
      const deplacer = (dx, dy) => {
        c.x -= dx / img.offsetWidth;
        c.y -= dy / img.offsetHeight;
        peindreCadre();
      };
      const doigts = new Map();
      const ecart = () => { const [a, b] = [...doigts.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
      cadre.addEventListener('pointerdown', (e) => { cadre.setPointerCapture(e.pointerId); doigts.set(e.pointerId, { x: e.clientX, y: e.clientY }); });
      cadre.addEventListener('pointermove', (e) => {
        const avant = doigts.get(e.pointerId);
        if (!avant || valider.disabled) return;
        const distance = doigts.size === 2 ? ecart() : 0;
        doigts.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (distance) c.zoom *= ecart() / distance;
        deplacer((e.clientX - avant.x) / doigts.size, (e.clientY - avant.y) / doigts.size);
      });
      for (const fin of ['pointerup', 'pointercancel']) cadre.addEventListener(fin, (e) => doigts.delete(e.pointerId));
      cadre.addEventListener('wheel', (e) => { e.preventDefault(); c.zoom *= Math.exp(-e.deltaY / 500); peindreCadre(); }, { passive: false });
      cadre.addEventListener('keydown', (e) => {
        const pas = { ArrowLeft: [15, 0], ArrowRight: [-15, 0], ArrowUp: [0, 15], ArrowDown: [0, -15] }[e.key];
        if (pas) deplacer(...pas);
        else if (e.key === '+' || e.key === '-') { c.zoom *= e.key === '+' ? 1.1 : 1 / 1.1; peindreCadre(); } else return;
        e.preventDefault();
      });
      const illustration = async (e, envoi) => {
        e.target.disabled = true;
        erreur.hidden = true;
        try {
          const r = await api('note_illustration', {}, { id: n.id, ...envoi });
          fenetre.close();
          n.auto = r.auto;
          montrerImage(t, r.image, r.cadre);
          if (r.image) recadrer(t); else avis('Image retirée.');
        } catch (x) { erreur.textContent = x.message; erreur.hidden = false; e.target.disabled = false; }
      };
      const form = el('form', { onsubmit: async (e) => {
        e.preventDefault();
        valider.disabled = true;
        erreur.hidden = true;
        try {
          const r = await api('note_cadrer', {}, { id: n.id, ...c });
          fenetre.close();
          avis('Vignette recadrée.');
          montrerImage(t, r.image, r.cadre);
        } catch (x) { erreur.textContent = x.message; erreur.hidden = false; valider.disabled = false; }
      } },
        n.auto
          ? el('p', { classe: 'discret' }, "Image créée par IA d'après le titre, visible seulement ici.")
          : el('p', { classe: 'discret' }, "Déplacez l'image dans le cadre. La photo d'origine reste entière dans Notion."),
        cadre,
        el('label', { classe: 'zoom' }, 'Zoom', zoom),
        el('div', { classe: 'choix' },
          el('button', { classe: 'secondaire', type: 'button', onclick: () => { c = { x: 0.5, y: 0.5, zoom: min }; peindreCadre(); } }, 'Image entière'),
          el('button', { classe: 'secondaire', type: 'button', onclick: () => { c = { x: 0.5, y: 0.5, zoom: 1 }; peindreCadre(); } }, 'Recentrer'),
          n.auto ? el('button', { classe: 'secondaire', type: 'button', onclick: (e) => illustration(e, {}) }, 'Autre proposition') : null,
          el('button', { classe: 'secondaire', type: 'button', onclick: () => { fenetre.close(); remplacer(t); } }, n.auto ? 'Mettre ma photo' : "Changer l'image"),
          n.auto ? el('button', { classe: 'secondaire', type: 'button', onclick: (e) => illustration(e, { retirer: 1 }) }, 'Retirer') : null),
        erreur, valider);
      const fenetre = dialogue('Recadrer la vignette', form);
    }

    /** Réduit l'image dans le navigateur : l'envoi reste léger, même avec une photo de téléphone. */
    async function preparerImage(fichier) {
      let i;
      try { i = await createImageBitmap(fichier); } catch { throw new Error("Cette image n'a pas pu être lue. Essayez avec une capture d'écran ou une photo JPEG ou PNG."); }
      const ratio = Math.min(1, 1600 / Math.max(i.width, i.height));
      const c = el('canvas', {});
      c.width = Math.max(1, Math.round(i.width * ratio));
      c.height = Math.max(1, Math.round(i.height * ratio));
      const x = c.getContext('2d');
      x.fillStyle = '#FFFFFF';
      x.fillRect(0, 0, c.width, c.height);
      x.drawImage(i, 0, 0, c.width, c.height);
      return c.toDataURL('image/jpeg', 0.86);
    }

    /** Champ d'image : coller, choisir un fichier ou glisser. « dire » affiche un message, « change » suit la présence d'une image. */
    function champImage(dire, change) {
      const vide = "Aucune image à coller. Faites d'abord une capture d'écran ou copiez une image.";
      let image = '';
      const tactile = matchMedia('(pointer: coarse)').matches;
      const coller = navigator.clipboard?.read ? el('button', { classe: 'secondaire', type: 'button', onclick: async () => {
        try {
          for (const x of await navigator.clipboard.read()) {
            const type = x.types.find((t) => t.startsWith('image/'));
            if (type) return recevoir(await x.getType(type));
          }
          dire(vide);
        } catch { dire(tactile ? "Le collage n'a pas été autorisé. Vous pouvez choisir une photo." : "Le collage n'a pas été autorisé. Essayez avec Ctrl + V, ou choisissez un fichier."); }
      } }, 'Coller') : null;
      const consigne = el('p', {}, tactile ? (coller ? "Copiez votre capture d'écran puis appuyez sur Coller, ou choisissez une photo." : 'Choisissez une photo ou une capture.') : "Faites une capture d'écran, puis collez-la ici avec Ctrl + V. Vous pouvez aussi glisser une image.");
      const zone = el('div', { classe: 'depot' }, consigne);
      const fichier = el('input', { classe: 'cache', type: 'file', accept: 'image/*', tabindex: -1, 'aria-label': 'Fichier image', onchange: () => { if (fichier.files[0]) recevoir(fichier.files[0]); fichier.value = ''; } });
      const retirer = el('button', { classe: 'secondaire', type: 'button', hidden: true, onclick: () => montrer('') }, "Retirer l'image");
      function montrer(nouvelle) {
        image = nouvelle;
        zone.replaceChildren(image ? el('img', { src: image, alt: "Aperçu de l'image" }) : consigne);
        retirer.hidden = !image;
        change?.(Boolean(image));
      }
      async function recevoir(f) {
        dire('');
        try { montrer(await preparerImage(f)); } catch (x) { dire(x.message); }
      }
      return {
        zone,
        boutons: el('div', { classe: 'choix' }, coller, el('button', { classe: 'secondaire', type: 'button', onclick: () => fichier.click() }, tactile ? 'Choisir une photo' : 'Choisir un fichier'), retirer, fichier),
        valeur: () => image.slice(image.indexOf(',') + 1),
        brancher(fenetre) {
          const surCollage = (e) => {
            const f = [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith('image/'));
            // Du texte collé dans un champ de saisie suit son cours normal.
            if (!f && e.target.matches?.('input, textarea')) return;
            e.preventDefault();
            if (f) recevoir(f); else dire(vide);
          };
          document.addEventListener('paste', surCollage);
          fenetre.addEventListener('close', () => document.removeEventListener('paste', surCollage));
          fenetre.addEventListener('dragover', (e) => e.preventDefault());
          fenetre.addEventListener('drop', (e) => { if (!e.dataTransfer.files[0]) return; e.preventDefault(); recevoir(e.dataTransfer.files[0]); });
        }
      };
    }

    /** Fenêtre d'ajout d'image à une note existante. */
    function choisirImage(n, fini) {
      const erreur = el('p', { classe: 'alerte', role: 'alert', hidden: true });
      const dire = (t) => { erreur.textContent = t; erreur.hidden = !t; };
      const valider = el('button', { classe: 'principal', disabled: true }, 'Enregistrer dans Notion');
      const champ = champImage(dire, (presente) => { valider.disabled = !presente; });
      const ia = infos?.ia && !n.image ? el('button', { classe: 'secondaire', type: 'button', onclick: async () => {
        ia.disabled = true;
        ia.textContent = 'Création en cours…';
        dire('');
        try {
          const r = await api('note_illustration', {}, { id: n.id, creer: 1 });
          fenetre.close();
          fini(r.image, r.auto);
        } catch (x) { dire(x.message); ia.disabled = false; ia.textContent = "Créer avec l'IA"; }
      } }, "Créer avec l'IA") : null;
      if (ia) champ.boutons.append(ia);
      const form = el('form', { onsubmit: async (e) => {
        e.preventDefault();
        valider.disabled = true;
        dire('');
        try {
          const r = await api('note_image', {}, { id: n.id, image: champ.valeur() });
          fenetre.close();
          avis('Image ajoutée dans Notion.');
          fini(r.image);
        } catch (x) { dire(x.message); valider.disabled = false; }
      } }, el('p', { classe: 'discret' }, `L'image sera placée en haut de la page « ${n.titre} », dans Notion.`), champ.zone, champ.boutons, erreur, valider);
      const fenetre = dialogue('Ajouter une image', form);
      champ.brancher(fenetre);
    }

    function compter(n, ecart) {
      const tag = infos?.tags.find((x) => x.id === n.tag);
      if (tag) tag.nombre += ecart;
      else if (infos) infos.sansTag += ecart;
      if (vue) peindreTags();
    }

    /** Tri rapide : la tuile part aussitôt, et « Annuler » la remet à sa place. */
    async function jeterVite(t) {
      const n = t.note;
      const voisine = t.nextElementSibling;
      const rang = liste.indexOf(n);
      const remettre = () => {
        jetees.delete(n.id);
        compter(n, 1);
        if (!vue) { liste = []; return; }
        if (!t.grille.isConnected) { charger(true); return; }
        liste.splice(Math.max(0, voisine?.isConnected ? liste.indexOf(voisine.note) : Math.min(rang, liste.length)), 0, n);
        vue.grille.insertBefore(t, voisine?.isConnected ? voisine : vue.grille.children[rang] || null);
        vue.message.hidden = true;
      };
      t.grille = vue.grille;
      jetees.add(n.id);
      liste = liste.filter((x) => x !== n);
      t.remove();
      voisine?.querySelector('.jeter')?.focus({ preventScroll: true });
      compter(n, -1);
      const envoi = api('note_corbeille', {}, { id: n.id });
      avis(`« ${n.titre.length > 32 ? n.titre.slice(0, 31).trim() + '…' : n.titre} » à la corbeille`, { nom: 'Annuler', faire: async () => {
        try { await envoi; } catch { return; } // l'échec a déjà remis la tuile
        try { await api('note_reprendre', {}, { id: n.id }); remettre(); } catch (x) { avis(x.message); }
      } });
      try { await envoi; } catch (x) { remettre(); avis(x.message); return; }
      if (vue && liste.length < 12) { if (infos?.suite) charger(false); else if (!liste.length) peindre(); }
    }

    function tuileNote(n) {
      const t = el('article', { classe: 'tuile note', teinte: n.couleur },
        el('a', { href: '#note/' + n.id },
          illustration(n),
          el('div', { classe: 'corps' },
            el('span', { classe: 'etiquette' }, n.tagNom),
            el('h2', {}, n.titre),
            el('p', { classe: 'pied' }, [n.sites, moment(n.cree)].filter(Boolean).join(', ')))));
      if (!n.tag) {
        const s = el('select', { 'aria-label': `Classer « ${n.titre} »`, onchange: async () => {
          s.disabled = true;
          try {
            await api('note_modifier', {}, { id: n.id, tag: s.value });
            avis(`Classé dans ${s.selectedOptions[0].textContent}.`);
            liste = liste.filter((x) => x.id !== n.id);
            t.remove();
            const tag = infos.tags.find((x) => x.id === s.value);
            tag.nombre++;
            infos.sansTag--;
            peindreTags();
          } catch (x) { avis(x.message); s.value = ''; s.disabled = false; }
        } }, el('option', { value: '' }, 'Classer dans…'), infos.tags.map((x) => el('option', { value: x.id }, x.nom)));
        t.append(el('div', { classe: 'classer' }, s));
      }
      t.note = n;
      montrerImage(t, n.image);
      if (n.chercher) guetteur.observe(t);
      return t;
    }

    function peindreTags() {
      const bouton = (id, nom, nombre, teinte) => el('button', { type: 'button', teinte, 'aria-pressed': String(filtreNotes === id), onclick: () => { filtreNotes = id; peindreTags(); charger(true); } }, nom, el('span', { classe: 'nombre' }, ` ${nombre}`));
      vue.tags.replaceChildren(
        bouton('tous', 'Tout', infos.tags.reduce((s, t) => s + t.nombre, 0)),
        ...infos.tags.map((t) => bouton(t.id, t.nom, t.nombre, t.couleur)),
        ...(infos.sansTag ? [bouton('sans', 'À classer', infos.sansTag)] : []));
    }

    function peindre(ajout = null) {
      if (!vue) return;
      peindreTags();
      if (ajout) vue.grille.append(...ajout.map(tuileNote));
      else vue.grille.replaceChildren(...liste.map(tuileNote));
      const message = liste.length ? '' : synchro ? 'Lecture de votre base Notion en cours. La première fois, cela peut prendre une minute.' : q ? 'Aucune note ne correspond à cette recherche.' : 'Aucune note ici pour le moment.';
      vue.message.textContent = message;
      vue.message.hidden = !message;
      vue.plus.hidden = !infos.suite;
      vue.date.textContent = synchro ? 'Synchronisation avec Notion…' : infos.derniere ? `Synchronisé avec Notion à ${heure(infos.derniere)}` : '';
      vue.releve.disabled = synchro;
    }

    async function charger(depuisLeDebut) {
      const n = ++numero;
      try {
        const d = await api('notes', { filtre: filtreNotes, q, debut: depuisLeDebut ? 0 : liste.length });
        if (n !== numero) return;
        if (!d.connecte) { infos = null; if (vue) ecranConnexion(); return; }
        infos = d;
        const connus = new Set(depuisLeDebut ? [] : liste.map((x) => x.id));
        const recus = d.notes.filter((x) => !connus.has(x.id) && !jetees.has(x.id));
        liste = depuisLeDebut ? recus : liste.concat(recus);
        peindre(depuisLeDebut ? null : recus);
      } catch (x) { avis(x.message); }
    }

    async function synchroniser(complete) {
      if (synchro) return;
      synchro = true;
      peindre();
      try { await api('notes_synchroniser', {}, { complete }); if (complete) avis('Notes synchronisées avec Notion.'); } catch (x) { avis(x.message); }
      synchro = false;
      // La liste n'est rechargée que si la lecture n'est pas en cours plus bas.
      if (vue && scrollY > 400) { infos.derniere = Date.now() / 1000; peindreEtat(); } else if (vue) await charger(true); else liste = [];
    }

    function peindreEtat() {
      vue.date.textContent = `Synchronisé avec Notion à ${heure(infos.derniere)}`;
      vue.releve.disabled = false;
    }

    function entete(outils) {
      const date = el('p', { classe: 'discret' });
      return [date, el('header', { classe: 'entete' }, el('div', {}, el('h1', {}, 'Notes'), date), rubriques('notes'), el('div', { classe: outils.length ? 'outils' : 'outils serres' }, outils, boutonReglages()))];
    }

    async function ecran() {
      document.title = 'Notes, Mon fil';
      let minuterie;
      const champ = el('input', { type: 'search', placeholder: 'Rechercher', enterkeyhint: 'search', oninput: () => { clearTimeout(minuterie); minuterie = setTimeout(() => { q = champ.value.trim(); charger(true); }, 300); } });
      champ.value = q;
      const releve = el('button', { classe: 'carre', type: 'button', 'aria-label': 'Synchroniser avec Notion', title: 'Synchroniser', onclick: () => synchroniser(true) }, icone('releve'));
      const [date, haut] = entete([
        el('label', {}, el('span', { classe: 'cache' }, 'Rechercher dans les notes'), champ),
        releve,
        el('button', { classe: 'carre', type: 'button', 'aria-label': 'Changer de mode clair ou sombre', title: 'Clair ou sombre', onclick: basculerMode }, icone('lune')),
        el('button', { classe: 'principal ajouter', type: 'button', onclick: () => fiche(null) }, icone('plus'), 'Note')
      ]);
      vue = {
        date, releve,
        tags: el('nav', { classe: 'filtres', 'aria-label': 'Tags' }),
        grille: el('div', { classe: 'grille' }),
        message: el('p', { classe: 'message', hidden: true }),
        plus: el('button', { classe: 'secondaire plus', type: 'button', hidden: true, onclick: async () => { vue.plus.disabled = true; await charger(false); if (vue) vue.plus.disabled = false; } }, 'Afficher plus de notes')
      };
      appli.replaceChildren(el('div', { classe: 'page' }, haut, vue.tags, el('main', {}, vue.grille, vue.message), vue.plus));
      if (liste.length && infos) { peindre(); scrollTo(0, hauteur); } else { scrollTo(0, 0); await charger(true); }
      if (vue && infos?.perime && !synchro) { infos.perime = false; synchroniser(false); }
    }

    function ecranConnexion() {
      vue = null;
      const [, haut] = entete([]);
      const lien = (href, t) => el('a', { href, target: '_blank', rel: 'noopener noreferrer' }, t);
      const f = formulaire('Connecter Notion', [
        el('ol', { classe: 'etapes' },
          el('li', {}, 'Ouvrez ', lien('https://app.notion.com/developers/connections', 'la page des connexions de Notion'), ' et créez une connexion interne nommée « Mon fil ».'),
          el('li', {}, 'Laissez-lui le droit de lire, modifier et ajouter du contenu.'),
          el('li', {}, "Dans l'onglet « Content access » (accès au contenu), ajoutez votre base de notes, et rien d'autre."),
          el('li', {}, "Dans l'onglet « Configuration », copiez la clé d'accès, puis collez-la ici.")),
        el('label', {}, "Clé d'accès Notion", el('input', { type: 'password', name: 'jeton', required: true, autocomplete: 'off', spellcheck: 'false' })),
        el('p', { classe: 'discret' }, "Cette clé est gardée sur votre hébergement, dans le dossier « data ». Elle n'est ni affichée ni envoyée ailleurs qu'à Notion.")
      ], 'Connecter', async (form) => {
        await api('notion_connecter', {}, { jeton: form.jeton.value });
        etat = await api('etat');
        liste = [];
        await ecran();
      });
      appli.replaceChildren(el('div', { classe: 'page' }, haut, el('main', { classe: 'connexion' }, f)));
    }

    /** Fenêtre d'ajout (n absent) ou de modification d'une note. */
    function fiche(n) {
      const nbLiens = n ? n.nbLiens : infos.nbLiens;
      const tagDepart = n ? n.tag : infos.tags.some((t) => t.id === filtreNotes) ? filtreNotes : '';
      const tags = infos ? infos.tags : n.tags;
      const erreur = el('p', { classe: 'alerte', role: 'alert', hidden: true });
      const valider = el('button', { classe: 'principal' }, n ? 'Enregistrer' : 'Ajouter dans Notion');
      const liens = [];
      const zoneLiens = el('div', { classe: 'liens' });
      const ajouterLien = (v = '') => {
        const c = el('input', { type: 'text', inputmode: 'url', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', placeholder: 'https://', 'aria-label': `Lien ${liens.length + 1}` });
        c.value = v;
        liens.push(c);
        zoneLiens.append(c);
        autre.hidden = liens.length >= nbLiens;
        return c;
      };
      const autre = el('button', { classe: 'lien', type: 'button', onclick: () => ajouterLien().focus() }, 'Ajouter un autre lien');
      if (nbLiens) (n?.liens.length ? n.liens : ['']).forEach((l) => ajouterLien(l));
      const titre = el('input', { type: 'text', required: true, maxlength: 300 });
      titre.value = n ? n.titre : '';
      const texte = n ? null : el('textarea', { rows: 5 });
      const photo = n ? null : champImage((t) => { erreur.textContent = t; erreur.hidden = !t; });
      const choix = el('div', { classe: 'choix' }, tags.map((t) => el('label', { teinte: t.couleur }, el('input', { type: 'radio', name: 'tag', value: t.id, required: true, checked: t.id === tagDepart }), el('span', {}, t.nom))));
      const form = el('form', { onsubmit: async (e) => {
        e.preventDefault();
        valider.disabled = true;
        erreur.hidden = true;
        const envoi = { titre: titre.value.trim(), tag: form.elements.tag.value, liens: liens.map((l) => l.value.trim()).filter(Boolean) };
        // Des liens inchangés ne sont pas renvoyés : ils gardent leur place dans Notion.
        if (n && envoi.liens.join('\n') === n.liens.join('\n')) delete envoi.liens;
        try {
          const recu = n ? await api('note_modifier', {}, { id: n.id, ...envoi }) : await api('note_creer', {}, { ...envoi, texte: texte.value });
          // La note existe déjà à ce stade : un échec de l'image ne doit pas la faire créer deux fois.
          let message = n ? 'Note modifiée dans Notion.' : 'Note ajoutée dans Notion.';
          let illustree = false;
          if (photo?.valeur()) {
            try { illustree = Boolean((await api('note_image', {}, { id: recu.id, image: photo.valeur() })).image); } catch (x) { message = `Note ajoutée, mais sans son image : ${x.message}`; }
          }
          fenetre.close();
          liste = [];
          hauteur = 0;
          avis(message);
          if (n) lire(n.id);
          else if (vue) {
            await charger(true);
            const t = illustree && vue && [...vue.grille.children].find((x) => x.note.id === recu.id);
            if (t) recadrer(t);
          } else location.hash = 'note/' + recu.id;
        } catch (x) { erreur.textContent = x.message; erreur.hidden = false; valider.disabled = false; }
      } },
        el('label', {}, 'Titre', titre),
        el('fieldset', {}, el('legend', {}, 'Tag'), choix),
        nbLiens ? el('div', { classe: 'champ' }, el('span', {}, 'Liens'), zoneLiens, autre) : null,
        photo ? el('div', { classe: 'champ' }, el('span', {}, 'Photo pour la vignette (facultatif)'), photo.zone, photo.boutons) : null,
        texte ? el('label', {}, 'Texte (facultatif)', texte) : null,
        erreur, valider);
      const fenetre = dialogue(n ? 'Modifier la note' : 'Nouvelle note', form);
      if (photo) { photo.brancher(fenetre); titre.focus(); }
    }

    function dialogue(titre, contenu) {
      const d = el('dialog', { classe: 'partage large', 'aria-labelledby': 'titre-fenetre', onclose: () => d.remove() },
        el('div', {}, el('div', { classe: 'partage-haut' }, el('h2', { id: 'titre-fenetre' }, titre), el('button', { classe: 'croix', type: 'button', 'aria-label': 'Fermer', onclick: () => d.close() }, icone('croix'))), contenu));
      document.body.append(d);
      d.showModal();
      return d;
    }

    async function lire(id) {
      vue = null;
      document.title = 'Note, Mon fil';
      const connue = liste.find((x) => x.id === id);
      if (!appli.querySelector('.lecture')) appli.replaceChildren(el('div', { classe: 'page' }, el('p', { classe: 'message' }, connue ? `Ouverture de « ${connue.titre} »…` : 'Ouverture de la note…')));
      let n;
      try {
        if (!infos) { const d = await api('notes', {}); if (d.connecte) infos = d; }
        n = await api('note', { id });
      } catch (x) { avis(x.message); if (location.hash === '#note/' + id) location.replace('#notes'); return; }
      if (location.hash !== '#note/' + id) return;
      document.title = n.titre;
      const contenu = el('div', { classe: 'contenu' });
      contenu.innerHTML = n.html; // construit et protégé par le serveur (inc/notion.php)
      contenu.querySelectorAll('.signet img').forEach((i) => i.addEventListener('error', () => i.remove()));
      contenu.querySelectorAll('input[data-bloc]').forEach((c) => c.addEventListener('change', async () => {
        c.disabled = true;
        try { await api('note_cocher', {}, { bloc: c.dataset.bloc, valeur: c.checked ? 1 : 0 }); } catch (x) { c.checked = !c.checked; avis(x.message); }
        c.disabled = false;
      }));
      const texte = el('textarea', { rows: 3, required: true, 'aria-label': 'Texte à ajouter', placeholder: 'Ajouter du texte ou un lien à la fin de cette page' });
      const bouton = el('button', { classe: 'secondaire' }, 'Ajouter à la page');
      const completer = el('form', { classe: 'completer', onsubmit: async (e) => {
        e.preventDefault();
        bouton.disabled = true;
        try { await api('note_completer', {}, { id, texte: texte.value }); texte.value = ''; avis('Texte ajouté dans Notion.'); const y = scrollY; await lire(id); scrollTo(0, y); } catch (x) { avis(x.message); bouton.disabled = false; }
      } }, texte, bouton);
      const jeter = async () => {
        if (!confirm(`Mettre « ${n.titre} » à la corbeille de Notion ? Vous pourrez la récupérer depuis la corbeille, dans Notion.`)) return;
        try { await api('note_corbeille', {}, { id }); liste = []; avis('Note mise à la corbeille de Notion.'); location.replace('#notes'); } catch (x) { avis(x.message); }
      };
      appli.replaceChildren(
        el('div', { classe: 'barre' }, el('div', {},
          el('button', { classe: 'principal retour', type: 'button', onclick: quitter }, icone('retour'), el('span', {}, 'Retour')),
          el('button', { classe: 'carre petit', type: 'button', 'aria-label': 'Réduire le texte', onclick: () => changerTaille(-2) }, 'A'),
          el('button', { classe: 'carre grand', type: 'button', 'aria-label': 'Agrandir le texte', onclick: () => changerTaille(2) }, 'A'),
          el('button', { classe: 'carre accentue', type: 'button', 'aria-label': 'Modifier la note', title: 'Modifier', onclick: () => fiche(n) }, icone('crayon')))),
        el('article', { classe: 'lecture', teinte: n.couleur },
          el('div', { classe: 'texte' },
            el('span', { classe: 'etiquette' }, n.tagNom),
            el('h1', {}, n.titre),
            el('p', { classe: 'discret' }, `Créée : ${moment(n.cree)}. Modifiée : ${moment(n.modifie)}.`),
            contenu.childNodes.length ? contenu : el('p', { classe: 'discret' }, 'Cette page est vide.'),
            completer,
            el('div', { classe: 'suites' },
              el('a', { classe: 'site', href: n.notion, target: '_blank', rel: 'noopener noreferrer' }, 'Ouvrir dans Notion'),
              el('button', { classe: 'site', type: 'button', onclick: () => choisirImage(n, () => { liste = []; lire(id); }) }, icone('photo'), 'Ajouter une image'),
              el('button', { classe: 'site danger', type: 'button', onclick: jeter }, icone('corbeille'), 'Mettre à la corbeille')))));
      scrollTo(0, 0);
    }

    /** Encart des réglages : remplir les vignettes manquantes avec des photos d'illustration. */
    function remplissage() {
      const boite = el('div', { classe: 'remplissage' }, el('p', { classe: 'discret' }, 'Recherche des vignettes manquantes…'));
      let enCours = false;

      const retirerTout = (d) => (d.posees ? el('button', { classe: 'secondaire', type: 'button', onclick: async () => {
        if (!confirm(`Retirer les ${d.posees} images créées par IA ? Vos propres images ne sont pas touchées.`)) return;
        enCours = false;
        try { await api('illustrations_retirer', {}, {}); liste = []; peindreBoite('Images créées par IA retirées.'); } catch (x) { avis(x.message); }
      } }, `Retirer les ${d.posees} images`) : null);

      async function peindreBoite(message = '') {
        let d;
        try { d = await api('illustration'); } catch (x) { boite.replaceChildren(el('p', { classe: 'alerte' }, x.message)); return; }
        const titre = el('h3', {}, 'Vignettes manquantes');
        if (!d.cle) {
          const compte = el('input', { type: 'text', required: true, autocomplete: 'off', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false' });
          const jeton = el('input', { type: 'password', required: true, autocomplete: 'off', spellcheck: 'false' });
          const erreur = el('p', { classe: 'alerte', role: 'alert', hidden: true });
          const b = el('button', { classe: 'secondaire' }, "Connecter l'IA");
          boite.replaceChildren(titre,
            el('p', {}, "Une IA peut créer une image pour vos notes qui n'en ont pas, d'après leur titre. Le service est celui de Cloudflare, gratuit dans la limite d'une part quotidienne."),
            el('ol', { classe: 'etapes' },
              el('li', {}, 'Créez un compte gratuit sur ', el('a', { href: 'https://dash.cloudflare.com/sign-up', target: '_blank', rel: 'noopener noreferrer' }, 'Cloudflare'), '.'),
              el('li', {}, 'Ouvrez la page « Workers AI », puis « Use REST API ».'),
              el('li', {}, 'Choisissez « Create a Workers AI API Token », puis « Create API Token », et copiez la clé.'),
              el('li', {}, "Copiez aussi l'« Account ID » affiché sur la même page.")),
            el('form', { onsubmit: async (e) => {
              e.preventDefault();
              b.disabled = true;
              erreur.hidden = true;
              try { await api('ia_connecter', {}, { compte: compte.value, jeton: jeton.value }); liste = []; peindreBoite("L'IA est connectée."); } catch (x) { erreur.textContent = x.message; erreur.hidden = false; b.disabled = false; }
            } }, el('label', {}, 'Account ID', compte), el('label', {}, 'Clé (API Token)', jeton), erreur, b),
            ...(d.posees ? [el('p', { classe: 'discret' }, `Les ${d.posees} images déjà créées restent en place.`), retirerTout(d)] : []));
          return;
        }
        const coches = d.tags.map((t) => el('label', { classe: 'case' }, el('input', { type: 'checkbox', value: t.id, checked: d.actifs.length ? d.actifs.includes(t.id) : t.id !== 'sans' }), `${t.nom} : ${t.nombre} sans image`));
        const suite = el('input', { type: 'checkbox', checked: d.suite });
        const etatTexte = el('p', { classe: 'discret', role: 'status' }, message || (d.actifs.length && !d.probleme && !d.pause && d.tags.some((t) => d.actifs.includes(t.id) && t.nombre) ? 'Remplissage en cours : la relève automatique continue.' : ''));
        const bilan = el('div', { classe: 'bilan' }, [
          d.probleme ? el('p', { classe: 'alerte' }, `Dernier essai, ${moment(d.probleme.le)} : ${d.probleme.message}`) : null,
          d.pause ? el('p', {}, `La part gratuite du jour est épuisée. Reprise à ${heure(d.pause)}.`) : null,
          !d.actifs.length && d.tags.some((t) => t.id !== 'sans' && t.nombre) ? el('p', {}, 'Le remplissage est arrêté. Touchez « Remplir les vignettes manquantes » pour le lancer.') : null,
          d.derniere ? el('p', { classe: 'discret' }, `Dernière image créée ${moment(d.derniere)}.`) : null,
          d.ecartees ? el('p', {}, `${d.ecartees} ${d.ecartees > 1 ? 'notes mises' : 'note mise'} de côté (image retirée par vous ou refusée par l'IA). `, el('button', { classe: 'lien', type: 'button', onclick: async () => { try { await api('illustrer_reprendre', {}, {}); liste = []; peindreBoite('Notes remises dans la liste.'); } catch (x) { avis(x.message); } } }, 'Les reprendre')) : null
        ].filter(Boolean));
        const choisis = () => coches.map((c) => c.firstChild).filter((c) => c.checked).map((c) => c.value);
        const lancer = el('button', { classe: 'principal', type: 'button', onclick: async () => {
          enCours = true;
          boite.querySelectorAll('input').forEach((c) => { c.disabled = true; });
          lancer.hidden = true;
          bilan.hidden = true;
          arreter.hidden = false;
          etatTexte.textContent = 'Création des images… Comptez quelques secondes par note.';
          const tags = choisis();
          let posees = 0;
          let fin = '';
          while (enCours && boite.isConnected) {
            let r;
            try { r = await api('illustrer', {}, { tags, suite: suite.checked ? 1 : 0 }); } catch (x) { fin = x.message; break; }
            posees += r.posees;
            liste = [];
            etatTexte.textContent = `${posees} images ajoutées, ${r.restantes} notes à voir.`;
            if (r.limite) { fin = `${posees} images ajoutées. La part gratuite du jour est épuisée : la suite se fera toute seule demain pour les ${r.restantes} notes restantes.`; break; }
            if (!r.restantes) { fin = `Terminé : ${posees} images ajoutées.`; break; }
            if (r.occupe) await new Promise((ok) => setTimeout(ok, 5000));
          }
          if (!enCours) { try { await api('illustrer_arreter', {}, {}); } catch { /* sans gravité */ } fin = `Arrêté : ${posees} images ajoutées.`; }
          enCours = false;
          if (boite.isConnected) peindreBoite(fin);
        } }, 'Remplir les vignettes manquantes');
        const arreter = el('button', { classe: 'secondaire', type: 'button', hidden: true, onclick: () => { enCours = false; arreter.disabled = true; } }, 'Arrêter');
        boite.replaceChildren(titre, bilan,
          el('p', {}, "Mon fil cherche d'abord une image dans la page Notion. S'il n'y en a pas, l'IA en crée une d'après le titre. Ces images restent ici : vos pages Notion ne sont pas modifiées."),
          ...coches,
          el('label', { classe: 'case' }, suite, 'Faire de même pour mes prochaines notes'),
          etatTexte,
          el('div', { classe: 'choix' }, lancer, arreter,
            retirerTout(d),
            el('button', { classe: 'secondaire', type: 'button', onclick: async () => {
              if (!confirm("Déconnecter l'IA ? Les images déjà créées restent en place.")) return;
              enCours = false;
              try { await api('ia_deconnecter', {}, {}); liste = []; peindreBoite(); } catch (x) { avis(x.message); }
            } }, "Déconnecter l'IA")),
          el('p', { classe: 'discret' }, 'Le titre et le tag des notes concernées sont envoyés à Cloudflare pour créer les images.'));
      }
      peindreBoite();
      return boite;
    }

    return { ecran, lire, remplissage, quitter() { vue = null; }, effacer() { liste = []; infos = null; } };
  })();

  // --- YouTube ---------------------------------------------------------

  const videos = (() => {
    let chaine = '';
    let q = '';
    let courts = memoire.lire('monfil-shorts') === '1';
    let liste = [];
    let infos = null;
    let numero = 0;
    let hauteur = 0;
    let vue = null;
    let releve = false;

    addEventListener('scroll', () => { if (vue && location.hash === '#youtube') hauteur = scrollY; }, { passive: true });

    const image = (id) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

    function tuileVideo(v) {
      return el('article', { classe: 'tuile video' + (v.vu ? ' lu' : ''), teinte: v.couleur },
        el('a', { href: '#video/' + v.id },
          el('div', { classe: 'vignette' }, el('img', { src: image(v.id), alt: '', loading: 'lazy', decoding: 'async', referrerpolicy: 'no-referrer', onerror: (e) => e.target.remove() }), v.court ? el('span', { classe: 'court' }, 'Short') : null),
          el('div', { classe: 'corps' },
            el('span', { classe: 'etiquette' }, v.chaine),
            el('h2', {}, v.titre),
            el('p', { classe: 'pied' }, `${moment(v.publie)}${v.vu ? ' · Déjà vue' : ''}`))));
    }

    function peindreFiltresVideos() {
      const bouton = (id, nom, teinte) => el('button', { type: 'button', teinte, 'aria-pressed': String(chaine === id), onclick: () => { chaine = id; peindreFiltresVideos(); charger(true); } }, nom);
      vue.filtres.replaceChildren(bouton('', 'Toutes'), ...infos.chaines.map((c) => bouton(c.id, c.nom, c.couleur)));
    }

    function peindre(ajout = null) {
      if (!vue) return;
      peindreFiltresVideos();
      if (ajout) vue.grille.append(...ajout.map(tuileVideo));
      else vue.grille.replaceChildren(...liste.map(tuileVideo));
      const vide = !infos.chaines.length;
      vue.accueil.hidden = !vide;
      vue.filtres.hidden = vue.option.hidden = vide;
      vue.message.textContent = liste.length || vide ? '' : releve ? 'Relève de vos chaînes en cours…' : q ? 'Aucune vidéo ne correspond à cette recherche.' : 'Aucune vidéo ici pour le moment.';
      vue.message.hidden = !vue.message.textContent;
      vue.plus.hidden = !infos.suite;
      vue.date.textContent = releve ? 'Relève de vos chaînes…' : infos.derniere && !vide ? `Relevé à ${heure(infos.derniere)}` : '';
      vue.releve.disabled = releve;
    }

    async function charger(depuisLeDebut) {
      const n = ++numero;
      try {
        const d = await api('videos', { chaine, q, courts: courts ? 1 : '', debut: depuisLeDebut ? 0 : liste.length });
        if (n !== numero) return;
        infos = d;
        if (chaine && !d.chaines.some((c) => c.id === chaine)) { chaine = ''; charger(true); return; }
        const connues = new Set(depuisLeDebut ? [] : liste.map((x) => x.id));
        const recues = d.videos.filter((x) => !connues.has(x.id));
        liste = depuisLeDebut ? recues : liste.concat(recues);
        peindre(depuisLeDebut ? null : recues);
      } catch (x) { avis(x.message); }
    }

    async function relever(force) {
      if (releve) return;
      releve = true;
      peindre();
      try { await api('videos_relever', {}, { force: force ? 1 : 0 }); } catch (x) { avis(x.message); }
      releve = false;
      if (vue && (force || scrollY < 400)) await charger(true);
      else if (vue) { infos.derniere = Date.now() / 1000; vue.date.textContent = `Relevé à ${heure(infos.derniere)}`; vue.releve.disabled = false; }
      else liste = [];
    }

    async function ecran() {
      document.title = 'YouTube, Mon fil';
      let minuterie;
      const champ = el('input', { type: 'search', placeholder: 'Rechercher', enterkeyhint: 'search', oninput: () => { clearTimeout(minuterie); minuterie = setTimeout(() => { q = champ.value.trim(); charger(true); }, 300); } });
      champ.value = q;
      const date = el('p', { classe: 'discret' });
      const actualiser = el('button', { classe: 'carre', type: 'button', 'aria-label': 'Relever les chaînes', title: 'Actualiser', onclick: () => relever(true) }, icone('releve'));
      const coche = el('input', { type: 'checkbox', checked: courts, onchange: () => { courts = coche.checked; memoire.ecrire('monfil-shorts', courts ? '1' : '0'); charger(true); } });
      vue = {
        date, releve: actualiser,
        filtres: el('nav', { classe: 'filtres', 'aria-label': 'Chaînes' }),
        option: el('label', { classe: 'option' }, coche, 'Afficher aussi les Shorts'),
        grille: el('div', { classe: 'grille' }),
        accueil: el('div', { classe: 'connexion', hidden: true }, formulaireChaines(() => charger(true))),
        message: el('p', { classe: 'message', hidden: true }),
        plus: el('button', { classe: 'secondaire plus', type: 'button', hidden: true, onclick: async () => { vue.plus.disabled = true; await charger(false); if (vue) vue.plus.disabled = false; } }, 'Afficher plus de vidéos')
      };
      appli.replaceChildren(el('div', { classe: 'page' },
        el('header', { classe: 'entete' }, el('div', {}, el('h1', {}, 'YouTube'), date), rubriques('videos'),
          el('div', { classe: 'outils' },
            el('label', {}, el('span', { classe: 'cache' }, 'Rechercher dans les vidéos'), champ),
            actualiser,
            el('button', { classe: 'carre', type: 'button', 'aria-label': 'Changer de mode clair ou sombre', title: 'Clair ou sombre', onclick: basculerMode }, icone('lune')), boutonReglages())),
        vue.filtres, vue.option, el('main', {}, vue.accueil, vue.grille, vue.message), vue.plus));
      if (liste.length && infos) { peindre(); scrollTo(0, hauteur); } else { scrollTo(0, 0); await charger(true); }
      if (vue && infos?.perime && !releve) { infos.perime = false; relever(false); }
    }

    /** Page d'une vidéo. Le lecteur YouTube n'est chargé qu'après un appui sur la lecture. */
    async function lire(id) {
      vue = null;
      let v;
      try { v = await api('video', { id }); } catch (x) { avis(x.message); if (location.hash === '#video/' + id) location.replace('#youtube'); return; }
      if (location.hash !== '#video/' + id) return;
      document.title = v.titre;
      const adresse = v.court ? `https://www.youtube.com/shorts/${v.id}` : `https://www.youtube.com/watch?v=${v.id}`;
      const marquer = () => {
        const x = liste.find((y) => y.id === v.id);
        if (x) x.vu = 1;
        if (!v.vu) { v.vu = 1; api('video_vue', {}, { id: v.id }).catch(() => {}); }
      };
      const cadre = el('div', { classe: 'ecran' + (v.court ? ' haut' : '') },
        el('button', { type: 'button', 'aria-label': 'Lire la vidéo', onclick: () => {
          marquer();
          cadre.replaceChildren(el('iframe', { classe: 'lecteur', src: `https://www.youtube-nocookie.com/embed/${v.id}?autoplay=1&playsinline=1&rel=0&hl=fr`, title: v.titre, allow: 'autoplay; encrypted-media; fullscreen; picture-in-picture', allowfullscreen: '', referrerpolicy: 'strict-origin-when-cross-origin' }));
        } }, el('img', { src: image(v.id), alt: '', referrerpolicy: 'no-referrer', onerror: (e) => e.target.remove() }), el('span', { classe: 'lecture-bouton' }, icone('lecture'))));
      const texte = el('div', { classe: 'contenu' });
      texte.innerHTML = v.html; // texte protégé par le serveur (inc/videos.php)
      const partage = () => partager({ titre: v.titre, url: adresse, video: true });
      appli.replaceChildren(
        el('div', { classe: 'barre' }, el('div', {},
          el('button', { classe: 'principal retour', type: 'button', onclick: quitter }, icone('retour'), el('span', {}, 'Retour')),
          el('button', { classe: 'carre accentue', type: 'button', 'aria-label': 'Partager la vidéo', title: 'Partager', onclick: partage }, icone('partage')))),
        el('article', { classe: 'lecture', teinte: v.couleur },
          cadre,
          el('div', { classe: 'texte' },
            el('span', { classe: 'etiquette' }, v.chaine),
            el('h1', { classe: 'titre-video' }, v.titre),
            el('p', { classe: 'discret' }, `Publiée : ${moment(v.publie)}.`),
            el('div', { classe: 'suites' },
              el('a', { classe: 'site fort', href: adresse, target: '_blank', rel: 'noopener noreferrer', onclick: marquer }, 'Ouvrir dans YouTube'),
              el('button', { classe: 'site', type: 'button', onclick: partage }, icone('partage'), 'Partager')),
            v.html ? texte : null)));
      scrollTo(0, 0);
    }

    function formulaireChaines(fini) {
      const saisie = el('textarea', { rows: 4, required: true, autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', placeholder: '@NomDeLaChaine' });
      const f = formulaire('Suivre des chaînes YouTube', [
        el('p', {}, "Collez le nom (@…) ou l'adresse des chaînes, une par ligne."),
        el('label', {}, 'Chaînes', saisie)
      ], 'Ajouter', async () => {
        const d = await api('chaines_ajouter', {}, { chaines: saisie.value });
        liste = [];
        saisie.value = d.refusees.join('\n');
        fini(d.chaines);
        avis(d.message);
        if (d.refusees.length) throw new Error(`Introuvable : ${d.refusees.join(', ')}. Vérifiez le nom, ou collez l'adresse complète de la chaîne.`);
      });
      return f;
    }

    /** Encart des réglages : chaînes suivies, ajout et retrait. */
    function reglages() {
      const rangs = el('div', { classe: 'chaines' });
      const peindreChaines = (chaines) => {
        rangs.replaceChildren(...(chaines.length ? chaines.map((c) => el('div', { teinte: c.couleur }, el('span', {}, c.nom, c.muette ? el('small', {}, ' Ne répond plus depuis deux jours.') : null),
          el('button', { classe: 'croix', type: 'button', 'aria-label': `Ne plus suivre ${c.nom}`, onclick: async () => {
            if (!confirm(`Ne plus suivre « ${c.nom} » ? Votre abonnement YouTube ne change pas.`)) return;
            try { const d = await api('chaine_retirer', {}, { id: c.id }); liste = []; peindreChaines(d.chaines); } catch (x) { avis(x.message); }
          } }, icone('croix')))) : [el('p', { classe: 'discret' }, 'Aucune chaîne suivie pour le moment.')]));
      };
      api('chaines').then((d) => peindreChaines(d.chaines)).catch((x) => avis(x.message));
      const f = formulaireChaines(peindreChaines);
      f.querySelector('h2').after(rangs);
      f.querySelector('h2').textContent = 'Chaînes YouTube';
      return f;
    }

    return { ecran, lire, reglages, quitter() { vue = null; } };
  })();

  // --- Sport -----------------------------------------------------------

  const sport = (() => {
    const AUTRES = [['Rugby', 'rugby'], ['Tennis', 'tennis'], ['Basket', 'basket'], ['Handball', 'handball'], ['Volley', 'volleyball'], ['Hockey', 'hockey']];
    let filtre = '';
    let jour = null;       // minuit, heure locale
    let montre = 'matchs';
    let vue = null;
    let numero = 0;
    let releve = false;
    let minuterie;

    const minuit = (d = new Date()) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const decaler = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
    const s = (d) => Math.floor(d.getTime() / 1000);
    const nomJour = (d) => {
      const ecart = Math.round((d - minuit()) / 86400000);
      const date = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }).format(d);
      return ({ '-1': 'Hier, ', 0: "Aujourd'hui, ", 1: 'Demain, ' }[ecart] || '') + date;
    };
    const ecusson = (e) => (e.ecusson ? el('img', { src: e.ecusson, alt: '', width: 28, height: 28, loading: 'lazy', referrerpolicy: 'no-referrer', onerror: (x) => x.target.remove() }) : null);

    function ligneMatch(m, equipes) {
      const joue = m.butsDom !== null && !['SCHEDULED', 'TIMED', 'POSTPONED', 'CANCELLED'].includes(m.statut);
      const enCours = ['IN_PLAY', 'PAUSED'].includes(m.statut);
      const note = { IN_PLAY: 'En cours', PAUSED: 'Mi-temps', POSTPONED: 'Reporté', CANCELLED: 'Annulé', SUSPENDED: 'Interrompu', AWARDED: 'Sur tapis vert', FINISHED: m.tirs ? `Tirs au but ${m.tirs}` : m.prolongation ? 'Après prolongation' : 'Terminé' }[m.statut] || '';
      const cote = (e, buts, autres, classe) => el('span', { classe: classe + (equipes.includes(e.id) ? ' suivie' : '') + (joue && !enCours && buts > autres ? ' gagne' : '') }, ecusson(e), el('span', {}, e.nom));
      return el('li', { classe: 'match' + (enCours ? ' direct' : '') },
        cote(m.dom, m.butsDom, m.butsExt, 'domicile'),
        el('span', { classe: 'score' }, el('strong', {}, joue ? `${m.butsDom} - ${m.butsExt}` : heure(m.moment)), note ? el('small', {}, note) : null),
        cote(m.ext, m.butsExt, m.butsDom, 'exterieur'));
    }

    function peindreMatchs(d) {
      const groupes = [];
      const suivis = filtre ? [] : d.matchs.filter((m) => d.equipes.includes(m.dom.id) || d.equipes.includes(m.ext.id));
      if (suivis.length) groupes.push(['Mes équipes', '#53636F', suivis]);
      for (const c of d.competitions) {
        const l = d.matchs.filter((m) => m.comp === c.id && !suivis.includes(m));
        if (l.length) groupes.push([c.nom, c.couleur, l]);
      }
      const aller = (t) => () => { jour = minuit(new Date(t * 1000)); charger(); };
      const fleche = (t, nom, retourne) => el('button', { classe: 'carre' + (retourne ? '' : ' tourne'), type: 'button', disabled: !t, 'aria-label': nom, title: nom, onclick: aller(t) }, icone('retour'));
      const aujourdhui = Math.abs(jour - minuit()) < 3600000;
      vue.corps.replaceChildren(
        el('div', { classe: 'jours' }, fleche(d.avant, 'Matchs précédents', true), el('h2', {}, nomJour(jour)), fleche(d.apres, 'Matchs suivants', false),
          aujourdhui ? null : el('button', { classe: 'secondaire', type: 'button', onclick: () => { jour = minuit(); charger(); } }, "Aujourd'hui")),
        ...groupes.map(([nom, couleur, l]) => el('section', { classe: 'competition', teinte: couleur }, el('h3', { classe: 'etiquette' }, nom), el('ul', {}, l.map((m) => ligneMatch(m, d.equipes))))),
        groupes.length ? '' : el('div', { classe: 'message' },
          el('p', {}, filtre === 'favoris' && !d.equipes.length ? "Aucune équipe suivie. Choisissez une compétition, puis « Classement », et appuyez sur l'étoile de vos équipes." : 'Aucun match ce jour-là.'),
          d.apres ? el('button', { classe: 'secondaire', type: 'button', onclick: aller(d.apres) }, `Prochains matchs : ${nomJour(minuit(new Date(d.apres * 1000)))}`) : null));
    }

    async function peindreClassement() {
      const n = ++numero;
      vue.corps.replaceChildren(el('p', { classe: 'message' }, 'Chargement du classement…'));
      let d;
      try { d = await api('classement', { comp: filtre }); } catch (x) { if (vue && n === numero) vue.corps.replaceChildren(el('p', { classe: 'message' }, x.message)); return; }
      if (!vue || n !== numero) return;
      const suivies = new Set(d.equipes);
      const etoile = (e) => {
        const b = el('button', { classe: 'etoile', type: 'button', 'aria-label': `Suivre ${e.nom}`, 'aria-pressed': String(suivies.has(e.id)), onclick: async () => {
          const valeur = !suivies.has(e.id);
          b.disabled = true;
          try {
            await api('equipe_suivre', {}, { id: e.id, nom: e.nom, valeur: valeur ? 1 : 0 });
            if (valeur) suivies.add(e.id); else suivies.delete(e.id);
            b.setAttribute('aria-pressed', String(valeur));
            b.closest('tr').classList.toggle('suivie', valeur);
            avis(valeur ? `${e.nom} : équipe suivie.` : `${e.nom} n'est plus suivie.`);
          } catch (x) { avis(x.message); }
          b.disabled = false;
        } }, icone('etoile'));
        return b;
      };
      const th = (t, titre, classe) => el('th', { scope: 'col', title: titre, classe }, t);
      vue.corps.replaceChildren(
        ...d.tables.map((t) => el('section', { classe: 'competition' }, t.groupe ? el('h3', {}, t.groupe) : null,
          el('table', { classe: 'classement' },
            el('thead', {}, el('tr', {}, th('', 'Rang'), th('Équipe'), th('Pts', 'Points'), th('J', 'Matchs joués'), th('G', 'Gagnés', 'large'), th('N', 'Nuls', 'large'), th('P', 'Perdus', 'large'), th('Diff', 'Différence de buts'), th('', 'Suivre'))),
            el('tbody', {}, t.lignes.map((l) => el('tr', { classe: suivies.has(l.equipe.id) ? 'suivie' : '' }, el('td', {}, String(l.rang)), el('td', {}, el('span', {}, ecusson(l.equipe), l.equipe.nom)), el('td', {}, el('strong', {}, String(l.points))), el('td', {}, String(l.joues)), el('td', { classe: 'large' }, String(l.g)), el('td', { classe: 'large' }, String(l.n)), el('td', { classe: 'large' }, String(l.p)), el('td', {}, (l.diff > 0 ? '+' : '') + l.diff), el('td', {}, etoile(l.equipe))))))))
      );
      if (!d.tables.length) vue.corps.replaceChildren(el('p', { classe: 'message' }, 'Pas de classement pour cette compétition en ce moment.'));
    }

    function peindreEnTete(d) {
      const bouton = (id, nom, teinte) => el('button', { type: 'button', teinte, 'aria-pressed': String(filtre === id), onclick: () => { filtre = id; if (!id || id === 'favoris') montre = 'matchs'; charger(); } }, nom);
      vue.filtres.replaceChildren(bouton('', 'Tout'), bouton('favoris', 'Mes équipes'), ...d.competitions.map((c) => bouton(c.id, c.nom, c.couleur)));
      const vuePossible = filtre && filtre !== 'favoris';
      const onglet = (id, nom) => el('button', { type: 'button', 'aria-pressed': String(montre === id), onclick: () => { montre = id; charger(); } }, nom);
      vue.onglets.replaceChildren(...(vuePossible ? [onglet('matchs', 'Matchs'), onglet('classement', 'Classement')] : []));
      vue.onglets.hidden = !vuePossible;
      vue.date.textContent = releve ? 'Relève des scores…' : d.derniere ? `Relevé à ${heure(d.derniere)}` : '';
      vue.releve.disabled = releve;
    }

    async function charger(silencieux = false) {
      const n = ++numero;
      try {
        const d = await api('matchs', { filtre, debut: s(jour), fin: s(decaler(jour, 1)) });
        if (!vue || n !== numero) return null;
        if (!d.connecte) { ecranConnexion(); return null; }
        peindreEnTete(d);
        if (montre === 'classement') { if (!silencieux) await peindreClassement(); } else peindreMatchs(d);
        return d;
      } catch (x) { if (!silencieux) avis(x.message); return null; }
    }

    async function relever(force) {
      if (releve || !vue) return;
      releve = true;
      vue.releve.disabled = true;
      vue.date.textContent = 'Relève des scores…';
      try { await api('scores_relever', {}, { force: force ? 1 : 0 }); } catch (x) { if (force) avis(x.message); }
      releve = false;
      if (vue) await charger(!force);
    }

    function entete(outils) {
      const date = el('p', { classe: 'discret' });
      return [date, el('header', { classe: 'entete' }, el('div', {}, el('h1', {}, 'Sport'), date), rubriques('sport'), el('div', { classe: 'outils serres' }, outils, boutonReglages()))];
    }

    const ailleurs = () => el('section', { classe: 'ailleurs' }, el('h2', {}, 'Autres sports et direct'),
      el('p', { classe: 'discret' }, "Ces boutons ouvrent Flashscore."),
      el('div', { classe: 'choix' }, [['Football en direct', ''], ...AUTRES].map(([nom, x]) => el('a', { classe: 'secondaire', href: `https://www.flashscore.fr/${x ? x + '/' : ''}`, target: '_blank', rel: 'noopener noreferrer' }, nom))));

    async function ecran() {
      document.title = 'Sport, Mon fil';
      jour ??= minuit();
      const actualiser = el('button', { classe: 'carre', type: 'button', 'aria-label': 'Relever les scores', title: 'Actualiser', onclick: () => relever(true) }, icone('releve'));
      const [date, haut] = entete([actualiser, el('button', { classe: 'carre', type: 'button', 'aria-label': 'Changer de mode clair ou sombre', title: 'Clair ou sombre', onclick: basculerMode }, icone('lune'))]);
      vue = { date, releve: actualiser, filtres: el('nav', { classe: 'filtres', 'aria-label': 'Compétitions' }), onglets: el('div', { classe: 'onglets', hidden: true }), corps: el('div', { classe: 'sport' }) };
      appli.replaceChildren(el('div', { classe: 'page' }, haut, vue.filtres, el('main', { classe: 'colonne' }, vue.onglets, vue.corps, ailleurs(), el('p', { classe: 'discret' }, 'Scores en différé, fournis par ', el('a', { href: 'https://www.football-data.org', target: '_blank', rel: 'noopener noreferrer' }, 'football-data.org'), '.'))));
      scrollTo(0, 0);
      const d = await charger();
      if (d?.perime) relever(false);
      clearInterval(minuterie);
      minuterie = setInterval(() => { if (vue && !document.hidden && montre === 'matchs' && jour >= decaler(minuit(), -1)) relever(false); }, 150000);
    }

    function ecranConnexion() {
      vue = null;
      const [, haut] = entete([]);
      const f = formulaire('Résultats de football', [
        el('ol', { classe: 'etapes' },
          el('li', {}, 'Ouvrez ', el('a', { href: 'https://www.football-data.org/client/register', target: '_blank', rel: 'noopener noreferrer' }, "la page d'inscription de football-data.org"), " et choisissez l'offre gratuite."),
          el('li', {}, 'Vous recevez votre clé par e-mail.'),
          el('li', {}, 'Collez-la ici.')),
        el('label', {}, 'Clé football-data.org', el('input', { type: 'password', name: 'cle', required: true, autocomplete: 'off', spellcheck: 'false' })),
        el('p', { classe: 'discret' }, "Cette clé reste sur votre hébergement, dans le dossier « data ».")
      ], 'Connecter', async (form) => {
        await api('football_connecter', {}, { cle: form.cle.value });
        etat = await api('etat');
        await ecran();
      });
      appli.replaceChildren(el('div', { classe: 'page' }, haut, el('main', { classe: 'connexion' }, f, ailleurs())));
    }

    return { ecran, quitter() { vue = null; clearInterval(minuterie); } };
  })();

  // --- Météo -----------------------------------------------------------

  const meteo = (() => {
    const COUCHES = [['radar', 'Radar'], ['rain', 'Pluie'], ['wind', 'Vent'], ['temp', 'Température'], ['clouds', 'Nuages']];
    const NUAGE = 'M14 36h21a8 8 0 0 0 .8-16A11 11 0 0 0 15 22.500 6.800 6.800 0 0 0 14 36z';
    const HAUT = 'M14 30h21a7.500 7.500 0 0 0 .8-15A11 11 0 0 0 15 17.500 6.300 6.300 0 0 0 14 30z';
    const DESSINS = {
      soleil: 'M24 15a9 9 0 1 0 0 18a9 9 0 1 0 0-18M24 5v4M24 39v4M5 24h4M39 24h4M10.500 10.500l3 3M34.500 34.500l3 3M37.500 10.500l-3 3M13.500 34.500l-3 3',
      lune: 'M38 28.500A15.500 15.500 0 1 1 19.500 10a12.500 12.500 0 0 0 18.500 18.500z',
      eclaircies: 'M15 38h20a7.500 7.500 0 0 0 .8-15A10.500 10.500 0 0 0 16 25.500 6.400 6.400 0 0 0 15 38zM11 21a7 7 0 0 1 11.500-7.500M17 4v3M5 9l2.200 2.200M2.500 19h3M27 9l-2 2',
      nuage: NUAGE,
      brouillard: 'M14 26h21a7 7 0 0 0 .8-14A11 11 0 0 0 15 14.500 6 6 0 0 0 14 26zM9 33h30M13 40h22',
      pluie: HAUT + 'M16 36l-2 6M25 36l-2 6M34 36l-2 6',
      neige: HAUT + 'M15 37v.1M24 40v.1M33 37v.1M19.500 43v.1M28.500 43v.1',
      orage: HAUT + 'M26 32l-6 7h7l-4 6'
    };
    const temps = (code, jour = 1) => {
      if (code === 0) return [jour ? 'Ensoleillé' : 'Ciel dégagé', jour ? 'soleil' : 'lune'];
      if (code <= 2) return ['Éclaircies', jour ? 'eclaircies' : 'nuage'];
      if (code === 3) return ['Couvert', 'nuage'];
      if (code <= 48) return ['Brouillard', 'brouillard'];
      if (code <= 57) return ['Bruine', 'pluie'];
      if (code <= 67) return [code >= 66 ? 'Pluie verglaçante' : code === 61 ? 'Pluie faible' : code === 65 ? 'Forte pluie' : 'Pluie', 'pluie'];
      if (code <= 77) return ['Neige', 'neige'];
      if (code <= 82) return ['Averses', 'pluie'];
      if (code <= 86) return ['Averses de neige', 'neige'];
      return ['Orage', 'orage'];
    };
    let couche = COUCHES.some(([id]) => id === memoire.lire('monfil-couche')) ? memoire.lire('monfil-couche') : 'radar';
    let vue = null;
    let dernier = null;
    let minuterie;

    function dessin(nom, taille) {
      const x = document.createElementNS(NS, 'svg');
      for (const [k, v] of Object.entries({ width: taille, height: taille, viewBox: '0 0 48 48', fill: 'none', stroke: 'currentColor', 'stroke-width': taille > 50 ? 2.4 : 3, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' })) x.setAttribute(k, v);
      const p = document.createElementNS(NS, 'path');
      p.setAttribute('d', DESSINS[nom]);
      x.append(p);
      return x;
    }

    function adresseCarte(lieu) {
      const p = new URLSearchParams({ type: 'map', location: 'coordinates', metricRain: 'mm', metricTemp: '°C', metricWind: 'km/h', zoom: matchMedia('(max-width: 700px)').matches ? 8 : 9, overlay: couche, product: couche === 'radar' ? 'radar' : 'ecmwf', level: 'surface', lat: lieu.lat, lon: lieu.lon, detailLat: lieu.lat, detailLon: lieu.lon, marker: 'true', message: 'true', calendar: 'now' });
      return 'https://embed.windy.com/embed2.html?' + p;
    }

    function peindreCarte(lieu) {
      const boutons = el('div', { classe: 'filtres', role: 'group', 'aria-label': 'Affichage de la carte' });
      const cadre = el('div', { classe: 'carte-windy' });
      const montrer = () => {
        boutons.replaceChildren(...COUCHES.map(([id, nom]) => el('button', { type: 'button', 'aria-pressed': String(id === couche), onclick: () => { if (id === couche) return; couche = id; memoire.ecrire('monfil-couche', id); montrer(); } }, nom)));
        cadre.replaceChildren(el('iframe', { src: adresseCarte(lieu), title: 'Carte météo Windy', referrerpolicy: 'strict-origin-when-cross-origin', allowfullscreen: '' }), voile, fin);
      };
      // Un voile laisse défiler la page au-dessus de la carte ; on le lève pour déplacer la carte.
      const libre = (oui) => { voile.hidden = oui; fin.hidden = !oui; };
      const voile = el('button', { classe: 'voile', type: 'button', onclick: () => { libre(true); fin.focus({ preventScroll: true }); } }, el('span', {}, 'Toucher pour déplacer la carte'));
      const fin = el('button', { classe: 'fin-carte', type: 'button', hidden: true, onclick: () => libre(false) }, 'Terminer');
      const dehors = (e) => {
        if (!cadre.isConnected) document.removeEventListener('pointerdown', dehors);
        else if (!cadre.contains(e.target)) libre(false);
      };
      document.addEventListener('pointerdown', dehors);
      const oeil = new IntersectionObserver(([x]) => { if (x.intersectionRatio >= 0.25) return; libre(false); if (!cadre.isConnected) oeil.disconnect(); }, { threshold: 0.25 });
      montrer();
      oeil.observe(cadre);
      return [boutons, cadre];
    }

    function peindrePrevisions(d) {
      const a = d.actuel;
      const [nom, image] = temps(a.code, a.jour);
      const jour = (x) => { const [y, m, j] = x.split('-').map(Number); return new Intl.DateTimeFormat('fr-FR', { weekday: 'long' }).format(new Date(y, m - 1, j)); };
      const duree = (s) => s?.duree ? `${Math.floor(s.duree / 3600)} h ${String(Math.floor(s.duree % 3600 / 60)).padStart(2, '0')}` : '–';
      // Écart de durée du jour avec la veille : en minutes, ou en secondes sous la minute.
      const ecart = (s) => {
        if (!s?.duree) return '–';
        const n = Math.abs(s.ecart);
        return `${s.ecart < 0 ? '−' : '+'}${n < 60 ? `${n} s` : `${Math.floor(n / 60)} min${n % 60 ? ` ${n % 60} s` : ''}`}`;
      };
      const info = (t, v) => el('div', {}, el('span', {}, t), el('strong', {}, v));
      vue.date.textContent = `${d.lieu.nom}, relevé à ${heure(d.le)}`;
      vue.previsions.replaceChildren(
        el('div', { classe: 'maintenant' }, el('div', { classe: 'temperature' }, dessin(image, 84), el('div', {}, el('p', { classe: 'degres' }, `${a.temperature}°`), el('p', {}, el('strong', {}, `${nom}, ressenti ${a.ressenti}°`)))), (vue.avis = el('div', { classe: 'vigilance' }))),
        el('div', { classe: 'mesures' }, info('Vent', `${a.direction} ${a.vent}\u00a0km/h`), info('Humidité', `${a.humidite} %`), info('Durée du jour', duree(d.soleil)), info('Lever', d.soleil ? heure(d.soleil.lever) : '–'), info('Coucher', d.soleil ? heure(d.soleil.coucher) : '–'), info('Depuis hier', ecart(d.soleil))),
        el('h2', {}, 'Les 5 prochains jours'),
        el('ul', { classe: 'jours-meteo' }, d.jours.map((j, i) => {
          const [t, im] = temps(j.code);
          return el('li', {}, el('strong', {}, i ? jour(j.date) : "Aujourd'hui"), dessin(im, 38),
            el('span', {}, t, el('small', {}, j.pluie === null ? `Pluie ${String(j.mm).replace('.', ',')}\u00a0mm` : `Pluie ${j.pluie}\u00a0%`), el('small', {}, `Rafales ${j.rafales}\u00a0km/h`)),
            el('span', { classe: 'extremes' }, el('span', { title: 'Minimum' }, `${j.min}°`), ' ', el('strong', { title: 'Maximum' }, `${j.max}°`)));
        })));
    }

    const COULEURS = ['verte', 'jaune', 'orange', 'rouge'];
    // Pictogrammes des phénomènes : [traits, surfaces pleines], dans un carré de 32.
    const SIGNES = {
      wind: ['M5 4v25M5 6l23 3.800v4.400L5 18z', 'M10.500 6.900l5.500.9v8.300l-5.500 1zM21.500 8.700l6.500 1.100v4.400l-6.500 1.100z'],
      'rain-flood': ['M9.500 15.500h13a4.700 4.700 0 0 0 .5-9.400A7.200 7.200 0 0 0 9.300 7.700a4 4 0 0 0 .2 7.800zM10 18.500l-1.200 3.500M16.500 18.500l-1.200 3.500M23 18.500l-1.200 3.500M3 27.500c2.200-2 4.300-2 6.500 0s4.300 2 6.500 0 4.300-2 6.500 0 4.300 2 6.500 0', ''],
      rain: ['M9 18h14a5.200 5.200 0 0 0 .5-10.400A8 8 0 0 0 8.300 9.400 4.300 4.300 0 0 0 9 18zM10 22l-2 6M17 22l-2 6M24 22l-2 6', ''],
      flooding: ['M4 15L16 4.500 28 15M8 12v7.500M24 12v7.500M13.500 19v-5h5v5M3 22.500c2.200-2 4.300-2 6.500 0s4.300 2 6.500 0 4.300-2 6.500 0 4.300 2 6.500 0M3 28c2.200-2 4.300-2 6.500 0s4.300 2 6.500 0 4.300-2 6.500 0 4.300 2 6.500 0', ''],
      thunderstorm: ['M10.500 18.500H9a5 5 0 0 1-.7-9.900A8.500 8.500 0 0 1 24.500 7.500a5.600 5.600 0 0 1-1 11', 'M18 12l-7.500 10h5L13 30l9-11.500h-5.300z'],
      'snow-ice': ['M16 3v26M4.700 9.500l22.600 13M27.300 9.500l-22.600 13M12.500 4.500L16 8l3.500-3.500M12.500 27.500L16 24l3.500 3.500M4.300 14l4.800-1.300L7.800 8M27.700 18l-4.800 1.300 1.300 4.700M4.300 18l4.800 1.300L7.800 24M27.700 14l-4.800-1.300L24.200 8', ''],
      'low-temperature': ['M8 19V7a3.500 3.500 0 0 1 7 0v12a6 6 0 1 1-7 0zM24 5v12M18.800 8l10.400 6M29.200 8l-10.400 6', 'M10.500 20v-3.500h2V20a4 4 0 1 1-2 0z'],
      'high-temperature': ['M8 19V7a3.500 3.500 0 0 1 7 0v12a6 6 0 1 1-7 0zM20 10.500a4 4 0 1 1 1 6M23.500 3v1.500M30 11.500h1M28.200 6.300l1-1M28.200 17l1 1M23.500 19v1.500', 'M10.500 20V8.500h2V20a4 4 0 1 1-2 0z'],
      avalanches: ['M2.500 28L13 6l5 8M29 28H2.500M9 14.500l3 2 3-2.500', 'M19.500 13.500a2.200 2.200 0 1 1 0 4.400a2.200 2.200 0 1 1 0-4.400zM24.500 18a2.700 2.700 0 1 1 0 5.400a2.700 2.700 0 1 1 0-5.400zM17.500 20a2.500 2.500 0 1 1 0 5a2.500 2.500 0 1 1 0-5z'],
      coastalevent: ['M3 22C5 11 12 5 19.500 6.500c5 1 7 6 4 8.500-2.300 1.800-5 .2-4.500-2.300-5 1.300-5.500 7.800 1 9.300H29M3 28c2.200-2 4.300-2 6.500 0s4.300 2 6.500 0 4.300-2 6.500 0 4.300 2 6.500 0', ''],
      fog: ['M6 8h20M3 14h17M24 14h5M6 20h20M3 26h6M13 26h16', ''],
      'forest-fire': ['M16 29c-6 0-9.500-4-9.500-9 0-6 5.500-8.500 6.500-17 5.500 3 7 7 6.500 11 1.500-.7 2.300-2 2.500-3.500 2.500 3 3.500 6 3.500 9.500 0 5-3.500 9-9.500 9z', 'M16 29c-3 0-4.700-2-4.700-4.500 0-3 3-4 4.200-7.500 3 2 5.200 4.700 5.200 7.500S19 29 16 29z'],
      aucune: ['M7 17l6 6.500L25 9.500', ''],
      autre: ['M16 4L2.500 28h27zM16 12.500v8M16 24.300v.1', '']
    };

    function signe(type, taille = 28) {
      const x = document.createElementNS(NS, 'svg');
      for (const [k, v] of Object.entries({ width: taille, height: taille, viewBox: '0 0 32 32', 'aria-hidden': 'true' })) x.setAttribute(k, v);
      const [traits, pleins] = SIGNES[type] || SIGNES.autre;
      const p = document.createElementNS(NS, 'path');
      for (const [k, v] of Object.entries({ d: traits, fill: 'none', stroke: 'currentColor', 'stroke-width': 2.2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })) p.setAttribute(k, v);
      x.append(p);
      if (pleins) { const q = document.createElementNS(NS, 'path'); q.setAttribute('d', pleins); q.setAttribute('fill', 'currentColor'); x.append(q); }
      return x;
    }

    /** « 18 h 00 », « minuit », « demain 6 h 00 »… */
    function quand(s) {
      const d = new Date(s * 1000);
      const jour = (n) => { const x = new Date(); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() + n); return x; };
      if (+d === +jour(1)) return 'minuit';
      if (+d === +jour(2)) return 'demain minuit';
      if (d >= jour(0) && d < jour(1)) return heure(s);
      if (d >= jour(1) && d < jour(2)) return `demain ${heure(s)}`;
      return new Intl.DateTimeFormat('fr-FR', { weekday: 'long', hour: 'numeric', minute: '2-digit' }).format(d);
    }

    function ouvrirAlertes(v) {
      dialogue(`Vigilance, ${v.departement}`, [
        el('ul', { classe: 'alertes' }, v.avis.map((a) => el('li', {}, el('span', { classe: `signe ${COULEURS[a.niveau]}` }, signe(a.type, 32)),
          el('div', {}, el('strong', {}, `${a.nom}, vigilance ${COULEURS[a.niveau]}`), el('small', {}, a.debut * 1000 > Date.now() ? `À partir de ${quand(a.debut)}, jusqu'à ${quand(a.fin)}` : `En cours, jusqu'à ${quand(a.fin)}`), el('small', {}, `Bulletin : ${quand(a.emis)}`))))),
        el('a', { classe: 'site', href: 'https://vigilance.meteofrance.fr', target: '_blank', rel: 'noopener noreferrer' }, 'Consignes sur Météo-France')]);
    }

    function peindreVigilance(v) {
      if (!v.connue || !v.avis.length) {
        vue.avis.replaceChildren(el('a', { classe: 'discret', href: 'https://vigilance.meteofrance.fr', target: '_blank', rel: 'noopener noreferrer' }, ...(v.connue ? [el('span', { classe: 'signe petit-signe verte' }, signe('aucune', 24)), 'Aucune vigilance en cours'] : ['Vigilance indisponible, voir Météo-France'])));
        return;
      }
      vue.avis.replaceChildren(...v.avis.map((a) => {
        const plusTard = a.debut * 1000 > Date.now();
        const texte = plusTard ? `${a.nom}, dès ${quand(a.debut)}` : a.nom;
        return el('button', { type: 'button', classe: `pastille-alerte ${COULEURS[a.niveau]}${plusTard ? ' avenir' : ''}`, 'aria-label': `Vigilance ${COULEURS[a.niveau]} : ${texte}. Voir le détail`, onclick: () => ouvrirAlertes(v) }, signe(a.type), texte);
      }));
    }

    function ouvrirWebcam(w) {
      const f = dialogue(w.titre, [
        w.lecteur ? el('div', { classe: 'ecran' }, el('iframe', { src: w.lecteur, title: w.titre, allowfullscreen: '', referrerpolicy: 'strict-origin-when-cross-origin' })) : el('img', { classe: 'webcam-image', src: w.image, alt: '' }),
        el('p', { classe: 'discret' }, 'Images des dernières 24 heures.'),
        el('a', { classe: 'site', href: w.page, target: '_blank', rel: 'noopener noreferrer' }, 'Ouvrir sur Windy')]);
      f.classList.add('tres-large');
    }

    function dialogue(titre, contenu) {
      const d = el('dialog', { classe: 'partage large', 'aria-label': titre, onclose: () => d.remove() },
        el('div', {}, el('div', { classe: 'partage-haut' }, el('h2', {}, titre), el('button', { classe: 'croix', type: 'button', 'aria-label': 'Fermer', onclick: () => d.close() }, icone('croix'))), contenu));
      document.body.append(d);
      d.showModal();
      return d;
    }

    async function choisirWebcams() {
      let d;
      try { d = await api('webcams_proches'); } catch (x) { avis(x.message); return; }
      const coches = d.webcams.map((w) => el('label', { classe: 'case' }, el('input', { type: 'checkbox', value: String(w.id), checked: d.choix.includes(w.id) }), w.image ? el('img', { src: w.image, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' }) : null, el('span', {}, w.titre, el('small', {}, `${w.distance} km`))));
      const erreur = el('p', { classe: 'alerte', role: 'alert', hidden: true });
      const f = dialogue('Choisir mes webcams', el('form', { onsubmit: async (e) => {
        e.preventDefault();
        try {
          await api('webcams_choisir', {}, { ids: coches.map((c) => c.firstChild).filter((c) => c.checked).map((c) => c.value) });
          f.close();
          peindreWebcams();
        } catch (x) { erreur.textContent = x.message; erreur.hidden = false; }
      } }, el('div', { classe: 'choix-webcams' }, coches.length ? coches : el('p', {}, 'Aucune webcam trouvée à moins de 60 km.')), erreur, el('button', { classe: 'principal' }, 'Enregistrer')));
    }

    async function peindreWebcams() {
      const v = vue;
      let d;
      const titre = (bouton) => el('div', { classe: 'titre-webcams' }, el('h2', {}, 'Webcams autour de chez vous'), bouton);
      try { d = await api('webcams'); } catch (x) { if (vue === v) v.webcams.replaceChildren(titre(null), el('p', { classe: 'discret' }, x.message)); return; }
      if (vue !== v) return;
      if (!d.connecte) {
        const f = formulaire('Webcams autour de chez vous', [
          el('p', {}, 'Windy demande une clé gratuite pour afficher ses webcams.'),
          el('ol', { classe: 'etapes' },
            el('li', {}, 'Ouvrez ', el('a', { href: 'https://api.windy.com/keys', target: '_blank', rel: 'noopener noreferrer' }, 'la page des clés de Windy'), ' et connectez-vous.'),
            el('li', {}, 'Créez une clé pour le service « Webcams API ».'),
            el('li', {}, 'Collez-la ici. Une clé neuve peut mettre quelques minutes à fonctionner.')),
          el('label', {}, 'Clé Windy', el('input', { type: 'password', name: 'cle', required: true, autocomplete: 'off', spellcheck: 'false' }))
        ], 'Connecter', async (form) => { await api('webcams_connecter', {}, { cle: form.cle.value }); etat = await api('etat'); peindreWebcams(); });
        v.webcams.replaceChildren(f);
        return;
      }
      v.webcams.replaceChildren(
        titre(el('button', { classe: 'secondaire', type: 'button', onclick: choisirWebcams }, 'Choisir mes webcams')),
        d.webcams.length ? el('div', { classe: 'grille-webcams' }, d.webcams.map((w) => el('a', { classe: 'webcam', href: w.page, target: '_blank', rel: 'noopener noreferrer', onclick: (e) => { if (e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); ouvrirWebcam(w); } },
          el('span', { classe: 'vue-webcam' }, w.image ? el('img', { src: w.image, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer', onerror: (e) => e.target.remove() }) : null),
          el('strong', {}, w.titre), el('small', {}, [`${w.distance} km`, w.le ? moment(w.le) : ''].filter(Boolean).join(', '))))) : el('p', { classe: 'discret' }, 'Aucune webcam choisie.'),
        el('p', { classe: 'discret' }, el('a', { href: 'https://www.windy.com/webcams', target: '_blank', rel: 'noopener noreferrer' }, 'Webcams fournies par Windy.com'), ', ', el('a', { href: 'https://www.windy.com/webcams/add', target: '_blank', rel: 'noopener noreferrer' }, 'ajouter une webcam')));
    }

    async function rafraichir(force) {
      const v = vue;
      if (!v) return;
      if (v.releve) v.releve.disabled = true;
      try {
        const d = await api('meteo', force ? { force: 1 } : {});
        if (vue !== v) return;
        if (!d.lieu) { ecranLieu(); return; }
        if (!v.lieu) { v.lieu = d.lieu; v.carte.replaceChildren(...peindreCarte(d.lieu)); }
        dernier = Date.now();
        peindrePrevisions(d);
        if (v.alerte) peindreVigilance(v.alerte);
        api('vigilance').catch(() => ({ connue: false })).then((x) => { if (vue === v) { v.alerte = x; peindreVigilance(x); } });
      } catch (x) { if (vue === v && !v.lieu) v.previsions.replaceChildren(el('p', { classe: 'message' }, x.message)); else if (force) avis(x.message); }
      if (vue !== v) return;
      v.releve.disabled = false;
      if (v.lieu) await peindreWebcams();
    }

    function entete(outils) {
      const date = el('p', { classe: 'discret' });
      return [date, el('header', { classe: 'entete' }, el('div', {}, el('h1', {}, 'Météo'), date), rubriques('meteo'), el('div', { classe: 'outils serres' }, outils, boutonReglages()))];
    }
    const boutonMode = () => el('button', { classe: 'carre', type: 'button', 'aria-label': 'Changer de mode clair ou sombre', title: 'Clair ou sombre', onclick: basculerMode }, icone('lune'));

    async function ecran() {
      document.title = 'Météo, Mon fil';
      const releve = el('button', { classe: 'carre', type: 'button', 'aria-label': 'Actualiser la météo', title: 'Actualiser', onclick: () => rafraichir(true) }, icone('releve'));
      const [date, haut] = entete([releve, el('button', { classe: 'secondaire', type: 'button', title: 'Changer de commune', 'aria-label': 'Changer de commune', onclick: () => ecranLieu(true) }, 'Commune'), boutonMode()]);
      vue = { date, releve, carte: el('section', { classe: 'carte-meteo', 'aria-label': 'Carte' }), previsions: el('section', { classe: 'previsions', 'aria-label': 'Prévisions' }, el('p', { classe: 'message' }, 'Chargement…')), webcams: el('section', { classe: 'webcams', 'aria-label': 'Webcams' }) };
      appli.replaceChildren(el('div', { classe: 'page' }, haut, el('main', { classe: 'meteo' }, el('div', { classe: 'meteo-haut' }, vue.carte, vue.previsions), vue.webcams,
        el('p', { classe: 'discret' }, 'Prévisions : ', el('a', { href: 'https://open-meteo.com/', target: '_blank', rel: 'noopener noreferrer' }, 'Open-Meteo.com'), '. Vigilance : ', el('a', { href: 'https://vigilance.meteofrance.fr', target: '_blank', rel: 'noopener noreferrer' }, 'Météo-France'), ', relayée par ', el('a', { href: 'https://meteoalarm.org', target: '_blank', rel: 'noopener noreferrer' }, 'MeteoAlarm'), ' avec un décalage possible. Carte : ', el('a', { href: 'https://www.windy.com', target: '_blank', rel: 'noopener noreferrer' }, 'Windy.com'), '.'))));
      scrollTo(0, 0);
      await rafraichir(false);
      clearInterval(minuterie);
      // Prévisions et images sont renouvelées toutes les 8 minutes, avant l'expiration des images.
      minuterie = setInterval(() => { if (vue && !document.hidden && Date.now() - dernier > 470000 && !document.querySelector('dialog[open]')) rafraichir(false); }, 60000);
    }

    function ecranLieu(retour = false) {
      vue = null;
      const [, haut] = entete([boutonMode()]);
      const resultats = el('div', { classe: 'lieux' });
      const champ = el('input', { type: 'search', name: 'q', required: true, minlength: 2, placeholder: 'Nom ou code postal' });
      const f = formulaire('Votre commune', [el('p', {}, 'Elle sert à centrer la carte et à afficher vos prévisions.'), el('label', {}, 'Commune', champ)], 'Rechercher', async () => {
        const d = await api('meteo_lieux', { q: champ.value });
        resultats.replaceChildren(...(d.lieux.length ? d.lieux.map((l) => el('button', { classe: 'secondaire', type: 'button', onclick: async () => {
          try { await api('meteo_lieu', {}, l); ecran(); } catch (x) { avis(x.message); }
        } }, el('strong', {}, l.nom), l.detail ? ` ${l.detail}` : '')) : [el('p', {}, 'Aucune commune trouvée. Essayez avec le code postal.')]));
      });
      f.append(resultats);
      if (retour) f.append(el('button', { classe: 'lien', type: 'button', onclick: ecran }, 'Annuler'));
      appli.replaceChildren(el('div', { classe: 'page' }, haut, el('main', { classe: 'connexion' }, f)));
      champ.focus();
    }

    return { ecran, quitter() { vue = null; clearInterval(minuterie); } };
  })();

  // --- Navigation ------------------------------------------------------

  function afficher() {
    document.querySelector('.partage')?.close();
    notes.quitter();
    videos.quitter();
    sport.quitter();
    meteo.quitter();
    const h = location.hash.slice(1);
    const n = h.match(/^note\/([0-9a-f-]{32,36})$/);
    const v = h.match(/^video\/([\w-]{11})$/);
    const m = h.match(/^article\/(\d+)$/);
    if (m) ecranArticle(m[1]);
    else if (h === 'reglages') ecranReglages();
    else if (h === 'notes') { mur = null; notes.ecran(); }
    else if (n) { mur = null; notes.lire(n[1]); }
    else if (h === 'meteo') { mur = null; meteo.ecran(); }
    else if (h === 'sport') { mur = null; sport.ecran(); }
    else if (h === 'youtube') { mur = null; videos.ecran(); }
    else if (v) { mur = null; videos.lire(v[1]); }
    else ecranMur();
  }

  // Le bouton « retour » du téléphone ramène au mur, à l'endroit quitté.
  history.scrollRestoration = 'manual';
  addEventListener('scroll', () => { if (mur && !/^#./.test(location.hash)) defilement = scrollY; }, { passive: true });
  addEventListener('hashchange', (e) => {
    if (/^#./.test(location.hash) && !['#notes', '#youtube', '#sport', '#meteo'].includes(location.hash) && /^[^#]*(#(notes|youtube|sport|meteo)?)?$/.test(e.oldURL) && !history.state) history.replaceState({ interne: true }, '');
    afficher();
  });

  let versionOuverte = null;

  async function verifier() {
    if (document.hidden || releveEnCours) return;
    try {
      const d = await api('etat');
      if (d.version !== versionOuverte && location.hash !== '#reglages' && !document.querySelector('dialog[open], .lecteur') && ![...document.querySelectorAll('textarea, input[type=password]')].some((t) => t.value.trim())) {
        // Le site a été mis à jour : la page se recharge, sauf si une saisie est en cours.
        location.reload();
        return;
      }
      if (d.perime) await relever(false);
      else if (d.derniere > etat.derniere) {
        // La tâche planifiée est passée entre-temps.
        etat = d;
        if (mur) peindreFiltres();
        if (mur && scrollY < 200) charger(true);
        else if (!mur) articles = [];
        peindreEntete();
      }
    } catch { /* nouvel essai au prochain passage */ }
  }

  changerTaille(0);
  api('etat').then((d) => {
    etat = d;
    versionOuverte = d.version;
    if (d.perime) releveEnCours = true;
    afficher();
    if (d.perime) { releveEnCours = false; relever(false); }
    setInterval(verifier, 5 * 60000);
    document.addEventListener('visibilitychange', verifier);
  }).catch((x) => appli.replaceChildren(el('main', { classe: 'boite' }, el('h1', {}, 'Mon fil'), el('p', { classe: 'alerte' }, x.message), el('button', { classe: 'principal', onclick: () => location.reload() }, 'Réessayer'))));
})();
