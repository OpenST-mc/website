struct Camera {
  viewProjection: mat4x4f,
}

@group(0) @binding(0) var<uniform> camera: Camera;
@group(0) @binding(1) var atlas: texture_2d<f32>;
@group(0) @binding(2) var atlasSampler: sampler;

struct VertexOut {
  @builtin(position) position: vec4f,
  @location(0) normal: vec3f,
  @location(1) uv: vec2f,
  @location(2) color: vec4f,
}

@vertex
fn vs_main(
  @location(0) position: vec3f,
  @location(1) normal: vec3f,
  @location(2) uv: vec2f,
  @location(3) color: vec4f,
) -> VertexOut {
  var out: VertexOut;
  out.position = camera.viewProjection * vec4f(position, 1.0);
  out.normal = normal;
  out.uv = uv;
  out.color = color;
  return out;
}

fn linearToSrgb(c: vec3f) -> vec3f {
  let low = c * 12.92;
  let high = 1.055 * pow(max(c, vec3f(0.0)), vec3f(1.0 / 2.4)) - 0.055;
  return select(high, low, c <= vec3f(0.0031308));
}

fn shade(in: VertexOut, texel: vec4f) -> vec4f {
  let n = normalize(in.normal);
  // 与原 HemisphereLight(0xffffff, 0xbcbcbc, 2) + DirectionalLight(-4, 10, 7, 1.5) 近似。
  let hemi = mix(vec3f(0.5), vec3f(1.0), n.y * 0.5 + 0.5);
  let sunDir = normalize(vec3f(-4.0, 10.0, 7.0));
  let sun = max(dot(n, sunDir), 0.0);
  let lighting = hemi * 0.72 + vec3f(1.0) * sun * 0.48;
  let color = texel.rgb * in.color.rgb * lighting;
  return vec4f(linearToSrgb(color), texel.a * in.color.a);
}

@fragment
fn fs_main(in: VertexOut) -> @location(0) vec4f {
  return shade(in, textureSample(atlas, atlasSampler, in.uv));
}

@fragment
fn fs_cutout(in: VertexOut) -> @location(0) vec4f {
  let texel = textureSample(atlas, atlasSampler, in.uv);
  if (texel.a < 0.5) {
    discard;
  }
  return shade(in, texel);
}
