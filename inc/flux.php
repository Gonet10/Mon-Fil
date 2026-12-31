<?php
// Téléchargement, lecture et enregistrement des flux RSS et Atom.
declare(strict_types=1);

const TAILLE_MAX = 6 * 1024 * 1024;
const AGENT = 'Mozilla/5.0 (compatible; MonFil/1.0; lecteur RSS personnel)';

// --- Téléchargement ----------------------------------------------------

/** Refuse tout ce qui n'est pas une adresse web publique. Renvoie [hôte, port, ip]. */
function verifier_adresse(string $url): array
{
    $p = parse_url($url);
    $schema = strtolower($p['scheme'] ?? '');
    $hote = $p['host'] ?? '';
    if (!in_array($schema, ['http', 'https'], true) || $hote === '' || isset($p['user'])) {
        throw new ErreurUtilisateur('Adresse invalide.');
    }
    $port = $p['port'] ?? ($schema === 'https' ? 443 : 80);
    $ip = filter_var(trim($hote, '[]'), FILTER_VALIDATE_IP) ? trim($hote, '[]') : gethostbyname($hote);
    if (!filter_var($ip, FILTER_VALIDATE_IP)) {
        throw new ErreurUtilisateur('Site introuvable.');
    }
    $public = filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE);
    if (!$public && empty(config()['reseau_local'])) {
        throw new ErreurUtilisateur('Adresse non autorisée.');
    }
    return [$hote, $port, $ip];
}

function resoudre_lien(string $lien, string $base): string
{
    $lien = trim($lien);
    if ($lien === '' || preg_match('~^[a-z][a-z0-9+.-]*:~i', $lien)) {
        return $lien;
    }
    $b = parse_url($base);
    if (empty($b['host'])) {
        return '';
    }
    $schema = $b['scheme'] ?? 'https';
    $racine = $schema . '://' . $b['host'] . (isset($b['port']) ? ':' . $b['port'] : '');
    if (str_starts_with($lien, '//')) {
        return $schema . ':' . $lien;
    }
    if ($lien[0] === '/') {
        return $racine . $lien;
    }
    $chemin = $b['path'] ?? '/';
    if ($lien[0] === '?' || $lien[0] === '#') {
        return $racine . $chemin . $lien;
    }
    return $racine . substr($chemin, 0, (int) strrpos($chemin, '/') + 1) . $lien;
}

/**
 * Télécharge plusieurs adresses en parallèle en suivant les redirections.
 * $demandes : clé => ['url', 'etag', 'modifie'] ; résultat : clé => ['code', 'corps', 'url', 'etag', 'modifie', 'erreur'].
 */
