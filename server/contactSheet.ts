// Contact sheets without extra dependencies. The ffmpeg that ships with Remotion is a trimmed
// build (no fps/tile filters, no raw output), so frames come out as PNG, are decoded and tiled
// here, and the sheet goes back to ffmpeg as a BMP to be encoded as JPEG.
import { inflateSync } from "node:zlib";

export type Rgb = { width: number; height: number; data: Buffer };

/** Decodes an 8-bit RGB, non-interlaced PNG (what `ffmpeg -pix_fmt rgb24 -c:v png` writes). */
export function decodePng(png: Buffer): Rgb {
  if (png.length < 33 || png.readUInt32BE(0) !== 0x89504e47) throw new Error("ffmpeg did not return a PNG frame.");
  let pos = 8;
  let width = 0;
  let height = 0;
  const idat: Buffer[] = [];
  while (pos + 8 <= png.length) {
    const len = png.readUInt32BE(pos);
    const type = png.toString("latin1", pos + 4, pos + 8);
    const body = png.subarray(pos + 8, pos + 8 + len);
    if (type === "IHDR") {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      const [depth, color, , , interlace] = [body[8], body[9], body[10], body[11], body[12]];
      if (depth !== 8 || color !== 2 || interlace !== 0) throw new Error("Unexpected PNG format from ffmpeg.");
    } else if (type === "IDAT") {
      idat.push(body);
    } else if (type === "IEND") {
      break;
    }
    pos += 12 + len;
  }

  const raw = inflateSync(Buffer.concat(idat));
  const bpp = 3;
  const stride = width * bpp;
  const out = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]!;
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const cur = y * stride;
    const prev = cur - stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? out[cur + x - bpp]! : 0;
      const b = y > 0 ? out[prev + x]! : 0;
      const c = x >= bpp && y > 0 ? out[prev + x - bpp]! : 0;
      let v = line[x]!;
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      }
      out[cur + x] = v & 255;
    }
  }
  return { width, height, data: out };
}

/** Tiles frames (all the same size) left to right, top to bottom, on white with `gap` px between. */
export function tile(frames: Rgb[], cols: number, gap = 4): Rgb {
  const fw = frames[0]!.width;
  const fh = frames[0]!.height;
  const rows = Math.ceil(frames.length / cols);
  const width = cols * fw + (cols + 1) * gap;
  const height = rows * fh + (rows + 1) * gap;
  const data = Buffer.alloc(width * height * 3, 255);
  frames.forEach((f, i) => {
    const x0 = gap + (i % cols) * (fw + gap);
    const y0 = gap + Math.floor(i / cols) * (fh + gap);
    for (let y = 0; y < Math.min(fh, f.height); y++) {
      const src = f.data.subarray(y * f.width * 3, y * f.width * 3 + Math.min(fw, f.width) * 3);
      src.copy(data, ((y0 + y) * width + x0) * 3);
    }
  });
  return { width, height, data };
}

/** A 24-bit bottom-up BMP (ffmpeg's build can read BMP, though it cannot write it). */
export function encodeBmp({ width, height, data }: Rgb): Buffer {
  const rowSize = Math.ceil((width * 3) / 4) * 4;
  const size = 54 + rowSize * height;
  const bmp = Buffer.alloc(size);
  bmp.write("BM", 0, "latin1");
  bmp.writeUInt32LE(size, 2);
  bmp.writeUInt32LE(54, 10);
  bmp.writeUInt32LE(40, 14);
  bmp.writeInt32LE(width, 18);
  bmp.writeInt32LE(height, 22);
  bmp.writeUInt16LE(1, 26);
  bmp.writeUInt16LE(24, 28);
  bmp.writeUInt32LE(rowSize * height, 34);
  for (let y = 0; y < height; y++) {
    const row = 54 + (height - 1 - y) * rowSize;
    for (let x = 0; x < width; x++) {
      const s = (y * width + x) * 3;
      bmp[row + x * 3] = data[s + 2]!; // B
      bmp[row + x * 3 + 1] = data[s + 1]!; // G
      bmp[row + x * 3 + 2] = data[s]!; // R
    }
  }
  return bmp;
}
