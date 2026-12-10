import * as THREE from 'three';
import { makeSoftCircleTexture } from '../utils.js';

function makeParticleTexture() {
  return makeSoftCircleTexture('255,255,255', 64);
}

export class SnowballSystem {
  constructor(game) {
    this.game = game;
    this.scene = game.scene;
    this.width = 0.32;
    this.projectiles = [];
    this.time = 0;
    this.maxParticles = 560;
    this.particles = [];
    this.particleCursor = 0;

    const geometry = new THREE.BufferGeometry();
    const positions = new Float32Array(this.maxParticles * 3);
    for (let i = 0; i < this.maxParticles; i += 1) positions[i * 3 + 1] = -999;
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const texture = makeParticleTexture();
    texture.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.PointsMaterial({
      map: texture,
      color: 0xe8f4f8,
      size: 0.2,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(geometry, material);
    this.points.frustumCulled = false;
    this.scene.add(this.points);
    this.positions = positions;
    for (let i = 0; i < this.maxParticles; i += 1) {
      this.particles.push({ x: 0, y: -999, z: 0, vx: 0, vy: 0, vz: 0, life: 0 });
    }

    // 落地时的一圈雪雾
    this.rings = [];
    this.ringTexture = makeSoftCircleTexture('255,255,255', 96);
  }

  getItemStack() {
    const stack = this.game.inventory.getSelectedStack();
    return stack && stack.id === 'snowball' ? stack : null;
  }

  throwSelected() {
    const stack = this.getItemStack();
    if (!stack) return false;
    const camera = this.game.camera;
    const forward = new THREE.Vector3();
    camera.getWorldDirection(forward);
    const origin = camera.position.clone().addScaledVector(forward, 0.46);
    origin.y -= 0.06;
    const velocity = forward.clone().multiplyScalar(16.5);
    velocity.y += 1.35;
    this.spawnProjectile(origin, velocity);
    this.game.inventory.removeAt(this.game.inventory.selectedIndex, 1);
    this.game.player.playAction('throw', 0.7);
    this.game.audio.playSoftClick(0.014);
    this.game.ui.showToast('雪球飞出去了。', 1300);
    return true;
  }

  spawnProjectile(origin, velocity) {
    const group = new THREE.Group();
    group.position.copy(origin);
    const ball = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.145, 2),
      new THREE.MeshStandardMaterial({ color: 0xebf5f8, roughness: 0.98 }),
    );
    ball.castShadow = true;
    group.add(ball);
    this.scene.add(group);
    this.projectiles.push({
      group,
      velocity,
      position: origin.clone(),
      previous: origin.clone(),
      life: 0,
      radius: 0.145,
    });
    while (this.projectiles.length > 8) {
      const old = this.projectiles.shift();
      this.scene.remove(old.group);
      old.group.traverse((child) => { if (child.isMesh) child.geometry?.dispose?.(); });
    }
  }

  emitBurst(position) {
    const count = 44;
    for (let i = 0; i < count; i += 1) {
      const particle = this.particles[this.particleCursor];
      this.particleCursor = (this.particleCursor + 1) % this.maxParticles;
      const angle = Math.random() * Math.PI * 2;
      const speed = 0.8 + Math.random() * 2.8;
      particle.x = position.x;
      particle.y = position.y + 0.03;
      particle.z = position.z;
      particle.vx = Math.cos(angle) * speed * (0.35 + Math.random() * 0.65);
      particle.vz = Math.sin(angle) * speed * (0.35 + Math.random() * 0.65);
      particle.vy = 0.8 + Math.random() * 2.2;
      particle.life = 0.45 + Math.random() * 0.6;
    }
    this.syncParticles();
    this.spawnRing(position);
    this.game.audio.playSnowballImpact();
  }

