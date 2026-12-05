/* The character inspector renders one optimized, embedded-texture GLB on demand. */
(function (root) {
  'use strict';

  const PIXEL_RATIO = Object.freeze({low: 1, high: 1.5, ultra: 2});
  const LIGHTINGS = Object.freeze(['studio', 'warm', 'moon']);
  // The authored meshes stand at ground level, face +Z and are about one unit tall.
  const VIEWS = Object.freeze({
    full: {target: .49, distance: 2.04, elevation: .035, min: 1.38, max: 2.8},
    portrait: {target: .805, distance: .63, elevation: .015, min: .38, max: .95},
    armor: {target: .58, distance: 1.22, elevation: .03, min: .82, max: 1.7}
  });
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const componentBytes = {5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4};
  const components = {SCALAR: 1, VEC2: 2, VEC3: 3};

  function resolveQuality(value, environment = {}) {
    if (Object.hasOwn(PIXEL_RATIO, value)) return value;
    const nav = environment.navigator || root.navigator || {};
    const width = environment.width || root.innerWidth || 1024;
    return nav.connection?.saveData || width < 700 || (nav.deviceMemory && nav.deviceMemory <= 4) ||
      (nav.hardwareConcurrency && nav.hardwareConcurrency <= 4) ? 'low' : 'high';
  }

  // Only the static, one-primitive subset emitted for the game assets is needed.
  // Return views into the response buffer; vertex attributes stay interleaved/quantized.
  function parseModel(buffer, decodedViews = null) {
    const header = new DataView(buffer);
    if (buffer.byteLength < 28 || header.getUint32(0, true) !== 0x46546c67 ||
        header.getUint32(4, true) !== 2 || header.getUint32(8, true) !== buffer.byteLength ||
        header.getUint32(16, true) !== 0x4e4f534a) throw Error('Invalid GLB header');
    const jsonLength = header.getUint32(12, true), chunk = 20 + jsonLength;
    if (chunk + 8 > buffer.byteLength || header.getUint32(chunk + 4, true) !== 0x004e4942 ||
        chunk + 8 + header.getUint32(chunk, true) !== buffer.byteLength) throw Error('Invalid GLB binary chunk');
    const doc = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, jsonLength)));
    const binaryOffset = chunk + 8, length = doc.buffers?.[0]?.byteLength;
    const compressed = doc.buffers?.length === 2 && doc.buffers[1]?.extensions?.EXT_meshopt_compression?.fallback === true && !doc.buffers[1].uri;
    if (doc.asset?.version !== '2.0' || !(doc.buffers?.length === 1 || compressed) || !Number.isSafeInteger(length) ||
        length > buffer.byteLength - binaryOffset) throw Error('Unsupported GLB buffer');
    const data = index => {
      const entry = doc.bufferViews[index], offset = entry?.byteOffset ?? 0;
      const decoded = decodedViews?.get(index);
      if (decoded) {
        if (decoded.byteLength !== entry?.byteLength) throw Error('Invalid decoded GLB buffer view');
        return decoded;
      }
      if (entry?.extensions?.EXT_meshopt_compression) throw Error('Compressed GLB buffer was not decoded');
      if (entry?.buffer !== 0 || !Number.isSafeInteger(offset) || offset < 0 ||
          !Number.isSafeInteger(entry.byteLength) || entry.byteLength < 1 || offset + entry.byteLength > length)
        throw Error('Invalid GLB buffer view');
      return new Uint8Array(buffer, binaryOffset + offset, entry.byteLength);
    };
    const primitive = doc.meshes?.[0]?.primitives?.[0];
    if (doc.meshes?.length !== 1 || doc.meshes[0].primitives.length !== 1 || (primitive.mode ?? 4) !== 4)
      throw Error('Unsupported GLB mesh');
    function accessor(index, type) {
      const item = doc.accessors[index];
      if (!item || item.type !== type || item.sparse || !Object.hasOwn(componentBytes, item.componentType) ||
          !Number.isSafeInteger(item.count) || item.count < 1) throw Error('Unsupported GLB accessor');
      const bytes = componentBytes[item.componentType] * components[type], size = data(item.bufferView).byteLength;
      const stride = doc.bufferViews[item.bufferView].byteStride ?? bytes, offset = item.byteOffset ?? 0;
      if (stride < bytes || offset < 0 || offset + stride * (item.count - 1) + bytes > size)
        throw Error('Invalid GLB attribute bounds');
      return item;
    }
    const attributes = {
      aPosition: accessor(primitive.attributes.POSITION, 'VEC3'),
      aNormal: accessor(primitive.attributes.NORMAL, 'VEC3'),
      aUV: accessor(primitive.attributes.TEXCOORD_0, 'VEC2')
    };
    const indices = accessor(primitive.indices, 'SCALAR'), vertices = attributes.aPosition.count;
    if (![5123, 5125].includes(indices.componentType) || indices.count % 3 || attributes.aNormal.count !== vertices ||
        attributes.aUV.count !== vertices) throw Error('Invalid GLB mesh counts');
    const material = doc.materials[primitive.material], pbr = material.pbrMetallicRoughness;
    const image = info => {
      const texture = doc.textures[info.index], img = doc.images[texture.extensions?.EXT_texture_webp?.source ?? texture.source];
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(img.mimeType)) throw Error('Unsupported GLB texture');
      data(img.bufferView);
      return img;
    };
    const images = {baseColor: image(pbr.baseColorTexture), normal: image(material.normalTexture),
      metalRough: image(pbr.metallicRoughnessTexture)};
    return {doc, data, releaseData: index => decodedViews?.delete(index), attributes, indices, material, images, vertices, triangles: indices.count / 3};
  }

  // A dedicated worker owns the decoder and its WASM memory for just this load.
  // Transfers avoid copying the complete geometry; cancellation terminates it.
  function decodeMeshopt(buffer, signal) {
    return new Promise((resolve, reject) => {
      let worker, settled = false;
      const finish = (error, value) => {
        if (settled) return;
        settled = true;
        signal?.removeEventListener('abort', abort);
        worker?.terminate();
        error ? reject(error) : resolve(value);
      };
      const abort = () => finish(Object.assign(Error('Model loading cancelled'), {name:'AbortError'}));
      if (signal?.aborted) return abort();
      try {
        worker = new root.Worker('hero-meshopt.js?v=nabeshima-5840');
        signal?.addEventListener('abort', abort, {once:true});
        worker.onerror = () => finish(Error('Unable to decode character geometry'));
        worker.onmessageerror = worker.onerror;
        worker.onmessage = event => {
          try {
            if (event.data?.error) throw Error(event.data.error);
            finish(null, parseModel(event.data.buffer, new Map(event.data.views)));
          } catch (error) { finish(error); }
        };
        worker.postMessage({buffer}, [buffer]);
      } catch (error) { finish(error); }
    });
  }

  async function modelBytes(path, compressed, signal) {
    const paths = compressed ? [1, 2, 3].map(part => path + '.part' + part + '.bin') : [path];
    const responses = await Promise.all(paths.map(url => root.fetch(url, {signal})));
    for (const response of responses) if (!response.ok) throw Error('HTTP ' + response.status);
    if (!compressed) return responses[0].arrayBuffer();
    // The three cacheable parts contain one unchanged gzip stream. Consume
    // response bodies in order without allocating a second compressed copy.
    let index = 0, reader;
    const stream = new root.ReadableStream({
      async pull(controller) {
        while (index < responses.length) {
          reader ||= responses[index].body.getReader();
          const {done, value} = await reader.read();
          if (!done) { controller.enqueue(value); return; }
          reader.releaseLock(); reader = null; index++;
        }
        controller.close();
      },
      cancel(reason) {
        return Promise.allSettled(responses.slice(index).map((response, offset) =>
          offset === 0 && reader ? reader.cancel(reason) : response.body.cancel(reason)));
      }
    });
    return new root.Response(stream.pipeThrough(new root.DecompressionStream('gzip'))).arrayBuffer();
  }

  const VERTEX = `
    attribute vec3 aPosition, aNormal;
    attribute vec2 aUV;
    uniform mat4 uProjection, uView, uModel;
    varying vec3 vPosition, vNormal;
    varying vec2 vUV;
    void main() {
      vec4 world = uModel * vec4(aPosition, 1.);
      vPosition = world.xyz;
      vNormal = mat3(uModel) * aNormal;
      vUV = aUV;
      gl_Position = uProjection * uView * world;
    }`;
  const FRAGMENT = `
    #ifdef GL_FRAGMENT_PRECISION_HIGH
      precision highp float;
    #else
      precision mediump float;
    #endif
    varying vec3 vPosition, vNormal;
    varying vec2 vUV;
    uniform vec3 uEye;
    uniform float uLighting;
    uniform sampler2D uBaseColor, uNormalMap, uMetalRough;
    vec3 surfaceNormal() {
      vec3 n = normalize(vNormal);
      #ifdef HAS_NORMAL_MAP
        // Derive the tangent basis from geometry and UV derivatives instead of storing tangents.
        vec3 dx = dFdx(vPosition), dy = dFdy(vPosition);
        vec2 du = dFdx(vUV), dv = dFdy(vUV);
        vec3 a = cross(dy, n), b = cross(n, dx);
        vec3 t = a * du.x + b * dv.x, s = a * du.y + b * dv.y;
        float length2 = max(dot(t,t), dot(s,s));
        if (length2 > 1e-16) {
          vec3 detail = texture2D(uNormalMap, vUV).rgb * 2. - 1.;
          float scale = inversesqrt(length2);
          n = normalize(detail.x * t * scale + detail.y * s * scale + detail.z * n);
        }
      #endif
      return n;
    }
    void main() {
      vec3 n = surfaceNormal(), eye = normalize(uEye - vPosition);
      vec3 base = pow(texture2D(uBaseColor, vUV).rgb, vec3(2.2));
      vec2 mr = texture2D(uMetalRough, vUV).gb;
      float roughness = clamp(mr.x, .06, 1.), metal = mr.y;
      vec3 key = normalize(vec3(-.42,.73,.78)), fill = normalize(vec3(.66,.13,.70));
      vec3 tint = uLighting < .5 ? vec3(1.0,.99,.98) :
                  (uLighting < 1.5 ? vec3(1.15,.91,.69) : vec3(.73,.89,1.18));
      float keyLight = max(dot(n,key), 0.), fillLight = max(dot(n,fill), 0.);
      float sky = .5 + .5 * n.y;
      vec3 diffuse = base * (.48 + .15 * sky + tint * .63 * keyLight + .24 * fillLight);
      vec3 halfVector = normalize(key + eye);
      float exponent = mix(98., 5., roughness), shine = pow(max(dot(n,halfVector),0.), exponent);
      float fresnel = pow(1. - max(dot(n,eye),0.),5.);
      vec3 reflectance = mix(vec3(.04), base, metal);
      vec3 rim = mix(reflectance, vec3(1.), fresnel) * (.06 + .08 * sky);
      vec3 color = diffuse * (1. - metal * .3) + reflectance * tint * shine * (.6 + .7 * keyLight) + rim;
      gl_FragColor = vec4(pow(clamp(color,0.,1.), vec3(1./2.2)), 1.);
    }`;

  function programFor(gl, normalMap) {
    const program = gl.createProgram(), shaders = [];
    try {
      const fragment = (normalMap ? '#extension GL_OES_standard_derivatives : enable\n#define HAS_NORMAL_MAP\n' : '') + FRAGMENT;
      for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]]) {
        const shader = gl.createShader(type);
        shaders.push(shader);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
        gl.attachShader(program, shader);
      }
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
      return program;
    } catch (error) {
      gl.deleteProgram(program);
      throw error;
    } finally {
      for (const shader of shaders) gl.deleteShader(shader);
    }
  }

  async function decodeImage(blob, textureSize = 0) {
    const fit = image => {
      const width = image.naturalWidth || image.width, height = image.naturalHeight || image.height;
      if (!textureSize || Math.max(width, height) <= textureSize) return image;
      const scale = textureSize / Math.max(width, height), targetWidth = Math.max(1, Math.round(width * scale)), targetHeight = Math.max(1, Math.round(height * scale));
      const canvas = root.OffscreenCanvas ? new root.OffscreenCanvas(targetWidth, targetHeight) : root.document.createElement('canvas');
      canvas.width = targetWidth; canvas.height = targetHeight;
      try {
        const context = canvas.getContext('2d');
        if (!context) throw Error('Unable to resize model texture');
        context.drawImage(image, 0, 0, targetWidth, targetHeight);
        return canvas;
      } finally { image.close?.(); }
    };
    if (root.createImageBitmap) {
      try { return fit(await root.createImageBitmap(blob, {colorSpaceConversion: 'none', premultiplyAlpha: 'none',
        ...(textureSize ? {resizeWidth:textureSize, resizeHeight:textureSize, resizeQuality:'high'} : {})})); }
      catch (_) { /* Older implementations can still decode through an image element. */ }
    }
    const img = new root.Image(), url = URL.createObjectURL(blob);
    try {
      await new Promise((resolve, reject) => {
        img.onload = resolve;
        img.onerror = () => reject(Error('Unable to decode model texture'));
        img.src = url;
      });
      return fit(img);
    } finally { URL.revokeObjectURL(url); }
  }

  // The camera stays on the Z axis. Yaw rotates the model, including its lighting normals.
  function projection(aspect) {
    const f = 1 / Math.tan(.28), near = .035, far = 12, range = near - far;
    return [f/aspect,0,0,0, 0,f,0,0, 0,0,(far+near)/range,-1, 0,0,2*far*near/range,0];
  }
  function cameraMatrix(eye, elevation) {
    const cos = 1 / Math.hypot(1, elevation), sin = elevation * cos;
    return [1,0,0,0, 0,cos,sin,0, 0,-sin,cos,0, 0,-cos*eye[1]+sin*eye[2],-sin*eye[1]-cos*eye[2],1];
  }
  function rotation(yaw, centerX = 0) {
    const cos = Math.cos(yaw), sin = Math.sin(yaw);
    return [cos,0,-sin,0, 0,1,0,0, sin,0,cos,0, -cos*centerX,0,sin*centerX,1];
  }

  function mount(container, initial = {}) {
    const document = container?.ownerDocument || root.document;
    if (!container || !document) return null;
    let options = {...initial}, quality = resolveQuality(options.quality), lighting = LIGHTINGS.includes(options.lighting) ? options.lighting : 'studio';
    let view = 'full', yaw = 0, distance = VIEWS.full.distance, elevation = VIEWS.full.elevation;
    let disposed = false, contextLost = false, visible = true, sizeDirty = true, width = 320, height = 460;
    let gl, program, locations, normalMap, mesh, request, poster, errorCode = '', errorDetail = '';
    let frame = 0, lastFrame = 0, drag = null, pinch = null;
    const canvas = document.createElement('canvas'), listeners = [];
    canvas.className = 'hero-renderer-canvas';
    canvas.setAttribute('aria-label', '3Dキャラクター。左右キーまたはドラッグで回転、上下キーで拡大縮小。Homeキーで全身・正面に戻ります。');
    canvas.setAttribute('role', 'img');
    canvas.tabIndex = 0;
    canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:pan-y;cursor:grab;outline-offset:-5px';
    container.appendChild(canvas);
    const media = root.matchMedia?.('(prefers-reduced-motion: reduce)');
    function listen(node, event, fn, config) {
      node?.addEventListener?.(event, fn, config);
      listeners.push(() => node?.removeEventListener?.(event, fn, config));
    }
    const active = () => !disposed && !contextLost && visible && !document.hidden;
    const animated = () => !!(options.motion && !media?.matches);
    function stats() {
      return {mode: errorCode ? 'illustration' : 'webgl', preparing: !!request, quality, lighting, view,
        triangles: mesh?.triangles || 0, vertices: mesh?.vertices || 0, geometryBytes: mesh?.bytes || 0,
        drawCalls: mesh?.ready ? 1 : 0, animated: animated() && active(), visible: active(),
        error: errorCode || null, errorDetail: errorDetail || null};
    }
    function notify() {
      const info = stats();
      options.onStats?.(info);
      if (root.CustomEvent) container.dispatchEvent(new root.CustomEvent('sengoku:hero-renderer-ready', {detail: info}));
    }
    function stop() {
      if (frame) root.cancelAnimationFrame(frame);
      frame = lastFrame = 0;
    }
    function schedule() {
      if (active() && mesh?.ready && !frame) frame = root.requestAnimationFrame(draw);
    }
    function cancelLoad() {
      request?.abort();
      request = null;
    }
    function releaseMesh() {
      if (mesh && !contextLost) {
        for (const buffer of mesh.buffers.values()) gl.deleteBuffer(buffer);
        for (const texture of mesh.textures) gl.deleteTexture(texture);
      }
      mesh = null;
    }
    function modelKind() {
      if (root.SengokuHero?.modelKind) return root.SengokuHero.modelKind(options.role);
      if (options.role === 'nabeshima') return 'nabeshima';
      if (options.role === 'tokugawa') return 'tokugawa';
      if (options.role === 'joko') return 'retired-emperor';
      if (options.role === 'hoo') return 'cloistered-emperor';
      return options.role === 'court' ? 'court' : 'samurai';
    }
    function asset(ext) { return 'assets/heroes/models/' + modelKind() + ext; }
    function fallback(code, error) {
      cancelLoad();
      releaseMesh();
      stop();
      errorCode = code;
      errorDetail = String(error?.message || '').slice(0, 360);
      container.setAttribute('data-hero-renderer-fallback', code);
      canvas.style.display = 'none';
      if (!poster) {
        poster = document.createElement('img');
        poster.className = 'hero-renderer-fallback';
        poster.decoding = 'async';
        poster.style.cssText = 'display:block;width:100%;height:100%;object-fit:contain';
        container.appendChild(poster);
      }
      poster.alt = {samurai: '武士', tokugawa: '武士', nabeshima: '鍋島家', court: '公家', 'retired-emperor': '上皇', 'cloistered-emperor': '法皇'}[modelKind()] + 'の育成キャラクター';
      poster.src = asset('.webp');
      notify();
    }
    function clearFallback() {
      poster?.remove();
      poster = null;
      errorCode = errorDetail = '';
      canvas.style.display = 'block';
      container.removeAttribute('data-hero-renderer-fallback');
    }

    async function loadMesh() {
      cancelLoad();
      releaseMesh();
      stop();
      clearFallback();
      const current = new AbortController();
      request = current;
      notify();
      try {
        const compressed = modelKind() === 'nabeshima';
        const buffer = await modelBytes(asset(compressed ? '.meshopt' : '.glb'), compressed, current.signal);
        if (request !== current) return;
        const parsed = compressed ? await decodeMeshopt(buffer, current.signal) : parseModel(buffer);
        if (request !== current) return;
        if (parsed.indices.componentType === 5125 && !gl.getExtension('OES_element_index_uint')) throw Error('Full-detail geometry is unavailable');
        if (parsed.material.doubleSided) gl.disable(gl.CULL_FACE); else gl.enable(gl.CULL_FACE);
        mesh = {buffers: new Map(), textures: [], attributes: [], indices: parsed.indices, bytes: 0,
          vertices: parsed.vertices, triangles: parsed.triangles, ready: false};
        function uploadBuffer(index, target) {
          if (!mesh.buffers.has(index)) {
            const bytes = parsed.data(index), handle = gl.createBuffer();
            if (!handle) throw Error('Unable to allocate model geometry');
            mesh.buffers.set(index, handle);
            gl.bindBuffer(target, handle);
            gl.bufferData(target, bytes, gl.STATIC_DRAW);
            if (gl.getError() !== 0) throw Error('Insufficient graphics memory for full-detail geometry');
            mesh.bytes += bytes.byteLength;
            parsed.releaseData(index);
          }
          return mesh.buffers.get(index);
        }
        for (const [name, item] of Object.entries(parsed.attributes)) {
          mesh.attributes.push({location: locations[name], buffer: uploadBuffer(item.bufferView, gl.ARRAY_BUFFER),
            count: components[item.type], type: item.componentType, normalized: !!item.normalized,
            stride: parsed.doc.bufferViews[item.bufferView].byteStride || 0, offset: item.byteOffset || 0});
        }
        mesh.indexBuffer = uploadBuffer(parsed.indices.bufferView, gl.ELEMENT_ARRAY_BUFFER);
        // Decode/upload one atlas at a time. The encoded GLB and decoded bitmaps are not retained.
        for (const [key, unit] of [['baseColor', 0], ['metalRough', 1], ['normal', 2]]) {
          if (key === 'normal' && !normalMap) continue;
          const img = parsed.images[key];
          const maximum = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 4096;
          const textureSize = compressed ? Math.min(maximum, {low:1024, high:2048, ultra:4096}[quality]) : 0;
          const bitmap = await decodeImage(new Blob([parsed.data(img.bufferView)], {type: img.mimeType}), textureSize);
          try {
            if (request !== current) return;
            const texture = gl.createTexture();
            if (!texture) throw Error('Unable to allocate model texture');
            mesh.textures.push(texture);
            gl.activeTexture(gl.TEXTURE0 + unit);
            gl.bindTexture(gl.TEXTURE_2D, texture);
            gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
            gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, bitmap);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
            const powerOfTwo = !(bitmap.width & (bitmap.width - 1)) && !(bitmap.height & (bitmap.height - 1));
            if (powerOfTwo) gl.generateMipmap(gl.TEXTURE_2D);
            gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, powerOfTwo ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
            if (gl.getError() !== 0) throw Error('Insufficient graphics memory for model texture');
          } finally { bitmap.close?.(); }
        }
        mesh.ready = true;
        request = null;
        notify();
        schedule();
      } catch (err) { if (request === current) fallback('model-load', err); }
    }
    function initialize() {
      try {
        gl = canvas.getContext('webgl', {alpha:true, antialias:quality !== 'low', depth:true, stencil:false,
          preserveDrawingBuffer:false, powerPreference:'low-power'});
        if (!gl) { fallback('webgl-unavailable'); return; }
        if (modelKind() === 'nabeshima' && (!root.Worker || !root.DecompressionStream || !root.ReadableStream || !gl.getExtension('OES_element_index_uint'))) {
          fallback('model-compatibility'); return;
        }
        contextLost = false;
        normalMap = !!gl.getExtension('OES_standard_derivatives');
        program = programFor(gl, normalMap);
        locations = {};
        for (const key of ['aPosition','aNormal','aUV']) locations[key] = gl.getAttribLocation(program, key);
        for (const key of ['uProjection','uView','uModel','uEye','uLighting','uBaseColor','uMetalRough','uNormalMap'])
          locations[key] = gl.getUniformLocation(program, key);
        gl.useProgram(program);
        gl.uniform1i(locations.uBaseColor, 0);
        gl.uniform1i(locations.uMetalRough, 1);
        if (normalMap) gl.uniform1i(locations.uNormalMap, 2);
        gl.enable(gl.DEPTH_TEST);
        gl.clearColor(0, 0, 0, 0);
        void loadMesh();
      } catch (err) {
        if (gl && program) gl.deleteProgram(program);
        program = null;
        fallback('webgl-initialization', err);
      }
    }

    function draw(time = 0, fullBody = false) {
      frame = 0;
      if (!active() || !mesh?.ready) return;
      if (sizeDirty || !resize) {
        const rect = container.getBoundingClientRect();
        width = Math.max(1, rect.width || 320);
        height = Math.max(1, rect.height || 460);
        sizeDirty = false;
      }
      const ratio = Math.min(PIXEL_RATIO[quality], root.devicePixelRatio || 1);
      const w = Math.max(1, Math.round(width*ratio)), h = Math.max(1, Math.round(height*ratio));
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;
      gl.viewport(0, 0, w, h);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.useProgram(program);
      if (!fullBody && animated() && !drag && lastFrame) yaw += Math.min(80, time - lastFrame) * .00010;
      lastFrame = time;
      const preset = fullBody ? VIEWS.full : VIEWS[view], tilt = fullBody ? preset.elevation : elevation;
      const aspect = w / h, dist = (fullBody ? preset.distance : distance) * Math.max(1, .63 / aspect);
      const eye = [0, preset.target + tilt * dist, dist];
      gl.uniformMatrix4fv(locations.uProjection, false, projection(aspect));
      gl.uniformMatrix4fv(locations.uView, false, cameraMatrix(eye, tilt));
      const centerX = !fullBody && view === 'portrait' ? (modelKind() === 'samurai' ? -.034 : -.011) : 0;
      gl.uniformMatrix4fv(locations.uModel, false, rotation(fullBody ? 0 : yaw, centerX));
      gl.uniform3fv(locations.uEye, eye);
      gl.uniform1f(locations.uLighting, fullBody ? 0 : LIGHTINGS.indexOf(lighting));
      for (const attr of mesh.attributes) {
        gl.bindBuffer(gl.ARRAY_BUFFER, attr.buffer);
        gl.enableVertexAttribArray(attr.location);
        gl.vertexAttribPointer(attr.location, attr.count, attr.type, attr.normalized, attr.stride, attr.offset);
      }
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.indexBuffer);
      gl.drawElements(gl.TRIANGLES, mesh.indices.count, mesh.indices.componentType, mesh.indices.byteOffset || 0);
      if (!fullBody && animated()) schedule();
    }
    function selectView(value) {
      if (disposed || !Object.hasOwn(VIEWS, value)) return false;
      view = value;
      yaw = 0;
      distance = VIEWS[view].distance;
      elevation = VIEWS[view].elevation;
      notify();
      schedule();
      return true;
    }
    function selectLighting(value) {
      if (disposed || !LIGHTINGS.includes(value)) return false;
      if (value !== lighting) { lighting = value; notify(); schedule(); }
      return true;
    }
    function zoom(value) { distance = clamp(value, VIEWS[view].min, VIEWS[view].max); schedule(); }
    function releasePointer() { drag = pinch = null; canvas.style.cursor = 'grab'; }
    listen(canvas, 'pointerdown', event => {
      if (event.button > 0 || event.isPrimary === false) return;
      drag = {id:event.pointerId, x:event.clientX, y:event.clientY, kind:event.pointerType};
      canvas.setPointerCapture?.(event.pointerId);
      canvas.style.cursor = 'grabbing';
    });
    listen(canvas, 'pointermove', event => {
      if (!drag || drag.id !== event.pointerId) return;
      yaw += (event.clientX - drag.x) * .011;
      if (drag.kind !== 'touch') elevation = clamp(elevation + (event.clientY - drag.y) * .002, -.2, .4);
      drag.x = event.clientX;
      drag.y = event.clientY;
      schedule();
    });
    for (const name of ['pointerup','pointercancel','lostpointercapture']) listen(canvas, name, releasePointer);
    listen(canvas, 'wheel', event => {
      if (!event.ctrlKey && !event.metaKey && document.activeElement !== canvas) return;
      event.preventDefault();
      zoom(distance * (1 + event.deltaY * .001));
    }, {passive:false});
    listen(canvas, 'keydown', event => {
      if (!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home'].includes(event.key)) return;
      event.preventDefault();
      if (event.key === 'Home') selectView('full');
      else if (event.key === 'ArrowLeft') yaw -= .15;
      else if (event.key === 'ArrowRight') yaw += .15;
      else zoom(distance * (event.key === 'ArrowUp' ? .94 : 1.06));
      schedule();
    });
    const fingerDistance = touches => Math.hypot(touches[1].clientX-touches[0].clientX, touches[1].clientY-touches[0].clientY);
    listen(canvas, 'touchstart', event => { if (event.touches.length === 2) { drag = null; pinch = fingerDistance(event.touches); } }, {passive:true});
    listen(canvas, 'touchmove', event => {
      if (event.touches.length !== 2 || !pinch) return;
      const next = fingerDistance(event.touches);
      event.preventDefault();
      zoom(distance * pinch / Math.max(1, next));
      pinch = next;
    }, {passive:false});
    listen(canvas, 'webglcontextlost', event => {
      event.preventDefault();
      contextLost = true;
      program = null;
      fallback('webgl-context-lost');
    });
    listen(canvas, 'webglcontextrestored', () => { if (!disposed) initialize(); });
    function resizeStage() { sizeDirty = true; schedule(); }
    listen(document, 'visibilitychange', () => { if (document.hidden) stop(); else resizeStage(); });
    listen(media, 'change', () => { stop(); schedule(); });
    const resize = root.ResizeObserver ? new root.ResizeObserver(resizeStage) : null;
    resize?.observe(container);
    listen(root, 'resize', resizeStage);
    const intersection = root.IntersectionObserver ? new root.IntersectionObserver(entries => {
      visible = entries.some(entry => entry.isIntersecting);
      if (visible) resizeStage(); else stop();
    }, {threshold:.01}) : null;
    intersection?.observe(container);
    initialize();

    return {
      update(next = {}) {
        if (disposed) return;
        const previous = modelKind(), wasMoving = animated();
        options = {...options, ...next};
        if (Object.hasOwn(next, 'lighting')) selectLighting(next.lighting);
        if (previous !== modelKind()) {
          if (contextLost || !program) fallback(errorCode || 'webgl-unavailable');
          else void loadMesh();
        } else if (wasMoving !== animated()) { stop(); schedule(); }
      },
      setQuality(value) {
        if (disposed) return;
        const next = resolveQuality(value);
        if (next !== quality) {
          quality = next;
          sizeDirty = true;
          // Release the old GPU allocation before applying the full-detail atlas budget.
          if (modelKind() === 'nabeshima' && program && !contextLost) void loadMesh();
          else { notify(); schedule(); }
        }
      },
      setLighting: selectLighting, setView: selectView, resetView() { return selectView('full'); },
      thumbnail(size = 160) {
        if (!active() || !mesh?.ready) return null;
        const now = root.performance?.now?.() || 0;
        try {
          stop();
          draw(now, true);
          const target = document.createElement('canvas');
          target.height = Math.round(clamp(Number(size) || 160, 64, 256));
          target.width = Math.max(1, Math.round(target.height * canvas.width / canvas.height));
          const context = target.getContext('2d');
          if (!context) return null;
          context.drawImage(canvas, 0, 0, target.width, target.height);
          return target.toDataURL('image/webp', .78);
        } catch (_) { return null; } finally { draw(now); }
      },
      dispose() {
        if (disposed) return;
        disposed = true;
        cancelLoad(); stop();
        resize?.disconnect(); intersection?.disconnect();
        for (const off of listeners) off();
        releaseMesh();
        if (program && !contextLost) gl.deleteProgram(program);
        gl?.getExtension('WEBGL_lose_context')?.loseContext();
        canvas.remove(); poster?.remove();
        container.removeAttribute('data-hero-renderer-fallback');
      },
      stats
    };
  }
  const api = {mount, parseModel, resolveQuality, qualities:Object.keys(PIXEL_RATIO), lightings:LIGHTINGS, views:VIEWS};
  root.SengokuHeroRenderer = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
