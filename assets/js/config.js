/* Settings for the whole kit. */
window.OSKit = window.OSKit || {};
OSKit.config = {
  /*
   * One entry per file in assets/js/lang/. The first is the default.
   * To add French: copy en.js to fr.js, translate it, and add 'fr' here.
   */
  languages: ['en', 'es'],

  /* 'system', 'light' or 'dark'. Visitors can change it. */
  theme: 'system',

  /*
   * Page of the "Help" link in the header, one per language. Use '' to remove the link.
   * A language without a page here opens the one of the default language.
   */
  help: ''
};