function telecharger(array $demandes): array
{
    $resultats = [];
    for ($tour = 0; $tour < 6 && $demandes; $tour++) {
        $multi = curl_multi_init();
        $lots = [];
        $corps = [];
        $entetes = [];
        foreach ($demandes as $cle => $d) {
            try {
                [$hote, $port, $ip] = verifier_adresse($d['url']);
            } catch (ErreurUtilisateur $x) {
                $resultats[$cle] = ['code' => 0, 'corps' => '', 'url' => $d['url'], 'etag' => '', 'modifie' => '', 'erreur' => $x->getMessage()];
                continue;
            }
            $corps[$cle] = '';
            $entetes[$cle] = [];
            $max = $d['max'] ?? TAILLE_MAX;
            $c = curl_init($d['url']);
            $envoi = ['Accept: application/rss+xml, application/atom+xml, application/xml;q=0.9, text/html;q=0.8, */*;q=0.5', 'Accept-Language: fr'];
            if (!empty($d['etag'])) {
                $envoi[] = 'If-None-Match: ' . $d['etag'];
            }
            if (!empty($d['modifie'])) {
                $envoi[] = 'If-Modified-Since: ' . $d['modifie'];
            }
            $envoi = array_merge($envoi, $d['entetes'] ?? []);
            curl_setopt_array($c, [
                CURLOPT_RESOLVE => [$hote . ':' . $port . ':' . (str_contains($ip, ':') ? "[$ip]" : $ip)],
                CURLOPT_CONNECTTIMEOUT => 8,
                CURLOPT_TIMEOUT => 20,
                CURLOPT_ENCODING => '',
                CURLOPT_USERAGENT => AGENT,
                CURLOPT_HTTPHEADER => $envoi,
                CURLOPT_PROTOCOLS => CURLPROTO_HTTP | CURLPROTO_HTTPS,
                CURLOPT_HEADERFUNCTION => function ($c, string $ligne) use (&$entetes, $cle): int {
                    if (str_contains($ligne, ':')) {
                        [$n, $v] = explode(':', $ligne, 2);
                        $entetes[$cle][strtolower(trim($n))] = trim($v);
                    }
                    return strlen($ligne);
                },
                CURLOPT_WRITEFUNCTION => function ($c, string $bout) use (&$corps, $cle, $max): int {
                    $corps[$cle] .= $bout;
                    return strlen($corps[$cle]) > $max ? 0 : strlen($bout);
                },
            ]);
            curl_multi_add_handle($multi, $c);
            $lots[$cle] = $c;
        }
        do {
            $etat = curl_multi_exec($multi, $actifs);
            if ($actifs) {
                curl_multi_select($multi, 1.0);
            }
        } while ($actifs && $etat === CURLM_OK);
        // Les codes d'erreur ne sont fiables qu'après lecture des messages.
        $codes = [];
        while ($m = curl_multi_info_read($multi)) {
            $codes[spl_object_id($m['handle'])] = $m['result'];
        }
        $suite = [];
        foreach ($lots as $cle => $c) {
            $code = (int) curl_getinfo($c, CURLINFO_RESPONSE_CODE);
            $url = $demandes[$cle]['url'];
            $lieu = $entetes[$cle]['location'] ?? '';
            if (in_array($code, [301, 302, 303, 307, 308], true) && $lieu !== '') {
                $suite[$cle] = ['url' => resoudre_lien($lieu, $url)] + array_diff_key($demandes[$cle], ['entetes' => 1]);
            } else {
                $echec = $codes[spl_object_id($c)] ?? CURLE_OK;
                $erreur = '';
                if ($echec === CURLE_OPERATION_TIMEDOUT) {
                    $erreur = 'Le site met trop de temps à répondre.';
                } elseif ($echec !== CURLE_OK) {
                    $erreur = 'Connexion au site impossible.';
                } elseif ($code >= 400) {
                    $erreur = in_array($code, [401, 403, 429], true) ? "Le site refuse l'accès ($code)." : "Le site renvoie une erreur ($code).";
                }
                $resultats[$cle] = ['code' => $code, 'corps' => $corps[$cle], 'url' => $url, 'etag' => $entetes[$cle]['etag'] ?? '', 'modifie' => $entetes[$cle]['last-modified'] ?? '', 'erreur' => $erreur];
            }
            curl_multi_remove_handle($multi, $c);
        }
        curl_multi_close($multi);
        $demandes = $suite;
    }
    foreach ($demandes as $cle => $d) {
        $resultats[$cle] = ['code' => 0, 'corps' => '', 'url' => $d['url'], 'etag' => '', 'modifie' => '', 'erreur' => 'Trop de redirections.'];
    }
    return $resultats;
}

// --- Lecture du flux ---------------------------------------------------

function charger_xml(string $corps): ?DOMDocument
{
    $corps = ltrim($corps, "\xEF\xBB\xBF \t\r\n");
    if ($corps === '' || $corps[0] !== '<') {
        return null;
    }
    $avant = libxml_use_internal_errors(true);
    $doc = new DOMDocument();
    $doc->recover = true;
    $ok = $doc->loadXML($corps, LIBXML_NONET | LIBXML_NOCDATA | LIBXML_COMPACT);
    libxml_clear_errors();
    libxml_use_internal_errors($avant);
    $racine = $ok ? $doc->documentElement : null;
    return $racine && in_array(strtolower($racine->localName), ['rss', 'rdf', 'feed'], true) ? $doc : null;
}

function valeur(DOMXPath $x, DOMNode $n, string $chemin): string
{
    return trim((string) $x->evaluate("string($chemin)", $n));
}

