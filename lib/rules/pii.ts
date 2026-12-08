export type PiiMaskResult = {
  masked: string;
  map: Record<string, string>;
};

const EMAIL_PATTERN = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;

// Matches Indian mobile numbers (+91/91/0 optional + 10 digits starting 6-9)
// and generic international / North American phone numbers.
const PHONE_PATTERN =
  /(?<![A-Za-z0-9])(?:\+91[\s.-]?[6-9]\d{4}[\s.-]?\d{5}|(?:\+|00)[1-9]\d{0,2}[\s.-]?(?:\(?\d{2,4}\)?[\s.-]?){2,4}\d{2,5}|\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}|[6-9]\d{4}[\s.-]?\d{5})(?![A-Za-z0-9])/g;

export function maskPii(text: string): PiiMaskResult {
  if (!text) {
    return { masked: text, map: {} };
  }

  const map: Record<string, string> = {};
  let emailCounter = 0;
  let phoneCounter = 0;

  let masked = text.replace(EMAIL_PATTERN, (match) => {
    emailCounter += 1;
    const token = `[EMAIL_${emailCounter}]`;
    map[token] = match;
    return token;
  });

  masked = masked.replace(PHONE_PATTERN, (match) => {
    phoneCounter += 1;
    const token = `[PHONE_${phoneCounter}]`;
    map[token] = match;
    return token;
  });

  return { masked, map };
}

export function unmask(text: string, map: Record<string, string>): string {
  if (!text) {
    return text;
  }

  let output = text;
  for (const [token, original] of Object.entries(map)) {
    output = output.split(token).join(original);
  }
  return output;
}
