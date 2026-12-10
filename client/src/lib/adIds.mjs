// AdMob ad unit ids of the Areto app, from the owner's AdMob account (they are not secrets).
// While TEST_ADS is true the AdMob plugin swaps them for Google's test ads: nothing is earned, and
// tapping an ad cannot get the account banned. It is false since 1.8.0, so real ads are served:
// never tap them on your own phone. Set it back to true for a development build.
export const TEST_ADS = false;

export const AD_UNITS = Object.freeze({
  banner: 'ca-app-pub-5754218088233936/7793405009',
  interstitial: 'ca-app-pub-5754218088233936/3854159998',
  rewarded: 'ca-app-pub-5754218088233936/5816757162',
});
