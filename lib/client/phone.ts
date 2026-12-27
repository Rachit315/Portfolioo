/** Where Home becomes a page of sections. The same query as in app/phone.css. */
export const PHONE = "(max-width: 640px) and (max-aspect-ratio: 5/4)";
export const isPhone = () => window.matchMedia(PHONE).matches;
