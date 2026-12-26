<?php
// Thèmes et sources ajoutés par une mise à jour du site, une seule fois.
// Changer « cle » pour lancer un nouvel ajout. Ce que l'utilisateur retire ensuite n'est jamais remis.
// « sites » : adresses dont le flux est cherché par le site lui-même, et ajoutées seulement s'il est actif.
return [
    'cle' => '2026-12-bricolage-jardinage',
    'themes' => [
        ['Bricolage', '#3F5566', [
            'flux' => [['Futura Maison', 'https://www.futura-sciences.com/rss/maison/actualites.xml']],
            'sites' => [['Système D', 'www.systemed.fr'], ['Maison & Travaux', 'www.maison-travaux.fr']],
        ]],
        ['Jardinage', '#1E7A3C', [
            'flux' => [['Jardiner Malin', 'https://www.jardiner-malin.fr/feed'], ['Gerbeaud', 'https://www.gerbeaud.com/rss.xml']],
            'sites' => [['Rustica', 'www.rustica.fr']],
        ]],
    ],
];
