// Рука от первого лица: настоящие предплечье и перчатка модели спасателя (rescuer.glb),
// вырезанные из полной модели. Хват кулаком — из анимации «держит фонарь» (Idle_Torch_Loop).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';

const IS_FORE = /DEF-forearm\.?R$/;
const IS_HAND = /DEF-hand\.?R$/;
const IN_HAND = /DEF-(forearm|hand|f_|thumb).*R$/;

export class ViewArm {
  constructor(container) {
    this.container = container; // группа кисти в слое «поверх мира»
    this.ready = false;
    // поза предплечья в слое кисти (подбирается по кадрам)
    this.pose = { dir: [-0.433, 0.693, -0.578], roll: -0.3, offset: [0.074, -0.142, 0.132] };
    new GLTFLoader().load('./models/rescuer.glb', (gltf) => this.build(gltf), undefined, (e) => console.info('[ViewArm] модель не загружена', e?.message || e));
  }

  build(gltf) {
    const root = cloneSkinned(gltf.scene);
    let skinned = null;
    root.traverse((o) => { if (o.isSkinnedMesh && !skinned && o.geometry.attributes.position.count > 20000) skinned = o; });
    if (!skinned) return;
    // кулак: поза из анимации с фонарём
    const clip = gltf.animations.find((c) => c.name === 'Sword_Idle');
    if (clip) {
      const mixer = new THREE.AnimationMixer(root);
      mixer.clipAction(clip).play();
      mixer.update(clip.duration * 0.4);
    }
    root.updateMatrixWorld(true);
    const bones = skinned.skeleton.bones;
    const keep = new Set(bones.map((b, i) => (IN_HAND.test(b.name) ? i : -1)).filter((i) => i >= 0));
    const geo = skinned.geometry, si = geo.attributes.skinIndex, sw = geo.attributes.skinWeight, idx = geo.index;
    const dom = (v) => { let b = 0, bw = -1; for (let c = 0; c < 4; c++) { const w = sw.getComponent(v, c); if (w > bw) { bw = w; b = si.getComponent(v, c); } } return b; };
    const ok = new Uint8Array(geo.attributes.position.count);
    for (let v = 0; v < ok.length; v++) ok[v] = keep.has(dom(v)) ? 1 : 0;
    const tris = [];
    for (let i = 0; i < idx.count; i += 3) {
      const a = idx.getX(i), b = idx.getX(i + 1), c = idx.getX(i + 2);
      if (ok[a] && ok[b] && ok[c]) tris.push(a, b, c);
    }
    const g2 = geo.clone();
    g2.setIndex(tris);
    const mat = (Array.isArray(skinned.material) ? skinned.material[0] : skinned.material).clone();
    const mesh = new THREE.SkinnedMesh(g2, mat);
    mesh.frustumCulled = false;
    mesh.bind(skinned.skeleton, skinned.bindMatrix);
    this.fore = bones.find((b) => IS_FORE.test(b.name));
    this.hand = bones.find((b) => IS_HAND.test(b.name));
    const ws = this.fore.getWorldScale(new THREE.Vector3());
    this.wrap = new THREE.Group();
    this.wrap.scale.copy(ws);
    this.container.add(this.wrap);
    this.fore.removeFromParent();
    this.fore.position.set(0, 0, 0);
    this.wrap.add(this.fore);
    this.container.add(mesh);
    this.mesh = mesh;
    this.ready = true;
    this.apply();
  }

  apply() {
    if (!this.ready) return;
    const P = this.pose;
    this.wrap.position.set(...P.offset);
    // ось кости — её +Y; направляем вдоль dir и поворачиваем вокруг неё на roll
    const d = new THREE.Vector3(...P.dir).normalize();
    this.fore.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), P.roll));
  }

  /** Положение и поворот кисти в пространстве слоя кисти — туда кладётся предмет. */
  gripTransform(outPos, outQuat) {
    if (!this.ready) return false;
    this.container.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(this.container.matrixWorld).invert();
    const m = new THREE.Matrix4().multiplyMatrices(inv, this.hand.matrixWorld);
    m.decompose(outPos, outQuat, new THREE.Vector3());
    return true;
  }
}
