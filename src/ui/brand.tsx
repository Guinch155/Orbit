import { WORDMARK_HD } from "./brand-raster";
import { useEffect, useId, useState } from "react";
import { tr } from "./i18n";
/**
 * IDENTITÉ « ORBIT »
 * Logo : une planète sombre qui se fond dans la nuit, cerclée d'un anneau néon (cyan → violet →
 * rose → or) dont la lumière se reflète sur elle — tous tes wallets gravitent autour d'une seule vue.
 * Fond : constellation de nœuds reliés (réseau de blockchains), grandes orbites
 * et halos, très discrets pour ne jamais gêner la lecture.
 */
export const APP_NAME = "Orbit";

export const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" ><defs>  <linearGradient id="ring" x1="60" y1="350" x2="455" y2="175" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#5ff7ff"/><stop offset="0.22" stop-color="#62c8ff"/><stop offset="0.38" stop-color="#7b7cff"/><stop offset="0.55" stop-color="#d35cff"/><stop offset="0.7" stop-color="#ff6fc4"/><stop offset="0.85" stop-color="#ff9f7a"/><stop offset="1" stop-color="#ffe27a"/></linearGradient>  <radialGradient id="body" cx="0.74" cy="0.26" r="0.9">    <stop offset="0" stop-color="#2b2a1e"/><stop offset=".32" stop-color="#0c0c09"/><stop offset=".58" stop-color="#020202"/><stop offset="1" stop-color="#000"/>  </radialGradient>  <radialGradient id="rim" cx="0.80" cy="0.18" r="0.55"><stop offset="0" stop-color="#ffd9a0" stop-opacity=".10"/><stop offset="1" stop-color="#ffd9a0" stop-opacity="0"/></radialGradient>  <clipPath id="planet"><circle cx="256" cy="262" r="150"/></clipPath>  <filter id="glow" x="-20%" y="-60%" width="140%" height="220%">    <feGaussianBlur stdDeviation="6" result="b1"/><feGaussianBlur in="SourceGraphic" stdDeviation="2" result="b2"/>    <feMerge><feMergeNode in="b1"/><feMergeNode in="b2"/><feMergeNode in="SourceGraphic"/></feMerge>  </filter>  <filter id="refl" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="34"/></filter></defs><rect  rx="112" fill="#000"/><path d="M 444.7 181.9 A 205 64 -23 0 0 67.3 342.1" fill="none" stroke="url(#ring)" stroke-width="21" stroke-linecap="round" filter="url(#glow)"/><circle cx="256" cy="262" r="150" fill="url(#body)"/><g clip-path="url(#planet)">  <circle cx="256" cy="262" r="150" fill="url(#rim)"/>  <!-- reflet du néon sur la planète : l'anneau lui-même, très flouté -->  <path d="M 67.3 342.1 A 205 64 -23 0 0 444.7 181.9" fill="none" stroke="url(#ring)" stroke-width="80" filter="url(#refl)" opacity=".6"/></g><path d="M 67.3 342.1 A 205 64 -23 0 0 444.7 181.9" fill="none" stroke="url(#ring)" stroke-width="21" stroke-linecap="round" filter="url(#glow)"/></svg>`;

export const LOGO_DATA_URI = `data:image/svg+xml;utf8,${encodeURIComponent(LOGO_SVG)}`;

export function Logo({ size = 30 }: { size?: number }) {
  return <img src={LOGO_DATA_URI} width={size} height={size} alt="" aria-hidden="true" style={{ display: "block", borderRadius: size * 0.25, flex: "none" }} />;
}

