<?php
// Section Météo : prévisions Open-Meteo, carte et webcams Windy.
declare(strict_types=1);

const WEBCAMS_RAYON = 60;   // km autour du lieu choisi
const WEBCAMS_MAX = 12;

/** Lit une adresse qui répond en JSON ; renvoie [code, données]. */
function lire_json(string $url, array $entetes = []): array
{
    $r = telecharger([['url' => $url, 'entetes' => $entetes]])[0];
    $d = json_decode($r['corps'], true);
    return [$r['code'], is_array($d) ? $d : null];
}

function lieu_meteo(): ?array
{
    $l = json_decode(lire_reglage('meteo_lieu', ''), true);
    return is_array($l) ? $l : null;
}

function chercher_lieux(string $q): array
{
    if (mb_strlen(trim($q)) < 2) {
        return ['lieux' => []];
    }
    [$code, $d] = lire_json((config()['geocodage'] ?? 'https://geocoding-api.open-meteo.com') . '/v1/search?' . http_build_query(['name' => trim($q), 'count' => 8, 'language' => 'fr', 'countryCode' => 'FR']));
    if ($code !== 200) {
        throw new ErreurUtilisateur('La recherche de communes ne répond pas. Réessayez dans un instant.');
    }
    return ['lieux' => array_map(fn ($l) => ['nom' => (string) ($l['name'] ?? ''), 'detail' => implode(', ', array_filter([$l['postcodes'][0] ?? '', $l['admin2'] ?? ''])), 'lat' => (float) ($l['latitude'] ?? 0), 'lon' => (float) ($l['longitude'] ?? 0)], $d['results'] ?? [])];
}

function choisir_lieu(array $d): void
{
    $lat = is_numeric($d['lat'] ?? null) ? (float) $d['lat'] : 999;
    $lon = is_numeric($d['lon'] ?? null) ? (float) $d['lon'] : 999;
    if (abs($lat) > 85 || abs($lon) > 180) {
        throw new ErreurUtilisateur('Lieu inconnu.');
    }
    ecrire_reglage('meteo_lieu', json_encode(['nom' => texte_requis($d, 'nom', 80), 'lat' => round($lat, 4), 'lon' => round($lon, 4)], JSON_UNESCAPED_UNICODE));
    requete("DELETE FROM fil_reglages WHERE cle IN ('meteo_previsions', 'meteo_avis', 'meteo_choix', 'meteo_images')");
}

/** Lever et coucher d'un jour (formules de la NOAA, bord supérieur du soleil à l'horizon) ; null si le soleil ne se lève ou ne se couche pas. */
function soleil_du(int $minuit, float $lat, float $lon): ?array
{
    $r = [];
    foreach ([-1, 1] as $sens) {
        $t = $minuit + 43200; // affiné à chaque tour
        for ($i = 0; $i < 3; $i++) {
            $T = ($t / 86400 + 2440587.5 - 2451545) / 36525;
            $l = deg2rad(fmod(280.46646 + $T * (36000.76983 + $T * 0.0003032), 360));
            $m = deg2rad(357.52911 + $T * (35999.05029 - 0.0001537 * $T));
            $e = 0.016708634 - $T * 0.000042037;
            $c = sin($m) * (1.914602 - $T * 0.004817) + sin(2 * $m) * 0.019993 + sin(3 * $m) * 0.000289;
            $o = deg2rad(125.04 - 1934.136 * $T);
            $vraie = $l + deg2rad($c - 0.00569 - 0.00478 * sin($o));
            $ob = deg2rad(23.439291 - 0.0130042 * $T + 0.00256 * cos($o));
            $d = asin(sin($ob) * sin($vraie));
            $y = tan($ob / 2) ** 2;
            $eq = 240 * rad2deg($y * sin(2 * $l) - 2 * $e * sin($m) + 4 * $e * $y * sin($m) * cos(2 * $l) - 0.5 * $y * $y * sin(4 * $l) - 1.25 * $e * $e * sin(2 * $m));
            $cos = (sin(deg2rad(-0.833)) - sin(deg2rad($lat)) * sin($d)) / (cos(deg2rad($lat)) * cos($d));
            if (abs($cos) > 1) {
                return null;
            }
            $t = $minuit + 43200 - $lon * 240 - $eq + $sens * 240 * rad2deg(acos($cos));
        }
        $r[] = (int) round($t);
    }
    return $r;
}

/** Lever, coucher et durée du jour, avec l'écart depuis la veille en secondes. */
function soleil(array $lieu): ?array
{
    $minuit = (int) strtotime((new DateTimeImmutable('now', new DateTimeZone('Europe/Paris')))->format('Y-m-d') . ' 00:00:00 UTC');
    $a = soleil_du($minuit, $lieu['lat'], $lieu['lon']);
    $h = soleil_du($minuit - 86400, $lieu['lat'], $lieu['lon']);
    return $a && $h ? ['lever' => $a[0], 'coucher' => $a[1], 'duree' => $a[1] - $a[0], 'ecart' => ($a[1] - $a[0]) - ($h[1] - $h[0])] : null;
}

