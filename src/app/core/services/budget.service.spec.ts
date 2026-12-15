import { TestBed } from '@angular/core/testing';
import { BudgetService, MAX_USER_PRESETS } from './budget.service';
import {
  TEST_USER_ID,
  fakeAuth,
  fakeRepo,
  fakeUser,
  provideFakeBackend,
  readGuestStorage,
  readUserMeta,
  settle,
} from '../../../testing/fakes';
import { CategoryInterface } from '../models/category.model';

const DEFAULT_NAMES = ['Ahorro', 'Emergencia', 'Gastos Hogar', 'Transporte', 'Gustos propios'];

function names(service: BudgetService) {
  return service.categories().map(cat => cat.name);
}

function byName(service: BudgetService, name: string): CategoryInterface {
  const found = service.categories().find(cat => cat.name === name);
  if (!found) throw new Error(`No existe la categoría ${name}`);
  return found;
}

/** Crea el servicio con un invitado (sin sesión) y espera a que cargue. */
async function setupGuest() {
  TestBed.configureTestingModule({ providers: provideFakeBackend() });
  const service = TestBed.inject(BudgetService);
  await settle();
  return service;
}

/** Crea el servicio con una sesión iniciada y espera a que cargue desde el repositorio. */
async function setupUser(prepare?: (repo: ReturnType<typeof fakeRepo>) => void) {
  TestBed.configureTestingModule({ providers: provideFakeBackend() });
  const auth = fakeAuth();
  auth.currentUser.set(fakeUser());
  prepare?.(fakeRepo());
  const service = TestBed.inject(BudgetService);
  await settle();
  return { service, repo: fakeRepo(), auth };
}