/** Le mot « Orbit », écrit d'un seul trait par l'étoile filante (tracé à la main), puis sa traînée. */
/** tracé central, posé sur une courbe d'orbite (monte au milieu, redescend vers l'étoile) */
const WORD = "M 14.0 75.4 C 20.0 50.3, 46.0 19.8, 70.0 18.1 C 92.0 17.5, 96.0 45.1, 84.0 68.4 C 72.0 91.9, 40.0 102.8, 30.0 88.5 C 22.0 75.9, 34.0 47.8, 58.0 33.9 C 70.0 28.1, 80.0 28.8, 84.0 34.4 C 88.0 41.9, 94.0 51.3, 100.0 58.7 C 103.0 53.4, 107.0 49.1, 111.0 49.8 C 115.0 50.6, 113.0 55.7, 109.0 56.0 C 107.0 56.1, 111.0 50.8, 117.0 50.4 C 122.0 51.2, 121.0 61.2, 119.0 71.3 C 118.0 77.4, 117.0 82.4, 118.0 85.4 C 120.0 77.3, 126.0 69.0, 134.0 66.7 C 140.0 52.6, 152.0 18.6, 150.0 8.6 C 148.0 0.6, 138.0 6.7, 138.0 26.7 C 138.0 50.7, 138.0 72.7, 140.0 84.6 C 142.0 70.6, 158.0 58.7, 163.0 68.9 C 168.0 81.1, 154.0 88.7, 146.0 84.6 C 154.0 82.7, 164.0 68.9, 174.0 63.4 C 176.0 61.6, 178.0 57.7, 180.0 55.8 C 178.0 67.7, 176.0 79.6, 182.0 86.0 C 188.0 88.5, 194.0 79.0, 198.0 69.5 C 202.0 55.9, 206.0 30.4, 208.0 18.6 C 204.0 46.1, 202.0 75.9, 208.0 88.6 C 214.0 95.4, 228.0 87.6, 240.0 71.6 C 256.0 50.7, 282.0 40.4, 318.0 33.1";
/** contour du trait « à la plume » : épais dans les courbes et les angles, fin dans les parties droites (calculé d'après WORD) */
const WORD_INK = "M14.3 75.5 L15.0 73.0 L15.9 70.5 L16.8 67.9 L17.9 65.4 L19.1 62.8 L20.4 60.2 L21.8 57.7 L23.2 55.2 L24.8 52.7 L26.5 50.2 L28.2 47.8 L30.1 45.4 L32.0 43.1 L33.9 40.8 L35.9 38.6 L38.0 36.5 L40.1 34.4 L42.3 32.5 L44.5 30.7 L46.8 28.9 L49.0 27.4 L51.4 25.9 L53.7 24.5 L56.0 23.4 L58.4 22.3 L60.8 21.4 L63.1 20.7 L65.5 20.2 L67.8 19.9 L70.1 19.7 L72.0 19.9 L73.9 20.1 L75.6 20.5 L77.2 21.1 L78.7 21.7 L80.0 22.5 L81.3 23.4 L82.5 24.4 L83.6 25.5 L84.6 26.7 L85.5 28.1 L86.4 29.6 L87.1 31.1 L87.8 32.8 L88.3 34.6 L88.8 36.5 L89.1 38.5 L89.3 40.5 L89.4 42.6 L89.4 44.8 L89.2 47.0 L89.0 49.3 L88.7 51.6 L88.2 53.9 L87.6 56.2 L86.9 58.6 L86.1 60.9 L85.2 63.3 L84.1 65.6 L83.0 67.9 L81.7 70.1 L80.4 72.3 L78.9 74.3 L77.3 76.3 L75.7 78.2 L73.9 80.1 L72.1 81.8 L70.2 83.4 L68.3 84.9 L66.2 86.3 L64.2 87.5 L62.1 88.7 L60.0 89.8 L57.9 90.7 L55.8 91.5 L53.7 92.1 L51.7 92.6 L49.6 93.0 L47.6 93.2 L45.7 93.3 L43.8 93.3 L42.1 93.1 L40.4 92.8 L38.8 92.3 L37.4 91.8 L36.0 91.1 L34.8 90.3 L33.7 89.4 L32.7 88.3 L31.8 87.2 L31.2 86.2 L30.6 85.1 L30.1 83.8 L29.7 82.4 L29.4 80.9 L29.2 79.3 L29.1 77.6 L29.2 75.8 L29.4 74.0 L29.7 72.1 L30.1 70.2 L30.7 68.2 L31.3 66.2 L32.1 64.2 L33.0 62.2 L34.0 60.1 L35.1 58.1 L36.4 56.1 L37.7 54.1 L39.1 52.1 L40.7 50.1 L42.3 48.2 L44.0 46.3 L45.8 44.5 L47.7 42.7 L49.7 41.0 L51.8 39.3 L54.0 37.8 L56.3 36.4 L58.6 35.0 L59.8 34.6 L60.9 34.1 L62.0 33.6 L63.1 33.1 L64.2 32.8 L65.3 32.5 L66.4 32.2 L67.4 32.0 L68.4 31.8 L69.4 31.7 L70.4 31.6 L71.3 31.6 L72.2 31.6 L73.1 31.6 L73.9 31.7 L74.7 31.8 L75.5 31.9 L76.2 32.1 L76.9 32.3 L77.6 32.6 L78.2 32.8 L78.7 33.1 L79.2 33.5 L79.7 33.8 L80.1 34.1 L80.5 34.5 L80.9 34.8 L81.3 35.1 L81.8 35.4 L82.2 35.5 L82.9 36.0 L83.7 36.5 L84.4 37.2 L85.0 37.9 L85.5 38.7 L86.0 39.5 L86.5 40.3 L87.0 41.1 L87.5 41.9 L88.0 42.8 L88.5 43.6 L89.0 44.4 L89.6 45.3 L90.1 46.1 L90.7 47.0 L91.2 47.8 L91.8 48.7 L92.3 49.5 L92.9 50.4 L93.5 51.2 L94.0 52.0 L94.6 52.9 L95.2 53.7 L95.8 54.5 L96.3 55.4 L96.8 56.3 L97.1 57.2 L97.4 58.3 L97.7 59.3 L99.5 61.0 L102.3 59.3 L102.4 58.7 L102.5 58.1 L102.6 57.5 L102.8 57.0 L103.2 56.5 L103.5 56.1 L103.9 55.7 L104.2 55.4 L104.6 55.0 L105.0 54.7 L105.4 54.4 L105.8 54.1 L106.2 53.8 L106.5 53.6 L106.9 53.4 L107.3 53.3 L107.7 53.1 L108.0 53.0 L108.3 52.9 L108.6 52.7 L108.8 52.6 L109.1 52.5 L109.3 52.5 L109.5 52.4 L109.8 52.4 L110.0 52.3 L110.2 52.3 L110.4 52.3 L110.5 52.4 L110.6 52.4 L110.7 52.4 L110.8 52.4 L110.8 52.4 L110.7 52.4 L110.7 52.4 L110.7 52.3 L110.6 52.2 L110.6 52.2 L110.6 52.1 L110.6 52.1 L110.6 52.1 L110.6 52.1 L110.6 52.2 L110.5 52.2 L110.5 52.3 L110.5 52.4 L110.4 52.5 L110.3 52.6 L110.2 52.7 L110.1 52.8 L110.0 52.9 L109.9 53.0 L109.8 53.1 L109.6 53.2 L109.5 53.2 L109.3 53.3 L109.2 53.4 L109.0 53.4 L108.8 53.4 L109.2 53.4 L109.8 53.6 L110.5 54.1 L110.9 54.8 L111.1 55.4 L111.1 55.9 L111.0 56.1 L111.0 56.2 L111.0 56.2 L111.0 56.1 L111.1 56.0 L111.2 55.9 L111.4 55.7 L111.5 55.5 L111.7 55.3 L111.9 55.0 L112.2 54.8 L112.4 54.5 L112.7 54.3 L113.0 54.1 L113.4 53.9 L113.7 53.7 L114.1 53.5 L114.5 53.4 L114.9 53.2 L115.4 53.1 L115.8 53.1 L116.3 53.0 L116.7 53.0 L116.9 53.0 L116.7 53.0 L116.8 53.0 L116.9 53.1 L117.0 53.1 L117.1 53.2 L117.2 53.4 L117.3 53.6 L117.4 53.8 L117.6 54.2 L117.8 54.6 L118.0 55.0 L118.3 55.5 L118.5 56.1 L118.8 56.7 L119.0 57.4 L119.1 58.1 L119.2 58.9 L119.3 59.8 L119.3 60.6 L119.3 61.5 L119.3 62.4 L119.2 63.3 L119.2 64.2 L119.1 65.2 L119.0 66.2 L118.9 67.2 L118.8 68.2 L118.7 69.2 L118.5 70.2 L118.3 71.2 L118.2 71.8 L118.2 72.4 L118.2 73.0 L118.1 73.6 L118.0 74.2 L117.8 74.7 L117.6 75.3 L117.5 75.8 L117.3 76.3 L117.2 76.9 L117.0 77.4 L116.9 77.9 L116.8 78.4 L116.6 78.9 L116.5 79.4 L116.3 79.9 L116.2 80.3 L116.1 80.8 L115.9 81.3 L115.8 81.7 L115.7 82.2 L115.5 82.6 L115.4 83.1 L115.3 83.5 L115.2 84.0 L115.2 84.5 L115.2 84.9 L115.3 85.3 L115.5 85.8 L120.0 86.6 L120.2 85.2 L120.2 84.3 L120.3 83.5 L120.4 82.7 L120.7 81.9 L121.0 81.2 L121.4 80.4 L121.7 79.7 L122.1 78.9 L122.5 78.2 L123.0 77.5 L123.5 76.8 L123.9 76.2 L124.4 75.5 L125.0 74.9 L125.5 74.2 L126.1 73.7 L126.7 73.1 L127.2 72.6 L127.8 72.0 L128.5 71.6 L129.1 71.1 L129.8 70.7 L130.4 70.3 L131.1 70.0 L131.8 69.7 L132.5 69.5 L133.2 69.3 L133.9 69.1 L135.7 68.1 L136.4 66.0 L136.7 64.2 L137.0 62.3 L137.4 60.4 L138.0 58.4 L138.7 56.4 L139.5 54.3 L140.2 52.2 L141.0 50.0 L141.8 47.8 L142.6 45.5 L143.4 43.2 L144.1 40.9 L144.9 38.6 L145.6 36.3 L146.3 34.0 L147.0 31.7 L147.6 29.5 L148.2 27.3 L148.8 25.2 L149.4 23.1 L149.9 21.1 L150.3 19.1 L150.8 17.3 L151.2 15.6 L151.5 13.9 L151.9 12.3 L152.2 10.9 L152.3 9.5 L152.4 8.1 L152.2 7.0 L151.8 6.1 L151.3 5.2 L150.8 4.4 L150.0 3.7 L149.2 3.2 L148.3 2.8 L147.3 2.6 L146.3 2.6 L145.3 2.8 L144.4 3.1 L143.6 3.5 L142.8 4.1 L142.1 4.7 L141.4 5.5 L140.8 6.4 L140.3 7.3 L139.9 8.4 L139.5 9.5 L139.1 10.6 L138.7 11.9 L138.3 13.2 L138.0 14.6 L137.7 16.1 L137.4 17.6 L137.2 19.3 L137.1 21.0 L137.1 22.8 L137.1 24.7 L137.2 26.7 L137.4 29.1 L137.5 31.5 L137.6 33.8 L137.6 36.2 L137.6 38.5 L137.6 40.8 L137.6 43.1 L137.6 45.3 L137.6 47.5 L137.6 49.7 L137.6 51.9 L137.7 54.0 L137.7 56.1 L137.7 58.2 L137.7 60.2 L137.8 62.2 L137.8 64.1 L137.9 66.0 L137.9 67.9 L138.0 69.7 L138.0 71.4 L138.1 73.1 L138.2 74.8 L138.3 76.4 L138.3 77.9 L138.3 79.4 L138.1 80.9 L137.9 82.3 L137.8 83.7 L140.8 86.7 L142.3 83.7 L142.4 82.3 L142.7 81.0 L143.0 79.8 L143.5 78.5 L144.1 77.3 L144.7 76.2 L145.4 75.1 L146.2 74.0 L147.0 73.0 L147.8 72.1 L148.7 71.3 L149.6 70.5 L150.5 69.8 L151.4 69.2 L152.4 68.7 L153.3 68.3 L154.2 68.0 L155.1 67.8 L155.8 67.7 L156.5 67.7 L157.2 67.7 L157.7 67.7 L158.2 67.8 L158.7 67.9 L159.1 68.2 L159.5 68.5 L159.9 68.8 L160.3 69.3 L160.7 69.9 L161.1 70.8 L161.4 71.8 L161.6 72.7 L161.6 73.6 L161.6 74.4 L161.5 75.2 L161.3 76.0 L161.1 76.7 L160.8 77.4 L160.5 78.1 L160.1 78.7 L159.7 79.4 L159.2 80.0 L158.6 80.5 L158.0 81.1 L157.4 81.6 L156.7 82.0 L156.0 82.4 L155.2 82.7 L154.4 83.0 L153.6 83.2 L152.8 83.3 L152.0 83.4 L151.2 83.4 L150.5 83.4 L149.8 83.2 L149.1 83.1 L148.4 82.8 L147.8 82.6 L148.5 84.5 L147.6 86.6 L148.5 86.1 L149.3 85.5 L150.2 84.9 L151.0 84.2 L151.9 83.5 L152.7 82.7 L153.6 81.9 L154.4 81.1 L155.3 80.3 L156.1 79.4 L157.0 78.5 L157.9 77.6 L158.8 76.7 L159.6 75.8 L160.6 74.9 L161.5 74.0 L162.5 73.1 L163.5 72.3 L164.6 71.5 L165.6 70.7 L166.6 69.9 L167.6 69.1 L168.7 68.3 L169.7 67.6 L170.7 66.9 L171.7 66.3 L172.8 65.8 L173.9 65.4 L175.1 65.1 L175.8 64.9 L176.1 64.7 L176.3 64.4 L176.5 64.0 L176.6 63.7 L176.7 63.3 L176.8 62.9 L176.9 62.5 L177.0 62.2 L177.1 61.8 L177.2 61.5 L177.2 61.1 L177.3 60.7 L177.4 60.4 L177.6 60.0 L177.8 59.8 L178.1 59.5 L178.3 59.3 L178.7 59.1 L179.0 58.9 L179.3 58.7 L179.6 58.6 L179.9 58.4 L180.2 58.2 L180.5 58.1 L180.8 58.0 L181.1 57.9 L181.3 57.8 L181.5 57.7 L177.8 55.8 L177.9 56.7 L178.2 58.0 L178.4 59.2 L178.4 60.4 L178.3 61.6 L178.1 62.8 L177.9 64.0 L177.7 65.1 L177.5 66.3 L177.3 67.4 L177.2 68.5 L177.0 69.7 L176.9 70.8 L176.8 71.9 L176.7 73.0 L176.7 74.0 L176.6 75.1 L176.6 76.2 L176.7 77.2 L176.7 78.2 L176.8 79.3 L177.0 80.3 L177.2 81.3 L177.4 82.2 L177.7 83.2 L178.0 84.2 L178.4 85.1 L178.9 86.0 L179.5 86.9 L180.5 88.1 L181.9 88.7 L182.8 88.9 L183.7 89.0 L184.6 89.0 L185.5 88.9 L186.3 88.6 L187.2 88.3 L187.9 87.9 L188.7 87.5 L189.3 86.9 L189.9 86.3 L190.5 85.6 L191.0 84.9 L191.6 84.1 L192.1 83.3 L192.6 82.6 L193.0 81.8 L193.5 80.9 L194.0 80.1 L194.5 79.2 L195.0 78.3 L195.4 77.5 L195.9 76.5 L196.3 75.6 L196.8 74.7 L197.3 73.8 L197.8 72.8 L198.3 71.9 L198.8 71.0 L199.3 69.9 L199.6 68.4 L199.8 66.9 L200.1 65.3 L200.3 63.7 L200.7 62.0 L201.0 60.3 L201.4 58.5 L201.7 56.7 L202.1 54.9 L202.5 53.0 L202.8 51.1 L203.2 49.2 L203.5 47.3 L203.9 45.4 L204.2 43.5 L204.6 41.5 L204.9 39.7 L205.2 37.8 L205.5 35.9 L205.8 34.1 L206.1 32.3 L206.4 30.6 L206.7 28.8 L207.0 27.2 L207.3 25.6 L207.7 24.1 L208.2 22.7 L208.9 21.4 L209.5 20.1 L206.2 18.4 L206.0 21.1 L206.1 24.0 L206.1 26.8 L205.9 29.6 L205.6 32.4 L205.3 35.2 L205.0 37.9 L204.8 40.7 L204.5 43.4 L204.3 46.1 L204.1 48.8 L203.9 51.4 L203.8 54.0 L203.6 56.6 L203.6 59.1 L203.5 61.6 L203.5 64.0 L203.5 66.4 L203.5 68.7 L203.6 71.0 L203.7 73.2 L203.8 75.3 L204.0 77.3 L204.2 79.3 L204.5 81.2 L204.7 83.0 L204.9 84.7 L205.2 86.4 L205.4 88.1 L206.0 89.8 L206.9 91.1 L207.8 91.9 L208.8 92.5 L209.9 93.0 L211.0 93.3 L212.1 93.5 L213.3 93.6 L214.4 93.5 L215.6 93.2 L216.8 92.9 L217.9 92.4 L219.0 91.9 L220.2 91.3 L221.3 90.7 L222.5 90.0 L223.6 89.2 L224.8 88.4 L226.0 87.5 L227.2 86.6 L228.4 85.5 L229.7 84.5 L230.9 83.3 L232.1 82.1 L233.4 80.9 L234.6 79.6 L235.8 78.2 L237.0 76.7 L238.2 75.2 L239.4 73.7 L240.6 72.1 L242.3 70.1 L244.0 68.2 L245.8 66.3 L247.6 64.5 L249.5 62.7 L251.4 61.0 L253.4 59.4 L255.5 57.8 L257.6 56.2 L259.8 54.7 L262.1 53.3 L264.4 51.9 L266.8 50.5 L269.3 49.2 L271.9 48.0 L274.5 46.8 L277.1 45.6 L279.9 44.5 L282.7 43.4 L285.5 42.3 L288.5 41.2 L291.5 40.2 L294.6 39.2 L297.7 38.3 L300.9 37.4 L304.2 36.5 L307.6 35.7 L311.0 34.9 L314.5 34.1 L318.0 33.3 L318.0 32.9 L316.2 33.3 L312.6 34.0 L309.1 34.7 L305.7 35.5 L302.4 36.3 L299.1 37.1 L295.9 37.9 L292.7 38.8 L289.6 39.7 L286.6 40.6 L283.7 41.6 L280.8 42.6 L277.9 43.6 L275.2 44.7 L272.5 45.9 L269.9 47.1 L267.3 48.4 L264.8 49.7 L262.4 51.0 L260.0 52.5 L257.7 53.9 L255.5 55.5 L253.3 57.0 L251.2 58.7 L249.2 60.4 L247.2 62.2 L245.3 64.0 L243.5 66.0 L241.8 68.0 L240.2 70.0 L238.8 71.9 L237.6 73.4 L236.3 74.9 L235.0 76.2 L233.8 77.6 L232.5 78.8 L231.3 80.0 L230.1 81.2 L228.8 82.2 L227.6 83.2 L226.4 84.2 L225.1 85.0 L223.9 85.8 L222.8 86.5 L221.6 87.0 L220.5 87.6 L219.4 88.0 L218.3 88.3 L217.3 88.5 L216.3 88.7 L215.4 88.7 L214.6 88.7 L213.8 88.6 L213.1 88.5 L212.5 88.4 L212.0 88.2 L211.5 88.0 L211.0 87.8 L210.5 87.5 L210.2 87.4 L209.8 87.0 L209.0 85.9 L208.3 84.6 L207.6 83.1 L207.1 81.5 L206.6 79.8 L206.2 78.0 L205.9 76.1 L205.6 74.0 L205.4 71.9 L205.2 69.8 L205.1 67.5 L205.0 65.2 L204.9 62.8 L204.9 60.4 L205.0 57.9 L205.0 55.4 L205.1 52.8 L205.2 50.2 L205.4 47.5 L205.6 44.9 L205.8 42.1 L206.0 39.4 L206.3 36.7 L206.6 33.9 L206.9 31.1 L207.4 28.4 L208.0 25.6 L208.8 22.9 L209.5 20.2 L206.1 18.8 L206.1 20.2 L206.3 21.6 L206.5 23.1 L206.5 24.7 L206.3 26.2 L206.1 27.9 L205.8 29.6 L205.4 31.3 L205.1 33.0 L204.8 34.9 L204.5 36.7 L204.2 38.5 L203.8 40.4 L203.4 42.3 L203.1 44.2 L202.7 46.1 L202.3 48.1 L202.0 50.0 L201.6 51.8 L201.2 53.7 L200.8 55.5 L200.4 57.3 L200.0 59.1 L199.5 60.8 L199.1 62.5 L198.6 64.1 L198.1 65.6 L197.5 67.1 L196.9 68.4 L196.5 69.5 L196.2 70.4 L195.8 71.4 L195.5 72.3 L195.1 73.3 L194.7 74.2 L194.2 75.0 L193.7 75.9 L193.1 76.7 L192.6 77.5 L192.1 78.2 L191.5 79.0 L190.9 79.7 L190.3 80.3 L189.8 80.9 L189.2 81.4 L188.6 81.9 L187.9 82.3 L187.3 82.6 L186.8 82.9 L186.3 83.1 L185.8 83.3 L185.4 83.5 L185.0 83.6 L184.7 83.7 L184.3 83.8 L184.0 83.8 L183.8 83.8 L183.5 83.8 L183.5 83.8 L183.5 83.8 L183.1 83.5 L182.7 83.0 L182.2 82.4 L181.8 81.8 L181.4 81.2 L181.0 80.5 L180.7 79.7 L180.4 79.0 L180.2 78.1 L179.9 77.3 L179.7 76.4 L179.6 75.4 L179.4 74.5 L179.3 73.5 L179.2 72.5 L179.2 71.4 L179.2 70.3 L179.2 69.2 L179.2 68.2 L179.3 67.0 L179.4 65.9 L179.5 64.8 L179.6 63.6 L179.7 62.4 L179.9 61.2 L180.2 60.1 L180.7 59.0 L181.3 57.9 L182.0 56.6 L181.8 54.6 L178.0 54.4 L177.8 54.7 L177.6 55.1 L177.5 55.5 L177.4 55.9 L177.4 56.2 L177.3 56.6 L177.2 57.0 L177.1 57.3 L177.0 57.7 L176.9 58.1 L176.8 58.4 L176.7 58.8 L176.5 59.1 L176.3 59.4 L176.0 59.6 L175.7 59.8 L175.4 60.0 L175.1 60.2 L174.8 60.4 L174.5 60.5 L174.2 60.7 L173.9 60.9 L173.6 61.0 L173.3 61.1 L173.0 61.2 L172.8 61.3 L172.6 61.5 L172.8 61.5 L172.5 62.1 L171.7 63.0 L170.8 63.8 L169.8 64.7 L168.8 65.5 L167.8 66.3 L166.9 67.2 L165.9 68.1 L165.0 69.0 L164.1 69.9 L163.1 70.8 L162.2 71.8 L161.3 72.7 L160.3 73.6 L159.3 74.5 L158.4 75.3 L157.4 76.1 L156.4 76.9 L155.4 77.6 L154.4 78.3 L153.4 79.0 L152.5 79.6 L151.6 80.2 L150.6 80.7 L149.7 81.1 L148.8 81.5 L148.0 81.8 L147.2 82.0 L146.4 82.1 L145.0 82.5 L144.9 86.8 L146.4 87.5 L147.5 87.8 L148.6 88.0 L149.7 88.0 L150.8 88.0 L151.9 88.0 L153.0 87.8 L154.1 87.6 L155.2 87.3 L156.2 86.9 L157.3 86.5 L158.3 86.1 L159.3 85.5 L160.2 85.0 L161.2 84.3 L162.1 83.6 L162.9 82.8 L163.7 82.0 L164.4 81.0 L165.0 80.0 L165.6 79.0 L166.0 77.8 L166.3 76.6 L166.4 75.4 L166.5 74.1 L166.4 72.8 L166.2 71.4 L166.0 70.1 L165.6 68.6 L165.0 67.2 L164.2 66.0 L163.4 65.0 L162.4 64.1 L161.3 63.4 L160.1 62.9 L158.9 62.6 L157.7 62.5 L156.5 62.5 L155.3 62.8 L154.1 63.1 L153.0 63.6 L151.9 64.3 L150.8 65.0 L149.8 65.8 L148.8 66.6 L147.8 67.5 L146.8 68.4 L145.9 69.4 L145.0 70.5 L144.1 71.6 L143.2 72.8 L142.4 74.0 L141.7 75.2 L140.9 76.5 L140.3 77.9 L139.7 79.2 L139.0 80.6 L138.4 82.0 L138.0 83.2 L142.0 83.3 L141.6 82.5 L141.1 81.2 L140.5 79.9 L140.2 78.5 L139.9 77.0 L139.7 75.5 L139.5 73.9 L139.4 72.2 L139.3 70.5 L139.2 68.7 L139.1 66.9 L139.0 65.0 L138.9 63.1 L138.8 61.2 L138.7 59.2 L138.7 57.1 L138.6 55.1 L138.6 53.0 L138.5 50.8 L138.5 48.6 L138.5 46.4 L138.4 44.2 L138.4 41.9 L138.4 39.6 L138.4 37.3 L138.4 35.0 L138.5 32.6 L138.6 30.3 L138.7 27.9 L138.9 25.7 L139.1 23.9 L139.3 22.1 L139.6 20.4 L139.9 18.9 L140.2 17.4 L140.6 16.0 L141.0 14.7 L141.5 13.6 L142.0 12.5 L142.6 11.6 L143.1 10.8 L143.7 10.1 L144.3 9.5 L144.8 9.0 L145.3 8.6 L145.7 8.3 L146.1 8.1 L146.4 7.9 L146.6 7.8 L146.7 7.8 L146.8 7.8 L146.8 7.8 L146.8 7.8 L146.8 7.8 L146.8 7.8 L146.9 8.0 L147.1 8.2 L147.3 8.5 L147.5 8.9 L147.8 9.5 L148.1 10.4 L148.4 11.6 L148.6 12.9 L148.7 14.4 L148.7 16.1 L148.5 17.9 L148.3 19.7 L147.9 21.7 L147.5 23.7 L147.1 25.9 L146.6 28.0 L146.0 30.2 L145.4 32.5 L144.7 34.8 L144.1 37.1 L143.3 39.4 L142.6 41.7 L141.9 44.0 L141.1 46.3 L140.3 48.5 L139.6 50.7 L138.8 52.9 L138.0 55.0 L137.2 57.0 L136.4 58.9 L135.5 60.7 L134.4 62.3 L133.3 63.8 L132.5 65.0 L132.2 65.0 L132.0 65.0 L131.2 65.4 L130.4 65.9 L129.6 66.4 L128.9 66.9 L128.1 67.5 L127.4 68.0 L126.7 68.6 L126.0 69.2 L125.3 69.8 L124.7 70.5 L124.0 71.1 L123.4 71.8 L122.8 72.5 L122.3 73.2 L121.7 74.0 L121.2 74.8 L120.7 75.5 L120.2 76.3 L119.8 77.1 L119.3 77.9 L118.9 78.7 L118.5 79.5 L118.1 80.4 L117.8 81.2 L117.4 82.0 L116.9 82.8 L116.4 83.6 L116.0 84.2 L118.5 82.9 L120.3 84.3 L120.3 84.1 L120.2 83.9 L120.1 83.6 L120.0 83.3 L119.9 83.0 L119.7 82.7 L119.6 82.4 L119.4 82.0 L119.3 81.6 L119.2 81.2 L119.2 80.8 L119.1 80.3 L119.0 79.9 L119.0 79.4 L119.0 78.9 L119.0 78.4 L119.0 77.9 L119.0 77.4 L119.0 76.9 L119.0 76.3 L119.0 75.8 L119.0 75.2 L119.0 74.6 L119.1 74.1 L119.2 73.5 L119.3 72.9 L119.5 72.3 L119.7 71.7 L119.8 70.9 L120.0 69.9 L120.2 68.9 L120.5 67.9 L120.7 66.9 L120.9 66.0 L121.1 65.0 L121.2 64.0 L121.4 63.1 L121.6 62.1 L121.7 61.2 L121.9 60.3 L122.0 59.4 L122.1 58.6 L122.2 57.7 L122.4 56.9 L122.5 56.1 L122.5 55.3 L122.6 54.5 L122.6 53.7 L122.5 52.9 L122.3 52.2 L122.0 51.5 L121.7 50.8 L121.2 50.1 L120.7 49.5 L120.1 49.0 L119.4 48.5 L118.6 48.2 L117.7 47.9 L116.6 47.9 L115.7 48.0 L115.0 48.1 L114.4 48.4 L113.7 48.6 L113.1 48.8 L112.5 49.1 L112.0 49.3 L111.4 49.6 L110.9 49.9 L110.3 50.2 L109.9 50.5 L109.4 50.7 L108.9 51.0 L108.5 51.3 L108.1 51.7 L107.7 52.0 L107.4 52.3 L107.1 52.7 L106.8 53.1 L106.6 53.4 L106.3 53.8 L106.1 54.3 L106.0 54.8 L105.9 55.5 L106.0 56.3 L106.3 57.2 L107.1 58.0 L108.0 58.5 L108.9 58.6 L109.5 58.6 L110.1 58.5 L110.7 58.3 L111.2 58.1 L111.7 57.9 L112.2 57.7 L112.7 57.4 L113.2 57.1 L113.6 56.7 L114.0 56.4 L114.3 56.0 L114.6 55.6 L114.9 55.1 L115.2 54.7 L115.4 54.2 L115.5 53.7 L115.7 53.2 L115.8 52.7 L115.8 52.1 L115.8 51.5 L115.7 51.0 L115.5 50.4 L115.2 49.9 L114.9 49.3 L114.5 48.8 L114.1 48.4 L113.5 48.0 L113.0 47.7 L112.4 47.5 L111.8 47.3 L111.2 47.2 L110.5 47.1 L109.9 47.1 L109.3 47.2 L108.8 47.2 L108.2 47.4 L107.6 47.5 L107.1 47.7 L106.5 48.0 L106.0 48.2 L105.5 48.5 L105.1 48.9 L104.7 49.3 L104.3 49.7 L103.9 50.2 L103.5 50.6 L103.2 51.1 L102.8 51.5 L102.5 52.0 L102.2 52.5 L101.8 53.0 L101.5 53.5 L101.2 54.0 L100.8 54.5 L100.5 55.0 L100.1 55.5 L99.7 56.0 L99.1 56.4 L98.6 56.8 L99.0 56.4 L101.1 56.6 L100.6 56.4 L99.7 55.9 L98.8 55.3 L98.0 54.7 L97.4 54.0 L96.7 53.2 L96.1 52.4 L95.5 51.6 L95.0 50.8 L94.4 50.0 L93.8 49.1 L93.2 48.3 L92.7 47.5 L92.1 46.6 L91.6 45.8 L91.0 44.9 L90.5 44.1 L90.0 43.3 L89.5 42.4 L89.0 41.6 L88.5 40.8 L88.0 40.0 L87.5 39.1 L87.0 38.3 L86.6 37.5 L86.3 36.7 L86.0 35.8 L85.9 34.8 L85.8 33.8 L85.6 32.8 L85.2 31.9 L84.7 31.3 L84.0 30.7 L83.3 30.1 L82.5 29.7 L81.7 29.3 L80.9 29.0 L80.1 28.7 L79.2 28.5 L78.3 28.3 L77.4 28.2 L76.5 28.1 L75.5 28.1 L74.5 28.1 L73.6 28.1 L72.6 28.2 L71.6 28.3 L70.5 28.4 L69.5 28.6 L68.4 28.9 L67.3 29.1 L66.2 29.4 L65.1 29.7 L64.0 30.1 L62.8 30.5 L61.6 30.9 L60.5 31.4 L59.2 31.8 L58.0 32.4 L56.1 33.5 L53.8 35.1 L51.6 36.8 L49.4 38.5 L47.4 40.2 L45.4 42.0 L43.4 43.9 L41.6 45.8 L39.9 47.8 L38.2 49.8 L36.7 51.8 L35.3 53.9 L33.9 56.0 L32.7 58.0 L31.5 60.1 L30.5 62.2 L29.5 64.3 L28.7 66.4 L28.0 68.5 L27.3 70.5 L26.8 72.5 L26.4 74.5 L26.1 76.5 L25.9 78.4 L25.9 80.3 L25.9 82.1 L26.1 83.9 L26.5 85.7 L27.0 87.3 L27.7 89.0 L28.8 90.6 L30.1 92.0 L31.6 93.3 L33.3 94.3 L35.0 95.1 L36.9 95.7 L38.8 96.2 L40.7 96.4 L42.8 96.5 L44.8 96.5 L46.9 96.3 L49.0 96.0 L51.2 95.5 L53.4 94.9 L55.6 94.2 L57.8 93.4 L60.0 92.4 L62.1 91.3 L64.3 90.2 L66.5 88.9 L68.6 87.5 L70.6 86.0 L72.7 84.3 L74.6 82.6 L76.5 80.8 L78.3 78.8 L80.0 76.8 L81.6 74.7 L83.0 72.5 L84.4 70.1 L85.6 67.7 L86.7 65.3 L87.7 62.9 L88.6 60.5 L89.4 58.0 L90.0 55.6 L90.6 53.2 L91.1 50.8 L91.5 48.4 L91.7 46.1 L91.9 43.8 L91.9 41.5 L91.8 39.3 L91.7 37.1 L91.4 35.0 L91.0 32.9 L90.4 30.9 L89.8 29.0 L89.0 27.2 L88.1 25.5 L87.0 23.9 L85.8 22.4 L84.4 21.0 L82.9 19.8 L81.2 18.7 L79.5 17.9 L77.5 17.2 L75.5 16.7 L73.3 16.5 L71.1 16.4 L68.6 16.6 L66.1 17.1 L63.6 17.8 L61.1 18.6 L58.7 19.5 L56.2 20.6 L53.8 21.9 L51.4 23.3 L49.0 24.8 L46.7 26.5 L44.4 28.2 L42.1 30.1 L39.9 32.0 L37.7 34.1 L35.6 36.2 L33.6 38.5 L31.6 40.8 L29.6 43.1 L27.8 45.6 L26.1 48.1 L24.4 50.6 L22.8 53.2 L21.3 55.8 L19.9 58.4 L18.6 61.0 L17.5 63.6 L16.4 66.3 L15.5 68.9 L14.7 71.5 L14.0 74.0 L13.7 75.3Z";
const CROSS_INK = "M186.0 42.4 L187.6 42.2 L189.3 42.0 L190.9 41.8 L192.6 41.7 L194.3 41.5 L196.0 41.4 L197.8 41.3 L199.5 41.2 L201.3 41.1 L203.1 41.1 L204.8 41.0 L206.6 41.0 L208.4 41.1 L210.2 41.1 L212.0 41.1 L213.8 41.2 L215.6 41.4 L217.4 41.5 L219.1 41.6 L220.9 41.8 L222.7 42.0 L224.4 42.3 L226.2 42.5 L227.9 42.9 L229.7 43.2 L231.3 43.6 L233.0 44.0 L234.7 44.4 L236.3 44.9 L237.9 45.4 L238.1 45.2 L237.2 44.9 L235.6 44.3 L234.0 43.8 L232.3 43.3 L230.6 42.9 L228.9 42.5 L227.2 42.1 L225.4 41.8 L223.7 41.5 L221.9 41.2 L220.1 41.0 L218.3 40.8 L216.5 40.6 L214.7 40.5 L212.9 40.4 L211.1 40.3 L209.3 40.3 L207.5 40.3 L205.7 40.3 L203.9 40.4 L202.1 40.5 L200.4 40.6 L198.6 40.7 L196.9 40.8 L195.1 41.0 L193.4 41.2 L191.7 41.4 L190.1 41.6 L188.4 41.8 L186.8 42.0 L186.0 42.2Z";
const RING_FRONT = "M 67.3 342.1 A 205 64 -23 0 0 444.7 181.9";
const RING_BACK = "M 444.7 181.9 A 205 64 -23 0 0 67.3 342.1";
/** l'étoile n'écrit le mot qu'une fois par lancement (pas à chaque ouverture du menu) */
let written = false;

