// Brand and service settings. Change the app's name, tagline or Dropbox app key here only.
export const BRAND = {
  name: "Grandpa's Toy Shop",
  shortName: 'Toy Shop',
  tagline: 'A treasure hunt through the past',
};

export const DROPBOX = {
  // Filled in after the Dropbox app is registered (App Console > your app > App key).
  appKey: 'a31vrysd2x4qod0',
};

// Where the app is served from; used as the Dropbox sign-in return address.
export const REDIRECT_URI = new URL('./', location.href).href.split('?')[0].split('#')[0];
