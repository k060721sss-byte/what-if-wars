// 3D 운석 (three.js). 멀리(z -70)서 카메라 앞까지 실제 원근으로 날아옴. draw(ctx, k 0~1, t초)가 2D 화면 위에 얹음
import * as THREE from 'three';
const W = 1080, H = 1920, R = 1.25;
const cv = document.createElement('canvas'), gl = new THREE.WebGLRenderer({ canvas: cv, alpha: true, antialias: true, preserveDrawingBuffer: true });
gl.setSize(W, H, false); gl.setClearColor(0, 0); gl.outputColorSpace = THREE.LinearSRGBColorSpace;
const cam = new THREE.PerspectiveCamera(50, W / H, .1, 300), scene = new THREE.Scene(), body = new THREE.Group(); scene.add(body);
const NOISE = `
float h3(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float n3(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){return n3(p)*.55+n3(p*2.1)*.28+n3(p*4.3)*.17;}`;
const u = { t: { value: 0 }, dir: { value: new THREE.Vector3(0, 0, 1) }, grow: { value: 0 } };
// 바위: 울퉁불퉁한 덩어리에 패인 자국, 용암이 비치는 금, 만화처럼 끊어지는 명암
const ROCK = NOISE + `
vec3 bump(vec3 p){float r=1.+(fbm(p*1.5+3.)-.5)*.62; for(int i=0;i<7;i++){float a=float(i)*2.4;vec3 c=normalize(vec3(cos(a),sin(a*1.7),sin(a)));float d=distance(p,c),s=.28+.12*fract(a);r-=.16*smoothstep(s,s*.35,d);r+=.05*smoothstep(.09,.0,abs(d-s));}return p*r;}`;
const geo = new THREE.IcosahedronGeometry(1, 9);
const rock = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: u, vertexShader: ROCK + `varying vec3 vP,vW;void main(){vP=position;vec3 q=bump(normalize(position));vec4 w=modelMatrix*vec4(q,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}`,
  fragmentShader: NOISE + `varying vec3 vP,vW;uniform vec3 dir;uniform float t;void main(){vec3 N=normalize(cross(dFdx(vW),dFdy(vW)));float hot=max(dot(N,dir),0.),key=max(dot(N,normalize(vec3(-.5,.75,.6))),0.);
    float l=key*.75+.12;l=l>.62?1.:l>.36?.72:l>.18?.48:.3;vec3 c=vec3(.50,.34,.27)*l;
    float cr=abs(fbm(vP*1.7+9.)-.48);float g=smoothstep(.034,.012,cr);c=mix(c,vec3(.95,.30,.07),g);c=mix(c,vec3(1.,.86,.4),smoothstep(.014,.004,cr));
    c=mix(c,vec3(.86,.34,.12),smoothstep(.86,.9,hot)*.55);
    float rim=1.-max(dot(N,normalize(-vW)),0.);c=mix(c,vec3(1.,.5,.15),smoothstep(.72,.8,rim)*.8);gl_FragColor=vec4(c,1.);}` }));