describe('BudgetService', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('invitado (sin sesión)', () => {
    it('arranca con las categorías de ejemplo que suman 100%', async () => {
      const service = await setupGuest();

      expect(service.loading()).toBe(false);
      expect(names(service)).toEqual(DEFAULT_NAMES);
      expect(service.allocation().assignedPct).toBe(100);
      expect(service.allocation().state).toBe('complete');
    });

    it('no espera nada mientras AuthService aún no sabe si hay sesión', async () => {
      TestBed.configureTestingModule({ providers: provideFakeBackend() });
      fakeAuth().ready.set(false);
      const service = TestBed.inject(BudgetService);
      await settle();

      expect(service.loading()).toBe(true);
      expect(service.categories()).toEqual([]);

      fakeAuth().ready.set(true);
      await settle();
      expect(service.loading()).toBe(false);
    });

    it('abre siempre con un balance de 1.000.000', async () => {
      const service = await setupGuest();

      expect(service.totalBalance()).toBe(1_000_000);
    });

    it('guarda las categorías en localStorage, pero no el balance', async () => {
      const service = await setupGuest();

      service.updateTotalAssigned(2_000_000);
      await settle();

      const saved = readGuestStorage();
      expect(saved.totalBalance).toBeUndefined();
      expect(saved.categories.map((cat: CategoryInterface) => cat.name)).toEqual(DEFAULT_NAMES);
    });

    it('recupera las categorías al volver a abrir la app; el balance vuelve a 1.000.000', async () => {
      localStorage.setItem('getter:guest-budget', JSON.stringify({
        totalBalance: 500_000,
        categories: [{ id: 'a', name: 'Comida', percentage: 40, isLocked: false, assignedAmount: 0, iconName: 'food' }],
      }));

      const service = await setupGuest();

      expect(service.totalBalance()).toBe(1_000_000);
      expect(names(service)).toEqual(['Comida']);
      expect(byName(service, 'Comida').assignedAmount).toBe(400_000);
    });

    it('ignora un localStorage corrupto y vuelve a los valores de ejemplo', async () => {
      localStorage.setItem('getter:guest-budget', '{esto no es json');

      const service = await setupGuest();

      expect(names(service)).toEqual(DEFAULT_NAMES);
    });

    it('recalcula los montos al cambiar el balance', async () => {
      const service = await setupGuest();

      service.updateTotalAssigned(1_000_000);

      expect(byName(service, 'Ahorro').assignedAmount).toBe(200_000);
      expect(byName(service, 'Gustos propios').assignedAmount).toBe(300_000);
    });

    it('agrega una categoría con un id propio', async () => {
      const service = await setupGuest();

      await service.addCategory({ name: 'Mascotas', percentage: 0, isLocked: false, iconName: 'shopping-cart' });

      const added = byName(service, 'Mascotas');
      expect(typeof added.id).toBe('string');
      expect(fakeRepo().create).not.toHaveBeenCalled();
    });
  });

  describe('resumen del reparto', () => {
    it('marca "pending" cuando falta porcentaje por asignar', async () => {
      const service = await setupGuest();
      service.updateTotalAssigned(1_000_000);

      await service.updateCategory(byName(service, 'Ahorro').id, { percentage: 15 });

      const allocation = service.allocation();
      expect(allocation.state).toBe('pending');
      expect(allocation.availablePct).toBe(5);
      expect(allocation.availableAmount).toBeCloseTo(50_000);
      expect(service.totalPercentage()).toBe(5);
    });

    it('marca "over" cuando se pasa del 100%', async () => {
      const service = await setupGuest();

      await service.updateCategory(byName(service, 'Ahorro').id, { percentage: 30 });

      expect(service.allocation().state).toBe('over');
      expect(service.allocation().availablePct).toBe(-10);
    });

    it('con decimales, Asignado + Disponible suma exactamente el balance', async () => {
      const service = await setupGuest();
      service.updateTotalAssigned(3_500_000);
      await service.updateCategory(byName(service, 'Transporte').id, { percentage: 12.37 });

      const { assignedAmount, availableAmount, total } = service.allocation();
      expect(assignedAmount + availableAmount).toBeCloseTo(total);
    });

    it('"Todo asignado" no deja restos de redondeo en las cifras', async () => {
      const service = await setupGuest();
      service.updateTotalAssigned(1_000_000);
      // Ahorro 20% → 20,004%: suma 100,004%, que se redondea a "Todo asignado".
      await service.updateCategory(byName(service, 'Ahorro').id, { percentage: 20.004 });

      const allocation = service.allocation();
      expect(allocation.state).toBe('complete');
      expect(allocation.assignedPct).toBe(100);
      expect(allocation.assignedAmount).toBe(1_000_000);
      expect(allocation.availableAmount).toBe(0);
    });
  });

  describe('repartir', () => {
    it('reparte lo libre en partes iguales y no toca las bloqueadas', async () => {
      const service = await setupGuest();
      const ahorro = byName(service, 'Ahorro');
      await service.updateCategory(ahorro.id, { percentage: 10 }); // libre: 10%
      service.toggleLock(byName(service, 'Emergencia').id);

      await service.distributePercentage();

      expect(byName(service, 'Emergencia').percentage).toBe(10);
      expect(byName(service, 'Ahorro').percentage).toBeCloseTo(12.5);
      expect(byName(service, 'Gastos Hogar').percentage).toBeCloseTo(27.5);
      expect(service.allocation().state).toBe('complete');
    });

    it('quita el exceso cuando se pasa del 100%', async () => {
      const service = await setupGuest();
      await service.updateCategory(byName(service, 'Ahorro').id, { percentage: 25 }); // +5%

      await service.distributePercentage();

      expect(service.allocation().state).toBe('complete');
    });

    it('no hace nada si todas están bloqueadas', async () => {
      const service = await setupGuest();
      await service.updateCategory(byName(service, 'Ahorro').id, { percentage: 10 });
      for (const cat of service.categories()) service.toggleLock(cat.id);
      const before = service.categories();

      await service.distributePercentage();

      expect(service.categories()).toEqual(before);
    });
  });

  describe('colores', () => {
    it('asigna colores automáticos distintos a cada categoría', async () => {
      const service = await setupGuest();

      const colors = service.categories().map(cat => service.colorOf(cat.id));

      expect(new Set(colors).size).toBe(colors.length);
      expect(colors[0]).toBe('var(--series-1)');
    });

    it('respeta el color elegido y no lo repite en otra categoría', async () => {
      const service = await setupGuest();
      const [first, second] = service.categories();
      // La segunda tenía el color 2 automático; se lo damos a la primera.
      await service.updateCategory(first.id, { color: 2 });

      expect(service.colorOf(first.id)).toBe('var(--series-2)');
      expect(service.colorOf(second.id)).not.toBe('var(--series-2)');
    });

    it('borrar una categoría no repinta a las demás', async () => {
      const service = await setupGuest();
      const before = Object.fromEntries(service.categories().map(cat => [cat.id, service.colorOf(cat.id)]));

      service.removeLocally(service.categories()[0].id);

      for (const cat of service.categories()) {
        expect(service.colorOf(cat.id)).toBe(before[cat.id]);
      }
    });

    it('usa el gris "otras" cuando se acaba la paleta', async () => {
      const service = await setupGuest();
      for (let i = 0; i < 4; i++) {
        await service.addCategory({ name: `Extra ${i}`, percentage: 0, isLocked: false, iconName: 'shopping-cart' });
      }

      expect(service.colorOf(byName(service, 'Extra 3').id)).toBe('var(--series-other)');
    });
  });

  describe('borrar y deshacer', () => {
    it('restaura la categoría en su posición original', async () => {
      const service = await setupGuest();
      const target = service.categories()[2];

      service.removeLocally(target.id);
      expect(names(service)).not.toContain(target.name);

      service.restore(target, 2);
      expect(names(service)).toEqual(DEFAULT_NAMES);
    });
  });

  describe('usuario con sesión', () => {
    it('crea las categorías de ejemplo una sola vez la primera vez que entra', async () => {
      const { service, repo } = await setupUser();

      expect(repo.createMany).toHaveBeenCalledTimes(1);
      expect(repo.rows).toHaveLength(5);
      expect(names(service)).toEqual(DEFAULT_NAMES);
      expect(readUserMeta().seeded).toBe(true);
    });

    it('si borró todas, no vuelven a aparecer al recargar', async () => {
      localStorage.setItem(`getter:user-meta:${TEST_USER_ID}`, JSON.stringify({ order: [], colors: {}, seeded: true }));

      const { service, repo } = await setupUser();

      expect(repo.createMany).not.toHaveBeenCalled();
      expect(service.categories()).toEqual([]);
    });

    it('carga las filas del servidor y respeta el orden guardado', async () => {
      const { service } = await setupUser(repo => {
        repo.rows = [
          { id: crypto.randomUUID(), name: 'B', percentage: 50, isLocked: false, assignedAmount: 0, iconName: 'food' },
          { id: crypto.randomUUID(), name: 'A', percentage: 50, isLocked: false, assignedAmount: 0, iconName: 'food' },
        ];
        localStorage.setItem(`getter:user-meta:${TEST_USER_ID}`, JSON.stringify({
          order: [repo.rows[1].id, repo.rows[0].id],
          colors: { [repo.rows[0].id]: 7 },
          seeded: true,
        }));
      });

      expect(names(service)).toEqual(['A', 'B']);
      expect(byName(service, 'B').color).toBe(7);
    });

    it('nunca muestra las categorías del invitado a un usuario con sesión', async () => {
      TestBed.configureTestingModule({ providers: provideFakeBackend() });
      const service = TestBed.inject(BudgetService);
      await settle();
      expect(names(service)).toEqual(DEFAULT_NAMES); // invitado

      fakeAuth().currentUser.set(fakeUser());
      TestBed.tick();
      expect(service.loading()).toBe(true);
      expect(service.categories()).toEqual([]);

      await settle();
      expect(service.loading()).toBe(false);
    });

    it('al agregar usa el id que devuelve la base de datos', async () => {
      const { service, repo } = await setupUser();

      await service.addCategory({ name: 'Mascotas', percentage: 0, isLocked: false, iconName: 'shopping-cart' });

      const added = byName(service, 'Mascotas');
      expect(repo.rows.some(row => row.id === added.id)).toBe(true);
    });

    it('editar actualiza la fila existente en vez de crear otra', async () => {
      const { service, repo } = await setupUser();
      const ahorro = byName(service, 'Ahorro');

      await service.updateCategory(ahorro.id, { name: 'Ahorro largo plazo', percentage: 20 });

      expect(repo.update).toHaveBeenCalledWith({ name: 'Ahorro largo plazo', percentage: 20 }, ahorro.id);
      expect(repo.rows).toHaveLength(5);
    });

    it('el color se guarda solo en el navegador, no en el servidor', async () => {
      const { service, repo } = await setupUser();
      const ahorro = byName(service, 'Ahorro');

      await service.updateCategory(ahorro.id, { color: 4 });
      await settle();

      expect(repo.update).not.toHaveBeenCalled();
      expect(readUserMeta().colors[ahorro.id]).toBe(4);
    });

    it('si el servidor rechaza un cambio, avisa y recarga lo guardado', async () => {
      const { service, repo } = await setupUser();
      const ahorro = byName(service, 'Ahorro');
      repo.failNext('update');

      await service.updateCategory(ahorro.id, { percentage: 50 });
      await settle();

      expect(service.syncError()).toContain('No se pudo guardar el cambio');
      expect(byName(service, 'Ahorro').percentage).toBe(20);
    });

    it('el borrado en el servidor espera a commitDelete', async () => {
      const { service, repo } = await setupUser();
      const ahorro = byName(service, 'Ahorro');

      service.removeLocally(ahorro.id);
      expect(repo.deleteCat).not.toHaveBeenCalled();
      expect(readUserMeta().pendingDeletes).toEqual([ahorro.id]);

      await service.commitDelete(ahorro.id);
      expect(repo.deleteCat).toHaveBeenCalledWith(ahorro.id);
      expect(readUserMeta().pendingDeletes).toEqual([]);
    });

    it('deshacer un borrado limpia el pendiente', async () => {
      const { service } = await setupUser();
      const ahorro = byName(service, 'Ahorro');

      service.removeLocally(ahorro.id);
      service.restore(ahorro, 0);

      expect(readUserMeta().pendingDeletes).toEqual([]);
    });

    it('confirma al abrir los borrados que quedaron pendientes (recargó durante "Deshacer")', async () => {
      const id = crypto.randomUUID();
      const { service, repo } = await setupUser(repo => {
        repo.rows = [
          { id, name: 'Borrada', percentage: 10, isLocked: false, assignedAmount: 0, iconName: 'food' },
          { id: crypto.randomUUID(), name: 'Queda', percentage: 90, isLocked: false, assignedAmount: 0, iconName: 'food' },
        ];
        localStorage.setItem(`getter:user-meta:${TEST_USER_ID}`, JSON.stringify({
          order: [], colors: {}, seeded: true, pendingDeletes: [id],
        }));
      });

      expect(repo.deleteMany).toHaveBeenCalledWith([id]);
      expect(names(service)).toEqual(['Queda']);
    });

    it('muestra un error si no puede cargar', async () => {
      const { service } = await setupUser(repo => repo.failNext('getAllCats'));

      expect(service.syncError()).toContain('No se pudieron cargar');
    });
  });

  describe('reemplazar categorías (presets)', () => {
    const preset: CategoryInterface[] = [
      { id: 1, name: 'Necesidades', percentage: 50, isLocked: false, assignedAmount: 0, iconName: 'house' },
      { id: 2, name: 'Deseos', percentage: 30, isLocked: false, assignedAmount: 0, iconName: 'heart' },
      { id: 3, name: 'Ahorro', percentage: 20, isLocked: false, assignedAmount: 0, iconName: 'savings' },
    ];

    it('invitado: cambia la lista al instante', async () => {
      const service = await setupGuest();

      await service.replaceCategories(preset);

      expect(names(service)).toEqual(['Necesidades', 'Deseos', 'Ahorro']);
    });

    it('con sesión: crea las nuevas antes de borrar las anteriores', async () => {
      const { service, repo } = await setupUser();
      const oldIds = service.categories().map(cat => cat.id);

      await service.replaceCategories(preset);

      const createOrder = repo.createMany.mock.invocationCallOrder.at(-1)!;
      const deleteOrder = repo.deleteMany.mock.invocationCallOrder.at(-1)!;
      expect(createOrder).toBeLessThan(deleteOrder);
      expect(repo.deleteMany).toHaveBeenLastCalledWith(oldIds);
      expect(repo.rows.map(row => row.name)).toEqual(['Necesidades', 'Deseos', 'Ahorro']);
      expect(service.busy()).toBe(false);
    });

    it('con sesión: si falla al crear, no se pierde nada', async () => {
      const { service, repo } = await setupUser();
      repo.failNext('createMany');

      await service.replaceCategories(preset);
      await settle();

      expect(repo.deleteMany).not.toHaveBeenCalled();
      expect(names(service)).toEqual(DEFAULT_NAMES);
      expect(service.syncError()).toContain('No se pudo aplicar el preset');
    });
  });

  describe('presets', () => {
    it('incluye el preset público de ejemplo y detecta cuál está en uso', async () => {
      const service = await setupGuest();
      const [publicPreset] = service.userPresets();

      expect(service.isPublicPreset(publicPreset)).toBe(true);
      expect(service.matchesPreset(publicPreset)).toBe(true);

      await service.updateCategory(byName(service, 'Ahorro').id, { percentage: 21 });
      expect(service.matchesPreset(publicPreset)).toBe(false);
    });

    it('guarda un preset con nombre y propone el siguiente nombre libre', async () => {
      const service = await setupGuest();

      expect(service.nextPresetName()).toBe('Preset 1');
      await service.savePreset('  Mi quincena  ');
      await service.savePreset('');

      expect(service.savedPresets().map(preset => preset.preset_name)).toEqual(['Mi quincena', 'Preset 2']);
      expect(service.savedPresets()[0].categories.every(cat => cat.assignedAmount === 0)).toBe(true);
    });

    it(`no deja guardar más de ${MAX_USER_PRESETS}`, async () => {
      const service = await setupGuest();
      for (let i = 0; i < MAX_USER_PRESETS + 2; i++) await service.savePreset(`P${i}`);

      expect(service.savedPresets()).toHaveLength(MAX_USER_PRESETS);
      expect(service.canSavePreset()).toBe(false);
    });

    it('con sesión: si falla al guardar, lo quita y avisa', async () => {
      const { service, repo } = await setupUser();
      repo.failNext('createPreset');

      await service.savePreset('Falla');

      expect(service.savedPresets()).toEqual([]);
      expect(service.syncError()).toBe('No se pudo guardar el preset.');
    });

    it('con sesión: si falla al borrar, lo devuelve y avisa', async () => {
      const { service, repo } = await setupUser();
      await service.savePreset('Quincena');
      const [saved] = service.savedPresets();
      repo.failNext('deletePreset');

      await service.deletePreset(saved.preset_id);

      expect(service.savedPresets()).toEqual([saved]);
      expect(service.syncError()).toBe('No se pudo eliminar el preset.');
    });
  });
});