/** Renvoie ['titre' => ..., 'articles' => [...]] ou null si ce n'est pas un flux. */
function lire_flux(string $corps, string $urlFlux): ?array
{
    $doc = charger_xml($corps);
    if (!$doc) {
        return null;
    }
    $x = new DOMXPath($doc);
    $l = fn (string $nom): string => "*[local-name()='$nom']";
    $titre = valeur($x, $doc, "/*/{$l('channel')}/{$l('title')} | /*[local-name()='feed']/{$l('title')}");
    $articles = [];
    foreach ($x->query("//{$l('item')} | /*/{$l('entry')}") as $n) {
        $lien = valeur($x, $n, "{$l('link')}[not(@href)][normalize-space()]");
        if ($lien === '') {
            $lien = valeur($x, $n, "{$l('link')}[@rel='alternate' or not(@rel)]/@href");
        }
        $id = valeur($x, $n, "{$l('guid')} | {$l('id')}");
        if ($lien === '' && preg_match('~^https?://~', $id)) {
            $lien = $id;
        }
        $lien = resoudre_lien($lien, $urlFlux);
        $t = texte_simple(valeur($x, $n, "{$l('title')}[namespace-uri()!='http://search.yahoo.com/mrss/']"));
        if ($t === '' || !preg_match('~^https?://~i', $lien)) {
            continue;
        }
        $description = valeur($x, $n, "{$l('description')}[namespace-uri()!='http://search.yahoo.com/mrss/'] | {$l('summary')}");
        $contenu = valeur($x, $n, "{$l('encoded')}");
        if ($contenu === '') {
            $noeud = $x->query("{$l('content')}[namespace-uri()='http://www.w3.org/2005/Atom']", $n)->item(0);
            if ($noeud instanceof DOMElement) {
                $contenu = trim($noeud->textContent);
                if ($noeud->getAttribute('type') === 'xhtml') {
                    $contenu = '';
                    foreach ($noeud->childNodes as $enfant) {
                        $contenu .= $doc->saveXML($enfant);
                    }
                }
            }
        }
        $date = '';
        foreach (['pubDate', 'published', 'date', 'updated'] as $champ) {
            $date = $date ?: valeur($x, $n, $l($champ));
        }
        $moment = $date !== '' ? strtotime($date) : false;
        $moment = $moment ? min($moment, time()) : time();
        $image = trouver_image($x, $n, $contenu, $description, $lien);
        $propre = nettoyer_html($contenu !== '' ? $contenu : $description, $lien, $image);
        $texte = texte_simple($propre);
        $resume = texte_simple($description) ?: $texte;
        $resume = trim(preg_replace([
            '~\s*(L[\'’]article|Cet article|The post)\s.{3,300}?(est apparu en premier sur|appeared first on).*$~su',
            '~\s*\(?(Lire la suite|Lire plus|Continuer la lecture)\)?\s*(…|\.{3}|→|»)?\s*$~iu',
        ], '', $resume) ?? $resume);
        $coupe = (bool) preg_match('~il (vous )?reste[^.]{0,20}\d+[^.]{0,5}%~iu', $texte);
        $articles[] = [
            'empreinte' => sha1(preg_replace('~#.*$|[?&](utm_[^&]+|xtor=[^&]+)~', '', $lien)),
            'titre' => mb_substr($t, 0, 400),
            'resume' => couper($resume, 230),
            'contenu' => $propre,
            'url' => $lien,
            'image' => $image,
            'publie' => $moment,
            // Un article est jugé complet si le flux en donne nettement plus qu'un résumé.
            'complet' => !$coupe && mb_strlen($texte) > 900 && mb_strlen($texte) > 1.6 * mb_strlen($resume) ? 1 : 0,
        ];
    }
    return ['titre' => texte_simple($titre), 'articles' => $articles];
}

