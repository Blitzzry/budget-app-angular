/**
 * Dobles de prueba compartidos por los specs.
 *
 * Ningún test habla con Supabase: AuthService y CategoriesRepository se
 * reemplazan por versiones en memoria con espías de Vitest. Así las pruebas
 * son rápidas, deterministas y no tocan la base de datos real.
 */
import { Provider, computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { User } from '@supabase/supabase-js';
import { vi } from 'vitest';
import { AuthService } from '../app/core/services/auth.service';
import { CategoriesRepository } from '../app/core/services/categories-repository.service';
import { SupabaseService } from '../app/core/services/supabase.service';
import { CategoryInterface, presetCategoryInterface } from '../app/core/models/category.model';

export const TEST_USER_ID = '11111111-1111-4111-8111-111111111111';

export function fakeUser(id = TEST_USER_ID, name = 'QA'): User {
  return {
    id,
    email: 'qa@example.test',
    user_metadata: { name },
    app_metadata: {},
    aud: 'authenticated',
    created_at: new Date(0).toISOString(),
  } as User;
}

/** AuthService sin red: la sesión se controla a mano desde el test. */
export class FakeAuthService {
  readonly currentUser = signal<User | null>(null);
  readonly userIsLoggedIn = computed(() => this.currentUser() !== null);
  readonly ready = signal(true);
  readonly signIn = vi.fn(async (_email: string, _password: string) => this.currentUser());
  readonly signUp = vi.fn(async (_name: string, _email: string, _password: string) => this.currentUser());
  readonly signOut = vi.fn(async () => this.currentUser.set(null));
}

type Draft = Omit<CategoryInterface, 'id' | 'assignedAmount'>;

/**
 * Repositorio en memoria que imita a Supabase: genera ids UUID, guarda filas
 * y presets, y permite forzar un fallo con `failNext(...)`.
 */
export class FakeCategoriesRepository {
  rows: CategoryInterface[] = [];
  presets: presetCategoryInterface[] = [];
  private failing = new Set<string>();

  /** La próxima llamada al método indicado lanza un error (como un 500 del servidor). */
  failNext(method: 'getAllCats' | 'getAllPresets' | 'create' | 'createMany' | 'update' | 'deleteCat' | 'deleteMany' | 'createPreset' | 'deletePreset') {
    this.failing.add(method);
  }

  private check(method: string) {
    if (this.failing.delete(method)) throw new Error(`fallo simulado en ${method}`);
  }

  readonly getAllCats = vi.fn(async () => {
    this.check('getAllCats');
    return this.rows.map(row => ({ ...row }));
  });

  readonly getAllPresets = vi.fn(async () => {
    this.check('getAllPresets');
    return this.presets.map(preset => ({ ...preset }));
  });

  readonly createMany = vi.fn(async (drafts: Draft[]) => {
    this.check('createMany');
    const created = drafts.map(draft => ({
      id: crypto.randomUUID(),
      name: draft.name,
      percentage: draft.percentage,
      isLocked: draft.isLocked,
      iconName: draft.iconName,
      assignedAmount: 0,
    }));
    this.rows.push(...created);
    return created.map(row => ({ ...row }));
  });

  readonly create = vi.fn(async (draft: Draft) => {
    this.check('create');
    const [created] = await this.createMany([draft]);
    return created;
  });

  readonly update = vi.fn(async (changes: Partial<CategoryInterface>, id: string) => {
    this.check('update');
    const row = this.rows.find(item => item.id === id);
    if (!row) throw new Error(`La categoría ${id} no existe en el servidor`);
    const { color, ...remote } = changes;
    Object.assign(row, remote);
    return { ...row };
  });

  readonly deleteCat = vi.fn(async (id: string) => {
    this.check('deleteCat');
    this.rows = this.rows.filter(row => row.id !== id);
  });

  readonly deleteMany = vi.fn(async (ids: string[]) => {
    this.check('deleteMany');
    this.rows = this.rows.filter(row => !ids.includes(String(row.id)));
  });

  readonly createPreset = vi.fn(async (presetId: string, name: string, categories: CategoryInterface[]) => {
    this.check('createPreset');
    const preset = { preset_id: presetId, preset_name: name, categories };
    this.presets.push(preset);
    return [preset];
  });

  readonly deletePreset = vi.fn(async (presetId: string) => {
    this.check('deletePreset');
    this.presets = this.presets.filter(preset => preset.preset_id !== presetId);
  });
}

/** Proveedores para cualquier TestBed: sin Supabase real y con sesión controlable. */
export function provideFakeBackend(): Provider[] {
  return [
    { provide: AuthService, useClass: FakeAuthService },
    { provide: CategoriesRepository, useClass: FakeCategoriesRepository },
    { provide: SupabaseService, useValue: { client: {} } },
  ];
}

export function fakeAuth(): FakeAuthService {
  return TestBed.inject(AuthService) as unknown as FakeAuthService;
}

export function fakeRepo(): FakeCategoriesRepository {
  return TestBed.inject(CategoriesRepository) as unknown as FakeCategoriesRepository;
}

/**
 * Deja que la app "respire": corre los effects pendientes y resuelve las
 * promesas encadenadas (cargas desde el repositorio, guardados, etc.).
 */
export async function settle(rounds = 3) {
  for (let i = 0; i < rounds; i++) {
    TestBed.tick();
    await new Promise(resolve => setTimeout(resolve, 0));
  }
  TestBed.tick();
}

/** Estado del invitado tal como lo guarda BudgetService en localStorage. */
export function readGuestStorage() {
  return JSON.parse(localStorage.getItem('getter:guest-budget') ?? 'null');
}

export function readUserMeta(userId = TEST_USER_ID) {
  return JSON.parse(localStorage.getItem(`getter:user-meta:${userId}`) ?? 'null');
}
