import { Component, OnInit, computed, effect } from '@angular/core';
import { BudgetService } from '../../../../core/services/budget.service';
import { DecimalPipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AnimatedNumber } from '../../atoms/animated-number/animated-number';

@Component({
  selector: 'app-total-balance',
  imports: [DecimalPipe, FormsModule, AnimatedNumber],
  templateUrl: './total-balance.html',
  styleUrl: './total-balance.css',
})
export class TotalBalance implements OnInit {
  constructor(public budgetService: BudgetService) {
    effect(() => {
      this.budgetService.updateTotalAssigned(budgetService.totalBalance());
    });
  }

  /**
   * Se deriva del balance guardado: cuando llega el último monto (del navegador o de la
   * sesión del usuario) el campo se actualiza solo, en vez de quedarse con el valor inicial.
   */
  readonly displayValue = computed(() => this.budgetService.totalBalance().toLocaleString('es-CO'));

  private readonly pct = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 2 });

  /** Nombre accesible de la barra: cada parte con su porcentaje. */
  readonly barLabel = computed(() => {
    const parts = this.budgetService.categories()
      .filter(cat => cat.percentage > 0)
      .map(cat => `${cat.name} ${this.pct.format(cat.percentage)}%`);
    const free = this.budgetService.allocation().availablePct;
    if (free > 0) parts.push(`sin asignar ${this.pct.format(free)}%`);
    return `Reparto del balance: ${parts.join(', ')}`;
  });

  /**
   * Partes de la barra como recortes (clip-path) de una franja de ancho completo:
   * así el cambio de tamaño se anima sin recalcular el layout. Si se pasa del 100%,
   * las partes se escalan para caber.
   */
  readonly segments = computed(() => {
    const cats = this.budgetService.categories().filter(cat => cat.percentage > 0);
    const scale = Math.max(100, cats.reduce((acc, cat) => acc + cat.percentage, 0));
    let cursor = 0;
    return cats.map(cat => {
      const start = (cursor / scale) * 100;
      cursor += cat.percentage;
      const end = (cursor / scale) * 100;
      // 1px a cada lado de un borde interior = 2px de separación entre partes.
      const insetLeft = start <= 0 ? '0px' : `calc(${start}% + 1px)`;
      const insetRight = end >= 100 ? '0px' : `calc(${100 - end}% + 1px)`;
      return { id: cat.id, name: cat.name, pct: cat.percentage, color: this.budgetService.colorOf(cat.id), start, insetLeft, insetRight };
    });
  });

  onModelChange(value: string) {
    let raw = value.replace(/\D/g, '');
    if (raw === '') {
      raw = '1';
    }
    const numericValue = Number(raw);
    this.budgetService.totalBalance.set(numericValue);
  }

  ngOnInit() {
    this.budgetService.updateTotalAssigned(this.budgetService.totalBalance());
  }
}
