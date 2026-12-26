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
    releve: 'M20 11a8 8 0 1 0-.6 4M20 4v7h-7'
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
  function avis(texte) {
    document.querySelector('.avis')?.remove();
    clearTimeout(minuterieAvis);
    const n = el('div', { classe: 'avis', role: 'status' }, texte);
    document.body.append(n);
    minuterieAvis = setTimeout(() => n.remove(), 5000);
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
        el('div', { classe: 'outils' },
          el('label', {}, el('span', { classe: 'cache' }, 'Rechercher'), champ),
          mur.releve,
          el('button', { classe: 'carre', type: 'button', 'aria-label': 'Changer de mode clair ou sombre', title: 'Clair ou sombre', onclick: basculerMode }, icone('lune')),
          el('button', { classe: 'principal', type: 'button', onclick: () => { location.hash = 'reglages'; } }, 'Réglages'))),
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
        el('div', { classe: 'partage-haut' }, el('h2', { id: 'titre-partage' }, "Partager l'article"), el('button', { classe: 'croix', type: 'button', 'aria-label': 'Fermer', onclick: fermer }, icone('croix'))),
        el('p', { classe: 'discret' }, a.titre),
        choix('WhatsApp', `https://wa.me/?text=${message}`, true),
        // « ?& » est la forme comprise à la fois par iPhone et Android.
        mobile ? choix('SMS', `sms:?&body=${message}`) : null,
        choix('E-mail', `mailto:?subject=${code(a.titre)}&body=${code(`Bonjour,\r\n\r\nCet article peut vous intéresser :\r\n${a.titre}\r\n${url}`)}`),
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
    else location.hash = '';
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
      el('header', { classe: 'entete' }, el('h1', {}, 'Réglages'), el('button', { classe: 'principal', type: 'button', onclick: quitter }, 'Revenir au mur')),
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

  // --- Navigation ------------------------------------------------------

  function afficher() {
    document.querySelector('.partage')?.close();
    const h = location.hash.slice(1);
    const m = h.match(/^article\/(\d+)$/);
    if (m) ecranArticle(m[1]);
    else if (h === 'reglages') ecranReglages();
    else ecranMur();
  }

  // Le bouton « retour » du téléphone ramène au mur, à l'endroit quitté.
  history.scrollRestoration = 'manual';
  addEventListener('scroll', () => { if (mur && !/^#./.test(location.hash)) defilement = scrollY; }, { passive: true });
  addEventListener('hashchange', (e) => {
    if (/^#./.test(location.hash) && !/#./.test(e.oldURL) && !history.state) history.replaceState({ interne: true }, '');
    afficher();
  });

  async function verifier() {
    if (document.hidden || releveEnCours) return;
    try {
      const d = await api('etat');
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
    if (d.perime) releveEnCours = true;
    afficher();
    if (d.perime) { releveEnCours = false; relever(false); }
    setInterval(verifier, 5 * 60000);
    document.addEventListener('visibilitychange', verifier);
  }).catch((x) => appli.replaceChildren(el('main', { classe: 'boite' }, el('h1', {}, 'Mon fil'), el('p', { classe: 'alerte' }, x.message), el('button', { classe: 'principal', onclick: () => location.reload() }, 'Réessayer'))));
})();
