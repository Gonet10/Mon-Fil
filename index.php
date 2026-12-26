<?php
if (PHP_VERSION_ID < 80100) {
    header('Content-Type: text/plain; charset=utf-8');
    exit('Mon fil a besoin de PHP 8.1 ou plus. Version actuelle : ' . PHP_VERSION . '. Changez-la dans cPanel, « Sélectionner une version de PHP ».');
}
require __DIR__ . '/inc/base.php';
require __DIR__ . '/inc/pages.php';
