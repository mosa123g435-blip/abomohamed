/**
 * Zero-dependency Code-128B vector SVG barcode encoder.
 * Encodes printable ASCII (32–126) into scannable ISO/IEC 15417 Code-128B bars.
 */
const CODE128_PATTERNS: readonly string[] = [
  '212222','222122','222221','121223','121322','131222','122213','122312','132212','221213',
  '221312','231212','112232','122132','122231','113222','123122','123221','223211','221132',
  '221231','213212','223112','312131','311222','321122','321221','312212','322112','322211',
  '212123','212321','232121','111323','131123','131321','112313','132113','132311','211313',
  '231113','231311','112133','112331','132131','113123','113321','133121','313121','211331',
  '231131','213113','213311','213131','311123','311321','331121','312113','312311','332111',
  '314111','221411','431111','111224','111422','121124','121421','141122','141221','112214',
  '112412','122114','122411','142112','142211','241211','221114','413111','241112','134111',
  '111242','121142','121241','114212','124112','124211','411212','421112','421211','212141',
  '214121','412121','111143','111341','131141','114113','114311','411113','411311','113141',
  '114131','311141','411131','211412','211214','211232','2331112',
];

const START_B = 104;
const STOP_CODE = 106;

export function encodeCode128B(text: string): { bars: Array<{ x: number; w: number }>; width: number } {
  const clean = text.replace(/[^\x20-\x7E]/g, '').trim() || 'SKU-0001';
  const codes: number[] = [START_B];
  let checksum = START_B;

  for (let i = 0; i < clean.length; i += 1) {
    const val = clean.charCodeAt(i) - 32;
    codes.push(val);
    checksum += val * (i + 1);
  }
  codes.push(checksum % 103);
  codes.push(STOP_CODE);

  const quietZone = 10;
  let x = quietZone;
  const bars: Array<{ x: number; w: number }> = [];

  for (const code of codes) {
    const pattern = CODE128_PATTERNS[code];
    for (let i = 0; i < pattern.length; i += 1) {
      const w = Number(pattern[i]);
      if (i % 2 === 0) {
        bars.push({ x, w });
      }
      x += w;
    }
  }

  return { bars, width: x + quietZone };
}

export function generateEan13LikeCode(): string {
  // Valid 13-digit EAN-13 code with prefix 200 (in-store retail prefix) + check digit
  const base12 =
    '200' +
    String(Math.floor(100000000 + Math.random() * 899999999)).slice(0, 9);
  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    const digit = Number(base12[i]);
    sum += i % 2 === 0 ? digit : digit * 3;
  }
  const check = (10 - (sum % 10)) % 10;
  return `${base12}${check}`;
}
