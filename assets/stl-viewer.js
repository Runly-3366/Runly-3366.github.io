/*
  STL viewer: plain WebGL, no libraries, no outside requests.

  Markup:
    <figure class="model" data-stl="models/part.stl" data-name="Part name">
      <figcaption>Caption text.</figcaption>
    </figure>

  - The STL (binary or ASCII) is only downloaded when the figure scrolls near the screen.
  - Drag to rotate, scroll or pinch to zoom (scroll only zooms after the model is clicked,
    so the page still scrolls normally), double-click to reset.
  - Buttons: reset view, full screen, download STL.
  - Turns slowly on its own until touched, only while site effects are on (html.fx).
*/
(function () {
  'use strict';

  var VS = [
    'attribute vec3 p; attribute vec3 n;',
    'uniform mat4 mvp; uniform mat3 nm;',
    'varying vec3 vn;',
    'void main(){ vn = normalize(nm * n); gl_Position = mvp * vec4(p, 1.0); }'
  ].join('\n');
  var FS = [
    'precision mediump float;',
    'varying vec3 vn; uniform vec3 col;',
    'void main(){',
    '  vec3 N = normalize(vn); if (!gl_FrontFacing) N = -N;',
    '  float k = 0.32 + 0.55 * max(dot(N, normalize(vec3(0.4, 0.7, 0.6))), 0.0)',
    '              + 0.22 * max(dot(N, normalize(vec3(-0.6, -0.2, -0.5))), 0.0);',
    '  float rim = pow(1.0 - abs(N.z), 3.0) * 0.12;',
    '  gl_FragColor = vec4(col * k + rim, 1.0);',
    '}'
  ].join('\n');

  // ---- STL parsing -------------------------------------------------------
  function parseSTL(buf) {
    var dv = new DataView(buf);
    var isBinary = false;
    if (buf.byteLength >= 84) {
      var n = dv.getUint32(80, true);
      if (84 + n * 50 === buf.byteLength) isBinary = true;
    }
    var pos;
    if (isBinary) {
      var count = dv.getUint32(80, true);
      pos = new Float32Array(count * 9);
      for (var i = 0, o = 84; i < count; i++, o += 50) {
        for (var v = 0; v < 9; v++) pos[i * 9 + v] = dv.getFloat32(o + 12 + v * 4, true);
      }
    } else {
      var txt = new TextDecoder().decode(new Uint8Array(buf));
      var re = /vertex\s+([-+\d.eE]+)\s+([-+\d.eE]+)\s+([-+\d.eE]+)/g, m, arr = [];
      while ((m = re.exec(txt))) arr.push(+m[1], +m[2], +m[3]);
      pos = new Float32Array(arr);
    }
    // flat normals from the triangle itself (more reliable than the file's)
    var nor = new Float32Array(pos.length);
    var min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (var t = 0; t < pos.length; t += 9) {
      var ax = pos[t + 3] - pos[t], ay = pos[t + 4] - pos[t + 1], az = pos[t + 5] - pos[t + 2];
      var bx = pos[t + 6] - pos[t], by = pos[t + 7] - pos[t + 1], bz = pos[t + 8] - pos[t + 2];
      var nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
      var l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      for (var k = 0; k < 9; k += 3) {
        nor[t + k] = nx; nor[t + k + 1] = ny; nor[t + k + 2] = nz;
        for (var c = 0; c < 3; c++) {
          var q = pos[t + k + c];
          if (q < min[c]) min[c] = q;
          if (q > max[c]) max[c] = q;
        }
      }
    }
    return { pos: pos, nor: nor, min: min, max: max, tris: pos.length / 9 };
  }

  // ---- tiny matrix helpers (column-major) --------------------------------
  function mul(a, b) {
    var r = new Float32Array(16);
    for (var i = 0; i < 4; i++) for (var j = 0; j < 4; j++) {
      var s = 0; for (var k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k];
      r[i * 4 + j] = s;
    }
    return r;
  }
  function persp(fov, asp, near, far) {
    var f = 1 / Math.tan(fov / 2), nf = 1 / (near - far);
    return new Float32Array([f / asp, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
  }
  function rotXY(rx, ry) {
    var cx = Math.cos(rx), sx = Math.sin(rx), cy = Math.cos(ry), sy = Math.sin(ry);
    // R = Rx * Ry
    return new Float32Array([cy, sx * sy, -cx * sy, 0, 0, cx, sx, 0, sy, -sx * cy, cx * cy, 0, 0, 0, 0, 1]);
  }
  function translate(x, y, z) { return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]); }

  // ---- one viewer --------------------------------------------------------
  function Viewer(fig) {
    this.fig = fig;
    this.src = fig.getAttribute('data-stl');
    this.name = fig.getAttribute('data-name') || '3D model';
    var stage = document.createElement('div');
    stage.className = 'model-stage';
    stage.setAttribute('role', 'img');
    stage.setAttribute('aria-label', 'Interactive 3D model: ' + this.name + '. Drag to rotate.');
    stage.tabIndex = 0;
    var canvas = document.createElement('canvas');
    var status = document.createElement('p');
    status.className = 'model-status';
    status.textContent = 'Loading 3D model…';
    var bar = document.createElement('div');
    bar.className = 'model-bar';
    bar.innerHTML =
      '<span class="model-hint">Drag to rotate · click, then scroll to zoom</span>' +
      '<button type="button" data-act="reset">Reset</button>' +
      '<button type="button" data-act="full">Full screen</button>' +
      '<a href="' + this.src + '" download>STL</a>';
    stage.appendChild(canvas);
    stage.appendChild(status);
    fig.insertBefore(stage, fig.firstChild);
    fig.insertBefore(bar, stage.nextSibling);
    this.stage = stage; this.canvas = canvas; this.status = status;
    this.rx = -0.45; this.ry = 0.65; this.zoom = 1; this.armed = false; this.touched = false;
    var self = this;
    bar.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.dataset.act === 'reset') self.reset();
      if (b.dataset.act === 'full') self.full();
    });
  }

  Viewer.prototype.load = function () {
    var self = this;
    if (this.started) return; this.started = true;
    var gl = this.canvas.getContext('webgl', { antialias: true }) || this.canvas.getContext('experimental-webgl');
    if (!gl) { this.status.textContent = '3D view needs WebGL. Download the STL instead.'; return; }
    this.gl = gl;
    fetch(this.src).then(function (r) {
      if (!r.ok) throw new Error(r.status);
      return r.arrayBuffer();
    }).then(function (buf) {
      self.setup(parseSTL(buf));
    }).catch(function () {
      self.status.textContent = 'Could not load the 3D model.';
    });
  };

  Viewer.prototype.setup = function (m) {
    var gl = this.gl;
    function sh(type, src) { var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; }
    var prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog); gl.useProgram(prog);
    // centre the part and scale it to a unit sphere
    var cx = (m.min[0] + m.max[0]) / 2, cy = (m.min[1] + m.max[1]) / 2, cz = (m.min[2] + m.max[2]) / 2;
    var r = Math.hypot(m.max[0] - m.min[0], m.max[1] - m.min[1], m.max[2] - m.min[2]) / 2 || 1;
    var p = m.pos;
    for (var i = 0; i < p.length; i += 3) { p[i] = (p[i] - cx) / r; p[i + 1] = (p[i + 1] - cy) / r; p[i + 2] = (p[i + 2] - cz) / r; }
    function buf(data, name) {
      var b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      var loc = gl.getAttribLocation(prog, name); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0);
    }
    buf(p, 'p'); buf(m.nor, 'n');
    this.count = p.length / 3;
    this.u = { mvp: gl.getUniformLocation(prog, 'mvp'), nm: gl.getUniformLocation(prog, 'nm'), col: gl.getUniformLocation(prog, 'col') };
    gl.uniform3f(this.u.col, 0.62, 0.68, 0.78);
    gl.enable(gl.DEPTH_TEST);
    this.status.hidden = true;
    this.stage.classList.add('ready');
    this.bind();
    this.loop();
  };

  Viewer.prototype.reset = function () { this.rx = -0.45; this.ry = 0.65; this.zoom = 1; this.dirty = true; };
  Viewer.prototype.full = function () {
    var el = this.fig;
    if (document.fullscreenElement) document.exitFullscreen();
    else if (el.requestFullscreen) el.requestFullscreen();
  };

  Viewer.prototype.bind = function () {
    var self = this, st = this.stage, pts = {}, last = null, pinch = 0;
    function touch() { self.touched = true; }
    st.addEventListener('pointerdown', function (e) {
      st.setPointerCapture(e.pointerId); pts[e.pointerId] = [e.clientX, e.clientY];
      self.armed = true; st.classList.add('armed'); touch();
    });
    st.addEventListener('pointermove', function (e) {
      if (!pts[e.pointerId]) return;
      var ids = Object.keys(pts);
      if (ids.length === 1) {
        var dx = e.clientX - pts[e.pointerId][0], dy = e.clientY - pts[e.pointerId][1];
        self.ry += dx * 0.01; self.rx += dy * 0.01;
        self.rx = Math.max(-1.55, Math.min(1.55, self.rx));
      } else if (ids.length === 2) {
        pts[e.pointerId] = [e.clientX, e.clientY];
        var a = pts[ids[0]], b = pts[ids[1]], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (pinch) self.setZoom(self.zoom * d / pinch);
        pinch = d;
      }
      pts[e.pointerId] = [e.clientX, e.clientY];
      self.dirty = true;
    });
    function up(e) { delete pts[e.pointerId]; pinch = 0; }
    st.addEventListener('pointerup', up);
    st.addEventListener('pointercancel', up);
    st.addEventListener('wheel', function (e) {
      if (!self.armed && !document.fullscreenElement) return; // let the page scroll
      e.preventDefault(); touch();
      self.setZoom(self.zoom * Math.exp(-e.deltaY * 0.0015));
    }, { passive: false });
    st.addEventListener('mouseleave', function () { self.armed = false; st.classList.remove('armed'); });
    st.addEventListener('dblclick', function () { self.reset(); });
    st.addEventListener('keydown', function (e) {
      var k = e.key, step = 0.15;
      if (k === 'ArrowLeft') self.ry -= step; else if (k === 'ArrowRight') self.ry += step;
      else if (k === 'ArrowUp') self.rx -= step; else if (k === 'ArrowDown') self.rx += step;
      else if (k === '+' || k === '=') self.setZoom(self.zoom * 1.15);
      else if (k === '-') self.setZoom(self.zoom / 1.15);
      else if (k === '0') self.reset(); else return;
      e.preventDefault(); touch(); self.dirty = true;
    });
    document.addEventListener('fullscreenchange', function () { self.dirty = true; });
  };

  Viewer.prototype.setZoom = function (z) { this.zoom = Math.max(0.5, Math.min(6, z)); this.dirty = true; };

  Viewer.prototype.loop = function () {
    var self = this, prev = 0;
    function frame(t) {
      var dt = prev ? Math.min(t - prev, 50) : 16; prev = t;
      var spin = !self.touched && document.documentElement.classList.contains('fx');
      if (spin) { self.ry += dt * 0.00025; self.dirty = true; }
      if (self.visible !== false && (self.dirty || self.resize())) self.draw();
      requestAnimationFrame(frame);
    }
    this.dirty = true;
    requestAnimationFrame(frame);
  };

  Viewer.prototype.resize = function () {
    var c = this.canvas, dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = Math.round(c.clientWidth * dpr), h = Math.round(c.clientHeight * dpr);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; return true; }
    return false;
  };

  Viewer.prototype.draw = function () {
    this.dirty = false;
    this.resize();
    var gl = this.gl, c = this.canvas;
    gl.viewport(0, 0, c.width, c.height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    var asp = c.width / Math.max(c.height, 1);
    var R = rotXY(this.rx, this.ry);
    var dist = 3.5 / this.zoom * (asp < 1 ? 1 / asp : 1);
    var MV = mul(translate(0, 0, -dist), R);
    var P = persp(0.62, asp, 0.05, 50);
    gl.uniformMatrix4fv(this.u.mvp, false, mul(P, MV));
    gl.uniformMatrix3fv(this.u.nm, false, new Float32Array([R[0], R[1], R[2], R[4], R[5], R[6], R[8], R[9], R[10]]));
    gl.drawArrays(gl.TRIANGLES, 0, this.count);
  };

  // ---- start -------------------------------------------------------------
  function init() {
    var figs = document.querySelectorAll('figure.model[data-stl]');
    if (!figs.length) return;
    var viewers = Array.prototype.map.call(figs, function (f) { return new Viewer(f); });
    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) {
          var v = viewers[Array.prototype.indexOf.call(figs, en.target)];
          v.visible = en.isIntersecting;
          if (en.isIntersecting) { v.load(); v.dirty = true; }
        });
      }, { rootMargin: '300px 0px' });
      Array.prototype.forEach.call(figs, function (f) { io.observe(f); });
    } else {
      viewers.forEach(function (v) { v.load(); });
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
