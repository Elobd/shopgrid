// Startsortiment (österreichische Begriffe). Icons sind Emojis – jederzeit pro Produkt tauschbar.
'use strict';
const SEED = {
  'Obst & Gemüse': [['Äpfel','🍎'],['Bananen','🍌'],['Birnen','🍐'],['Orangen','🍊'],['Zitronen','🍋'],['Weintrauben','🍇'],['Erdbeeren','🍓'],['Marillen','🍑'],['Avocado','🥑'],['Paradeiser','🍅'],['Gurke','🥒'],['Paprika','🫑'],['Karotten','🥕'],['Erdäpfel','🥔'],['Zwiebeln','🧅'],['Knoblauch','🧄'],['Salat','🥬'],['Brokkoli','🥦'],['Karfiol','🥦'],['Zucchini','🥒'],['Pilze','🍄'],['Mais','🌽'],['Kräuter','🌿']],
  'Brot & Gebäck': [['Brot','🍞'],['Semmeln','🥯'],['Gebäck','🥐'],['Toastbrot','🍞'],['Kornspitz','🥖'],['Baguette','🥖'],['Knäckebrot','🍘']],
  'Milch & Käse': [['Milch','🥛'],['Butter','🧈'],['Eier','🥚'],['Joghurt','🥣'],['Topfen','🥣'],['Schlagobers','🥛'],['Sauerrahm','🥣'],['Gouda','🧀'],['Emmentaler','🧀'],['Mozzarella','🧀'],['Parmesan','🧀'],['Käse','🧀'],['Frischkäse','🧀']],
  'Fleisch & Fisch': [['Faschiertes','🥩'],['Hühnerbrust','🍗'],['Schnitzelfleisch','🥩'],['Würstel','🌭'],['Schinken','🥓'],['Speck','🥓'],['Salami','🍖'],['Leberkäse','🍖'],['Lachs','🐟'],['Thunfisch','🐟']],
  'Zutaten & Gewürze': [['Mehl','🌾'],['Zucker','🍬'],['Salz','🧂'],['Pfeffer','🧂'],['Öl','🫒'],['Olivenöl','🫒'],['Essig','🍶'],['Germ','🍞'],['Backpulver','🧁'],['Senf','🌭'],['Ketchup','🍅'],['Mayonnaise','🥚'],['Suppenwürfel','🍲'],['Honig','🍯'],['Marmelade','🍓']],
  'Getreide & Nudeln': [['Nudeln','🍝'],['Spaghetti','🍝'],['Reis','🍚'],['Haferflocken','🥣'],['Müsli','🥣'],['Cornflakes','🥣'],['Polenta','🌽'],['Couscous','🍚']],
  'Tiefkühl & Konserven': [['Pizza','🍕'],['Pommes','🍟'],['Spinat','🥬'],['Eis','🍨'],['Erbsen','🫛'],['Dosentomaten','🥫'],['Bohnen','🫘'],['Kichererbsen','🫘']],
  'Getränke': [['Mineralwasser','💧'],['Saft','🧃'],['Kaffee','☕'],['Tee','🍵'],['Bier','🍺'],['Wein','🍷'],['Cola','🥤'],['Sirup','🧃']],
  'Snacks & Süßes': [['Schokolade','🍫'],['Kekse','🍪'],['Chips','🥔'],['Nüsse','🥜'],['Gummibärchen','🍬'],['Müsliriegel','🍫']],
  'Haushalt': [['Klopapier','🧻'],['Küchenrolle','🧻'],['Spülmittel','🧴'],['Waschmittel','🧺'],['Geschirrspültabs','🧽'],['Müllsäcke','🗑️'],['Alufolie','📦'],['Batterien','🔋'],['Schwämme','🧽']],
  'Pflege & Drogerie': [['Zahnpasta','🪥'],['Duschgel','🧴'],['Shampoo','🧴'],['Deo','🧴'],['Taschentücher','🤧'],['Wattepads','☁️'],['Rasierer','🪒']],
  'Baby': [['Windeln',''],['Feuchttücher',''],['Babynahrung',''],['Babybrei',''],['Babymilch',''],['Quetschies',''],['Babyshampoo',''],['Wundschutzcreme',''],['Schnuller','']],
  'Sonstiges': [],
};
const CATEGORIES = Object.keys(SEED);
module.exports = { SEED, CATEGORIES };
