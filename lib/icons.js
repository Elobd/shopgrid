// Schematische Icons (Font Awesome Free, CC BY 4.0) – Zuordnung Produkt -> Icon
'use strict';
const BY_NAME = {
  'Windeln':'sg-diaper','Feuchttücher':'box-tissue','Babynahrung':'jar','Babybrei':'bowl-food','Babymilch':'sg-baby-bottle',
  'Quetschies':'sg-apricot','Babyshampoo':'pump-soap','Wundschutzcreme':'pump-soap','Schnuller':'baby',
  'Äpfel':'apple-whole','Bananen':'sg-banana','Birnen':'sg-pear','Orangen':'lemon','Zitronen':'lemon','Weintrauben':'sg-grapes',
  'Erdbeeren':'sg-strawberry','Marillen':'sg-apricot','Avocado':'sg-avocado','Paradeiser':'sg-tomato','Gurke':'sg-cucumber','Paprika':'pepper-hot',
  'Karotten':'carrot','Erdäpfel':'sg-potato','Zwiebeln':'sg-onion','Knoblauch':'sg-garlic','Salat':'leaf','Brokkoli':'sg-broccoli','Karfiol':'sg-broccoli',
  'Zucchini':'sg-cucumber','Pilze':'sg-mushroom','Mais':'wheat-awn','Kräuter':'seedling',
  'Brot':'bread-slice','Semmeln':'bread-slice','Gebäck':'bread-slice','Toastbrot':'bread-slice','Kornspitz':'bread-slice','Baguette':'bread-slice','Knäckebrot':'bread-slice',
  'Milch':'bottle-droplet','Butter':'cube','Eier':'egg','Joghurt':'jar','Topfen':'jar','Schlagobers':'bottle-droplet','Sauerrahm':'jar',
  'Gouda':'cheese','Emmentaler':'cheese','Mozzarella':'cheese','Parmesan':'cheese','Käse':'cheese','Frischkäse':'cheese',
  'Faschiertes':'cow','Hühnerbrust':'drumstick-bite','Schnitzelfleisch':'cow','Würstel':'hotdog','Schinken':'bacon','Speck':'bacon',
  'Salami':'bacon','Leberkäse':'cow','Lachs':'fish','Thunfisch':'fish',
  'Mehl':'jar-wheat','Zucker':'cubes','Salz':'mortar-pestle','Pfeffer':'mortar-pestle','Öl':'bottle-droplet','Olivenöl':'bottle-droplet',
  'Essig':'bottle-droplet','Germ':'cube','Backpulver':'box','Senf':'jar','Ketchup':'bottle-droplet','Mayonnaise':'jar','Suppenwürfel':'cube',
  'Honig':'jar','Marmelade':'jar',
  'Nudeln':'bowl-food','Spaghetti':'bowl-food','Reis':'bowl-rice','Haferflocken':'plate-wheat','Müsli':'plate-wheat','Cornflakes':'plate-wheat',
  'Polenta':'bowl-rice','Couscous':'bowl-rice',
  'Pizza':'pizza-slice','Pommes':'snowflake','Spinat':'leaf','Eis':'ice-cream','Erbsen':'seedling','Dosentomaten':'jar','Bohnen':'jar','Kichererbsen':'jar',
  'Mineralwasser':'bottle-water','Saft':'glass-water','Kaffee':'mug-saucer','Tee':'mug-hot','Bier':'beer-mug-empty','Wein':'wine-bottle',
  'Cola':'glass-water','Sirup':'bottle-droplet',
  'Schokolade':'stroopwafel','Kekse':'cookie-bite','Chips':'bowl-food','Nüsse':'seedling','Gummibärchen':'candy-cane','Müsliriegel':'wheat-awn',
  'Klopapier':'toilet-paper','Küchenrolle':'toilet-paper-blank','Spülmittel':'pump-soap','Waschmittel':'jug-detergent','Geschirrspültabs':'cubes-stacked',
  'Müllsäcke':'trash-can','Alufolie':'box','Batterien':'battery-full','Schwämme':'soap',
  'Zahnpasta':'tooth','Duschgel':'pump-soap','Shampoo':'pump-soap','Deo':'spray-can','Taschentücher':'box-tissue','Wattepads':'soap','Rasierer':'soap',
};
// Für neue Produkte: Stichwort im Namen -> [Icon, Kategorie]
const KEYWORDS = [
  [/windel|pampers/i, 'sg-diaper', 'Baby'], [/feuchttuch|feuchttüch|babytüch/i, 'box-tissue', 'Baby'],
  [/fläschchen|babyflasche|anfangsmilch|folgemilch|pre-?milch|babymilch|säuglingsmilch/i, 'sg-baby-bottle', 'Baby'],
  [/baby|gläschen|kinderbrei|schnuller|quetschie|wundschutz|stilleinlage/i, 'baby', 'Baby'],
  [/hundefutter|katzenfutter|tierfutter|leckerli|katzenstreu/i, 'paw', 'Sonstiges'],
  [/kerze|teelicht/i, 'fire-flame-simple', 'Haushalt'], [/folie|backpapier|gefrierbeutel|frischhalte/i, 'box', 'Haushalt'],
  [/torte|kuchen|muffin|krapfen|kipferl/i, 'cake-candles', 'Brot & Gebäck'],
  [/käse|gouda|emmentaler|mozzarella|parmesan|feta|camembert|brie/i, 'cheese', 'Milch & Käse'],
  [/milch|drink|kakao/i, 'bottle-droplet', 'Milch & Käse'],
  [/tofu|hummus|pesto|oliven|aufstrich|gurkerl|essiggurke/i, 'jar', 'Zutaten & Gewürze'],
  [/gnocchi|knödel|nockerl|tortellini|ravioli/i, 'bowl-food', 'Getreide & Nudeln'], [/wrap|tortilla|fladen/i, 'bread-slice', 'Brot & Gebäck'],
  [/pads|kapseln|bohnenkaffee/i, 'mug-saucer', 'Getränke'], [/limo|cola|fanta|sprite|energy|eistee|almdudler/i, 'bottle-water', 'Getränke'],
  [/medikament|tablette|vitamin|pflaster/i, 'pills', 'Pflege & Drogerie'], [/rasier|klinge/i, 'spray-can-sparkles', 'Pflege & Drogerie'],
  [/sushi|garnele|scampi|krabbe/i, 'shrimp', 'Fleisch & Fisch'], [/burger/i, 'burger', 'Fleisch & Fisch'],
  [/saft|limo|cola|eistee/i, 'glass-water', 'Getränke'], [/öl\b|öl$|essig/i, 'bottle-droplet', 'Zutaten & Gewürze'],
  [/käse|gouda|brie|feta|mozzarella/i, 'cheese', 'Milch & Käse'], [/milch|obers|rahm|drink/i, 'bottle-droplet', 'Milch & Käse'],
  [/joghurt|topfen|quark|pudding/i, 'jar', 'Milch & Käse'], [/butter/i, 'cube', 'Milch & Käse'], [/\bei(er)?\b/i, 'egg', 'Milch & Käse'],
  [/brot|semmel|weckerl|gebäck|toast|striezel|kipferl|croissant/i, 'bread-slice', 'Brot & Gebäck'],
  [/wurst|würstel|frankfurter|käsekrainer/i, 'hotdog', 'Fleisch & Fisch'], [/schinken|speck|salami|aufschnitt/i, 'bacon', 'Fleisch & Fisch'],
  [/huhn|hühner|hähnchen|pute|chicken/i, 'drumstick-bite', 'Fleisch & Fisch'], [/rind|schwein|fleisch|faschiert|steak|kotelett/i, 'cow', 'Fleisch & Fisch'],
  [/fisch|lachs|forelle|garnele|shrimp/i, 'fish', 'Fleisch & Fisch'],
  [/banane/i, 'sg-banana', 'Obst & Gemüse'], [/birne/i, 'sg-pear', 'Obst & Gemüse'], [/marille|pfirsich|nektarine|aprikose|zwetschk|pflaume/i, 'sg-apricot', 'Obst & Gemüse'],
  [/avocado/i, 'sg-avocado', 'Obst & Gemüse'], [/traube/i, 'sg-grapes', 'Obst & Gemüse'], [/erdbeer|himbeer|brombeer/i, 'sg-strawberry', 'Obst & Gemüse'],
  [/kirsche|weichsel/i, 'sg-cherries', 'Obst & Gemüse'], [/paradeiser|tomate/i, 'sg-tomato', 'Obst & Gemüse'], [/gurke|zucchini/i, 'sg-cucumber', 'Obst & Gemüse'],
  [/erdäpfel|kartoffel/i, 'sg-potato', 'Obst & Gemüse'], [/knoblauch/i, 'sg-garlic', 'Obst & Gemüse'], [/zwiebel|schalotte/i, 'sg-onion', 'Obst & Gemüse'],
  [/pilz|champignon|schwammerl/i, 'sg-mushroom', 'Obst & Gemüse'], [/brokkoli|karfiol|blumenkohl/i, 'sg-broccoli', 'Obst & Gemüse'],
  [/apfel|äpfel|beere|traube|kirsche|marille|pfirsich|melone|obst|frucht|kiwi|mango|ananas/i, 'apple-whole', 'Obst & Gemüse'],
  [/zitrone|orange|limette|mandarine|grapefruit/i, 'lemon', 'Obst & Gemüse'], [/salat|spinat|rucola|kohl|kraut/i, 'leaf', 'Obst & Gemüse'],
  [/paprika|chili|pfefferoni/i, 'pepper-hot', 'Obst & Gemüse'], [/kräuter|basilikum|petersilie|schnittlauch|minze/i, 'seedling', 'Obst & Gemüse'],
  [/karotte|gemüse|erdäpfel|zwiebel|gurke|zucchini|kürbis|sellerie|lauch|rübe/i, 'carrot', 'Obst & Gemüse'],
  [/öl|essig|sauce|soße|ketchup|sirup/i, 'bottle-droplet', 'Zutaten & Gewürze'], [/mehl|grieß/i, 'jar-wheat', 'Zutaten & Gewürze'],
  [/salz|pfeffer|gewürz|paprikapulver|zimt|curry/i, 'mortar-pestle', 'Zutaten & Gewürze'], [/zucker/i, 'cubes', 'Zutaten & Gewürze'],
  [/honig|marmelade|senf|aufstrich|nutella/i, 'jar', 'Zutaten & Gewürze'],
  [/nudel|spaghetti|penne|fusilli|lasagne|pasta/i, 'bowl-food', 'Getreide & Nudeln'], [/reis|couscous|bulgur|quinoa/i, 'bowl-rice', 'Getreide & Nudeln'],
  [/müsli|flocken|cornflakes/i, 'plate-wheat', 'Getreide & Nudeln'],
  [/pizza/i, 'pizza-slice', 'Tiefkühl & Konserven'], [/eis\b|eiscreme/i, 'ice-cream', 'Tiefkühl & Konserven'], [/tiefkühl|tk[- ]/i, 'snowflake', 'Tiefkühl & Konserven'],
  [/dose|konserve|bohnen|linsen/i, 'jar', 'Tiefkühl & Konserven'],
  [/wasser|mineral/i, 'bottle-water', 'Getränke'], [/kaffee|espresso|cappuccino/i, 'mug-saucer', 'Getränke'],
  [/tee\b/i, 'mug-hot', 'Getränke'], [/bier|radler/i, 'beer-mug-empty', 'Getränke'], [/wein|sekt|prosecco/i, 'wine-bottle', 'Getränke'],
  [/schoko|praline/i, 'stroopwafel', 'Snacks & Süßes'], [/keks|waffel|kuchen/i, 'cookie-bite', 'Snacks & Süßes'], [/chips|snack|nüsse|erdnüsse/i, 'bowl-food', 'Snacks & Süßes'],
  [/gummi|bonbon|zuckerl/i, 'candy-cane', 'Snacks & Süßes'],
  [/klopapier|toilettenpapier/i, 'toilet-paper', 'Haushalt'], [/küchenrolle|serviette/i, 'toilet-paper-blank', 'Haushalt'], [/waschmittel|weichspüler/i, 'jug-detergent', 'Haushalt'],
  [/spül|reiniger|putzmittel/i, 'pump-soap', 'Haushalt'], [/müll|sack|beutel/i, 'trash-can', 'Haushalt'], [/batterie/i, 'battery-full', 'Haushalt'],
  [/zahn/i, 'tooth', 'Pflege & Drogerie'], [/dusch|shampoo|seife|lotion|creme/i, 'pump-soap', 'Pflege & Drogerie'], [/deo|spray/i, 'spray-can', 'Pflege & Drogerie'],
  [/taschentuch|taschentücher/i, 'box-tissue', 'Pflege & Drogerie'],
];
const DEFAULT = 'basket-shopping';
const ALL = [...new Set([...Object.values(BY_NAME), ...KEYWORDS.map(k => k[1]), DEFAULT,
  'shrimp', 'burger', 'cake-candles', 'whiskey-glass', 'martini-glass', 'glass-water-droplet', 'utensils', 'kitchen-set', 'blender', 'broom',
  'sink', 'spray-can-sparkles', 'pills', 'capsules', 'baby', 'paw', 'bone', 'socks', 'shirt', 'box-open', 'bag-shopping', 'cart-shopping',
  'droplet', 'fire-flame-simple', 'cookie', 'cubes-stacked', 'tag', 'gift'])];

