<?php
// Relève automatique des flux, lancée par la tâche planifiée de l'hébergeur.
declare(strict_types=1);
if (isset($_SERVER['REMOTE_ADDR'])) {
    http_response_code(403);
    exit;
}
require __DIR__ . '/inc/base.php';
require __DIR__ . '/inc/flux.php';
if (!config()) {
    exit("Le site n'est pas encore installé.\n");
}
ecrire_reglage('tache', (string) time());
if (est_perime() || in_array('--force', $argv ?? [], true)) {
    actualiser();
}
