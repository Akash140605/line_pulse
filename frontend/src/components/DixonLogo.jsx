import React from 'react';
import logoNavy from '../assets/dixon-logo.svg';
import logoWhite from '../assets/dixon-logo-white.svg';
import wordNavy from '../assets/dixon-word.svg';
import wordWhite from '../assets/dixon-word-white.svg';

/**
 * 26-12-2026 (plant: "original logo use karo, sb jgh"): the Dixon Technologies logo from the plant's own file, as vectors
 * (src/assets, made from Dixon_Technologies_Logo.svg): the wordmark with ® and "The brand behind brands" under it — ≈ 3.6 : 1.
 * white = for a dark background (navy and black turn white, the red stays). word = the wordmark alone (≈ 6.6 : 1) for places
 * too low for the tagline. The height comes from className / style, the width follows.
 */
export default function DixonLogo({ white = false, word = false, className = 'h-6', style }) {
  const src = word ? (white ? wordWhite : wordNavy) : (white ? logoWhite : logoNavy);
  return <img src={src} alt={word ? 'Dixon' : 'Dixon — The brand behind brands'} draggable={false} style={style} className={`${className} w-auto max-w-none select-none`} />;
}

/** The logo for tight spots (collapsed sidebar): the wordmark as wide as the bar allows. */
export function DixonMark() {
  return <DixonLogo word className="block" style={{ width: 46, height: 'auto', maxWidth: 'none' }} />;
}
