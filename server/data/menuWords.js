// The words of a suggested-menu line in every language (utils/menuLine.js, data/menuMeasures.js). Hebrew and English
// are checked by hand; the other ten were written at development time with no translation service and are
// `reviewed: false` like the rest of the food translations (docs/food-i18n.md).
//
// Per language:
//   join       how a measure and a food are put together ({u} = the measure, {food})
//   weighed    the same for a food that also shows its weight (default: join)
//   units      the measures; keys are the plural categories of Intl.PluralRules (one, two, few, many, other), `part`
//              for less than one, or an exact number ('1.5'). `alone` overrides them where the measure is shown
//              without its food (the meal editor).
//   nouns      the counted foods ({n} = how many); `noun` is one pattern for every counted food ({food})
//   numbers    how a fraction is written;  decimal  the decimal mark

const FRACTIONS = { 0.25: '1/4', 0.5: '1/2', 0.75: '3/4' };

const he = {
  decimal: '.', numbers: { 0.25: 'רבע', 0.5: 'חצי', 0.75: 'שלושת רבעי' }, g: 'גרם', ml: 'מ״ל',
  join: '{u} {food}',
  units: {
    slice: { one: 'פרוסת', other: '{n} פרוסות', alone: { one: 'פרוסה' } },
    cup: { one: 'כוס', other: '{n} כוסות', part: '{n} כוס', 1.5: 'כוס וחצי' },
    tbsp: { one: 'כף', other: '{n} כפות', part: '{n} כף', 1.5: 'כף וחצי' },
    tsp: { one: 'כפית', other: '{n} כפיות', part: '{n} כפית', 1.5: 'כפית וחצי' },
    scoop: { one: 'סקופ', other: '{n} סקופים של', part: '{n} סקופ', 1.5: 'סקופ וחצי', alone: { other: '{n} סקופים' } },
    handful: { one: 'חופן' }, bowl: { one: 'קערת' }, serving: { one: 'מנת' }, cut: { one: 'נתח' }, pot: { one: 'גביע' },
  },
  nouns: {
    egg: { one: 'ביצה אחת', other: '{n} ביצים' },
    boiledEgg: { one: 'ביצה קשה אחת', other: '{n} ביצים קשות' },
    eggWhite: { one: 'חלבון ביצה אחד', other: '{n} חלבוני ביצה' },
    banana: { one: 'בננה', other: '{n} בננות' },
    apple: { one: 'תפוח עץ', other: '{n} תפוחי עץ' },
    pita: { one: 'פיתה', other: '{n} פיתות' },
    tomato: { one: 'עגבנייה', other: '{n} עגבניות' },
    avocado: { one: 'אבוקדו', other: '{n} אבוקדו', part: '{n} אבוקדו', 1.5: 'אבוקדו וחצי' },
    date: { one: 'תמר אחד', other: '{n} תמרים' },
    almond: { one: 'שקד אחד', other: '{n} שקדים' },
    olive: { one: 'זית אחד', other: '{n} זיתים' },
    cracker: { one: 'קרקר אחד', other: '{n} קרקרים' },
    meatball: { one: 'קציצת בשר אחת', other: '{n} קציצות בשר' },
    pancake: { one: 'פנקייק אחד', other: '{n} פנקייקים' },
    proteinBar: { one: 'חטיף חלבון', other: '{n} חטיפי חלבון' },
    kebab: { one: 'קבב אחד', other: '{n} קבבים' },
    orange: { one: 'תפוז', other: '{n} תפוזים' },
    clementine: { one: 'קלמנטינה', other: '{n} קלמנטינות' },
    pear: { one: 'אגס', other: '{n} אגסים' },
    peach: { one: 'אפרסק', other: '{n} אפרסקים' },
  },
};