function trouver_image(DOMXPath $x, DOMNode $n, string $contenu, string $description, string $lien): string
{
    $candidats = [];
    foreach ($x->query(".//*[local-name()='content' or local-name()='thumbnail'][@url]", $n) as $m) {
        $type = $m->getAttribute('type') . $m->getAttribute('medium');
        $url = $m->getAttribute('url');
        if ($m->localName === 'thumbnail' || str_contains($type, 'image') || ($type === '' && preg_match('~\.(jpe?g|png|webp|avif|gif)~i', $url))) {
            // La plus large jusqu'à 1600 px ; la vignette seulement à défaut.
            $largeur = (int) $m->getAttribute('width') ?: ($m->localName === 'thumbnail' ? 1 : 600);
            $candidats[$largeur > 1600 ? 2 : $largeur] ??= $url;
        }
    }
    krsort($candidats);
    foreach ($x->query("*[local-name()='enclosure'][starts-with(@type,'image')]/@url", $n) as $a) {
        $candidats[] = $a->value;
    }
    foreach ([$contenu, $description] as $html) {
        if (preg_match_all('~<img\b[^>]*>~i', $html, $balises)) {
            foreach ($balises[0] as $b) {
                if (!preg_match('~\b(width|height)=["\']?1["\'\s>]~i', $b) && preg_match('~\ssrc=["\']([^"\']+)~i', $b, $s) && !preg_match('~emoji|smil|pixel|gravatar|\.svg~i', $s[1])) {
                    $candidats[] = html_entity_decode($s[1], ENT_QUOTES | ENT_HTML5);
                    break;
                }
            }
        }
    }
    foreach ($candidats as $c) {
        $c = image_sure($c, $lien);
        if ($c !== '') {
            return $c;
        }
    }
    return '';
}

function image_sure(string $url, string $base): string
{
    $url = preg_replace('~^http://~i', 'https://', resoudre_lien($url, $base));
    return preg_match('~^https://[^\s"\'<>]+$~i', $url) ? $url : '';
}

/**
 * Certaines sources codent leurs balises deux fois : « <p> » s'afficherait alors en toutes lettres.
 * On rétablit les balises connues, sauf dans les extraits de code où elles sont voulues.
 */
function retablir_balises(string $html): string
{
    if (!preg_match('~&(amp;)*(lt|#0*60|#x0*3c);~i', $html)) {
        return $html;
    }
    $noms = 'p|br|hr|div|span|section|article|header|footer|aside|main|strong|b|em|i|u|s|small|big|mark|font|center|a|img|picture|source|figure|figcaption|h[1-6]|ul|ol|li|dl|dt|dd|blockquote|q|cite|table|thead|tbody|tfoot|tr|td|th|sub|sup|iframe|video|audio|script|style|noscript|button|form|input|label|svg|path|time|abbr';
    $lt = '&(?:amp;)*(?:lt|\#0*60|\#x0*3c);';
    $gt = '(?:&(?:amp;)*(?:gt|\#0*62|\#x0*3e);|>)';
    $morceaux = preg_split('~(<(?:code|pre)\b.*?</(?:code|pre)>)~is', $html, -1, PREG_SPLIT_DELIM_CAPTURE);
    foreach ($morceaux as $i => $m) {
        if ($i % 2) {
            continue;
        }
        $m = preg_replace("~$lt!--.*?--$gt~is", '', $m) ?? $m;
        $m = preg_replace_callback("~$lt(/?(?:$noms)(?:\s(?:(?!$lt)[^<>])*?)?\s*/?)$gt~i", function (array $t): string {
            $dedans = $t[1];
            for ($n = 0; $n < 3 && str_contains($dedans, '&'); $n++) {
                $dedans = htmlspecialchars_decode($dedans, ENT_QUOTES | ENT_HTML5);
            }
            return '<' . str_replace(['<', '>'], '', $dedans) . '>';
        }, $m) ?? $m;
        // Balise restée ouverte parce que la source a coupé son résumé au milieu.
        $morceaux[$i] = $i === count($morceaux) - 1 ? (preg_replace("~$lt/?(?:$noms)(?:\s(?:(?!$gt)[^<>])*)?(…|\.{3})?\s*$~iu", '', $m) ?? $m) : $m;
    }
    return implode('', $morceaux);
}

function texte_simple(string $html): string
{
    $html = retablir_balises($html);
    $t = preg_replace(['~<(script|style)\b.*?</\1>~is', '~</?(p|br|div|li|h\d|figure|figcaption|blockquote|tr)\b[^>]*>~i'], ' ', $html) ?? $html;
    $t = html_entity_decode(strip_tags($t), ENT_QUOTES | ENT_HTML5, 'UTF-8');
    $t = mb_scrub($t);
    return trim(preg_replace('~\s+~u', ' ', $t) ?? $t);
}

