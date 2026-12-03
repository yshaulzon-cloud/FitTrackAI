// Credit for the official food databases the nutrition values come from (task 16, docs/food-sources.md §8–9).
// Shown ONCE, in Settings → "פרטיות ונתונים" (the user's decision, Nov 29 2026), nowhere else in the app.
// The wording follows each licence: BLS (CC BY 4.0) and AFCD (CC BY 4.0) name the holder, UK CoFID uses the fixed
// Open Government Licence v3.0 sentence, the Canadian Nutrient File the fixed Open Government Licence – Canada
// sentence; USDA FoodData Central is public domain (CC0) and asks to be cited; data.gov.il asks to cite the source.
// No data is sent anywhere: the values are static on the server, so privacy.html and LegalModal are unchanged.

export const FOOD_SOURCES = [
  {
    he: 'משרד הבריאות, מאגר המידע התזונתי הלאומי (data.gov.il)',
    en: 'Israel Ministry of Health, National Nutrition Database (data.gov.il)',
  },
  {
    he: 'U.S. Department of Agriculture, Agricultural Research Service, FoodData Central (נחלת הכלל, CC0)',
    en: 'U.S. Department of Agriculture, Agricultural Research Service, FoodData Central (public domain, CC0)',
  },
  {
    he: 'Max Rubner-Institut (2025): Bundeslebensmittelschlüssel (BLS), Version 4.0 — Deutsche Nährstoffdatenbank. Karlsruhe. DOI: 10.25826/Data20251217-134202-0, ברישיון CC BY 4.0',
    en: 'Max Rubner-Institut (2025): Bundeslebensmittelschlüssel (BLS), Version 4.0 — Deutsche Nährstoffdatenbank. Karlsruhe. DOI: 10.25826/Data20251217-134202-0, licensed under CC BY 4.0',
    license: 'https://creativecommons.org/licenses/by/4.0/',
  },
  {
    he: 'Contains public sector information licensed under the Open Government Licence v3.0 (UK CoFID 2021)',
    en: 'Contains public sector information licensed under the Open Government Licence v3.0 (UK CoFID 2021)',
    license: 'https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/',
  },
  {
    he: 'Contains information licensed under the Open Government Licence – Canada (Canadian Nutrient File)',
    en: 'Contains information licensed under the Open Government Licence – Canada (Canadian Nutrient File)',
    license: 'https://open.canada.ca/en/open-government-licence-canada',
  },
  {
    he: '© Food Standards Australia New Zealand, Australian Food Composition Database Release 3, ברישיון CC BY 4.0',
    en: '© Food Standards Australia New Zealand, Australian Food Composition Database Release 3, licensed under CC BY 4.0',
    license: 'https://creativecommons.org/licenses/by/4.0/',
  },
];

export function attributionText(isHe) {
  return {
    title: isHe ? 'מקורות נתוני התזונה' : 'Nutrition data sources',
    intro: isHe ? 'ערכי התזונה באפליקציה מבוססים על מאגרים רשמיים:' : 'Nutrition values in this app are based on official databases:',
    sources: FOOD_SOURCES.map((s) => ({ text: isHe ? s.he : s.en, license: s.license || null })),
    note: isHe
      ? 'הנתונים נבחרו, עוגלו לספרה אחת אחרי הנקודה, ושמות תורגמו לעברית. הגופים האלה אינם קשורים לאפליקציה ואינם נותנים לה חסות.'
      : 'Records were selected, rounded to one decimal place, and names were translated. These organisations are not affiliated with and do not endorse this app.',
    licenseLabel: isHe ? 'רישיון' : 'Licence',
  };
}