/**
 * Logo « Orbit » : la planète sombre à l'anneau néon (qui se fond dans le noir, reflet de l'anneau
 * sur la planète), et le mot écrit en calligraphie fine par une étoile filante dont la traînée
 * repart vers le haut. À l'ouverture de l'appli, l'étoile trace le mot (1,6 s), une seule fois ;
 * rien ne bouge si le système demande de réduire les animations.
 */
export function Wordmark({ height = 30 }: { height?: number }) {
  const u = useId().replace(/:/g, "");
  const W = 480, H = 112;
  // décidé une fois pour ce logo, et noté « écrit » seulement une fois affiché (React peut dessiner deux fois)
  const [animate] = useState(() => !written && typeof matchMedia === "function" && !matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => { written = true; }, []);
  // une fois le mot écrit : image pré-rendue en haute définition, nette à tous les zooms d'écran
  const [hd, setHd] = useState(!animate);
  useEffect(() => { if (!animate) return; const t = setTimeout(() => setHd(true), 2200); return () => clearTimeout(t); }, [animate]);
  const D = "1.6s";
  if (hd) {
    const k = height / H;
    return (
      <span role="img" aria-label={tr("Orbit")} style={{ display: "block", position: "relative", width: W * k, height, flex: "none" }}>
        <img src={WORDMARK_HD} alt="" aria-hidden="true" draggable={false} decoding="async"
          style={{ position: "absolute", left: -10 * k, top: -10 * k, width: 500 * k, height: 132 * k, maxWidth: "none", pointerEvents: "none" }} />
      </span>
    );
  }
  return (
    <svg width={(height * W) / H} height={height} viewBox={`0 0 ${W} ${H}`} aria-label={tr("Orbit")} role="img" style={{ display: "block", overflow: "visible" }}>
      <defs>
        <linearGradient id={`r${u}`} x1="60" y1="350" x2="455" y2="175" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#5ff7ff" /><stop offset=".22" stopColor="#62c8ff" /><stop offset=".38" stopColor="#7b7cff" /><stop offset=".55" stopColor="#d35cff" />
          <stop offset=".7" stopColor="#ff6fc4" /><stop offset=".85" stopColor="#ff9f7a" /><stop offset="1" stopColor="#ffe27a" />
        </linearGradient>
        <radialGradient id={`b${u}`} cx="0.74" cy="0.26" r="0.9">
          <stop offset="0" stopColor="#2b2a1e" /><stop offset=".32" stopColor="#0c0c09" /><stop offset=".58" stopColor="#020202" /><stop offset="1" stopColor="#000" />
        </radialGradient>
        <clipPath id={`c${u}`}><circle cx="256" cy="262" r="150" /></clipPath>
        <filter id={`g${u}`} x="-20%" y="-60%" width="140%" height="220%"><feGaussianBlur stdDeviation="6" result="a" /><feGaussianBlur in="SourceGraphic" stdDeviation="2" result="b" /><feMerge><feMergeNode in="a" /><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
        <filter id={`f${u}`} x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="34" /></filter>
        {/* même gamme de couleurs que l'anneau néon du logo */}
        <linearGradient id={`w${u}`} x1="10" y1="90" x2="330" y2="10" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#5ff7ff" /><stop offset=".22" stopColor="#62c8ff" /><stop offset=".38" stopColor="#7b7cff" /><stop offset=".55" stopColor="#d35cff" />
          <stop offset=".7" stopColor="#ff6fc4" /><stop offset=".85" stopColor="#ff9f7a" /><stop offset="1" stopColor="#ffe27a" />
        </linearGradient>
        <filter id={`s${u}`} x="-10%" y="-40%" width="120%" height="180%"><feGaussianBlur stdDeviation="1.4" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
      </defs>
      {/* la planète (512 → 112) */}
      <g transform="translate(-4 -6) scale(0.235)">
        <path d={RING_BACK} fill="none" stroke={`url(#r${u})`} strokeWidth="21" strokeLinecap="round" filter={`url(#g${u})`} />
        <circle cx="256" cy="262" r="150" fill={`url(#b${u})`} />
        <g clipPath={`url(#c${u})`}><path d={RING_FRONT} fill="none" stroke={`url(#r${u})`} strokeWidth="80" filter={`url(#f${u})`} opacity=".6" /></g>
        <path d={RING_FRONT} fill="none" stroke={`url(#r${u})`} strokeWidth="21" strokeLinecap="round" filter={`url(#g${u})`} />
      </g>
      {/* le mot, écrit par l'étoile filante — trait de plume : contour plein dont l'épaisseur suit la courbure ;
          l'écriture est révélée par un masque qui suit le tracé central (WORD) */}
      <defs>
        <mask id={`m${u}`} maskUnits="userSpaceOnUse" x="-60" y="-60" width="520" height="240">
          <path d={WORD} pathLength={1} fill="none" stroke="#fff" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round"
            strokeDasharray={animate ? "1 1" : undefined} strokeDashoffset={animate ? 1 : undefined}>
            {animate && <animate attributeName="stroke-dashoffset" from="1" to="0" dur={D} fill="freeze" calcMode="spline" keyTimes="0;1" keySplines="0.45 0 0.25 1" />}
          </path>
        </mask>
      </defs>
      <g transform="translate(122 0) skewX(-18) translate(24 0)" filter={`url(#s${u})`}>
        <path d={WORD_INK} fill={`url(#w${u})`} mask={animate ? `url(#m${u})` : undefined} />
        <path d={CROSS_INK} fill={`url(#w${u})`} opacity={animate ? 0 : 1}>
          {animate && <animate attributeName="opacity" from="0" to="1" begin="1.1s" dur="0.3s" fill="freeze" />}
        </path>
        <circle cx="185.0" cy="42.2" r="2.2" fill="#fff" opacity={animate ? 0 : 1}>
          {animate && <animate attributeName="opacity" from="0" to="1" begin="0.95s" dur="0.25s" fill="freeze" />}
        </circle>
        {/* tête de l'étoile : elle parcourt le mot, puis brille au bout de sa traînée */}
        <g transform={animate ? undefined : "translate(318.0 33.1)"}>
          {animate && <animateMotion dur={D} fill="freeze" path={WORD} calcMode="spline" keyPoints="0;1" keyTimes="0;1" keySplines="0.45 0 0.25 1" />}
          <circle r="9.5" fill="#fff" opacity=".2" />
          <path d="M0 -13.5 L2 -2 L13.5 0 L2 2 L0 13.5 L-2 2 L-13.5 0 L-2 -2 Z" fill="#fff" />
          <circle r="3.4" fill="#fff" />
        </g>
      </g>
    </svg>
  );
}

