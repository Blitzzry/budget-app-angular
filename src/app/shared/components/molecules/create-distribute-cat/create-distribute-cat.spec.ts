import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CreateDistributeCat } from './create-distribute-cat';
import { MAX_CATEGORIES } from '../../../../core/models/budget-plan';
import { BudgetService } from '../../../../core/services/budget.service';
import { provideFakeBackend, settle } from '../../../../../testing/fakes';

describe('CreateDistributeCat', () => {
  let fixture: ComponentFixture<CreateDistributeCat>;
  let component: CreateDistributeCat;
  let service: BudgetService;
  let el: HTMLElement;

  async function render() {
    fixture.detectChanges();
    await fixture.whenStable();
  }

  const errorText = () => el.querySelector('#new-category-error')!.textContent!.trim();

  beforeEach(async () => {
    localStorage.clear();
    TestBed.configureTestingModule({ imports: [CreateDistributeCat], providers: provideFakeBackend() });
    service = TestBed.inject(BudgetService);
    await settle();
    // Deja 10% libre para poder agregar.
    const ahorro = service.categories().find(cat => cat.name === 'Ahorro')!;
    await service.updateCategory(ahorro.id, { percentage: 10 });

    fixture = TestBed.createComponent(CreateDistributeCat);
    component = fixture.componentInstance;
    el = fixture.nativeElement;
    await render();
  });

  it('muestra cuánto porcentaje queda libre', () => {
    expect(el.querySelector('.new-free')!.textContent).toContain('Libre: 10%');
  });

  it('pide un nombre', async () => {
    component.percentage = 5;
    await component.addCategory();
    await render();

    expect(errorText()).toBe('Escribe un nombre para la categoría.');
    expect(el.querySelector('#new-category-name')!.getAttribute('aria-invalid')).toBe('true');
  });

  it('no acepta porcentajes negativos', async () => {
    component.name = 'Mascotas';
    component.percentage = -1;
    await component.addCategory();

    expect(component.error()).toBe('El porcentaje no puede ser negativo.');
  });

  it('no deja pasar de lo libre', async () => {
    component.name = 'Mascotas';
    component.percentage = 15;
    await component.addCategory();

    expect(component.error()).toBe('Solo queda 10% disponible.');
    expect(service.categories()).toHaveLength(5);
  });

  it('agrega la categoría y limpia el formulario', async () => {
    component.name = '  Mascotas ';
    component.percentage = 10;
    await component.addCategory();
    await render();

    const added = service.categories().at(-1)!;
    expect(added.name).toBe('Mascotas');
    expect(added.percentage).toBe(10);
    expect(component.name).toBe('');
    expect(component.percentage).toBeNull();
    expect(component.error()).toBeNull();
  });

  it('ignora un segundo envío mientras guarda (evita duplicados)', async () => {
    const add = vi.spyOn(service, 'addCategory');
    component.name = 'Mascotas';
    component.percentage = 1;

    const first = component.addCategory();
    const second = component.addCategory();
    await Promise.all([first, second]);

    expect(add).toHaveBeenCalledTimes(1);
  });

  it('muestra un error si no se pudo guardar', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(service, 'addCategory').mockRejectedValueOnce(new Error('500'));
    component.name = 'Mascotas';
    component.percentage = 1;

    await component.addCategory();

    expect(component.error()).toBe('No se pudo guardar la categoría. Inténtalo de nuevo.');
    expect(component.saving()).toBe(false);
  });

  it('al escribir de nuevo se borra el error', async () => {
    component.error.set('algo');
    component.clearError();
    expect(component.error()).toBeNull();
  });

  it(`oculta el formulario al llegar a ${MAX_CATEGORIES} categorías`, async () => {
    for (let i = service.categories().length; i < MAX_CATEGORIES; i++) {
      await service.addCategory({ name: `C${i}`, percentage: 0, isLocked: false, iconName: 'shopping-cart' });
    }
    await render();

    expect(el.querySelector('form.new-form')).toBeNull();
    expect(el.querySelector('.limit')!.textContent).toContain(`máximo de ${MAX_CATEGORIES}`);
  });
});
