import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Category } from './category';
import { BudgetService } from '../../../../core/services/budget.service';
import { CategoryInterface } from '../../../../core/models/category.model';
import { provideFakeBackend, settle } from '../../../../../testing/fakes';

describe('Category', () => {
  let fixture: ComponentFixture<Category>;
  let component: Category;
  let service: BudgetService;
  let el: HTMLElement;
  let ahorro: CategoryInterface;

  const query = <T extends Element>(selector: string) => el.querySelector<T>(selector)!;
  const field = (label: string) => query<HTMLInputElement>(`[aria-label="${label}"]`);
  const button = (label: string) => query<HTMLButtonElement>(`button[aria-label="${label}"]`);

  function type(input: HTMLInputElement, value: string) {
    input.value = value;
    input.dispatchEvent(new Event('input'));
  }

  /** Los campos del componente no son señales: se marca la vista para que se vuelva a pintar. */
  async function render() {
    fixture.changeDetectorRef.markForCheck();
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(async () => {
    localStorage.clear();
    TestBed.configureTestingModule({ imports: [Category], providers: provideFakeBackend() });
    service = TestBed.inject(BudgetService);
    await settle();
    service.updateTotalAssigned(1_000_000);
    ahorro = service.categories().find(cat => cat.name === 'Ahorro')!;

    fixture = TestBed.createComponent(Category);
    component = fixture.componentInstance;
    el = fixture.nativeElement;
    fixture.componentRef.setInput('id', ahorro.id);
    fixture.componentRef.setInput('categoryName', ahorro.name);
    fixture.componentRef.setInput('iconName', ahorro.iconName);
    fixture.componentRef.setInput('percentage', ahorro.percentage);
    fixture.componentRef.setInput('assignedAmount', ahorro.assignedAmount);
    fixture.componentRef.setInput('isLocked', false);
    await render();
  });

  it('muestra nombre, porcentaje y monto con formato colombiano', () => {
    expect(query('.name').textContent).toContain('Ahorro');
    expect(query('.pct').textContent).toBe('20%');
    expect(query('.amount').textContent).toBe('$200.000');
  });

  it('al editar muestra los campos con los valores actuales', async () => {
    button('Editar Ahorro').click();
    await render();

    expect(field('Nombre de Ahorro')).toBeTruthy();
    expect(field('Porcentaje de Ahorro').value).toBe('20');
    expect(field('Monto asignado a Ahorro').value).toBe('200.000');
  });

  it('cambiar el porcentaje recalcula el monto', async () => {
    component.onEditChange();
    await render();

    type(field('Porcentaje de Ahorro'), '15');
    await render();

    expect(component.displayAssignedValue).toBe('150.000');
  });

  it('cambiar el monto recalcula el porcentaje (acepta puntos de miles)', async () => {
    component.onEditChange();
    await render();

    type(field('Monto asignado a Ahorro'), '125.000');

    expect(component.displayPercentageValue).toBe('12,5');
  });

  it('acepta coma decimal en el porcentaje', async () => {
    component.onEditChange();
    await render();

    type(field('Porcentaje de Ahorro'), '16,25');

    expect(component.editedCategory.percentage).toBe(16.25);
  });

  it('no deja pasar del porcentaje libre (lo propio + lo sin asignar)', async () => {
    await service.updateCategory(ahorro.id, { percentage: 15 }); // libre: 5%
    fixture.componentRef.setInput('percentage', 15);
    component.onEditChange();
    await render();

    type(field('Porcentaje de Ahorro'), '90');

    expect(component.editedCategory.percentage).toBe(20);
    expect(field('Porcentaje de Ahorro').value).toBe('20');
  });

  it('limpia letras y símbolos al escribir', async () => {
    component.onEditChange();
    await render();
    const input = field('Porcentaje de Ahorro');

    type(input, '1a2%');

    expect(input.value).toBe('12');
  });

  it('guardar emite la categoría editada con el nombre sin espacios', async () => {
    const edits: unknown[] = [];
    component.edit.subscribe(event => edits.push(event));
    component.onEditChange();
    await render();

    component.editedCategory.name = '  Ahorro casa  ';
    type(field('Porcentaje de Ahorro'), '18');
    button('Guardar cambios de Ahorro').click();

    expect(edits).toEqual([{
      id: ahorro.id,
      category: expect.objectContaining({ name: 'Ahorro casa', percentage: 18 }),
    }]);
    expect(component.editing).toBe(false);
  });

  it('un nombre vacío conserva el anterior', async () => {
    const edits: { category: CategoryInterface }[] = [];
    component.edit.subscribe(event => edits.push(event));
    component.onEditChange();
    component.editedCategory.name = '   ';

    component.onEditChange();

    expect(edits[0].category.name).toBe('Ahorro');
  });

  it('cancelar descarta los cambios', async () => {
    const edit = vi.fn();
    component.edit.subscribe(edit);
    component.onEditChange();
    await render();
    type(field('Porcentaje de Ahorro'), '5');

    button('Cancelar edición de Ahorro').click();
    await render();

    expect(edit).not.toHaveBeenCalled();
    expect(component.editing).toBe(false);
    expect(component.percentage).toBe(20);
  });

  it('Escape también cancela', async () => {
    component.onEditChange();
    await render();

    field('Porcentaje de Ahorro').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

    expect(component.editing).toBe(false);
  });

  it('la paleta de colores está cerrada hasta pedirla', async () => {
    component.onEditChange();
    await render();
    const toggle = query<HTMLButtonElement>('.color-toggle');

    expect(el.querySelector('.swatches')).toBeNull();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(toggle.textContent).toContain('Color: Automático');

    toggle.click();
    await render();

    expect(el.querySelectorAll('.swatches input[type=radio]')).toHaveLength(9);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
  });

  it('elegir un color lo incluye al guardar', async () => {
    const edits: { category: CategoryInterface }[] = [];
    component.edit.subscribe(event => edits.push(event));
    component.onEditChange();

    component.pickColor(7);
    expect(component.colorLabel()).toBe('Lavanda');
    component.onEditChange();

    expect(edits[0].category.color).toBe(7);
  });

  it('el candado emite el id y desactiva editar y eliminar', async () => {
    const lock = vi.fn();
    component.lock.subscribe(lock);

    button('Bloquear Ahorro').click();
    await render();

    expect(lock).toHaveBeenCalledWith(ahorro.id);
    expect(button('Editar Ahorro').disabled).toBe(true);
    expect(button('Eliminar Ahorro').disabled).toBe(true);
    expect(button('Desbloquear Ahorro').getAttribute('aria-pressed')).toBe('true');
  });

  it('eliminar emite el id', () => {
    const remove = vi.fn();
    component.remove.subscribe(remove);

    button('Eliminar Ahorro').click();

    expect(remove).toHaveBeenCalledWith(ahorro.id);
  });

  it('el botón ⋯ abre y cierra las acciones (móvil)', async () => {
    const toggle = button('Acciones de Ahorro');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');

    toggle.click();
    await render();

    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(query('.cell-actions').classList).toContain('open');
  });
});
