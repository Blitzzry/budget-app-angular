import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AnimatedNumber } from './animated-number';
import { BudgetService } from '../../../../core/services/budget.service';
import { provideFakeBackend } from '../../../../../testing/fakes';

describe('AnimatedNumber', () => {
  let fixture: ComponentFixture<AnimatedNumber>;

  async function show(value: number, inputs: Record<string, unknown> = {}) {
    fixture.componentRef.setInput('value', value);
    for (const [name, inputValue] of Object.entries(inputs)) fixture.componentRef.setInput(name, inputValue);
    fixture.detectChanges();
    await fixture.whenStable();
    return (fixture.nativeElement as HTMLElement).textContent;
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [AnimatedNumber], providers: provideFakeBackend() });
    fixture = TestBed.createComponent(AnimatedNumber);
  });

  it('formatea con miles en punto y sin decimales por defecto', async () => {
    expect(await show(3_500_000.4)).toBe('3.500.000');
  });

  it('respeta prefijo, sufijo y decimales', async () => {
    expect(await show(12.5, { prefix: '', suffix: '%', maxFractionDigits: 2 })).toBe('12,5%');
    expect(await show(200_000, { prefix: '$', suffix: '', maxFractionDigits: 0 })).toBe('$200.000');
  });

  it('un valor inválido se muestra como 0', async () => {
    expect(await show(Number.NaN)).toBe('0');
  });

  it('si el cambio no viene de una acción, cambia al instante (p. ej. al escribir)', async () => {
    await show(100);
    expect(await show(900)).toBe('900');
  });

  it('sin "movimiento reducido", una acción cuenta hasta el nuevo valor en vez de saltar', async () => {
    // jsdom no trae matchMedia: se simula un sistema sin "reducir movimiento".
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    // Cada cuadro llega 400 ms después: la animación (300 ms) termina en el primero.
    const raf = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(step => {
      setTimeout(() => step(performance.now() + 400));
      return 1;
    });
    try {
      await show(100);
      TestBed.inject(BudgetService).markAnimatedChange();

      // Justo después del cambio todavía se ve el valor anterior: la cuenta está en curso.
      expect(await show(900)).toBe('100');

      await new Promise(resolve => setTimeout(resolve, 10));
      fixture.detectChanges();
      expect((fixture.nativeElement as HTMLElement).textContent).toBe('900');
    } finally {
      raf.mockRestore();
      vi.unstubAllGlobals();
    }
  });

  it('con "movimiento reducido" cambia al instante aunque venga de una acción', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    try {
      await show(100);
      TestBed.inject(BudgetService).markAnimatedChange();

      expect(await show(900)).toBe('900');
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
