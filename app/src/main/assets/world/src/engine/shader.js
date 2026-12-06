function lineNumbers(source) {
  return source
    .split('\n')
    .map((line, i) => `${String(i + 1).padStart(4, ' ')} | ${line}`)
    .join('\n');
}

function compile(gl, type, source, name) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(
      `[${name}] ${type === gl.VERTEX_SHADER ? 'Vertex' : 'Fragment'} shader failed:\n${log}\n\n${lineNumbers(source)}`
    );
  }
  return shader;
}

/** Thin wrapper around a linked GL program with cached uniform locations. */
export class Shader {
  constructor(gl, vertexSource, fragmentSource, name = 'shader') {
    this.gl = gl;
    this.name = name;
    this.program = gl.createProgram();
    const vs = compile(gl, gl.VERTEX_SHADER, vertexSource, name);
    const fs = compile(gl, gl.FRAGMENT_SHADER, fragmentSource, name);
    gl.attachShader(this.program, vs);
    gl.attachShader(this.program, fs);
    gl.linkProgram(this.program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(this.program, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(this.program);
      gl.deleteProgram(this.program);
      throw new Error(`[${name}] Program link failed:\n${log}`);
    }
    this.uniformCache = new Map();
  }

  use() {
    this.gl.useProgram(this.program);
    return this;
  }

  uniform(name) {
    if (!this.uniformCache.has(name)) {
      this.uniformCache.set(name, this.gl.getUniformLocation(this.program, name));
    }
    return this.uniformCache.get(name);
  }

  int(name, value) {
    const loc = this.uniform(name);
    if (loc) this.gl.uniform1i(loc, value);
    return this;
  }

  float(name, value) {
    const loc = this.uniform(name);
    if (loc) this.gl.uniform1f(loc, value);
    return this;
  }

  vec2(name, x, y) {
    const loc = this.uniform(name);
    if (loc) this.gl.uniform2f(loc, x, y);
    return this;
  }

  vec3(name, value) {
    const loc = this.uniform(name);
    if (loc) this.gl.uniform3f(loc, value.x, value.y, value.z);
    return this;
  }

  vec3f(name, x, y, z) {
    const loc = this.uniform(name);
    if (loc) this.gl.uniform3f(loc, x, y, z);
    return this;
  }

  mat3(name, value) {
    const loc = this.uniform(name);
    if (loc) this.gl.uniformMatrix3fv(loc, false, value);
    return this;
  }

  mat4(name, value) {
    const loc = this.uniform(name);
    if (loc) this.gl.uniformMatrix4fv(loc, false, value.elements || value);
    return this;
  }

  texture(name, texture, unit = 0) {
    const gl = this.gl;
    const loc = this.uniform(name);
    if (loc) gl.uniform1i(loc, unit);
    if (texture) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, texture.texture || texture);
    }
    return this;
  }

  dispose() {
    this.gl.deleteProgram(this.program);
  }
}
