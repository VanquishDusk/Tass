// Cel-shaded paint and ink outlines.
import * as T from '../../vendor/three.module.js';

const steps = new T.DataTexture(new Uint8Array([120, 190, 255, 255]), 4, 1, T.RedFormat);
steps.minFilter = steps.magFilter = T.NearestFilter; steps.needsUpdate = true;

export const toon = (o = {}) => new T.MeshToonMaterial({ gradientMap: steps, ...o });

// Vertex colours, with the parts marked aTint painted in the team colour.
export function gearMaterial() {
  const m = toon({ vertexColors: true, side: T.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <color_pars_vertex>', '#include <color_pars_vertex>\nattribute float aTint;')
      .replace('#include <color_vertex>', `vColor = vec4( color, 1.0 );
        #ifdef USE_INSTANCING_COLOR
          vColor.rgb = mix( color, instanceColor.rgb, aTint );
        #endif`);
  };
  m.customProgramCacheKey = () => 'gear';
  return m;
}

// The same mesh again, inflated and turned inside out: only its rim shows.
export function inkMaterial(ink = false) {
  return new T.ShaderMaterial({
    side: T.BackSide,
    uniforms: { uFog: { value: new T.Color() }, uNear: { value: 50 }, uFar: { value: 120 }, uWidth: { value: 1 } },
    defines: ink ? { TEAM: 1 } : {},
    vertexShader: `
      attribute vec3 aSoft;
      uniform float uWidth;
      varying float vDepth;
      #ifdef TEAM
      varying vec3 vTeam;
      #endif
      void main() {
        mat3 im = mat3( instanceMatrix );
        vec3 n = aSoft / vec3( dot( im[0], im[0] ), dot( im[1], im[1] ), dot( im[2], im[2] ) );
        n = normalize( im * n );
        vec4 w = instanceMatrix * vec4( position, 1.0 );
        vec4 v = viewMatrix * w;
        w.xyz += n * clamp( -v.z * 0.0016, 0.012, 0.06 ) * uWidth;
        v = viewMatrix * w;
        vDepth = -v.z;
        #ifdef TEAM
        vTeam = instanceColor;
        #endif
        gl_Position = projectionMatrix * v;
      }`,
    fragmentShader: `
      uniform vec3 uFog; uniform float uNear; uniform float uFar;
      varying float vDepth;
      #ifdef TEAM
      varying vec3 vTeam;
      #endif
      void main() {
        vec3 c = vec3( 0.012, 0.016, 0.05 );
        #ifdef TEAM
        c = vTeam * 0.16;
        #endif
        gl_FragColor = vec4( mix( c, uFog, smoothstep( uNear, uFar, vDepth ) ), 1.0 );
        #include <colorspace_fragment>
      }`,
  });
}
