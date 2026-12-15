import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TotalBalance } from './total-balance';
import { BudgetService } from '../../../../core/services/budget.service';
import { provideFakeBackend, settle } from '../../../../../testing/fakes';

describe('TotalBalance', () => {
  let fixture: ComponentFixture<TotalBalance>;
  let component: TotalBalance;
  let service: BudgetService;
  let el: HTMLElement;

  async function render() {
    fixture.changeDetectorRef.markForCheck();
    fixture.detectChanges();
    await fixture.whenStable();
  }

  const status = () => el.querySelector('.status')!.textContent!.replace(/\s+/g, ' ').trim();
  const stats = () => [...el.querySelectorAll('.stat-value')].map(node => node.textContent!.trim());

  beforeEach(async () => {
    localStorage.clear();
    TestBed.configureTestingModule({ imports: [TotalBalance], providers: provideFakeBackend() });
    service = TestBed.inject(BudgetService);
    await settle();
    fixture = TestBed.createComponent(TotalBalance);
    component = fixture.componentInstance;
    el = fixture.nativeElement;
    await render();
  });

  it('escribir el balance quita lo que no es número y lo formatea', async () => {
    component.onModelChange('$ 3.500.000abc');

    expect(service.totalBalance()).toBe(3_500_000);
    expect(component.displayValue()).toBe('3.500.000');
  });

  it('el campo muestra el último balance guardado aunque llegue después de crearse', async () => {
    const input = () => el.querySelector<HTMLInputElement>('#total-balance')!;

    // Simula la carga del monto guardado de la sesión, que llega tras pintar el campo.
    service.totalBalance.set(35_004_343);
    await render();
    expect(input().value).toBe('35.004.343');

    service.totalBalance.set(2_000_000);
    await render();
    expect(input().value).toBe('2.000.000');
  });

  it('un balance vacío vuelve a 1 (nunca divide entre 0)', () => {
    component.onModelChange('');

    expect(service.totalBalance()).toBe(1);
  });

  it('muestra "Todo asignado" y los totales cuando el reparto suma 100%', async () => {
    component.onModelChange('1000000');
    await settle();
    await render();

    expect(status()).toBe('Todo asignado');
    expect(stats()).toEqual(['$1.000.000', '$0']);
    expect(el.querySelector('.hero-action')).toBeNull();
  });

  it('ofrece repartir lo que falta entre las desbloqueadas', async () => {
    await service.updateCategory(service.categories()[0].id, { percentage: 15 });
    await render();

    expect(status()).toBe('Falta asignar 5%');
    expect(el.querySelector('.hero-action button')!.textContent!.replace(/\s+/g, ' ').trim())
      .toBe('Repartir 5% entre 5 categorías');
  });

  it('avisa cuando se pasa del 100%', async () => {
    await service.updateCategory(service.categories()[0].id, { percentage: 30 });
    await render();

    expect(status()).toBe('Excedido por 10%');
    expect(el.querySelector('.stat-value.over')).not.toBeNull();
  });

  it('el botón de repartir se desactiva si todo está bloqueado', async () => {
    await service.updateCategory(service.categories()[0].id, { percentage: 15 });
    for (const cat of service.categories()) service.toggleLock(cat.id);
    await render();

    expect(el.querySelector<HTMLButtonElement>('.hero-action button')!.disabled).toBe(true);
    expect(el.querySelector('.hero-action p')!.textContent).toContain('Desbloquea alguna categoría');
  });

  it('dibuja una parte de la barra por categoría, sin pasarse del 100%', async () => {
    await service.updateCategory(service.categories()[0].id, { percentage: 120 });

    const segments = component.segments();
    expect(segments).toHaveLength(5);
    expect(segments[0].start).toBe(0);
    expect(segments.every(seg => seg.start < 100)).toBe(true);
  });

  it('describe la barra en texto, incluyendo lo sin asignar', async () => {
    await service.updateCategory(service.categories()[0].id, { percentage: 15 });

    expect(component.barLabel()).toBe(
      'Reparto del balance: Ahorro 15%, Emergencia 10%, Gastos Hogar 25%, Transporte 15%, Gustos propios 30%, sin asignar 5%');
  });
});