// Eigene Strich-Icons (Bring-Stil) in public/icons/ln – haben Vorrang
const LN = require('fs').readdirSync(require('path').join(__dirname, '../public/icons/ln')).filter(f => f.endsWith('.svg')).map(f => f.slice(0, -4)).sort();
const LN_NAME = { 'Müsliriegel': 'schokoriegel', 'Semmeln': 'kaisersemmel', 'Kabanossi': 'cabanossi', 'Bueno': 'schokoriegel', 'Kinder Bueno': 'schokoriegel', 'Schokoriegel': 'schokoriegel' };
const LN_KEYWORDS = [
  [/babymilch|pre-?milch|folgemilch/i, 'babymilch'], [/babybrei|\bbrei\b/i, 'babybrei'], [/babynahrung|gläschen|glaeschen/i, 'babynahrung'], [/quetsch/i, 'quetschies'],
  [/babyshampoo/i, 'babyshampoo'], [/wundschutz|creme|salbe/i, 'wundschutzcreme'], [/schnuller/i, 'schnuller'], [/windel/i, 'windeln'], [/feuchttüch|feuchttuch/i, 'feuchttuecher'],
  [/olivenöl|olivenoel/i, 'olivenoel'], [/\böl\b|rapsöl|sonnenblumenöl|\boel\b/i, 'oel'], [/essig|balsamico/i, 'essig'], [/\bmehl|mehl\b/i, 'mehl'], [/zucker/i, 'zucker'],
  [/\bsalz/i, 'salz'], [/pfeffer/i, 'pfeffer'], [/\bgerm\b|hefe/i, 'germ'], [/backpulver|natron|vanillezucker/i, 'backpulver'], [/senf/i, 'senf'], [/ketchup/i, 'ketchup'],
  [/mayo/i, 'mayonnaise'], [/suppenwürfel|suppenwuerfel|brühe|bruehe|bouillon/i, 'suppenwuerfel'], [/honig/i, 'honig'], [/marmelade|konfitüre|konfituere|nutella|aufstrich/i, 'marmelade'],
  [/pizza/i, 'pizza'], [/pommes|kroketten/i, 'pommes'], [/spinat/i, 'spinat'], [/\beis\b|eiscreme|magnum|cornetto/i, 'eis'], [/erbsen(?!.*kicher)/i, 'erbsen'], [/kichererbs/i, 'kichererbsen'],
  [/dosentomat|passierte|tomatenmark|pelati/i, 'dosentomaten'], [/bohne/i, 'bohnen'],
  [/mineral|wasser\b|sprudel|soda/i, 'mineralwasser'], [/saft|smoothie/i, 'saft'], [/kaffee|espresso|cappuccino/i, 'kaffee'], [/\btee\b|eistee|tee$/i, 'tee'], [/bier|radler/i, 'bier'],
  [/wein\b|sekt|prosecco/i, 'wein'], [/cola|limo|fanta|sprite|red ?bull/i, 'cola'], [/sirup|holler/i, 'sirup'],
  [/schoko|milka|praline/i, 'schokolade'], [/keks|biskuit|waffel|manner/i, 'kekse'], [/chips|flips|soletti|salzstang/i, 'chips'], [/nüsse|nuss|nuesse|mandel|erdnüss|cashew|pistazie/i, 'nuesse'],
  [/gummi|haribo|fruchtgummi/i, 'gummibaerchen'],
  [/klopapier|toilettenpapier|wc-?papier/i, 'klopapier'], [/küchenrolle|kuechenrolle|zewa/i, 'kuechenrolle'], [/spülmittel|spuelmittel/i, 'spuelmittel'],
  [/geschirrspül|geschirrspuel|tabs/i, 'geschirrspueltabs'], [/waschmittel|weichspül|weichspuel|waschpulver/i, 'waschmittel'], [/müll|muell/i, 'muellsaecke'],
  [/alufolie|frischhaltefolie|backpapier|folie/i, 'alufolie'], [/batterie|akku/i, 'batterien'], [/schwamm|schwämme|schwaemme/i, 'schwaemme'],
  [/zahnpasta|zahncreme|zahnbürste|zahnbuerste/i, 'zahnpasta'], [/duschgel|seife/i, 'duschgel'], [/shampoo|spülung|haarkur/i, 'shampoo'], [/\bdeo/i, 'deo'],
  [/taschentüch|taschentuch|tempo/i, 'taschentuecher'], [/watte/i, 'wattepads'], [/rasier/i, 'rasierer'],
  [/apfel|äpfel|aepfel/i, 'aepfel'], [/banane/i, 'bananen'], [/birne/i, 'birnen'], [/orange|mandarine|clementine/i, 'orangen'], [/zitrone|limette/i, 'zitronen'],
  [/traube/i, 'weintrauben'], [/erdbeer/i, 'erdbeeren'], [/marille|aprikose|pfirsich|nektarine/i, 'marillen'], [/avocado/i, 'avocado'],
  [/paradeis|tomate(?!nmark)|cherry/i, 'paradeiser'], [/gurke|gurkerl/i, 'gurke'], [/paprika/i, 'paprika'], [/karotte|möhre|moehre/i, 'karotten'],
  [/erdäpfel|erdaepfel|kartoffel/i, 'erdaepfel'], [/zwiebel|schalotte|lauch/i, 'zwiebeln'], [/knoblauch/i, 'knoblauch'], [/salat|rucola|vogerl/i, 'salat'],
  [/brokkoli|broccoli/i, 'brokkoli'], [/karfiol|blumenkohl/i, 'karfiol'], [/zucchini|zucchetti/i, 'zucchini'], [/pilz|champignon|schwammerl/i, 'pilze'],
  [/\bmais\b/i, 'mais'], [/kräuter|kraeuter|petersil|basilikum|schnittlauch|dill/i, 'kraeuter'],
  [/spaghetti|linguine/i, 'spaghetti'], [/nudel|pasta|penne|fusilli|farfalle/i, 'nudeln'], [/couscous|bulgur/i, 'couscous'], [/\breis\b|risotto/i, 'reis'],
  [/haferflocken|flocken/i, 'haferflocken'], [/cornflakes|frühstücksflocken/i, 'cornflakes'], [/müsli|muesli|granola/i, 'muesli'], [/polenta|grieß|griess/i, 'polenta'],
  [/würstel|wuerstel|frankfurter|wiener|krainer|debreziner|bratwurst/i, 'wuerstel'], [/leberkäse|leberkaese/i, 'leberkaese'],
  [/cabanossi|kabanossi/i, 'cabanossi'], [/bueno|riegel|snickers|mars|twix|kitkat/i, 'schokoriegel'], [/parmesan|grana/i, 'parmesan'],
  [/mozzarella|burrata/i, 'mozzarella'], [/gouda|edamer|tilsiter/i, 'gouda'], [/emmentaler|bergkäse|bergkaese/i, 'emmentaler'],
  [/frischkäse|philadelphia/i, 'frischkaese'], [/käse|kaese/i, 'kaese'], [/speck|bacon/i, 'speck'], [/salami|chorizo/i, 'salami'],
  [/faschiert|hackfleisch|hack\b/i, 'faschiertes'],
  [/schinken|prosciutto/i, 'schinken'], [/leberkäse|leberkaese/i, 'leberkaese'], [/lachs/i, 'lachs'], [/thunfisch/i, 'thunfisch'],
  [/hühner|huehner|hendl|huhn|pute/i, 'huehnerbrust'], [/schnitzel|steak|fleisch/i, 'schnitzelfleisch'],
  [/milch\b|vollmilch|haltbarmilch/i, 'milch'], [/butter/i, 'butter'], [/\beier?\b/i, 'eier'], [/joghurt|jogurt/i, 'joghurt'],
  [/topfen|quark/i, 'topfen'], [/obers|sahne/i, 'schlagobers'], [/rahm/i, 'sauerrahm'],
  [/toast/i, 'toastbrot'], [/baguette/i, 'baguette'], [/knäcke|knaecke/i, 'knaeckebrot'], [/kornspitz|weckerl|stangerl/i, 'kornspitz'],
  [/semmel|brötchen|kaiser/i, 'kaisersemmel'], [/gebäck|gebaeck|croissant|kipferl/i, 'gebaeck'], [/brot/i, 'brot'],
];
function lnFor(name) {
  const n = String(name).trim();
  if (LN_NAME[n]) return 'ln:' + LN_NAME[n];
  const slug = n.toLowerCase().replace(/ä/g,'ae').replace(/ö/g,'oe').replace(/ü/g,'ue').replace(/ß/g,'ss').replace(/[^a-z0-9]+/g,'-');
  if (LN.includes(slug)) return 'ln:' + slug;
  for (const [re, ic] of LN_KEYWORDS) if (re.test(n)) return 'ln:' + ic;
  return null;
}
function guess(name) {
  const ln = lnFor(name);
  if (ln) { const g = guessFa(name); return { icon: ln, category: g.category }; }
  return guessFa(name);
}
function guessFa(name) {
  const n = String(name);
  if (BY_NAME[n]) return { icon: 'fa:' + BY_NAME[n], category: null };
  for (const [re, icon, category] of KEYWORDS) if (re.test(n)) return { icon: 'fa:' + icon, category };
  return { icon: 'fa:' + DEFAULT, category: null };
}
module.exports = { BY_NAME, KEYWORDS, ALL, DEFAULT, guess, lnFor, LN };
