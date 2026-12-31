<?php
// Section Sport : matchs et classements de football, fournis par football-data.org (clé gratuite).
declare(strict_types=1);

const SCORES_AVANT = 30; // jours de résultats gardés
const SCORES_APRES = 18; // jours de matchs à venir
/** Compétitions de l'offre gratuite, dans l'ordre d'affichage. */
const COMPETITIONS = [
    'FL1' => ['Ligue 1', '#1F4FA3'], 'CL' => ['Ligue des champions', '#3B2F8A'], 'WC' => ['Coupe du monde', '#7A4A12'], 'EC' => ['Euro', '#0B6B78'],
    'PL' => ['Premier League', '#6A3FB0'], 'PD' => ['Liga espagnole', '#B3261E'], 'SA' => ['Serie A italienne', '#0B6B4F'], 'BL1' => ['Bundesliga', '#A3480B'],
    'PPL' => ['Championnat du Portugal', '#1E7A3C'], 'DED' => ['Championnat des Pays-Bas', '#A8326E'], 'ELC' => ['Championship anglais', '#3F5566'], 'BSA' => ['Championnat du Brésil', '#5B4A8A'],
];

function football(string $chemin, ?string $cle = null): array
{
    $c = curl_init((config()['football'] ?? 'https://api.football-data.org/v4') . $chemin);
    curl_setopt_array($c, [CURLOPT_RETURNTRANSFER => true, CURLOPT_CONNECTTIMEOUT => 8, CURLOPT_TIMEOUT => 20, CURLOPT_ENCODING => '', CURLOPT_HTTPHEADER => ['X-Auth-Token: ' . ($cle ?? lire_reglage('foot_cle'))]]);
    $d = json_decode((string) curl_exec($c), true);
    $code = (int) curl_getinfo($c, CURLINFO_RESPONSE_CODE);
    if ($code === 200 && is_array($d)) {
        return $d;
    }
    error_log("Mon fil, football $chemin : $code " . (is_array($d) ? ($d['message'] ?? '') : ''));
    throw new ErreurUtilisateur(match (true) {
        $code === 429 => 'La limite de demandes par minute est atteinte. Réessayez dans une minute.',
        $code === 404 => 'Pas de classement pour cette compétition en ce moment.',
        in_array($code, [400, 401, 403], true) => 'football-data.org refuse la demande. Vérifiez votre clé.',
        default => 'football-data.org ne répond pas. Réessayez dans un instant.',
    });
}

function equipe_publique(array $e): array
{
    return ['id' => (int) ($e['id'] ?? 0), 'nom' => (string) ($e['shortName'] ?? '') ?: ((string) ($e['name'] ?? '') ?: 'À déterminer'), 'ecusson' => str_starts_with((string) ($e['crest'] ?? ''), 'https://') ? $e['crest'] : ''];
}

