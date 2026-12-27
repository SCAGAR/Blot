import { createRequire } from 'node:module';
const require = createRequire('/opt/npm-tools/node_modules/');
const sharp = require('sharp');
const BLOT = 'M41 22.1Q41.7 24 40.8 25.8Q39.9 27.6 39.8 29.6Q39.8 31.6 37.9 32.6Q35.9 33.5 34.5 34.5Q33.1 35.4 32 36.9Q30.9 38.4 29.1 38.4Q27.3 38.5 25.7 37.6Q24 36.7 22.6 36.4Q21.2 36.1 18.8 37.9Q16.4 39.7 14.8 38.7Q13.1 37.7 11.3 36.6Q9.5 35.6 9.2 33.4Q8.9 31.3 8.6 29.4Q8.3 27.6 10.3 25.8Q12.3 24 11.5 22.5Q10.6 20.9 10.3 19.1Q10 17.2 10.8 15.7Q11.6 14.1 13.4 13.5Q15.1 12.9 16.1 11.3Q17.1 9.6 18.6 8.1Q20 6.6 22 7Q24 7.4 25.9 7.1Q27.9 6.9 29.3 8.4Q30.8 9.9 31.6 11.6Q32.5 13.4 32.3 15.5Q32.1 17.6 34.9 17.5Q37.6 17.4 38.9 18.9Q40.2 20.3 41 22.1z';
const svg = (scale, radius) => { const off = (512 - 48 * scale) / 2; return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512"><rect width="512" height="512" rx="${radius}" fill="#f4f6fa"/><g transform="translate(${off} ${off}) scale(${scale})" fill="#1c2f7a"><path d="${BLOT}"/><circle cx="43.5" cy="39" r="2.3"/><circle cx="5.5" cy="12" r="1.7"/><circle cx="40" cy="6.5" r="1.2"/></g></svg>`; };
await sharp(Buffer.from(svg(7.4, 112))).png().toFile('public/icon-512.png');
await sharp(Buffer.from(svg(7.4, 112))).resize(192).png().toFile('public/icon-192.png');
await sharp(Buffer.from(svg(5.6, 0))).png().toFile('public/icon-maskable.png');
console.log('icons ok');
