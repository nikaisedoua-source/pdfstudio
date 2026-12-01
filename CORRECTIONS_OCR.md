# CORRECTION — Textes de droite non modifiables (OCR)

## Symptôme
Dans `Kc.102.pdf` / `Kc.103.pdf`, les textes du **panneau de droite** (affiche du
prophète, rouleau, sous-titres, etc.) ne sont pas modifiables : cliquer dessus ne
sélectionne rien, ou sélectionne l’image entière.

## Cause racine (vérifiée, pas supposée)
Le texte de droite **n’est pas du texte**. C’est l’image **IMG3** (affiche aplatie en
pixels), qui couvre tout le côté droit de la page :

- `Kc.103.pdf`, page 1 (842×595 pt) : `IMG3` occupe `x 448→825`, `y 24→575`.
- Les seules « unités de texte » à droite (x > 420) sont **vides** (largeur 2–5 pt,
  texte `""`) : ce sont des artefacts, pas des glyphes.
- L’ordre de peinture du flux de contenu confirme : l’image est dessinée, puis le peu
  de texte réel par-dessus.

Il n’y a donc **aucun objet texte à cliquer** à droite. Ce n’était pas un bug de
hit-testing : il n’y avait rien à sélectionner. (Le moteur savait déjà remplacer du
texte réel — prouvé par test : l’édition d’une unité de droite de `Kc.102-english.pdf`
supprime l’ancien texte et écrit le nouveau, sans fuite.)

## Solution
Brancher **Tesseract.js (OCR)**, déjà présent dans `vendor/tesseract/` mais jamais
utilisé, et **compléter les données de langue manquantes** (le dossier `lang/` était
vide).

### Retouche de texte aplati — en une seule étape
L'outil **« Retoucher une image »** ne demande plus de tracer, ajuster, puis appliquer.
Le flux est désormais :
1. l'utilisateur **trace** un rectangle (rubber-band) sur le texte de l'image ;
2. l'éditeur s'ouvre **immédiatement** ; la zone est rendue à ~300 dpi et **reconnue par
   OCR** (pré-remplissage du champ) ;
3. l'utilisateur **corrige/traduit** le texte, **déplace** le bloc (poignée ✥) ou le
   **redimensionne** (poignées) directement sur la page ;
4. « Appliquer » (Ctrl/⌘+Entrée) masque la zone (fond échantillonné) et réécrit le texte.

### Éditeur de texte « façon Photoshop » (manipulation directe)
- Chaque texte actif affiche un **cadre** avec **6 poignées** : les **coins mettent à
  l'échelle la taille de police**, les poignées **ouest/est** changent la largeur (retour
  à la ligne), et la **poignée ✥** déplace le bloc.
- Le texte se **déplace/redimensionne** à la souris, en plus des réglages de l'inspecteur
  (police, taille, couleur, gras/italique, alignement).
- Les images s'ajoutent aussi par **glisser-déposer** d'un fichier sur la page.
- Les **PDF entièrement aplatis** (ex. `Kc.100.pdf` : 0 texte réel, 6 images) se modifient
  exclusivement par ce mécanisme masquer + réécrire.

