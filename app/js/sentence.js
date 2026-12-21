// Satzbildung (Platzhalter): Beam-Search über die Kandidaten je Segment.
// Später bewertet ein Sprachmodell die Glossenfolge im Kontext.

export function sentenceText(glosses) {
  if (glosses.length === 0) return '';
  let text = glosses.join(' ');
  text = text.charAt(0).toUpperCase() + text.slice(1);
  if (!/[.!?]$/.test(text)) text += '.';
  return text;
}

/**
 * @param {{candidates:{gloss:string, probability:number}[]}[]} segments
 * @returns {{text:string, probability:number, choice:number[]}[]}
 */
export function readings(segments, limit = 3, beamWidth = 8) {
  if (segments.length === 0) return [];
  let beams = [{ choice: [], score: 1 }];
  for (const seg of segments) {
    const next = [];
    for (const beam of beams) {
      seg.candidates.slice(0, 3).forEach((c, i) => next.push({ choice: [...beam.choice, i], score: beam.score * c.probability }));
    }
    beams = next.sort((a, b) => b.score - a.score).slice(0, beamWidth);
  }
  const total = beams.reduce((s, b) => s + b.score, 0) || 1;
  return beams.slice(0, limit).map((b) => ({
    text: sentenceText(b.choice.map((i, s) => segments[s].candidates[i].gloss)),
    probability: b.score / total,
    choice: b.choice,
  }));
}
