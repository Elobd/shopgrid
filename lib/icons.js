// Schematische Icons (Font Awesome Free, CC BY 4.0) – Zuordnung Produkt -> Icon
'use strict';
const BY_NAME = {
  'Äpfel':'apple-whole','Bananen':'apple-whole','Birnen':'apple-whole','Orangen':'lemon','Zitronen':'lemon','Weintrauben':'apple-whole',
  'Erdbeeren':'apple-whole','Marillen':'apple-whole','Avocado':'apple-whole','Paradeiser':'apple-whole','Gurke':'carrot','Paprika':'pepper-hot',
  'Karotten':'carrot','Erdäpfel':'carrot','Zwiebeln':'carrot','Knoblauch':'carrot','Salat':'leaf','Brokkoli':'tree','Karfiol':'tree',
  'Zucchini':'carrot','Pilze':'carrot','Mais':'wheat-awn','Kräuter':'seedling',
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
  [/saft|limo|cola|eistee/i, 'glass-water', 'Getränke'], [/öl\b|öl$|essig/i, 'bottle-droplet', 'Zutaten & Gewürze'],
  [/käse|gouda|brie|feta|mozzarella/i, 'cheese', 'Milch & Käse'], [/milch|obers|rahm|drink/i, 'bottle-droplet', 'Milch & Käse'],
  [/joghurt|topfen|quark|pudding/i, 'jar', 'Milch & Käse'], [/butter/i, 'cube', 'Milch & Käse'], [/\bei(er)?\b/i, 'egg', 'Milch & Käse'],
  [/brot|semmel|weckerl|gebäck|toast|striezel|kipferl|croissant/i, 'bread-slice', 'Brot & Gebäck'],
  [/wurst|würstel|frankfurter|käsekrainer/i, 'hotdog', 'Fleisch & Fisch'], [/schinken|speck|salami|aufschnitt/i, 'bacon', 'Fleisch & Fisch'],
  [/huhn|hühner|hähnchen|pute|chicken/i, 'drumstick-bite', 'Fleisch & Fisch'], [/rind|schwein|fleisch|faschiert|steak|kotelett/i, 'cow', 'Fleisch & Fisch'],
  [/fisch|lachs|forelle|garnele|shrimp/i, 'fish', 'Fleisch & Fisch'],
  [/apfel|äpfel|birne|banane|beere|traube|kirsche|marille|pfirsich|melone|obst|frucht|kiwi|mango/i, 'apple-whole', 'Obst & Gemüse'],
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

function guess(name) {
  const n = String(name);
  if (BY_NAME[n]) return { icon: 'fa:' + BY_NAME[n], category: null };
  for (const [re, icon, category] of KEYWORDS) if (re.test(n)) return { icon: 'fa:' + icon, category };
  return { icon: 'fa:' + DEFAULT, category: null };
}
module.exports = { BY_NAME, KEYWORDS, ALL, DEFAULT, guess };