/** Relève les matchs entre deux jours, comptés à partir d'aujourd'hui. */
function relever_matchs(int $de, int $a, ?string $cle = null): void
{
    for ($j = $de; $j <= $a; $j += 9) {
        // Un jour de plus à la fin : la dernière date peut être exclue par le service.
        $r = football('/matches?dateFrom=' . gmdate('Y-m-d', time() + $j * 86400) . '&dateTo=' . gmdate('Y-m-d', time() + min($a + 1, $j + 9) * 86400), $cle);
        bd()->beginTransaction();
        foreach ($r['matches'] ?? [] as $m) {
            $comp = $m['competition']['code'] ?? '';
            $moment = strtotime((string) ($m['utcDate'] ?? ''));
            if (!isset(COMPETITIONS[$comp]) || !$moment) {
                continue;
            }
            $s = $m['score'] ?? [];
            $but = function (string $cote) use ($s): ?int {
                // Le score final du service inclut les tirs au but : on les compte à part.
                $n = isset($s['penalties'], $s['regularTime']) ? ($s['regularTime'][$cote] ?? 0) + ($s['extraTime'][$cote] ?? 0) : ($s['fullTime'][$cote] ?? null);
                return $n === null ? null : (int) $n;
            };
            $donnees = [
                'dom' => equipe_publique($m['homeTeam'] ?? []), 'ext' => equipe_publique($m['awayTeam'] ?? []),
                'butsDom' => $but('home'), 'butsExt' => $but('away'), 'statut' => (string) ($m['status'] ?? ''), 'journee' => (int) ($m['matchday'] ?? 0),
                'prolongation' => ($s['duration'] ?? '') === 'EXTRA_TIME',
                'tirs' => isset($s['penalties']['home'], $s['penalties']['away']) ? $s['penalties']['home'] . '-' . $s['penalties']['away'] : '',
            ];
            requete('DELETE FROM fil_matchs WHERE id = ?', [(int) $m['id']]);
            requete('INSERT INTO fil_matchs (id, comp, moment, dom, ext, fini, donnees) VALUES (?, ?, ?, ?, ?, ?, ?)', [(int) $m['id'], $comp, $moment, $donnees['dom']['id'], $donnees['ext']['id'], in_array($donnees['statut'], ['FINISHED', 'AWARDED', 'CANCELLED', 'POSTPONED'], true) ? 1 : 0, json_encode($donnees, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)]);
        }
        bd()->commit();
    }
}

/** Vrai s'il faut interroger le service : souvent pendant un match, sinon toutes les demi-heures. */
function scores_perimes(): bool
{
    $age = time() - (int) lire_reglage('foot_derniere', '0');
    if ($age >= 1680) {
        return true;
    }
    return $age >= 120 && (bool) requete('SELECT id FROM fil_matchs WHERE fini = 0 AND moment BETWEEN ? AND ? LIMIT 1', [time() - 5 * 3600, time()])->fetch();
}

function actualiser_scores(bool $force = false): void
{
    if (lire_reglage('foot_cle') === '' || (!$force && !scores_perimes()) || time() - (int) lire_reglage('foot_derniere', '0') < 20) {
        return;
    }
    $verrou = fopen(DOSSIER_DATA . '/scores.lock', 'c');
    if (!$verrou || !flock($verrou, LOCK_EX | LOCK_NB)) {
        return;
    }
    if (time() - (int) lire_reglage('foot_complete', '0') > 43200) {
        relever_matchs(-9, SCORES_APRES);
        requete('DELETE FROM fil_matchs WHERE moment < ?', [time() - SCORES_AVANT * 86400]);
        ecrire_reglage('foot_complete', (string) time());
    } else {
        relever_matchs(-2, 6);
    }
    ecrire_reglage('foot_derniere', (string) time());
    flock($verrou, LOCK_UN);
}

function connecter_football(array $d): void
{
    $cle = is_string($d['cle'] ?? null) ? trim($d['cle']) : '';
    if (!preg_match('~^\w{20,100}$~', $cle)) {
        throw new ErreurUtilisateur('Cette clé n\'a pas la bonne forme. Copiez-la en entier depuis le message de football-data.org.');
    }
    relever_matchs(-27, SCORES_APRES, $cle);
    ecrire_reglage('foot_cle', $cle);
    ecrire_reglage('foot_complete', (string) time());
    ecrire_reglage('foot_derniere', (string) time());
}

function deconnecter_football(): void
{
    requete('DELETE FROM fil_matchs');
    requete("DELETE FROM fil_reglages WHERE cle LIKE 'foot%' AND cle <> 'foot_equipes'");
}

/** Équipes suivies : identifiant => nom. */
function equipes_favorites(): array
{
    return json_decode(lire_reglage('foot_equipes', '{}'), true) ?: [];
}

function suivre_equipe(array $d): array
{
    $id = (int) ($d['id'] ?? 0);
    $e = equipes_favorites();
    unset($e[$id]);
    if ($id > 0 && !empty($d['valeur'])) {
        $e[$id] = mb_substr((string) (is_string($d['nom'] ?? null) ? $d['nom'] : ''), 0, 80);
    }
    ecrire_reglage('foot_equipes', json_encode((object) array_slice($e, -30, null, true), JSON_UNESCAPED_UNICODE));
    return ['equipes' => array_keys($e)];
}

