import { MAX_CATEGORIES, parsePlan, serializePlan } from './budget-plan';

describe('Plan de presupuesto en JSON', () => {
  it('exporta solo nombres y porcentajes y conserva el orden y los decimales al importar', () => {
    const categories = [
      { name: 'Educación', percentage: 33.333333333333336, id: 'privado', assignedAmount: 200 },
      { name: 'Viajes', percentage: 25.5, isLocked: true, color: 1 },
    ];
    const expected = [
      { name: 'Educación', percentage: 33.333333333333336 },
      { name: 'Viajes', percentage: 25.5 },
    ];
    const json = serializePlan(categories);
    expect(JSON.parse(json)).toEqual({ categories: expected });
    expect(parsePlan(json).categories).toEqual(expected);
  });

  it('limpia espacios e ignora montos, bloqueos e identificadores ajenos', () => {
    const row = { name: ' Casa ', percentage: 100, id: 1, assignedAmount: -2000, isLocked: true };
    expect(parsePlan(JSON.stringify({ categories: [row] })).categories).toEqual([
      { name: 'Casa', percentage: 100 },
    ]);
  });

  it.each([
    '{',
    'null',
    '[]',
    '{}',
    '{"categories":{}}',
    '{"categories":[]}',
    '{"categories":[null]}',
  ])('rechaza un archivo mal formado o sin categorías válidas (%s)', (json) =>
    expect(() => parsePlan(json)).toThrow(),
  );

  it.each(['30', '10%', -1, 100.1, null, false])('rechaza el porcentaje %j', (percentage) => {
    const json = JSON.stringify({ categories: [{ name: 'Hogar', percentage }] });
    expect(() => parsePlan(json)).toThrow(/porcentaje/);
  });

  it('rechaza nombres vacíos, demasiadas categorías y repartos superiores al 100 %', () => {
    const row = { name: 'Hogar', percentage: 50.01 };
    expect(() => parsePlan(serializePlan([{ ...row, name: ' ' }]))).toThrow(/nombre/);
    expect(() => parsePlan(serializePlan(Array(MAX_CATEGORIES + 1).fill(row)))).toThrow(
      /categorías/,
    );
    expect(() => parsePlan(serializePlan([row, { ...row, name: 'Ocio' }]))).toThrow(/suma/);
  });
});