/** Constellation déterministe (mêmes positions à chaque affichage). */
function constellation(): string {
  const rnd = rng(7);
  const pts = Array.from({ length: 46 }, () => [rnd() * 1600, rnd() * 1000, 0.6 + rnd() * 1.8] as const);
  let lines = "";
  for (let i = 0; i < pts.length; i++) {
    for (let j = i + 1; j < pts.length; j++) {
      const [x1, y1] = pts[i]!, [x2, y2] = pts[j]!;
      const d = Math.hypot(x1 - x2, y1 - y2);
      if (d < 170) lines += `<line x1="${x1.toFixed(0)}" y1="${y1.toFixed(0)}" x2="${x2.toFixed(0)}" y2="${y2.toFixed(0)}" stroke-opacity="${(0.35 * (1 - d / 170)).toFixed(2)}"/>`;
    }
  }
  const dots = pts.map(([x, y, r]) => `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${r.toFixed(1)}"/>`).join("");
  return `<g stroke="#8fa3ff" stroke-width="0.8">${lines}</g><g fill="#c7d0ff" opacity="0.7">${dots}</g>`;
}

/** Générateur pseudo-aléatoire déterministe (même ciel à chaque affichage). */
function rng(seed: number) {
  return () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
}

/** Champ d'étoiles : beaucoup de petites, quelques brillantes avec reflets en croix. */
function stars(): string {
  const r = rng(42);
  let out = "";
  for (let i = 0; i < 260; i++) {
    const x = r() * 1600, y = r() * 1000, s = r() < 0.9 ? 0.3 + r() * 0.7 : 0.9 + r() * 0.9;
    out += `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${s.toFixed(2)}" fill="${r() < 0.15 ? "#ffd9b8" : r() < 0.3 ? "#bfe9ff" : "#ffffff"}" opacity="${(0.25 + r() * 0.6).toFixed(2)}"/>`;
  }
  for (const [x, y, k] of [[260, 140, 1], [1520, 420, 0.8], [880, 70, 0.7], [1090, 930, 0.9], [60, 380, 0.7]] as const) {
    out += `<g opacity="0.75"><circle cx="${x}" cy="${y}" r="${1.6 * k}" fill="#fff"/><path d="M${x - 9 * k} ${y}h${18 * k}M${x} ${y - 9 * k}v${18 * k}" stroke="#fff" stroke-width="0.6" stroke-opacity="0.6"/></g>`;
  }
  return out;
}

