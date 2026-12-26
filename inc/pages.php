<?php
// Installation, connexion et page principale.
declare(strict_types=1);

entetes_securite();
header('Content-Type: text/html; charset=utf-8');

function version_fichier(string $f): string
{
    return 'static/' . $f . '?v=' . filemtime(__DIR__ . '/../static/' . $f);
}

function haut(string $titre, string $classe = ''): void
{
    ?><!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<meta name="theme-color" content="#E9EEF1">
<title><?= e($titre) ?></title>
<link rel="manifest" href="static/manifest.webmanifest">
<link rel="icon" type="image/png" href="static/icone-192.png">
<link rel="apple-touch-icon" href="static/icone-180.png">
<link rel="stylesheet" href="<?= version_fichier('style.css') ?>">
<script src="<?= version_fichier('mode.js') ?>"></script>
</head>
<body class="<?= $classe ?>">
<?php
}

function installer(array $p): void
{
    if (mb_strlen($p['passe'] ?? '') < 10) {
        throw new ErreurUtilisateur('Le mot de passe doit avoir au moins 10 caractères.');
    }
    if ($p['passe'] !== ($p['passe2'] ?? '')) {
        throw new ErreurUtilisateur('Les deux mots de passe sont différents.');
    }
    if (($p['type'] ?? '') === 'mysql') {
        $c = ['type' => 'mysql', 'hote' => trim($p['hote'] ?? '') ?: 'localhost', 'base' => trim($p['base'] ?? ''), 'utilisateur' => trim($p['utilisateur'] ?? ''), 'mot_de_passe' => $p['passe_base'] ?? ''];
        if (preg_match('~[;\s]~', $c['hote'] . $c['base'])) {
            throw new ErreurUtilisateur('Le nom de la base ou du serveur est invalide.');
        }
    } else {
        $c = ['type' => 'sqlite', 'fichier' => 'fil-' . bin2hex(random_bytes(12)) . '.sqlite'];
    }
    try {
        $pdo = ouvrir_base($c);
        creer_tables($pdo);
    } catch (PDOException $x) {
        error_log('Mon fil, installation : ' . $x->getMessage());
        throw new ErreurUtilisateur($c['type'] === 'mysql' ? 'Connexion à la base MySQL impossible. Vérifiez son nom, l\'utilisateur et le mot de passe.' : 'La base n\'a pas pu être créée dans le dossier « data ».');
    }
    if (!(int) $pdo->query('SELECT COUNT(*) FROM fil_themes')->fetchColumn()) {
        foreach (require __DIR__ . '/depart.php' as $i => [$nom, $couleur, $sources]) {
            $pdo->prepare('INSERT INTO fil_themes (nom, couleur, actif, rang) VALUES (?, ?, 1, ?)')->execute([$nom, $couleur, $i]);
            $id = (int) $pdo->lastInsertId();
            foreach ($sources as [$n, $u]) {
                $pdo->prepare('INSERT INTO fil_sources (theme_id, nom, url) VALUES (?, ?, ?)')->execute([$id, $n, $u]);
            }
        }
    }
    $pdo->exec("DELETE FROM fil_reglages WHERE cle = 'mot_de_passe'");
    $pdo->prepare("INSERT INTO fil_reglages (cle, valeur) VALUES ('mot_de_passe', ?)")->execute([password_hash($p['passe'], PASSWORD_DEFAULT)]);
    $texte = "<?php\nreturn " . var_export($c, true) . ";\n";
    // Écriture en mode « x » : une seconde installation ne peut pas écraser la première.
    $f = @fopen(FICHIER_CONFIG, 'x');
    if (!$f || fwrite($f, $texte) === false) {
        throw new ErreurUtilisateur('Le dossier « data » n\'est pas accessible en écriture.');
    }
    fclose($f);
    @chmod(FICHIER_CONFIG, 0600);
    if (function_exists('opcache_invalidate')) {
        @opcache_invalidate(FICHIER_CONFIG, true);
    }
}

$erreur = '';
$envoi = array_map(fn ($v) => is_string($v) ? $v : '', $_POST);