/** Prévisions gardées 20 minutes ; en cas de panne, les dernières connues restent affichées. */
function previsions(bool $force): array
{
    $lieu = lieu_meteo();
    if (!$lieu) {
        return ['lieu' => null];
    }
    $garde = json_decode(lire_reglage('meteo_previsions', ''), true);
    $age = is_array($garde) ? time() - $garde['le'] : PHP_INT_MAX;
    if ($age > 1200 || ($force && $age > 30)) {
        [$code, $d] = lire_json((config()['openmeteo'] ?? 'https://api.open-meteo.com') . '/v1/forecast?' . http_build_query([
            'latitude' => $lieu['lat'], 'longitude' => $lieu['lon'], 'timezone' => 'Europe/Paris', 'forecast_days' => 5,
            'current' => 'temperature_2m,apparent_temperature,relative_humidity_2m,is_day,weather_code,wind_speed_10m,wind_direction_10m',
            'daily' => 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_gusts_10m_max',
        ]));
        $c = $d['current'] ?? null;
        $j = $d['daily'] ?? null;
        if ($code === 200 && is_array($c) && isset($j['time'])) {
            $jours = [];
            foreach ($j['time'] as $i => $date) {
                $jours[] = [
                    'date' => $date, 'code' => (int) ($j['weather_code'][$i] ?? 3), 'min' => (int) round($j['temperature_2m_min'][$i] ?? 0), 'max' => (int) round($j['temperature_2m_max'][$i] ?? 0),
                    'pluie' => isset($j['precipitation_probability_max'][$i]) ? (int) $j['precipitation_probability_max'][$i] : null, 'mm' => round((float) ($j['precipitation_sum'][$i] ?? 0), 1), 'rafales' => (int) round($j['wind_gusts_10m_max'][$i] ?? 0),
                ];
            }
            $garde = ['le' => time(), 'jours' => $jours, 'actuel' => [
                'code' => (int) ($c['weather_code'] ?? 3), 'jour' => (int) ($c['is_day'] ?? 1), 'temperature' => (int) round($c['temperature_2m'] ?? 0), 'ressenti' => (int) round($c['apparent_temperature'] ?? 0),
                'humidite' => (int) ($c['relative_humidity_2m'] ?? 0), 'vent' => (int) round($c['wind_speed_10m'] ?? 0), 'direction' => ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'][(int) round(($c['wind_direction_10m'] ?? 0) / 45) % 8],
            ]];
            ecrire_reglage('meteo_previsions', json_encode($garde));
        } elseif (!is_array($garde)) {
            throw new ErreurUtilisateur('Open-Meteo ne répond pas. Réessayez dans un instant.');
        }
    }
    return ['lieu' => $lieu, 'soleil' => soleil($lieu)] + $garde;
}

// --- Vigilance -----------------------------------------------------------
// Vigilance de Météo-France par département, relayée par MeteoAlarm.

const PHENOMENES = ['wind' => 'Vent', 'rain-flood' => 'Pluie-inondation', 'rain' => 'Pluie', 'flooding' => 'Crues', 'thunderstorm' => 'Orages', 'snow-ice' => 'Neige-verglas', 'low-temperature' => 'Grand froid', 'high-temperature' => 'Canicule', 'avalanches' => 'Avalanches', 'coastalevent' => 'Vagues-submersion', 'fog' => 'Brouillard', 'forest-fire' => 'Feux de forêt'];

function nom_simple(string $nom): string
{
    $nom = strtr(mb_strtolower($nom), ['à' => 'a', 'â' => 'a', 'é' => 'e', 'è' => 'e', 'ê' => 'e', 'ë' => 'e', 'î' => 'i', 'ï' => 'i', 'ô' => 'o', 'û' => 'u', 'ù' => 'u', 'ç' => 'c']);
    return preg_replace('~[^a-z]~', '', $nom);
}

