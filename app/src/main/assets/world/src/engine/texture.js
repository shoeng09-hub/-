import { mulberry32 } from '../core/random.js';

/** RGBA8 texture with mipmaps and optional sRGB sampling. */
export class Texture {
  constructor(
    gl,
    {
      width,
      height,
      data,
      srgb = true,
      wrap = gl.REPEAT,
      minFilter = gl.LINEAR_MIPMAP_LINEAR,
      magFilter = gl.LINEAR,
      anisotropy = 1,
      name = 'texture',
    } = {}
  ) {
    this.gl = gl;
    this.name = name;
    this.width = width;
    this.height = height;
    this.texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8,
      width,
      height,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      data
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, minFilter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, magFilter);
    gl.generateMipmap(gl.TEXTURE_2D);

    const ext =
      gl.getExtension('EXT_texture_filter_anisotropic') ||
      gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
    if (ext && anisotropy > 1) {
      const max = gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT);
      gl.texParameterf(
        gl.TEXTURE_2D,
        ext.TEXTURE_MAX_ANISOTROPY_EXT,
        Math.min(max, anisotropy)
      );
    }
    gl.bindTexture(gl.TEXTURE_2D, null);
  }

  bind(unit = 0) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
  }

  dispose() {
    this.gl.deleteTexture(this.texture);
  }

  /**
   * Dark ceramic tiles with a faint grid — used for the demo's ground plane.
   */
  static grid(gl, size = 256) {
    const data = new Uint8Array(size * size * 4);
    const rng = mulberry32(0xa17f3);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = (y * size + x) * 4;
        let r = 34;
        let g = 42;
        let b = 52;

        const fine = x % 32 === 0 || y % 32 === 0;
        const coarse = x % 128 === 0 || y % 128 === 0;
        if (fine) {
          r = 48; g = 59; b = 72;
        }
        if (coarse) {
          r = 80; g = 100; b = 120;
        }

        // Subtle brushed / dusty variation.
        const n = (rng() - 0.5) * 7;
        data[i] = Math.max(0, Math.min(255, r + n));
        data[i + 1] = Math.max(0, Math.min(255, g + n));
        data[i + 2] = Math.max(0, Math.min(255, b + n));
        data[i + 3] = 255;
      }
    }
    return new Texture(gl, { width: size, height: size, data, anisotropy: 8, name: 'grid' });
  }
}
