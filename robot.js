(() => {
  const canvas = document.querySelector('canvas.robot');
  const TEX = window.ROBOT_TEX;

  const EYE_MID = { x: 511, y: 360 };  // point halfway between the two irises
  const MAX_X = 10, MAX_Y = 4.5;        // travel limit, in image pixels
  const REACH = 160;                   // cursor distance for about 76% of full travel
  const HEAD_X = 13, HEAD_Y = 8;       // face travel limit, in image pixels
  const HEAD_SMOOTHING = 180;          // the head lags slightly behind the eyes
  const SMOOTHING = 65;                // ms; higher feels lazier

  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

  let tx = 0, ty = 0, x = 0, y = 0, hx = 0, hy = 0, frame = 0, last = 0, pointer = null;

  const gl = canvas.getContext('webgl', { antialias: false, alpha: false });
  let ready = false, uGaze, uHead;

  const VERT = 'attribute vec2 a; varying vec2 p; void main(){ p = vec2(a.x+1.0, 1.0-a.y)*512.0; gl_Position = vec4(a,0.0,1.0); }';
  const FRAG = `precision highp float;
    varying vec2 p;
    uniform sampler2D photo, plate, iris, mask;
    uniform vec2 gaze, head;
    // how much each point follows the head: 1 on the face, 0 at headphones and background
    float weight(vec2 q) {
      float r = length((q - vec2(511.0, 390.0)) / vec2(215.0, 300.0));
      vec2 n = (q - vec2(511.0, 455.0)) / vec2(55.0, 85.0);
      return (1.0 - smoothstep(0.5, 1.1, r)) + 0.3 * exp(-dot(n, n));
    }
    void main() {
      vec2 q = p;
      for (int i = 0; i < 3; i++) q = p - head * weight(q);
      vec3 base = texture2D(photo, q / 1024.0).rgb;
      vec4 ir = texture2D(iris, (q - gaze) / 1024.0);
      vec3 eye = mix(texture2D(plate, q / 1024.0).rgb, ir.rgb, ir.a);
      gl_FragColor = vec4(mix(base, eye, texture2D(mask, q / 1024.0).r), 1.0);
    }`;

  const draw = () => {
    if (!ready) return;
    gl.uniform2f(uGaze, x, y);
    gl.uniform2f(uHead, hx, hy);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };

  async function init() {
    const names = Object.keys(TEX);
    const images = await Promise.all(names.map(n => {
      const img = new Image();
      img.src = TEX[n];
      return img.decode().then(() => img);
    }));
    const program = gl.createProgram();
    [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]].forEach(([type, code]) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, code);
      gl.compileShader(s);
      gl.attachShader(program, s);
    });
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    images.forEach((img, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach(w => gl.texParameteri(gl.TEXTURE_2D, w, gl.CLAMP_TO_EDGE));
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.uniform1i(gl.getUniformLocation(program, names[i]), i);
    });
    uGaze = gl.getUniformLocation(program, 'gaze');
    uHead = gl.getUniformLocation(program, 'head');
    ready = true;
    canvas.dataset.ready = '1';
    draw();
  }

  // Without WebGL, show the still photo instead.
  const fallback = () => {
    const img = new Image();
    img.src = TEX.photo; img.className = 'robot'; img.alt = canvas.getAttribute('aria-label');
    canvas.replaceWith(img);
  };
  if (gl) init().catch(fallback); else fallback();

  function aim() {
    tx = ty = 0;
    if (!pointer) return;
    const box = canvas.getBoundingClientRect();
    const p = { x: (pointer.x - box.left) * 1024 / box.width, y: (pointer.y - box.top) * 1024 / box.height };
    const dx = p.x - EYE_MID.x, dy = p.y - EYE_MID.y;
    const dist = Math.hypot(dx, dy);
    if (!dist) return;
    const strength = Math.tanh(dist / REACH);
    tx = dx / dist * strength * MAX_X;
    ty = dy / dist * strength * MAX_Y;
  }

  function step(now) {
    const k = 1 - Math.exp(-Math.min(now - last, 50) / SMOOTHING);
    const last0 = last;
    last = now;
    x += (tx - x) * k;
    y += (ty - y) * k;
    const hk = 1 - Math.exp(-Math.min(now - last0, 50) / HEAD_SMOOTHING);
    const htx = tx / MAX_X * HEAD_X, hty = ty / MAX_Y * HEAD_Y;
    hx += (htx - hx) * hk;
    hy += (hty - hy) * hk;
    const done = Math.abs(tx - x) < 0.01 && Math.abs(ty - y) < 0.01 &&
      Math.abs(htx - hx) < 0.02 && Math.abs(hty - hy) < 0.02;
    if (done) { x = tx; y = ty; hx = htx; hy = hty; }
    draw();
    frame = done ? 0 : requestAnimationFrame(step);
  }

  function update() {
    aim();
    if (!frame) { last = performance.now(); frame = requestAnimationFrame(step); }
  }

  function neutral() { pointer = null; update(); }

  function snapNeutral() {
    cancelAnimationFrame(frame);
    frame = 0; pointer = null; tx = ty = x = y = hx = hy = 0;
    draw();
  }

  let release = 0;  // timer that recentres the gaze after a finger lifts

  function look(point) {
    if (reducedMotion.matches) return;
    clearTimeout(release);
    pointer = { x: point.clientX, y: point.clientY };
    update();
  }

  // Mouse and pen
  addEventListener('pointermove', e => { if (e.pointerType !== 'touch') look(e); }, { passive: true });

  // Fingers: passive touch events keep reporting while the page scrolls
  const touch = e => look(e.touches[0]);
  const lift = e => {
    if (e.touches.length || reducedMotion.matches) return;
    clearTimeout(release);
    release = setTimeout(neutral, 900);  // hold briefly so a tap is visible
  };
  addEventListener('touchstart', touch, { passive: true });
  addEventListener('touchmove', touch, { passive: true });
  addEventListener('touchend', lift, { passive: true });
  addEventListener('touchcancel', lift, { passive: true });

  addEventListener('scroll', () => { if (pointer) update(); }, { passive: true, capture: true });
  addEventListener('resize', () => { if (pointer) update(); }, { passive: true });
  document.documentElement.addEventListener('mouseleave', neutral);
  addEventListener('blur', neutral);
  reducedMotion.addEventListener('change', snapNeutral);
})();
