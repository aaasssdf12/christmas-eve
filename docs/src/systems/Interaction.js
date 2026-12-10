import * as THREE from 'three';
import { makeGlowTexture } from '../utils.js';

export class InteractionManager {
  constructor(game) {
    this.game = game;
    this.raycaster = new THREE.Raycaster();
    this.raycaster.far = 6;
    this.screenCenter = new THREE.Vector2(0, 0);
    this.target = null;
    this.prompt = null;
    this.hit = null;
    this.roots = [];
    this.marker = this.createMarker();
    game.scene.add(this.marker);
    this.lastPromptSignature = '';
  }

  createMarker() {
    const texture = makeGlowTexture('rgba(255,224,168,0.9)', 'rgba(255,166,65,0)', 96);
    const material = new THREE.SpriteMaterial({
      map: texture,
      color: 0xffd18e,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: false,
      blending: THREE.AdditiveBlending,
    });
    const marker = new THREE.Sprite(material);
    marker.scale.setScalar(0.1);
    marker.renderOrder = 99;
    marker.visible = false;
    return marker;
  }

  refreshRoots() {
    this.roots = [...this.game.world.interactables].map((item) => item.object3D).filter(Boolean);
  }

  findInteractable(object) {
    let current = object;
    while (current) {
      if (current.userData?.interactable) return current.userData.interactable;
      current = current.parent;
    }
    return null;
  }

  update() {
    if (!this.game.playing || this.game.ui?.isModalOpen()) {
      this.clear();
      return;
    }
    this.refreshRoots();
    this.raycaster.setFromCamera(this.screenCenter, this.game.camera);
    const hits = this.raycaster.intersectObjects(this.roots, true);
    let found = null;
    let foundPrompt = null;
    let foundHit = null;
    for (const hit of hits) {
      const interactable = this.findInteractable(hit.object);
      if (!interactable || interactable.enabled === false) continue;
      const range = interactable.range ?? 3.4;
      if (hit.distance > range) continue;
      let prompt = null;
      try {
        prompt = interactable.getPrompt?.() ?? null;
      } catch (error) {
        prompt = null;
      }
      if (!prompt) continue;
      found = interactable;
      foundPrompt = prompt;
      foundHit = hit;
      break;
    }
    if (found) {
      this.target = found;
      this.prompt = foundPrompt;
      this.hit = foundHit;
      const interactive = true;
      this.game.ui.setCrosshairInteractive(interactive, true);
      this.game.ui.showPrompt(foundPrompt);
      if (foundPrompt.cook) {
        this.game.ui.showCookStatus(foundPrompt.cook);
      } else {
        this.game.ui.hideCookStatus();
      }
      if (foundHit) {
        this.marker.position.copy(foundHit.point).addScaledVector(foundHit.face?.normal || new THREE.Vector3(0, 0, 1), 0.015);
        const distance = this.game.camera.position.distanceTo(foundHit.point);
        this.marker.scale.setScalar(Math.max(0.045, Math.min(0.15, distance * 0.011)));
        this.marker.material.opacity = 0.6;
        this.marker.visible = true;
      }
    } else {
      this.clear();
    }
  }

  clear() {
    this.target = null;
    this.prompt = null;
    this.hit = null;
    this.game.ui?.setCrosshairInteractive(false);
    this.game.ui?.hidePrompt();
    this.marker.visible = false;
  }

  primary() {
    if (!this.target) return false;
    const target = this.target;
    target.primary?.();
    return true;
  }

  secondary() {
    if (!this.target || typeof this.target.secondary !== 'function') return false;
    const target = this.target;
    target.secondary();
    return true;
  }
}
