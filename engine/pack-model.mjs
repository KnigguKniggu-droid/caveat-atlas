// Packs a 16-bit ONNX model for the graphics card: the large weight tables are stored as 8-bit numbers with one 32-bit scale per
// word or output column. Cast, Mul and Cast nodes turn them back into 16-bit floats once, while the session loads.
// The file is as small as the 8-bit one, but the model computes with 16-bit floats. Same input, same bytes out.
const FLOAT = 1, INT8 = 3, FLOAT16 = 10;
// Weights use -63 to 63 and not the full 8 bits: the server compresses the files, and this makes the download about 14% smaller.
const MOST = 63;

function* fields(bytes) {
  let at = 0;
  const varint = () => { let value = 0, scale = 1; for (;;) { const b = bytes[at++]; value += (b & 127) * scale; if (b < 128) return value; scale *= 128; } };
  while (at < bytes.length) {
    const from = at, key = varint(), field = Math.floor(key / 8), wire = key & 7; let value;
    if (wire === 0) value = varint();
    else if (wire === 2) { const size = varint(); value = bytes.subarray(at, at + size); at += size; }
    else if (wire === 1 || wire === 5) { const size = wire === 1 ? 8 : 4; value = bytes.subarray(at, at + size); at += size; }
    else throw new Error(`Unknown wire type ${wire}`);
    yield { field, wire, value, raw: bytes.subarray(from, at) };
  }
}
const varint = n => { const out = []; for (; n > 127; n = Math.floor(n / 128)) out.push((n % 128) | 128); out.push(n); return Buffer.from(out); };
const number = (field, n) => Buffer.concat([varint(field * 8), varint(n)]);
const block = (field, value) => { const b = Buffer.from(value.buffer ?? value, value.byteOffset, value.byteLength); return Buffer.concat([varint(field * 8 + 2), varint(b.length), b]); };
const text = bytes => Buffer.from(bytes).toString('utf8'), named = (field, s) => block(field, Buffer.from(s, 'utf8'));
const tensor = (name, dims, type, data) => block(5, Buffer.concat([...dims.map(d => number(1, d)), number(2, type), named(8, name), block(9, data)]));
const node = (op, inputs, output, to) => block(1, Buffer.concat([...inputs.map(x => named(1, x)), named(2, output), named(3, `${output}/${op}`), named(4, op),
  ...(to ? [block(5, Buffer.concat([named(1, 'to'), number(3, to), number(20, 2)]))] : [])]));

const half = new Float32Array(65536).map((_, h) => { const e = (h >> 10) & 31, f = h & 1023, v = e === 0 ? f * 2 ** -24 : e === 31 ? NaN : (1 + f / 1024) * 2 ** (e - 15); return h >> 15 ? -v : v; });

/** @param {Uint8Array} model @returns {Buffer} */
export function packModel(model, smallest = 50_000) {
  const top = [...fields(model)], graph = [...fields(top.find(f => f.field === 7).value)], looked = new Set();
  // A table that Gather reads holds one word per row. Every other table is a MatMul weight with one output per column.
  for (const f of graph) if (f.field === 1) { const inner = [...fields(f.value)]; if (text(inner.find(x => x.field === 4).value) === 'Gather') looked.add(text(inner.find(x => x.field === 1).value)); }
  const added = [], tables = new Map();
  for (const f of graph) {
    if (f.field !== 5) continue;
    const inner = [...fields(f.value)], dims = inner.filter(x => x.field === 1).flatMap(x => { if (x.wire === 0) return [x.value]; throw new Error('Packed dims are not supported'); });
    const type = inner.find(x => x.field === 2).value, raw = inner.find(x => x.field === 9)?.value;
    if (type !== FLOAT16 || dims.length !== 2 || dims[0] * dims[1] < smallest) continue;
    if (raw?.length !== dims[0] * dims[1] * 2) throw new Error('The weights are not stored as raw data');
    const name = text(inner.find(x => x.field === 8).value), [rows, cols] = dims, byRow = looked.has(name), codes = new Uint16Array(new Uint8Array(raw).buffer);
    const scale = new Float32Array(byRow ? rows : cols), small = new Int8Array(rows * cols), of = byRow ? i => Math.floor(i / cols) : i => i % cols;
    for (let i = 0; i < codes.length; i++) { const v = Math.abs(half[codes[i]]); if (!(v < Infinity)) throw new Error('A weight is not a number'); if (v > scale[of(i)]) scale[of(i)] = v; }
    for (let i = 0; i < scale.length; i++) scale[i] = scale[i] ? scale[i] / MOST : 1;
    for (let i = 0; i < codes.length; i++) small[i] = Math.max(-MOST, Math.min(MOST, Math.round(half[codes[i]] / scale[of(i)])));
    tables.set(f, [tensor(`${name}/i8`, dims, INT8, small), tensor(`${name}/scale`, byRow ? [rows, 1] : [1, cols], FLOAT, scale)]);
    added.push(node('Cast', [`${name}/i8`], `${name}/f32`, FLOAT), node('Mul', [`${name}/f32`, `${name}/scale`], `${name}/full`), node('Cast', [`${name}/full`], name, FLOAT16));
  }
  const body = Buffer.concat([...added, ...graph.flatMap(f => tables.get(f) ?? [f.raw])]);
  return Buffer.concat(top.map(f => f.field === 7 ? block(7, body) : f.raw));
}