/** Avis encore valables pour un département, lus dans le flux MeteoAlarm ; null si le flux est illisible. */
function lire_avis(string $xml, string $departement): ?array
{
    $doc = @simplexml_load_string($xml, null, LIBXML_NONET | LIBXML_COMPACT);
    if (!$doc || $doc->getName() !== 'feed') {
        return null;
    }
    $avis = [];
    foreach ($doc->entry as $e) {
        $cap = $e->children('urn:oasis:names:tc:emergency:cap:1.2');
        $niveau = ['Moderate' => 1, 'Severe' => 2, 'Extreme' => 3][(string) $cap->severity] ?? 0;
        $fin = (int) strtotime((string) $cap->expires);
        if (!$niveau || $fin <= time() || (string) $cap->status !== 'Actual' || (string) $cap->message_type === 'Cancel' || nom_simple((string) $cap->areaDesc) !== nom_simple($departement)) {
            continue;
        }
        $type = strtolower(preg_replace('~^\w+ | warning$~i', '', (string) $cap->event));
        $avis[] = ['type' => isset(PHENOMENES[$type]) ? $type : 'autre', 'nom' => PHENOMENES[$type] ?? 'Phénomène dangereux', 'niveau' => $niveau, 'debut' => (int) strtotime((string) $cap->onset), 'fin' => $fin, 'emis' => (int) strtotime((string) $cap->sent)];
    }
    // Pour un même phénomène et un même moment, le bulletin le plus récent remplace les précédents.
    return array_values(array_filter($avis, function ($a) use ($avis) {
        foreach ($avis as $b) {
            if ($b['nom'] === $a['nom'] && $b['emis'] > $a['emis'] + 600 && $b['debut'] <= max($a['debut'], $b['emis']) && $b['fin'] >= $a['fin']) {
                return false;
            }
        }
        return true;
    }));
}

/** Vigilance en cours et à venir ; « connue » vaut false quand la source ne répond plus depuis une heure. */
function vigilance(): array
{
    $lieu = lieu_requis();
    $inconnue = ['connue' => false];
    if (empty($lieu['departement'])) {
        [, $d] = lire_json((config()['geo'] ?? 'https://geo.api.gouv.fr') . '/communes?' . http_build_query(['lat' => $lieu['lat'], 'lon' => $lieu['lon'], 'fields' => 'departement']));
        $nom = $d[0]['departement']['nom'] ?? null;
        if (!is_string($nom) || $nom === '') {
            return $inconnue;
        }
        $lieu['departement'] = $nom;
        ecrire_reglage('meteo_lieu', json_encode($lieu, JSON_UNESCAPED_UNICODE));
    }
    $garde = json_decode(lire_reglage('meteo_avis', ''), true) ?: ['le' => 0, 'essai' => 0, 'avis' => []];
    if (time() - $garde['le'] > 600 && time() - $garde['essai'] > 60) {
        $garde['essai'] = time();
        $r = telecharger([['url' => (config()['meteoalarm'] ?? 'https://feeds.meteoalarm.org') . '/feeds/meteoalarm-legacy-atom-france', 'max' => 12000000]])[0];
        $avis = $r['code'] === 200 ? lire_avis($r['corps'], $lieu['departement']) : null;
        if ($avis !== null) {
            $garde = ['le' => time(), 'essai' => time(), 'avis' => $avis];
        }
        ecrire_reglage('meteo_avis', json_encode($garde, JSON_UNESCAPED_UNICODE));
    }
    if (time() - $garde['le'] > 3600) {
        return $inconnue;
    }
    // En cours d'abord, puis à venir ; les plus graves en tête.
    $avis = array_values(array_filter($garde['avis'], fn ($a) => $a['fin'] > time()));
    // Une alerte qui se prolonge au même niveau ne fait qu'une pastille.
    usort($avis, fn ($a, $b) => $a['debut'] <=> $b['debut']);
    $suite = [];
    foreach ($avis as $a) {
        $cle = $a['type'] . $a['niveau'];
        if (isset($suite[$cle]) && $a['debut'] <= $suite[$cle]['fin']) {
            $suite[$cle]['fin'] = max($suite[$cle]['fin'], $a['fin']);
            $suite[$cle]['emis'] = max($suite[$cle]['emis'], $a['emis']);
        } elseif (isset($suite[$cle])) {
            $suite[$cle . $a['debut']] = $a;
        } else {
            $suite[$cle] = $a;
        }
    }
    $avis = array_values($suite);
    usort($avis, fn ($a, $b) => [$a['debut'] > time(), $b['niveau'], $a['debut']] <=> [$b['debut'] > time(), $a['niveau'], $b['debut']]);
    return ['connue' => true, 'departement' => $lieu['departement'], 'avis' => $avis];
}

// --- Webcams -----------------------------------------------------------

function windy(array $demande, ?string $cle = null): array
{
    [$code, $d] = lire_json((config()['windy'] ?? 'https://api.windy.com') . '/webcams/api/v3/webcams?' . http_build_query($demande + ['include' => 'images,location,player,urls', 'lang' => 'fr']), ['x-windy-api-key: ' . ($cle ?? lire_reglage('windy_cle'))]);
    if ($code === 200 && is_array($d)) {
        return $d['webcams'] ?? [];
    }
    error_log("Mon fil, webcams Windy : $code " . json_encode($d));
    throw new ErreurUtilisateur(in_array($code, [401, 403], true) ? 'Windy refuse la clé. Vérifiez-la ; une clé toute neuve met parfois quelques minutes à fonctionner.' : ($code === 429 ? 'Windy reçoit trop de demandes. Réessayez dans quelques minutes.' : 'Windy ne répond pas. Réessayez dans un instant.'));
}