function couper(string $t, int $max): string
{
    if (mb_strlen($t) <= $max) {
        return $t;
    }
    $t = mb_substr($t, 0, $max);
    return rtrim(mb_substr($t, 0, mb_strrpos($t, ' ') ?: $max), ' ,;:.') . '…';
}

function normaliser(string $t): string
{
    $t = mb_strtolower($t);
    $t = strtr($t, ['œ' => 'oe', 'æ' => 'ae', '’' => "'", 'à' => 'a', 'â' => 'a', 'ä' => 'a', 'á' => 'a', 'ã' => 'a', 'ç' => 'c', 'é' => 'e', 'è' => 'e', 'ê' => 'e', 'ë' => 'e', 'î' => 'i', 'ï' => 'i', 'í' => 'i', 'ô' => 'o', 'ö' => 'o', 'ó' => 'o', 'ù' => 'u', 'û' => 'u', 'ü' => 'u', 'ú' => 'u', 'ÿ' => 'y', 'ñ' => 'n']);
    return trim($t);
}

// --- Nettoyage du HTML -------------------------------------------------

/** Ne garde que la mise en forme utile à la lecture : aucun script, style ou attribut d'origine. */
function nettoyer_html(string $html, string $base, string $imageUne): string
{
    if (trim($html) === '') {
        return '';
    }
    $html = retablir_balises($html);
    $avant = libxml_use_internal_errors(true);
    $entree = new DOMDocument();
    $entree->loadHTML('<?xml encoding="UTF-8"><html><body>' . mb_scrub($html) . '</body></html>', LIBXML_NONET);
    libxml_clear_errors();
    libxml_use_internal_errors($avant);
    $corps = $entree->getElementsByTagName('body')->item(0);
    if (!$corps) {
        return '';
    }
    $sortie = new DOMDocument('1.0', 'UTF-8');
    $racine = $sortie->appendChild($sortie->createElement('div'));
    recopier($corps, $racine, $base, $imageUne, 0);
    $r = '';
    foreach ($racine->childNodes as $n) {
        $r .= $sortie->saveHTML($n);
    }
    $r = preg_replace('~<(p|h[2-4]|li|figure|figcaption|blockquote|ul|ol)>(\s|&nbsp;|\x{00A0}|<br>)*</\1>~u', '', $r) ?? $r;
    return trim($r);
}

function recopier(DOMNode $de, DOMNode $vers, string $base, string $imageUne, int $niveau): void
{
    static $gardees = ['p', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 'blockquote', 'strong', 'em', 'a', 'img', 'figure', 'figcaption', 'br', 'pre', 'code', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'sub', 'sup', 'hr'];
    static $equivalents = ['h1' => 'h2', 'h5' => 'h4', 'h6' => 'h4', 'b' => 'strong', 'i' => 'em'];
    static $jetees = ['script', 'style', 'noscript', 'form', 'button', 'input', 'select', 'textarea', 'object', 'embed', 'svg', 'math', 'template', 'video', 'audio', 'link', 'meta', 'title', 'head'];
    if ($niveau > 60) {
        return;
    }
    $doc = $vers->ownerDocument;
    foreach ($de->childNodes as $n) {
        if ($n instanceof DOMText) {
            $vers->appendChild($doc->createTextNode($n->data));
            continue;
        }
        if (!$n instanceof DOMElement) {
            continue;
        }
        $nom = strtolower($n->localName);
        $nom = $equivalents[$nom] ?? $nom;
        if (in_array($nom, $jetees, true)) {
            continue;
        }
        if ($nom === 'iframe') {
            $src = resoudre_lien($n->getAttribute('src'), $base);
            if (preg_match('~^https://(www\.)?(youtube(-nocookie)?\.com/embed/([\w-]+)|dailymotion\.com|player\.vimeo\.com)~', $src, $m)) {
                $p = $vers->appendChild($doc->createElement('p'));
                lien($p->appendChild($doc->createElement('a')), !empty($m[4]) ? 'https://www.youtube.com/watch?v=' . $m[4] : $src);
                $p->lastChild->appendChild($doc->createTextNode('Voir la vidéo'));
            }
            continue;
        }
        if (!in_array($nom, $gardees, true)) {
            recopier($n, $vers, $base, $imageUne, $niveau + 1);
            continue;
        }
        if ($nom === 'img') {
            $src = image_sure($n->getAttribute('data-src') ?: $n->getAttribute('src'), $base);
            if ($src === '' || $n->getAttribute('width') === '1' || meme_image($src, $imageUne)) {
                continue;
            }
            $img = $vers->appendChild($doc->createElement('img'));
            $img->setAttribute('src', $src);
            $img->setAttribute('alt', $n->getAttribute('alt'));
            $img->setAttribute('loading', 'lazy');
            $img->setAttribute('referrerpolicy', 'no-referrer');
            continue;
        }
        if ($nom === 'a') {
            $href = resoudre_lien($n->getAttribute('href'), $base);
            if (!preg_match('~^(https?:|mailto:)~i', $href)) {
                recopier($n, $vers, $base, $imageUne, $niveau + 1);
                continue;
            }
            $copie = $vers->appendChild($doc->createElement('a'));
            lien($copie, $href);
        } else {
            $copie = $vers->appendChild($doc->createElement($nom));
        }
        recopier($n, $copie, $base, $imageUne, $niveau + 1);
    }
}

