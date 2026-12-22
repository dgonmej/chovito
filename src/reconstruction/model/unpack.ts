/*
 * Opens the geometry packed by scripts/scale-model.mjs: gzip, byte planes and deltas with the previous value.
 * Without WebAssembly or blob:, which the site's Content-Security-Policy does not allow.
 */
export interface ModelPart {
  positions: Int16Array<ArrayBuffer>;
  uvs: Uint16Array<ArrayBuffer>;
  indices: Uint32Array<ArrayBuffer>;
  /** Only on the land */
  normals?: Int8Array<ArrayBuffer>;
  /** Only on the sea: 0 at the shore, 255 out at sea */
  mask?: Uint8Array<ArrayBuffer>;
}

export async function unpackModel(response: Response): Promise<{ land: ModelPart; sea: ModelPart }> {
  const packed = new Uint8Array(await response.arrayBuffer());
  // Some server may have already decompressed it on the way
  const zipped = packed[0] === 0x1f && packed[1] === 0x8b;
  const raw = zipped ? await new Response(new Response(packed).body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : packed.buffer;
  const [landVertices, landIndices, seaVertices, seaIndices] = new Uint32Array(raw, 0, 4);
  let offset = 16;
  const plane = (length: number) => {
    const bytes = new Uint8Array(raw, offset, length);
    offset += length;
    return bytes;
  };

  /** Undoes the deltas of a channel and puts it in its place in an interleaved array */
  const channel = (out: Int16Array | Uint16Array | Int8Array | Uint8Array, count: number, size: number, index: number) => {
    const low = plane(count);
    const high = out.BYTES_PER_ELEMENT === 2 ? plane(count) : null;
    let value = 0;
    for (let i = 0; i < count; i++) {
      const code = low[i] | ((high ? high[i] : 0) << 8);
      value += (code >> 1) ^ -(code & 1);
      // The array truncates to its own number of bits
      out[i * size + index] = value;
    }
  };

  const part = (vertices: number, count: number, isSea: boolean): ModelPart => {
    const planes = [plane(count), plane(count), plane(count)];
    const indices = new Uint32Array(count);
    let next = 0;
    for (let i = 0; i < count; i++) {
      const code = planes[0][i] | (planes[1][i] << 8) | (planes[2][i] << 16);
      indices[i] = code === 0 ? next++ : next - code;
    }
    const positions = new Int16Array(vertices * 3);
    for (let c = 0; c < 3; c++) channel(positions, vertices, 3, c);
    const uvs = new Uint16Array(vertices * 2);
    for (let c = 0; c < 2; c++) channel(uvs, vertices, 2, c);
    if (isSea) {
      const mask = new Uint8Array(vertices);
      channel(mask, vertices, 1, 0);
      return { positions, uvs, indices, mask };
    }
    const normals = new Int8Array(vertices * 3);
    for (let c = 0; c < 3; c++) channel(normals, vertices, 3, c);
    return { positions, uvs, indices, normals };
  };

  const land = part(landVertices, landIndices, false);
  return { land, sea: part(seaVertices, seaIndices, true) };
}
