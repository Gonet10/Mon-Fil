<?php
// Relève automatique des flux, lancée par la tâche planifiée de l'hébergeur.
declare(strict_types=1);
if (isset($_SERVER['REMOTE_ADDR'])) {
    http_response_code(403);
    exit;
}
require __DIR__ . '/inc/base.php';
require __DIR__ . '/inc/flux.php';
require __DIR__ . '/inc/notion.php';
require __DIR__ . '/inc/videos.php';
require __DIR__ . '/inc/scores.php';
if (!config()) {
    exit("Le site n'est pas encore installé.\n");
}
mettre_base_a_jour();
ecrire_reglage('tache', (string) time());
if (est_perime() || in_array('--force', $argv ?? [], true)) {
    actualiser();
}
if (videos_perimees()) {
    relever_videos();
}
try {
    actualiser_scores();
} catch (ErreurUtilisateur) {
    // Nouvel essai au prochain passage.
}
entretenir_notes(240);