function lien(DOMElement $a, string $href): void
{
    $a->setAttribute('href', $href);
    $a->setAttribute('target', '_blank');
    $a->setAttribute('rel', 'noopener noreferrer');
}

/** La photo de tête est souvent répétée dans le texte, à une autre taille. */
function meme_image(string $a, string $b): bool
{
    $cle = fn (string $u): string => preg_replace('~(-\d+x\d+|-scaled)?\.\w+$~', '', (string) parse_url($u, PHP_URL_PATH));
    return $b !== '' && $cle($a) === $cle($b) && $cle($a) !== '';
}

// --- Mise à jour -------------------------------------------------------

/** Répare une seule fois les articles enregistrés avant la correction des balises codées deux fois. */
function reparer_articles(): void
{
    if (lire_reglage('reparation') === 'balises') {
        return;
    }
    ecrire_reglage('reparation', 'balises');
    $lignes = requete("SELECT id, titre, resume, contenu, url, image, source_nom FROM fil_articles WHERE contenu LIKE '%&lt;%' OR contenu LIKE '%&amp;lt;%' OR resume LIKE '%<%' OR resume LIKE '%&lt;%' OR titre LIKE '%<%' OR titre LIKE '%&lt;%'")->fetchAll();
    foreach ($lignes as $a) {
        // Titre et résumé sont stockés en texte simple : on les recode avant de les relire.
        $titre = texte_simple(htmlspecialchars($a['titre'], ENT_NOQUOTES)) ?: $a['titre'];
        $contenu = nettoyer_html($a['contenu'], $a['url'], $a['image']);
        $resume = texte_simple(htmlspecialchars($a['resume'], ENT_NOQUOTES)) ?: couper(texte_simple($contenu), 230);
        requete('UPDATE fil_articles SET titre = ?, resume = ?, contenu = ?, recherche = ? WHERE id = ?', [$titre, $resume, $contenu, normaliser("$titre $resume " . $a['source_nom']), $a['id']]);
    }
}

function enregistrer(array $source, array $articles): int
{
    $verbe = est_mysql(bd()) ? 'INSERT IGNORE' : 'INSERT OR IGNORE';
    $r = bd()->prepare("$verbe INTO fil_articles (empreinte, source_id, theme_id, source_nom, titre, resume, contenu, recherche, url, image, complet, publie) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)");
    $limite = time() - 86400 * (int) lire_reglage('conservation', '30');
    $nouveaux = 0;
    bd()->beginTransaction();
    foreach (array_slice($articles, 0, 80) as $a) {
        if ($a['publie'] < $limite) {
            continue;
        }
        $r->execute([$a['empreinte'], $source['id'], $source['theme_id'], $source['nom'], $a['titre'], $a['resume'], $a['contenu'], normaliser($a['titre'] . ' ' . $a['resume'] . ' ' . $source['nom']), $a['url'], $a['image'], $a['complet'], $a['publie']]);
        $nouveaux += $r->rowCount();
    }
    bd()->commit();
    return $nouveaux;
}