/** Supernova : cœur éblouissant, rayons, onde de choc. */
function supernova(x: number, y: number): string {
  const r = rng(9);
  let rays = "";
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + r() * 0.3, len = 30 + r() * 80;
    rays += `<line x1="${x}" y1="${y}" x2="${(x + Math.cos(a) * len).toFixed(0)}" y2="${(y + Math.sin(a) * len).toFixed(0)}" stroke="#ffd7a1" stroke-width="${(1 + r() * 2).toFixed(1)}" stroke-opacity="${(0.06 + r() * 0.12).toFixed(2)}"/>`;
  }
  return `<g>
<circle cx="${x}" cy="${y}" r="230" fill="url(#snGlow)"/>
<g filter="url(#soft)">${rays}</g>
<circle cx="${x}" cy="${y}" r="125" fill="none" stroke="#ff9d5c" stroke-opacity="0.1" stroke-width="10" filter="url(#soft)"/>
<circle cx="${x}" cy="${y}" r="16" fill="url(#snCore)"/>
</g>`;
}

/** Trou noir : disque d'accrétion incandescent, anneau de photons, arc de lentille. */
function blackHole(x: number, y: number, k: number): string {
  return `<g>
<circle cx="${x}" cy="${y}" r="${150 * k}" fill="url(#bhHalo)"/>
<g transform="rotate(-14 ${x} ${y})">
<ellipse cx="${x}" cy="${y}" rx="${130 * k}" ry="${30 * k}" fill="none" stroke="url(#bhDisk)" stroke-width="${16 * k}" opacity="0.35" filter="url(#soft)"/>
<path d="M${x - 130 * k} ${y}a${130 * k} ${30 * k} 0 0 1 ${260 * k} 0" fill="none" stroke="url(#bhDisk)" stroke-width="${5 * k}" opacity="0.6"/>
</g>
<path d="M${x - 58 * k} ${y - 6 * k}a${58 * k} ${58 * k} 0 0 1 ${116 * k} 0" fill="none" stroke="#ffcf9e" stroke-width="${3 * k}" opacity="0.45" filter="url(#soft)"/>
<circle cx="${x}" cy="${y}" r="${52 * k}" fill="#010005"/>
<circle cx="${x}" cy="${y}" r="${54 * k}" fill="none" stroke="#ffe0bd" stroke-width="${1.6 * k}" opacity="0.7"/>
<g transform="rotate(-14 ${x} ${y})">
<path d="M${x + 130 * k} ${y}a${130 * k} ${30 * k} 0 0 1 ${-260 * k} 0" fill="none" stroke="url(#bhDisk)" stroke-width="${6 * k}" opacity="0.85"/>
</g>
</g>`;
}

