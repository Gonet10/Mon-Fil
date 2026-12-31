<?php
// Section YouTube : dernières vidéos des chaînes choisies, lues dans leurs flux publics (sans clé ni compte).
declare(strict_types=1);

const VIDEOS_PAR_PAGE = 40;
const VIDEOS_GARDEES = 60; // par chaîne
const CHAINES_MAX = 40;
const COULEURS_CHAINES = ['#B3261E', '#1F4FA3', '#1E7A3C', '#6A3FB0', '#A3480B', '#0B6B78', '#A8326E', '#5B4A8A', '#7A4A12', '#3F5566', '#0B6B4F'];

function adresse_youtube(string $chemin): string
{
    return (config()['youtube'] ?? 'https://www.youtube.com') . $chemin;
}

function flux_chaine(string $id): string
{
    return adresse_youtube('/feeds/videos.xml?channel_id=' . $id);
}

/** Lit un flux : [nom, vidéos]. Un flux illisible renvoie null. */
function lire_flux_videos(string $xml): ?array
{
    $avant = libxml_use_internal_errors(true);
    $x = simplexml_load_string($xml, SimpleXMLElement::class, LIBXML_NONET);
    libxml_clear_errors();
    libxml_use_internal_errors($avant);
    if (!$x || $x->getName() !== 'feed') {
        return null;
    }
    $videos = [];
    foreach ($x->entry as $e) {
        $id = trim((string) $e->children('yt', true)->videoId);
        $date = strtotime((string) $e->published);
        if (!preg_match('~^[\w-]{11}$~', $id) || !$date) {
            continue;
        }
        $videos[$id] = [
            'titre' => mb_substr(trim((string) $e->title), 0, 300) ?: 'Sans titre',
            'texte' => mb_substr(trim((string) $e->children('media', true)->group->description), 0, 6000),
            'publie' => min($date, time()),
            'court' => str_contains((string) $e->link['href'], '/shorts/') ? 1 : 0,
        ];
    }
    return [trim((string) $x->title), $videos];
}

function videos_perimees(): bool
{
    return time() - (int) lire_reglage('videos_derniere', '0') >= 60 * (int) lire_reglage('intervalle', '30') - 120;
}

/** Relève les chaînes données, ou toutes. Une chaîne qui ne répond pas garde ses vidéos déjà connues. */
function relever_videos(?array $ids = null): void
{
    $verrou = fopen(DOSSIER_DATA . '/videos.lock', 'c');
    if (!$verrou || !flock($verrou, $ids ? LOCK_EX : LOCK_EX | LOCK_NB)) {
        return;
    }
    @set_time_limit(120);
    $chaines = $ids ?? requete('SELECT id FROM fil_chaines')->fetchAll(PDO::FETCH_COLUMN);
    foreach (array_chunk($chaines, 8) as $lot) {
        $demandes = [];
        foreach ($lot as $id) {
            $demandes["$id tout"] = ['url' => flux_chaine($id)];
            // Le flux principal s'arrête à 15 publications : celui-ci, sans les Shorts, retrouve les vraies vidéos.
            $demandes["$id longues"] = ['url' => adresse_youtube('/feeds/videos.xml?playlist_id=UULF' . substr($id, 2))];
        }
        $r = telecharger($demandes);
        foreach ($lot as $id) {
            $videos = [];
            $nom = '';
            foreach (['tout', 'longues'] as $sorte) {
                $f = $r["$id $sorte"];
                $lu = $f['erreur'] === '' ? lire_flux_videos($f['corps']) : null;
                if ($lu) {
                    $videos += $lu[1];
                    $nom = $sorte === 'tout' ? $lu[0] : $nom;
                }
            }
            if ($videos) {
                enregistrer_videos($id, $videos);
                requete('UPDATE fil_chaines SET derniere = ? WHERE id = ?', [time(), $id]);
            }
            if ($nom !== '') {
                requete('UPDATE fil_chaines SET nom = ? WHERE id = ?', [mb_substr($nom, 0, 120), $id]);
            }
        }
    }
    if (!$ids) {
        ecrire_reglage('videos_derniere', (string) time());
    }
    flock($verrou, LOCK_UN);
}

