export const lensProofVertexShader = `
  out vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

export const lensProofFragmentShader = `
  uniform sampler2D uDesktop;
  uniform vec2 uResolution;
  uniform vec4 uWindowBounds;
  uniform vec4 uDisplayBounds;
  uniform float uCaptureRotation;
  out vec4 lensProofColor;

  vec2 orientCaptureUv(vec2 value) {
    if (abs(uCaptureRotation - 90.0) < 1.0) return vec2(value.y, 1.0 - value.x);
    if (abs(uCaptureRotation - 180.0) < 1.0) return 1.0 - value;
    if (abs(uCaptureRotation - 270.0) < 1.0) return vec2(1.0 - value.y, value.x);
    return value;
  }

  vec2 captureUvFromWindowUv(vec2 windowUv) {
    vec2 screenPoint = uWindowBounds.xy + windowUv * uWindowBounds.zw;
    vec2 captureUv =
      (screenPoint - uDisplayBounds.xy) /
      max(uDisplayBounds.zw, vec2(1.0));
    return clamp(orientCaptureUv(captureUv), vec2(0.0), vec2(1.0));
  }

  void main() {
    vec2 localUv = vec2(
      gl_FragCoord.x / max(uResolution.x, 1.0),
      1.0 - gl_FragCoord.y / max(uResolution.y, 1.0)
    );
    float aspect = uResolution.x / max(uResolution.y, 1.0);
    vec2 point = (localUv - 0.5) * vec2(aspect, 1.0);
    float radiusSquared = dot(point, point);

    // Thin-lens equation: the source radius becomes negative inside the
    // Einstein radius, producing a real mirrored secondary image. The
    // finite core models an extended lens and prevents the point-lens
    // singularity from repeatedly sampling the capture edges.
    const float einsteinRadius = 0.155;
    const float coreRadiusSquared = 0.006;
    float radialScale =
      1.0 - (einsteinRadius * einsteinRadius) /
        (radiusSquared + coreRadiusSquared);
    vec2 sourcePoint = point * radialScale;
    vec2 sourceUv = 0.5 + sourcePoint / vec2(aspect, 1.0);

    vec3 captured = texture(uDesktop, captureUvFromWindowUv(sourceUv)).rgb;
    lensProofColor = vec4(captured, 1.0);
  }
`