### Barre de formatage flottante (complète, au-dessus du texte)
Une barre `fmt-bar` apparaît au-dessus du bloc en cours d'édition, avec tous les
réglages accessibles sans quitter le canevas :
- **Police** : liste des polices du document (`doc:` → police embarquée d'origine) +
  substitutions (`fam:` → sans/serif/mono, dont Archivo Black).
- **Taille** (pt), **interligne** (multiple de la taille, 0,8–3).
- **Gras / Italique / Souligné / Barré** (boutons `.on` quand actifs).
- **Couleur** du texte (color picker).
- **Alignement** gauche / centré / droite.
Les mêmes réglages sont aussi accessibles dans le panneau de droite (`#pf`, `#ps`, `#pl`,
`#pU`, `#pS`, `#pB`, `#pI`, `#pc`) ; les deux vues restent synchronisées via `syncTextUI()`.

### Souligné et barré réels dans le PDF
`engine.drawText()` émet, **après** le bloc de texte (`ET`), des rectangles pleins pour le
souligné (`baseY + size*0.11`) et le barré (`baseY - size*0.32`), dans la couleur du texte.
Ce ne sont pas de simples effets visuels : ils sont écrits dans le flux de contenu et
persistants à l'export. L'interligne est réglé via `pitch = size * leading` (une passe de
retour à la ligne par paragraphe dans `_wrap`).

### Remplacement d'image « qui épouse la forme »
Panneau Image → **Remplacement** :
- **Remplir la zone (même forme)** (défaut) : la nouvelle image occupe exactement l'`bbox`
  d'origine → elle épouse la forme et la position initiales.
- **Ajuster (proportions, tout voir)** : l'image est mise à l'échelle pour tenir dans la
  zone sans déformation, centrée (letterbox).
Les rects (`bbox`, `_drawImage`, `fillRect`) sont en **coordonnées haut-gauche** ; la
conversion vers le repère PDF bas-gauche est faite automatiquement par `_append`
(`T = invert(page.getTransform())`).

### Fichiers ajoutés / modifiés
| Fichier | Rôle |
|---|---|
| `ocr.js` | **Nouveau.** Chargement paresseux de Tesseract, worker local, `recognize(canvas, lang)`. |
| `vendor/tesseract/lang/{fra,eng,rus}.traineddata.gz` | **Nouveau.** Données de langue (depuis `@tesseract.js-data`). |
| `app.js` | `renderRect()` (rendu ~300 dpi), `ocrInto()` (OCR + pré-remplissage), **cadre de texte** (`mountTextFrame`/`placeTextFrame` : poignée ✥ + 6 poignées), **barre de formatage flottante** (`mountTextToolbar`/`placeTextToolbar`/`syncTextUI`/`applyFont`/`stylePatch`/`toggleFlag`), **retouche 1 étape** (`applyPatchRect` appelé directement), **glisser-déposer d'images** (`addImageFile`), `applyEditor` (déplacement/redimensionnement via `engine.placeText`), `panelImage` (remplacement fill/contain). |
| `engine.js` | **`placeText()`** : rédacte l'ancien emplacement puis redessine le texte dans un nouveau rect (déplacement/redimensionnement de texte existant). **`drawText()`** : émet les rectangles souligné/barré (`re f`) + `pitch` (interligne). |
| `index.html` | CSP : `worker-src 'self' blob:` ; CSS du cadre de texte (`.text-frame`, `.tf-grip`) et de la zone de dépôt (`#stage.dropzone`). |
| `sw.js` | `ocr.js` au précache ; **cache runtime** (OCR hors ligne après 1re utilisation). Version de cache → `v9`. |
| `package.json` | `ocr.js` ajouté au `build` ; version → `1.3.1`. |

## Pourquoi ces choix
- **Worker local + `workerBlobURL:false`** : évite le blob `blob:` pour le worker et
  permet de servir `worker.min.js` / cœur WASM / `lang` depuis le même origine (compatible
  CSP stricte `default-src 'self'`).
- **Données embarquées (pas de CDN)** : la CSP (`connect-src 'self'`) interdit tout appel
  réseau externe ; le mode hors ligne est préservé.
- **Cache runtime (pas de précache des ~13 Mo d’OCR)** : garde l’installation légère ;
  l’OCR est mis en cache à la 1re utilisation puis fonctionne hors ligne.

## Validation effectuée (navigateur réel, Chrome headless, sous la CSP de l’app)
1. `ocr.js` seul, sous CSP : lit « LE LIVRE DU PROPHÈTE KACOU PHILIPPE »,
   « KACOU 103 : DISPENSATION PROPHETIQUE », etc.
2. **Plein flux** (engine + ocr) : OCR d’une zone de droite → `fillRect` (masque) →
   `drawText` (nouveau texte) → export → réouverture → **nouveau texte présent**
   (`replacedPresent: true`), 37 unités, aucune fuite.
3. **Rectangle serré** autour du titre : « RE DU PROPHÈTE KACOU PHILIPPE » (confiance 60 %).
   → Plus l'utilisateur trace serré autour du texte, meilleure est la reconnaissance.
4. **Barre de formatage flottante** (test navigateur `toolbar.mjs`) : la barre apparaît
   positionnée au-dessus du texte, avec police (≥ 2 options), taille, 4 drapeaux
   (G/I/U/S), couleur, 3 alignements, interligne. Souligné → `text-decoration: underline`
   + bouton `.on` ; Barré → `line-through` ; Gras/taille 20/interligne 1,8 → `font-weight
   700`, `line-height` recalculé. « Appliquer » ferme l'éditeur **et** la barre. Aucune
   erreur JS.
5. **Remplacement d'image** (test navigateur `imgpos.mjs`) : dépôt à (300,200) → bbox
   centré correct, sans décalage ; remplacement « remplir » → bbox = page entière ; aucune
   erreur page.
6. `npm run check` : syntaxe + tests + build OK.

## Limites / notes
- La reconnaissance est **laide sur les zones très graphiques** (photos, étoiles) : c’est
  attendu. Tracer **serré** autour du texte donne de bons résultats.
- Langues disponibles : `fra`, `eng`, `rus` (sélecteur dans le panneau). Pour en ajouter,
  déposer `xx.traineddata.gz` dans `vendor/tesseract/lang/` et ajouter l’option au sélecteur.
- Le texte remplacé est réécrit avec une police de substitution (Liberation…), pas la
  police d’origine (polices du poster non embarquées comme texte).
- Le masque échantillonne la couleur du fond autour du rectangle ; sur fond dégradé ou
  texturé, ajuster « Couleur du fond (masque) » dans le panneau.

## Pour les prochains développeurs
- Le point d'entrée OCR est `ocr.js` → `recognize(canvas, lang)`.
- Retouche de texte aplati : `startRubber()` (tracé) → `applyPatchRect()` (masque + éditeur
  + OCR) → `ocrInto(rect, token)` (pré-remplissage). Le handler `pointerdown` de l'overlay
  route l'outil `patch` vers `startRubber`.
- Éditeur « Photoshop » : `mountTextFrame()` / `placeTextFrame()` (poignée ✥ + 6 poignées),
  `applyEditor()` (bg → `fillRect`+`drawText` ; nouveau → `drawText` ; existant déplacé →
  `engine.placeText`, sinon `engine.replaceText`).
- Barre de formatage flottante : `mountTextToolbar()` (construit `.fmt-bar`), `applyFont()`
  (bascule `doc:`/`fam:`), `stylePatch()` / `toggleFlag()` (modifient `S.ed.st` puis
  resynchronisent), `syncTextUI()` (miroir barre ↔ panneau), `placeTextToolbar()` (position
  au-dessus du texte, sinon dessous). `styleEditor()` applique `lineHeight = size*leading`
  et `textDecoration` (souligné/barré).
- Remplacement d'image : `panelImage()` → select `#irfit` (`fill` = bbox d'origine ;
  `contain` = proportions + centrage) → `engine.replaceImage(page, im, images, bytes, rect)`.
  Tous les rects sont haut-gauche ; `_append` convertit en PDF bas-gauche via
  `T = invert(page.getTransform())`.
- Images : `addImageFile()` (bouton ou glisser-déposer), `imageRectAt()`.
- Ne **pas** re-télécharger les `traineddata` à chaque build : ils sont versionnés dans
  `vendor/tesseract/lang/`.
- Après modif de `sw.js`, incrémenter `CACHE` (`v9` → `v10`…) pour forcer la mise à jour.