import { Component, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { BudgetService } from '../../../../core/services/budget.service';

const DURATION_MS = 300;

/** Curva ease-out fuerte, equivalente a cubic-bezier(0.23, 1, 0.32, 1) para un contador. */
const easeOutQuint = (t: number) => 1 - Math.pow(1 - t, 5);

/**
 * Muestra una cifra y, cuando cambia por una acción (Repartir, preset, guardar,
 * agregar o borrar), cuenta hasta el nuevo valor en 300 ms. Al escribir el balance
 * o con movimiento reducido cambia al instante.
 */
@Component({
  selector: 'app-animated-number',
  template: `{{ prefix() }}{{ text() }}{{ suffix() }}`,
  host: { class: 'num' },
})
export class AnimatedNumber {
  private readonly budget = inject(BudgetService);
  readonly value = input.required<number>();
  readonly maxFractionDigits = input(0);
  readonly prefix = input('');
  readonly suffix = input('');

  protected readonly text = signal('');
  private current: number | null = null;
  private frame = 0;

  constructor() {
    inject(DestroyRef).onDestroy(() => cancelAnimationFrame(this.frame));
    effect(() => {
      // Un valor ausente o inválido se muestra como 0 en vez de romper la vista.
      const to = Number(this.value()) || 0;
      const digits = this.maxFractionDigits();
      untracked(() => this.update(to, digits));
    });
  }

  private format(n: number, digits: number) {
    return n.toLocaleString('es-CO', { maximumFractionDigits: digits });
  }

  private update(to: number, digits: number) {
    cancelAnimationFrame(this.frame);
    const from = this.current;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? true;
    if (from === null || from === to || reduce || !this.budget.shouldAnimateNumbers()) {
      this.current = to;
      this.text.set(this.format(to, digits));
      return;
    }
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / DURATION_MS);
      // Si se interrumpe, la siguiente animación parte del valor que se ve, no del final.
      this.current = from + (to - from) * easeOutQuint(t);
      this.text.set(this.format(t === 1 ? to : this.current, digits));
      if (t < 1) this.frame = requestAnimationFrame(step);
    };
    this.frame = requestAnimationFrame(step);
  }
}
