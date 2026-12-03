// Расширение ZoneBuilder: размещение интерактивных сущностей, лестниц, якорей.
import * as THREE from 'three';
import { ZoneBuilder, CELL } from './ZoneBuilder.js';
import { DIRS } from './gridParse.js';
import { Pickup, DocItem, RecItem, Switch, Terminal, HideLocker, Throwable } from '../entities/Interactables.js';
import * as P from './props.js';

const proto = ZoneBuilder.prototype;

/** Позиция и поворот по ячейке и опциям {fx,fz,y,side,off,along,rot,pos}. */
proto.place = function (c, r, o = {}) {
  if (o.pos) return { pos: o.pos.clone(), rot: o.rot ?? 0 };
  const p = this.at(c, r, o.fx ?? 0.5, o.fz ?? 0.5, o.y ?? 0);
  let rot = o.rot ?? 0;
  if (o.side) {
    const d = DIRS[o.side];
    const off = CELL / 2 - (o.off ?? 0.3);
    p.x += d.dc * off;
    p.z += d.dr * off;
    if (o.along) {
      if (d.dc !== 0) p.z += o.along;
      else p.x += o.along;
    }
    if (o.rot == null) rot = ZoneBuilder.faceFrom(o.side);
  }
  return { pos: p, rot };
};

proto.pickup = function (item, c, r, o = {}) {
  const { pos, rot } = this.place(c, r, o);
  return this.entity(new Pickup(this.game, this, { item, pos, rot, ...o, pos2: undefined }));
};
proto.doc = function (doc, c, r, o = {}) {
  const { pos, rot } = this.place(c, r, o);
  return this.entity(new DocItem(this.game, this, { doc, pos, rot, ...o, pos2: undefined }));
};
proto.rec = function (rec, c, r, o = {}) {
  const { pos, rot } = this.place(c, r, o);
  return this.entity(new RecItem(this.game, this, { rec, pos, rot, ...o }));
};
proto.switchAt = function (c, r, o = {}) {
  const { pos, rot } = this.place(c, r, o);
  return this.entity(new Switch(this.game, this, { ...o, pos, rot }));
};
proto.terminal = function (c, r, o = {}) {
  const { pos, rot } = this.place(c, r, o);
  return this.entity(new Terminal(this.game, this, { ...o, pos, rot }));
};
proto.locker = function (c, r, o = {}) {
  const { pos, rot } = this.place(c, r, { off: 0.33, ...o });
  return this.entity(new HideLocker(this.game, this, { ...o, pos, rot }));
};
proto.throwable = function (kind, c, r, o = {}) {
  const { pos } = this.place(c, r, o);
  pos.y += o.y != null ? 0 : 0.06;
  return this.entity(new Throwable(this.game, this, { kind, pos }));
};

/** Вертикальная лестница у стены side; height — высота подъёма. */
proto.ladder = function (c, r, side, height, o = {}) {
  const { pos, rot } = this.place(c, r, { side, off: 0.12, ...o });
  this.draw(pos.x, pos.y, pos.z, rot, (b) => P.ladder(b, height + 1.0));
  const d = DIRS[side];
  // объём захвата лестницы, направление — к стене
  const w = 0.45;
  const min = [pos.x - w, pos.y - 0.1, pos.z - w], max = [pos.x + w, pos.y + height, pos.z + w];
  this.ladders.push({ min, max, dir: [d.dc, 0, d.dr] });
};

proto.anchor = function (name, pos) {
  this.anchors[name] = pos.clone ? pos.clone() : pos;
};

/** Объект, который HorrorDirector может незаметно переставить. */
proto.movable = function (mesh, altPos, altRot = 0) {
  this.movables.push({ mesh, a: { p: mesh.position.clone(), r: mesh.rotation.y }, b: { p: altPos.clone(), r: altRot }, state: 0 });
};

/** Простой отдельный меш (не сливается) — для движущихся частей. */
proto.dynMesh = function (geo, material, pos, rotY = 0) {
  const m = new THREE.Mesh(geo, material);
  m.position.copy(pos);
  m.rotation.y = rotY;
  m.castShadow = true;
  m.receiveShadow = true;
  this.group.add(m);
  this.disposables.push(geo);
  return m;
};

const origCtor = ZoneBuilder;
void origCtor;
