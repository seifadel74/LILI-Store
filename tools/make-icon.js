// Generates assets/icon.png and assets/icon.ico (PNG-in-ICO) — a simple
// branded icon: brand-blue rounded square with a white "L" block letter.
const zlib = require('zlib')
const fs = require('fs')
const path = require('path')

const SIZE = 256
const px = Buffer.alloc(SIZE * SIZE * 4)

function setPx(x, y, r, g, b, a = 255) {
  if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) return
  const i = (y * SIZE + x) * 4
  px[i] = r; px[i + 1] = g; px[i + 2] = b; px[i + 3] = a
}

// rounded-rect mask
function inRoundRect(x, y, cx, cy, w, h, rad) {
  const dx = Math.max(Math.abs(x - cx) - (w / 2 - rad), 0)
  const dy = Math.max(Math.abs(y - cy) - (h / 2 - rad), 0)
  return dx * dx + dy * dy <= rad * rad || (Math.abs(x - cx) <= w / 2 - rad && Math.abs(y - cy) <= h / 2) || (Math.abs(x - cx) <= w / 2 && Math.abs(y - cy) <= h / 2 - rad)
}

const BLUE = [37, 99, 235]
const WHITE = [255, 255, 255]

for (let y = 0; y < SIZE; y++) {
  for (let x = 0; x < SIZE; x++) {
    if (inRoundRect(x, y, SIZE / 2, SIZE / 2, SIZE - 16, SIZE - 16, 48)) {
      setPx(x, y, ...BLUE)
    }
  }
}

// white "L" shape
const lx = 78, ly = 56, lw = 34, lh = 148
for (let y = ly; y < ly + lh; y++) for (let x = lx; x < lx + lw; x++) setPx(x, y, ...WHITE)
for (let y = ly + lh - lw; y < ly + lh; y++) for (let x = lx; x < lx + lw * 2; x++) setPx(x, y, ...WHITE)

// small cart dots under L? add baseline bar
for (let y = SIZE - 60; y < SIZE - 44; y++) for (let x = 60; x < SIZE - 60; x++) {
  if (inRoundRect(x, y, SIZE / 2, SIZE - 52, SIZE - 120, 16, 8)) setPx(x, y, ...WHITE)
}

// ---- PNG encode ----
function crc32(buf) {
  let c, table = crc32.table
  if (!table) {
    table = crc32.table = new Int32Array(256)
    for (let n = 0; n < 256; n++) {
      c = n
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
      table[n] = c
    }
  }
  c = -1
  for (let i = 0; i < buf.length; i++) c = table[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ -1) >>> 0
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length)
  const td = Buffer.concat([Buffer.from(type), data])
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td))
  return Buffer.concat([len, td, crc])
}
const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
const ihdr = Buffer.alloc(13)
ihdr.writeUInt32BE(SIZE, 0); ihdr.writeUInt32BE(SIZE, 4)
ihdr[8] = 8; ihdr[9] = 6 // 8-bit RGBA
const raw = Buffer.alloc(SIZE * (SIZE * 4 + 1))
for (let y = 0; y < SIZE; y++) {
  raw[y * (SIZE * 4 + 1)] = 0
  px.copy(raw, y * (SIZE * 4 + 1) + 1, y * SIZE * 4, (y + 1) * SIZE * 4)
}
const idat = zlib.deflateSync(raw, { level: 9 })
const png = Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))])

fs.mkdirSync(path.join(__dirname, '..', 'assets'), { recursive: true })
fs.writeFileSync(path.join(__dirname, '..', 'assets', 'icon.png'), png)

// ICO wrapper (PNG payload)
const header = Buffer.alloc(6)
header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(1, 4)
const entry = Buffer.alloc(16)
entry.writeUInt8(SIZE >= 256 ? 0 : SIZE, 0)
entry.writeUInt8(SIZE >= 256 ? 0 : SIZE, 1)
entry.writeUInt8(0, 2); entry.writeUInt8(0, 3)
entry.writeUInt16LE(1, 4); entry.writeUInt16LE(32, 6)
entry.writeUInt32LE(png.length, 8)
entry.writeUInt32LE(22, 12)
fs.writeFileSync(path.join(__dirname, '..', 'assets', 'icon.ico'), Buffer.concat([header, entry, png]))
console.log('icon written', png.length, 'bytes')
