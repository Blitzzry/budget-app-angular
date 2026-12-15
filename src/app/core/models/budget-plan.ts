import type { CategoryInterface } from './category.model';

export type PlanCategory = Pick<CategoryInterface, 'name' | 'percentage'>;

export const MAX_CATEGORIES = 14;
export const PLAN_FILENAME = 'presupuesto.json';

/** El archivo solo comparte el reparto, sin montos, identificadores ni datos de la cuenta. */
export function serializePlan(categories: readonly PlanCategory[]): string {
  const rows = categories.map(({ name, percentage }) => ({ name, percentage }));
  return JSON.stringify({ categories: rows }, null, 2);
}

export function parsePlan(text: string): { categories: PlanCategory[]; total: number } {
  let data: unknown;
  try {
    data = JSON.parse(text.trim());
  } catch {
    throw new Error('El archivo no contiene JSON válido. Revisa las comillas y las comas.');
  }

  if (
    !data ||
    typeof data !== 'object' ||
    !('categories' in data) ||
    !Array.isArray(data.categories)
  ) {
    throw new Error('El JSON debe incluir una lista llamada "categories".');
  }
  if (!data.categories.length || data.categories.length > MAX_CATEGORIES) {
    throw new Error(`El plan debe tener entre 1 y ${MAX_CATEGORIES} categorías.`);
  }

  const categories = data.categories.map((row, index): PlanCategory => {
    const name = row?.name;
    const percentage = row?.percentage;
    if (typeof name !== 'string' || !name.trim()) {
      throw new Error(`Falta el nombre (name) de la categoría ${index + 1}.`);
    }
    if (!Number.isFinite(percentage) || percentage < 0 || percentage > 100) {
      throw new Error(
        `El porcentaje (percentage) de la categoría ${index + 1} debe ser un número entre 0 y 100.`,
      );
    }
    return { name: name.trim(), percentage };
  });
  const total = categories.reduce((sum, row) => sum + row.percentage, 0);
  // Se pueden guardar repartos parciales. El tablero muestra dos decimales.
  if (Number(total.toFixed(2)) > 100) {
    throw new Error(
      'La suma de los porcentajes supera el 100 %. Ajusta el reparto y vuelve a adjuntarlo.',
    );
  }
  return { categories, total };
}