/** Quelques planètes discrètes (couleurs originales, sans logo de marque). */
function planets(): string {
  const P = [
    { x: 1480, y: 880, r: 34, c1: "#8ff0ff", c2: "#1f6f8f", ring: true },
    { x: 690, y: 975, r: 16, c1: "#c7b6ff", c2: "#3b2c8f" },
    { x: 1050, y: 30, r: 11, c1: "#ffb3d6", c2: "#8f2f5d" },
  ];
  return P.map((p, i) => `<radialGradient id="pl${i}" cx="0.32" cy="0.28" r="0.9"><stop offset="0" stop-color="${p.c1}"/><stop offset="1" stop-color="${p.c2}"/></radialGradient>
<g opacity="0.6">${p.ring ? `<ellipse cx="${p.x}" cy="${p.y}" rx="${p.r * 1.9}" ry="${p.r * 0.5}" transform="rotate(-18 ${p.x} ${p.y})" fill="none" stroke="${p.c1}" stroke-opacity="0.35" stroke-width="2"/>` : ""}<circle cx="${p.x}" cy="${p.y}" r="${p.r}" fill="url(#pl${i})"/></g>`).join("");
}

/**
 * Fond d'écran spatial. Version claire : le MÊME décor (nébuleuses, supernova, trou noir,
 * planètes, constellations), aux couleurs d'un ciel d'aube : nébuleuses plus soutenues,
 * étoiles et constellations en encre violette (le blanc serait invisible sur fond clair).
 */
