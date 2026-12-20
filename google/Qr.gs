/**
 * Fajr Leaderboard — QR code + PNG maker (no outside services).
 *
 * qrMatrix_(text)       -> 2D array of booleans (true = dark), QR versions 1–6, error correction level M.
 * qrPngBytes_(text, px) -> PNG file bytes (0–255) for that QR, with a white quiet zone.
 *
 * Written from the QR code standard (ISO/IEC 18004). Byte mode only — the card holds just the ID (e.g. FL-0042).
 */

// Level M blocks per version: [ec codewords per block, [[block count, data codewords per block], ...]]
var QR_M_BLOCKS_ = {
  1: [10, [[1, 16]]],
  2: [16, [[1, 28]]],
  3: [26, [[1, 44]]],
  4: [18, [[2, 32]]],
  5: [24, [[2, 43]]],
  6: [16, [[4, 27]]]
};
var QR_ALIGN_ = { 1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34] };

function qrUtf8_(text) {
  var s = unescape(encodeURIComponent(String(text)));
  var out = [];
  for (var i = 0; i < s.length; i++) out.push(s.charCodeAt(i));
  return out;
}

function qrMatrix_(text) {
  var bytes = qrUtf8_(text);

  // 1. Smallest version that fits.
  var version = 0, dataCap = 0;
  for (var v = 1; v <= 6; v++) {
    var cap = QR_M_BLOCKS_[v][1].reduce(function (s, g) { return s + g[0] * g[1]; }, 0);
    if (4 + 8 + bytes.length * 8 <= cap * 8) { version = v; dataCap = cap; break; }
  }
  if (!version) throw new Error('QR: text too long: ' + text);
  var size = version * 4 + 17;

  // 2. Data bits: mode 0100 (byte), 8-bit length, bytes, terminator, padding.
  var bits = [];
  function put(val, len) { for (var i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); }
  put(4, 4);
  put(bytes.length, 8);
  bytes.forEach(function (b) { put(b, 8); });
  put(0, Math.min(4, dataCap * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  for (var pad = 0xEC; bits.length < dataCap * 8; pad ^= 0xEC ^ 0x11) put(pad, 8);
  var data = [];
  for (var i = 0; i < bits.length; i += 8) {
    var b = 0;
    for (var j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
    data.push(b);
  }

  // 3. Split into blocks, add Reed–Solomon error correction, interleave.
  var ecLen = QR_M_BLOCKS_[version][0];
  var divisor = qrRsDivisor_(ecLen);
  var blocks = [], ecBlocks = [], k = 0;
  QR_M_BLOCKS_[version][1].forEach(function (g) {
    for (var n = 0; n < g[0]; n++) {
      var blk = data.slice(k, k + g[1]);
      k += g[1];
      blocks.push(blk);
      ecBlocks.push(qrRsRemainder_(blk, divisor));
    }
  });
  var codewords = [];
  var maxLen = Math.max.apply(null, blocks.map(function (b) { return b.length; }));
  for (i = 0; i < maxLen; i++) blocks.forEach(function (b) { if (i < b.length) codewords.push(b[i]); });
  for (i = 0; i < ecLen; i++) ecBlocks.forEach(function (b) { codewords.push(b[i]); });

  // 4. Function patterns.
  var mod = [], fn = [];
  for (var y = 0; y < size; y++) { mod.push(new Array(size).fill(false)); fn.push(new Array(size).fill(false)); }
  function setFn(x, y, dark) { mod[y][x] = dark; fn[y][x] = true; }
  for (i = 0; i < size; i++) { setFn(6, i, i % 2 === 0); setFn(i, 6, i % 2 === 0); }
  [[3, 3], [size - 4, 3], [3, size - 4]].forEach(function (c) {
    for (var dy = -4; dy <= 4; dy++) for (var dx = -4; dx <= 4; dx++) {
      var x = c[0] + dx, yy = c[1] + dy;
      if (x < 0 || x >= size || yy < 0 || yy >= size) continue;
      var d = Math.max(Math.abs(dx), Math.abs(dy));
      setFn(x, yy, d !== 2 && d !== 4);
    }
  });
  var al = QR_ALIGN_[version];
  for (i = 0; i < al.length; i++) for (j = 0; j < al.length; j++) {
    if ((i === 0 && j === 0) || (i === 0 && j === al.length - 1) || (i === al.length - 1 && j === 0)) continue;
    for (var dy2 = -2; dy2 <= 2; dy2++) for (var dx2 = -2; dx2 <= 2; dx2++) {
      setFn(al[i] + dx2, al[j] + dy2, Math.max(Math.abs(dx2), Math.abs(dy2)) !== 1);
    }
  }
  qrDrawFormat_(mod, fn, size, 0); // reserve the format areas

  // 5. Place data bits in the zig-zag order.
  var bitIndex = 0, total = codewords.length * 8;
  for (var right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (var vert = 0; vert < size; vert++) {
      for (j = 0; j < 2; j++) {
        var x = right - j;
        var upward = ((right + 1) & 2) === 0;
        var yy = upward ? size - 1 - vert : vert;
        if (!fn[yy][x] && bitIndex < total) {
          mod[yy][x] = ((codewords[bitIndex >>> 3] >>> (7 - (bitIndex & 7))) & 1) === 1;
          bitIndex++;
        }
      }
    }
  }

  // 6. Try all 8 masks, keep the one with the lowest penalty.
  var best = null, bestScore = Infinity;
  for (var m = 0; m < 8; m++) {
    var trial = mod.map(function (row) { return row.slice(); });
    qrApplyMask_(trial, fn, size, m);
    qrDrawFormat_(trial, fn, size, m);
    var score = qrPenalty_(trial, size);
    if (score < bestScore) { bestScore = score; best = trial; }
  }
  return best;
}

function qrApplyMask_(mod, fn, size, mask) {
  for (var y = 0; y < size; y++) for (var x = 0; x < size; x++) {
    if (fn[y][x]) continue;
    var inv;
    switch (mask) {
      case 0: inv = (x + y) % 2 === 0; break;
      case 1: inv = y % 2 === 0; break;
      case 2: inv = x % 3 === 0; break;
      case 3: inv = (x + y) % 3 === 0; break;
      case 4: inv = (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0; break;
      case 5: inv = (x * y) % 2 + (x * y) % 3 === 0; break;
      case 6: inv = ((x * y) % 2 + (x * y) % 3) % 2 === 0; break;
      default: inv = ((x + y) % 2 + (x * y) % 3) % 2 === 0;
    }
    if (inv) mod[y][x] = !mod[y][x];
  }
}

// Format information: level M (bits 00) + mask, BCH-coded, both copies, plus the dark module.
function qrDrawFormat_(mod, fn, size, mask) {
  var data = (0 << 3) | mask;
  var rem = data;
  for (var i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  var bits = ((data << 10) | rem) ^ 0x5412;
  function bit(n) { return ((bits >>> n) & 1) === 1; }
  function set(x, y, d) { mod[y][x] = d; fn[y][x] = true; }
  for (i = 0; i <= 5; i++) set(8, i, bit(i));
  set(8, 7, bit(6));
  set(8, 8, bit(7));
  set(7, 8, bit(8));
  for (i = 9; i < 15; i++) set(14 - i, 8, bit(i));
  for (i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
  for (i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
  set(8, size - 8, true);
}

function qrPenalty_(mod, size) {
  var score = 0, dark = 0, x, y;
  function lines(getter) {
    for (var a = 0; a < size; a++) {
      var runColor = null, run = 0, line = [];
      for (var b = 0; b < size; b++) {
        var c = getter(a, b);
        line.push(c ? 1 : 0);
        if (c === runColor) { run++; if (run === 5) score += 3; else if (run > 5) score += 1; }
        else { runColor = c; run = 1; }
      }
      var s = '0000' + line.join('') + '0000';
      var re = /(?=(10111010000|00001011101))/g;
      while (re.exec(s)) { score += 40; re.lastIndex++; }
    }
  }
  lines(function (a, b) { return mod[a][b]; });
  lines(function (a, b) { return mod[b][a]; });
  for (y = 0; y < size - 1; y++) for (x = 0; x < size - 1; x++) {
    var c = mod[y][x];
    if (c === mod[y][x + 1] && c === mod[y + 1][x] && c === mod[y + 1][x + 1]) score += 3;
  }
  for (y = 0; y < size; y++) for (x = 0; x < size; x++) if (mod[y][x]) dark++;
  var totalMods = size * size;
  var kk = Math.ceil(Math.abs(dark * 20 - totalMods * 10) / totalMods) - 1;
  return score + Math.max(0, kk) * 10;
}

function qrGfMul_(x, y) {
  var z = 0;
  for (var i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11D);
    z ^= ((y >>> i) & 1) * x;
  }
  return z & 0xFF;
}

function qrRsDivisor_(degree) {
  var result = [];
  for (var i = 0; i < degree - 1; i++) result.push(0);
  result.push(1);
  var root = 1;
  for (i = 0; i < degree; i++) {
    for (var j = 0; j < result.length; j++) {
      result[j] = qrGfMul_(result[j], root);
      if (j + 1 < result.length) result[j] ^= result[j + 1];
    }
    root = qrGfMul_(root, 0x02);
  }
  return result;
}

function qrRsRemainder_(data, divisor) {
  var result = divisor.map(function () { return 0; });
  data.forEach(function (b) {
    var factor = b ^ result.shift();
    result.push(0);
    divisor.forEach(function (coef, i) { result[i] ^= qrGfMul_(coef, factor); });
  });
  return result;
}

// ---------- PNG (1-bit greyscale, uncompressed deflate) ----------

function qrPngBytes_(text, modulePx) {
  var matrix = qrMatrix_(text);
  var px = modulePx || 10, quiet = 4;
  var n = matrix.length, dim = (n + quiet * 2) * px;
  var rowBytes = Math.ceil(dim / 8);
  var raw = [];
  for (var y = 0; y < dim; y++) {
    raw.push(0); // filter: none
    var my = Math.floor(y / px) - quiet;
    for (var bx = 0; bx < rowBytes; bx++) {
      var byte = 0;
      for (var bit = 0; bit < 8; bit++) {
        var x = bx * 8 + bit, mx = Math.floor(x / px) - quiet;
        var darkPx = x < dim && my >= 0 && my < n && mx >= 0 && mx < n && matrix[my][mx];
        byte = (byte << 1) | (darkPx ? 0 : 1); // 1 = white
      }
      raw.push(byte);
    }
  }
  var out = [137, 80, 78, 71, 13, 10, 26, 10];
  pngChunk_(out, 'IHDR', [].concat(u32_(dim), u32_(dim), [1, 0, 0, 0, 0]));
  pngChunk_(out, 'IDAT', zlibStored_(raw));
  pngChunk_(out, 'IEND', []);
  return out;
}

function u32_(n) { return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]; }

function zlibStored_(data) {
  var out = [0x78, 0x01];
  for (var i = 0; i < data.length; i += 65535) {
    var len = Math.min(65535, data.length - i);
    out.push(i + len >= data.length ? 1 : 0, len & 255, len >>> 8, ~len & 255, (~len >>> 8) & 255);
    for (var j = 0; j < len; j++) out.push(data[i + j]);
  }
  var a = 1, b = 0;
  for (i = 0; i < data.length; i++) { a = (a + data[i]) % 65521; b = (b + a) % 65521; }
  return out.concat(u32_(((b << 16) | a) >>> 0));
}

var CRC_TABLE_ = null;
function crc32_(bytes) {
  if (!CRC_TABLE_) {
    CRC_TABLE_ = [];
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      CRC_TABLE_.push(c >>> 0);
    }
  }
  var crc = 0xFFFFFFFF;
  for (var i = 0; i < bytes.length; i++) crc = CRC_TABLE_[(crc ^ bytes[i]) & 255] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

function pngChunk_(out, type, data) {
  var typeBytes = type.split('').map(function (c) { return c.charCodeAt(0); });
  out.push.apply(out, u32_(data.length));
  var body = typeBytes.concat(data);
  for (var i = 0; i < body.length; i++) out.push(body[i]);
  out.push.apply(out, u32_(crc32_(body)));
}