const en = {
  decimal: '.', numbers: FRACTIONS, g: 'g', ml: 'ml',
  join: '{u} {food}',
  units: {
    slice: { one: '1 slice', other: '{n} slices', part: '{n} slice' },
    cup: { one: '1 cup', other: '{n} cups', part: '{n} cup' },
    tbsp: { one: '1 tbsp', other: '{n} tbsp' },
    tsp: { one: '1 tsp', other: '{n} tsp' },
    scoop: { one: '1 scoop', other: '{n} scoops', part: '{n} scoop' },
    handful: { one: 'handful of' }, bowl: { one: 'bowl of' }, serving: { one: 'serving of' }, cut: { one: 'piece of' }, pot: { one: 'pot of' },
  },
  nouns: {
    egg: { one: '1 egg', other: '{n} eggs' },
    boiledEgg: { one: '1 hard-boiled egg', other: '{n} hard-boiled eggs' },
    eggWhite: { one: '1 egg white', other: '{n} egg whites' },
    banana: { one: '1 banana', other: '{n} bananas' },
    apple: { one: '1 apple', other: '{n} apples' },
    pita: { one: '1 pita', other: '{n} pitas' },
    tomato: { one: '1 tomato', other: '{n} tomatoes' },
    avocado: { one: '1 avocado', other: '{n} avocados', part: '{n} avocado' },
    date: { one: '1 date', other: '{n} dates' },
    almond: { one: '1 almond', other: '{n} almonds' },
    olive: { one: '1 olive', other: '{n} olives' },
    cracker: { one: '1 cracker', other: '{n} crackers' },
    meatball: { one: '1 meatball', other: '{n} meatballs' },
    pancake: { one: '1 pancake', other: '{n} pancakes' },
    proteinBar: { one: '1 protein bar', other: '{n} protein bars' },
    kebab: { one: '1 kebab', other: '{n} kebabs' },
    orange: { one: '1 orange', other: '{n} oranges' },
    clementine: { one: '1 clementine', other: '{n} clementines' },
    pear: { one: '1 pear', other: '{n} pears' },
    peach: { one: '1 peach', other: '{n} peaches' },
  },
};

const zh = {
  decimal: '.', numbers: FRACTIONS, g: '克', ml: '毫升',
  join: '{u}{food}',
  units: {
    slice: { other: '{n}片' }, cup: { other: '{n}杯' }, tbsp: { other: '{n}汤匙' }, tsp: { other: '{n}茶匙' }, scoop: { other: '{n}量勺' },
    handful: { other: '1把' }, bowl: { other: '1碗' }, serving: { other: '1份' }, cut: { other: '1块' }, pot: { other: '1盒' },
  },
  nouns: {
    egg: { other: '{n}个鸡蛋' }, boiledEgg: { other: '{n}个水煮蛋' }, eggWhite: { other: '{n}个蛋清' }, banana: { other: '{n}根香蕉' },
    apple: { other: '{n}个苹果' }, pita: { other: '{n}个皮塔饼' }, tomato: { other: '{n}个番茄' }, avocado: { other: '{n}个牛油果' },
    date: { other: '{n}颗椰枣' }, almond: { other: '{n}颗杏仁' }, olive: { other: '{n}颗橄榄' }, cracker: { other: '{n}块苏打饼干' },
    meatball: { other: '{n}个肉丸' }, pancake: { other: '{n}个美式松饼' }, proteinBar: { other: '{n}根蛋白棒' },
    kebab: { other: '{n}个烤肉串' }, orange: { other: '{n}个橙子' }, clementine: { other: '{n}个克莱门小柑橘' }, pear: { other: '{n}个梨' }, peach: { other: '{n}个桃子' },
  },
};

const hi = {
  decimal: '.', numbers: FRACTIONS, g: 'ग्राम', ml: 'मिली',
  join: '{u} {food}',
  units: {
    slice: { other: '{n} स्लाइस' }, cup: { other: '{n} कप' }, tbsp: { one: '{n} बड़ा चम्मच', other: '{n} बड़े चम्मच' },
    tsp: { one: '{n} छोटा चम्मच', other: '{n} छोटे चम्मच' }, scoop: { other: '{n} स्कूप' },
    handful: { other: '1 मुट्ठी' }, bowl: { other: '1 कटोरी' }, serving: { other: '1 सर्विंग' }, cut: { other: '1 टुकड़ा' }, pot: { other: '1 पैक' },
  },
  nouns: {
    egg: { one: '{n} अंडा', other: '{n} अंडे' }, boiledEgg: { one: '{n} उबला अंडा', other: '{n} उबले अंडे' },
    eggWhite: { other: '{n} अंडे की सफेदी' }, banana: { one: '{n} केला', other: '{n} केले' }, apple: { other: '{n} सेब' },
    pita: { other: '{n} पीटा ब्रेड' }, tomato: { other: '{n} टमाटर' }, avocado: { other: '{n} एवोकाडो' }, date: { other: '{n} खजूर' },
    almond: { other: '{n} बादाम' }, olive: { other: '{n} जैतून' }, cracker: { other: '{n} क्रैकर' }, meatball: { other: '{n} मीटबॉल' },
    pancake: { other: '{n} पैनकेक' }, proteinBar: { other: '{n} प्रोटीन बार' },
    kebab: { other: '{n} कबाब' }, orange: { one: '{n} संतरा', other: '{n} संतरे' }, clementine: { other: '{n} क्लेमेंटाइन' }, pear: { other: '{n} नाशपाती' }, peach: { other: '{n} आड़ू' },
  },
};