if (!config()) {
    $manques = [];
    foreach (['curl', 'dom', 'mbstring', 'json'] as $x) {
        if (!extension_loaded($x)) {
            $manques[] = $x;
        }
    }
    $sqlite = extension_loaded('pdo_sqlite');
    $mysql = extension_loaded('pdo_mysql');
    if (!$sqlite && !$mysql) {
        $manques[] = 'pdo_sqlite ou pdo_mysql';
    }
    if (!is_writable(DOSSIER_DATA)) {
        $erreur = 'Le dossier « data » n\'est pas accessible en écriture. Donnez-lui les droits 755 dans le gestionnaire de fichiers.';
    }
    if ($_SERVER['REQUEST_METHOD'] === 'POST' && !$manques && $erreur === '') {
        try {
            installer($envoi);
            ouvrir_connexion();
            header('Location: ./');
            exit;
        } catch (ErreurUtilisateur $x) {
            $erreur = $x->getMessage();
        }
    }
    haut('Installation de Mon fil', 'accueil');
    ?>
<main class="boite">
<h1>Mon fil</h1>
<p>Choisissez le mot de passe qui protégera votre fil. Les thèmes et les sources seront créés automatiquement.</p>
<?php if ($manques): ?><p class="alerte" role="alert">Il manque des extensions PHP : <?= e(implode(', ', $manques)) ?>. Activez-les dans cPanel, « Sélectionner une version de PHP », puis rechargez cette page.</p><?php endif ?>
<?php if ($erreur): ?><p class="alerte" role="alert"><?= e($erreur) ?></p><?php endif ?>
<form method="post">
<label>Mot de passe (10 caractères ou plus)<input type="password" name="passe" minlength="10" required autocomplete="new-password"></label>
<label>Le même, une seconde fois<input type="password" name="passe2" minlength="10" required autocomplete="new-password"></label>
<?php $m = !$sqlite || ($envoi['type'] ?? '') === 'mysql'; ?>
<details<?= $m ? ' open' : '' ?>>
<summary>Base de données</summary>
<p>Vous n'avez normalement rien à changer ici.</p>
<label>Type<select name="type"><?php if ($sqlite): ?><option value="sqlite">Automatique, dans un fichier</option><?php endif ?><?php if ($mysql): ?><option value="mysql"<?= $m ? ' selected' : '' ?>>MySQL, base créée dans cPanel</option><?php endif ?></select></label>
<label>Serveur MySQL<input name="hote" value="<?= e($envoi['hote'] ?? 'localhost') ?>"></label>
<label>Nom de la base<input name="base" value="<?= e($envoi['base'] ?? '') ?>" autocomplete="off"></label>
<label>Utilisateur<input name="utilisateur" value="<?= e($envoi['utilisateur'] ?? '') ?>" autocomplete="off"></label>
<label>Mot de passe de la base<input type="password" name="passe_base" autocomplete="off"></label>
</details>
<button class="principal"<?= $manques ? ' disabled' : '' ?>>Installer</button>
</form>
</main>
</body></html>
<?php
    exit;
}

try {
    creer_tables(bd());
    if (!est_connecte()) {
        if ($_SERVER['REQUEST_METHOD'] === 'POST') {
            $erreur = essayer_mot_de_passe($envoi['passe'] ?? '') ?? '';
            if ($erreur === '') {
                ouvrir_connexion();
                header('Location: ./');
                exit;
            }
        }
        haut('Mon fil', 'accueil');
        ?>
<main class="boite">
<h1>Mon fil</h1>
<?php if ($erreur): ?><p class="alerte" role="alert"><?= e($erreur) ?></p><?php endif ?>
<form method="post">
<label>Mot de passe<input type="password" name="passe" required autofocus autocomplete="current-password"></label>
<button class="principal">Ouvrir mon fil</button>
</form>
</main>
</body></html>
<?php
        exit;
    }
} catch (PDOException $x) {
    error_log('Mon fil : ' . $x->getMessage());
    http_response_code(500);
    haut('Mon fil', 'accueil');
    echo '<main class="boite"><h1>Mon fil</h1><p class="alerte">La base de données ne répond pas. Réessayez dans quelques minutes.</p></main></body></html>';
    exit;
}

haut('Mon fil');
?>
<div id="appli" data-jeton="<?= e(jeton_formulaire()) ?>"></div>
<noscript><p class="boite">Activez JavaScript pour afficher votre fil.</p></noscript>
<script src="<?= version_fichier('appli.js') ?>" defer></script>
</body></html>