const edge = new THREE.Mesh(geo, new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: ROCK + `void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(bump(normalize(position))*1.045,1.);}`, fragmentShader: `void main(){gl_FragColor=vec4(.14,.10,.10,1.);}` }));
const spin = new THREE.Group(); spin.add(rock, edge); body.add(spin);
// 불꽃: 바위를 감싸고 뒤(-z)로 길게 빠지는 껍질 여러 겹. 노이즈가 뒤로 흐르며 갈라짐
const shell = (r, L, col, cut, seed, order) => {
  const g = new THREE.CylinderGeometry(1, 1, 1, 96, 90, true); g.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { ...u, col: { value: new THREE.Color(...col) }, seed: { value: seed }, L: { value: L }, r: { value: r }, cut: { value: cut } }, side: THREE.DoubleSide, transparent: true, depthWrite: false,
    vertexShader: NOISE + `uniform float t,seed,L,r;varying float k;varying vec3 q;void main(){k=clamp(.5-position.z,0.,1.);float a=atan(position.y,position.x);float head=1.05;float z=head*r-k*(L+head*r);
      float w=z>0.?sqrt(max(0.,1.-pow(z/(head*r),2.))):pow(max(0.,1.+z/L),.75);q=vec3(cos(a)*1.6,sin(a)*1.6,k*7.*(L/9.)+t*6.5+seed);float n=fbm(q)-.5;w*=1.+n*(.25+1.1*k);
      gl_Position=projectionMatrix*modelViewMatrix*vec4(cos(a)*w*r,sin(a)*w*r,z,1.);}`,
    fragmentShader: NOISE + `uniform vec3 col;uniform float cut;varying float k;varying vec3 q;void main(){float n=fbm(q*vec3(1.5,1.5,1.));float a=n+cut-k*1.05;if(a<.42)discard;float e=smoothstep(.42,.47,a);gl_FragColor=vec4(mix(col*.72,col,e),.93);}` }));
  m.renderOrder = order; body.add(m); return m;
};
const outer = shell(1.62, 24, [.86, .25, .09], .72, 0, 1), mid = shell(1.42, 18, [1, .50, .13], .66, 11, 2), inn = shell(1.26, 12, [1, .80, .30], .58, 23, 3);
rock.material.transparent = edge.material.transparent = true; edge.renderOrder = 10; rock.renderOrder = 11;   // 불꽃이 바위 위로 비치지 않게
// 앞쪽 껍질은 바위가 보이게 반쯤 걷어냄
for (const m of [outer, mid, inn]) { m.material.fragmentShader = m.material.fragmentShader.replace('if(a<.42)discard;', 'float front=smoothstep(.0,.0,k);if(a<.42)discard;if(gl_FrontFacing&&k<.30&&a<1.5)discard;'); }
// 튀는 불씨와 돌 조각
const bits = []; for (let i = 0; i < 70; i++) { const m = new THREE.Mesh(new THREE.TetrahedronGeometry(i % 4 ? .07 : .15, 0), new THREE.MeshBasicMaterial({ color: i % 4 ? [0xffd257, 0xff8a2b, 0xff5a1f][i % 3] : 0x4a332a })); const f = (n) => { const x = Math.sin(i * 127.1 + n * 311.7) * 43758.5; return x - Math.floor(x); }; m.userData = { a: f(1) * 6.283, r: .9 + f(2) * 1.3, s: .5 + f(3) * .9, p: f(4) }; body.add(m); bits.push(m); }
const A = new THREE.Vector3(13, 33.2, -72), B = new THREE.Vector3(0, -1.12, -12), V = B.clone().sub(A).normalize(), at = new THREE.Vector3();
body.lookAt(V); body.scale.setScalar(R); u.dir.value.copy(V);
export const place = (k) => { at.lerpVectors(A, B, k); const p = at.clone().project(cam); return { x: (p.x + 1) / 2 * W, y: (1 - p.y) / 2 * H, r: R / -at.z / Math.tan(25 * Math.PI / 180) * H / 2 }; };
export const draw = (ctx, k, t, glow = 1) => {
  cam.updateMatrixWorld(); const p = place(k); body.position.copy(at); u.t.value = t; spin.rotation.set(t * 1.5, t * 1.05, t * .5);
  for (const m of bits) { const d = m.userData, q = (d.p + t * d.s) % 1, r = d.r * (1 + q * .8); m.position.set(Math.cos(d.a + q) * r, Math.sin(d.a + q) * r, 1 - q * 20); m.rotation.set(t * 7 + d.a, t * 5, 0); m.scale.setScalar(1 - q); }
  gl.render(scene, cam);
  const g = ctx.createRadialGradient(p.x, p.y, p.r * .6, p.x, p.y, p.r * 5 + 60); g.addColorStop(0, 'rgba(255,196,96,.8)'); g.addColorStop(.35, 'rgba(255,140,50,.35)'); g.addColorStop(1, 'rgba(255,110,30,0)'); ctx.fillStyle = g; ctx.globalAlpha *= glow; ctx.fillRect(0, 0, W, H); ctx.globalAlpha /= glow; ctx.drawImage(cv, 0, 0);
};