const es = {
  decimal: ',', numbers: FRACTIONS, g: 'g', ml: 'ml',
  join: '{u} de {food}',
  units: {
    slice: { one: '{n} rebanada', other: '{n} rebanadas', part: '{n} rebanada' },
    cup: { one: '{n} taza', other: '{n} tazas', part: '{n} taza' },
    tbsp: { one: '{n} cucharada', other: '{n} cucharadas', part: '{n} cucharada' },
    tsp: { one: '{n} cucharadita', other: '{n} cucharaditas', part: '{n} cucharadita' },
    scoop: { one: '{n} scoop', other: '{n} scoops', part: '{n} scoop' },
    handful: { other: '1 puñado' }, bowl: { other: '1 tazón' }, serving: { other: '1 porción' }, cut: { other: '1 trozo' }, pot: { other: '1 envase' },
  },
  nouns: {
    egg: { one: '{n} huevo', other: '{n} huevos' }, boiledEgg: { one: '{n} huevo duro', other: '{n} huevos duros' },
    eggWhite: { one: '{n} clara de huevo', other: '{n} claras de huevo' }, banana: { one: '{n} plátano', other: '{n} plátanos' },
    apple: { one: '{n} manzana', other: '{n} manzanas' }, pita: { one: '{n} pan pita', other: '{n} panes pita' },
    tomato: { one: '{n} tomate', other: '{n} tomates' }, avocado: { one: '{n} aguacate', other: '{n} aguacates', part: '{n} aguacate' },
    date: { one: '{n} dátil', other: '{n} dátiles' }, almond: { one: '{n} almendra', other: '{n} almendras' },
    olive: { one: '{n} aceituna', other: '{n} aceitunas' }, cracker: { one: '{n} galleta salada', other: '{n} galletas saladas' },
    meatball: { one: '{n} albóndiga', other: '{n} albóndigas' }, pancake: { one: '{n} tortita', other: '{n} tortitas' },
    proteinBar: { one: '{n} barrita de proteína', other: '{n} barritas de proteína' },
    kebab: { one: '{n} kebab', other: '{n} kebabs' }, orange: { one: '{n} naranja', other: '{n} naranjas' }, clementine: { one: '{n} clementina', other: '{n} clementinas' },
    pear: { one: '{n} pera', other: '{n} peras' }, peach: { one: '{n} durazno', other: '{n} duraznos' },
  },
};

const fr = {
  decimal: ',', numbers: FRACTIONS, g: 'g', ml: 'ml',
  join: '{u} de {food}',
  units: {
    slice: { one: '{n} tranche', other: '{n} tranches', part: '{n} tranche' },
    cup: { one: '{n} tasse', other: '{n} tasses', part: '{n} tasse' },
    tbsp: { one: '{n} cuillère à soupe', other: '{n} cuillères à soupe', part: '{n} cuillère à soupe' },
    tsp: { one: '{n} cuillère à café', other: '{n} cuillères à café', part: '{n} cuillère à café' },
    scoop: { one: '{n} dose', other: '{n} doses', part: '{n} dose' },
    handful: { other: '1 poignée' }, bowl: { other: '1 bol' }, serving: { other: '1 portion' }, cut: { other: '1 morceau' }, pot: { other: '1 pot' },
  },
  nouns: {
    egg: { one: '{n} œuf', other: '{n} œufs' }, boiledEgg: { one: '{n} œuf dur', other: '{n} œufs durs' },
    eggWhite: { one: '{n} blanc d’œuf', other: '{n} blancs d’œuf' }, banana: { one: '{n} banane', other: '{n} bananes' },
    apple: { one: '{n} pomme', other: '{n} pommes' }, pita: { one: '{n} pain pita', other: '{n} pains pita' },
    tomato: { one: '{n} tomate', other: '{n} tomates' }, avocado: { one: '{n} avocat', other: '{n} avocats', part: '{n} avocat' },
    date: { one: '{n} datte', other: '{n} dattes' }, almond: { one: '{n} amande', other: '{n} amandes' },
    olive: { one: '{n} olive', other: '{n} olives' }, cracker: { one: '{n} cracker', other: '{n} crackers' },
    meatball: { one: '{n} boulette de viande', other: '{n} boulettes de viande' }, pancake: { one: '{n} pancake', other: '{n} pancakes' },
    proteinBar: { one: '{n} barre protéinée', other: '{n} barres protéinées' },
    kebab: { one: '{n} kebab', other: '{n} kebabs' }, orange: { one: '{n} orange', other: '{n} oranges' }, clementine: { one: '{n} clémentine', other: '{n} clémentines' },
    pear: { one: '{n} poire', other: '{n} poires' }, peach: { one: '{n} pêche', other: '{n} pêches' },
  },
};