function enregistrer_videos(string $chaine, array $videos): void
{
    bd()->beginTransaction();
    $connues = array_flip(requete('SELECT id FROM fil_videos WHERE chaine = ?', [$chaine])->fetchAll(PDO::FETCH_COLUMN));
    foreach ($videos as $id => $v) {
        $id = (string) $id;
        if (isset($connues[$id])) {
            requete('UPDATE fil_videos SET titre = ?, texte = ?, recherche = ? WHERE id = ?', [$v['titre'], $v['texte'], normaliser($v['titre']), $id]);
        } elseif (!requete('SELECT id FROM fil_videos WHERE id = ?', [$id])->fetch()) {
            requete('INSERT INTO fil_videos (id, chaine, titre, texte, recherche, publie, court, vu) VALUES (?, ?, ?, ?, ?, ?, ?, 0)', [$id, $chaine, $v['titre'], $v['texte'], normaliser($v['titre']), $v['publie'], $v['court']]);
        }
    }
    foreach (requete('SELECT id FROM fil_videos WHERE chaine = ? ORDER BY publie DESC, id LIMIT 1000 OFFSET ' . VIDEOS_GARDEES, [$chaine])->fetchAll(PDO::FETCH_COLUMN) as $id) {
        requete('DELETE FROM fil_videos WHERE id = ?', [$id]);
    }
    bd()->commit();
}

function liste_chaines(): array
{
    $r = [];
    foreach (requete('SELECT id, nom, derniere FROM fil_chaines ORDER BY rang, nom')->fetchAll() as $i => $c) {
        $r[] = ['id' => $c['id'], 'nom' => $c['nom'], 'couleur' => COULEURS_CHAINES[$i % count(COULEURS_CHAINES)], 'muette' => time() - (int) $c['derniere'] > 2 * 86400];
    }
    return $r;
}

function video_publique(array $v, array $chaines): array
{
    $c = $chaines[$v['chaine']] ?? ['nom' => 'YouTube', 'couleur' => '#53636F'];
    return ['id' => $v['id'], 'titre' => $v['titre'], 'chaine' => $c['nom'], 'chaineId' => $v['chaine'], 'couleur' => $c['couleur'], 'publie' => (int) $v['publie'], 'court' => (int) $v['court'], 'vu' => (int) $v['vu']];
}

function lister_videos(string $chaine, string $q, bool $courts, int $debut): array
{
    $chaines = liste_chaines();
    $ou = ['1 = 1'];
    $v = [];
    if (preg_match('~^UC[\w-]{22}$~', $chaine)) {
        $ou[] = 'chaine = ?';
        $v[] = $chaine;
    }
    if (!$courts) {
        $ou[] = 'court = 0';
    }
    foreach (preg_split('~\s+~u', normaliser($q), -1, PREG_SPLIT_NO_EMPTY) as $mot) {
        $ou[] = "recherche LIKE ? ESCAPE '!'";
        $v[] = '%' . strtr($mot, ['!' => '!!', '%' => '!%', '_' => '!_']) . '%';
    }
    $lignes = requete('SELECT id, chaine, titre, publie, court, vu FROM fil_videos WHERE ' . implode(' AND ', $ou) . ' ORDER BY publie DESC, id LIMIT ' . (VIDEOS_PAR_PAGE + 1) . ' OFFSET ' . $debut, $v)->fetchAll();
    $par_id = array_column($chaines, null, 'id');
    return [
        'chaines' => $chaines, 'videos' => array_map(fn ($x) => video_publique($x, $par_id), array_slice($lignes, 0, VIDEOS_PAR_PAGE)),
        'suite' => count($lignes) > VIDEOS_PAR_PAGE, 'derniere' => (int) lire_reglage('videos_derniere', '0'), 'perime' => $chaines && videos_perimees(),
    ];
}

