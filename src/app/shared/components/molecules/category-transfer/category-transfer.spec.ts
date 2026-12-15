import { ComponentFixture, TestBed } from '@angular/core/testing';
import { parsePlan, serializePlan } from '../../../../core/models/budget-plan';
import { BudgetService } from '../../../../core/services/budget.service';
import {
  fakeAuth,
  fakeRepo,
  fakeUser,
  provideFakeBackend,
  readGuestStorage,
  settle,
} from '../../../../../testing/fakes';
import { CategoryCard } from '../../organisms/category-card/category-card';

const plan = [
  { name: 'Arriendo', percentage: 45.5 },
  { name: 'Viajes', percentage: 54.5 },
];

describe('Importar y exportar categorías', () => {
  let fixture: ComponentFixture<CategoryCard>;
  let service: BudgetService;
  let dialog: HTMLDialogElement;
  const button = (selector: string) => dialog.querySelector<HTMLButtonElement>(selector)!;

  async function render() {
    await settle(1);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  async function attach(text: string, name = 'plan.json') {
    const input = dialog.querySelector<HTMLInputElement>('input[type=file]')!;
    const file = new File([text], name);
    Object.defineProperty(file, 'text', { value: async () => text });
    Object.defineProperty(input, 'files', { configurable: true, value: [file] });
    input.dispatchEvent(new Event('change'));
    await render();
  }

  beforeEach(async () => {
    localStorage.clear();
    TestBed.configureTestingModule({ imports: [CategoryCard], providers: provideFakeBackend() });
    service = TestBed.inject(BudgetService);
    await settle();
    fixture = TestBed.createComponent(CategoryCard);
    await render();
    dialog = fixture.nativeElement.querySelector('dialog');
    // jsdom no implementa la apertura y cierre nativos del diálogo.
    dialog.showModal = () => {
      dialog.open = true;
    };
    dialog.close = () => {
      dialog.open = false;
      dialog.dispatchEvent(new Event('close'));
    };
    fixture.nativeElement.querySelector('.transfer-btn').click();
    await render();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('copia el prompt con un ejemplo importable sin incluir el presupuesto actual', async () => {
    const writeText = vi.fn(async (_text: string) => {});
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    expect(dialog.open).toBe(true);
    button('.prompt button').click();
    await render();
    const [prompt] = writeText.mock.calls[0];
    expect(prompt).toContain('lo que ya sabes');
    expect(prompt).not.toContain('Gastos Hogar');
    expect(parsePlan(prompt.slice(prompt.indexOf('{'))).total).toBe(100);
    expect(button('.prompt button').textContent).toContain('Copiado');
  });

  it('permite adjuntar, confirmar y deshacer sin perder el balance ni los colores', async () => {
    service.updateTotalAssigned(2_000_000);
    await service.updateCategory(service.categories()[0].id, { color: 6, isLocked: true });
    const original = service.categories();
    await attach(serializePlan(plan));
    expect(dialog.querySelectorAll('.preview li')).toHaveLength(2);
    expect(dialog.querySelector('#replace-notice')?.textContent).toContain('reemplazarás');
    expect(service.categories()).toEqual(original);

    button('.btn-primary').click();
    await render();
    expect(dialog.open).toBe(false);
    expect(service.totalBalance()).toBe(2_000_000);
    expect(service.categories()[0]).toMatchObject({
      ...plan[0],
      assignedAmount: 910_000,
      isLocked: false,
    });
    expect(readGuestStorage().categories).toHaveLength(2);

    fixture.nativeElement.querySelector('.undo-btn').click();
    await render();
    expect(service.categories().map(({ id, ...cat }) => cat)).toEqual(
      original.map(({ id, ...cat }) => cat),
    );
  });

  it('descarta la vista previa anterior al adjuntar otro archivo inválido', async () => {
    const original = service.categories();
    await attach(serializePlan(plan));
    await attach('{"categories":[]}');
    expect(dialog.querySelector('.preview')).toBeNull();
    expect(dialog.querySelector('[role=alert]')?.textContent).toContain('categorías');
    expect(button('.btn-primary').disabled).toBe(true);
    expect(service.categories()).toBe(original);
  });

  it.each([
    ['invalido.txt', '{}', 'extensión'],
    ['vacio.json', '   ', 'vacío'],
    ['grande.json', 'x'.repeat(65537), '64 KB'],
  ])('rechaza %s antes de importar', async (name, text, message) => {
    await attach(text, name);
    expect(dialog.querySelector('[role=alert]')?.textContent).toContain(message);
    expect(button('.btn-primary').disabled).toBe(true);
  });

  it('valida el JSON pegado y descarta el plan al cerrar sin confirmar', async () => {
    const original = service.categories();
    button('.mode-btn').click();
    await render();
    const input = dialog.querySelector('textarea')!;
    input.value = serializePlan(plan);
    input.dispatchEvent(new Event('input'));
    await render();
    expect(button('.btn-primary').disabled).toBe(false);

    button('.close-btn').click();
    fixture.nativeElement.querySelector('.transfer-btn').click();
    await render();
    expect(button('.btn-primary').disabled).toBe(true);
    expect(service.categories()).toBe(original);
  });

  it('con sesión guarda una sola vez y usa los identificadores del servidor', async () => {
    fakeAuth().currentUser.set(fakeUser());
    await settle();
    const repo = fakeRepo();
    repo.createMany.mockClear();
    await attach(serializePlan(plan));
    button('.btn-primary').click();
    button('.btn-primary').click();
    await settle();
    expect(repo.createMany).toHaveBeenCalledTimes(1);
    expect(repo.rows).toHaveLength(2);
    expect(service.categories().map((cat) => cat.id)).toEqual(repo.rows.map((cat) => cat.id));
    expect(serializePlan(repo.rows)).toEqual(serializePlan(plan));
  });

  it('si falla la inserción mantiene el diálogo, avisa y conserva las categorías', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    fakeAuth().currentUser.set(fakeUser());
    await settle();
    const original = service.categories();
    fakeRepo().failNext('createMany');
    await attach(serializePlan(plan));
    button('.btn-primary').click();
    await settle();
    await render();

    expect(dialog.open).toBe(true);
    expect(dialog.querySelector('[role=alert]')?.textContent).toContain('No se pudo importar');
    expect(fakeRepo().deleteMany).not.toHaveBeenCalled();
    expect(service.categories()).toEqual(original);
    expect(fixture.nativeElement.querySelector('.undo-btn')).toBeNull();

    button('.btn-primary').click();
    await render();
    expect(dialog.open).toBe(false);
    expect(service.syncError()).toBeNull();
    expect(serializePlan(service.categories())).toEqual(serializePlan(plan));
  });

  it('no ofrece deshacer la importación después de editar el nuevo plan', async () => {
    await attach(serializePlan(plan));
    button('.btn-primary').click();
    await render();
    await service.updateCategory(service.categories()[0].id, { name: 'Vivienda' });
    await render();
    expect(fixture.nativeElement.querySelector('.undo-btn')).toBeNull();
  });
});