function ajouts_en_attente(): bool
{
    return lire_reglage('ajouts') !== (require __DIR__ . '/ajouts.php')['cle'];
}

/** Crée les thèmes et sources livrés avec une mise à jour. Renvoie les sites dont il reste à chercher le flux. */
function appliquer_ajouts(): array
{
    if (!ajouts_en_attente()) {
        return [];
    }
    $ajouts = require __DIR__ . '/ajouts.php';
    ecrire_reglage('ajouts', $ajouts['cle']);
    $themes = [];
    foreach (requete('SELECT id, nom FROM fil_themes') as $t) {
        $themes[normaliser($t['nom'])] = (int) $t['id'];
    }
    $connues = requete('SELECT url FROM fil_sources')->fetchAll(PDO::FETCH_COLUMN);
    $aChercher = [];
    foreach ($ajouts['themes'] as [$nom, $couleur, $sources]) {
        $id = $themes[normaliser($nom)] ?? 0;
        if (!$id) {
            requete('INSERT INTO fil_themes (nom, couleur, actif, rang) VALUES (?, ?, 1, ?)', [$nom, $couleur, (int) requete('SELECT MAX(rang) FROM fil_themes')->fetchColumn() + 1]);
            $id = (int) bd()->lastInsertId();
        }
        foreach ($sources['flux'] as [$n, $url]) {
            if (!in_array($url, $connues, true)) {
                requete('INSERT INTO fil_sources (theme_id, nom, url) VALUES (?, ?, ?)', [$id, $n, $url]);
            }
        }
        foreach ($sources['sites'] as [$n, $site]) {
            $aChercher[] = [$id, $n, $site];
        }
    }
    return $aChercher;
}

/** Ajoute un site si son flux répond et a publié depuis moins de 45 jours. Renvoie le nombre d'articles. */
function ajouter_site(int $theme, string $nom, string $site): int
{
    try {
        [$url, $flux] = trouver_flux($site);
        $actif = max(array_column($flux['articles'], 'publie')) > time() - 45 * 86400;
        if (!$actif || requete('SELECT 1 FROM fil_sources WHERE url = ?', [$url])->fetchColumn()) {
            return 0;
        }
        requete('INSERT INTO fil_sources (theme_id, nom, url, derniere) VALUES (?, ?, ?, ?)', [$theme, $nom, $url, time()]);
        return enregistrer(['id' => (int) bd()->lastInsertId(), 'theme_id' => $theme, 'nom' => $nom], $flux['articles']);
    } catch (Throwable $x) {
        if (bd()->inTransaction()) {
            bd()->rollBack();
        }
        error_log("Mon fil, $nom non ajouté : " . $x->getMessage());
        return 0;
    }
}

function est_perime(): bool
{
    if (ajouts_en_attente() || lire_reglage('reparation') !== 'balises') {
        return true;
    }
    // Marge de 2 minutes pour que la tâche planifiée ne saute pas un tour sur deux.
    return time() - (int) lire_reglage('derniere', '0') >= 60 * (int) lire_reglage('intervalle', '30') - 120;
}

