/* Decode the original full-detail character off the UI thread, then release this worker. */
(function (scope) {
  'use strict';
  const MAX_GEOMETRY_BYTES = 160 * 1024 * 1024;
  function inspect(buffer) {
    const header = new DataView(buffer);
    if (buffer.byteLength < 28 || header.getUint32(0, true) !== 0x46546c67 || header.getUint32(4, true) !== 2 ||
        header.getUint32(8, true) !== buffer.byteLength || header.getUint32(16, true) !== 0x4e4f534a) throw Error('Invalid compressed GLB');
    const jsonLength = header.getUint32(12, true), chunk = 20 + jsonLength;
    if (chunk + 8 > buffer.byteLength || header.getUint32(chunk + 4, true) !== 0x004e4942 ||
        chunk + 8 + header.getUint32(chunk, true) !== buffer.byteLength) throw Error('Invalid compressed GLB binary');
    const doc = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, jsonLength)));
    const binaryOffset = chunk + 8, length = doc.buffers?.[0]?.byteLength;
    if (doc.asset?.version !== '2.0' || doc.buffers?.length !== 2 || !Number.isSafeInteger(length) || length < 1 ||
        length > buffer.byteLength - binaryOffset || doc.buffers[1]?.extensions?.EXT_meshopt_compression?.fallback !== true ||
        doc.buffers.some(item => item.uri)) throw Error('Unsupported compressed GLB buffers');
    let total = 0;
    const views = [];
    for (const [index, view] of (doc.bufferViews || []).entries()) {
      const ext = view.extensions?.EXT_meshopt_compression;
      if (!ext) continue;
      const offset = ext.byteOffset ?? 0, size = ext.byteLength, stride = ext.byteStride, count = ext.count;
      if (ext.buffer !== 0 || view.buffer !== 1 || !Number.isSafeInteger(offset) || offset < 0 ||
          !Number.isSafeInteger(size) || size < 1 || offset + size > length ||
          !Number.isSafeInteger(stride) || stride < 1 || stride > 256 || !Number.isSafeInteger(count) || count < 1 ||
          !Number.isSafeInteger(count * stride) || count * stride !== view.byteLength ||
          !['ATTRIBUTES', 'TRIANGLES', 'INDICES'].includes(ext.mode) ||
          !['NONE', 'OCTAHEDRAL', 'QUATERNION', 'EXPONENTIAL'].includes(ext.filter || 'NONE')) throw Error('Invalid compressed GLB view');
      if (ext.mode === 'ATTRIBUTES' ? stride % 4 !== 0 : ![2, 4].includes(stride) || ext.filter && ext.filter !== 'NONE') throw Error('Invalid compressed GLB stride');
      total += view.byteLength;
      if (total > MAX_GEOMETRY_BYTES) throw Error('Compressed GLB exceeds the geometry budget');
      views.push({index, ext, source:new Uint8Array(buffer, binaryOffset + offset, size)});
    }
    if (!views.length) throw Error('Compressed GLB contains no geometry');
    return views;
  }
  async function decode(buffer, decoder) {
    const specs = inspect(buffer), views = [];
    if (decoder.supported === false) throw Error('Geometry decoder is unavailable');
    await decoder.ready;
    for (const {index, ext, source} of specs) {
      const bytes = new Uint8Array(ext.count * ext.byteStride);
      decoder.decodeGltfBuffer(bytes, ext.count, ext.byteStride, source, ext.mode, ext.filter || 'NONE');
      views.push([index, bytes]);
    }
    return {buffer, views};
  }
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {decode, inspect};
  } else {
    scope.onmessage = async event => {
      try {
        inspect(event.data.buffer);
        scope.importScripts('assets/vendor/meshopt-decoder-1.3.0.js');
        const result = await decode(event.data.buffer, scope.MeshoptDecoder);
        scope.postMessage(result, [result.buffer, ...result.views.map(([, bytes]) => bytes.buffer)]);
      } catch (error) { scope.postMessage({error:String(error?.message || 'Geometry decoding failed').slice(0, 240)}); }
      finally { scope.close(); }
    };
  }
})(globalThis);
