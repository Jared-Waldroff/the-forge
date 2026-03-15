import { TILE_SIZE } from '../constants';
import type { Character } from '../types';

/** Lerp speed: fraction per second toward target position */
const PET_FOLLOW_LERP = 3.0;
/** Pixel offset from parent (below and slightly right) */
const PET_OFFSET_X = 6;
const PET_OFFSET_Y = 10;
/** Pet sprite size */
export const PET_SIZE = 16;
/** Animation frame duration for idle bob */
const PET_ANIM_FRAME_SEC = 0.4;
/** Farewell animation duration before removal */
const FAREWELL_DURATION_SEC = 0.5;

export interface Pet {
  id: string;
  parentId: number;
  x: number;
  y: number;
  frame: number;
  frameTimer: number;
  /** If set, the pet is playing its farewell animation before removal */
  farewellTimer: number | null;
  /** Offset index for multiple pets per parent (0, 1, 2...) */
  offsetIndex: number;
}

export class PetManager {
  private pets: Map<string, Pet> = new Map();
  /** Count of pets per parent, used for offset stacking */
  private parentPetCount: Map<number, number> = new Map();

  /**
   * Add a pet near the parent character.
   */
  addPet(parentId: number, petId: string, parentChar: Character | undefined): void {
    if (this.pets.has(petId)) return;

    const count = this.parentPetCount.get(parentId) ?? 0;
    const x = parentChar ? parentChar.x + PET_OFFSET_X + count * 8 : 0;
    const y = parentChar ? parentChar.y + PET_OFFSET_Y : 0;

    const pet: Pet = {
      id: petId,
      parentId,
      x,
      y,
      frame: 0,
      frameTimer: 0,
      farewellTimer: null,
      offsetIndex: count,
    };

    this.pets.set(petId, pet);
    this.parentPetCount.set(parentId, count + 1);
  }

  /**
   * Begin the farewell animation for a pet. It will be removed after the animation completes.
   */
  removePet(petId: string): void {
    const pet = this.pets.get(petId);
    if (!pet) return;
    if (pet.farewellTimer !== null) return; // already farewell-ing
    pet.farewellTimer = FAREWELL_DURATION_SEC;
  }

  /**
   * Immediately remove a pet without farewell animation.
   */
  removePetImmediate(petId: string): void {
    const pet = this.pets.get(petId);
    if (!pet) return;
    const count = this.parentPetCount.get(pet.parentId) ?? 1;
    this.parentPetCount.set(pet.parentId, Math.max(0, count - 1));
    this.pets.delete(petId);
  }

  /**
   * Remove all pets belonging to a parent.
   */
  removeAllPetsForParent(parentId: number): void {
    const toRemove: string[] = [];
    for (const [id, pet] of this.pets) {
      if (pet.parentId === parentId) {
        toRemove.push(id);
      }
    }
    for (const id of toRemove) {
      this.pets.delete(id);
    }
    this.parentPetCount.delete(parentId);
  }

  /**
   * Update all pets. Called each frame.
   */
  update(dt: number, characters: Map<number, Character>): void {
    const toDelete: string[] = [];

    for (const pet of this.pets.values()) {
      // Farewell animation
      if (pet.farewellTimer !== null) {
        pet.farewellTimer -= dt;
        if (pet.farewellTimer <= 0) {
          toDelete.push(pet.id);
        }
        continue;
      }

      // Follow parent with lerp
      const parent = characters.get(pet.parentId);
      if (parent) {
        const targetX = parent.x + PET_OFFSET_X + pet.offsetIndex * 8;
        const targetY = parent.y + PET_OFFSET_Y;
        const lerpFactor = Math.min(1, PET_FOLLOW_LERP * dt);
        pet.x += (targetX - pet.x) * lerpFactor;
        pet.y += (targetY - pet.y) * lerpFactor;
      }

      // Idle animation (frame cycling)
      pet.frameTimer += dt;
      if (pet.frameTimer >= PET_ANIM_FRAME_SEC) {
        pet.frameTimer -= PET_ANIM_FRAME_SEC;
        pet.frame = (pet.frame + 1) % 2;
      }
    }

    // Clean up finished farewell pets
    for (const id of toDelete) {
      const pet = this.pets.get(id);
      if (pet) {
        const count = this.parentPetCount.get(pet.parentId) ?? 1;
        this.parentPetCount.set(pet.parentId, Math.max(0, count - 1));
      }
      this.pets.delete(id);
    }
  }

  /**
   * Get all active pets as an array.
   */
  getPets(): Pet[] {
    return Array.from(this.pets.values());
  }

  /**
   * Get pets for a specific parent.
   */
  getPetsForParent(parentId: number): Pet[] {
    const result: Pet[] = [];
    for (const pet of this.pets.values()) {
      if (pet.parentId === parentId) {
        result.push(pet);
      }
    }
    return result;
  }

  /**
   * Check if a pet exists.
   */
  hasPet(petId: string): boolean {
    return this.pets.has(petId);
  }
}