const ar = {
  decimal: '.', numbers: FRACTIONS, g: 'غرام', ml: 'مل',
  join: '{food} ({u})',
  weighed: '{food} — {u}',
  units: {
    slice: { few: '{n} شرائح', other: '{n} شريحة' }, cup: { few: '{n} أكواب', other: '{n} كوب' },
    tbsp: { few: '{n} ملاعق كبيرة', other: '{n} ملعقة كبيرة' }, tsp: { few: '{n} ملاعق صغيرة', other: '{n} ملعقة صغيرة' },
    scoop: { other: '{n} مغرفة' },
    handful: { other: 'حفنة' }, bowl: { other: 'وعاء' }, serving: { other: 'حصة' }, cut: { other: 'قطعة' }, pot: { other: 'عبوة' },
  },
  noun: { few: '{food} ({n} حبات)', other: '{food} ({n} حبة)' },
};

const bn = {
  decimal: '.', numbers: FRACTIONS, g: 'গ্রাম', ml: 'মিলি',
  join: '{u} {food}',
  units: {
    slice: { other: '{n} স্লাইস' }, cup: { other: '{n} কাপ' }, tbsp: { other: '{n} টেবিল চামচ' }, tsp: { other: '{n} চা চামচ' }, scoop: { other: '{n} স্কুপ' },
    handful: { other: '1 মুঠো' }, bowl: { other: '1 বাটি' }, serving: { other: '1 সার্ভিং' }, cut: { other: '1 টুকরো' }, pot: { other: '1 প্যাকেট' },
  },
  noun: '{n}টি {food}',
};

const pt = {
  decimal: ',', numbers: FRACTIONS, g: 'g', ml: 'ml',
  join: '{u} de {food}',
  units: {
    slice: { one: '{n} fatia', other: '{n} fatias', part: '{n} fatia' },
    cup: { one: '{n} xícara', other: '{n} xícaras', part: '{n} xícara' },
    tbsp: { one: '{n} colher de sopa', other: '{n} colheres de sopa', part: '{n} colher de sopa' },
    tsp: { one: '{n} colher de chá', other: '{n} colheres de chá', part: '{n} colher de chá' },
    scoop: { one: '{n} scoop', other: '{n} scoops', part: '{n} scoop' },
    handful: { other: '1 punhado' }, bowl: { other: '1 tigela' }, serving: { other: '1 porção' }, cut: { other: '1 pedaço' }, pot: { other: '1 pote' },
  },
  nouns: {
    egg: { one: '{n} ovo', other: '{n} ovos' }, boiledEgg: { one: '{n} ovo cozido', other: '{n} ovos cozidos' },
    eggWhite: { one: '{n} clara de ovo', other: '{n} claras de ovo' }, banana: { one: '{n} banana', other: '{n} bananas' },
    apple: { one: '{n} maçã', other: '{n} maçãs' }, pita: { one: '{n} pão pita', other: '{n} pães pita' },
    tomato: { one: '{n} tomate', other: '{n} tomates' }, avocado: { one: '{n} abacate', other: '{n} abacates', part: '{n} abacate' },
    date: { one: '{n} tâmara', other: '{n} tâmaras' }, almond: { one: '{n} amêndoa', other: '{n} amêndoas' },
    olive: { one: '{n} azeitona', other: '{n} azeitonas' }, cracker: { one: '{n} biscoito salgado', other: '{n} biscoitos salgados' },
    meatball: { one: '{n} almôndega', other: '{n} almôndegas' }, pancake: { one: '{n} panqueca americana', other: '{n} panquecas americanas' },
    proteinBar: { one: '{n} barra de proteína', other: '{n} barras de proteína' },
    kebab: { one: '{n} kebab', other: '{n} kebabs' }, orange: { one: '{n} laranja', other: '{n} laranjas' }, clementine: { one: '{n} clementina', other: '{n} clementinas' },
    pear: { one: '{n} pera', other: '{n} peras' }, peach: { one: '{n} pêssego', other: '{n} pêssegos' },
  },
};

