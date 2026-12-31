<?php
// Configuration, base de données et connexion.
declare(strict_types=1);

// Affichée en bas des réglages ; à changer à chaque mise à jour.
const VERSION = '1.16';
const DATE_VERSION = '31 décembre 2026';

const DOSSIER_DATA = __DIR__ . '/../data';
const FICHIER_CONFIG = DOSSIER_DATA . '/config.php';
const DUREE_CONNEXION = 90 * 86400;

date_default_timezone_set('Europe/Paris');
mb_internal_encoding('UTF-8');
ini_set('display_errors', '0');

class ErreurUtilisateur extends RuntimeException {}

function config(): ?array
{
    static $config = null;
    if ($config === null && is_file(FICHIER_CONFIG)) {
        $config = require FICHIER_CONFIG;
    }
    return $config;
}

function ouvrir_base(array $c): PDO
{
    $options = [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
    ];
    if ($c['type'] === 'mysql') {
        return new PDO(
            'mysql:host=' . $c['hote'] . ';dbname=' . $c['base'] . ';charset=utf8mb4',
            $c['utilisateur'],
            $c['mot_de_passe'],
            $options
        );
    }
    $pdo = new PDO('sqlite:' . DOSSIER_DATA . '/' . $c['fichier'], null, null, $options);
    $pdo->exec('PRAGMA busy_timeout = 15000');
    $pdo->exec('PRAGMA journal_mode = WAL');
    return $pdo;
}

function bd(): PDO
{
    static $pdo = null;
    return $pdo ??= ouvrir_base(config());
}

function est_mysql(PDO $pdo): bool
{
    return $pdo->getAttribute(PDO::ATTR_DRIVER_NAME) === 'mysql';
}

function requete(string $sql, array $valeurs = []): PDOStatement
{
    $r = bd()->prepare($sql);
    $r->execute($valeurs);
    return $r;
}

function creer_tables(PDO $pdo): void
{
    $id = est_mysql($pdo) ? 'INT AUTO_INCREMENT PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT';
    $fin = est_mysql($pdo) ? ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci' : '';
    $pdo->exec("CREATE TABLE IF NOT EXISTS fil_reglages (cle VARCHAR(50) PRIMARY KEY, valeur TEXT NOT NULL)$fin");
    $pdo->exec("CREATE TABLE IF NOT EXISTS fil_themes (id $id, nom VARCHAR(60) NOT NULL, couleur VARCHAR(7) NOT NULL, actif INT NOT NULL DEFAULT 1, rang INT NOT NULL DEFAULT 0)$fin");
    $pdo->exec("CREATE TABLE IF NOT EXISTS fil_sources (id $id, theme_id INT NOT NULL, nom VARCHAR(120) NOT NULL, url TEXT NOT NULL, etag VARCHAR(255) NOT NULL DEFAULT '', modifie VARCHAR(100) NOT NULL DEFAULT '', erreur VARCHAR(255) NOT NULL DEFAULT '', derniere INT NOT NULL DEFAULT 0)$fin");
    $pdo->exec("CREATE TABLE IF NOT EXISTS fil_articles (id $id, empreinte CHAR(40) NOT NULL UNIQUE, source_id INT NOT NULL, theme_id INT NOT NULL, source_nom VARCHAR(120) NOT NULL, titre TEXT NOT NULL, resume TEXT NOT NULL, contenu MEDIUMTEXT NOT NULL, recherche TEXT NOT NULL, url TEXT NOT NULL, image TEXT NOT NULL, complet INT NOT NULL DEFAULT 0, publie INT NOT NULL, lu INT NOT NULL DEFAULT 0, favori INT NOT NULL DEFAULT 0)$fin");
    $pdo->exec("CREATE TABLE IF NOT EXISTS fil_notes (id CHAR(36) PRIMARY KEY, titre TEXT NOT NULL, tag VARCHAR(100) NOT NULL, liens TEXT NOT NULL, image TEXT NOT NULL, icone TEXT NOT NULL, recherche TEXT NOT NULL, cree INT NOT NULL, modifie INT NOT NULL)$fin");
    $pdo->exec("CREATE TABLE IF NOT EXISTS fil_vignettes (id CHAR(36) PRIMARY KEY, modifie INT NOT NULL, verifie INT NOT NULL, source VARCHAR(64) NOT NULL)$fin");
    $pdo->exec("CREATE TABLE IF NOT EXISTS fil_cadres (id CHAR(36) PRIMARY KEY, image VARCHAR(16) NOT NULL, x INT NOT NULL, y INT NOT NULL, zoom INT NOT NULL)$fin");
    // Les identifiants YouTube distinguent majuscules et minuscules, ce que MySQL ignore par défaut.
    $exact = est_mysql($pdo) ? ' CHARACTER SET ascii COLLATE ascii_bin' : '';
    $pdo->exec("CREATE TABLE IF NOT EXISTS fil_chaines (id VARCHAR(24)$exact PRIMARY KEY, nom VARCHAR(120) NOT NULL, rang INT NOT NULL DEFAULT 0, derniere INT NOT NULL DEFAULT 0)$fin");
    $pdo->exec("CREATE TABLE IF NOT EXISTS fil_videos (id VARCHAR(16)$exact PRIMARY KEY, chaine VARCHAR(24)$exact NOT NULL, titre TEXT NOT NULL, texte TEXT NOT NULL, recherche TEXT NOT NULL, publie INT NOT NULL, court INT NOT NULL DEFAULT 0, vu INT NOT NULL DEFAULT 0)$fin");
    $pdo->exec("CREATE TABLE IF NOT EXISTS fil_matchs (id INT PRIMARY KEY, comp VARCHAR(8) NOT NULL, moment INT NOT NULL, dom INT NOT NULL, ext INT NOT NULL, fini INT NOT NULL, donnees TEXT NOT NULL)$fin");
    $pdo->exec("CREATE TABLE IF NOT EXISTS fil_connexions (jeton CHAR(64) PRIMARY KEY, expire INT NOT NULL)$fin");
    $pdo->exec("CREATE TABLE IF NOT EXISTS fil_essais (id $id, ip CHAR(64) NOT NULL, moment INT NOT NULL)$fin");
    // MySQL n'accepte pas IF NOT EXISTS sur un index : on ignore l'erreur s'il existe déjà.
    foreach (['publie' => 'publie', 'theme' => 'theme_id, publie', 'source' => 'source_id'] as $nom => $colonnes) {
        try {
            $pdo->exec("CREATE INDEX fil_i_$nom ON fil_articles ($colonnes)");
        } catch (PDOException) {
        }
    }
}

