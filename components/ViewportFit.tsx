"use client";

import { useEffect } from "react";

/**
 * iPhone e iPad: trava o zoom automático da página (ao tocar num campo ou girar a tela), que no app
 * da tela de início não tem como desfazer. O iOS continua deixando a pessoa ampliar com dois dedos,
 * então ninguém perde o zoom de acessibilidade. No Android isso não é preciso e não é aplicado,
 * porque lá a mesma regra também tiraria o zoom com dois dedos.
 */
export function ViewportFit() {
  useEffect(() => {
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    if (!ios) return;
    const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
    if (meta && !/maximum-scale/.test(meta.content)) meta.content = `${meta.content}, maximum-scale=1`;
  }, []);
  return null;
}
