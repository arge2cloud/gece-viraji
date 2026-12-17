export * from '../node_modules/three/build/three.module.js';
import * as T from '../node_modules/three/build/three.module.js';
export class WebGLRenderer {
  constructor(o){ this.domElement=o.canvas; this.capabilities={getMaxAnisotropy:()=>8}; globalThis.__renders=0; }
  setPixelRatio(){} setSize(w,h){ this.domElement.width=w; this.domElement.height=h; }
  render(scene,cam){ globalThis.__renders++; scene.updateMatrixWorld(); }
}
