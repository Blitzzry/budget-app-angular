import { TestBed } from '@angular/core/testing';
import { CategoriesRepository } from './categories-repository.service';
import { SupabaseService } from './supabase.service';
import { CategoryRow } from '../models/category.model';

type Result = { data: unknown; error: unknown };

/**
 * Imita el query builder de supabase-js: cada método encadenable se registra
 * y al hacer `await` devuelve el resultado preparado.
 */
function fakeSupabase(result: Result) {
  const calls: { table: string; chain: [string, ...unknown[]][] }[] = [];
  const client = {
    from(table: string) {
      const entry = { table, chain: [] as [string, ...unknown[]][] };
      calls.push(entry);
      const builder: unknown = new Proxy({}, {
        get(_target, prop: string) {
          if (prop === 'then') {
            return (resolve: (value: Result) => unknown, reject: (reason: unknown) => unknown) =>
              Promise.resolve(result).then(resolve, reject);
          }
          return (...args: unknown[]) => {
            entry.chain.push([prop, ...args]);
            return builder;
          };
        },
      });
      return builder;
    },
  };
  return { client, calls };
}

const row: CategoryRow = {
  id: 'f2b1c7a4-0000-4000-8000-000000000001',
  user_id: 'u1',
  name: 'Ahorro',
  percentage: 20,
  assigned_amount: 0,
  locked: true,
  icon_name: 'savings',
  created_at: '2026-01-01T00:00:00Z',
};

function setup(result: Result) {
  const supabase = fakeSupabase(result);
  TestBed.configureTestingModule({
    providers: [{ provide: SupabaseService, useValue: { client: supabase.client } }],
  });
  return { repo: TestBed.inject(CategoriesRepository), calls: supabase.calls };
}

describe('CategoriesRepository', () => {
  it('getAllCats convierte las filas (snake_case) al modelo de la app', async () => {
    const { repo, calls } = setup({ data: [row], error: null });

    const cats = await repo.getAllCats();

    expect(calls[0].table).toBe('categories');
    expect(cats).toEqual([{
      id: row.id, name: 'Ahorro', percentage: 20, isLocked: true, assignedAmount: 0, iconName: 'savings',
    }]);
  });

  it('getAllCats devuelve [] si no hay datos', async () => {
    const { repo } = setup({ data: null, error: null });
    expect(await repo.getAllCats()).toEqual([]);
  });

  it('propaga el error de Supabase', async () => {
    const { repo } = setup({ data: null, error: new Error('permiso denegado') });
    await expect(repo.getAllCats()).rejects.toThrow('permiso denegado');
  });

  it('createMany inserta todo en una sola petición y no envía el color', async () => {
    const { repo, calls } = setup({ data: [row, { ...row, id: 'x', name: 'Otra' }], error: null });

    const created = await repo.createMany([
      { name: 'Ahorro', percentage: 20, isLocked: true, iconName: 'savings', color: 3 },
      { name: 'Otra', percentage: 10, isLocked: false, iconName: 'food' },
    ]);

    expect(calls).toHaveLength(1);
    const [method, payload] = calls[0].chain[0];
    expect(method).toBe('insert');
    expect(payload).toEqual([
      { name: 'Ahorro', percentage: 20, locked: true, icon_name: 'savings' },
      { name: 'Otra', percentage: 10, locked: false, icon_name: 'food' },
    ]);
    expect(created.map(cat => cat.name)).toEqual(['Ahorro', 'Otra']);
  });

  it('createMany con lista vacía no llama al servidor', async () => {
    const { repo, calls } = setup({ data: [], error: null });
    expect(await repo.createMany([])).toEqual([]);
    expect(calls).toHaveLength(0);
  });

  it('update solo envía los campos que cambiaron, en formato de la tabla', async () => {
    const { repo, calls } = setup({ data: row, error: null });

    await repo.update({ isLocked: true, percentage: 20 }, row.id);

    const chain = calls[0].chain;
    expect(chain[0]).toEqual(['update', { locked: true, percentage: 20 }]);
    expect(chain).toContainEqual(['eq', 'id', row.id]);
  });

  it('update falla si la fila ya no existe en el servidor', async () => {
    const { repo } = setup({ data: null, error: null });
    await expect(repo.update({ name: 'X' }, 'no-existe')).rejects.toThrow('no existe');
  });

  it('deleteMany borra en bloque con un filtro "in"', async () => {
    const { repo, calls } = setup({ data: null, error: null });

    await repo.deleteMany(['a', 'b']);

    expect(calls[0].chain).toContainEqual(['in', 'id', ['a', 'b']]);
  });

  it('deleteMany con lista vacía no llama al servidor', async () => {
    const { repo, calls } = setup({ data: null, error: null });
    await repo.deleteMany([]);
    expect(calls).toHaveLength(0);
  });

  it('deletePreset filtra por preset_id', async () => {
    const { repo, calls } = setup({ data: null, error: null });

    await repo.deletePreset('p1');

    expect(calls[0].table).toBe('preset_cats');
    expect(calls[0].chain).toContainEqual(['eq', 'preset_id', 'p1']);
  });
});
