<?php
declare(strict_types=1);
require __DIR__ . '/inc/base.php';
require __DIR__ . '/inc/flux.php';
require __DIR__ . '/inc/notion.php';
require __DIR__ . '/inc/videos.php';
require __DIR__ . '/inc/scores.php';
require __DIR__ . '/inc/meteo.php';

const PAR_PAGE = 41;

entetes_securite();
header('Content-Type: application/json; charset=utf-8');

function repondre(array $d, int $code = 200): never
{
    http_response_code($code);
    echo json_encode($d, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

function article_public(array $a): array
{
    foreach (['id', 'complet', 'publie', 'lu', 'favori'] as $c) {
        $a[$c] = (int) $a[$c];
    }
    return $a;
}

function lister(string $filtre, string $q, int $page): array
{
    $champs = 'a.id, a.titre, a.resume, a.image, a.publie, a.lu, a.favori, a.complet, a.source_nom AS source, a.theme_id, t.nom AS theme, t.couleur';
    $de = 'FROM fil_articles a LEFT JOIN fil_themes t ON t.id = a.theme_id';
    $ou = ['(t.actif = 1 OR a.favori = 1)'];
    $v = [];
    if ($filtre === 'favoris') {
        $ou = ['a.favori = 1'];
    } elseif ($filtre !== 'tous') {
        $ou = ['a.theme_id = ?'];
        $v[] = (int) $filtre;
    }
    foreach (preg_split('~\s+~u', normaliser($q), -1, PREG_SPLIT_NO_EMPTY) as $mot) {
        $ou[] = "a.recherche LIKE ? ESCAPE '!'";
        $v[] = '%' . strtr($mot, ['!' => '!!', '%' => '!%', '_' => '!_']) . '%';
    }
    $ou = 'WHERE ' . implode(' AND ', $ou);
    $debut = $page * PAR_PAGE;
    if ($filtre === 'tous' && trim($q) === '') {
        // Mur général : chaque article d'un même thème recule d'une heure de plus que le précédent,
        // pour que les sources très actives ne masquent pas les autres thèmes.
        $rangs = [];
        $scores = [];
        foreach (requete("SELECT a.id, a.theme_id, a.publie $de $ou ORDER BY a.publie DESC, a.id DESC LIMIT 1500", $v) as $a) {
            $rang = $rangs[$a['theme_id']] = ($rangs[$a['theme_id']] ?? -1) + 1;
            $scores[(int) $a['id']] = $a['publie'] - 3600 * $rang;
        }
        arsort($scores);
        $ids = array_slice(array_keys($scores), $debut, PAR_PAGE);
        $articles = [];
        if ($ids) {
            $marques = implode(',', array_fill(0, count($ids), '?'));
            $lus = [];
            foreach (requete("SELECT $champs $de WHERE a.id IN ($marques)", $ids) as $a) {
                $lus[$a['id']] = article_public($a);
            }
            $articles = array_values(array_filter(array_map(fn ($i) => $lus[$i] ?? null, $ids)));
        }
        return ['articles' => $articles, 'suite' => count($scores) > $debut + PAR_PAGE];
    }
    $lignes = requete("SELECT $champs $de $ou ORDER BY a.publie DESC, a.id DESC LIMIT " . (PAR_PAGE + 1) . ' OFFSET ' . $debut, $v)->fetchAll();
    return ['articles' => array_map('article_public', array_slice($lignes, 0, PAR_PAGE)), 'suite' => count($lignes) > PAR_PAGE];
}

function etat(): array
{
    $themes = [];
    foreach (requete('SELECT id, nom, couleur, actif FROM fil_themes ORDER BY rang, id') as $t) {
        $themes[$t['id']] = ['id' => (int) $t['id'], 'nom' => $t['nom'], 'couleur' => $t['couleur'], 'actif' => (int) $t['actif'], 'sources' => []];
    }
    foreach (requete('SELECT id, theme_id, nom, url, erreur FROM fil_sources ORDER BY id') as $s) {
        if (isset($themes[$s['theme_id']])) {
            $themes[$s['theme_id']]['sources'][] = ['id' => (int) $s['id'], 'nom' => $s['nom'], 'url' => $s['url'], 'erreur' => $s['erreur']];
        }
    }
    return [
        'themes' => array_values($themes),
        'intervalle' => (int) lire_reglage('intervalle', '30'),
        'conservation' => (int) lire_reglage('conservation', '30'),
        'derniere' => (int) lire_reglage('derniere', '0'),
        'automatique' => time() - (int) lire_reglage('tache', '0') < 2 * 86400,
        'perime' => est_perime(),
        'notion' => lire_reglage('notion_jeton') !== '' ? (notion_base()['nom'] ?: 'Base Notion') : '',
        'football' => lire_reglage('foot_cle') !== '',
        'webcams' => lire_reglage('windy_cle') !== '',
        'version' => VERSION . ' du ' . DATE_VERSION,
        'commande' => '/usr/local/bin/php ' . realpath(__DIR__) . '/cron.php',
    ];
}

function texte_requis(array $d, string $cle, int $max): string
{
    $t = $d[$cle] ?? '';
    $t = is_string($t) ? trim(preg_replace('~\s+~u', ' ', $t) ?? '') : '';
    if ($t === '') {
        throw new ErreurUtilisateur('Le champ est vide.');
    }
    return mb_substr($t, 0, $max);
}

function theme_requis(array $d): array
{
    $t = requete('SELECT * FROM fil_themes WHERE id = ?', [(int) ($d['theme'] ?? 0)])->fetch();
    return $t ?: throw new ErreurUtilisateur('Ce thème n\'existe plus.');
}

try {
    if (!config()) {
        repondre(['erreur' => 'Le site n\'est pas installé.'], 503);
    }
    if (!est_connecte()) {
        repondre(['erreur' => 'Votre connexion a expiré.', 'connexion' => true], 401);
    }
    mettre_base_a_jour();
    $action = (string) ($_GET['a'] ?? '');

    if ($_SERVER['REQUEST_METHOD'] === 'GET') {
        switch ($action) {
            case 'etat':
                repondre(etat());
            case 'liste':
                repondre(lister((string) ($_GET['filtre'] ?? 'tous'), mb_substr((string) ($_GET['q'] ?? ''), 0, 100), max(0, min(1000, (int) ($_GET['page'] ?? 0)))));
            case 'notes':
                repondre(lister_notes((string) ($_GET['filtre'] ?? 'tous'), mb_substr((string) ($_GET['q'] ?? ''), 0, 100), max(0, min(100000, (int) ($_GET['debut'] ?? 0)))));
            case 'meteo':
                repondre(previsions(!empty($_GET['force'])));
            case 'vigilance':
                repondre(vigilance());
            case 'meteo_lieux':
                repondre(chercher_lieux(mb_substr((string) ($_GET['q'] ?? ''), 0, 80)));
            case 'webcams':
                repondre(webcams_choisies());
            case 'webcams_proches':
                repondre(['webcams' => webcams_proches(), 'choix' => json_decode(lire_reglage('meteo_choix', '[]'), true) ?: []]);
            case 'matchs':
                $debut = (int) ($_GET['debut'] ?? 0);
                repondre(lister_matchs((string) ($_GET['filtre'] ?? ''), $debut, min($debut + 90000, (int) ($_GET['fin'] ?? 0))));
            case 'classement':
                repondre(classement((string) ($_GET['comp'] ?? '')));
            case 'videos':
                repondre(lister_videos((string) ($_GET['chaine'] ?? ''), mb_substr((string) ($_GET['q'] ?? ''), 0, 100), !empty($_GET['courts']), max(0, min(100000, (int) ($_GET['debut'] ?? 0)))));
            case 'chaines':
                repondre(['chaines' => liste_chaines()]);
            case 'video':
                repondre(lire_video($_GET['id'] ?? null));
            case 'illustration':
                repondre(etat_illustration());
            case 'vignette':
                envoyer_vignette($_GET['id'] ?? null);
            case 'note':
                repondre(lire_note($_GET['id'] ?? null));
            case 'article':
                $a = requete('SELECT a.id, a.titre, a.resume, a.contenu, a.url, a.image, a.publie, a.lu, a.favori, a.complet, a.source_nom AS source, a.theme_id, t.nom AS theme, t.couleur FROM fil_articles a LEFT JOIN fil_themes t ON t.id = a.theme_id WHERE a.id = ?', [(int) ($_GET['id'] ?? 0)])->fetch();
                $a ? repondre(article_public($a)) : repondre(['erreur' => 'Cet article n\'est plus disponible.'], 404);
        }
        repondre(['erreur' => 'Demande inconnue.'], 404);
    }

    if ($_SERVER['REQUEST_METHOD'] !== 'POST' || !hash_equals(jeton_formulaire(), (string) ($_SERVER['HTTP_X_JETON'] ?? ''))) {
        repondre(['erreur' => 'Rechargez la page puis recommencez.'], 403);
    }
    $d = json_decode((string) file_get_contents('php://input'), true);
    $d = is_array($d) ? $d : [];

    switch ($action) {
        case 'actualiser':
            if (empty($d['force']) && !est_perime()) {
                repondre(['nouveaux' => 0]);
            }
            repondre(['nouveaux' => actualiser() ?? 0]);
        case 'lu':
            requete('UPDATE fil_articles SET lu = 1 WHERE id = ?', [(int) ($d['id'] ?? 0)]);
            repondre([]);
        case 'favori':
            requete('UPDATE fil_articles SET favori = ? WHERE id = ?', [empty($d['valeur']) ? 0 : 1, (int) ($d['id'] ?? 0)]);
            repondre([]);
        case 'theme_ajouter':
            $nom = texte_requis($d, 'nom', 60);
            foreach (requete('SELECT nom FROM fil_themes') as $t) {
                if (normaliser($t['nom']) === normaliser($nom)) {
                    throw new ErreurUtilisateur('Ce thème existe déjà.');
                }
            }
            $couleurs = ['#5B4A8A', '#7A4A12', '#0B6B4F', '#8A2F6B', '#3F5566', '#8A3324'];
            $nombre = (int) requete('SELECT COUNT(*) FROM fil_themes')->fetchColumn();
            requete('INSERT INTO fil_themes (nom, couleur, actif, rang) VALUES (?, ?, 1, ?)', [$nom, $couleurs[$nombre % count($couleurs)], (int) requete('SELECT MAX(rang) FROM fil_themes')->fetchColumn() + 1]);
            repondre(etat());
        case 'theme_actif':
            $t = theme_requis($d);
            requete('UPDATE fil_themes SET actif = ? WHERE id = ?', [empty($d['valeur']) ? 0 : 1, $t['id']]);
            if (!empty($d['valeur'])) {
                ecrire_reglage('derniere', '0');
            }
            repondre(etat());
        case 'theme_supprimer':
            $t = theme_requis($d);
            requete('DELETE FROM fil_articles WHERE theme_id = ? AND favori = 0', [$t['id']]);
            requete('DELETE FROM fil_sources WHERE theme_id = ?', [$t['id']]);
            requete('DELETE FROM fil_themes WHERE id = ?', [$t['id']]);
            repondre(etat());
        case 'source_ajouter':
            $t = theme_requis($d);
            @set_time_limit(90);
            [$url, $flux] = trouver_flux(texte_requis($d, 'adresse', 1000));
            if (in_array($url, requete('SELECT url FROM fil_sources')->fetchAll(PDO::FETCH_COLUMN), true)) {
                throw new ErreurUtilisateur('Cette source est déjà dans votre fil.');
            }
            $nom = $flux['titre'] !== '' ? trim(preg_split('~\s+[-–|:•]\s+~u', $flux['titre'])[0]) : '';
            $nom = mb_substr($nom !== '' ? $nom : (string) parse_url($url, PHP_URL_HOST), 0, 60);
            requete('INSERT INTO fil_sources (theme_id, nom, url, derniere) VALUES (?, ?, ?, ?)', [$t['id'], $nom, $url, time()]);
            $n = enregistrer(['id' => (int) bd()->lastInsertId(), 'theme_id' => $t['id'], 'nom' => $nom], $flux['articles']);
            repondre(etat() + ['message' => "« $nom » est ajouté au thème {$t['nom']}, avec $n article" . ($n > 1 ? 's' : '') . '.']);
        case 'source_supprimer':
            $id = (int) ($d['id'] ?? 0);
            requete('DELETE FROM fil_articles WHERE source_id = ? AND favori = 0', [$id]);
            requete('DELETE FROM fil_sources WHERE id = ?', [$id]);
            repondre(etat());
        case 'reglages':
            if (in_array($d['intervalle'] ?? null, [30, 60, 180, 480], true)) {
                ecrire_reglage('intervalle', (string) $d['intervalle']);
            }
            if (in_array($d['conservation'] ?? null, [7, 30, 90], true)) {
                ecrire_reglage('conservation', (string) $d['conservation']);
            }
            repondre(etat());
        case 'mot_de_passe':
            $erreur = essayer_mot_de_passe((string) ($d['ancien'] ?? ''));
            if ($erreur) {
                throw new ErreurUtilisateur($erreur);
            }
            if (mb_strlen((string) ($d['nouveau'] ?? '')) < 10) {
                throw new ErreurUtilisateur('Le nouveau mot de passe doit avoir au moins 10 caractères.');
            }
            ecrire_reglage('mot_de_passe', password_hash((string) $d['nouveau'], PASSWORD_DEFAULT));
            requete('DELETE FROM fil_connexions WHERE jeton <> ?', [hash('sha256', $_COOKIE['monfil'])]);
            repondre(['message' => 'Mot de passe changé. Vos autres appareils devront se reconnecter.']);
        case 'meteo_lieu':
            choisir_lieu($d);
            repondre([]);
        case 'webcams_connecter':
            connecter_windy($d);
            repondre([]);
        case 'webcams_deconnecter':
            deconnecter_windy();
            repondre(etat());
        case 'webcams_choisir':
            choisir_webcams($d);
            repondre([]);
        case 'football_connecter':
            connecter_football($d);
            repondre([]);
        case 'football_deconnecter':
            deconnecter_football();
            repondre(etat());
        case 'scores_relever':
            actualiser_scores(!empty($d['force']));
            repondre([]);
        case 'equipe_suivre':
            repondre(suivre_equipe($d));
        case 'videos_relever':
            if (!empty($d['force']) || videos_perimees()) {
                relever_videos();
            }
            repondre([]);
        case 'video_vue':
            requete('UPDATE fil_videos SET vu = 1 WHERE id = ?', [is_string($d['id'] ?? null) ? $d['id'] : '']);
            repondre([]);
        case 'chaines_ajouter':
            repondre(ajouter_chaines(mb_substr((string) (is_string($d['chaines'] ?? null) ? $d['chaines'] : ''), 0, 5000)));
        case 'chaine_retirer':
            repondre(retirer_chaine(is_string($d['id'] ?? null) ? $d['id'] : ''));
        case 'notion_connecter':
            connecter_notion($d);
            repondre([]);
        case 'notion_deconnecter':
            deconnecter_notion();
            repondre(etat());
        case 'notes_synchroniser':
            synchroniser_notes(!empty($d['complete']));
            repondre([]);
        case 'notes_vignettes':
            repondre(['images' => (object) preparer_vignettes(array_slice(is_array($d['ids'] ?? null) ? $d['ids'] : [], 0, 6))]);
        case 'note_cadrer':
            repondre(cadrer_note($d));
        case 'ia_connecter':
            connecter_ia($d);
            repondre([]);
        case 'ia_deconnecter':
            deconnecter_ia();
            repondre([]);
        case 'illustrer':
            repondre(lancer_illustration($d));
        case 'illustrer_reprendre':
            reprendre_ecartees();
            repondre([]);
        case 'note_couverture':
            repondre(verifier_couverture($d['id'] ?? null));
        case 'illustrer_arreter':
            ecrire_reglage('notion_illustrer', '[]');
            repondre([]);
        case 'illustrations_retirer':
            retirer_illustrations();
            repondre([]);
        case 'note_illustration':
            repondre(changer_illustration($d));
        case 'note_image':
            repondre(['image' => ajouter_image($d)]);
        case 'note_creer':
            repondre(creer_note($d));
        case 'note_modifier':
            repondre(modifier_note($d));
        case 'note_completer':
            completer_note($d);
            repondre([]);
        case 'note_cocher':
            notion('PATCH', '/blocks/' . notion_id($d['bloc'] ?? null), ['to_do' => ['checked' => !empty($d['valeur'])]]);
            repondre([]);
        case 'note_reprendre':
            repondre(reprendre_note($d));
        case 'note_corbeille':
            jeter_note($d);
            repondre([]);
        case 'deconnexion':
            fermer_connexion();
            repondre([]);
    }
    repondre(['erreur' => 'Demande inconnue.'], 404);
} catch (ErreurUtilisateur $x) {
    repondre(['erreur' => $x->getMessage()], 422);
} catch (Throwable $x) {
    error_log('Mon fil : ' . $x->getMessage() . ' (' . basename($x->getFile()) . ':' . $x->getLine() . ')');
    repondre(['erreur' => 'Une erreur est survenue. Réessayez dans un instant.'], 500);
}
