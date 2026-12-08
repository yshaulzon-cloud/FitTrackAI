'use strict';
// Spanish words for the free-text reader (data/lexicon/index.js lists the fields). Written by hand at
// development time, no translation service; `reviewed: false` until a native speaker has read it
// (docs/food-i18n.md). Accents are folded by the reader, so "comí" and "comi" are the same word.
module.exports = {
  lang: 'es',
  reviewed: false,
  verbs: `comí comió comimos comieron comiste como comes come comen comiendo comer bebí bebió bebimos bebieron bebiste bebo bebes bebe beben
    bebiendo beber tomé tomó tomamos tomaron tomaste tomo tomas toma toman tomando tomar desayuné desayunó desayunamos almorcé almorzó almorzamos
    cené cenó cenamos merendé merendó merendamos piqué picó picamos probé probó probamos preparé preparó preparamos hice hizo hicimos pedí pidió
    pedimos compré compró compramos cociné cocinó horneé terminé acabé acabo he has ha hemos han estoy estás está estamos tuve tuvo tuvimos
    tengo tiene tenemos tenía fui fue fuimos voy vamos`,
  time: 'desayuno almuerzo comida cena merienda mañana tarde noche mediodía hoy ayer ahora después luego antes durante entonces mientras día días semana vez veces',
  places: 'casa restaurante trabajo oficina playa gimnasio escuela colegio calle ciudad cocina mesa fuera',
  connectors: 'y e también además',
  fillers: 'solo sólo solamente aproximadamente cerca como tipo unos unas',
  commonWords: 'el la los las un una lo al del yo mi me mis tu su sus que muy bien mal por para en sobre entre si no sí pero',
  states: 'frito asada asados asadas cocido cocida cocidos cocidas hervido hervida hervidos hervidas crudo cruda crudos crudas seco seca secos secas al_horno a_la_plancha a_la_parrilla',
  descriptors: 'asada asados asadas cocido cocida hervido hervida crudo cruda fresco fresca entero entera integral natural casero casera',
  fried: 'frito',
  heaped: 'colmada colmadas colmado rebosante',
  sandwich: 'sándwich sandwich bocadillo emparedado',
  stopwords: 'con de del en por para a al el la los las y e o u ni sin',
  of: 'de del',
  with: 'con',
  negators: 'sin',
  notWords: 'no nunca jamás',
  negVerbs: `comí bebí tomé desayuné almorcé cené probé pedí comimos bebimos tomamos como bebo tomo comer beber tomar comió bebió tomó merendé
    piqué preparé hice hacer`,
  negEnds: 'pero solo sólo solamente excepto sino aunque',
  alt: 'o u ni',
  negConnectors: 'y e ni o u',
  weak: 'un una',
  idioms: ['es pan comido', 'ser pan comido', 'pan comido', 'hasta las natillas', 'ni fu ni fa', 'no es moco de pavo', 'la cereza del pastel'],
  sizes: `pequeño:small pequeña:small pequeños:small pequeñas:small chico:small chica:small mediano:medium mediana:medium grande:large grandes:large
    enorme:huge enormes:huge gigante:huge gigantes:huge doble:double`,
  amounts: 'poco:little poca:little pocos:few pocas:few mucho:lot mucha:lot muchos:lot muchas:lot bastante:lot montón:lot algunos:few algunas:few varios:few varias:few',
  numbers: `dos:2 tres:3 cuatro:4 cinco:5 seis:6 siete:7 ocho:8 nueve:9 diez:10 once:11 doce:12 medio:0.5 media:0.5 cuarto:0.25 tercio:1/3 par:2 docena:12`,
  numberPairs: 'tres_cuartos:0.75 un_cuarto:0.25 un_medio:0.5 una_docena:12 media_docena:6',
  andHalfPairs: 'y_medio y_media',
  units: {
    g: 'g gr gramo gramos',
    kg: 'kg kilo kilos kilogramo kilogramos',
    ml: 'ml mililitro mililitros',
    l: 'l litro litros',
    tbsp: 'cucharada cucharadas cucharada_sopera cucharadas_soperas',
    tsp: 'cucharadita cucharaditas cucharada_pequeña',
    cup: 'taza tazas vaso vasos copa copas jarra',
    slice: 'rebanada rebanadas loncha lonchas tajada tajadas rodaja rodajas lámina láminas',
    cube: 'cubo cubos cubito cubitos terrón terrones',
    handful: 'puñado puñados',
    scoop: 'bola bolas cucharón scoop',
    plate: 'plato platos',
    bowl: 'tazón tazones cuenco cuencos bol',
    serving: 'porción porciones ración raciones',
    can: 'lata latas',
    bottle: 'botella botellas',
    bag: 'bolsa bolsas bolsita',
    pack: 'paquete paquetes caja cajas envase envases',
    bite: 'bocado bocados mordisco mordiscos',
    sip: 'sorbo sorbos trago tragos',
    piece: 'pieza piezas unidad unidades trozo trozos pedazo pedazos',
  },
};