const ru = {
  decimal: ',', numbers: FRACTIONS, g: 'г', ml: 'мл',
  join: '{food} ({u})',
  weighed: '{food} — {u}',
  units: {
    slice: { one: '{n} ломтик', few: '{n} ломтика', many: '{n} ломтиков', other: '{n} ломтика', part: '{n} ломтика' },
    cup: { one: '{n} стакан', few: '{n} стакана', many: '{n} стаканов', other: '{n} стакана', part: '{n} стакана' },
    tbsp: { one: '{n} столовая ложка', few: '{n} столовые ложки', many: '{n} столовых ложек', other: '{n} столовой ложки', part: '{n} столовой ложки' },
    tsp: { one: '{n} чайная ложка', few: '{n} чайные ложки', many: '{n} чайных ложек', other: '{n} чайной ложки', part: '{n} чайной ложки' },
    scoop: { one: '{n} мерная ложка', few: '{n} мерные ложки', many: '{n} мерных ложек', other: '{n} мерной ложки', part: '{n} мерной ложки' },
    handful: { other: 'горсть' }, bowl: { other: 'миска' }, serving: { other: 'порция' }, cut: { other: 'кусок' }, pot: { other: 'упаковка' },
  },
  noun: '{food} ({n} шт.)',
};

const ur = {
  decimal: '.', numbers: FRACTIONS, g: 'گرام', ml: 'ملی لیٹر',
  join: '{u} {food}',
  units: {
    slice: { other: '{n} سلائس' }, cup: { other: '{n} کپ' }, tbsp: { one: '{n} بڑا چمچ', other: '{n} بڑے چمچ' },
    tsp: { one: '{n} چھوٹا چمچ', other: '{n} چھوٹے چمچ' }, scoop: { other: '{n} اسکوپ' },
    handful: { other: '1 مٹھی' }, bowl: { other: '1 پیالہ' }, serving: { other: '1 سرونگ' }, cut: { other: '1 ٹکڑا' }, pot: { other: '1 پیکٹ' },
  },
  noun: '{n} عدد {food}',
};

const id = {
  decimal: ',', numbers: FRACTIONS, g: 'g', ml: 'ml',
  join: '{u} {food}',
  units: {
    slice: { other: '{n} lembar' }, cup: { other: '{n} gelas' }, tbsp: { other: '{n} sendok makan' }, tsp: { other: '{n} sendok teh' }, scoop: { other: '{n} scoop' },
    handful: { other: '1 genggam' }, bowl: { other: '1 mangkuk' }, serving: { other: '1 porsi' }, cut: { other: '1 potong' }, pot: { other: '1 kotak' },
  },
  noun: '{n} buah {food}',
};

// Names the menus write that the reader must know, so that every menu line reads back to its food (utils/calculations.js)
const aliases = [
  { id: 'areto:salad', names: ['vegetable salad'] },
  { id: 'areto:canned-tuna', names: ['canned tuna in water'] },
  { id: 'areto:chicken-vegetable-soup', names: ['chicken soup'] },
  { id: 'areto:greek-yogurt-0', names: ['Greek yogurt 0%'] },
  { id: 'areto:sirloin', names: ['beef sirloin', 'lean beef sirloin'] },
  { id: 'areto:schnitzel', names: ['chicken schnitzel'] },
  { id: 'areto:hamburger', names: ['beef burger'] },
  { id: 'areto:apple', names: ['תפוחי עץ'] },
  { id: 'areto:protein-bar', names: ['חטיפי חלבון'] },
  { id: 'areto:egg-white', names: ['חלבוני ביצה'] },
  { id: 'areto:pita', names: ['pães pita'] },
];

module.exports = { languages: { he, en, zh, hi, es, fr, ar, bn, pt, ru, ur, id }, aliases };
