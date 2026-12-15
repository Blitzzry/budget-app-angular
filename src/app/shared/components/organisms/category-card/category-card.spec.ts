import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CategoryCard } from './category-card';
import { BudgetService } from '../../../../core/services/budget.service';
import { fakeAuth, provideFakeBackend, settle } from '../../../../../testing/fakes';

describe('CategoryCard', () => {
  let fixture: ComponentFixture<CategoryCard>;
  let component: CategoryCard;
  let service: BudgetService;
  let el: HTMLElement;

  async function render() {
    fixture.changeDetectorRef.markForCheck();
    fixture.detectChanges();
    await fixture.whenStable();
  }

  const rowNames = () => [...el.querySelectorAll('app-category .name')].map(node => node.textContent!.trim());

  async function create() {
    fixture = TestBed.createComponent(CategoryCard);
    component = fixture.componentInstance;
    el = fixture.nativeElement;
    await render();
  }

  beforeEach(async () => {
    localStorage.clear();
    TestBed.configureTestingModule({ imports: [CategoryCard], providers: provideFakeBackend() });
    service = TestBed.inject(BudgetService);
    await settle();
  });

  afterEach(() => vi.useRealTimers());

  it('lista una fila por categoría con su contador', async () => {
    await create();

    expect(rowNames()).toEqual(['Ahorro', 'Emergencia', 'Gastos Hogar', 'Transporte', 'Gustos propios']);
    expect(el.querySelector('.count')!.textContent!.trim()).toBe('5');
    expect(el.querySelector('[role=table]')!.getAttribute('aria-busy')).toBe('false');
  });

  it('muestra "Cargando…" mientras no se sabe de quién son los datos', async () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ imports: [CategoryCard], providers: provideFakeBackend() });
    fakeAuth().ready.set(false);
    service = TestBed.inject(BudgetService);
    await create();

    expect(el.querySelector('.empty')!.textContent).toContain('Cargando tus categorías');
    expect(el.querySelector('[role=table]')!.getAttribute('aria-busy')).toBe('true');
  });

  it('muestra un mensaje cuando no hay categorías', async () => {
    await service.replaceCategories([]);
    await create();

    expect(el.querySelector('.empty')!.textContent).toContain('Aún no tienes categorías');
  });

  it('muestra el error de sincronización y se puede cerrar', async () => {
    service.syncError.set('No se pudo guardar el cambio.');
    await create();

    const alert = el.querySelector('.sync-error')!;
    expect(alert.getAttribute('role')).toBe('alert');
    alert.querySelector<HTMLButtonElement>('.toast-close')!.click();

    expect(service.syncError()).toBeNull();
  });

  it('editar pasa nombre, porcentaje y color al servicio', async () => {
    await create();
    const update = vi.spyOn(service, 'updateCategory');
    const [ahorro] = service.categories();

    component.editCategory({ id: ahorro.id, category: { ...ahorro, name: 'Ahorro 2', percentage: 18, color: 3 } });

    expect(update).toHaveBeenCalledWith(ahorro.id, { name: 'Ahorro 2', percentage: 18, color: 3 });
  });

  it('borrar quita la fila al instante y ofrece "Deshacer"', async () => {
    await create();
    const [ahorro] = service.categories();

    component.removeCategory(ahorro.id);
    await render();

    expect(rowNames()).not.toContain('Ahorro');
    expect(el.querySelector('.toast-text')!.textContent).toContain('Eliminaste Ahorro');
  });

  it('"Deshacer" devuelve la fila a su lugar sin borrar en el servidor', async () => {
    await create();
    const commit = vi.spyOn(service, 'commitDelete');
    const [ahorro] = service.categories();
    component.removeCategory(ahorro.id);
    await render();

    el.querySelector<HTMLButtonElement>('.undo-btn')!.click();
    await render();

    expect(rowNames()[0]).toBe('Ahorro');
    expect(commit).not.toHaveBeenCalled();
    expect(el.querySelector('.toast')).toBeNull();
  });

  it('confirma el borrado a los 5 s', async () => {
    await create();
    const commit = vi.spyOn(service, 'commitDelete');
    const [ahorro] = service.categories();
    vi.useFakeTimers();

    component.removeCategory(ahorro.id);
    vi.advanceTimersByTime(4999);
    expect(commit).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(commit).toHaveBeenCalledWith(ahorro.id);
    expect(component.pendingDelete()).toBeNull();
  });

  it('pasar el puntero por el aviso pausa la cuenta atrás', async () => {
    await create();
    const commit = vi.spyOn(service, 'commitDelete');
    vi.useFakeTimers();

    component.removeCategory(service.categories()[0].id);
    component.pauseUndo();
    vi.advanceTimersByTime(10_000);
    expect(commit).not.toHaveBeenCalled();

    component.resumeUndo();
    vi.advanceTimersByTime(5000);
    expect(commit).toHaveBeenCalledTimes(1);
  });

  it('borrar otra mientras hay un "Deshacer" abierto confirma el primero', async () => {
    await create();
    const commit = vi.spyOn(service, 'commitDelete');
    const [first, second] = service.categories();

    component.removeCategory(first.id);
    component.removeCategory(second.id);

    expect(commit).toHaveBeenCalledWith(first.id);
    expect(component.pendingDelete()?.category.id).toBe(second.id);
  });

  it('al destruirse confirma el borrado pendiente', async () => {
    await create();
    const commit = vi.spyOn(service, 'commitDelete');
    const [ahorro] = service.categories();
    component.removeCategory(ahorro.id);

    fixture.destroy();

    expect(commit).toHaveBeenCalledWith(ahorro.id);
  });

  it('el candado se delega al servicio', async () => {
    await create();
    const [ahorro] = service.categories();

    component.lockCategory(ahorro.id);

    expect(service.categories()[0].isLocked).toBe(true);
  });
});