function webcam_publique(array $w, array $lieu): array
{
    $lat = deg2rad((float) ($w['location']['latitude'] ?? $lieu['lat']));
    $lon = deg2rad((float) ($w['location']['longitude'] ?? $lieu['lon']));
    $a = sin(($lat - deg2rad($lieu['lat'])) / 2) ** 2 + cos($lat) * cos(deg2rad($lieu['lat'])) * sin(($lon - deg2rad($lieu['lon'])) / 2) ** 2;
    $sur = fn (mixed $u): string => is_string($u) && preg_match('~^https://([\w-]+\.)*windy\.com/~', $u) ? $u : '';
    $lecteur = is_array($w['player'] ?? null) ? $w['player'] : [];
    return [
        'id' => (int) $w['webcamId'], 'titre' => (string) ($w['title'] ?? 'Webcam'), 'ville' => (string) ($w['location']['city'] ?? ''), 'distance' => (int) round(12742 * asin(min(1, sqrt($a)))),
        'image' => $sur($w['images']['current']['preview'] ?? ''), 'le' => (int) strtotime((string) ($w['lastUpdatedOn'] ?? '')), 'lecteur' => $sur($lecteur['day'] ?? ''),
        'page' => $sur($w['urls']['detail'] ?? '') ?: 'https://www.windy.com/webcams/' . (int) $w['webcamId'],
    ];
}

function lieu_requis(): array
{
    return lieu_meteo() ?? throw new ErreurUtilisateur('Choisissez d\'abord votre commune.');
}

/** Webcams autour du lieu, les plus proches d'abord. */
function webcams_proches(?string $cle = null): array
{
    $lieu = lieu_requis();
    $l = array_map(fn ($w) => webcam_publique($w, $lieu), array_filter(windy(['nearby' => "{$lieu['lat']},{$lieu['lon']}," . WEBCAMS_RAYON, 'limit' => 50], $cle), fn ($w) => ($w['status'] ?? 'active') === 'active'));
    usort($l, fn ($a, $b) => $a['distance'] <=> $b['distance']);
    return $l;
}

function connecter_windy(array $d): void
{
    $cle = is_string($d['cle'] ?? null) ? trim($d['cle']) : '';
    if (!preg_match('~^[\w-]{20,120}$~', $cle)) {
        throw new ErreurUtilisateur('Cette clé n\'a pas la bonne forme. Copiez-la en entier depuis Windy.');
    }
    $proches = webcams_proches($cle);
    ecrire_reglage('windy_cle', $cle);
    ecrire_reglage('meteo_choix', json_encode(array_column(array_slice($proches, 0, 4), 'id')));
    requete("DELETE FROM fil_reglages WHERE cle = 'meteo_images'");
}

function webcams_choisies(): array
{
    if (lire_reglage('windy_cle') === '') {
        return ['connecte' => false, 'webcams' => []];
    }
    $lieu = lieu_requis();
    $choix = json_decode(lire_reglage('meteo_choix', ''), true);
    if (!is_array($choix)) {
        $choix = array_column(array_slice(webcams_proches(), 0, 4), 'id');
        ecrire_reglage('meteo_choix', json_encode($choix));
    }
    // Les adresses d'images de Windy expirent au bout de 10 minutes.
    $garde = json_decode(lire_reglage('meteo_images', ''), true);
    if ($choix && (!is_array($garde) || time() - $garde['le'] > 240)) {
        $l = array_column(array_map(fn ($w) => webcam_publique($w, $lieu), windy(['webcamIds' => implode(',', $choix), 'limit' => 50])), null, 'id');
        $garde = ['le' => time(), 'webcams' => array_values(array_filter(array_map(fn ($id) => $l[$id] ?? null, $choix)))];
        ecrire_reglage('meteo_images', json_encode($garde, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
    }
    return ['connecte' => true, 'webcams' => $choix ? $garde['webcams'] : []];
}

function choisir_webcams(array $d): void
{
    $ids = array_values(array_unique(array_filter(array_map('intval', is_array($d['ids'] ?? null) ? $d['ids'] : []))));
    if (count($ids) > WEBCAMS_MAX) {
        throw new ErreurUtilisateur('Choisissez ' . WEBCAMS_MAX . ' webcams au plus.');
    }
    ecrire_reglage('meteo_choix', json_encode($ids));
    requete("DELETE FROM fil_reglages WHERE cle = 'meteo_images'");
}

function deconnecter_windy(): void
{
    requete("DELETE FROM fil_reglages WHERE cle IN ('windy_cle', 'meteo_choix', 'meteo_images')");
}