function wallpaperSvg(light: boolean): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice">
<defs>
<radialGradient id="neb1" cx="0.18" cy="0.12" r="0.5"><stop offset="0" stop-color="#7a4dff" stop-opacity="0.42"/><stop offset="1" stop-color="#7a4dff" stop-opacity="0"/></radialGradient>
<radialGradient id="neb2" cx="0.4" cy="0.05" r="0.35"><stop offset="0" stop-color="#ff3d9a" stop-opacity="0.2"/><stop offset="1" stop-color="#ff3d9a" stop-opacity="0"/></radialGradient>
<radialGradient id="neb3" cx="0.95" cy="0.95" r="0.55"><stop offset="0" stop-color="#14b8c9" stop-opacity="0.3"/><stop offset="1" stop-color="#14b8c9" stop-opacity="0"/></radialGradient>
<radialGradient id="neb4" cx="0.05" cy="0.85" r="0.45"><stop offset="0" stop-color="#ff7a3d" stop-opacity="0.14"/><stop offset="1" stop-color="#ff7a3d" stop-opacity="0"/></radialGradient>
<radialGradient id="snGlow"><stop offset="0" stop-color="#fff4e0" stop-opacity="0.55"/><stop offset="0.12" stop-color="#ffc47a" stop-opacity="0.35"/><stop offset="0.45" stop-color="#ff5fa8" stop-opacity="0.12"/><stop offset="1" stop-color="#ff5fa8" stop-opacity="0"/></radialGradient>
<radialGradient id="snCore"><stop offset="0" stop-color="#ffffff"/><stop offset="0.5" stop-color="#fff1d6"/><stop offset="1" stop-color="#ffb86b" stop-opacity="0"/></radialGradient>
<radialGradient id="bhHalo"><stop offset="0.3" stop-color="#ff7a3d" stop-opacity="0.18"/><stop offset="1" stop-color="#ff3d9a" stop-opacity="0"/></radialGradient>
<linearGradient id="bhDisk" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#ff8a3d"/><stop offset="0.4" stop-color="#ffd2a1"/><stop offset="0.7" stop-color="#ff3d9a"/><stop offset="1" stop-color="#8a5cff"/></linearGradient>
<radialGradient id="gal" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#e8e2ff" stop-opacity="0.5"/><stop offset="0.3" stop-color="#a99bff" stop-opacity="0.18"/><stop offset="1" stop-color="#a99bff" stop-opacity="0"/></radialGradient>
<filter id="soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="6"/></filter>
<filter id="cloud" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.0022 0.004" numOctaves="4" seed="7"/><feColorMatrix values="0 0 0 0 0.55  0 0 0 0 0.35  0 0 0 0 1  0 0 0 0.9 -0.42"/></filter>
<radialGradient id="cloudMask" cx="0.25" cy="0.2" r="0.7"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#000"/></radialGradient>
<mask id="cm"><rect width="1600" height="1000" fill="url(#cloudMask)"/></mask>
</defs>
<rect width="1600" height="1000" fill="url(#neb1)"/><rect width="1600" height="1000" fill="url(#neb2)"/><rect width="1600" height="1000" fill="url(#neb3)"/><rect width="1600" height="1000" fill="url(#neb4)"/>
<rect width="1600" height="1000" filter="url(#cloud)" mask="url(#cm)" opacity="0.55"/>
<ellipse cx="1240" cy="600" rx="90" ry="26" transform="rotate(-28 1240 600)" fill="url(#gal)"/>
${stars()}
<g opacity="0.35">${constellation()}</g>
${supernova(1470, 110)}
${blackHole(330, 905, 0.8)}
${planets()}
</svg>`;
  if (!light) return svg;
  return svg
    // nébuleuses : plus présentes sur fond clair
    .replace(/stop-color="(#[0-9a-f]{6})" stop-opacity="(0\.\d+)"\/><stop offset="1" stop-color="\1" stop-opacity="0"/g, (_m, c: string, o: string) => `stop-color="${c}" stop-opacity="${Math.min(0.75, Number(o) * 1.8).toFixed(2)}"/><stop offset="1" stop-color="${c}" stop-opacity="0"`)
    // étoiles : encre violette au lieu du blanc
    .replace(/fill="#ffffff" opacity="/g, 'fill="#4b3f8f" opacity="0.5" data-o="')
    .replace(/fill="#ffd9b8" opacity="/g, 'fill="#b0602a" opacity="0.45" data-o="')
    .replace(/fill="#bfe9ff" opacity="/g, 'fill="#2a6f9a" opacity="0.45" data-o="')
    .replace(/fill="#fff"\/><path d="M/g, 'fill="#4b3f8f"/><path d="M')
    .replace(/stroke="#fff" stroke-width="0\.6"/g, 'stroke="#4b3f8f" stroke-width="0.6"')
    // constellations
    .replace('stroke="#8fa3ff" stroke-width="0.8"', 'stroke="#5b4fc9" stroke-width="0.8"')
    .replace('fill="#c7d0ff" opacity="0.7"', 'fill="#5b4fc9" opacity="0.6"')
    // supernova : cœur chaud (le blanc disparaîtrait), rayons plus visibles
    .replace('<stop offset="0" stop-color="#ffffff"/><stop offset="0.5" stop-color="#fff1d6"/>', '<stop offset="0" stop-color="#fff7e8"/><stop offset="0.5" stop-color="#ffb347"/>')
    .replace(/stroke="#ffd7a1" stroke-width/g, 'stroke="#ff9d5c" stroke-width')
    // petites planètes : plus nettes
    .replace(/<g opacity="0\.6">/g, '<g opacity="0.9">')
    // galaxie
    .replace('stop-color="#e8e2ff" stop-opacity="0.5"', 'stop-color="#7a6bff" stop-opacity="0.45"');
}
export const WALLPAPER_SVG = wallpaperSvg(false);
export const WALLPAPER_LIGHT_DATA_URI = `data:image/svg+xml;utf8,${encodeURIComponent(wallpaperSvg(true))}`;
export const WALLPAPER_DATA_URI = `data:image/svg+xml;utf8,${encodeURIComponent(WALLPAPER_SVG)}`;