/** Relève tous les flux. Renvoie le nombre de nouveaux articles, ou null si une relève est déjà en cours. */
function actualiser(): ?int
{
    $verrou = fopen(DOSSIER_DATA . '/releve.lock', 'c');
    if (!$verrou || !flock($verrou, LOCK_EX | LOCK_NB)) {
        return null;
    }
    @set_time_limit(300);
    ignore_user_abort(true);
    ecrire_reglage('derniere', (string) time());
    reparer_articles();
    $aChercher = appliquer_ajouts();
    $sources = [];
    foreach (requete('SELECT s.* FROM fil_sources s JOIN fil_themes t ON t.id = s.theme_id WHERE t.actif = 1 ORDER BY s.id DESC') as $s) {
        // Un article présent dans deux flux va à la source ajoutée en dernier, souvent plus spécialisée.
        $sources[$s['id']] = $s;
    }
    $nouveaux = 0;
    foreach (array_chunk($sources, 10, true) as $lot) {
        $reponses = telecharger($lot);
        foreach ($lot as $id => $s) {
            $r = $reponses[$id];
            $erreur = $r['erreur'];
            if ($erreur === '' && $r['code'] !== 304) {
                try {
                    $flux = lire_flux($r['corps'], $r['url']);
                    if ($flux === null) {
                        $erreur = 'La réponse reçue n\'est pas un flux RSS.';
                    } else {
                        $nouveaux += enregistrer($s, $flux['articles']);
                    }
                } catch (Throwable $x) {
                    if (bd()->inTransaction()) {
                        bd()->rollBack();
                    }
                    error_log('Mon fil, ' . $s['nom'] . ' : ' . $x->getMessage());
                    $erreur = 'Ce flux n\'a pas pu être lu.';
                }
            }
            if ($erreur !== '') {
                requete('UPDATE fil_sources SET erreur = ? WHERE id = ?', [$erreur, $id]);
            } elseif ($r['code'] === 304) {
                requete('UPDATE fil_sources SET erreur = ?, derniere = ? WHERE id = ?', ['', time(), $id]);
            } else {
                requete('UPDATE fil_sources SET erreur = ?, derniere = ?, etag = ?, modifie = ? WHERE id = ?', ['', time(), mb_strcut($r['etag'], 0, 255), mb_strcut($r['modifie'], 0, 100), $id]);
            }
        }
    }
    foreach ($aChercher as [$theme, $nom, $site]) {
        $nouveaux += ajouter_site($theme, $nom, $site);
    }
    requete('DELETE FROM fil_articles WHERE favori = 0 AND publie < ?', [time() - 86400 * (int) lire_reglage('conservation', '30')]);
    flock($verrou, LOCK_UN);
    return $nouveaux;
}

/** Trouve le flux d'un site à partir de l'adresse saisie. Renvoie [url, flux]. */
function trouver_flux(string $saisie): array
{
    $saisie = trim($saisie);
    $adresse = preg_match('~^[a-z][a-z0-9+.-]*://~i', $saisie) ? $saisie : 'https://' . $saisie;
    if (!preg_match('~^https?://[^\s/]+\.[^\s/]+~i', $adresse) && empty(config()['reseau_local'])) {
        throw new ErreurUtilisateur('Saisissez l\'adresse du site, par exemple www.exemple.fr.');
    }
    $r = telecharger([['url' => $adresse]])[0];
    if ($r['erreur'] === '' && ($flux = lire_flux($r['corps'], $r['url'])) && $flux['articles']) {
        return [$r['url'], $flux];
    }
    $essais = [];
    if ($r['erreur'] === '' && preg_match_all('~<link\b[^>]*>~i', $r['corps'], $balises)) {
        foreach ($balises[0] as $b) {
            if (preg_match('~application/(rss|atom)\+xml~i', $b) && preg_match('~href=["\']([^"\']+)~i', $b, $h) && !preg_match('~comments?/feed|commentaires~i', $h[1])) {
                $essais[] = resoudre_lien(html_entity_decode($h[1], ENT_QUOTES | ENT_HTML5), $r['url']);
            }
        }
    }
    $base = rtrim(preg_replace('~[?#].*$~', '', $r['url']), '/');
    foreach (['/feed/', '/rss', '/rss.xml', '/feed.xml', '/atom.xml'] as $fin) {
        $essais[] = $base . $fin;
    }
    $essais = array_slice(array_values(array_unique($essais)), 0, 9);
    $reponses = telecharger(array_map(fn ($u) => ['url' => $u], $essais));
    foreach ($essais as $i => $_) {
        $s = $reponses[$i];
        if ($s['erreur'] === '' && ($flux = lire_flux($s['corps'], $s['url'])) && $flux['articles']) {
            return [$s['url'], $flux];
        }
    }
    throw new ErreurUtilisateur($r['erreur'] !== '' ? $r['erreur'] . ' Vérifiez l\'adresse.' : 'Aucun flux RSS trouvé sur ce site. Essayez l\'adresse exacte de son flux, ou une autre source.');
}