function lire_video(mixed $id): array
{
    $v = is_string($id) ? requete('SELECT * FROM fil_videos WHERE id = ?', [$id])->fetch() : null;
    if (!$v) {
        throw new ErreurUtilisateur('Cette vidéo n\'est plus dans la liste.');
    }
    $texte = preg_replace_callback('~https?://[^\s<]+[^\s<.,;:!?)\]]~u', fn ($u) => '<a href="' . $u[0] . '" target="_blank" rel="noopener noreferrer">' . $u[0] . '</a>', htmlspecialchars($v['texte'], ENT_QUOTES)) ?? '';
    return video_publique($v, array_column(liste_chaines(), null, 'id')) + ['html' => nl2br($texte, false)];
}

/** Retrouve l'identifiant d'une chaîne à partir de ce que l'on colle : identifiant, adresse ou @nom. */
function identifiant_chaine(string $saisie): string
{
    if (preg_match('~(?:^|/)(UC[\w-]{22})(?:$|[/?#&])~', $saisie, $m)) {
        return $m[1];
    }
    if (preg_match('~^(?:(?:https?://)?(?:www\.|m\.)?youtube\.com/)?(@[^\s/?#]{2,60}|(?:c|user)/[^\s/?#]{1,60})~iu', $saisie, $m)) {
        // Le témoin « SOCS=CAI » refuse les cookies facultatifs : YouTube répond sans page de consentement.
        $chemin = implode('/', array_map(fn ($s) => str_replace('%40', '@', rawurlencode(rawurldecode($s))), explode('/', $m[1])));
        $r = telecharger([['url' => adresse_youtube('/' . $chemin), 'entetes' => ['Cookie: SOCS=CAI']]])[0];
        if ($r['erreur'] === '' && (preg_match('~<link rel="canonical" href="https://www\.youtube\.com/channel/(UC[\w-]{22})"~', $r['corps'], $m) || preg_match('~"externalId":"(UC[\w-]{22})"~', $r['corps'], $m))) {
            return $m[1];
        }
    }
    return '';
}

/** Ajoute une ou plusieurs chaînes, une par ligne. */
function ajouter_chaines(string $saisie): array
{
    $lignes = array_values(array_unique(array_filter(array_map('trim', preg_split('~[\r\n,;]+~', $saisie)))));
    if (!$lignes) {
        throw new ErreurUtilisateur('Indiquez au moins une chaîne.');
    }
    @set_time_limit(180);
    $ajoutees = [];
    $refusees = [];
    $deja = 0;
    foreach (array_slice($lignes, 0, CHAINES_MAX) as $l) {
        $id = identifiant_chaine($l);
        if ($id !== '' && requete('SELECT id FROM fil_chaines WHERE id = ?', [$id])->fetch()) {
            $deja++;
            continue;
        }
        if ((int) requete('SELECT COUNT(*) FROM fil_chaines')->fetchColumn() >= CHAINES_MAX) {
            throw new ErreurUtilisateur('Vous avez atteint ' . CHAINES_MAX . ' chaînes. Retirez-en une avant d\'en ajouter.');
        }
        $r = $id === '' ? null : telecharger([['url' => flux_chaine($id)]])[0];
        $lu = $r && $r['erreur'] === '' ? lire_flux_videos($r['corps']) : null;
        if (!$lu) {
            $refusees[] = mb_strimwidth($l, 0, 60, '…');
            continue;
        }
        requete('INSERT INTO fil_chaines (id, nom, rang, derniere) VALUES (?, ?, ?, ?)', [$id, mb_substr($lu[0], 0, 120) ?: 'Chaîne', (int) requete('SELECT MAX(rang) FROM fil_chaines')->fetchColumn() + 1, time()]);
        $ajoutees[] = $id;
    }
    if ($ajoutees) {
        relever_videos($ajoutees);
    }
    $n = count($ajoutees);
    $message = ($n > 1 ? "$n chaînes ajoutées." : ($n ? 'Chaîne ajoutée.' : 'Aucune chaîne ajoutée.')) . ($deja ? ' Déjà suivie : ' . $deja . '.' : '');
    return ['message' => $message, 'refusees' => $refusees, 'chaines' => liste_chaines()];
}

function retirer_chaine(mixed $id): array
{
    requete('DELETE FROM fil_videos WHERE chaine = ?', [(string) $id]);
    requete('DELETE FROM fil_chaines WHERE id = ?', [(string) $id]);
    return ['chaines' => liste_chaines()];
}