function lister_matchs(string $filtre, int $debut, int $fin): array
{
    if (lire_reglage('foot_cle') === '') {
        return ['connecte' => false];
    }
    $favorites = array_map('intval', array_keys(equipes_favorites()));
    $ou = '1 = 1';
    $v = [];
    if (isset(COMPETITIONS[$filtre])) {
        [$ou, $v] = ['comp = ?', [$filtre]];
    } elseif ($filtre === 'favoris') {
        $liste = implode(',', $favorites ?: [0]);
        $ou = "(dom IN ($liste) OR ext IN ($liste))";
    }
    $matchs = [];
    foreach (requete("SELECT id, comp, moment, donnees FROM fil_matchs WHERE $ou AND moment >= ? AND moment < ? ORDER BY moment, id", [...$v, $debut, $fin])->fetchAll() as $m) {
        $matchs[] = ['id' => (int) $m['id'], 'comp' => $m['comp'], 'moment' => (int) $m['moment']] + json_decode($m['donnees'], true);
    }
    $presentes = requete('SELECT DISTINCT comp FROM fil_matchs')->fetchAll(PDO::FETCH_COLUMN);
    $comps = [];
    foreach (COMPETITIONS as $id => [$nom, $couleur]) {
        if (in_array($id, $presentes, true)) {
            $comps[] = ['id' => $id, 'nom' => $nom, 'couleur' => $couleur];
        }
    }
    return [
        'connecte' => true, 'competitions' => $comps, 'equipes' => $favorites, 'matchs' => $matchs,
        // Jours voisins qui ont des matchs, pour sauter les jours vides.
        'avant' => (int) requete("SELECT MAX(moment) FROM fil_matchs WHERE $ou AND moment < ?", [...$v, $debut])->fetchColumn(),
        'apres' => (int) requete("SELECT MIN(moment) FROM fil_matchs WHERE $ou AND moment >= ?", [...$v, $fin])->fetchColumn(),
        'derniere' => (int) lire_reglage('foot_derniere', '0'), 'perime' => scores_perimes(),
    ];
}

function classement(string $comp): array
{
    if (!isset(COMPETITIONS[$comp])) {
        throw new ErreurUtilisateur('Compétition inconnue.');
    }
    $garde = json_decode(lire_reglage("foot_classement_$comp", ''), true);
    if (!is_array($garde) || time() - $garde['le'] > 1800) {
        try {
            $tables = [];
            foreach (football("/competitions/$comp/standings")['standings'] ?? [] as $s) {
                if (($s['type'] ?? '') !== 'TOTAL') {
                    continue;
                }
                $lignes = array_map(fn ($l) => ['rang' => (int) ($l['position'] ?? 0), 'equipe' => equipe_publique($l['team'] ?? []), 'points' => (int) ($l['points'] ?? 0), 'joues' => (int) ($l['playedGames'] ?? 0), 'g' => (int) ($l['won'] ?? 0), 'n' => (int) ($l['draw'] ?? 0), 'p' => (int) ($l['lost'] ?? 0), 'diff' => (int) ($l['goalDifference'] ?? 0)], $s['table'] ?? []);
                $tables[] = ['groupe' => str_ireplace(['GROUP_', 'Group '], 'Groupe ', (string) ($s['group'] ?? '')), 'lignes' => $lignes];
            }
            $garde = ['le' => time(), 'tables' => $tables];
            ecrire_reglage("foot_classement_$comp", json_encode($garde, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
        } catch (ErreurUtilisateur $x) {
            if (!is_array($garde)) {
                throw $x; // sinon, l'ancien classement vaut mieux que rien
            }
        }
    }
    return $garde + ['equipes' => array_map('intval', array_keys(equipes_favorites()))];
}