  spawnRing(position) {
    const material = new THREE.SpriteMaterial({
      map: this.ringTexture,
      color: 0xd7ebf1,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const sprite = new THREE.Sprite(material);
    sprite.position.copy(position);
    sprite.position.y += 0.03;
    sprite.scale.setScalar(0.4);
    sprite.renderOrder = 3;
    this.scene.add(sprite);
    this.rings.push({ sprite, life: 0.7, maxLife: 0.7 });
  }

  syncParticles() {
    for (let i = 0; i < this.maxParticles; i += 1) {
      const particle = this.particles[i];
      this.positions[i * 3] = particle.x;
      this.positions[i * 3 + 1] = particle.y;
      this.positions[i * 3 + 2] = particle.z;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
  }

  collide(position) {
    const ground = this.game.world.getBaseGroundHeight(position.x, position.z);
    if (position.y <= ground + 0.055) return true;
    for (const collider of this.game.world.colliders) {
      if (collider.enabled === false) continue;
      if (collider.type === 'box') {
        if (
          position.x > collider.minX - 0.1 && position.x < collider.maxX + 0.1
          && position.z > collider.minZ - 0.1 && position.z < collider.maxZ + 0.1
          && position.y > collider.minY - 0.1 && position.y < collider.maxY + 0.1
        ) return true;
      } else if (collider.type === 'circle') {
        if (
          position.y > (collider.minY ?? 0) - 0.1 && position.y < collider.maxY + 0.1
          && Math.hypot(position.x - collider.x, position.z - collider.z) < collider.radius + 0.1
        ) return true;
      }
    }
    return false;
  }

  update(dt) {
    this.time += dt;
    for (let p = this.projectiles.length - 1; p >= 0; p -= 1) {
      const projectile = this.projectiles[p];
      projectile.previous.copy(projectile.position);
      projectile.velocity.y -= 15.5 * dt;
      projectile.position.addScaledVector(projectile.velocity, dt);
      projectile.life += dt;
      projectile.group.position.copy(projectile.position);
      projectile.group.rotation.x += dt * 5;
      projectile.group.rotation.z += dt * 3;
      const hit = this.collide(projectile.position);
      const tooFar = projectile.life > 7 || projectile.position.distanceTo(this.game.player.position) > 120;
      if (hit || tooFar) {
        if (hit) this.emitBurst(projectile.position);
        this.scene.remove(projectile.group);
        projectile.group.traverse((child) => { if (child.isMesh) child.geometry?.dispose?.(); });
        this.projectiles.splice(p, 1);
      }
    }

    let dirty = false;
    for (const particle of this.particles) {
      if (particle.life <= 0) continue;
      particle.life -= dt;
      if (particle.life <= 0) {
        particle.y = -999;
        dirty = true;
        continue;
      }
      particle.vy -= 7.2 * dt;
      particle.x += particle.vx * dt;
      particle.z += particle.vz * dt;
      particle.y += particle.vy * dt;
      const particleGround = this.game.world.getBaseGroundHeight(particle.x, particle.z);
      if (particle.y < particleGround + 0.02) {
        particle.y = particleGround + 0.02;
        particle.vy *= -0.25;
        particle.vx *= 0.72;
        particle.vz *= 0.72;
      }
      dirty = true;
    }
    if (dirty) this.syncParticles();

    for (let i = this.rings.length - 1; i >= 0; i -= 1) {
      const ring = this.rings[i];
      ring.life -= dt;
      const t = 1 - Math.max(0, ring.life) / ring.maxLife;
      ring.sprite.scale.setScalar(0.5 + t * 2.8);
      ring.sprite.material.opacity = (1 - t) * 0.75;
      if (ring.life <= 0) {
        this.scene.remove(ring.sprite);
        ring.sprite.material.dispose();
        this.rings.splice(i, 1);
      }
    }
  }

  reset() {
    for (const projectile of this.projectiles) {
      this.scene.remove(projectile.group);
    }
    this.projectiles = [];
    for (const particle of this.particles) particle.life = 0;
    this.syncParticles();
    for (const ring of this.rings) {
      this.scene.remove(ring.sprite);
      ring.sprite.material.dispose();
    }
    this.rings = [];
  }
}
