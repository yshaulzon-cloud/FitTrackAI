// AdMob ad unit ids of the Areto app, from the owner's AdMob account (they are not secrets).
// While TEST_ADS is true the AdMob plugin swaps them for Google's test ads: nothing is earned, and
// tapping an ad cannot get the account banned. Set it to false only for the release build that
// should earn money, after the ads were checked on a real phone.
export const TEST_ADS = true;

export const AD_UNITS = Object.freeze({
  banner: 'ca-app-pub-5754218088233936/7793405009',
  interstitial: 'ca-app-pub-5754218088233936/3854159998',
  rewarded: 'ca-app-pub-5754218088233936/5816757162',
});
