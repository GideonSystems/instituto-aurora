"use client";

import { openCookieSettings } from "./CookieConsent";

export function CookieLink() {
  return (
    <button type="button" onClick={openCookieSettings} className="inline-flex min-h-10 items-center text-left hover:text-emerald">
      Preferências de cookies
    </button>
  );
}
