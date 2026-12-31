// Card names compared the way people type them: any case, no accents, and the plain keyboard character for each printed look-alike.
// "Ratonhnhaké꞉ton" is printed with a letter that only looks like a colon; phones and web pages turn ' " - into ’ “ ‑.
export const straighten = (s) => String(s ?? '')
  .replace(/[‘’‛ʼʹ′`´]/g, "'").replace(/[“”„‟″]/g, '"').replace(/[‐‑‒–—―−]/g, '-').replace(/[꞉：∶ː]/g, ':').replace(/[\u200b-\u200d\u2060\ufeff\u00ad]/g, '');

// Lowercase, accents off, look-alikes straightened: "Lim-Dûl’s Vault" ~ "lim-dul's vault", "Fire//Ice" ~ "fire // ice".
export const normName = (s) => straighten(straighten(s).normalize('NFKD')).replace(/[\u0300-\u036f®™©]/g, '')
  .replace(/æ/gi, 'ae').replace(/œ/gi, 'oe').replace(/ø/gi, 'o').replace(/ł/gi, 'l').replace(/đ/gi, 'd').replace(/ß/g, 'ss').replace(/ı/g, 'i')
  .replace(/\s*\/\/\s*/g, ' // ').replace(/\s+/g, ' ').trim().toLowerCase();
