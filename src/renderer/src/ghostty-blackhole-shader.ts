import ghosttyBlackHoleSource from '../../../vendor/ghostty-blackhole-upstream/blackhole.glsl?raw'

const overrideAnchor =
  '    float vis = smoothstep(0.0, 0.10, I);  // hole vanishes entirely when rested'

if (!ghosttyBlackHoleSource.includes(overrideAnchor)) {
  throw new Error('The pinned ghostty-blackhole shader no longer matches the GravityDesk adapter.')
}

const webGlCompatibleSource = ghosttyBlackHoleSource
  .replace(
    '#define TOKEN_LEVEL -1 // token-level',
    '#define TOKEN_LEVEL -1.0 // token-level; float literal required by WebGL GLSL'
  )
  .replace(
    ': (live >= 0.0 ? live : TOKEN_LEVEL);',
    ': (live >= 0.0 ? live : float(TOKEN_LEVEL));'
  )
  .replace(
    '        float live = tokenLevel();',
    '        float live = clamp(uGravityIntensity, 0.0, 1.0);'
  )
  .replaceAll('texture(iChannel0,', 'gravityDesktopTexture(iChannel0,')

const gravityDeskVisualProfile = webGlCompatibleSource
  .replace('const float LENS_DEPTH    = 13.0000;', 'const float LENS_DEPTH    = 22.0000;')
  .replace('const float DISK_INNER    = 1.8000;', 'const float DISK_INNER    = 2.2000;')
  .replace('const float DISK_OUTER    = 8.0000;', 'const float DISK_OUTER    = 10.5000;')
  .replace('const float DISK_INCL     = 1.5000;', 'const float DISK_INCL     = 1.5200;')
  .replace('const float DISK_ROLL     = 0.3500;', 'const float DISK_ROLL     = 0.0900;')
  .replace('const float DISK_TEMP     = 5500.0000;', 'const float DISK_TEMP     = 5200.0000;')
  .replace('const float DISK_OPACITY  = 0.9000;', 'const float DISK_OPACITY  = 0.5500;')
  .replace('const float DOPPLER_MIX   = 0.6000;', 'const float DOPPLER_MIX   = 0.3500;')
  .replace('const float DISK_BEAM     = 2.5000;', 'const float DISK_BEAM     = 2.0000;')
  .replace('const float DISK_GAIN     = 2.2000;', 'const float DISK_GAIN     = 0.5000;')
  .replace('const float DISK_CONTRAST = 1.6000;', 'const float DISK_CONTRAST = 2.1000;')
  .replace('const float EXPOSURE      = 1.4000;', 'const float EXPOSURE      = 0.7800;')
  .replace('smoothstep(rout * 0.70, rout, rc)', 'smoothstep(rout * 0.72, rout, rc)')
  .replace('pow(rin / rc, 0.75)', 'pow(rin / rc, 0.72)')
  .replace('float density = band * streaks;', 'float density = band * band * band * streaks * 0.70;')
  // The desktop overlay has a finite transparent window. Fade displacement
  // back to the untouched desktop before that window edge instead of cutting
  // Ghostty's still-bent pixels with an opaque ellipse.
  .replace(
    'float window = exp(-pow(plen / (7.0 * rh), 2.0));',
    'float window = 1.0 - smoothstep(2.10 * rh, 3.35 * rh, length(p * vec2(0.72, 1.25)));'
  )

const adaptedGhosttySource = gravityDeskVisualProfile.replace(
  overrideAnchor,
  `    // GravityDesk keeps the upstream geodesic and disk integration intact.
    // The host controls position, intensity, apparent shadow size, and the
    // finite overlay falloff around Ghostty's physical lens.
    I = uGravityIntensity;
    sz = uGravityShadowRadius / max(HOLE_RADIUS, 1e-4);
    center = uGravityCenter;

${overrideAnchor}`
)

