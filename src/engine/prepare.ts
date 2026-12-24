/** Pharmacy shorthand. "OD" is left out on purpose: it can mean right eye or once daily. */
const SHORTHAND: [RegExp, string][] = [
  [/\bQ\s?(\d+)\s?H(?:RS?)?\b/gi, "every $1 hours"], [/\bQOD\b/gi, "every other day"], [/\b(?:BID|B\.I\.D\.)/gi, "twice a day"], [/\b(?:TID|T\.I\.D\.)/gi, "3 times a day"],
  [/\b(?:QID|Q\.I\.D\.)/gi, "4 times a day"], [/\b(?:QHS|HS)\b/g, "at bedtime"], [/\bQAM\b/gi, "every morning"], [/\bQPM\b/gi, "every evening"],
  [/\bQD\b/gi, "once a day"], [/\bPRN\b/gi, "as needed"], [/\bP\.?O\.?(?=\s|$)/g, "by mouth"], [/\bSL\b/g, "under the tongue"], [/\bAC\b/g, "before meals"], [/\bPC\b/g, "after meals"],
  [/\bOU\b/g, "in both eyes"], [/\bOS\b/g, "in the left eye"], [/\bgtts?\b\.?/gi, "drops"], [/\btabs?\b\.?/gi, "tablets"], [/\bcaps?\b\.?/gi, "capsules"],
];
const CODE = /\b(Q\s?\d+\s?H(RS?)?|QOD|BID|TID|QID|QHS|QAM|QPM|QD|PRN)\b/i;

/** "1 tab PO BID" becomes "Take 1 tablets by mouth twice a day". Text without a shorthand code is returned unchanged. */
export function expand(text: string): string {
  if (!CODE.test(text)) return text;
  let t = SHORTHAND.reduce((s, [re, to]) => s.replace(re, to), text).replace(/\s+/g, " ").trim();
  t = t.replace(/\b(1|one|half)\s+(tablet|capsule|drop)s\b/gi, "$1 $2");
  return /^(\d|one|two|half)/i.test(t) ? `Take ${t}` : t;
}

/** Labels are often printed in capitals. The model learned from normal text, so it gets normal text. */
export function calm(text: string): string {
  const upper = text.match(/\p{Lu}/gu)?.length ?? 0, lower = text.match(/\p{Ll}/gu)?.length ?? 0;
  if (upper < 6 || upper < lower * 4) return text;
  const t = text.toLowerCase();
  return t[0].toUpperCase() + t.slice(1);
}

/** Some words, and no script that belongs only to a language Readback doesn't read. */
export const readable = (text: string) =>
  /\p{L}{2}|\p{Script=Han}|\p{Script=Hangul}/u.test(text) && !/[^\p{Script=Latin}\p{Script=Han}\p{Script=Hangul}\p{Script=Cyrillic}\p{Script=Arabic}\p{Script=Common}\p{Script=Inherited}μ\P{L}]/u.test(text);