/** Ajoute les tables d'une nouvelle version, même si aucune page n'a encore été ouverte. */
function mettre_base_a_jour(): void
{
    if (lire_reglage('schema') !== VERSION) {
        creer_tables(bd());
        ecrire_reglage('schema', VERSION);
    }
}

function lire_reglage(string $cle, string $defaut = ''): string
{
    $v = requete('SELECT valeur FROM fil_reglages WHERE cle = ?', [$cle])->fetchColumn();
    return $v === false ? $defaut : (string) $v;
}

function ecrire_reglage(string $cle, string $valeur): void
{
    $sql = est_mysql(bd())
        ? 'INSERT INTO fil_reglages (cle, valeur) VALUES (?, ?) ON DUPLICATE KEY UPDATE valeur = VALUES(valeur)'
        : 'INSERT INTO fil_reglages (cle, valeur) VALUES (?, ?) ON CONFLICT(cle) DO UPDATE SET valeur = excluded.valeur';
    requete($sql, [$cle, $valeur]);
}

// --- Connexion ---------------------------------------------------------

function options_cookie(int $expire): array
{
    $dossier = rtrim(str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? '/')), '/') . '/';
    return ['expires' => $expire, 'path' => $dossier, 'secure' => en_https(), 'httponly' => true, 'samesite' => 'Lax'];
}

function en_https(): bool
{
    return (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https';
}

function est_connecte(): bool
{
    $jeton = $_COOKIE['monfil'] ?? '';
    if (!is_string($jeton) || strlen($jeton) !== 64) {
        return false;
    }
    return (bool) requete('SELECT 1 FROM fil_connexions WHERE jeton = ? AND expire > ?', [hash('sha256', $jeton), time()])->fetchColumn();
}

function ouvrir_connexion(): void
{
    $jeton = bin2hex(random_bytes(32));
    $expire = time() + DUREE_CONNEXION;
    requete('DELETE FROM fil_connexions WHERE expire < ?', [time()]);
    requete('INSERT INTO fil_connexions (jeton, expire) VALUES (?, ?)', [hash('sha256', $jeton), $expire]);
    setcookie('monfil', $jeton, options_cookie($expire));
    $_COOKIE['monfil'] = $jeton;
}

function fermer_connexion(): void
{
    requete('DELETE FROM fil_connexions WHERE jeton = ?', [hash('sha256', (string) ($_COOKIE['monfil'] ?? ''))]);
    setcookie('monfil', '', options_cookie(1));
}

// Jeton anti-falsification lié à la connexion, exigé pour toute modification.
function jeton_formulaire(): string
{
    return hash_hmac('sha256', 'formulaire', (string) ($_COOKIE['monfil'] ?? ''));
}

/** Vérifie le mot de passe ; renvoie un message d'erreur ou null si tout va bien. */
function essayer_mot_de_passe(string $motDePasse): ?string
{
    $ip = hash('sha256', $_SERVER['REMOTE_ADDR'] ?? '');
    requete('DELETE FROM fil_essais WHERE moment < ?', [time() - 900]);
    if ((int) requete('SELECT COUNT(*) FROM fil_essais WHERE ip = ?', [$ip])->fetchColumn() >= 8) {
        return 'Trop d\'essais. Patientez 15 minutes puis recommencez.';
    }
    if (!password_verify($motDePasse, lire_reglage('mot_de_passe'))) {
        requete('INSERT INTO fil_essais (ip, moment) VALUES (?, ?)', [$ip, time()]);
        return 'Mot de passe incorrect.';
    }
    requete('DELETE FROM fil_essais WHERE ip = ?', [$ip]);
    return null;
}

function entetes_securite(): void
{
    header("Content-Security-Policy: default-src 'self'; img-src 'self' https: data:; media-src https:; frame-src https://www.youtube-nocookie.com https://embed.windy.com https://webcams.windy.com; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
    header('X-Content-Type-Options: nosniff');
    header('Referrer-Policy: no-referrer');
    header('X-Robots-Tag: noindex, nofollow');
    header('Cache-Control: no-store');
}

function e(string $t): string
{
    return htmlspecialchars($t, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}