export const ghosttyBlackHoleVertexShader = `
  out vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

export const ghosttyBlackHoleFragmentShader = `
  uniform sampler2D iChannel0;
  uniform vec3 iResolution;
  uniform float iTime;
  uniform vec4 iDate;
  uniform float iTimeCursorChange;
  uniform vec4 iCurrentCursorColor;
  uniform vec4 iPreviousCursorColor;
  uniform vec2 uGravityCenter;
  uniform float uGravityShadowRadius;
  uniform float uGravityIntensity;
  uniform float uGravityTransparentOverlay;
  uniform float uCaptureReady;
  uniform float uCaptureRotation;
  uniform vec4 uWindowBounds;
  uniform vec4 uDisplayBounds;

  out vec4 gravityDeskColor;

  vec2 gravityOrientCaptureUv(vec2 value) {
    if (abs(uCaptureRotation - 90.0) < 1.0) return vec2(value.y, 1.0 - value.x);
    if (abs(uCaptureRotation - 180.0) < 1.0) return 1.0 - value;
    if (abs(uCaptureRotation - 270.0) < 1.0) return vec2(1.0 - value.y, value.x);
    return value;
  }

  vec4 gravityDesktopTexture(sampler2D desktop, vec2 localUv) {
    vec2 screenPoint = uWindowBounds.xy + localUv * uWindowBounds.zw;
    vec2 captureUv =
      (screenPoint - uDisplayBounds.xy) /
      max(uDisplayBounds.zw, vec2(1.0));
    return texture(
      desktop,
      clamp(gravityOrientCaptureUv(captureUv), vec2(0.0), vec2(1.0))
    );
  }

${adaptedGhosttySource}

  void main() {
    vec2 ghosttyFragCoord = vec2(gl_FragCoord.x, iResolution.y - gl_FragCoord.y);
    vec4 color;
    mainImage(color, ghosttyFragCoord);

    vec2 uv = ghosttyFragCoord / iResolution.xy;
    float aspect = iResolution.x / max(iResolution.y, 1.0);
    float distanceFromHole = length((uv - uGravityCenter) * vec2(aspect, 1.0));
    float windowEdgeMask =
      smoothstep(0.0, 0.045, uv.x) *
      smoothstep(0.0, 0.045, 1.0 - uv.x) *
      smoothstep(0.0, 0.035, uv.y) *
      smoothstep(0.0, 0.035, 1.0 - uv.y);
    float horizonMask = 1.0 - smoothstep(
      uGravityShadowRadius * 0.96,
      uGravityShadowRadius * 1.06,
      distanceFromHole
    );
    float emissionMask = smoothstep(0.015, 0.24, max(color.r, max(color.g, color.b)));
    vec3 undistortedDesktop = gravityDesktopTexture(iChannel0, uv).rgb;
    float pixelDifference = length(color.rgb - undistortedDesktop);
    float physicalEffectMask = smoothstep(0.035, 0.16, pixelDifference);
    float lensEffectDistance = length(
      (uv - uGravityCenter) * vec2(aspect * 0.72, 1.25)
    );
    float radialEffectMask = 1.0 - smoothstep(
      uGravityShadowRadius * 3.10,
      uGravityShadowRadius * 3.50,
      lensEffectDistance
    );
    vec2 diskPoint = (uv - uGravityCenter) * vec2(aspect, 1.0);
    float diskLaneDistance = abs(diskPoint.y - diskPoint.x * tan(0.09));
    float diskLaneMask = 1.0 - smoothstep(
      uGravityShadowRadius * 0.24,
      uGravityShadowRadius * 0.52,
      diskLaneDistance
    );
    float warmDiskMask =
      smoothstep(0.015, 0.12, color.r - color.b) *
      smoothstep(0.08, 0.42, max(color.r, max(color.g, color.b))) *
      diskLaneMask;
    float standaloneAlpha = max(horizonMask, emissionMask) * windowEdgeMask;
    float capturedAlpha =
      max(
        horizonMask,
        max(physicalEffectMask * radialEffectMask, warmDiskMask)
      ) *
      windowEdgeMask *
      uGravityTransparentOverlay;
    float alpha = mix(standaloneAlpha, capturedAlpha, uCaptureReady);
    gravityDeskColor = vec4(color.rgb, alpha);
  }
`
