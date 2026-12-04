"use client";

import { openCookieSettings } from "./CookieConsent";

export function CookieLink() {
  return (
    <button type="button" onClick={openCookieSettings} className="text-left hover:text-gold">
      Preferências de cookies
    </button>
  );
}
